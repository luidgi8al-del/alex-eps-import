// Alertes AS de l'accueil : une ligne par sortie, urgence à J-7 pour le seul créateur,
// fenêtre « Rappel envoyé » annoncée une fois. Données inventées, rien n'est envoyé.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const aslvh = fs.readFileSync(path.join(root, 'aslvh.js'), 'utf8').replace(/\r\n/g, '\n');
const complete = aslvh.slice(aslvh.indexOf('function dateAsComplete('), aslvh.indexOf('\n}\n', aslvh.indexOf('function dateAsComplete(')) + 2);
assert.match(complete, /^function dateAsComplete\(details\) \{[\s\S]+\}$/, 'règle de complétude introuvable dans aslvh.js');

let rows = [];
const ctx = {
  session: { user_id: 'createur' }, Date, crypto: globalThis.crypto, lireDetailsDateAs: s => JSON.parse(s),
  lireTable: async () => rows, enregistrerLigne: async (_, r) => { rows = rows.filter(v => v.id !== r.id).concat(r); },
};
vm.runInNewContext(complete, ctx);
for (const file of ['as-administration-documents.js', 'as-administration-tracking.js']) vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), ctx);
const t = ctx.AsAdministrationTracking;

const fiche = {
  activity: 'Escalade', exactLocation: 'Gymnase Hugo', schoolNeeds: 'Bus', asNeeds: 'Licences', travelRequired: false,
  meetingTime: '08:00', endTime: '17:00', participantStudentIds: ['e1'], accompanyingTeacher: 'Élodie Martin', accompanyingTeacherIds: ['elodie'],
};
const sortie = (id, iso, details, user = 'createur') => ({ id, user_id: user, label: 'Sortie ' + id, start_date_epoch_millis: +new Date(iso + 'T12:00:00'), comment: JSON.stringify(details) });
const ligne = (payload, id = 'recu-' + Math.random()) => ({ id, user_id: 'createur', type: 'as-admin-delivery', deleted: false, payload: JSON.stringify({ version: 1, ...payload }) });
const le = iso => new Date(iso + 'T09:00:00');

