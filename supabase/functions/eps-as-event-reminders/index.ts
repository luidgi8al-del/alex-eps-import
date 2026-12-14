import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { Buffer } from "node:buffer";

// Rappel des professeurs accompagnants, une fois par sortie AS, envoyé par le serveur.
// La tâche pg_cron appelle cette fonction chaque matin. Une sortie reçoit son rappel
// à J-7, ou dès le premier passage suivant si elle n'était pas encore prête à J-7
// (formulaire et liste des participants non transmis, fiche incomplète, professeur sans
// adresse...). La fiche est jugée avec les mêmes règles que le site (dateAsComplete,
// signature de la liste des participants dans as-administration-tracking.js).
// Le reçu « teacherReminder » enregistré après l'envoi empêche tout second envoi.

const URL = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SMTP_USER = Deno.env.get("EPS_GMAIL_USER") || "";
const SMTP_PASSWORD = Deno.env.get("EPS_GMAIL_APP_PASSWORD") || "";
const ORIGIN = Deno.env.get("EPS_WEB_ORIGIN") || "";
const DELAI_JOURS = 7;
const TYPE = "as-admin-delivery";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DETAILS = "EPS_AS_DETAILS:";

// ---------- Dates (toujours en heure de Paris) ----------
export const jourParis = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const ordinal = (iso: string) => Date.parse(iso + "T00:00:00Z") / 86400000;
export const joursAvant = (iso: string, aujourdHui: string) => ordinal(iso) - ordinal(aujourdHui);
export function dateFrancaise(iso: string) {
  const texte = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" })
    .format(new Date(iso + "T12:00:00Z"));
  return texte.replace(/\b1 /, "1er ");
}

// ---------- PDF (Helvetica, encodage WinAnsi : accents et tirets conservés) ----------
const SPECIAUX: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e,
  "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99, "š": 0x9a,
  "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f, " ": 0x20, " ": 0x20, "−": 0x2d,
};
function winAnsi(texte: unknown) {
  let out = "";
  for (const c of String(texte ?? "").normalize("NFC")) {
    const code = c.codePointAt(0)!;
    const octet = SPECIAUX[c] ?? (code >= 0x20 && code <= 0x7e ? code : code >= 0xa0 && code <= 0xff ? code : 0x3f);
    if (octet === 0x28 || octet === 0x29 || octet === 0x5c) out += "\\";
    out += String.fromCharCode(octet);
  }
  return out;
}
// Largeurs Helvetica (1/1000 em) pour couper les lignes trop longues proprement.
const LARGEURS = "278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500".split(",").map(Number);
const largeur = (texte: string, taille: number) =>
  [...texte].reduce((s, c) => s + (LARGEURS[(c.charCodeAt(0) - 32)] ?? 556), 0) * taille / 1000;
function couper(texte: string, taille: number, max: number) {
  const mots = String(texte).split(/\s+/).filter(Boolean), lignes: string[] = [];
  let ligne = "";
  for (const mot of mots) {
    const essai = ligne ? ligne + " " + mot : mot;
    if (ligne && largeur(essai, taille) > max) { lignes.push(ligne); ligne = mot; } else ligne = essai;
  }
  if (ligne) lignes.push(ligne);
  return lignes.length ? lignes : [""];
}

