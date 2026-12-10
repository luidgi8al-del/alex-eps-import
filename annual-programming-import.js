/* Import contrôlé de la programmation Excel 2026-2027.
 * Option A : une case sans classe reprend la classe explicite précédente du même créneau.
 * L'import ne remplace jamais une activité déjà renseignée : il complète uniquement les trous.
 */
(function () {
  const rows = [
    // Benaiges (OB)
    ['OB','MARDI','08:00',1,'6e3','Escalade'],['OB','MARDI','08:00',2,'6e3','Escalade'],['OB','MARDI','08:00',3,'6e3','Basket-ball'],['OB','MARDI','08:00',4,'6e3','Basket-ball'],
    ['OB','MARDI','14:00',1,'PREMIERE','Rugby'],['OB','MARDI','14:00',2,'PREMIERE','Rugby'],['OB','MARDI','14:00',3,'PREMIERE','Course de duree'],['OB','MARDI','14:00',4,'PREMIERE','Course de duree'],
    ['OB','MARDI','15:00',1,'PREMIERE','Volley-ball'],['OB','MARDI','15:00',2,'PREMIERE','Volley-ball'],['OB','MARDI','15:00',3,'PREMIERE','Musculation'],['OB','MARDI','15:00',4,'PREMIERE','Musculation'],
    ['OB','MARDI','16:00',1,'PREMIERE','Rugby'],['OB','MARDI','16:00',2,'PREMIERE','Rugby'],['OB','MARDI','16:00',3,'PREMIERE','Course de duree'],['OB','MARDI','16:00',4,'PREMIERE','Course de duree'],
    ['OB','MARDI','17:00',1,'PREMIERE','Volley-ball'],['OB','MARDI','17:00',2,'PREMIERE','Volley-ball'],['OB','MARDI','17:00',3,'PREMIERE','Musculation'],['OB','MARDI','17:00',4,'PREMIERE','Musculation'],
    ['OB','MERCREDI','08:00',1,'5e3','Volley-ball'],['OB','MERCREDI','08:00',2,'5e3','Volley-ball'],['OB','MERCREDI','08:00',3,'5e3','Rugby'],['OB','MERCREDI','08:00',4,'5e3','Rugby'],
    ['OB','MERCREDI','11:00',1,'3e4','Rugby'],['OB','MERCREDI','11:00',2,'3e4','Athlétisme'],['OB','MERCREDI','11:00',3,'3e4','Rugby'],
    ['OB','JEUDI','14:00',1,'TERMINALE','Musculation'],['OB','JEUDI','14:00',2,'TERMINALE','Musculation'],['OB','JEUDI','14:00',3,'TERMINALE','Musculation'],['OB','JEUDI','14:00',4,'TERMINALE','Gymnastique au sol'],
    ['OB','JEUDI','15:00',1,'TERMINALE','Volley-ball'],['OB','JEUDI','15:00',2,'TERMINALE','Volley-ball'],['OB','JEUDI','15:00',3,'TERMINALE','Volley-ball'],['OB','JEUDI','15:00',4,'TERMINALE','Volley-ball'],
    ['OB','VENDREDI','14:00',1,'3e4','Escalade'],['OB','VENDREDI','14:00',2,'3e4','Escalade'],['OB','VENDREDI','14:00',3,'3e4','Aquathlon'],['OB','VENDREDI','14:00',4,'3e4','Aquathlon'],
    ['OB','VENDREDI','15:00',1,'3e4','Rugby'],['OB','VENDREDI','15:00',2,'3e4','Rugby'],['OB','VENDREDI','15:00',3,'3e4','Badminton'],['OB','VENDREDI','15:00',4,'3e4','Badminton'],
    ['OB','VENDREDI','16:00',1,'5e3','Athlétisme'],['OB','VENDREDI','16:00',2,'5e3','Rugby'],['OB','VENDREDI','16:00',3,'5e3','Athlétisme'],['OB','VENDREDI','16:00',4,'5e3','Cirque'],
    // Lemonnier (ML)
    ['ML','MARDI','11:00',1,'4e3','Athlétisme'],['ML','MARDI','11:00',2,'4e3','Athlétisme'],['ML','MARDI','11:00',3,'4e3','Volley-ball'],['ML','MARDI','11:00',4,'4e3','Volley-ball'],
    ['ML','JEUDI','14:00',1,'4e3','Acrosport'],['ML','JEUDI','14:00',2,'4e3','Acrosport'],['ML','JEUDI','14:00',3,'4e3','Acrosport'],['ML','JEUDI','14:00',4,'4e3','Escalade'],
    ['ML','JEUDI','15:00',1,'4e3','Escalade'],['ML','JEUDI','15:00',2,'4e3','Escalade'],['ML','JEUDI','15:00',3,'4e3','Natation'],['ML','JEUDI','15:00',4,'4e3','Natation']
    // Boutillier (CB)
    ,['CB','LUNDI','08:00',1,'5e1','Rugby'],['CB','LUNDI','08:00',2,'5e1','Volley-ball'],['CB','LUNDI','08:00',3,'5e1','Cirque'],['CB','LUNDI','08:00',4,'5e1','Athlétisme'],
    ['CB','LUNDI','10:00',1,'5e2','Rugby'],['CB','LUNDI','10:00',2,'5e2','Rugby'],['CB','LUNDI','10:00',3,'5e2','Volley-ball'],['CB','LUNDI','10:00',4,'5e2','Volley-ball'],
    ['CB','LUNDI','11:00',1,'5e2','Cirque'],['CB','LUNDI','11:00',2,'5e2','Cirque'],['CB','LUNDI','11:00',3,'5e2','Athlétisme'],['CB','LUNDI','11:00',4,'5e2','Athlétisme'],
    ['CB','MARDI','11:00',1,'5e7','Rugby'],['CB','MARDI','11:00',2,'5e7','Athlétisme'],['CB','MARDI','11:00',3,'5e7','Cirque'],['CB','MARDI','11:00',4,'5e7','Athlétisme'],
    ['CB','MERCREDI','08:00',1,'5e1','Rugby'],['CB','MERCREDI','08:00',2,'5e1','Volley-ball'],['CB','MERCREDI','08:00',3,'5e1','Cirque'],['CB','MERCREDI','08:00',4,'5e1','Athlétisme'],
    ['CB','JEUDI','08:00',1,'5e7','Rugby'],['CB','JEUDI','08:00',2,'5e7','Volley-ball'],['CB','JEUDI','08:00',3,'5e7','Cirque'],['CB','JEUDI','08:00',4,'5e7','Athlétisme'],
    // Regnier (BR)
    ['BR','LUNDI','14:00',1,'4e6','Acrosport'],['BR','LUNDI','14:00',2,'4e6','Acrosport'],['BR','LUNDI','14:00',3,'4e6','Acrosport'],['BR','LUNDI','14:00',4,'4e6','Escalade'],
    ['BR','LUNDI','16:00',1,'4e1','Natation'],['BR','LUNDI','16:00',2,'4e1','Escalade'],['BR','LUNDI','16:00',3,'4e1','Volley-ball'],['BR','LUNDI','16:00',4,'4e1','Acrosport'],
    ['BR','MARDI','08:00',1,'6e7','Natation'],['BR','MARDI','08:00',2,'6e7','Natation'],['BR','MARDI','08:00',3,'6e7','Athlétisme'],['BR','MARDI','08:00',4,'6e7','Athlétisme'],
    ['BR','MARDI','09:00',1,'6e7','Escalade'],['BR','MARDI','09:00',2,'6e7','Escalade'],['BR','MARDI','09:00',3,'6e7','Natation'],['BR','MARDI','09:00',4,'6e7','Natation'],
    ['BR','MARDI','10:00',1,'4e7','Natation'],['BR','MARDI','10:00',2,'4e7','Natation'],['BR','MARDI','10:00',3,'4e7','Volley-ball'],['BR','MARDI','10:00',4,'4e7','Volley-ball'],
    ['BR','MARDI','11:00',1,'4e7','Danse'],['BR','MARDI','11:00',2,'4e7','Danse'],['BR','MARDI','11:00',3,'4e7','Escalade'],['BR','MARDI','11:00',4,'4e7','Escalade'],
    ['BR','JEUDI','08:00',1,'4e6','Athlétisme'],['BR','JEUDI','08:00',2,'4e6','Athlétisme'],['BR','JEUDI','08:00',3,'4e6','Volley-ball'],['BR','JEUDI','08:00',4,'4e6','Volley-ball'],
    ['BR','JEUDI','09:00',1,'4e7','Natation'],['BR','JEUDI','09:00',2,'4e7','Athlétisme'],['BR','JEUDI','09:00',3,'4e7','Danse'],['BR','JEUDI','09:00',4,'4e7','Ultimate'],
    ['BR','JEUDI','10:00',1,'6e7','Escalade'],['BR','JEUDI','10:00',2,'6e7','Escalade'],['BR','JEUDI','10:00',3,'6e7','Badminton'],['BR','JEUDI','10:00',4,'6e7','Badminton'],
    ['BR','VENDREDI','14:00',1,'4e1','Natation'],['BR','VENDREDI','14:00',2,'4e1','Natation'],['BR','VENDREDI','14:00',3,'4e1','Escalade'],['BR','VENDREDI','14:00',4,'4e1','Escalade'],
    ['BR','VENDREDI','15:00',1,'4e1','Volley-ball'],['BR','VENDREDI','15:00',2,'4e1','Volley-ball'],['BR','VENDREDI','15:00',3,'4e1','Acrosport'],['BR','VENDREDI','15:00',4,'4e1','Acrosport'],
    // Schmitt (FS)
    ['FS','LUNDI','08:00',1,'6e','Natation'],['FS','LUNDI','08:00',2,'6e','Natation'],['FS','LUNDI','08:00',3,'6e','Basket-ball'],['FS','LUNDI','08:00',4,'6e','Basket-ball'],
    ['FS','LUNDI','09:00',1,'6e','Gymnastique au sol'],['FS','LUNDI','09:00',2,'6e','Gymnastique au sol'],['FS','LUNDI','09:00',3,'6e','Badminton'],['FS','LUNDI','09:00',4,'6e','Badminton'],
    ['FS','LUNDI','10:00',1,'4e','Athlétisme'],['FS','LUNDI','10:00',2,'4e','Acrosport'],['FS','LUNDI','10:00',3,'4e','Volley-ball'],['FS','LUNDI','10:00',4,'4e','Escalade'],
    ['FS','LUNDI','11:00',1,'4e','Athlétisme'],['FS','LUNDI','11:00',2,'4e','Acrosport'],['FS','LUNDI','11:00',3,'4e','Volley-ball'],['FS','LUNDI','11:00',4,'4e','Escalade'],
    ['FS','MERCREDI','08:00',1,'5e6','Athlétisme'],['FS','MERCREDI','08:00',2,'5e6','Athlétisme'],['FS','MERCREDI','08:00',3,'5e6','Cirque'],['FS','MERCREDI','08:00',4,'5e6','Cirque'],
    ['FS','MERCREDI','09:00',1,'5e6','Volley-ball'],['FS','MERCREDI','09:00',2,'5e6','Volley-ball'],['FS','MERCREDI','09:00',3,'5e6','Rugby'],['FS','MERCREDI','09:00',4,'5e6','Rugby'],
    ['FS','MERCREDI','10:00',1,'5e5','Athlétisme'],['FS','MERCREDI','10:00',2,'5e5','Athlétisme'],['FS','MERCREDI','10:00',3,'5e5','Cirque'],['FS','MERCREDI','10:00',4,'5e5','Cirque'],
    ['FS','MERCREDI','11:00',1,'5e5','Volley-ball'],['FS','MERCREDI','11:00',2,'5e5','Volley-ball'],['FS','MERCREDI','11:00',3,'5e5','Rugby'],['FS','MERCREDI','11:00',4,'5e5','Rugby'],
    ['FS','JEUDI','08:00',1,'6e4','Natation'],['FS','JEUDI','08:00',2,'6e4','Natation'],['FS','JEUDI','08:00',3,'6e4','Athlétisme'],['FS','JEUDI','08:00',4,'6e4','Athlétisme'],
    ['FS','JEUDI','09:00',1,'6e4','Escalade'],['FS','JEUDI','09:00',2,'6e4','Escalade'],['FS','JEUDI','09:00',3,'6e4','Escalade'],['FS','JEUDI','09:00',4,'6e4','Escalade'],
    ['FS','VENDREDI','10:00',1,'4e4','Natation'],['FS','VENDREDI','10:00',2,'4e4','Natation'],['FS','VENDREDI','10:00',3,'4e4','Acrosport'],['FS','VENDREDI','10:00',4,'4e4','Acrosport'],
    ['FS','VENDREDI','11:00',1,'4e4','Volley-ball'],['FS','VENDREDI','11:00',2,'4e4','Volley-ball'],['FS','VENDREDI','11:00',3,'4e4','Escalade'],['FS','VENDREDI','11:00',4,'4e4','Escalade'],
    ['FS','VENDREDI','12:00',1,'5e5','Volley-ball'],['FS','VENDREDI','12:00',2,'5e5','Basket-ball'],['FS','VENDREDI','12:00',3,'5e5','Gymnastique au sol'],['FS','VENDREDI','12:00',4,'5e5','Natation'],
    ['FS','VENDREDI','14:00',1,'4e2','Volley-ball'],['FS','VENDREDI','14:00',2,'4e2','Volley-ball'],['FS','VENDREDI','14:00',3,'4e2','Acrosport'],['FS','VENDREDI','14:00',4,'4e2','Acrosport'],
    ['FS','VENDREDI','15:00',1,'4e2','Escalade'],['FS','VENDREDI','15:00',2,'4e2','Escalade'],['FS','VENDREDI','15:00',3,'4e2','Natation'],['FS','VENDREDI','15:00',4,'4e2','Natation'],
    ['FS','VENDREDI','16:00',1,'5e6','Volley-ball'],['FS','VENDREDI','16:00',2,'5e6','Basket-ball'],['FS','VENDREDI','16:00',3,'5e6','Gymnastique au sol'],['FS','VENDREDI','16:00',4,'5e6','Natation']
  ].map(([teacher, day, time, period, classKey, activity]) => ({teacher, day, time, period, classKey, activity}));

  const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  function classMatches(label, key) {
    const a = norm(label), b = norm(key);
    if (!a || !b) return false;
    if (b === 'PREMIERE') return a.includes('PREMIERE') || a.includes('1ERE') || /^1[A-Z]?/.test(a);
    if (b === 'TERMINALE') return a.includes('TERMINALE') || a.includes('TERM');
    const m = b.match(/^(\d)(\d)$/); // Excel notation 5e3 -> 53
    return m ? a.includes(m[1] + 'E' + m[2]) || a.includes(m[1] + m[2]) : a.includes(b);
  }
  function teacherMatches(label, key) {
    const a = norm(label), b = norm(key);
    return a.includes(b) || (b === 'ML' && (a.includes('LEMONNIER') || a === 'ML')) || (b === 'OB' && (a.includes('BENAIGES') || a === 'OB'));
  }
  function teacherIdFor(key) {
    const members = typeof planningTeacherMembers === 'function' ? planningTeacherMembers() : [];
    const m = members.find(x => teacherMatches(x.name || x.email, key));
    // Ne jamais replier sur le compte administrateur : sinon une ligne destinée à
    // un collègue se retrouve dans le planning personnel de l'administrateur.
    return m?.id || null;
  }
  function classInfo(key) {
    const value = norm(key);
    const m = value.match(/^([2-6])E([1-8])$/);
    if (m) {
      const grades = { '6':'SIXIEME', '5':'CINQUIEME', '4':'QUATRIEME', '3':'TROISIEME', '2':'SECONDE' };
      return { grade: grades[m[1]], number: Number(m[2]) };
    }
    if (value === 'PREMIERE' || value === '1ERE') return { grade:'PREMIERE', number:1 };
    if (value === 'TERMINALE' || value === 'TERM') return { grade:'TERMINALE', number:1 };
    return null;
  }
  function manualOnly(key) { const value = norm(key); return value === 'DNL' || value === 'TEPPCS' || value === '2M'; }
  function slotTime(slot) { return String(slot?.start_time || '').slice(0, 5); }
  function candidates() {
    const slots = (Array.isArray(planningCommunitySlots) && planningCommunitySlots.length ? planningCommunitySlots : planningSlots || []).filter(s => !s.deleted);
    const acts = (Array.isArray(planningCommunityActivities) && planningCommunityActivities.length ? planningCommunityActivities : planningActivities || []).filter(a => !a.deleted);
    return rows.map(row => {
      const matching = slots.filter(s => String(s.day_of_week).toUpperCase() === row.day && slotTime(s) === row.time && teacherMatches(s.teacher_label || s.teacher_name, row.teacher));
      const byClass = matching.filter(s => classMatches(s.class_label || s.class_name, row.classKey));
      const slot = byClass[0] || null;
      const existing = slot && acts.find(a => String(a.slot_id) === String(slot.id) && Number(a.period_number) === row.period);
      return {row, slot, existing, ambiguous: matching.length > 1 && !slot};
    });
  }
  async function createMissingSlot(item, groupRows) {
    if (manualOnly(item.row.classKey)) return null;
    const info = classInfo(item.row.classKey);
    if (!info || typeof planningFindOrCreateClass !== 'function') return null;
    const targetTeacher = teacherIdFor(item.row.teacher);
    if (!targetTeacher) return null;
    // Réutiliser une classe déjà connue, même si elle a été préparée par un autre compte.
    let cls = (planningClasses || []).find(c => c.grade === info.grade && c.class_number === info.number && !c.deleted);
    let classId = cls?.id;
    if (!classId) classId = await planningFindOrCreateClass(info.grade, info.number, targetTeacher);
    const existingSlot = (planningSlots || []).find(s => !s.deleted && String(s.class_id) === String(classId) && String(s.day_of_week).toUpperCase() === item.row.day && slotTime(s) === item.row.time);
    if (existingSlot) return existingSlot;
    const id = crypto.randomUUID();
    const hhmm = item.row.time.split(':').map(Number);
    const startMinutes = hhmm[0] * 60 + hhmm[1];
    const teacherLabel = typeof planningTeacherNameFor === 'function' ? planningTeacherNameFor(targetTeacher) : item.row.teacher;
    await enregistrerLigne('class_schedule_slots', { id, user_id: targetTeacher || session.user_id, class_id: classId, day_of_week: item.row.day, start_time: item.row.time, duration_minutes: 60, installation_name: null, class_label: planningClassLabel(cls || planningClassById?.(classId)), teacher_label: teacherLabel, updated_at: new Date().toISOString(), deleted: false });
    const slot = { id, user_id: targetTeacher || session.user_id, class_id: classId, day_of_week: item.row.day, start_time: item.row.time, duration_minutes: 60, class_label: item.row.classKey, teacher_label: teacherLabel, deleted:false };
    // La classe existait déjà : les élèves y sont déjà attachés. Si elle vient d'être créée,
    // on recopie les élèves de la classe source de même niveau/numéro quand elle existe.
    if (!cls) {
      const source = (planningClasses || []).find(c => c.id !== classId && c.grade === info.grade && c.class_number === info.number && !c.deleted);
      if (source) {
        const students = await lireTable('students', `students?class_id=eq.${encodeURIComponent(source.id)}&deleted=eq.false&select=*`, { ou: s => s.class_id === source.id && !s.deleted });
        for (const student of students) await enregistrerLigne('students', { ...student, class_id: classId, updated_at: new Date().toISOString() });
      }
    }
    return slot;
  }
  async function openAnnualExcelImport() {
    const all = candidates(), matched = all.filter(x => x.slot), missing = all.filter(x => !x.slot), pending = matched.filter(x => !x.existing);
    const list = pending.slice(0, 16).map(x => `${x.row.teacher} · ${x.row.day.slice(0,3)} ${x.row.time} · P${x.row.period} · ${x.row.activity}`).join('\n');
    const message = `Programmation Excel · option A\n\n${pending.length} activité(s) seront ajoutée(s), ${matched.length - pending.length} déjà présente(s), ${missing.length} créneau(x) à créer.\n\n${list}${pending.length > 16 ? '\n…' : ''}\n\nProfesseurs concernés : Benaiges, Lemonnier, Regnier, Boutillier et Schmitt.\nDNL et TEPPCS seront laissés de côté.\n\nOK pour compléter et créer les créneaux manquants ?`;
    if (!pending.length && !missing.length) { alert('Aucune modification nécessaire : la programmation est déjà complète.'); return; }
    if (!confirm(message)) return;
    (async () => {
      let written = 0;
      const groups = new Map();
      for (const item of all) {
        const key = `${item.row.teacher}|${item.row.day}|${item.row.time}|${item.row.classKey}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
      for (const groupRows of groups.values()) {
        const first = groupRows[0];
        let slot = first.slot;
        if (!slot) slot = await createMissingSlot(first, groupRows);
        if (!slot) continue;
        for (const item of groupRows) {
          const existing = (planningActivities || []).find(a => String(a.slot_id) === String(slot.id) && Number(a.period_number) === item.row.period && !a.deleted);
          if (existing || manualOnly(item.row.classKey)) continue;
          // La politique Supabase exige que l'auteur de la ligne soit le compte connecté.
          await enregistrerLigne('period_activities', { id: crypto.randomUUID(), user_id: session.user_id, slot_id: slot.id, period_number: item.row.period, apsa_name: item.row.activity, updated_at: new Date().toISOString(), deleted: false });
          written++;
        }
      }
      try { await modeHorsConnexion?.synchroniser(); } catch {}
      try { await loadPlanningSlots(); await loadPlanningActivities(); await loadPlanningCommunity(); } catch {}
      alert(`${written} activité(s) ajoutée(s). Les classes et créneaux manquants ont été créés quand une classe correspondante était identifiable.`);
      if (typeof loadAnnualPlan === 'function') await loadAnnualPlan({silent: true});
    })().catch(error => alert(`Import interrompu : ${error?.message || error}`));
  }
  globalThis.openAnnualExcelImport = openAnnualExcelImport;
})();
