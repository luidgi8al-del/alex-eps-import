/* Import contrôlé de la programmation Excel 2026-2027.
 *
 * Réécrit le 11/12/2026 après un premier passage qui avait :
 * - posé des créneaux de collègues dans le planning personnel de l'administrateur ;
 * - rattaché des créneaux d'un collègue à une classe de l'administrateur (même niveau) ;
 * - tout recréé en double quand on cliquait deux fois.
 *
 * Règles désormais :
 * - chaque professeur est reconnu par son nom (Benaiges, Lemonnier, Boutillien, Regnier, Schmitt) ;
 *   sans correspondance certaine, ses lignes sont laissées de côté, jamais données à quelqu'un d'autre ;
 * - seule une classe de ce professeur est utilisée (préparée pour lui, ou à lui) ;
 * - tout est calculé d'abord, montré dans une fenêtre, puis écrit seulement après « Importer » ;
 * - un créneau ou une activité déjà présents ne sont jamais recréés ni modifiés ;
 * - les élèves viennent du répertoire (même division), copiés sans doublon ; DNL et TEPPCS restent manuels.
 */
(function () {
  // Relu dans « Programmation Annuelle 26-27.xlsx » le 11/12/2026 et validé par l'administrateur :
  // 4 activités sur 4 lignes = 1 h ; 4 activités sur 2 lignes chacune = 2 h ; 3 activités = 2 h en
  // 3 périodes (Terminale, et les 4e alignées sur elle). Libellés d'athlétisme sans accent, comme les
  // contenus du site. P4 de la 3e4 du mercredi (Gymnase Gym) : activité à préciser, laissée vide. DNL, TEPPCS, 2M, Golf, AS et 2nde8 restent manuels.
  // [professeur, jour, début, durée en minutes, classe, activités P1..Pn]
  const rows = [
    ["OB", "MARDI", "08:00", 120, "6e3", ["Escalade", "Basket-ball", "Athletisme - sprint / relais", "Natation"]],
    ["OB", "MARDI", "14:00", 120, "PREMIERE-1", ["Rugby", "3 x 500 m", "Volley-ball", "Musculation"]],
    ["OB", "MARDI", "16:00", 120, "PREMIERE-2", ["Rugby", "3 x 500 m", "Volley-ball", "Musculation"]],
    ["OB", "MERCREDI", "08:00", 120, "5e3", ["Volley-ball", "Rugby", "Athletisme - relais / sprint", "Cirque"]],
    ["OB", "MERCREDI", "11:00", 60, "3e4", ["Rugby", "Athletisme - sprint / duree", "Rugby"]],
    ["OB", "JEUDI", "14:00", 120, "TERMINALE-2", ["Musculation", "Gymnastique au sol", "Volley-ball"]],
    ["OB", "VENDREDI", "14:00", 120, "3e4", ["Escalade", "Aquathlon", "Rugby", "Badminton"]],
    ["OB", "VENDREDI", "16:00", 60, "5e3", ["Athletisme - relais / sprint", "Rugby", "Athletisme - relais / sprint", "Cirque"]],
    ["ML", "MARDI", "11:00", 60, "4e3", ["Athlétisme", "Athlétisme", "Volley-ball", "Volley-ball"]],
    ["ML", "JEUDI", "14:00", 120, "4e3", ["Acrosport", "Escalade", "Natation"]],
    ["CB", "LUNDI", "08:00", 60, "5e1", ["Rugby", "Volley-ball", "Cirque", "Athletisme - relais / sprint"]],
    ["CB", "LUNDI", "10:00", 120, "5e2", ["Rugby", "Volley-ball", "Cirque", "Athletisme - relais / sprint"]],
    ["CB", "MARDI", "11:00", 60, "5e7", ["Rugby", "Athletisme - relais / sprint", "Cirque", "Athletisme - relais / sprint"]],
    ["CB", "MERCREDI", "08:00", 120, "5e1", ["Rugby", "Volley-ball", "Cirque", "Athletisme - relais / sprint"]],
    ["CB", "MERCREDI", "10:00", 60, "5e2", ["Rugby", "Renforcement", "Cirque", "Athletisme - relais / sprint"]],
    ["CB", "JEUDI", "08:00", 120, "5e7", ["Rugby", "Volley-ball", "Cirque", "Athletisme - relais / sprint"]],
    ["BR", "LUNDI", "14:00", 120, "4e6", ["Acrosport", "Escalade", "Natation"]],
    ["BR", "LUNDI", "16:00", 60, "4e1", ["Natation", "Escalade", "Volley-ball", "Acrosport"]],
    ["BR", "MARDI", "08:00", 120, "6e7", ["Natation", "Athletisme - sprint / relais", "Escalade", "Natation"]],
    ["BR", "MARDI", "10:00", 120, "4e7", ["Natation", "Volley-ball", "Danse", "Escalade"]],
    ["BR", "JEUDI", "08:00", 60, "4e6", ["Athlétisme", "Athlétisme", "Volley-ball", "Volley-ball"]],
    ["BR", "JEUDI", "09:00", 60, "4e7", ["Natation", "Athlétisme", "Danse", "Ultimate"]],
    ["BR", "JEUDI", "10:00", 120, "6e7", ["Escalade", "Badminton", "Basket-ball", "Danse"]],
    ["BR", "VENDREDI", "14:00", 120, "4e1", ["Natation", "Escalade", "Volley-ball", "Acrosport"]],
    ["FS", "LUNDI", "08:00", 120, "6e4", ["Natation", "Basket-ball", "Gymnastique au sol", "Badminton"]],
    ["FS", "LUNDI", "10:00", 60, "4e4", ["Athlétisme", "Acrosport", "Volley-ball", "Escalade"]],
    ["FS", "LUNDI", "11:00", 60, "4e2", ["Athlétisme", "Acrosport", "Volley-ball", "Escalade"]],
    ["FS", "LUNDI", "14:00", 120, "TERMINALE-1", ["Natation sauvetage", "Pentabond", "Badminton"]],
    ["FS", "MERCREDI", "08:00", 120, "5e6", ["Athletisme - relais / sprint", "Cirque", "Volley-ball", "Rugby"]],
    ["FS", "MERCREDI", "10:00", 120, "5e5", ["Athletisme - relais / sprint", "Cirque", "Volley-ball", "Rugby"]],
    ["FS", "JEUDI", "08:00", 120, "6e4", ["Natation", "Athletisme - sprint / relais", "Escalade", "Escalade"]],
    ["FS", "JEUDI", "14:00", 120, "TERMINALE-2", ["Natation sauvetage", "Pentabond", "Badminton"]],
    ["FS", "VENDREDI", "10:00", 120, "4e4", ["Natation", "Acrosport", "Volley-ball", "Escalade"]],
    ["FS", "VENDREDI", "13:00", 60, "5e5", ["Volley-ball", "Basket-ball", "Gymnastique au sol", "Natation"]],
    ["FS", "VENDREDI", "14:00", 120, "4e2", ["Volley-ball", "Acrosport", "Escalade", "Natation"]],
    ["FS", "VENDREDI", "16:00", 60, "5e6", ["Volley-ball", "Basket-ball", "Gymnastique au sol", "Natation"]],
  ].map(([teacher, day, time, duration, classKey, activities]) => ({ teacher, day, time, duration, classKey, activities }));

  const TEACHERS = { OB: 'BENAIGES', ML: 'LEMONNIER', CB: 'BOUTILLIEN', BR: 'REGNIER', FS: 'SCHMITT' };
  const GRADES = { '6': 'SIXIEME', '5': 'CINQUIEME', '4': 'QUATRIEME', '3': 'TROISIEME', '2': 'SECONDE' };
  const norm = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  /** Le compte du professeur, seulement si un seul membre porte ce nom. */
  function memberFor(key, members) {
    const surname = TEACHERS[key];
    if (!surname) return null;
    const found = (members || []).filter(m => m && m.id && (norm(m.name).includes(surname) || norm(m.email).includes(surname)));
    return found.length === 1 ? found[0] : null;
  }
  function manualOnly(key) { const v = norm(key); return v === 'DNL' || v === 'TEPPCS' || v === '2M'; }
  /** Niveau et numéro. Une Terminale porte son jour (Lundi = 1, Jeudi = 2), comme à la création. */
  function classInfo(key, day) {
    const v = norm(key);
    const m = v.match(/^([2-6])E([1-9])$/);
    if (m) return { grade: GRADES[m[1]], number: Number(m[2]), digits: m[1] + m[2], named: false };
    const n = v.match(/^(PREMIERE|TERMINALE)([12])$/);
    if (n) return { grade: n[1], number: Number(n[2]), named: true };
    return null;
  }
  /** « 6e3 » du répertoire : 6E3, 6EME3, 603, 6°3… */
  function divisionMatches(division, info) {
    const m = norm(division).match(/^([2-6])(?:E|EME|IEME)?0?([1-9])$/);
    return Boolean(m && info?.digits && m[1] + m[2] === info.digits);
  }
  function labelMatches(label, info) {
    const a = norm(label);
    if (!info || !a) return false;
    if (info.grade === 'PREMIERE') return a.includes('PREMIERE') && !a.includes('EPPCS') && a.includes(info.number === 2 ? '16H' : '14H');
    if (info.grade === 'TERMINALE') return a.includes('TERMINALE') && !a.includes('EPPCS') && a.includes(info.number === 2 ? 'JEUDI' : 'LUNDI');
    const m = a.match(/^([2-6])(?:E|EME|IEME)?0?([1-9])$/);
    return Boolean(m && m[1] + m[2] === info.digits);
  }
  const slotTime = s => String(s?.start_time || '').slice(0, 5);
  const studentKey = e => [String(e.last_name || '').trim().toLowerCase(), String(e.first_name || '').trim().toLowerCase(), e.birth_date_epoch_millis || ''].join('|');
  /** Le professeur qui fait cours dans la classe : celui à qui elle est préparée, sinon son propriétaire. */
  const effectiveTeacher = c => String(c.assigned_teacher_id || c.user_id || '');

  /**
   * Calcule tout ce que l'import ferait, sans rien écrire.
   * ctx : { members, classes, slots, activities, classStudents, roster, schoolYear, teacherName(id) }
   */
  function buildPlan(ctx) {
    const plan = { classesToCreate: [], slotsToCreate: [], activitiesToCreate: [], studentsToAttach: [], present: 0, skipped: [] };
    const classes = (ctx.classes || []).filter(c => !c.deleted);
    const slots = (ctx.slots || []).filter(s => !s.deleted);
    const activities = (ctx.activities || []).filter(a => !a.deleted);
    const classRefs = new Map();
    const skip = (first, reason) => plan.skipped.push({ teacher: TEACHERS[first.teacher] || first.teacher, day: first.day, time: first.time, classKey: first.classKey, reason });

    function resolveClass(member, info, classKey, teacherKey) {
      const ref = `${member.id}|${info.grade}|${info.number}`;
      if (classRefs.has(ref)) return classRefs.get(ref);
      const name = ctx.teacherName(member.id);
      const ownClass = classes.find(c => effectiveTeacher(c) === String(member.id) && c.grade === info.grade &&
        Number(c.class_number) === info.number && (!ctx.schoolYear || !c.school_year || c.school_year === ctx.schoolYear) &&
        (!info.named || String(c.name || '').endsWith(`— ${name}`)));
      let result;
      if (ownClass) result = { id: ownClass.id, label: ownClass.name, visible: true, created: false };
      else {
        // Une classe que le collègue a créée lui-même : invisible ici, mais ses créneaux la désignent.
        const viaSlot = slots.find(s => String(s.user_id) === String(member.id) && labelMatches(s.class_label, info));
        if (viaSlot) result = { id: viaSlot.class_id, label: viaSlot.class_label, visible: false, created: false };
        else {
          const label = info.named
            ? `${info.grade === 'PREMIERE' ? (info.number === 2 ? 'Première 16h' : 'Première 14h') : (info.number === 2 ? 'Terminale Jeudi' : 'Terminale Lundi')} — ${name}`
            : `${info.digits[0]}e${info.digits[1]}`;
          const created = { id: crypto.randomUUID(), grade: info.grade, class_number: info.number, name: label, teacherId: member.id, teacher: name };
          plan.classesToCreate.push(created);
          result = { id: created.id, label, visible: true, created: true };
        }
      }
      // Élèves : seulement les classes de collège qu'on voit (une classe de collègue reste la sienne).
      if (result.visible && !info.named) {
        const already = new Set((ctx.classStudents || []).filter(s => !s.deleted && String(s.class_id) === String(result.id)).map(studentKey));
        const fromRoster = (ctx.roster || []).filter(e => !e.deleted && divisionMatches(e.division, info) && !already.has(studentKey(e)));
        const seen = new Set();
        const unique = fromRoster.filter(e => { const k = studentKey(e); if (seen.has(k)) return false; seen.add(k); return true; });
        plan.studentsToAttach.push({ classId: result.id, label: result.label, classKey, students: unique, alreadyIn: already.size });
      }
      classRefs.set(ref, result);
      return result;
    }

    const minutes = t => { const [h, m] = String(t || '').slice(0, 5).split(':').map(Number); return h * 60 + (m || 0); };
    for (const first of rows) {
      if (manualOnly(first.classKey)) { skip(first, 'à ajouter à la main (DNL / TEPPCS)'); continue; }
      const member = memberFor(first.teacher, ctx.members);
      if (!member) { skip(first, 'professeur introuvable (ou plusieurs comptes à ce nom)'); continue; }
      const info = classInfo(first.classKey, first.day);
      if (!info) { skip(first, `classe « ${first.classKey} » non reconnue`); continue; }
      const mine = slots.filter(s => String(s.user_id) === String(member.id) && String(s.day_of_week).toUpperCase() === first.day);
      // Un créneau déjà saisi par le professeur, à la même heure : on le garde tel quel (horaire,
      // durée, classe) et on complète seulement ses activités manquantes.
      let slot = mine.find(s => slotTime(s) === first.time);
      let label;
      if (slot) {
        label = slot.class_label || first.classKey;
        const cls = classes.find(c => String(c.id) === String(slot.class_id));
        const sameClass = labelMatches(slot.class_label, info) || (cls && labelMatches(cls.name, info)) ||
          (cls && cls.grade === info.grade && Number(cls.class_number) === info.number);
        if (!sameClass) { skip(first, `le professeur a déjà un créneau à cette heure pour une autre classe (${label})`); continue; }
      } else {
        const debut = minutes(first.time), fin = debut + first.duration;
        const chevauche = mine.find(s => { const d = minutes(s.start_time); return d < fin && debut < d + Number(s.duration_minutes || 60); });
        if (chevauche) { skip(first, `chevauche le créneau ${slotTime(chevauche)} déjà saisi (${chevauche.class_label || 'classe'})`); continue; }
        const cls = resolveClass(member, info, first.classKey, first.teacher);
        label = cls.label;
        slot = { id: crypto.randomUUID(), user_id: member.id, class_id: cls.id, day_of_week: first.day, start_time: first.time,
          duration_minutes: first.duration, installation_name: null, class_label: cls.label, teacher_label: ctx.teacherName(member.id) };
        plan.slotsToCreate.push(slot);
      }
      first.activities.forEach((activity, i) => {
        const period = i + 1;
        if (activities.some(a => String(a.slot_id) === String(slot.id) && Number(a.period_number) === period)) { plan.present++; return; }
        // Au nom du professeur du créneau : son planning n'affiche que ses propres activités.
        plan.activitiesToCreate.push({ slot_id: slot.id, user_id: slot.user_id, period_number: period, apsa_name: activity,
          teacher: ctx.teacherName(member.id), day: first.day, time: first.time, classLabel: label });
      });
    }
    plan.studentsToAttach = plan.studentsToAttach.filter(x => x.students.length || x.alreadyIn === 0);
    return plan;
  }

  function planText(plan) {
    const lines = [];
    const byTeacher = new Map();
    for (const s of plan.slotsToCreate) {
      const t = s.teacher_label || '?';
      if (!byTeacher.has(t)) byTeacher.set(t, []);
      byTeacher.get(t).push(`${s.day_of_week.slice(0, 3)} ${s.start_time} · ${s.class_label}`);
    }
    lines.push(`Classes à créer : ${plan.classesToCreate.length}`);
    plan.classesToCreate.forEach(c => lines.push(`  • ${c.name} (préparée pour ${c.teacher || 'le professeur'})`));
    lines.push(`Créneaux à créer : ${plan.slotsToCreate.length}`);
    byTeacher.forEach((list, t) => lines.push(`  ${t} : ${list.join(', ')}`));
    lines.push(`Activités à ajouter : ${plan.activitiesToCreate.length} (déjà présentes : ${plan.present})`);
    lines.push(`Élèves à ajouter depuis le répertoire :`);
    plan.studentsToAttach.forEach(x => lines.push(`  • ${x.label} : ${x.students.length ? x.students.length + ' élève(s)' : 'aucun élève de cette division dans le répertoire'}${x.alreadyIn ? ` (déjà ${x.alreadyIn})` : ''}`));
    if (plan.skipped.length) {
      lines.push(`Laissé de côté :`);
      plan.skipped.forEach(s => lines.push(`  • ${s.teacher} ${s.day.slice(0, 3)} ${s.time} ${s.classKey} : ${s.reason}`));
    }
    return lines.join('\n');
  }

  let importRunning = false;

  async function loadContext() {
    await loadPlanningClasses();
    await loadPlanningSlots();
    await loadPlanningActivities();
    await loadPlanningCommunity();
    const byId = new Map();
    [...(planningSlots || []), ...(planningCommunitySlots || [])].forEach(s => byId.set(String(s.id), s));
    const actKey = a => `${a.slot_id}|${a.period_number}`;
    const acts = new Map();
    [...(planningActivities || []), ...(planningCommunityActivities || [])].filter(a => !a.deleted).forEach(a => acts.set(actKey(a), a));
    const roster = await lireTable('unss_students', 'unss_students?deleted=eq.false&select=*', { ou: e => !e.deleted });
    const classStudents = await lireTable('students', 'students?deleted=eq.false&select=class_id,last_name,first_name,birth_date_epoch_millis', { ou: s => !s.deleted });
    return {
      members: planningTeacherMembers(), classes: planningClasses || [], slots: [...byId.values()], activities: [...acts.values()],
      classStudents, roster, schoolYear: (document.getElementById('schoolYear') || {}).value || '2026-2027',
      teacherName: id => planningTeacherNameFor(id)
    };
  }

  function showPreview(text, canImport) {
    return new Promise(resolve => {
      const overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;padding:16px';
      overlay.innerHTML = `<div role="dialog" aria-modal="true" style="background:#fff;color:#1e293b;border-radius:12px;max-width:760px;width:100%;max-height:88vh;display:flex;flex-direction:column;padding:18px;gap:12px">
        <h2 style="margin:0">Programmation Excel : ce qui va être fait</h2>
        <p style="margin:0">Rien n'est encore écrit. Vérifiez la liste, puis importez ou annulez.</p>
        <pre id="annualImportPreview" style="overflow:auto;white-space:pre-wrap;background:#f1f5f9;padding:12px;border-radius:8px;margin:0;font-size:13px"></pre>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button class="secondary" id="annualImportCancel">Annuler</button>
          ${canImport ? '<button id="annualImportGo">Importer</button>' : ''}
        </div></div>`;
      overlay.querySelector('#annualImportPreview').textContent = text;
      const close = value => { overlay.remove(); resolve(value); };
      overlay.querySelector('#annualImportCancel').addEventListener('click', () => close(false));
      overlay.querySelector('#annualImportGo')?.addEventListener('click', () => close(true));
      document.body.appendChild(overlay);
    });
  }

  async function writePlan(plan) {
    const now = () => new Date().toISOString();
    const counts = { classes: 0, slots: 0, activities: 0, students: 0 };
    for (const c of plan.classesToCreate) {
      await enregistrerLigne('classes', { id: c.id, user_id: session.user_id, assigned_teacher_id: c.teacherId, grade: c.grade, class_number: c.class_number,
        school_year: (document.getElementById('schoolYear') || {}).value || '2026-2027', name: c.name, updated_at: now(), deleted: false });
      counts.classes++;
    }
    for (const s of plan.slotsToCreate) {
      await enregistrerLigne('class_schedule_slots', { ...s, updated_at: now(), deleted: false });
      counts.slots++;
    }
    for (const a of plan.activitiesToCreate) {
      // Au nom du professeur : autorisé à l'administrateur par 20261210120000_admin_prepare_planning.sql.
      await enregistrerLigne('period_activities', { id: crypto.randomUUID(), user_id: a.user_id, slot_id: a.slot_id, period_number: a.period_number,
        apsa_name: a.apsa_name, updated_at: now(), deleted: false });
      counts.activities++;
    }
    for (const group of plan.studentsToAttach) {
      for (const e of group.students) {
        // Une copie : la fiche du répertoire n'est jamais déplacée ni modifiée.
        await enregistrerLigne('students', { id: crypto.randomUUID(), class_id: group.classId, user_id: session.user_id,
          last_name: e.last_name, first_name: e.first_name,
          sex: (typeof sexFromValue === 'function' ? sexFromValue(e.sex) : null) || 'NON_PRECISE',
          birth_date_epoch_millis: e.birth_date_epoch_millis || null, student_email: e.student_email || null,
          parent1_email: e.parent_email || null, updated_at: now(), deleted: false });
        counts.students++;
      }
    }
    return counts;
  }

  async function openAnnualExcelImport() {
    if (importRunning) { EpsDialog.alert('Un import est déjà en cours.'); return; }
    if (typeof planningAdminMode === 'function' && !planningAdminMode()) { EpsDialog.alert("Cet import est réservé à l'administrateur."); return; }
    importRunning = true;
    try {
      let plan = buildPlan(await loadContext());
      const empty = !plan.classesToCreate.length && !plan.slotsToCreate.length && !plan.activitiesToCreate.length && !plan.studentsToAttach.some(x => x.students.length);
      const go = await showPreview(empty ? 'Rien à faire : tout est déjà en place.\n\n' + planText(plan) : planText(plan), !empty);
      if (!go) return;
      // Recalcul juste avant d'écrire : un autre appareil a pu compléter entre-temps.
      const before = planText(plan);
      plan = buildPlan(await loadContext());
      if (planText(plan).replace(/[0-9a-f-]{36}/g, '') !== before.replace(/[0-9a-f-]{36}/g, '')) {
        EpsDialog.alert('Le planning a changé pendant la vérification. Rien n\'a été écrit : relancez l\'import pour voir la nouvelle liste.');
        return;
      }
      const counts = await writePlan(plan);
      try { await modeHorsConnexion?.synchroniser(); } catch {}
      try { await loadPlanningSlots(); await loadPlanningActivities(); await loadPlanningCommunity(); } catch {}
      EpsDialog.alert(`Import terminé : ${counts.classes} classe(s), ${counts.slots} créneau(x), ${counts.activities} activité(s), ${counts.students} élève(s).`);
      if (typeof loadAnnualPlan === 'function') await loadAnnualPlan({ silent: true });
    } catch (error) {
      EpsDialog.alert(`Import interrompu : ${error?.message || error}`);
    } finally {
      importRunning = false;
    }
  }
  globalThis.openAnnualExcelImport = openAnnualExcelImport;
  globalThis.annualExcelImport = { buildPlan, planText, memberFor, classInfo, divisionMatches, labelMatches };
})();
