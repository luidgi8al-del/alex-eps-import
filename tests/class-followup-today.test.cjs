// Suivi de classe : en continu sur toute l'année, sans périodes ni cycles, colonne du jour comprise.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'classe-ecrans.js'), 'utf8');
const extraire = nom => {
  const debut = src.indexOf(`function ${nom}(`);
  assert.ok(debut >= 0, `${nom} introuvable`);
  let i = src.indexOf('{', debut), profondeur = 0;
  for (; i < src.length; i++) { if (src[i] === '{') profondeur++; else if (src[i] === '}' && --profondeur === 0) break; }
  return src.slice(debut, i + 1);
};
const constante = src.match(/const EC_FIXES_AVEC_COURS = [^\n]+/)[0];
const code = [constante, ...['ecJourSansCoursSuivi', 'ecJoursDeCoursSuivi', 'ecDateCibleSuivi', 'ecDatesSuiviClasse'].map(extraire)].join('\n');

function contexte(jours, observations = []) {
  const ctx = {
    JOURS_SEMAINE: ['DIMANCHE', 'LUNDI', 'MARDI', 'MERCREDI', 'JEUDI', 'VENDREDI', 'SAMEDI'],
    PERIODES_STANDARD: [
      { number: 1, start: '2026-09-01', end: '2026-10-16' },
      { number: 2, start: '2026-11-02', end: '2026-12-18' },
      { number: 3, start: '2027-01-04', end: '2027-02-19' }
    ],
    dateLocaleSeance: () => '2026-12-11',
    calEnVacances: iso => [['2026-10-17', '2026-11-01'], ['2026-12-19', '2027-01-03']].some(v => iso >= v[0] && iso <= v[1]),
    CAL_FIXES: { '2026-09-01': ['Pré-rentrée enseignants', false], '2026-09-02': ['Rentrée des élèves', false],
                 '2026-11-06': ['Marche Verte', false], '2026-11-18': ["Fête de l'Indépendance", false] },
    // Une date saisie en « Vacances » dans le calendrier établissement (lundi 07/12).
    ecCalendrierSuivi: [{ kind: 'VACANCES', start_date_epoch_millis: new Date('2026-12-07T12:00:00').getTime(), end_date_epoch_millis: new Date('2026-12-07T12:00:00').getTime() },
                        { kind: 'SORTIE', start_date_epoch_millis: new Date('2026-11-27T12:00:00').getTime() }],
    normaliserDateSuiviClasse: d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    // Le cycle ne doit plus compter : s'il était lu, ces dates apparaîtraient.
    ecCoursRetenu: () => ({ seance: { date: '2026-12-04', dates: ['2027-01-08'] } }),
    EpsClassFollowupRules: { observations: () => observations },
    suiviClasse: [],
    dashboardSlots: jours.map(day_of_week => ({ day_of_week }))
  };
  ctx.normaliserDateSuiviClasse = v => (v && typeof v.getFullYear === "function"
    ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
    : String(v || '').slice(0, 10));
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx;
}

// 3e2 : lundi et vendredi. Le 11/12/2026 est un vendredi.
const c = contexte(['LUNDI', 'VENDREDI']);
const dates = Array.from(c.ecDatesSuiviClasse());
assert.strictEqual(dates[0], '2026-09-04', 'commence au premier cours de la rentrée');
const mer = contexte(['MERCREDI']);
assert.strictEqual(Array.from(mer.ecDatesSuiviClasse())[0], '2026-09-02', 'le jour de la rentrée des élèves compte');
assert.ok(!Array.from(mer.ecDatesSuiviClasse()).includes('2026-11-18'), 'Fête de l\'Indépendance : pas de colonne');
assert.ok(dates.includes('2026-10-16') && dates.includes('2026-11-02'), 'continue d\'une période à l\'autre');
assert.ok(!dates.some(d => d > '2026-10-16' && d < '2026-11-02'), 'pas de colonnes pendant les vacances');
assert.ok(!dates.includes('2026-11-06'), 'pas de colonne un jour férié (Marche Verte, vendredi)');
assert.ok(!dates.includes('2026-12-07'), 'pas de colonne un jour saisi en Vacances dans le calendrier établissement');
assert.ok(dates.includes('2026-11-27'), 'une sortie ne supprime pas le cours');
assert.strictEqual(dates[dates.length - 1], '2026-12-11', 'va jusqu\'à aujourd\'hui');
assert.ok(!dates.includes('2027-01-08'), 'les dates du cycle ne comptent plus');
assert.ok(dates.every(d => [1, 5].includes(new Date(d + 'T12:00:00').getDay())), 'seulement les jours de cours');
assert.strictEqual(c.ecDateCibleSuivi(), '2026-12-11', 'la colonne du jour est mise en avant');

// Pas cours aujourd'hui : le dernier cours passé est mis en avant ; une observation ancienne reste.
const m = contexte(['MERCREDI'], [{ date: '2026-10-20' }]);
assert.strictEqual(m.ecDateCibleSuivi(), '2026-12-09');
assert.ok(Array.from(m.ecDatesSuiviClasse()).includes('2026-10-20'), 'une date déjà renseignée reste affichée');
console.log('Suivi de classe continu (toute l\'année, sans périodes ni cycles) : OK');