type Eleve = { nom: string; prenom: string; classe: string };
export function pdfParticipants(titre: string, sousTitre: string, eleves: Eleve[]) {
  const H = 842, MARGE = 50, BAS = 60, LIGNE = 18;
  const pages: string[][] = [];
  let ops: string[] = [], y = 0;
  const texte = (x: number, yy: number, taille: number, gras: boolean, contenu: string) =>
    ops.push(`BT /${gras ? "F2" : "F1"} ${taille} Tf ${x} ${yy} Td (${winAnsi(contenu)}) Tj ET`);
  const entete = (premiere: boolean) => {
    ops = []; y = H - MARGE;
    if (premiere) {
      for (const l of couper(titre, 16, 495)) { texte(MARGE, y, 16, true, l); y -= 21; }
      texte(MARGE, y, 11, false, sousTitre); y -= 18;
      texte(MARGE, y, 11, false, `${eleves.length} élève${eleves.length > 1 ? "s" : ""}`); y -= 24;
    } else { texte(MARGE, y, 10, false, `${titre} — suite`); y -= 22; }
    texte(MARGE, y, 10, true, "N°"); texte(MARGE + 32, y, 10, true, "Nom"); texte(MARGE + 222, y, 10, true, "Prénom"); texte(MARGE + 392, y, 10, true, "Classe");
    ops.push(`0.6 G 0.5 w ${MARGE} ${y - 6} m ${595 - MARGE} ${y - 6} l S`); y -= LIGNE + 4;
  };
  const coupe = (t: string, max: number) => { let s = t; while (s && largeur(s, 10) > max) s = s.slice(0, -1); return s.length < t.length ? s.slice(0, -1) + "…" : s; };
  entete(true);
  eleves.forEach((e, i) => {
    if (y < BAS) { pages.push(ops); entete(false); }
    texte(MARGE, y, 10, false, String(i + 1));
    texte(MARGE + 32, y, 10, false, coupe(e.nom, 182));
    texte(MARGE + 222, y, 10, false, coupe(e.prenom, 162));
    texte(MARGE + 392, y, 10, false, coupe(e.classe, 103));
    y -= LIGNE;
  });
  pages.push(ops);
  const total = pages.length;
  const objets: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
  const kids: string[] = [];
  pages.forEach((p, i) => {
    const flux = [...p, `BT /F1 9 Tf ${595 - MARGE - 40} 30 Td (${winAnsi(`Page ${i + 1} / ${total}`)}) Tj ET`].join("\n");
    objets.push(`<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`);
    const contenu = objets.length;
    objets.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contenu} 0 R >>`);
    kids.push(`${objets.length} 0 R`);
  });
  objets[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${total} >>`;
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const positions: number[] = [];
  objets.forEach((o, i) => { positions.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n` + positions.map(p => `${String(p).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

// ---------- Lecture des fiches ----------
const lireDetails = (comment: unknown) => {
  const s = String(comment || "");
  if (!s.startsWith(DETAILS)) return null;
  try { return JSON.parse(s.slice(DETAILS.length)) || null; } catch { return null; }
};
const sansAccents = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const lireRecu = (r: any) => { try { return typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload; } catch { return null; } };

/** Même règle que dateAsComplete (aslvh.js) et detailsComplete (application). */
export function ficheComplete(d: any) {
  const v = (k: string) => String(d?.[k] ?? "").trim();
  if (!v("activity") || !v("accompanyingTeacher") || !v("exactLocation") || !v("schoolNeeds") || !v("asNeeds")) return false;
  return d?.travelRequired
    ? !!(v("departureLocation") && v("departureTime") && v("returnTime") && v("transportMethod"))
    : !!(v("meetingTime") && v("endTime"));
}
/** Même empreinte que le site (FNV-1a 64 bits sur le JSON) : liste envoyée = liste actuelle. */
export function empreinte(valeur: unknown) {
  let h = 14695981039346656037n;
  for (const c of JSON.stringify(valeur)) { h ^= BigInt(c.charCodeAt(0)); h = BigInt.asUintN(64, h * 1099511628211n); }
  return h.toString(16);
}
export const signatureParticipants = (date: string, details: any) =>
  empreinte([date, [...(details?.participantStudentIds || [])].map(String).sort()]);

/** Etat d'une sortie vis-à-vis du rappel : pret, deja envoye, ou ce qui manque. */
export function etatRappel(evenement: any, details: any, recus: any[]) {
  const date = jourParis(new Date(Number(evenement.start_date_epoch_millis)));
  const siens = recus.filter(p => p?.eventId === String(evenement.id) && p.eventDate === date);
  // Le dernier reçu de chaque type fait foi (un envoi peut être décoché après coup).
  const dernier = (types: string[]) => siens.filter(p => types.includes(p.kind)).sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)))[0];
  const envoye = (k: string) => { const r = dernier([k, "both"]); return !!r && r.sent !== false; };
  // Une liste cochée « envoyée » à la main par le professeur fait foi, même si la fiche a changé.
  // La liste transmise doit être la liste actuelle : un élève ajouté ou retiré depuis
  // l'envoi oblige à la renvoyer, comme sur le site. (Un changement de date est déjà
  // couvert : seuls les reçus de la date actuelle comptent.)
  const signature = signatureParticipants(date, details);
  const listeAJour = () => {
    const r = siens.filter(p => ["participants", "both"].includes(p.kind) && (p.source === "manual" || p.participantSignature === signature))
      .sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)))[0];
    return !!r && r.sent !== false;
  };
  const manque: string[] = [];
  if (!envoye("form")) manque.push("formulaire");
  if (!listeAJour()) manque.push(envoye("participants") ? "liste des participants à renvoyer (élèves modifiés)" : "liste des participants");
  if (!(details?.participantStudentIds || []).length) manque.push("élèves");
  if (!String(details?.accompanyingTeacher || "").trim() && !(details?.accompanyingTeacherIds || []).length) manque.push("professeur accompagnant");
  // « Tout est bon » confirmé par le professeur à l'enregistrement de la fiche (site).
  if (details?.ficheValidee !== true && !ficheComplete(details)) manque.push("informations de la fiche");
  // Seul un rappel parti dans les 7 derniers jours compte : un ancien rappel envoyé
  // longtemps à l'avance (première version du site) ne remplace pas celui de J-7.
  const deja = siens.some(p => p.kind === "teacherReminder" && p.sent !== false
    && joursAvant(date, jourParis(new Date(p.sentAt))) <= DELAI_JOURS);
  return { date, deja, manque };
}

