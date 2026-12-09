// Rappel AS des professeurs accompagnants (supabase/functions/eps-as-event-reminders).
// La fonction est rejouée en local avec une fausse base et un faux Gmail : aucun vrai
// mail ne part, rien n'est écrit dans Supabase.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');

// ---------- Chargement de la fonction sans Deno ni paquets npm ----------
let source = fs.readFileSync(path.join(root, 'supabase/functions/eps-as-event-reminders/index.ts'), 'utf8');
source = source
  .replace(/^import \{ createClient \}.*$/m, 'const createClient = (...a: any[]) => (globalThis as any).__createClient(...a);')
  .replace(/^import nodemailer.*$/m, 'const nodemailer = { createTransport: (...a: any[]) => (globalThis as any).__createTransport(...a) };')
  .replace(/^import \{ Buffer \}.*$/m, 'const Buffer = (globalThis as any).Buffer;');
const serve = source.indexOf('Deno.serve(');
assert(serve > 0, 'Deno.serve introuvable');
source = source.slice(0, serve) + 'export { traiter };\n';
const fichier = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eps-rappel-')), 'rappel.mts');
fs.writeFileSync(fichier, source);
globalThis.Deno = { env: { get: k => ({ SUPABASE_URL: 'http://faux', SUPABASE_SERVICE_ROLE_KEY: 'faux', EPS_GMAIL_USER: 'aslvh@exemple.fr', EPS_GMAIL_APP_PASSWORD: 'faux' })[k] } };

// ---------- Fausse base Supabase ----------
let tables, envois;
function requete(table) {
  let lignes = [...(tables[table] || [])], insertion = null, unique = false;
  const q = {
    select() { return q; },
    eq(col, v) { lignes = lignes.filter(r => r[col] === v); return q; },
    gte(col, v) { lignes = lignes.filter(r => r[col] >= v); return q; },
    lt(col, v) { lignes = lignes.filter(r => r[col] < v); return q; },
    in(col, vs) { lignes = lignes.filter(r => vs.includes(r[col])); return q; },
    maybeSingle() { unique = true; return q; },
    insert(row) { insertion = row; return q; },
    then(ok, ko) {
      if (insertion) { (tables[table] ||= []).push(insertion); return Promise.resolve({ data: null, error: null }).then(ok, ko); }
      return Promise.resolve({ data: unique ? lignes[0] || null : lignes, error: null }).then(ok, ko);
    },
  };
  return q;
}
globalThis.__createClient = () => ({ from: requete });
globalThis.__createTransport = () => ({ sendMail: async m => { envois.push(m); return { messageId: 'faux-' + envois.length }; } });

