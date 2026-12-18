import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { Buffer } from "node:buffer";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const GMAIL_USER = Deno.env.get("EPS_GMAIL_USER")!;
const GMAIL_APP_PASSWORD = Deno.env.get("EPS_GMAIL_APP_PASSWORD")!;
const WEB_ORIGIN = Deno.env.get("EPS_WEB_ORIGIN") || "";

if (!GMAIL_USER || !GMAIL_APP_PASSWORD) throw new Error("EPS_GMAIL_USER et EPS_GMAIL_APP_PASSWORD sont obligatoires");

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const auth = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const mailer = nodemailer.createTransport({
  pool: true,
  maxConnections: 1,
  maxMessages: 100,
  rateDelta: 1000,
  rateLimit: 2,
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD.replace(/\s+/g, "") }
});
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AUDIENCES = new Set(["students", "parents", "both", "parents_personalized"]);
const RECIPIENT_FILTERS = new Set(["all_licensed", "manual", "all_retained", "recent_retained", "missing_certificate", "missing_payment", "host_available"]);

const escapeHtml = (value: unknown) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#039;");

function cors(origin: string | null) {
  const headers: Record<string,string> = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
  if (origin && (!WEB_ORIGIN || origin === WEB_ORIGIN)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function emails(value: unknown) {
  return [...new Set(String(value || "").split(/[;,\s]+/).map(v => v.trim().toLowerCase()).filter(v => EMAIL.test(v)))];
}

function formatFirstName(value: unknown) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("fr-FR")
    .replace(/(^|[\s'’\-])([a-zà-öø-ÿ])/g, (_match, separator, letter) => `${separator}${letter.toLocaleUpperCase("fr-FR")}`);
}

function replaceTokens(text: string, student: Record<string,unknown>, slot: Record<string,unknown>, activityList = "") {
  const first = formatFirstName(student.first_name);
  const last = String(student.last_name || "").trim().toLocaleUpperCase("fr-FR");
  const child = `${last} ${first}`.trim();
  const schoolClass = String(student.division || student.school_class_label || student.class_label || "Classe non renseignée").trim();
  const time = [slot.start_time, slot.end_time].filter(Boolean).join("–");
  return text
    .replaceAll("{prenom}", first).replaceAll("{nom}", last).replaceAll("{enfant}", child)
    .replaceAll("{classe}", schoolClass)
    .replaceAll("{creneaux}", activityList)
    .replaceAll("{activité}", String(slot.activity_name || "Association Sportive"))
    .replaceAll("{horaire}", time).replaceAll("{professeur}", String(slot.responsible_teacher || "Professeur EPS"));
}

function frenchTime(value: unknown) {
  const raw = String(value || "").trim();
  const match = /^(\d{1,2}):(\d{2})/.exec(raw);
  if (!match) return raw;
  return `${Number(match[1])}h${match[2] === "00" ? "" : match[2]}`;
}

function activityLine(slot: Record<string,unknown>) {
  const activity = String(slot.activity_name || "Activité AS").trim();
  const rawDay = String(slot.day_of_week || "").trim().toLocaleLowerCase("fr-FR");
  const day = rawDay ? rawDay.charAt(0).toLocaleUpperCase("fr-FR") + rawDay.slice(1) : "Jour à préciser";
  const start = frenchTime(slot.start_time), end = frenchTime(slot.end_time);
  const hours = start && end ? ` de ${start} à ${end}` : start ? ` à ${start}` : "";
  return `• ${activity} — ${day}${hours}`;
}

// ---------------------------------------------------------------------------------------------
// Envoi en arriere-plan.
//
// Le site ou l'application deposent la campagne, deja personnalisee, dans eps_email_outbox, puis
// peuvent se fermer. Le serveur envoie ensuite par paquets de 10 (la taille qui tient deja dans
// les limites de Supabase) : chaque paquet est une invocation distincte, qui relance la suivante.
// Le relais pg_cron (schema_email_arriere_plan.sql) reprend si cet enchainement s'interrompt.
// Un bail (lease_until) garantit qu'un seul passage travaille a la fois sur une campagne.
// ---------------------------------------------------------------------------------------------
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;
const SELF_URL = `${SUPABASE_URL}/functions/v1/eps-as-slot-email`;
const WORKER_CHUNK = 10;
const LEASE_SECONDS = 150;
const MAX_WORKER_ERRORS = 5;

type StoredAttachment = { filename: string; contentType: string; content: string };
type QueuedMail = { recipient: string; recipientType: string; student: Record<string,unknown>; subject: string; message: string };
type BackgroundCampaign = {
  campaignId: string; institutionId: string; userId: string; mode: string; replyTo: string;
  items: QueuedMail[]; attachments: StoredAttachment[]; missing: Array<{id:unknown,name:string}>;
};

const historyName = (student: Record<string,unknown>) =>
  `${String(student.last_name || "").toLocaleUpperCase("fr-FR")} ${formatFirstName(student.first_name)}`.trim();
const messageHtml = (text: string) =>
  `<div style="font-family:Arial,sans-serif;line-height:1.55;color:#173a57">${text.split(/\r?\n/).map(line => line ? `<p style="margin:0 0 10px">${escapeHtml(line)}</p>` : `<div style="height:6px"></div>`).join("")}</div>`;
const nowIso = () => new Date().toISOString();
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Laisse une tache tourner apres la reponse : la page peut se fermer sans l'interrompre. */
function inBackground(task: Promise<unknown>) {
  const guarded = task.catch(error => console.error("Envoi en arriere-plan :", error));
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(guarded);
  return guarded;
}

let readyAt = 0;
/**
 * Vrai quand la file et son relais existent (schema_email_arriere_plan.sql lance). Seul un "oui"
 * est garde une minute : des que le script est lance, l'envoi en arriere-plan est accepte.
 */
async function backgroundReady() {
  if (Date.now() - readyAt < 60_000) return true;
  try {
    const { data, error } = await admin.rpc("eps_email_background_ready");
    if (!error && data === true) { readyAt = Date.now(); return true; }
  } catch { /* fonction absente : script pas encore lance */ }
  return false;
}

async function enqueue(c: BackgroundCampaign): Promise<string | null> {
  const { error: jobError } = await admin.from("eps_email_jobs").insert({
    campaign_id: c.campaignId, user_id: c.userId, institution_id: c.institutionId, mode: c.mode,
    status: "queued", total: c.items.length, attachments: c.attachments.length ? c.attachments : null, reply_to: c.replyTo
  });
  // Meme identifiant deja depose : la demande a ete renvoyee, la campagne est deja en file.
  if (jobError) return jobError.code === "23505" ? "duplicate" : jobError.message;
  for (let start = 0; start < c.items.length; start += 200) {
    const rows = c.items.slice(start, start + 200).map((item, index) => ({
      campaign_id: c.campaignId, position: start + index,
      student_id: String(item.student.id || "") || null, student_name: historyName(item.student),
      division: String(item.student.division || ""), recipient_email: item.recipient, recipient_type: item.recipientType,
      subject_text: item.subject, message_text: item.message
    }));
    const { error } = await admin.from("eps_email_outbox").insert(rows);
    if (error) {
      await admin.from("eps_email_jobs").delete().eq("campaign_id", c.campaignId);
      return error.message;
    }
  }
  return null;
}

async function startBackground(reply: (body: unknown, status?: number) => Response, c: BackgroundCampaign) {
  if (!c.items.length) {
    await admin.from("eps_email_campaigns").update({
      status: "sent", sent_count: 0, failed_count: 0, missing_count: c.missing.length, completed_at: nowIso()
    }).eq("id", c.campaignId);
    return reply({ ok: true, queued: false, sent: 0, failed: 0, missing: c.missing });
  }
  const problem = await enqueue(c);
  if (problem === "duplicate") return reply({ ok: true, queued: true, campaignId: c.campaignId, total: c.items.length, missing: c.missing });
  if (problem) {
    await admin.from("eps_email_campaigns").update({ status: "failed", missing_count: c.missing.length, completed_at: nowIso() }).eq("id", c.campaignId);
    return reply({ error: `L’envoi n’a pas pu être mis en file d’attente (${problem}). Aucun e-mail n’est parti.` }, 500);
  }
  await admin.from("eps_email_campaigns").update({ missing_count: c.missing.length }).eq("id", c.campaignId);
  inBackground(processQueue(c.campaignId));
  return reply({ ok: true, queued: true, campaignId: c.campaignId, total: c.items.length, missing: c.missing });
}

type ClaimedJob = { campaign_id: string; institution_id: string; attachments: StoredAttachment[] | null; reply_to: string | null; attempts: number };

/** Prend la main sur une campagne en attente. L'update conditionnel est atomique. */
async function claimJob(preferred?: string): Promise<ClaimedJob | null> {
  const now = nowIso();
  const free = `lease_until.is.null,lease_until.lt."${now}"`;
  let candidates = admin.from("eps_email_jobs").select("campaign_id")
    .in("status", ["queued", "running"]).or(free).order("created_at").limit(5);
  if (preferred) candidates = candidates.eq("campaign_id", preferred);
  const { data } = await candidates;
  for (const candidate of data || []) {
    const { data: claimed } = await admin.from("eps_email_jobs")
      .update({ status: "running", lease_until: new Date(Date.now() + LEASE_SECONDS * 1000).toISOString(), updated_at: now })
      .eq("campaign_id", candidate.campaign_id).in("status", ["queued", "running"]).or(free)
      .select("campaign_id,institution_id,attachments,reply_to,attempts").maybeSingle();
    if (claimed) return claimed as ClaimedJob;
  }
  return null;
}

/** Recompte l'historique de la campagne : il fait foi, meme apres une reprise. */
async function campaignCounts(campaignId: string) {
  const { data, error } = await admin.from("eps_email_deliveries").select("status").eq("campaign_id", campaignId);
  if (error) throw new Error(error.message);
  const rows = data || [];
  return {
    sent: rows.filter(r => r.status === "sent").length,
    failed: rows.filter(r => r.status === "failed").length,
    missing: rows.filter(r => r.status === "missing").length
  };
}

/** Un paquet d'une campagne. Rend "more", "done" ou "paused" (Gmail a refuse un message). */
async function runJob(job: ClaimedJob): Promise<"more" | "done" | "paused"> {
  const id = job.campaign_id;
  // "sending" ne reste que si un passage precedent s'est arrete en plein envoi : on le refait.
  await admin.from("eps_email_outbox").update({ status: "queued" }).eq("campaign_id", id).eq("status", "sending");
  const { data: rows, error } = await admin.from("eps_email_outbox")
    // "*" : message_html et absence_queue_id (e-mails d'absence) n'existent qu'une fois
    // schema_absence_file_emails.sql lance ; les nommer casserait la file avant cela.
    .select("*")
    .eq("campaign_id", id).eq("status", "queued").order("position").limit(WORKER_CHUNK);
  if (error) throw new Error(error.message);
  const files = (job.attachments || []).map(file => ({
    filename: String(file.filename || "document"), contentType: String(file.contentType), content: Buffer.from(String(file.content || ""), "base64")
  }));

  let failure = "";
  const list = rows || [];
  for (let index = 0; index < list.length; index++) {
    const row = list[index];
    const { error: claimError } = await admin.from("eps_email_outbox").update({ status: "sending", updated_at: nowIso() }).eq("id", row.id);
    if (claimError) throw new Error(claimError.message);
    const history = {
      campaign_id: id, institution_id: job.institution_id, student_id: row.student_id, student_name: row.student_name,
      division: row.division, recipient_email: row.recipient_email, recipient_type: row.recipient_type,
      subject_text: row.subject_text, message_text: row.message_text
    };
    try {
      await mailer.sendMail({
        from: `"ASLVH" <${GMAIL_USER}>`, to: row.recipient_email, replyTo: job.reply_to || GMAIL_USER,
        subject: row.subject_text, html: row.message_html ? String(row.message_html) : messageHtml(String(row.message_text || "")),
        attachments: files.length ? files : undefined
      });
    } catch (sendError) {
      const reason = String(sendError).slice(0, 300);
      failure = `${row.student_name || row.recipient_email} : ${reason}`;
      await admin.from("eps_email_outbox").update({ status: "failed", error_message: reason, updated_at: nowIso() }).eq("id", row.id);
      await admin.from("eps_email_deliveries").upsert({ ...history, status: "failed", error_message: reason, sent_at: null }, { onConflict: "campaign_id,student_id,recipient_email" });
      if (row.absence_queue_id) await admin.from("unss_absence_email_queue").update({ status: "failed", last_error: reason }).eq("id", row.absence_queue_id);
      break;
    }
    await admin.from("eps_email_outbox").update({ status: "sent", updated_at: nowIso() }).eq("id", row.id);
    await admin.from("eps_email_deliveries").upsert({ ...history, status: "sent", error_message: null, sent_at: nowIso() }, { onConflict: "campaign_id,student_id,recipient_email" });
    // Un e-mail d'absence : sa ligne de file passe a "envoye", le bouton de l'appel disparait.
    if (row.absence_queue_id) await admin.from("unss_absence_email_queue").update({ status: "sent", sent_at: nowIso(), last_error: null }).eq("id", row.absence_queue_id);
    if (index < list.length - 1) await sleep(500);
  }

  const counts = await campaignCounts(id);
  const { count: remaining } = await admin.from("eps_email_outbox").select("id", { count: "exact", head: true })
    .eq("campaign_id", id).eq("status", "queued");
  if (failure) {
    await admin.from("eps_email_jobs").update({ status: "paused", error_message: failure.slice(0, 400), lease_until: null, attempts: 0, updated_at: nowIso() }).eq("campaign_id", id);
    await admin.from("eps_email_campaigns").update({
      status: counts.sent ? "partial" : "failed", sent_count: counts.sent, failed_count: counts.failed, missing_count: counts.missing, completed_at: nowIso()
    }).eq("id", id);
    return "paused";
  }
  if (!remaining) {
    await admin.from("eps_email_jobs").update({ status: "done", attachments: null, lease_until: null, attempts: 0, finished_at: nowIso(), updated_at: nowIso() }).eq("campaign_id", id);
    await admin.from("eps_email_campaigns").update({
      status: counts.failed ? "partial" : "sent", sent_count: counts.sent, failed_count: counts.failed, missing_count: counts.missing, completed_at: nowIso()
    }).eq("id", id);
    await admin.from("eps_email_outbox").delete().eq("campaign_id", id);
    return "done";
  }
  await admin.from("eps_email_jobs").update({ status: "running", lease_until: null, attempts: 0, updated_at: nowIso() }).eq("campaign_id", id);
  await admin.from("eps_email_campaigns").update({ sent_count: counts.sent, failed_count: counts.failed, missing_count: counts.missing }).eq("id", id);
  return "more";
}

/** Relance un passage dans une nouvelle invocation : elle repart avec ses propres limites. */
async function chainWorker() {
  try {
    await fetch(SELF_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ANON_KEY}`, apikey: ANON_KEY },
      body: JSON.stringify({ mode: "worker" }),
      signal: AbortSignal.timeout(8000)
    });
  } catch (error) {
    console.warn("Passage suivant non relance, le relais automatique reprendra :", String(error));
  }
}

async function processQueue(preferred?: string) {
  const job = (preferred ? await claimJob(preferred) : null) || await claimJob();
  if (!job) return;
  try {
    await runJob(job);
  } catch (error) {
    // Une panne (base saturee, coupure) : on rend la main et le relais retente plus tard. Au bout
    // de quelques echecs d'affilee, la campagne s'arrete et la fenetre de suivi le dit.
    const attempts = Number(job.attempts || 0) + 1;
    console.error("Envoi en arriere-plan, passage en echec :", error);
    await admin.from("eps_email_jobs").update(attempts >= MAX_WORKER_ERRORS
      ? { status: "paused", error_message: `Erreur du serveur : ${String((error as Error)?.message || error).slice(0, 300)}`, lease_until: null, attempts: 0, updated_at: nowIso() }
      : { lease_until: null, attempts, updated_at: nowIso() }).eq("campaign_id", job.campaign_id);
    return;
  }
  const { count } = await admin.from("eps_email_jobs").select("campaign_id", { count: "exact", head: true }).in("status", ["queued", "running"]);
  if (count) await chainWorker();
}

Deno.serve(async req => {
  const origin = req.headers.get("origin");
  const headers = cors(origin);
  const reply = (body: unknown, status=200) => new Response(JSON.stringify(body), { status, headers });
  if (origin && WEB_ORIGIN && origin !== WEB_ORIGIN) return reply({ error: "Origine refusee" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply({ error: "POST requis" }, 405);

  let parsed: Record<string,any> | null = null;
  try { const body = JSON.parse(await req.text()); parsed = body && typeof body === "object" ? body : null; } catch { parsed = null; }
  // Le relais (pg_cron ou le passage precedent) n'a pas de compte. Il ne fait que traiter ce qui
  // est deja en file : rien de ce qu'il envoie n'est lu.
  if (parsed?.mode === "worker") {
    inBackground(processQueue());
    return reply({ ok: true }, 202);
  }

  const match = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  if (!match) return reply({ error: "Connexion requise" }, 401);
  const { data: userData, error: userError } = await auth.auth.getUser(match[1]);
  const user = userData?.user;
  if (userError || !user) return reply({ error: "Connexion expiree" }, 401);

  if (!parsed) return reply({ error: "Corps JSON invalide" }, 400);
  const input: Record<string,any> = parsed;
  if (input.mode === "attachment_capabilities") return reply({ multipleAttachments: true, officeFormats: true, background: await backgroundReady(), maxFiles: 10, maxTotalBytes: 3 * 1024 * 1024 });
  if (input.mode === "resume_background") {
    const campaignId = String(input.campaignId || "");
    const { data: job, error: jobError } = await admin.from("eps_email_jobs").select("campaign_id,user_id,status").eq("campaign_id", campaignId).maybeSingle();
    if (jobError) return reply({ error: jobError.message }, 500);
    if (!job || job.user_id !== user.id) return reply({ error: "Envoi introuvable" }, 404);
    if (job.status !== "paused") return reply({ error: "Cet envoi n’est pas interrompu" }, 409);
    await admin.from("eps_email_outbox").update({ status: "queued", error_message: null }).eq("campaign_id", campaignId).eq("status", "failed");
    await admin.from("eps_email_jobs").update({ status: "queued", error_message: null, attempts: 0, lease_until: null, updated_at: nowIso() }).eq("campaign_id", campaignId);
    await admin.from("eps_email_campaigns").update({ status: "sending", completed_at: null }).eq("id", campaignId);
    inBackground(processQueue(campaignId));
    return reply({ ok: true, resumed: true });
  }
  // Envoi en arriere-plan, seulement si le client le demande : une ancienne version de
  // l'application garde exactement l'envoi d'avant.
  const background = input.background === true && await backgroundReady();
  const slotId = String(input.slotId || "");
  const audience = String(input.audience || "");
  const subject = String(input.subject || "").trim();
  const message = String(input.message || "").trim();
  const requestId = String(input.requestId || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return reply({ error: "Identifiant de campagne invalide" }, 400);
  }
  const globalMode = String(input.mode || "") === "global_confirmations";
  const removalMode = String(input.mode || "") === "removal_notice";
  if ((!globalMode && !slotId) || !AUDIENCES.has(audience) || !subject || !message) return reply({ error: "Destinataires, objet et message sont obligatoires" }, 400);
  if (removalMode && !["parents", "parents_personalized"].includes(audience)) return reply({ error: "Le retrait ne peut être envoyé qu’aux parents" }, 400);
  if (subject.length > 180 || message.length > 8000) return reply({ error: "Message trop long" }, 400);

  if (input.attachments != null && !Array.isArray(input.attachments)) return reply({ error: "Liste de pièces jointes invalide" }, 400);
  const attachments = Array.isArray(input.attachments) ? input.attachments : input.attachment ? [input.attachment] : [];
  if (attachments.length > 10) return reply({ error: "10 pièces jointes maximum" }, 400);
  let attachmentBytes = 0;
  const mailAttachments = [];
  const storedAttachments: StoredAttachment[] = [];
  // Formats acceptes : PDF, images, documents Office / LibreOffice sans macros (memes listes sur
  // le site et l'application). L'extension decide du type envoye, et le debut du fichier doit
  // correspondre : un .docx est une archive ZIP, un PDF commence par %PDF, etc.
  const FORMATS: Record<string, { type: string; signature: number[] }> = {
    pdf: { type: "application/pdf", signature: [0x25, 0x50, 0x44, 0x46] },
    png: { type: "image/png", signature: [0x89, 0x50, 0x4e, 0x47] },
    jpg: { type: "image/jpeg", signature: [0xff, 0xd8, 0xff] },
    jpeg: { type: "image/jpeg", signature: [0xff, 0xd8, 0xff] },
    docx: { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", signature: [0x50, 0x4b, 0x03, 0x04] },
    xlsx: { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", signature: [0x50, 0x4b, 0x03, 0x04] },
    pptx: { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", signature: [0x50, 0x4b, 0x03, 0x04] },
    odt: { type: "application/vnd.oasis.opendocument.text", signature: [0x50, 0x4b, 0x03, 0x04] },
    ods: { type: "application/vnd.oasis.opendocument.spreadsheet", signature: [0x50, 0x4b, 0x03, 0x04] },
    odp: { type: "application/vnd.oasis.opendocument.presentation", signature: [0x50, 0x4b, 0x03, 0x04] }
  };
  for (const attachment of attachments) {
    // Sans extension, le type annonce suffit s'il est accepte ; une extension inconnue est refusee.
    const extension = String(attachment?.name || "").toLowerCase().match(/\.([a-z0-9]{1,5})$/)?.[1] || "";
    const format = extension ? FORMATS[extension] : Object.values(FORMATS).find(f => f.type === String(attachment?.type));
    if (!attachment || !format || String(attachment.type) !== format.type) return reply({ error: "Type de pièce jointe refusé" }, 400);
    const content = String(attachment.content || "").replace(/\s/g, "");
    if (!content || content.length > 4_300_000 || content.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(content)) return reply({ error: "Pièce jointe invalide ou trop volumineuse" }, 400);
    const bytes = Buffer.from(content, "base64");
    if (!format.signature.every((octet, i) => bytes[i] === octet)) return reply({ error: "Pièce jointe refusée : son contenu ne correspond pas à son format" }, 400);
    attachmentBytes += bytes.length;
    if (attachmentBytes > 3 * 1024 * 1024) return reply({ error: "Les pièces jointes dépassent 3 Mo au total" }, 400);
    mailAttachments.push({ filename: String(attachment.name || "document"), content: bytes, contentType: format.type });
    storedAttachments.push({ filename: String(attachment.name || "document"), contentType: format.type, content });
  }
  const attachmentNames = mailAttachments.map(file => file.filename).join("; ") || null;

  const teacherEmail = EMAIL.test(String(user.email || "").trim()) ? String(user.email).trim().toLowerCase() : GMAIL_USER;
  if (globalMode) {
    const recipientFilter = String(input.recipientFilter || "all_retained");
    if (!RECIPIENT_FILTERS.has(recipientFilter)) return reply({ error: "Groupe de destinataires invalide" }, 400);
    const reason = String(input.reason || "");
    if (reason && !["free", "cancelled", "confirmation", "missing_certificate", "missing_payment", "host_available"].includes(reason)) return reply({ error: "Raison invalide" }, 400);
    if (["missing_certificate", "missing_payment", "host_available"].includes(reason) && (recipientFilter !== reason || audience !== "both")) {
      return reply({ error: "Cette raison impose les élèves concernés et leurs parents comme destinataires." }, 400);
    }
    const selectedStudentIds: string[] = [];
    if (recipientFilter === "manual") {
      if (!Array.isArray(input.selectedStudentIds) || !input.selectedStudentIds.length || input.selectedStudentIds.length > 2000 ||
          input.selectedStudentIds.some((id: unknown) => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))) {
        return reply({ error: "Sélection manuelle vide ou invalide" }, 400);
      }
      selectedStudentIds.push(...new Set<string>(input.selectedStudentIds));
    }
    const enrolledSince = String(input.enrolledSince || "");
    // Annulation : seuls les créneaux annulés figurent dans {creneaux} pour chaque élève (17/12/2026).
    if (input.focusSlotIds != null && (!Array.isArray(input.focusSlotIds) || input.focusSlotIds.length > 200 ||
        input.focusSlotIds.some((id: unknown) => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)))) {
      return reply({ error: "Liste de créneaux annulés invalide" }, 400);
    }
    const focusSlotIds = new Set<string>(Array.isArray(input.focusSlotIds) ? input.focusSlotIds : []);
    const enrolledSinceMillis = Date.parse(enrolledSince);
    if (recipientFilter === "recent_retained" && (!enrolledSince || !Number.isFinite(enrolledSinceMillis))) {
      return reply({ error: "Date de début des inscriptions invalide" }, 400);
    }
    const { data: adminContext, error: adminError } = await admin.rpc("eps_admin_target", { p_actor: user.id });
    const institutionId = adminContext?.institution_id;
    if (adminError || !institutionId) return reply({ error: "L’envoi global est réservé à l’administrateur de l’établissement" }, 403);

    const { data: slots, error: slotsError } = await admin.from("unss_slots")
      .select("id,activity_name,day_of_week,start_time,end_time,responsible_teacher")
      .eq("institution_id", institutionId).eq("deleted", false);
    if (slotsError) return reply({ error: slotsError.message }, 500);
    const slotById = new Map((slots || []).map(slot => [slot.id, slot]));
    const slotIds = [...slotById.keys()];
    let memberships: Array<{student_id:string;slot_id:string;enrolled_at:string|null}> = [];
    if (slotIds.length) {
      const { data, error: membershipsError } = await admin.from("unss_memberships")
        .select("student_id,slot_id,enrolled_at").in("slot_id", slotIds).eq("deleted", false);
      if (membershipsError) return reply({ error: membershipsError.message }, 500);
      memberships = data || [];
    }
    const slotsByStudent = new Map<string,Array<Record<string,unknown>>>();
    for (const membership of memberships) {
      const slot = slotById.get(membership.slot_id);
      if (!slot || !membership.student_id) continue;
      const list = slotsByStudent.get(membership.student_id) || [];
      if (!list.some(item => item.id === slot.id)) list.push(slot);
      slotsByStudent.set(membership.student_id, list);
    }
    const studentIds = [...slotsByStudent.keys()];
    const recentStudentIds = [...new Set(memberships
      .filter(membership => Date.parse(String(membership.enrolled_at || "")) >= enrolledSinceMillis)
      .map(membership => membership.student_id))];
    if ((recipientFilter === "all_retained" && !studentIds.length) || (recipientFilter === "recent_retained" && !recentStudentIds.length)) return reply({ ok: true, sent: 0, failed: 0, missing: [] });
    let studentsQuery = admin.from("unss_students")
      .select("id,last_name,first_name,division,student_email,parent_email")
      .eq("institution_id", institutionId).eq("deleted", false).eq("licensed", true);
    if (recipientFilter === "all_retained") studentsQuery = studentsQuery.in("id", studentIds);
    if (recipientFilter === "recent_retained") studentsQuery = studentsQuery.in("id", recentStudentIds);
    if (recipientFilter === "manual") studentsQuery = studentsQuery.in("id", selectedStudentIds);
    if (recipientFilter === "missing_certificate") studentsQuery = studentsQuery.eq("medical_certificate_missing", true);
    if (recipientFilter === "missing_payment") studentsQuery = studentsQuery.eq("payment_missing", true);
    if (recipientFilter === "host_available") studentsQuery = studentsQuery.eq("host_available", true);
    const { data: students, error: studentsError } = await studentsQuery;
    if (studentsError) return reply({ error: studentsError.message }, 500);

    type GlobalDelivery = { recipient: string; recipientType: "student"|"parent"|"unknown"; student: Record<string,unknown>; slots: Array<Record<string,unknown>> };
    const deliveries: GlobalDelivery[] = [], missing: Array<{id:unknown,name:string}> = [], seen = new Set<string>();
    for (const student of students || []) {
      const studentEmails = emails(student.student_email), parentEmails = emails(student.parent_email);
      const chosen = audience === "students" ? studentEmails : audience === "parents" || audience === "parents_personalized" ? parentEmails : [...studentEmails, ...parentEmails];
      if (!chosen.length) missing.push({ id: student.id, name: `${student.first_name || ""} ${student.last_name || ""}`.trim() });
      for (const recipient of chosen) {
        const key = `${student.id}|${recipient}`;
        const recipientType = studentEmails.includes(recipient) ? "student" : parentEmails.includes(recipient) ? "parent" : "unknown";
        if (!seen.has(key)) { seen.add(key); deliveries.push({ recipient, recipientType, student, slots: (slotsByStudent.get(String(student.id)) || []).filter(slot => !focusSlotIds.size || focusSlotIds.has(String(slot.id))) }); }
      }
    }
    deliveries.sort((a, b) => {
      const studentA = `${a.student.last_name || ""}|${a.student.first_name || ""}|${a.student.id || ""}|${a.recipient}`;
      const studentB = `${b.student.last_name || ""}|${b.student.first_name || ""}|${b.student.id || ""}|${b.recipient}`;
      return studentA.localeCompare(studentB, "fr");
    });
    const grandTotal = deliveries.length;
    const resumeStudentId = String(input.resumeStudentId || "");
    const resumeIndex = resumeStudentId
      ? deliveries.findIndex(delivery => String(delivery.student.id) === resumeStudentId)
      : 0;
    if (resumeStudentId && resumeIndex < 0) return reply({ error: "L’élève choisi pour la reprise n’est plus dans les destinataires" }, 400);
    const campaignDeliveries = deliveries.slice(Math.max(0, resumeIndex));
    const total = campaignDeliveries.length;
    if (total > 450) return reply({ error: "Plus de 450 e-mails sur une campagne : séparez l’envoi aux élèves et aux familles" }, 400);
    const batchSize = Math.min(100, Math.max(1, Math.floor(Number(input.batchSize) || 100)));
    const batchOffset = Math.max(0, Math.floor(Number(input.batchOffset) || 0));
    // Toutes les adresses d'un même élève restent dans le même lot. Un élève et ses parents
    // ne seront donc jamais séparés uniquement parce que la limite de 100 tombe entre eux.
    let batchEnd = batchOffset;
    while (batchEnd < campaignDeliveries.length) {
      const studentId = String(campaignDeliveries[batchEnd].student.id || "");
      let studentEnd = batchEnd + 1;
      while (studentEnd < campaignDeliveries.length && String(campaignDeliveries[studentEnd].student.id || "") === studentId) studentEnd++;
      if (batchEnd > batchOffset && studentEnd - batchOffset > batchSize) break;
      batchEnd = studentEnd;
      if (batchEnd - batchOffset >= batchSize) break;
    }
    const batchDeliveries = campaignDeliveries.slice(batchOffset, batchEnd);

    const campaignId = requestId;
    if (batchOffset === 0) {
      const { error: campaignError } = await admin.from("eps_email_campaigns").upsert({
        id: campaignId, institution_id: institutionId, user_id: user.id,
        sender_email: teacherEmail, sender_name: String(input.senderName || ""), source: "AS", channel: "as_account",
        reason, recipient_filter: recipientFilter, audience, subject, message_template: message,
        attachment_name: attachmentNames, status: "sending"
      }, { onConflict: "id" });
      if (campaignError) return reply({ error: `Historique e-mail indisponible : ${campaignError.message}` }, 500);
      if (missing.length) {
        const missingRows = missing.map(item => ({
          campaign_id: campaignId, institution_id: institutionId, student_id: String(item.id || "") || null,
          student_name: item.name, recipient_type: "unknown", subject_text: subject, message_text: message, status: "missing"
        }));
        const { error: missingError } = await admin.from("eps_email_deliveries").insert(missingRows);
        if (missingError) return reply({ error: `Historique e-mail indisponible : ${missingError.message}` }, 500);
      }
    }
    if (background) {
      return await startBackground(reply, {
        campaignId, institutionId, userId: user.id, mode: "global", replyTo: teacherEmail,
        attachments: storedAttachments, missing,
        items: campaignDeliveries.map(delivery => {
          const orderedSlots = [...delivery.slots].sort((a, b) => activityLine(a).localeCompare(activityLine(b), "fr"));
          const activityList = orderedSlots.map(activityLine).join("\n");
          const referenceSlot = orderedSlots[0] || {};
          return {
            recipient: delivery.recipient, recipientType: delivery.recipientType, student: delivery.student,
            subject: replaceTokens(subject, delivery.student, referenceSlot, activityList),
            message: replaceTokens(message, delivery.student, referenceSlot, activityList)
          };
        })
      });
    }

    let sent = 0, failed = 0;
    const failures: Array<{recipient:string;studentId:string;studentName:string;error:string}> = [];
    const historyRows: Array<Record<string,unknown>> = [];
    let attempted = 0;
    for (const delivery of batchDeliveries) {
      try {
        const orderedSlots = [...delivery.slots].sort((a, b) => activityLine(a).localeCompare(activityLine(b), "fr"));
        const activityList = orderedSlots.map(activityLine).join("\n");
        const referenceSlot = orderedSlots[0] || {};
        const personalizedSubject = replaceTokens(subject, delivery.student, referenceSlot, activityList);
        const personalizedMessage = replaceTokens(message, delivery.student, referenceSlot, activityList);
        const html = `<div style="font-family:Arial,sans-serif;line-height:1.55;color:#173a57">${personalizedMessage.split(/\r?\n/).map(line => line ? `<p style="margin:0 0 10px">${escapeHtml(line)}</p>` : `<div style="height:6px"></div>`).join("")}</div>`;
        await mailer.sendMail({
          from: `"ASLVH" <${GMAIL_USER}>`, to: delivery.recipient, replyTo: teacherEmail,
          subject: personalizedSubject, html,
          attachments: mailAttachments.length ? mailAttachments : undefined
        });
        sent++;
        historyRows.push({
          campaign_id: campaignId, institution_id: institutionId, student_id: String(delivery.student.id || "") || null,
          student_name: `${String(delivery.student.last_name || "").toLocaleUpperCase("fr-FR")} ${formatFirstName(delivery.student.first_name)}`.trim(),
          division: String(delivery.student.division || ""), recipient_email: delivery.recipient, recipient_type: delivery.recipientType,
          subject_text: personalizedSubject, message_text: personalizedMessage, status: "sent", sent_at: new Date().toISOString()
        });
      } catch (error) {
        failed++;
        failures.push({
          recipient: delivery.recipient,
          studentId: String(delivery.student.id || ""),
          studentName: `${String(delivery.student.last_name || "").toLocaleUpperCase("fr-FR")} ${formatFirstName(delivery.student.first_name)}`.trim(),
          error: String(error).slice(0, 300)
        });
        const orderedSlots = [...delivery.slots].sort((a, b) => activityLine(a).localeCompare(activityLine(b), "fr"));
        const activityList = orderedSlots.map(activityLine).join("\n");
        const referenceSlot = orderedSlots[0] || {};
        historyRows.push({
          campaign_id: campaignId, institution_id: institutionId, student_id: String(delivery.student.id || "") || null,
          student_name: `${String(delivery.student.last_name || "").toLocaleUpperCase("fr-FR")} ${formatFirstName(delivery.student.first_name)}`.trim(),
          division: String(delivery.student.division || ""), recipient_email: delivery.recipient, recipient_type: delivery.recipientType,
          subject_text: replaceTokens(subject, delivery.student, referenceSlot, activityList),
          message_text: replaceTokens(message, delivery.student, referenceSlot, activityList), status: "failed",
          error_message: String(error).slice(0, 300)
        });
        attempted++;
        break;
      }
      attempted++;
      if (attempted < batchDeliveries.length) await new Promise(resolve => setTimeout(resolve, 500));
    }
    if (historyRows.length) {
      const { error: deliveryError } = await admin.from("eps_email_deliveries").upsert(historyRows, {
        onConflict: "campaign_id,student_id,recipient_email"
      });
      if (deliveryError) return reply({ error: `Les e-mails sont partis mais leur historique n’a pas pu être enregistré : ${deliveryError.message}` }, 500);
    }
    const nextOffset = batchOffset + attempted;
    const { data: historyCounts, error: countError } = await admin.from("eps_email_deliveries")
      .select("status").eq("campaign_id", campaignId);
    if (countError) return reply({ error: `Historique e-mail incomplet : ${countError.message}` }, 500);
    const sentTotal = (historyCounts || []).filter(item => item.status === "sent").length;
    const failedTotal = (historyCounts || []).filter(item => item.status === "failed").length;
    const missingTotal = (historyCounts || []).filter(item => item.status === "missing").length;
    const hasMore = nextOffset < total;
    const campaignStatus = failedTotal ? (sentTotal ? "partial" : "failed") : hasMore ? "sending" : "sent";
    const { error: updateError } = await admin.from("eps_email_campaigns").update({
      status: campaignStatus, sent_count: sentTotal, failed_count: failedTotal, missing_count: missingTotal,
      completed_at: hasMore && !failedTotal ? null : new Date().toISOString()
    }).eq("id", campaignId);
    if (updateError) return reply({ error: `Historique e-mail incomplet : ${updateError.message}` }, 500);
    return reply({
      ok: failed === 0, sent, failed, missing, failures, total, grandTotal,
      processed: batchDeliveries.length, batchOffset, batchSize,
      nextOffset, hasMore: nextOffset < total, resumeStudentId
    });
  }

  const { data: slot, error: slotError } = await admin.from("unss_slots")
    .select("id,user_id,institution_id,assigned_teacher_id,activity_name,day_of_week,start_time,end_time,responsible_teacher,deleted")
    .eq("id", slotId).maybeSingle();
  if (slotError) return reply({ error: slotError.message }, 500);
  if (!slot || slot.deleted) return reply({ error: "Créneau introuvable" }, 404);
  // Le responsable conserve naturellement la main sur son créneau. L'administrateur de
  // l'établissement peut aussi intervenir depuis son propre compte (remplacement, urgence,
  // annulation générale). Un collègue ordinaire du même établissement reste refusé.
  let autorise = slot.assigned_teacher_id ? slot.assigned_teacher_id === user.id : slot.user_id === user.id;
  if (!autorise) {
    const { data: adminContext, error: adminError } = await admin.rpc("eps_admin_target", { p_actor: user.id });
    autorise = !adminError && Boolean(adminContext?.institution_id) && adminContext.institution_id === slot.institution_id;
  }
  if (!autorise) return reply({ error: "Seuls le professeur responsable ou l’administrateur de l’établissement peuvent envoyer depuis ce créneau" }, 403);
  let ids: string[] = [];
  if (removalMode) {
    const studentId = String(input.studentId || ""), membershipId = String(input.membershipId || "");
    if (!studentId || !membershipId) return reply({ error: "Élève ou inscription manquante" }, 400);
    // L'inscription est conservée en suppression logique. Elle prouve que l'élève appartenait
    // bien à ce créneau, même si le mail est demandé juste après son retrait.
    const { data: membership, error: membershipError } = await admin.from("unss_memberships")
      .select("id,student_id,slot_id").eq("id", membershipId).maybeSingle();
    if (membershipError) return reply({ error: membershipError.message }, 500);
    if (!membership || String(membership.slot_id) !== slotId || String(membership.student_id) !== studentId) {
      return reply({ error: "Cette inscription ne correspond pas au créneau sélectionné" }, 403);
    }
    ids = [studentId];
  } else {
    const { data: memberships, error: membershipError } = await admin.from("unss_memberships")
      .select("student_id").eq("slot_id", slotId).eq("deleted", false);
    if (membershipError) return reply({ error: membershipError.message }, 500);
    ids = [...new Set((memberships || []).map(m => String(m.student_id || "")).filter(Boolean))];
  }
  if (!ids.length) return reply({ ok: true, sent: 0, failed: 0, missing: [] });
  const { data: students, error: studentError } = await admin.from("unss_students")
    .select("id,last_name,first_name,division,student_email,parent_email").in("id", ids)
    .eq("institution_id", slot.institution_id).eq("deleted", false);
  if (studentError) return reply({ error: studentError.message }, 500);

  type Delivery = { recipient: string; recipientType: "student"|"parent"|"unknown"; student: Record<string,unknown> };
  const deliveries: Delivery[] = [], missing: Array<{id:unknown,name:string}> = [], seen = new Set<string>();
  for (const student of students || []) {
    const studentEmails = emails(student.student_email), parentEmails = emails(student.parent_email);
    const chosen = audience === "students" ? studentEmails : audience === "parents" || audience === "parents_personalized" ? parentEmails : [...studentEmails, ...parentEmails];
    if (!chosen.length) missing.push({ id: student.id, name: `${student.first_name || ""} ${student.last_name || ""}`.trim() });
    for (const recipient of chosen) {
      const key = audience === "parents_personalized" ? `${student.id}|${recipient}` : recipient;
      const recipientType = studentEmails.includes(recipient) ? "student" : parentEmails.includes(recipient) ? "parent" : "unknown";
      if (!seen.has(key)) { seen.add(key); deliveries.push({ recipient, recipientType, student }); }
    }
  }
  if (deliveries.length > 150) return reply({ error: "Plus de 150 e-mails : réduisez le nombre de destinataires" }, 400);

  const { error: slotCampaignError } = await admin.from("eps_email_campaigns").insert({
    id: requestId, institution_id: slot.institution_id, user_id: user.id,
    sender_email: teacherEmail, sender_name: String(input.senderName || slot.responsible_teacher || ""),
    source: "AS", channel: "as_account", reason: removalMode ? `removal_${String(input.removalReason || "free")}` : String(input.template || "information"),
    recipient_filter: removalMode ? `removed:${slot.id}:${ids[0]}` : `slot:${slot.id}`, audience, subject, message_template: message,
    attachment_name: attachmentNames, status: "sending"
  });
  if (slotCampaignError) return reply({ error: `Historique e-mail indisponible : ${slotCampaignError.message}` }, 500);
  if (missing.length) {
    const { error: missingError } = await admin.from("eps_email_deliveries").insert(missing.map(item => ({
      campaign_id: requestId, institution_id: slot.institution_id, student_id: String(item.id || "") || null,
      student_name: item.name, recipient_type: "unknown", subject_text: subject, message_text: message, status: "missing"
    })));
    if (missingError) return reply({ error: `Historique e-mail indisponible : ${missingError.message}` }, 500);
  }
  if (background) {
    return await startBackground(reply, {
      campaignId: requestId, institutionId: slot.institution_id, userId: user.id, mode: removalMode ? "removal" : "slot",
      replyTo: teacherEmail, attachments: storedAttachments, missing,
      items: deliveries.map(delivery => ({
        recipient: delivery.recipient, recipientType: delivery.recipientType, student: delivery.student,
        subject: replaceTokens(subject, delivery.student, slot), message: replaceTokens(message, delivery.student, slot)
      }))
    });
  }

  let sent = 0, failed = 0;
  const failures: Array<{recipient:string,error:string}> = [];
  const slotHistoryRows: Array<Record<string,unknown>> = [];
  for (let start = 0; start < deliveries.length; start += 2) {
    const batch = deliveries.slice(start, start + 2);
    await Promise.all(batch.map(async delivery => {
      try {
        const personalizedSubject = replaceTokens(subject, delivery.student, slot);
        const personalizedMessage = replaceTokens(message, delivery.student, slot);
        const html = `<div style="font-family:Arial,sans-serif;line-height:1.55;color:#173a57">${personalizedMessage.split(/\r?\n/).map(line => line ? `<p style="margin:0 0 10px">${escapeHtml(line)}</p>` : `<div style="height:6px"></div>`).join("")}</div>`;
        await mailer.sendMail({
          from: `"ASLVH" <${GMAIL_USER}>`,
          to: delivery.recipient,
          replyTo: teacherEmail,
          subject: personalizedSubject,
          html,
          attachments: mailAttachments.length ? mailAttachments : undefined
        });
        sent++;
        slotHistoryRows.push({
          campaign_id: requestId, institution_id: slot.institution_id, student_id: String(delivery.student.id || "") || null,
          student_name: `${String(delivery.student.last_name || "").toLocaleUpperCase("fr-FR")} ${formatFirstName(delivery.student.first_name)}`.trim(),
          division: String(delivery.student.division || ""), recipient_email: delivery.recipient, recipient_type: delivery.recipientType,
          subject_text: personalizedSubject, message_text: personalizedMessage, status: "sent", sent_at: new Date().toISOString()
        });
      } catch (error) {
        failed++; failures.push({ recipient: delivery.recipient, error: String(error).slice(0, 300) });
        slotHistoryRows.push({
          campaign_id: requestId, institution_id: slot.institution_id, student_id: String(delivery.student.id || "") || null,
          student_name: `${String(delivery.student.last_name || "").toLocaleUpperCase("fr-FR")} ${formatFirstName(delivery.student.first_name)}`.trim(),
          division: String(delivery.student.division || ""), recipient_email: delivery.recipient, recipient_type: delivery.recipientType,
          subject_text: replaceTokens(subject, delivery.student, slot), message_text: replaceTokens(message, delivery.student, slot),
          status: "failed", error_message: String(error).slice(0, 300)
        });
      }
    }));
    if (start + 2 < deliveries.length) await new Promise(resolve => setTimeout(resolve, 550));
  }
  if (slotHistoryRows.length) {
    const { error: slotHistoryError } = await admin.from("eps_email_deliveries").insert(slotHistoryRows);
    if (slotHistoryError) return reply({ error: `Les e-mails sont partis mais leur historique n’a pas pu être enregistré : ${slotHistoryError.message}` }, 500);
  }
  const slotStatus = failed ? (sent ? "partial" : "failed") : "sent";
  const { error: slotCampaignUpdateError } = await admin.from("eps_email_campaigns").update({
    status: slotStatus, sent_count: sent, failed_count: failed, missing_count: missing.length, completed_at: new Date().toISOString()
  }).eq("id", requestId);
  if (slotCampaignUpdateError) return reply({ error: `Historique e-mail incomplet : ${slotCampaignUpdateError.message}` }, 500);
  return reply({ ok: failed === 0, sent, failed, missing, failures });
});
