/*
 * E-mails d'absence AS aux parents, appel par appel.
 *
 * Toute absence saisie entre dans unss_absence_email_queue (declencheur SQL), que le professeur
 * demande l'envoi ou non. Rien ne part donc sans un clic sur « Envoyer le mail d'absence », et
 * seul l'appel clique est traite. Il n'existe volontairement plus de relais automatique propre a
 * ces messages : debloque, il enverrait des centaines d'absences jamais demandees (incident du
 * 18/12/2026).
 *
 * Deux facons d'envoyer :
 *   - background: true  -> les messages de l'appel rejoignent la file des e-mails AS
 *     (eps_email_jobs / eps_email_outbox, envoyee par eps-as-slot-email) : paquets de 10, une
 *     demi-seconde entre deux messages, arret au premier refus de Gmail, fenetre « E-mails
 *     envoyes » sur le site et l'application, meme page fermee ;
 *   - sinon (anciennes versions de l'app, ou file indisponible) : envoi direct, lui aussi espace
 *     d'une demi-seconde et arrete au premier refus de Gmail.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const GMAIL_USER = Deno.env.get("EPS_GMAIL_USER")!;
const GMAIL_APP_PASSWORD = Deno.env.get("EPS_GMAIL_APP_PASSWORD")!;
const WEB_ORIGIN = Deno.env.get("EPS_WEB_ORIGIN") || "";
const TIME_ZONE = Deno.env.get("EPS_TIME_ZONE") || "Africa/Casablanca";

if (!GMAIL_USER || !GMAIL_APP_PASSWORD) throw new Error("EPS_GMAIL_USER et EPS_GMAIL_APP_PASSWORD sont obligatoires");

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const auth = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const mailer = nodemailer.createTransport({
  host: "smtp.gmail.com", port: 465, secure: true,
  auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD.replace(/\s+/g, "") }
});
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Ecart entre deux messages : une rafale depuis le meme compte ressemble a du spam. */
const ESPACEMENT_MS = 500;
const SLOT_WORKER_URL = `${SUPABASE_URL}/functions/v1/eps-as-slot-email`;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function inBackground(task: Promise<unknown>) {
  const guarded = task.catch(error => console.error("Envoi absences en arrière-plan :", error));
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(guarded);
  return guarded;
}

const escapeHtml = (value: unknown) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#039;");

