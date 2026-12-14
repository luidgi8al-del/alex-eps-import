/* Vue de lecture du Planning, sans duplication ni écriture dans annual_plan_blocks. */
(function () {
  let generation = 0, owner = null, archiveError = '', loadError = '';
  async function loadAnnualPlan({ silent = false } = {}) {
    const wrap = document.getElementById('annualPlanWrap');
    if (!wrap || !session?.user_id) return;
    const actor = session.user_id, view = annualView, request = ++generation;
    if (owner !== actor) { owner = actor; annualClassId = null; annualBlocks = []; }
    if (!silent) wrap.innerHTML = '<p class="muted">Chargement du Planning…</p>';
    let records = [], archiveFailure = '', planningFailure = '';
    try {
      await loadPlanningClasses();
      await loadPlanningSlots();
      if (view === 'eps') {
        await loadPlanningCommunity();
        if (planningCommunityError) throw new Error(planningCommunityError);
      }
      if (session?.user_id !== actor || request !== generation || annualView !== view) return;
      const filter = view === 'mine' ? `&user_id=eq.${encodeURIComponent(actor)}` : '';
      try {
        const loaded = await lireTable('annual_plan_blocks', `annual_plan_blocks?deleted=eq.false${filter}&select=*&order=start_date_epoch_millis.asc`);
        if (session?.user_id !== actor || request !== generation || annualView !== view) return;
        records = loaded.filter(b => !b.deleted && (view !== 'mine' || b.user_id === actor));
      } catch { archiveFailure = 'Les anciennes saisies manuelles ne sont pas disponibles pour le moment.'; }
    } catch (error) {
      planningFailure = error.message || 'Impossible de lire le Planning. Réessayez sans ressaisir votre programmation.';
    }
    if (session?.user_id !== actor || request !== generation || annualView !== view || planningMode !== 'annuelle') return;
    annualBlocks = records; archiveError = archiveFailure; loadError = planningFailure;
    renderAnnualPlan();
  }

  function annualPlanningGroups() {
    const mine = annualView === 'mine';
    const slots = (mine ? planningSlots : planningCommunitySlots || []).filter(s => !s.deleted && (!mine || s.user_id === session.user_id));
    const activities = (mine ? planningActivities : planningCommunityActivities).filter(a => !a.deleted);
    const groups = new Map();
    if (mine) planningClasses.filter(c => !c.deleted && (!c.user_id || c.user_id === session.user_id)).forEach(c => {
      groups.set(`${session.user_id}:${c.id}`, { key: `${session.user_id}:${c.id}`, classId: c.id, label: planningClassLabel(c), teacher: '', grade: c.grade, own: true, slots: [] });
    });
    slots.forEach(slot => {
      const own = slot.user_id === session.user_id;
      const cls = own ? planningClassById(slot.class_id) : null;
      const key = `${slot.user_id}:${slot.class_id || slot.class_label || slot.id}`;
      if (!groups.has(key)) groups.set(key, { key, classId: slot.class_id, label: cls ? planningClassLabel(cls) : slot.class_label || 'Classe non renseignée', teacher: slot.teacher_label || 'Enseignant non renseigné', grade: cls?.grade, own, slots: [] });
      groups.get(key).slots.push(slot);
    });
    return [...groups.values()].map(group => {
      group.slots.sort((a, b) => PLANNING_DAYS.findIndex(d => d.key === a.day_of_week) - PLANNING_DAYS.findIndex(d => d.key === b.day_of_week) || String(a.start_time).localeCompare(String(b.start_time)));
      const ids = new Set(group.slots.map(s => s.id));
      group.activities = activities.filter(a => ids.has(a.slot_id) && Number.isInteger(Number(a.period_number)) && Number(a.period_number) > 0);
      // Le découpage des collègues n'est pas exposé : ne pas leur inventer un P4.
      group.periods = group.grade ? Array.from({ length: planningPeriodCount(group.grade) }, (_, i) => i + 1) : [...new Set(group.activities.map(a => Number(a.period_number)))].sort((a, b) => a - b);
      return group;
    }).sort((a, b) => a.label.localeCompare(b.label, 'fr', { numeric: true }) || a.teacher.localeCompare(b.teacher, 'fr'));
  }

  function renderAnnualPlan() {
    const wrap = document.getElementById('annualPlanWrap');
    if (!wrap || owner !== session?.user_id) return;
    const groups = loadError ? [] : annualPlanningGroups();
    if (!groups.some(g => g.key === annualClassId)) annualClassId = null;
    const shown = annualClassId ? groups.filter(g => g.key === annualClassId) : groups;
    const slotLabel = slot => `${PLANNING_DAYS.find(d => d.key === slot?.day_of_week)?.label || slot?.day_of_week || 'Jour non renseigné'}${slot?.start_time ? ` · ${String(slot.start_time).slice(0, 5)}` : ''}`;
    wrap.innerHTML = `<section class="annual-planning">
      <div class="subtabbar"><button type="button" class="subtabbtn${annualView === 'mine' ? ' active' : ''}" data-annualview="mine">Ma programmation</button><button type="button" class="subtabbtn${annualView === 'eps' ? ' active' : ''}" data-annualview="eps">Programmation EPS</button></div>
      <header class="annual-heading"><div><h2>Programmation annuelle</h2><p>Les activités de votre Planning, réunies par classe et par période. Aucune ressaisie nécessaire.</p></div><div class="annual-heading-actions"><button type="button" class="secondary" id="annualPlanningEdit">${annualView === 'mine' ? 'Modifier dans le Planning' : 'Voir le Planning EPS'}</button>${typeof planningAdminMode === 'function' && planningAdminMode() ? '<button type="button" class="secondary" id="annualImportExcel">Compléter depuis Excel · OB / ML / BR / CB / FS</button>' : ''}</div></header>
      ${loadError ? `<p class="error" role="alert">${planningText(loadError)} <button type="button" class="secondary" id="annualPlanningRetry">Réessayer</button></p>` : ''}
      <label class="annual-class-filter">Classe<select id="annualClass"><option value="">Toutes les classes</option>${groups.map(g => `<option value="${planningText(g.key)}"${g.key === annualClassId ? ' selected' : ''}>${planningText(g.label)}${annualView === 'eps' ? ` · ${planningText(g.teacher || planningTeacherLabel())}` : ''}</option>`).join('')}</select></label>
      <div class="annual-class-list">${!shown.length ? (loadError ? '' : '<p class="muted">Aucune classe dans ce Planning. Ajoutez vos créneaux dans le Planning pour les retrouver ici.</p>') : shown.map(group => `<article class="annual-class" data-annual-class="${planningText(group.classId)}"><header><h3>${planningText(group.label)}</h3>${annualView === 'eps' ? `<span>${planningText(group.teacher || planningTeacherLabel())}</span>` : ''}</header>
        ${!group.slots.length ? '<p class="muted">Aucun créneau prévu dans le Planning.</p>' : ''}
        ${!group.periods.length ? '<p class="muted">Aucune activité par période renseignée dans ce Planning.</p>' : `<div class="annual-periods" style="--annual-period-count:${group.periods.length}">${group.periods.map(period => {
          const entries = group.slots.map(slot => ({ slot, activity: group.activities.find(a => a.slot_id === slot.id && Number(a.period_number) === period) }));
          return `<section class="annual-period" data-annual-period="${period}"><h4>P${period}</h4>${entries.length ? entries.map(({ slot, activity }) => `<div class="annual-activity"><strong>${planningText(activity?.apsa_name?.trim() || 'À renseigner dans le Planning')}</strong><small>${planningText(slotLabel(slot))}</small>${activity?.installation_name || slot.installation_name ? `<small>${planningText(activity?.installation_name || slot.installation_name)}</small>` : ''}</div>`).join('') : '<span class="muted">Aucun créneau</span>'}</section>`;
        }).join('')}</div>`}
        ${group.activities.some(a => !group.periods.includes(Number(a.period_number))) ? '<p class="muted">Certaines activités enregistrées sont hors du découpage actuel. Elles restent conservées dans le Planning.</p>' : ''}
      </article>`).join('')}</div>
      ${archiveError ? `<p class="muted">${planningText(archiveError)}</p>` : annualBlocks.length ? `<details class="annual-legacy"><summary>Anciennes saisies manuelles · ${annualBlocks.length}</summary><p>Conservées à part ; elles ne modifient pas les activités du Planning.</p>${annualBlocks.map(b => `<div><strong>${planningText(b.class_label || 'Classe non renseignée')} · ${planningText(b.apsa_name)}</strong><small>${planningText(annualMonth(b.start_date_epoch_millis))} → ${planningText(annualMonth(b.end_date_epoch_millis))}${b.session_count ? ` · ${planningText(b.session_count)} séances` : ''}${annualView === 'eps' ? ` · ${planningText(b.teacher_label || '')}` : ''}</small></div>`).join('')}</details>` : ''}
    </section>`;
    wrap.querySelectorAll('[data-annualview]').forEach(b => b.onclick = () => { annualView = b.dataset.annualview; annualClassId = null; loadAnnualPlan(); });
    wrap.querySelector('#annualClass').onchange = event => { annualClassId = event.target.value || null; renderAnnualPlan(); };
    wrap.querySelector('#annualPlanningEdit').onclick = () => { planningPeriod = 0; /* l'annee entiere : pas de bascule sur la periode en cours */ planningPeriodeInitialisee = true; showPlanningTab(annualView === 'mine' ? 'global' : 'eps'); };
    wrap.querySelector('#annualImportExcel')?.addEventListener('click', () => globalThis.openAnnualExcelImport?.());
    wrap.querySelector('#annualPlanningRetry')?.addEventListener('click', () => loadAnnualPlan());
  }
  globalThis.loadAnnualPlan = loadAnnualPlan;
  globalThis.renderAnnualPlan = renderAnnualPlan;
})();
