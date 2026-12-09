// Envoi en arriere-plan cote serveur (eps-as-slot-email) : base en memoire, faux Gmail, relais
// simule. Verifie qu'aucun message ne part deux fois, que la reprise et les pannes sont tenues,
// et que l'ancien envoi par lots reste intact. Aucun vrai e-mail.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
(async () => {
const src = path.join(__dirname, '..', 'supabase', 'functions', 'eps-as-slot-email', 'index.ts');
const here = fs.mkdtempSync(path.join(os.tmpdir(), 'eps-email-fond-'));
let code = fs.readFileSync(src, 'utf8')
  .replace(/^import \{ createClient \}.*$/m, 'const { createClient } = globalThis.__mock;')
  .replace(/^import nodemailer.*$/m, 'const nodemailer = globalThis.__mail;');
fs.writeFileSync(path.join(here, 'fn.ts'), code);

const realTimeout = globalThis.setTimeout; globalThis.setTimeout = (fn, ms) => realTimeout(fn, 0);
let db, ready, sentMails, failAt, users, fetchCalls;
function reset() {
  db = { eps_email_campaigns: [], eps_email_deliveries: [], eps_email_jobs: [], eps_email_outbox: [], unss_slots: [], unss_memberships: [], unss_students: [] };
  ready = true; sentMails = []; failAt = new Set(); fetchCalls = 0;
  db.unss_slots.push({ id: 's1', user_id: 'u1', institution_id: 'i1', assigned_teacher_id: 'u1', activity_name: 'Escalade', day_of_week: 'mercredi', start_time: '13:00', end_time: '15:00', responsible_teacher: 'M. Prof', deleted: false });
  db.unss_slots.push({ id: 's2', user_id: 'u1', institution_id: 'i1', assigned_teacher_id: 'u1', activity_name: 'Badminton', day_of_week: 'lundi', start_time: '12:00', end_time: '13:00', responsible_teacher: 'M. Prof', deleted: false });
}
users = { 'tok-u1': { id: 'u1', email: 'prof@example.org' }, 'tok-u2': { id: 'u2', email: 'autre@example.org' } };
function addStudents(n, slotIds = ['s1']) {
  for (let i = 0; i < n; i++) {
    const id = 'e' + String(i).padStart(3, '0');
    db.unss_students.push({ id, institution_id: 'i1', deleted: false, licensed: true, last_name: 'nom' + String(i).padStart(3, '0'), first_name: 'léa', division: '4B', student_email: `${id}@eleve.fr`, parent_email: i % 5 === 4 ? '' : `${id}@parent.fr` });
    for (const s of slotIds) db.unss_memberships.push({ id: 'm' + id + s, student_id: id, slot_id: s, deleted: false, enrolled_at: '2026-10-01T00:00:00Z' });
  }
}
const iso = () => new Date().toISOString();
function matches(row, filters) { return filters.every(f => f(row)); }
function parseOr(expr) {
  const parts = expr.split(/,(?=[a-z_]+\.)/);
  return row => parts.some(p => { const [col, op, ...rest] = p.split('.'); const val = rest.join('.').replace(/^"|"$/g, '');
    if (op === 'is' && val === 'null') return row[col] == null;
    if (op === 'lt') return row[col] != null && String(row[col]) < val;
    throw Error('or non gere ' + p); });
}
function builder(table) {
  const st = { op: 'select', filters: [], order: null, limit: null, single: false, ret: false, cols: '*', head: false, count: false };
  const b = {
    select(cols = '*', opts = {}) { if (st.op !== 'select') st.ret = true; st.cols = cols; st.head = !!opts.head; st.count = !!opts.count; return b; },
    eq(c, v) { st.filters.push(r => r[c] === v); return b; },
    in(c, vs) { st.filters.push(r => vs.includes(r[c])); return b; },
    or(e) { st.filters.push(parseOr(e)); return b; },
    order(c) { st.order = c; return b; }, limit(n) { st.limit = n; return b; },
    maybeSingle() { st.single = true; return b; },
    insert(v) { st.op = 'insert'; st.val = v; return b; },
    upsert(v, o) { st.op = 'upsert'; st.val = v; st.conflict = (o?.onConflict || 'id').split(','); return b; },
    update(v) { st.op = 'update'; st.val = v; return b; },
    delete() { st.op = 'delete'; return b; },
    then(ok, ko) { return Promise.resolve().then(() => run(table, st)).then(ok, ko); }
  };
  return b;
}
function project(rows, st) { if (st.single) return rows.length ? { ...rows[0] } : null; return rows.map(r => ({ ...r })); }
function run(table, st) {
  const rows = db[table]; if (!rows) return { data: null, error: { message: 'table inconnue ' + table } };
  if (st.op === 'select') {
    let out = rows.filter(r => matches(r, st.filters));
    if (st.order) out = [...out].sort((a, b) => typeof a[st.order] === 'number' ? a[st.order] - b[st.order] : String(a[st.order]).localeCompare(String(b[st.order])) || (a.position ?? 0) - (b.position ?? 0));
    if (st.limit != null) out = out.slice(0, st.limit);
    if (st.head) return { data: null, count: out.length, error: null };
    return { data: project(out, st), error: null };
  }
  if (st.op === 'insert') {
    const list = Array.isArray(st.val) ? st.val : [st.val];
    for (const v of list) {
      if (table === 'eps_email_jobs' && rows.some(r => r.campaign_id === v.campaign_id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
      if (table === 'eps_email_campaigns' && rows.some(r => r.id === v.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
    }
    for (const v of list) rows.push({ id: v.id || (table + rows.length + Math.random()), created_at: iso(), updated_at: iso(), attempts: 0, ...(table === 'eps_email_outbox' ? { status: 'queued' } : {}), ...v });
    return { data: null, error: null };
  }
  if (st.op === 'upsert') {
    const list = Array.isArray(st.val) ? st.val : [st.val];
    for (const v of list) { const ex = rows.find(r => st.conflict.every(k => r[k] === v[k] && v[k] != null)); if (ex) Object.assign(ex, v); else rows.push({ id: table + rows.length + Math.random(), created_at: iso(), ...v }); }
    return { data: null, error: null };
  }
  if (st.op === 'update') {
    const hit = rows.filter(r => matches(r, st.filters)); hit.forEach(r => Object.assign(r, st.val));
    return { data: st.ret ? project(hit, st) : null, error: null };
  }
  if (st.op === 'delete') {
    const hit = rows.filter(r => matches(r, st.filters));
    db[table] = rows.filter(r => !hit.includes(r));
    if (table === 'eps_email_jobs') db.eps_email_outbox = db.eps_email_outbox.filter(o => !hit.some(j => j.campaign_id === o.campaign_id));
    return { data: null, error: null };
  }
}
globalThis.__mock = { createClient: () => ({
  auth: { getUser: async t => users[t] ? { data: { user: users[t] }, error: null } : { data: { user: null }, error: { message: 'bad' } } },
  from: builder,
  rpc: async (name, args) => name === 'eps_admin_target' ? { data: args.p_actor === 'u1' ? { institution_id: 'i1' } : null, error: null }
    : name === 'eps_email_background_ready' ? (ready === 'missing' ? { data: null, error: { message: 'function does not exist' } } : { data: ready, error: null }) : { data: null, error: { message: 'rpc ' + name } }
}) };
globalThis.__mail = { createTransport: () => ({ sendMail: async m => { const n = sentMails.length + 1; if (failAt.has(n)) { failAt.delete(n); throw Error('454 Too many login attempts'); } sentMails.push(m); } }) };
let handler; const pending = [];
globalThis.EdgeRuntime = { waitUntil: p => pending.push(p) };
globalThis.Deno = { env: { get: k => ({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', SUPABASE_ANON_KEY: 'anon', EPS_GMAIL_USER: 'as@example.org', EPS_GMAIL_APP_PASSWORD: 'p' })[k] }, serve: h => { handler = h; } };
globalThis.fetch = async (url, opts) => { fetchCalls++; assert.equal(url, 'https://proj.supabase.co/functions/v1/eps-as-slot-email'); return handler(new Request(url, opts)); };
await import(require('node:url').pathToFileURL(path.join(here, 'fn.ts')).href);
async function drain() { for (let i = 0; i < 2000 && pending.length; i++) await pending.shift(); }
const call = async (body, token = 'tok-u1', headers = {}) => { const r = await handler(new Request('http://x', { method: 'POST', headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
const uuid = n => `123e4567-e89b-42d3-a456-${String(n).padStart(12, '0')}`;
const pdf = Buffer.from('%PDF-1.4 test').toString('base64');
let ok = 0; const t = async (name, fn) => { reset(); await fn(); ok++; console.log('OK', name); };

await t('capacites : schema absent -> background false', async () => {
  ready = 'missing'; assert.equal((await call({ mode: 'attachment_capabilities' })).body.background, false);
  ready = false; assert.equal((await call({ mode: 'attachment_capabilities' })).body.background, false);
});
await t('serveur non pret : background demande mais envoi immediat comme avant', async () => {
  addStudents(3); ready = false;
  const r = await call({ requestId: uuid(20), slotId: 's1', audience: 'students', subject: 'S', message: 'M', background: true });
  assert.equal(r.body.sent, 3); assert.equal(r.body.queued, undefined); assert.equal(db.eps_email_jobs.length, 0);
});
await t('capacites : background des que le schema est la', async () => {
  assert.equal((await call({ mode: 'attachment_capabilities' })).body.background, true);
});
await t('relais sans compte -> 202, autre mode sans compte -> 401', async () => {
  assert.equal((await call({ mode: 'worker' }, null)).status, 202);
  assert.equal((await call({ mode: 'attachment_capabilities' }, null)).status, 401);
  assert.equal((await call('pas du json')).status, 400);
});
await t('creneau en arriere-plan : tout part une fois, historique complet, file videe', async () => {
  addStudents(23);
  const r = await call({ requestId: uuid(1), slotId: 's1', audience: 'students', subject: 'Sortie {prenom}', message: 'Bonjour {enfant} ({classe})', background: true, attachments: [{ name: 'doc.pdf', type: 'application/pdf', content: pdf }] });
  assert.equal(r.status, 200); assert.equal(r.body.queued, true); assert.equal(r.body.total, 23);
  assert.ok(sentMails.length <= 10, 'au plus un paquet avant la reponse');
  await drain();
  assert.equal(sentMails.length, 23); assert.equal(new Set(sentMails.map(m => m.to)).size, 23);
  assert.equal(sentMails[0].subject, 'Sortie Léa'); assert.match(sentMails[0].html, /NOM000 Léa \(4B\)/);
  assert.equal(sentMails[0].replyTo, 'prof@example.org'); assert.equal(sentMails[0].attachments[0].contentType, 'application/pdf');
  assert.equal(sentMails[0].attachments[0].content.toString(), '%PDF-1.4 test');
  const job = db.eps_email_jobs[0]; assert.equal(job.status, 'done'); assert.equal(job.attachments, null); assert.ok(job.finished_at);
  assert.equal(db.eps_email_outbox.length, 0);
  const c = db.eps_email_campaigns[0]; assert.equal(c.status, 'sent'); assert.equal(c.sent_count, 23); assert.ok(c.completed_at);
  assert.equal(db.eps_email_deliveries.filter(d => d.status === 'sent').length, 23);
  assert.ok(fetchCalls >= 2, 'les paquets s enchainent tout seuls');
});
await t('global en arriere-plan : {creneaux}, ordre par eleve, sans adresse note', async () => {
  addStudents(30, ['s1', 's2']);
  const r = await call({ requestId: uuid(2), mode: 'global_confirmations', recipientFilter: 'all_retained', audience: 'parents', subject: 'Inscription', message: 'Créneaux :\n{creneaux}', background: true });
  assert.equal(r.body.queued, true); assert.equal(r.body.total, 24); assert.equal(r.body.missing.length, 6);
  await drain();
  assert.equal(sentMails.length, 24); assert.deepEqual(sentMails.map(m => m.to), [...sentMails.map(m => m.to)].sort());
  assert.match(sentMails[0].html, /Badminton — Lundi de 12h à 13h/); assert.match(sentMails[0].html, /Escalade — Mercredi de 13h à 15h/);
  const c = db.eps_email_campaigns[0]; assert.equal(c.status, 'sent'); assert.equal(c.sent_count, 24); assert.equal(c.missing_count, 6);
});
await t('Gmail refuse le 7e : arret, puis reprise par le professeur, aucun doublon', async () => {
  addStudents(15);
  failAt.add(7);
  await call({ requestId: uuid(3), slotId: 's1', audience: 'students', subject: 'S', message: 'M', background: true });
  await drain();
  assert.equal(sentMails.length, 6);
  const job = db.eps_email_jobs[0]; assert.equal(job.status, 'paused'); assert.match(job.error_message, /NOM006 Léa : Error: 454/);
  assert.equal(db.eps_email_campaigns[0].status, 'partial'); assert.equal(db.eps_email_campaigns[0].failed_count, 1);
  assert.equal((await call({ mode: 'resume_background', campaignId: uuid(3) }, 'tok-u2')).status, 404);
  const rr = await call({ mode: 'resume_background', campaignId: uuid(3) }); assert.equal(rr.body.resumed, true);
  await drain();
  assert.equal(sentMails.length, 15); assert.equal(new Set(sentMails.map(m => m.to)).size, 15);
  assert.equal(db.eps_email_jobs[0].status, 'done'); const c = db.eps_email_campaigns[0];
  assert.equal(c.status, 'sent'); assert.equal(c.sent_count, 15); assert.equal(c.failed_count, 0);
  assert.equal((await call({ mode: 'resume_background', campaignId: uuid(3) })).status, 409);
});
await t('reprise apres coupure : un message reste "sending", il repart', async () => {
  const id = uuid(4);
  db.eps_email_campaigns.push({ id, institution_id: 'i1', user_id: 'u1', status: 'sending' });
  db.eps_email_jobs.push({ campaign_id: id, user_id: 'u1', institution_id: 'i1', mode: 'slot', status: 'running', total: 3, attachments: null, reply_to: 'prof@example.org', attempts: 0, lease_until: '2000-01-01T00:00:00Z', created_at: iso() });
  ['a', 'b', 'c'].forEach((x, i) => db.eps_email_outbox.push({ id: 'o' + x, campaign_id: id, position: i, student_id: 'e' + x, student_name: 'X ' + x, recipient_email: x + '@ex.fr', recipient_type: 'student', subject_text: 'S', message_text: 'M', status: i === 0 ? 'sending' : 'queued' }));
  await call({ mode: 'worker' }, null); await drain();
  assert.deepEqual(sentMails.map(m => m.to), ['a@ex.fr', 'b@ex.fr', 'c@ex.fr']); assert.equal(db.eps_email_jobs[0].status, 'done');
  assert.equal(db.eps_email_campaigns[0].sent_count, 3);
});
await t('bail encore valide : un relais ne touche pas a une campagne en cours', async () => {
  const id = uuid(10);
  db.eps_email_campaigns.push({ id, institution_id: 'i1', user_id: 'u1', status: 'sending' });
  db.eps_email_jobs.push({ campaign_id: id, user_id: 'u1', institution_id: 'i1', mode: 'slot', status: 'running', total: 1, attempts: 0, lease_until: '2999-01-01T00:00:00Z', created_at: iso() });
  db.eps_email_outbox.push({ id: 'oz', campaign_id: id, position: 0, recipient_email: 'z@ex.fr', subject_text: 'S', message_text: 'M', status: 'queued' });
  await call({ mode: 'worker' }, null); await drain();
  assert.equal(sentMails.length, 0);
});
await t('deux relais en meme temps : le bail evite les doublons', async () => {
  addStudents(12);
  await call({ requestId: uuid(5), slotId: 's1', audience: 'students', subject: 'S', message: 'M', background: true });
  await Promise.all([call({ mode: 'worker' }, null), call({ mode: 'worker' }, null), call({ mode: 'worker' }, null)]);
  await drain();
  assert.equal(sentMails.length, 12); assert.equal(new Set(sentMails.map(m => m.to)).size, 12);
});
await t('meme demande renvoyee : pas de seconde file', async () => {
  addStudents(4);
  const body = { requestId: uuid(6), mode: 'global_confirmations', recipientFilter: 'all_retained', audience: 'students', subject: 'S', message: 'M', background: true };
  await call(body); await drain();
  const again = await call(body); assert.equal(again.body.queued, true); await drain();
  assert.equal(sentMails.length, 4); assert.equal(db.eps_email_jobs.length, 1);
});
await t('ancien client (sans background) : envoi par lots inchange', async () => {
  addStudents(5);
  const r = await call({ requestId: uuid(7), mode: 'global_confirmations', recipientFilter: 'all_retained', audience: 'students', subject: 'S', message: 'M', batchOffset: 0, batchSize: 10 });
  assert.equal(r.body.sent, 5); assert.equal(r.body.hasMore, false); assert.equal(db.eps_email_jobs.length, 0);
  const s = await call({ requestId: uuid(8), slotId: 's1', audience: 'students', subject: 'S', message: 'M' });
  assert.equal(s.body.sent, 5); assert.equal(db.eps_email_jobs.length, 0);
});
await t('panne repetee de la base : la campagne s arrete au 5e echec', async () => {
  addStudents(2);
  await call({ requestId: uuid(9), slotId: 's1', audience: 'students', subject: 'S', message: 'M', background: true });
  pending.length = 0;
  const realOutbox = db.eps_email_outbox; db.eps_email_outbox.length = 0; // la suite casse la lecture
  delete db.eps_email_outbox;
  for (let i = 0; i < 5; i++) { db.eps_email_jobs[0].lease_until = null; await call({ mode: 'worker' }, null); await drain(); }
  db.eps_email_outbox = realOutbox;
  assert.equal(db.eps_email_jobs[0].status, 'paused'); assert.match(db.eps_email_jobs[0].error_message, /Erreur du serveur/);
});
console.log(`email-background-server: ${ok} scénarios OK (file, relais, reprise, pannes, ancien envoi)`);
fs.rmSync(here, { recursive: true, force: true });
})().catch(e => { console.error(e); process.exitCode = 1; });