(async () => {
  // Sortie le 20 mars, sans aucun envoi, fiche incomplète (pas d'élèves).
  const a = sortie('a', '2027-03-20', { ...fiche, participantStudentIds: [] });
  rows = []; await t.load(true);

  assert.equal(t.reminders([a], le('2027-03-04')).length, 0, 'rien avant J-15');
  let r = t.reminders([a], le('2027-03-05'));
  assert.equal(r.length, 1); assert.equal(r[0].label, 'Formulaire à envoyer'); assert.equal(r[0].urgent, false);
  r = t.reminders([a], le('2027-03-10'));
  assert.equal(r.length, 1, 'une seule ligne par sortie'); assert.equal(r[0].label, 'Formulaire et liste des participants à envoyer');
  r = t.reminders([a], le('2027-03-12'));
  assert.equal(r[0].urgent, false, 'J-8 : pas encore urgent');
  r = t.reminders([a], le('2027-03-13'));
  assert.equal(r.length, 1); assert.equal(r[0].urgent, true, 'J-7 : urgent');
  assert.equal(r[0].label, 'Formulaire et liste des participants à envoyer · à compléter : élèves participants');
  assert.equal(t.reminders([a], le('2027-03-21')).length, 0, 'sortie passée : plus d’alerte');
  console.log('PASS une ligne par sortie : J-15, J-10, urgence à J-7, rien après la date');

  // Fiche aux informations incomplètes (heure de fin manquante) : signalée à J-7.
  const b = sortie('b', '2027-03-20', { ...fiche, endTime: '' });
  const sig = t.receipt(t.snapshot(b), 'both');
  rows = [ligne({ eventId: 'b', eventDate: '2027-03-20', kind: 'both', source: 'gmail', formSignature: sig.formSignature, participantSignature: sig.participantSignature, sentAt: '2027-03-01T09:00:00.000Z' })];
  await t.load(true);
  r = t.reminders([b], le('2027-03-13'));
  assert.equal(r.length, 1); assert.equal(r[0].label, 'À compléter : informations de la fiche'); assert.equal(r[0].urgent, true);
  console.log('PASS documents transmis mais fiche incomplète : urgent à J-7');

  // Fiche complète et documents transmis : aucune alerte.
  const c = sortie('c', '2027-03-20', fiche), sc = t.receipt(t.snapshot(c), 'both');
  rows = [ligne({ eventId: 'c', eventDate: '2027-03-20', kind: 'both', source: 'manual', formSignature: sc.formSignature, participantSignature: sc.participantSignature, sentAt: '2027-03-01T09:00:00.000Z' })];
  await t.load(true);
  assert.equal(t.reminders([c], le('2027-03-13')).length, 0);
  console.log('PASS fiche complète et documents transmis : aucune alerte');

  // Professeur accompagnant : il voit la ligne, mais jamais la fenêtre urgente.
  // Un collègue sans lien avec la sortie ne voit rien.
  ctx.session.user_id = 'elodie'; rows = []; await t.load(true);
  r = t.reminders([sortie('d', '2027-03-20', { ...fiche, participantStudentIds: [] })], le('2027-03-13'));
  assert.equal(r.length, 1); assert.equal(r[0].urgent, false, 'urgent seulement pour le créateur');
  ctx.session.user_id = 'paul'; await t.load(true);
  assert.equal(t.reminders([sortie('d', '2027-03-20', fiche)], le('2027-03-13')).length, 0);
  ctx.session.user_id = 'createur';
  console.log('PASS urgence réservée au créateur ; accompagnant : simple ligne ; collègue : rien');

  // Fenêtre « Rappel envoyé » : seulement les rappels automatiques, 14 jours au plus,
  // une fois fermée elle ne revient plus (reçu enregistré sur le compte).
  const e = sortie('e', '2027-03-20', fiche);
  rows = [
    ligne({ eventId: 'e', eventDate: '2027-03-20', kind: 'teacherReminder', source: 'automatic', recipients: ['elodie@exemple.fr'], sentAt: '2027-03-13T07:00:05.000Z' }, 'auto-1'),
    ligne({ eventId: 'e', eventDate: '2027-03-20', kind: 'teacherReminder', source: 'gmail', sentAt: '2027-03-10T07:00:00.000Z' }, 'ancien-site'),
    ligne({ eventId: 'z', eventDate: '2027-02-10', kind: 'teacherReminder', source: 'automatic', sentAt: '2027-02-03T07:00:00.000Z' }, 'trop-vieux'),
    ligne({ eventId: 'y', eventDate: '2027-03-19', kind: 'teacherReminder', source: 'automatic', sentAt: '2027-03-12T07:00:00.000Z', sent: false }, 'annule'),
  ];
  await t.load(true);
  let vus = t.sentReminders([e], new Date('2027-03-13T09:00:00Z'));
  assert.deepEqual([...vus.map(v => v.deliveryId)], ['auto-1']);
  assert.equal(vus[0].label, 'Sortie e'); assert.deepEqual([...vus[0].recipients], ['elodie@exemple.fr']); assert.equal(vus[0].eventDate, '2027-03-20');
  assert.equal(t.sentReminders([e], new Date('2027-03-28T07:00:06Z')).length, 0, 'plus annoncé après 14 jours');
  await t.acknowledgeReminder(vus[0]);
  assert.equal(t.sentReminders([e], new Date('2027-03-13T09:00:00Z')).length, 0, 'fermée : ne revient pas');
  const vu = JSON.parse(rows.find(x => JSON.parse(x.payload).kind === 'teacherReminderSeen').payload);
  assert.equal(vu.reminderId, 'auto-1'); assert.equal(vu.eventId, 'e');
  await t.load(true);
  assert.equal(t.sentReminders([e], new Date('2027-03-13T09:00:00Z')).length, 0, 'ne revient pas après rechargement (ni dans l’application)');
  const etat = t.status(t.snapshot(e));
  assert.equal(etat.teacherReminder.deliveryId, 'auto-1', 'la fiche garde « Rappel envoyé »');
  assert(!etat.history.some(h => h.kind === 'teacherReminderSeen'), 'la croix n’apparaît pas dans l’historique');
  console.log('PASS fenêtre « Rappel envoyé » : rappels automatiques seulement, 14 jours, fermée pour de bon');
})().catch(e => { console.error(e); process.exitCode = 1; });
