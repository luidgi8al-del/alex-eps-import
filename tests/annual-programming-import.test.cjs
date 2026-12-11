// Import Excel de la programmation : chaque activité au nom du professeur du créneau, jamais en
// double, jamais par-dessus un créneau déjà saisi.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ctxVm = { crypto, console };
ctxVm.globalThis = ctxVm;
vm.createContext(ctxVm);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'annual-programming-import.js'), 'utf8'), ctxVm);
const { buildPlan, planText, divisionMatches, classInfo } = ctxVm.annualExcelImport;

const members = [
  { id: 'L', name: 'Louit' }, { id: 'B', name: 'Benaiges' }, { id: 'M', name: 'Lemonnier' },
  { id: 'C', name: 'Boutillien' }, { id: 'R', name: 'Regnier' }, { id: 'S', name: 'Schmitt' }
];
const names = Object.fromEntries(members.map(m => [m.id, m.name]));
const slot = (id, user, day, time, dur, classId, label) => ({ id, user_id: user, class_id: classId, day_of_week: day, start_time: time, duration_minutes: dur, class_label: label });
const state = {
  classes: [
    { id: 'c-6e3-b', user_id: 'B', grade: 'SIXIEME', class_number: 3, school_year: '2026-2027', name: '6e3' },
    { id: 'c-tle-l', user_id: 'L', grade: 'TERMINALE', class_number: 2, school_year: '2026-2027', name: 'Terminale Jeudi — Louit' },
    { id: 'c-5e1-l', user_id: 'L', grade: 'CINQUIEME', class_number: 1, school_year: '2026-2027', name: '5e1' }
  ],
  slots: [
    // Créneaux saisis par les collègues eux-mêmes (classes à eux, invisibles pour l'administrateur).
    slot('s-b-mar8', 'B', 'MARDI', '08:00', 120, 'c-6e3-b', '6e3'),
    slot('s-b-jeu14', 'B', 'JEUDI', '14:00', 120, 'x-tle-b', 'Terminale Jeudi — Benaiges'),
    slot('s-c-lun8', 'C', 'LUNDI', '08:00', 60, 'x-5e1-c', '5e1'),
    slot('s-s-lun8', 'S', 'LUNDI', '08:00', 120, 'x-6e4-s', '6e4'),
    // Regnier : un créneau 9h-11h qui chevauche le cours de 10h du fichier, pour une autre classe.
    slot('s-r-jeu9', 'R', 'JEUDI', '09:30', 90, 'x-2nde-r', '2nde5'),
    // Le créneau de Louit à la même heure qu'un collègue ne doit jamais servir.
    slot('s-l-jeu14', 'L', 'JEUDI', '14:00', 120, 'c-tle-l', 'Terminale Jeudi — Louit')
  ],
  activities: [
    { slot_id: 's-b-mar8', period_number: 1, apsa_name: 'Escalade', user_id: 'B' },
    ...['Natation', 'Basket-ball', 'Gymnastique au sol', 'Badminton'].map((a, i) => ({ slot_id: 's-s-lun8', period_number: i + 1, apsa_name: a, user_id: 'S' }))
  ],
  classStudents: [],
  roster: [{ id: 'u1', last_name: 'Petit', first_name: 'Tom', birth_date_epoch_millis: 2, division: '4EME3' }]
};
const ctx = () => ({ ...state, members, schoolYear: '2026-2027', teacherName: id => names[id] });
const plan = buildPlan(ctx());
const acts = slotId => Array.from(plan.activitiesToCreate.filter(a => a.slot_id === slotId));

assert(!plan.slotsToCreate.some(s => s.user_id === 'L'), "aucun créneau au nom de l'administrateur");
assert(!plan.activitiesToCreate.some(a => a.user_id === 'L'), "aucune activité au nom de l'administrateur");
assert(plan.activitiesToCreate.every(a => a.user_id === [...state.slots, ...plan.slotsToCreate].find(s => s.id === a.slot_id).user_id),
  'chaque activité est au nom du professeur du créneau');
assert(!acts('s-l-jeu14').length, 'le créneau de Louit ne reçoit rien');
assert.deepStrictEqual(acts('s-b-mar8').map(a => a.period_number), [2, 3, 4], 'créneau existant : seules les périodes vides sont complétées');
assert.deepStrictEqual(acts('s-b-jeu14').map(a => a.apsa_name), ['Musculation', 'Gymnastique au sol', 'Volley-ball'], 'Terminale : 3 périodes');
assert.strictEqual(acts('s-c-lun8').length, 4, 'Boutillien est reconnu et son créneau rempli');
assert.strictEqual(acts('s-s-lun8').length, 0, 'un créneau déjà rempli n\'est pas touché');
assert(!plan.slotsToCreate.some(s => ['s-b-mar8', 's-b-jeu14', 's-c-lun8', 's-s-lun8'].includes(s.id)), 'aucun créneau existant recréé');
assert(!plan.slotsToCreate.some(s => s.user_id === 'R' && s.day_of_week === 'JEUDI' && s.start_time === '10:00'), 'un créneau qui chevauche n\'est pas créé');
assert(plan.skipped.some(s => s.day === 'JEUDI' && s.time === '10:00' && /chevauche/.test(s.reason)), 'le chevauchement est signalé');
const ml = Array.from(plan.slotsToCreate.filter(s => s.user_id === "M"));
assert.deepStrictEqual(ml.map(s => `${s.day_of_week} ${s.start_time} ${s.duration_minutes}`), ['MARDI 11:00 60', 'JEUDI 14:00 120'], 'vraies durées');
assert(!plan.activitiesToCreate.some(a => /Dojo|Renfo$/.test(a.apsa_name)), 'ni Dojo ni Renfo comme activité');
const ids = plan.slotsToCreate.map(s => `${s.user_id}|${s.day_of_week}|${s.start_time}`);
assert.strictEqual(new Set(ids).size, ids.length, 'pas deux créneaux identiques');

// Deuxième clic : rien ne doit rester à faire.
state.classes.push(...plan.classesToCreate.map(c => ({ id: c.id, user_id: 'L', assigned_teacher_id: c.teacherId, grade: c.grade, class_number: c.class_number, school_year: '2026-2027', name: c.name })));
state.slots.push(...plan.slotsToCreate);
state.activities.push(...plan.activitiesToCreate);
plan.studentsToAttach.forEach(g => g.students.forEach(e => state.classStudents.push({ ...e, class_id: g.classId })));
const again = buildPlan(ctx());
assert.strictEqual(again.classesToCreate.length + again.slotsToCreate.length + again.activitiesToCreate.length, 0, planText(again));

const twice = buildPlan({ ...ctx(), members: [...members, { id: 'R2', name: 'Regnier B.' }] });
assert(!twice.slotsToCreate.some(s => s.user_id === 'R' || s.user_id === 'R2') && !twice.activitiesToCreate.some(a => a.user_id === 'R'), 'nom ambigu : rien attribué');
assert(divisionMatches('6°3', classInfo('6e3')) && !divisionMatches('6E31', classInfo('6e3')));
console.log(`PASS import Excel (${plan.slotsToCreate.length} créneaux, ${plan.activitiesToCreate.length} activités, ${plan.skipped.length} laissés de côté)`);