/** Adresses des professeurs : celles de la fiche, puis les comptes de l'établissement (id ou nom). */
export function adressesProfesseurs(details: any, membres: { id: string; email: string; nom: string }[]) {
  const set = new Set<string>();
  const ajouter = (v: unknown) => { const e = String(v ?? "").trim().toLowerCase(); if (EMAIL.test(e)) set.add(e); };
  (details?.accompanyingTeacherEmails || []).forEach(ajouter);
  const ids = (details?.accompanyingTeacherIds || []).map(String);
  const noms = String(details?.accompanyingTeacher || "").split(/\r?\n|;/).map(sansAccents).filter(Boolean);
  for (const m of membres) {
    if (ids.includes(String(m.id)) || noms.includes(sansAccents(m.nom)) || noms.includes(sansAccents(m.email))) ajouter(m.email);
  }
  noms.forEach(ajouter);
  return [...set];
}

export function messageRappel(label: string, date: string, d: any) {
  const lignes = [`Bonjour,`, ``, `Rappel : la sortie « ${label} » aura lieu le ${dateFrancaise(date)}.`, `Vous êtes indiqué(e) comme professeur accompagnant.`, ``];
  if (d?.exactLocation) lignes.push(`Lieu : ${d.exactLocation}`);
  if (d?.travelRequired) {
    if (d.departureTime || d.departureLocation) lignes.push(`Départ : ${[d.departureTime, d.departureLocation].filter(Boolean).join(" — ")}`);
    if (d.returnTime) lignes.push(`Retour prévu : ${d.returnTime}`);
    if (d.transportMethod) lignes.push(`Transport : ${d.transportMethod}`);
  } else {
    if (d?.meetingTime) lignes.push(`Rendez-vous : ${d.meetingTime}`);
    if (d?.endTime) lignes.push(`Fin : ${d.endTime}`);
  }
  if (lignes[lignes.length - 1] !== "") lignes.push("");
  lignes.push(`La liste des élèves participants est jointe en PDF.`, ``, `Cordialement,`, `ASLVH`);
  return lignes.join("\n");
}

