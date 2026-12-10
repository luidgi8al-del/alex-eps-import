import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const GMAIL_USER = Deno.env.get("EPS_GMAIL_USER")!;
const GMAIL_APP_PASSWORD = Deno.env.get("EPS_GMAIL_APP_PASSWORD")!;
const WEB_ORIGIN = Deno.env.get("EPS_WEB_ORIGIN") || "";
const TIME_ZONE = Deno.env.get("EPS_TIME_ZONE") || "Africa/Casablanca";
const WORKER_SECRET = Deno.env.get("EPS_ABSENCE_WORKER_SECRET") || "";

if (!GMAIL_USER || !GMAIL_APP_PASSWORD) throw new Error("EPS_GMAIL_USER et EPS_GMAIL_APP_PASSWORD sont obligatoires");

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const auth = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const mailer = nodemailer.createTransport({
  host: "smtp.gmail.com", port: 465, secure: true,
  auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD.replace(/\s+/g, "") }
});
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const h = headers(origin);
  const reply = (body: unknown, status=200) => new Response(JSON.stringify(body), { status, headers: h });
  if (origin && WEB_ORIGIN && origin !== WEB_ORIGIN) return reply({ error: "Origine refusee" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return reply({ error: "POST requis" }, 405);

  let input: Record<string,unknown>;
  try { input = await req.json(); } catch { return reply({ error: "Corps JSON invalide" }, 400); }
  const workerMode = input.mode === "worker";
  if (workerMode && (!WORKER_SECRET || req.headers.get("x-eps-absence-worker-secret") !== WORKER_SECRET)) return reply({ error: "Worker non autorisé" }, 401);
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  let user: { id: string; email?: string } | null = null;
  if (!workerMode) {
    if (!match) return reply({ error: "Connexion requise" }, 401);
    const { data: userData, error: userError } = await auth.auth.getUser(match[1]);
    user = userData?.user || null;
    if (userError || !user) return reply({ error: "Connexion expiree" }, 401);
  }
  const sessionId = String(input.sessionId || "").trim();
  if (!workerMode && !sessionId) return reply({ error: "Séance obligatoire" }, 400);
  if (input.background === true && !workerMode) return reply({ ok: true, queued: true }, 202);

  let queueQuery = admin.from("unss_absence_email_queue")
    .select("*").in("status", ["pending", "failed"])
    .lt("attempts", 4).order("created_at").limit(workerMode ? 100 : 50);
  if (!workerMode) queueQuery = queueQuery.eq("user_id", user!.id).eq("session_id", sessionId);
  const { data: queue, error: queueError } = await queueQuery;
  if (queueError) return reply({ error: queueError.message }, 500);

  let sent = 0, failed = 0, cancelled = 0;
  for (const item of queue || []) {
    await admin.from("unss_absence_email_queue").update({ status: "sending", attempts: item.attempts + 1, last_error: null }).eq("id", item.id);
    try {
      const [{ data: attendance }, { data: session }, { data: student }] = await Promise.all([
        admin.from("unss_attendance").select("id,present,session_id,student_id,user_id").eq("id", item.attendance_id).maybeSingle(),
        admin.from("unss_sessions").select("id,group_id,slot_id,date_epoch_millis").eq("id", item.session_id).maybeSingle(),
        admin.from("unss_students").select("id,last_name,first_name").eq("id", item.student_id).maybeSingle()
      ]);
      if (!attendance || attendance.present || (!workerMode && attendance.user_id !== user!.id) || !session || !student) {
        await admin.from("unss_absence_email_queue").update({ status: "cancelled", last_error: null }).eq("id", item.id);
        cancelled++;
        continue;
      }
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
      const subject = `Absence AS - ${studentName} - ${date}`;
      const html = `<p>Bonjour,</p><p>Nous vous informons que <strong>${escapeHtml(studentName)}</strong> a été déclaré(e) absent(e) à la séance <strong>${escapeHtml(activity)}</strong> du <strong>${escapeHtml(date)}</strong>${group?.start_time ? ` à <strong>${escapeHtml(group.start_time)}</strong>` : ""}.</p><p>Ce message est à vocation informative. Merci de ne pas y répondre.</p><p>Cordialement,<br>${escapeHtml(teacher)}<br>Association Sportive – Cité scolaire Victor-Hugo</p>`;
      const sender = workerMode ? GMAIL_USER : (EMAIL.test(String(user!.email || "").trim()) ? String(user!.email).trim().toLowerCase() : GMAIL_USER);
      await mailer.sendMail({
        from: `"ASLVH" <${GMAIL_USER}>`, to: item.recipient, replyTo: sender, subject, html,
        headers: { "X-ASLVH-Queue-ID": String(item.id) }
      });
      await admin.from("unss_absence_email_queue").update({ status: "sent", sent_at: new Date().toISOString(), last_error: null }).eq("id", item.id);
      sent++;
    } catch (error) {
      await admin.from("unss_absence_email_queue").update({ status: "failed", last_error: String(error).slice(0, 500) }).eq("id", item.id);
      failed++;
    }
  }
  return reply({ ok: true, sent, failed, cancelled, pending: (queue || []).length });
});