function headers(origin: string | null) {
  const h: Record<string,string> = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
  if (origin && (!WEB_ORIGIN || origin === WEB_ORIGIN)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

type QueueItem = { id: string; attendance_id: string; session_id: string; student_id: string; recipient: string; attempts: number };
type Message = { studentName: string; activity: string; date: string; subject: string; html: string; text: string };

/**
 * Le message d'une ligne de file, ou null si elle n'a plus lieu d'etre (eleve present, appel
 * d'un autre compte, seance ou eleve disparus).
 */
async function composer(item: QueueItem, userId: string): Promise<Message | null> {
  const [{ data: attendance }, { data: session }, { data: student }] = await Promise.all([
    admin.from("unss_attendance").select("id,present,session_id,student_id,user_id").eq("id", item.attendance_id).maybeSingle(),
    admin.from("unss_sessions").select("id,group_id,slot_id,date_epoch_millis").eq("id", item.session_id).maybeSingle(),
    admin.from("unss_students").select("id,last_name,first_name").eq("id", item.student_id).maybeSingle()
  ]);
  if (!attendance || attendance.present || attendance.user_id !== userId || !session || !student) return null;
  const source = session.slot_id
    ? await admin.from("unss_slots").select("activity_name,start_time,responsible_teacher").eq("id", session.slot_id).maybeSingle()
    : await admin.from("unss_groups").select("activity_name,start_time,responsible_teacher").eq("id", session.group_id).maybeSingle();
  const group = source.data;
  const date = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, dateStyle: "full" }).format(new Date(Number(session.date_epoch_millis)));
  const firstName = String(student.first_name || "").trim().toLocaleLowerCase("fr-FR")
    .replace(/(^|[\s'’\-])([a-zà-öø-ÿ])/g, (_match, separator, letter) => `${separator}${letter.toLocaleUpperCase("fr-FR")}`);
  const studentName = `${String(student.last_name || "").trim().toLocaleUpperCase("fr-FR")} ${firstName}`.trim();
  const activity = group?.activity_name || "Association Sportive";
  const teacherName = String(group?.responsible_teacher || "").trim();
  const withoutTitle = teacherName.replace(/^(?:M\.?|Mme\.?|Mlle\.?|Monsieur|Madame|Mademoiselle)\s+/i, "");
  const confirmedMadame = /(?:^|[\s.,;@-])(?:eisenmann|schmitt|thooris)(?:[a-z]?@|$|[\s.,;-])/i.test(withoutTitle);
  const teacher = confirmedMadame ? `Mme ${withoutTitle}` : teacherName && /^(?:M\.?|Mme\.?|Mlle\.?|Monsieur|Madame|Mademoiselle)\s+/i.test(teacherName)
    ? teacherName : teacherName ? `M. ${teacherName}` : "Le professeur EPS";
  const heure = group?.start_time ? ` à ${group.start_time}` : "";
  const subject = `Absence AS - ${studentName} - ${date}`;
  const html = `<p>Bonjour,</p><p>Nous vous informons que <strong>${escapeHtml(studentName)}</strong> a été déclaré(e) absent(e) à la séance <strong>${escapeHtml(activity)}</strong> du <strong>${escapeHtml(date)}</strong>${group?.start_time ? ` à <strong>${escapeHtml(group.start_time)}</strong>` : ""}.</p><p>Ce message est à vocation informative. Merci de ne pas y répondre.</p><p>Cordialement,<br>${escapeHtml(teacher)}<br>Association Sportive – Cité scolaire Victor-Hugo</p>`;
  const text = `Bonjour,\n\nNous vous informons que ${studentName} a été déclaré(e) absent(e) à la séance ${activity} du ${date}${heure}.\n\nCe message est à vocation informative. Merci de ne pas y répondre.\n\nCordialement,\n${teacher}\nAssociation Sportive – Cité scolaire Victor-Hugo`;
  return { studentName, activity, date, subject, html, text };
}

const annuler = (id: string) =>
  admin.from("unss_absence_email_queue").update({ status: "cancelled", last_error: null }).eq("id", id);

/** Relance l'envoi de la file des e-mails AS ; le relais pg_cron reprend de toute facon sous 30 s. */
async function reveillerFile() {
  try {
    await fetch(SLOT_WORKER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ANON_KEY}`, apikey: ANON_KEY },
      body: JSON.stringify({ mode: "worker" }),
      signal: AbortSignal.timeout(8000)
    });
  } catch (error) {
    console.warn("File non reveillee, le relais automatique reprendra :", String(error));
  }
}

/**
 * Depose les absences de l'appel dans la file des e-mails AS. Rend le bilan, ou null si la file
 * n'est pas utilisable : l'appelant envoie alors directement.
 */
async function deposer(queue: QueueItem[], user: { id: string; email?: string }, sender: string) {
  const { data: profil } = await admin.from("profiles").select("institution_id").eq("id", user.id).maybeSingle();
  const institutionId = String(profil?.institution_id || "");
  if (!institutionId) return null;

  const messages: Array<{ item: QueueItem; message: Message }> = [];
  let cancelled = 0;
  for (const item of queue) {
    const message = await composer(item, user.id);
    if (!message) { await annuler(item.id); cancelled++; continue; }
    messages.push({ item, message });
  }
  if (!messages.length) return { queued: false, total: 0, cancelled };

  const campaignId = crypto.randomUUID();
  const premier = messages[0].message;
  const objet = `Absences AS – ${premier.activity} – ${premier.date}`;
  const { error: campaignError } = await admin.from("eps_email_campaigns").insert({
    id: campaignId, institution_id: institutionId, user_id: user.id, sender_email: sender, sender_name: "ASLVH",
    source: "AS", channel: "as_account", reason: "absence", recipient_filter: `absence:${messages[0].item.session_id}`,
    audience: "parent", subject: objet, message_template: premier.text, status: "sending"
  });
  if (campaignError) { console.error("Campagne d'absence refusee :", campaignError.message); return null; }
  const { error: jobError } = await admin.from("eps_email_jobs").insert({
    campaign_id: campaignId, user_id: user.id, institution_id: institutionId, mode: "absence",
    status: "queued", total: messages.length, reply_to: sender
  });
  const outbox = messages.map(({ item, message }, position) => ({
    campaign_id: campaignId, position, student_id: item.student_id, student_name: message.studentName,
    recipient_email: item.recipient, recipient_type: "parent", subject_text: message.subject,
    message_text: message.text, message_html: message.html, absence_queue_id: item.id
  }));
  const { error: outboxError } = jobError ? { error: jobError } : await admin.from("eps_email_outbox").insert(outbox);
  if (outboxError) {
    // La campagne vient d'etre creee par cette demande et n'a rien envoye : on la retire, et
    // l'envoi direct prend le relais.
    console.error("File des e-mails AS indisponible :", outboxError.message);
    await admin.from("eps_email_campaigns").delete().eq("id", campaignId);
    return null;
  }
  // En file : la ligne n'est plus proposee a un nouveau clic tant que la file la traite.
  for (const { item } of messages) {
    await admin.from("unss_absence_email_queue")
      .update({ status: "sending", attempts: item.attempts + 1, last_error: null }).eq("id", item.id);
  }
  inBackground(reveillerFile());
  return { queued: true, total: messages.length, cancelled, campaignId };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const h = headers(origin);
  const reply = (body: unknown, status=200) => new Response(JSON.stringify(body), { status, headers: h });
  if (origin && WEB_ORIGIN && origin !== WEB_ORIGIN) return reply({ error: "Origine refusee" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return reply({ error: "POST requis" }, 405);

  let input: Record<string,unknown>;
  try { input = await req.json(); } catch { return reply({ error: "Corps JSON invalide" }, 400); }
  // L'ancien relais automatique n'est plus servi : il enverrait toutes les absences en file.
  if (input.mode === "worker") return reply({ error: "Relais desactive : l'envoi se fait appel par appel." }, 410);

  const match = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  if (!match) return reply({ error: "Connexion requise" }, 401);
  const { data: userData, error: userError } = await auth.auth.getUser(match[1]);
  const user = userData?.user || null;
  if (userError || !user) return reply({ error: "Connexion expiree" }, 401);
  const sessionId = String(input.sessionId || "").trim();
  if (!sessionId) return reply({ error: "Séance obligatoire" }, 400);
  const sender = EMAIL.test(String(user.email || "").trim()) ? String(user.email).trim().toLowerCase() : GMAIL_USER;

  // Les lignes de CET appel encore a envoyer. "sending" sans message vivant dans la file des
  // e-mails AS est une ligne restee bloquee (envoi interrompu) : elle est reproposee.
  const { data: lignes, error: queueError } = await admin.from("unss_absence_email_queue")
    .select("id,attendance_id,session_id,student_id,recipient,attempts,status")
    .eq("user_id", user.id).eq("session_id", sessionId)
    .in("status", ["pending", "failed", "sending"]).order("created_at").limit(100);
  if (queueError) return reply({ error: queueError.message }, 500);
  let queue = (lignes || []) as Array<QueueItem & { status: string }>;
  const bloquees = queue.filter(l => l.status === "sending").map(l => l.id);
  if (bloquees.length) {
    const { data: vivantes, error: outboxReadError } = await admin.from("eps_email_outbox")
      .select("absence_queue_id,campaign_id").in("absence_queue_id", bloquees).in("status", ["queued", "sending"]);
    // Un message n'est vivant que si sa campagne avance, ou attend une reprise encore proposee
    // (interrompue et fenetre pas fermee). Fermee sans reprise : la ligne est reproposee.
    const campagnes = [...new Set((vivantes || []).map(v => String(v.campaign_id)))];
    const { data: jobs } = campagnes.length
      ? await admin.from("eps_email_jobs").select("campaign_id,status,acknowledged_at").in("campaign_id", campagnes)
      : { data: [] as Array<{ campaign_id: string; status: string; acknowledged_at: string | null }> };
    const enCours = new Set((jobs || []).filter(j => ["queued", "running"].includes(j.status)
      || (j.status === "paused" && !j.acknowledged_at)).map(j => String(j.campaign_id)));
    // Sans la colonne (SQL pas encore lance), on ne touche pas aux lignes "sending".
    const actives = new Set(outboxReadError ? bloquees
      : (vivantes || []).filter(v => enCours.has(String(v.campaign_id))).map(v => String(v.absence_queue_id)));
    queue = queue.filter(l => !(l.status === "sending" && actives.has(l.id)));
  }
  if (!queue.length) return reply({ ok: true, queued: false, sent: 0, failed: 0, cancelled: 0, pending: 0 });

  if (input.background === true) {
    const bilan = await deposer(queue, user, sender);
    if (bilan) return reply({ ok: true, ...bilan, sent: 0, failed: 0 }, bilan.queued ? 202 : 200);
  }

  // Envoi direct, espace, arrete au premier refus de Gmail : la suite reste en file pour un
  // nouvel essai, et personne ne recoit deux fois le meme message.
  let sent = 0, failed = 0, cancelled = 0, stopped = false;
  for (let index = 0; index < queue.length; index++) {
    const item = queue[index];
    await admin.from("unss_absence_email_queue").update({ status: "sending", attempts: item.attempts + 1, last_error: null }).eq("id", item.id);
    let message: Message | null;
    try { message = await composer(item, user.id); }
    catch (error) {
      await admin.from("unss_absence_email_queue").update({ status: "failed", last_error: String(error).slice(0, 500) }).eq("id", item.id);
      failed++; stopped = true; break;
    }
    if (!message) { await annuler(item.id); cancelled++; continue; }
    if (sent) await sleep(ESPACEMENT_MS);
    try {
      await mailer.sendMail({
        from: `"ASLVH" <${GMAIL_USER}>`, to: item.recipient, replyTo: sender, subject: message.subject, html: message.html,
        headers: { "X-ASLVH-Queue-ID": String(item.id) }
      });
      await admin.from("unss_absence_email_queue").update({ status: "sent", sent_at: new Date().toISOString(), last_error: null }).eq("id", item.id);
      sent++;
    } catch (error) {
      await admin.from("unss_absence_email_queue").update({ status: "failed", last_error: String(error).slice(0, 500) }).eq("id", item.id);
      failed++; stopped = index < queue.length - 1; break;
    }
  }
  return reply({ ok: true, sent, failed, cancelled, stopped, pending: queue.length });
});