// ---------- Service ----------
function headers(origin: string | null) {
  const h: Record<string, string> = { "Content-Type": "application/json", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type,x-eps-cron-secret", "Vary": "Origin" };
  if (origin && (!ORIGIN || origin === ORIGIN)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
const json = async (p: PromiseLike<any>) => { const { data, error } = await p; if (error) throw error; return data; };

async function traiter() {
  const db = createClient(URL, KEY, { auth: { persistSession: false } });
  const mailer = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: SMTP_USER, pass: SMTP_PASSWORD.replace(/\s+/g, "") } });
  const aujourdHui = jourParis(new Date()), maintenant = Date.now();
  const evenements = await json(db.from("institution_calendar_events")
    .select("id,user_id,label,comment,start_date_epoch_millis,deleted")
    .eq("kind", "SORTIE").eq("deleted", false)
    .gte("start_date_epoch_millis", maintenant - 2 * 86400000)
    .lt("start_date_epoch_millis", maintenant + (DELAI_JOURS + 2) * 86400000));
  const recusParCompte = new Map<string, any[]>(), membresParCompte = new Map<string, any[]>();
  const bilan = { date: aujourdHui, sent: 0, waiting: [] as string[], errors: [] as string[] };
  for (const ev of evenements || []) {
    const details = lireDetails(ev.comment);
    if (!details) continue; // dates du calendrier établissement : pas des sorties AS
    const date = jourParis(new Date(Number(ev.start_date_epoch_millis))), jours = joursAvant(date, aujourdHui);
    if (jours < 0 || jours > DELAI_JOURS) continue;
    const label = String(ev.label || "Sortie AS");
    try {
      if (!recusParCompte.has(ev.user_id)) {
        const rows = await json(db.from("eps_saved_tool_works").select("payload").eq("type", TYPE).eq("user_id", ev.user_id).eq("deleted", false));
        recusParCompte.set(ev.user_id, (rows || []).map(lireRecu).filter(Boolean));
      }
      const etat = etatRappel(ev, details, recusParCompte.get(ev.user_id)!);
      if (etat.deja) continue;
      if (etat.manque.length) { bilan.waiting.push(`${label} (${date}) : ${etat.manque.join(", ")}`); continue; }
      if (!membresParCompte.has(ev.user_id)) {
        const profil = await json(db.from("profiles").select("institution_id").eq("id", ev.user_id).maybeSingle());
        const profils = profil?.institution_id ? await json(db.from("profiles").select("id,email").eq("institution_id", profil.institution_id)) : [];
        const ids = (profils || []).map((p: any) => p.id);
        const fiches = ids.length ? await json(db.from("teacher_profiles").select("user_id,profile").in("user_id", ids)) : [];
        membresParCompte.set(ev.user_id, (profils || []).map((p: any) => {
          const f = (fiches || []).find((t: any) => t.user_id === p.id);
          const profile = typeof f?.profile === "string" ? (() => { try { return JSON.parse(f.profile); } catch { return {}; } })() : f?.profile || {};
          return { id: p.id, email: p.email || "", nom: profile.teacherName || p.email || "" };
        }));
      }
      const destinataires = adressesProfesseurs(details, membresParCompte.get(ev.user_id)!);
      if (!destinataires.length) { bilan.waiting.push(`${label} (${date}) : adresse du professeur introuvable`); continue; }
      const ids = (details.participantStudentIds || []).map(String);
      const lus = await json(db.from("unss_students").select("id,first_name,last_name,division").in("id", ids));
      const eleves = ids.map((id: string) => (lus || []).find((s: any) => String(s.id) === id)).filter(Boolean)
        .map((s: any) => ({ nom: String(s.last_name || "").toUpperCase(), prenom: String(s.first_name || ""), classe: String(s.division || "Non renseignée") }));
      const pdf = pdfParticipants(`Liste des élèves participants — ${label}`, `${dateFrancaise(date)}${details.exactLocation ? " — " + details.exactLocation : ""}`, eleves);
      const info = await mailer.sendMail({
        from: `"ASLVH" <${SMTP_USER}>`, to: destinataires.join(", "),
        subject: `Rappel — ${label} — ${dateFrancaise(date)}`, text: messageRappel(label, date, details),
        attachments: [{ filename: `participants-${date}.pdf`, content: pdf, contentType: "application/pdf" }],
      });
      const now = new Date().toISOString();
      const recu = { version: 1, eventId: String(ev.id), eventDate: date, kind: "teacherReminder", source: "automatic", recipients: destinataires, messageId: info?.messageId || "", sentAt: now };
      await json(db.from("eps_saved_tool_works").insert({ id: `as-admin-delivery-${crypto.randomUUID()}`, user_id: ev.user_id, type: TYPE, title: "Rappel automatique des professeurs AS", class_id: null, period_number: 1, payload: JSON.stringify(recu), created_at: now, updated_at: now, deleted: false }));
      recusParCompte.get(ev.user_id)!.push(recu);
      bilan.sent++;
    } catch (e) {
      bilan.errors.push(`${label} (${date}) : ${String((e as Error)?.message || e)}`);
    }
  }
  return bilan;
}

Deno.serve(async request => {
  const h = headers(request.headers.get("origin"));
  if (request.method === "OPTIONS") return new Response("", { status: 204, headers: h });
  const secret = Deno.env.get("EPS_EVENT_REMINDER_SECRET");
  if (!secret || request.headers.get("x-eps-cron-secret") !== secret) return new Response("Unauthorized", { status: 401, headers: h });
  if (!SMTP_USER || !SMTP_PASSWORD) return Response.json({ error: "Compte Gmail d'envoi non configuré." }, { status: 500, headers: h });
  try { return Response.json({ ok: true, ...(await traiter()) }, { headers: h }); }
  catch (error) { return Response.json({ error: String((error as Error)?.message || error) }, { status: 500, headers: h }); }
});