// ---------- Horloge : la fonction croit être le matin du jour indiqué ----------
const VraieDate = Date;
function jour(iso) {
  const fixe = VraieDate.parse(iso + 'T07:00:00Z');
  globalThis.Date = class extends VraieDate {
    constructor(...a) { if (a.length) super(...a); else super(fixe); }
    static now() { return fixe; }
  };
}
const midi = iso => VraieDate.parse(iso + 'T11:00:00Z'); // midi à Paris, comme l'application
const plus = (iso, n) => new VraieDate(VraieDate.parse(iso + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// ---------- Jeu de données ----------
const AUJ = '2027-03-01', PROF = 'prof-createur';
const complet = {
  activity: 'Escalade', exactLocation: 'Gymnase Hugo', schoolNeeds: 'Bus', asNeeds: 'Licences', travelRequired: false,
  meetingTime: '08:00', endTime: '17:00', participantStudentIds: ['e1', 'e2'],
  accompanyingTeacher: 'Élodie Martin', accompanyingTeacherIds: ['prof-elodie'],
};
const sortie = (id, iso, details, autre = {}) => ({
  id, user_id: PROF, label: 'Sortie ' + id, kind: 'SORTIE', deleted: false,
  start_date_epoch_millis: midi(iso), comment: details ? 'EPS_AS_DETAILS:' + JSON.stringify(details) : 'Calendrier établissement LVH', ...autre,
});
// Une liste transmise porte l'empreinte des élèves envoyés (comme les reçus du site).
let signer = null;
const recu = (eventId, iso, kind, { eleves = complet.participantStudentIds, ...extra } = {}) => ({
  user_id: PROF, type: 'as-admin-delivery', deleted: false,
  payload: JSON.stringify({
    version: 1, eventId, eventDate: iso, kind, source: 'gmail', sentAt: plus(iso, -12) + 'T09:00:00.000Z',
    ...(kind === 'participants' || kind === 'both' ? { participantSignature: signer(iso, { participantStudentIds: eleves }) } : {}), ...extra,
  }),
});
function base(evenements, recus) {
  tables = {
    institution_calendar_events: evenements,
    eps_saved_tool_works: recus,
    profiles: [
      { id: PROF, email: 'createur@exemple.fr', institution_id: 'lvh' },
      { id: 'prof-elodie', email: 'elodie.martin@exemple.fr', institution_id: 'lvh' },
      { id: 'prof-paul', email: 'paul.durand@exemple.fr', institution_id: 'lvh' },
      { id: 'prof-autre', email: 'autre@ailleurs.fr', institution_id: 'autre' },
    ],
    teacher_profiles: [
      { user_id: 'prof-elodie', profile: { teacherName: 'Élodie Martin' } },
      { user_id: 'prof-paul', profile: JSON.stringify({ teacherName: 'Paul Durand' }) },
    ],
    unss_students: [
      { id: 'e1', last_name: 'Lefèvre', first_name: 'Zoé', division: '2nde3' },
      { id: 'e2', last_name: 'N’Diaye', first_name: 'Anaïs', division: '1re2' },
    ],
  };
  envois = [];
}
const transmis = (id, iso) => [recu(id, iso, 'form'), recu(id, iso, 'participants')];
const rappels = () => tables.eps_saved_tool_works.map(r => JSON.parse(r.payload)).filter(p => p.kind === 'teacherReminder');

(async () => {
  const { traiter, signatureParticipants } = await import(pathToFileURL(fichier).href);
  signer = signatureParticipants;
  const lancer = async iso => { jour(iso); try { return await traiter(); } finally { globalThis.Date = VraieDate; } };
  const J7 = plus(AUJ, 7);

  // 1. Fiche complète à J-7 : le rappel part, une seule fois, avec le PDF des élèves.
  base([sortie('a', J7, complet)], transmis('a', J7));
  let bilan = await lancer(AUJ);
  assert.equal(bilan.sent, 1, JSON.stringify(bilan));
  assert.deepEqual(bilan.errors, []);
  assert.equal(envois[0].to, 'elodie.martin@exemple.fr');
  assert.match(envois[0].subject, /^Rappel — Sortie a — lundi 8 mars 2027$/);
  assert.match(envois[0].text, /aura lieu le lundi 8 mars 2027/);
  assert.match(envois[0].text, /Lieu : Gymnase Hugo/);
  assert.equal(envois[0].attachments[0].contentType, 'application/pdf');
  assert.match(envois[0].attachments[0].content.toString('latin1'), /\(LEFÈVRE\)/);
  assert.equal(rappels().length, 1);
  assert.equal(rappels()[0].source, 'automatic');
  assert.deepEqual(rappels()[0].recipients, ['elodie.martin@exemple.fr']);
  console.log('PASS fiche complète à J-7 : rappel envoyé avec le PDF et reçu enregistré');

  // 2. Jamais deux fois : ni le même matin, ni les jours suivants.
  for (const iso of [AUJ, plus(AUJ, 1), plus(AUJ, 5)]) assert.equal((await lancer(iso)).sent, 0, iso);
  assert.equal(envois.length, 1);
  console.log('PASS jamais deux fois pour la même sortie');

  // 3. Avant J-7 : rien ne part, même si la fiche est complète.
  base([sortie('b', plus(AUJ, 8), complet)], transmis('b', plus(AUJ, 8)));
  bilan = await lancer(AUJ);
  assert.equal(bilan.sent, 0); assert.deepEqual(bilan.waiting, []);
  console.log('PASS rien avant J-7');

  // 4. Fiche incomplète à J-7 : pas de mail (ni aux professeurs ni au créateur), la sortie
  //    reste en attente ; complétée ensuite, le rappel part au passage suivant.
  base([sortie('c', J7, { ...complet, participantStudentIds: [] })], [recu('c', J7, 'form')]);
  bilan = await lancer(AUJ);
  assert.equal(bilan.sent, 0); assert.equal(envois.length, 0);
  assert.match(bilan.waiting[0], /liste des participants, élèves/);
  tables.institution_calendar_events[0].comment = 'EPS_AS_DETAILS:' + JSON.stringify(complet);
  tables.eps_saved_tool_works.push(recu('c', J7, 'participants', { sentAt: plus(AUJ, 0) + 'T18:00:00.000Z' }));
  bilan = await lancer(plus(AUJ, 1));
  assert.equal(bilan.sent, 1, JSON.stringify(bilan));
  assert.equal(envois.length, 1);
  console.log('PASS fiche incomplète : aucun mail, puis rappel le lendemain de la complétion');

  // 5. Un envoi décoché après coup compte comme non envoyé.
  base([sortie('d', J7, complet)], [...transmis('d', J7), recu('d', J7, 'form', { sent: false, sentAt: plus(AUJ, -1) + 'T09:00:00.000Z' })]);
  bilan = await lancer(AUJ);
  assert.equal(bilan.sent, 0); assert.match(bilan.waiting[0], /formulaire/);
  console.log('PASS formulaire décoché : en attente');

  // 6. Sortie passée, sortie supprimée et date du calendrier établissement : ignorées.
  base([
    sortie('passee', plus(AUJ, -1), complet), sortie('supprimee', J7, complet, { deleted: true }), sortie('calendrier', J7, null),
  ], [...transmis('passee', plus(AUJ, -1)), ...transmis('supprimee', J7)]);
  bilan = await lancer(AUJ);
  assert.equal(bilan.sent, 0); assert.deepEqual(bilan.waiting, []); assert.deepEqual(bilan.errors, []);
  console.log('PASS sortie passée, supprimée ou date du calendrier établissement : ignorées');

  // 7. Adresses : professeur coché, nom tapé (accents et majuscules ignorés), adresse tapée ;
  //    un professeur d'un autre établissement n'est jamais retenu.
  base([sortie('e', J7, {
    ...complet, accompanyingTeacherIds: [], accompanyingTeacher: 'paul durand\nELODIE MARTIN;invite@club.fr;Autre Prof',
  })], transmis('e', J7));
  tables.teacher_profiles.push({ user_id: 'prof-autre', profile: { teacherName: 'Autre Prof' } });
  bilan = await lancer(AUJ);
  assert.equal(bilan.sent, 1, JSON.stringify(bilan));
  assert.deepEqual(envois[0].to.split(', ').sort(), ['elodie.martin@exemple.fr', 'invite@club.fr', 'paul.durand@exemple.fr']);
  console.log('PASS adresses : coché, nom tapé, adresse tapée, jamais hors établissement');

  // 8. Aucun professeur retrouvable : pas d'envoi, la sortie reste en attente.
  base([sortie('f', J7, { ...complet, accompanyingTeacherIds: [], accompanyingTeacher: 'Professeur Inconnu' })], transmis('f', J7));
  bilan = await lancer(AUJ);
  assert.equal(bilan.sent, 0); assert.match(bilan.waiting[0], /adresse du professeur introuvable/);
  console.log('PASS professeur sans adresse : en attente, aucun envoi');

  // 9. Un vieux rappel parti des semaines à l'avance ne bloque pas celui de J-7.
  base([sortie('g', J7, complet)], [...transmis('g', J7), recu('g', J7, 'teacherReminder', { sentAt: plus(AUJ, -20) + 'T09:00:00.000Z' })]);
  assert.equal((await lancer(AUJ)).sent, 1);
  console.log('PASS ancien rappel trop précoce : le rappel de J-7 part quand même');

  // 10. Une sortie déplacée à une autre date reçoit son propre rappel.
  base([sortie('h', J7, complet)], [...transmis('h', J7), recu('h', plus(J7, -3), 'teacherReminder', { sentAt: plus(AUJ, -3) + 'T07:00:00.000Z' })]);
  assert.equal((await lancer(AUJ)).sent, 1);
  console.log('PASS sortie déplacée : nouveau rappel pour la nouvelle date');

  // 11. Fiche aux informations incomplètes (heure de fin vide) : pas de rappel, comme le site.
  base([sortie('i', J7, { ...complet, endTime: '' })], transmis('i', J7));
  bilan = await lancer(AUJ);
  assert.equal(bilan.sent, 0); assert.match(bilan.waiting[0], /informations de la fiche/);
  base([sortie('j', J7, { ...complet, travelRequired: true })], transmis('j', J7));
  bilan = await lancer(AUJ);
  assert.equal(bilan.sent, 0, 'déplacement sans lieu, heures ni transport'); assert.match(bilan.waiting[0], /informations de la fiche/);
  base([sortie('k', J7, { ...complet, travelRequired: true, departureLocation: 'Lycée', departureTime: '07:30', returnTime: '18:00', transportMethod: 'Car' })], transmis('k', J7));
  assert.equal((await lancer(AUJ)).sent, 1, 'déplacement complet');
  console.log('PASS informations de la fiche incomplètes : en attente, comme la fenêtre du site');

  // 12. Élèves modifiés après l'envoi de la liste : il faut la renvoyer avant le rappel.
  base([sortie('l', J7, { ...complet, participantStudentIds: ['e1', 'e2', 'e3'] })], transmis('l', J7));
  bilan = await lancer(AUJ);
  assert.equal(bilan.sent, 0); assert.match(bilan.waiting[0], /liste des participants à renvoyer \(élèves modifiés\)/);
  tables.eps_saved_tool_works.push(recu('l', J7, 'participants', { eleves: ['e3', 'e2', 'e1'], sentAt: AUJ + 'T18:00:00.000Z' }));
  assert.equal((await lancer(plus(AUJ, 1))).sent, 1, 'liste renvoyée (ordre indifférent) : rappel le lendemain');
  console.log('PASS élèves modifiés après envoi : liste à renvoyer, puis rappel');

  // 13. Empreinte identique au site (as-administration-tracking.js).
  {
    const vm = require('node:vm');
    const ctx = { session: { user_id: PROF }, Date: VraieDate, crypto: globalThis.crypto, lireDetailsDateAs: c => JSON.parse(c), lireTable: async () => [], enregistrerLigne: async () => {} };
    for (const f of ['as-administration-documents.js', 'as-administration-tracking.js']) vm.runInNewContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
    for (const ids of [['e1'], ['é-2', 'e1', '10', '9'], []]) {
      const ev = { id: 'm', user_id: PROF, label: 'Sortie m', start_date_epoch_millis: midi('2027-03-08'), comment: JSON.stringify({ ...complet, participantStudentIds: ids }) };
      const site = ctx.AsAdministrationTracking.receipt(ctx.AsAdministrationTracking.snapshot(ev), 'participants').participantSignature;
      assert.equal(signatureParticipants('2027-03-08', { participantStudentIds: ids }), site, JSON.stringify(ids));
    }
  }
  console.log('PASS empreinte de la liste identique au site');

  // 14. Dates en français.
  const { dateFrancaise, pdfParticipants } = await import(pathToFileURL(fichier).href);
  assert.equal(dateFrancaise('2027-01-01'), 'vendredi 1er janvier 2027');
  assert.equal(dateFrancaise('2027-01-11'), 'lundi 11 janvier 2027');
  assert.equal(dateFrancaise('2027-01-21'), 'jeudi 21 janvier 2027');
  console.log('PASS dates en français (1er, 11, 21)');

  // 15. PDF : accents conservés, plusieurs pages, aucun nom perdu.
  const eleves = Array.from({ length: 75 }, (_, i) => ({ nom: 'ÉLÈVE' + (i + 1), prenom: 'Zoé–Anaïs', classe: '2nde' + (i % 5) }));
  const pdf = pdfParticipants('Liste des élèves participants — Cross', 'lundi 8 mars 2027', eleves).toString('latin1');
  assert.match(pdf, /^%PDF-1\.4/);
  assert.equal((pdf.match(/\/Type \/Page /g) || []).length, 2);
  assert.match(pdf, /\/Count 2/);
  assert.match(pdf, /\(Page 1 \/ 2\)/); assert.match(pdf, /\(Page 2 \/ 2\)/);
  assert.match(pdf, /\(Zoé\x96Anaïs\)/, 'accents et tiret demi-cadratin en WinAnsi');
  assert.match(pdf, /\(Liste des élèves participants \x97 Cross \x97 suite\)/);
  assert.match(pdf, /\(75 élèves\)/);
  for (let i = 1; i <= 75; i++) assert(pdf.includes('(ÉLÈVE' + i + ')'), 'élève ' + i + ' absent');
  assert(!/\(Page 3/.test(pdf));
  const xref = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xref, xref + 4), 'xref', 'table xref à la bonne position');
  const pages = n => (pdfParticipants('Cross', 'x', eleves.concat(eleves).slice(0, n)).toString('latin1').match(/\/Type \/Page /g) || []).length;
  assert.deepEqual([pages(0), pages(36), pages(37), pages(75), pages(76)], [1, 1, 2, 2, 3], '36 élèves sur la 1re page, 39 sur les suivantes');
  const court = pdfParticipants('Sortie (finale)', 'x', eleves.slice(0, 3)).toString('latin1');
  assert.match(court, /\\\(finale\\\)/, 'parenthèses échappées');
  console.log('PASS PDF : accents, 36 élèves en 1re page puis 39 par page, aucun nom perdu');
})().catch(e => { globalThis.Date = VraieDate; console.error(e); process.exitCode = 1; });
