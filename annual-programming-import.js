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
  function openAnnualExcelImport() {
    const all = candidates(), matched = all.filter(x => x.slot), missing = all.filter(x => !x.slot), pending = matched.filter(x => !x.existing);
    const list = pending.slice(0, 16).map(x => `${x.row.teacher} · ${x.row.day.slice(0,3)} ${x.row.time} · P${x.row.period} · ${x.row.activity}`).join('\n');
    const message = `Programmation Excel · option A\n\n${pending.length} activité(s) seront ajoutée(s), ${matched.length - pending.length} déjà présente(s), ${missing.length} non trouvée(s).\n\n${list}${pending.length > 16 ? '\n…' : ''}\n\nProfesseurs concernés : Benaiges, Lemonnier, Regnier, Boutillier et Schmitt.\n\nOK pour compléter uniquement les cases vides ?`;
    if (!pending.length) { alert(`Aucune case vide correspondante. ${missing.length} ligne(s) Excel ne correspondent pas à un créneau existant.`); return; }
    if (!confirm(message)) return;
    (async () => {
      let written = 0;
      for (const item of pending) {
        // La politique Supabase exige que l'auteur de la ligne soit le compte connecté.
        // Le créneau conserve son professeur cible ; la ligne reste donc visible par créneau
        // dans le Planning EPS sans contourner la RLS.
        await enregistrerLigne('period_activities', { id: crypto.randomUUID(), user_id: session.user_id, slot_id: item.slot.id, period_number: item.row.period, apsa_name: item.row.activity, updated_at: new Date().toISOString(), deleted: false });
        written++;
      }
      try { await modeHorsConnexion?.synchroniser(); } catch {}
      alert(`${written} activité(s) ajoutée(s). Les créneaux sans correspondance ont été conservés pour vérification.`);
      if (typeof loadAnnualPlan === 'function') await loadAnnualPlan({silent: true});
    })().catch(error => alert(`Import interrompu : ${error?.message || error}`));
  }
  globalThis.openAnnualExcelImport = openAnnualExcelImport;
})();
