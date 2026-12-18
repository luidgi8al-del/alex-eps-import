const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'aslvh.js'), 'utf8');
const edge = fs.readFileSync(path.join(root, 'supabase', 'functions', 'eps-as-absence-email', 'index.ts'), 'utf8');
const schema = fs.readFileSync(path.join(root, 'schema_as_absence_emails.sql'), 'utf8');

[
  'const absents = unssAppelMembers.filter',
  'const presents = unssAppelMembers.filter', 'id="unssCallFinish"',
  'keepOpen: true', 'Envoyer le mail d’absence', 'emailsAbsenceAppelTermines',
  'JSON.stringify({ sessionId, background: true })', 'EpsEmailBackground?.suivre?.()', 'unssCallSendAbsence',
  'Modifier l’appel', 'Pas maintenant', 'Nouvel appel',
  'String(p.session_id) === String(seance.id)',
  'Les appels se créent et se modifient uniquement depuis l’onglet <strong>Appel AS</strong>.'
].forEach(marker => { if (!code.includes(marker)) throw new Error(`Étape après appel incomplète : ${marker}`); });

// Plus de relais propre aux absences : il enverrait toutes les absences en file, meme jamais
// demandees. L'arriere-plan passe par la file des e-mails AS, appel par appel.
if (edge.includes('EPS_ABSENCE_WORKER_SECRET')) throw new Error('Le relais automatique des absences ne doit pas revenir.');
if (!edge.includes('absence_queue_id') || !edge.includes('ESPACEMENT_MS')) throw new Error('Absences : file des e-mails AS et envoi espace attendus.');

if (code.includes('id="asCall"')) throw new Error('La fiche créneau ne doit plus permettre de lancer un appel.');

[
  'smtp.gmail.com', 'EPS_GMAIL_APP_PASSWORD', 'worker',
  'slot_id,date_epoch_millis', 'unss_slots', 'replyTo: sender',
  'Ce message est à vocation informative. Merci de ne pas y répondre.'
].forEach(marker => { if (!edge.includes(marker)) throw new Error(`Envoi d’absence incomplet : ${marker}`); });

if (edge.includes('RESEND_API_KEY')) throw new Error('L’ancien service Resend ne doit plus être utilisé.');
if (edge.includes('Si cette absence vous parait incorrecte')) throw new Error('L’ancien texte de réponse ne doit plus apparaître.');
if (!schema.includes("@[A-Z0-9.-]+[.][A-Z]{2,}$")) throw new Error('La validation SQL doit accepter les adresses parentales valides.');
console.log('as-absence-email: confirmation après appel, parents absents et Gmail OK');
