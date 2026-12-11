// Import Excel de la programmation : jamais dans les classes de l'administrateur, jamais en double.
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
  { id: 'L', name: 'Louit' }, { id: 'B', name: 'Olivier Benaiges' }, { id: 'M', name: 'M. Lemonnier' },
  { id: 'C', name: 'Boutillier' }, { id: 'R', name: 'Régnier' }, { id: 'S', name: 'Schmitt' }
];
const names = Object.fromEntries(members.map(m => [m.id, m.name]));
const state = {
  classes: [
    { id: 'tle-louit', user_id: 'L', assigned_teacher_id: null, grade: 'TERMINALE', class_number: 1, school_year: '2026-2027', name: 'Terminale Lundi — Louit' },
    { id: 'tle-louit-jeudi', user_id: 'L', assigned_teacher_id: null, grade: 'TERMINALE', class_number: 2, school_year: '2026-2027', name: 'Terminale Jeudi — Louit' },
    { id: '5e1-louit', user_id: 'L', assigned_teacher_id: null, grade: 'CINQUIEME', class_number: 1, school_year: '2026-2027', name: '5e1' },
    { id: '6e3-ob', user_id: 'L', assigned_teacher_id: 'B', grade: 'SIXIEME', class_number: 3, school_year: '2026-2027', name: '6e3' }
  ],
  slots: [{ id: 'slot-ob-6e3', user_id: 'B', class_id: '6e3-ob', day_of_week: 'MARDI', start_time: '08:00:00', class_label: '6e3' }],
  activities: [{ slot_id: 'slot-ob-6e3', period_number: 1, apsa_name: 'Escalade' }],
  classStudents: [{ class_id: '6e3-ob', last_name: 'Martin', first_name: 'Léa', birth_date_epoch_millis: 1 }],
  roster: [
    { id: 'u1', last_name: 'Martin', first_name: 'Léa', birth_date_epoch_millis: 1, division: '6E3' },
    { id: 'u2', last_name: 'Petit', first_name: 'Tom', birth_date_epoch_millis: 2, division: '6EME3' },
    { id: 'u3', last_name: 'Durand', first_name: 'Zoé', birth_date_epoch_millis: 3, division: '501' },
    { id: 'u4', last_name: 'Roux', first_name: 'Ana', birth_date_epoch_millis: 4, division: 'DNL' }
  ]
};
const ctx = () => ({ ...state, members, schoolYear: '2026-2027', teacherName: id => names[id] });

const plan = buildPlan(ctx());
const louitClasses = new Set(['tle-louit', 'tle-louit-jeudi', '5e1-louit']);
assert(!plan.slotsToCreate.some(s => louitClasses.has(s.class_id)), "aucun créneau dans une classe de l'administrateur");
assert(!plan.slotsToCreate.some(s => s.user_id === 'L'), "aucun créneau au nom de l'administrateur");
assert(plan.classesToCreate.some(c => c.name === 'Terminale Jeudi — Olivier Benaiges' && c.teacherId === 'B'), 'la Terminale de Benaiges est la sienne');
const cb5e1 = plan.classesToCreate.find(c => c.teacherId === 'C' && c.grade === 'CINQUIEME' && c.class_number === 1);
assert(cb5e1, 'Boutillier reçoit sa propre 5e1, pas celle de Louit');
for (const k of ['B', 'M', 'C', 'R', 'S']) assert(plan.slotsToCreate.some(s => s.user_id === k), `les créneaux de ${names[k]} sont reconnus`);
assert(!plan.slotsToCreate.some(s => s.day_of_week === 'MARDI' && s.start_time === '08:00' && s.user_id === 'B'), 'un créneau existant n\'est pas recréé');
assert(!plan.activitiesToCreate.some(a => a.slot_id === 'slot-ob-6e3' && a.period_number === 1), 'une activité existante n\'est pas recréée');
assert(plan.activitiesToCreate.some(a => a.slot_id === 'slot-ob-6e3' && a.period_number === 3), 'les trous du créneau existant sont complétés');
assert(plan.skipped.some(s => s.classKey === '6e' && /sans numéro/.test(s.reason)), 'une classe sans numéro est laissée de côté');
const ids = plan.slotsToCreate.map(s => `${s.user_id}|${s.day_of_week}|${s.start_time}`);
assert.strictEqual(new Set(ids).size, ids.length, 'pas deux créneaux identiques dans un même import');
const cls = plan.classesToCreate.map(c => `${c.teacherId}|${c.grade}|${c.class_number}`);
assert.strictEqual(new Set(cls).size, cls.length, 'une seule classe créée par professeur et niveau');
const st6e3 = plan.studentsToAttach.find(x => x.classId === '6e3-ob');
assert.deepStrictEqual(st6e3.students.map(e => e.id), ['u2'], 'élève déjà présent laissé de côté, division 6EME3 reconnue');
assert.deepStrictEqual(plan.studentsToAttach.find(x => x.classId === cb5e1.id).students.map(e => e.id), ['u3'], 'division 501 reconnue');
assert(!plan.studentsToAttach.some(x => x.students.some(e => e.id === 'u4')), 'DNL jamais versé');

// Deuxième clic : on applique le plan, puis on recalcule. Rien ne doit rester à faire.
state.classes.push(...plan.classesToCreate.map(c => ({ id: c.id, user_id: 'L', assigned_teacher_id: c.teacherId, grade: c.grade, class_number: c.class_number, school_year: '2026-2027', name: c.name })));
state.slots.push(...plan.slotsToCreate);
state.activities.push(...plan.activitiesToCreate);
plan.studentsToAttach.forEach(g => g.students.forEach(e => state.classStudents.push({ ...e, class_id: g.classId })));
const again = buildPlan(ctx());
assert.strictEqual(again.classesToCreate.length + again.slotsToCreate.length + again.activitiesToCreate.length, 0, planText(again));
assert(!again.studentsToAttach.some(x => x.students.length), 'aucun élève ajouté deux fois');

// Deux comptes au même nom : on ne devine pas.
const twice = buildPlan({ ...ctx(), members: [...members, { id: 'R2', name: 'Regnier B.' }] });
assert(!twice.slotsToCreate.some(s => s.user_id === 'R' || s.user_id === 'R2'), 'nom ambigu : rien attribué');
assert(divisionMatches('6°3', classInfo('6e3')) && !divisionMatches('6E31', classInfo('6e3')));
console.log(`PASS import Excel (${plan.slotsToCreate.length} créneaux, ${plan.activitiesToCreate.length} activités, ${plan.classesToCreate.length} classes sur données fictives)`);
