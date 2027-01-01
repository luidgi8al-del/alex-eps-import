/* ASLVH : bilan de l'année AS et présences d'un élève (mêmes règles que AsBilanReport.kt).
 *
 * Calcul pur, sans écran : les deux fonctions rendent un tableau { title, headers, rows,
 * context } que les téléchargements AS savent déjà écrire en Excel ou en PDF.
 * L'année scolaire commence le 1er août : en décembre 2026 on compte depuis le 01/08/2026,
 * en mars 2027 aussi. */
(function (root) {
  const DAY = 86400000;
  const CATEGORIES = ['BENJAMIN', 'MINIME', 'CADET', 'JUNIOR'];
  const LABELS = {
    BENJAMIN: { M: 'Benjamin', F: 'Benjamine', '': 'Benjamin(e)' }, MINIME: { M: 'Minime Garcon', F: 'Minime Fille', '': 'Minime' },
    CADET: { M: 'Cadet', F: 'Cadette', '': 'Cadet(te)' }, JUNIOR: { M: 'Junior', F: 'Juniore', '': 'Junior(e)' }
  };
  const sexOf = s => (s?.sex === 'M' || s?.sex === 'F') ? s.sex : '';
  const compare = (a, b) => String(a || '').localeCompare(String(b || ''), 'fr');
  const pct = (n, total) => total ? Math.round(n * 100 / total) + ' %' : '—';
  const two = n => String(n).padStart(2, '0');
  const frDate = ms => { const d = new Date(Number(ms)); return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`; };

  function schoolYearStart(today = new Date()) {
    return new Date(today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1, 7, 1).getTime();
  }
  function yearLabel(today = new Date()) {
    const y = new Date(schoolYearStart(today)).getFullYear();
    return `${y}-${y + 1}`;
  }
  function slotLabel(slot) {
    const day = slot.day_of_week ? slot.day_of_week[0] + String(slot.day_of_week).slice(1).toLowerCase() : '';
    const hours = [slot.start_time, slot.end_time].filter(Boolean).map(t => String(t).slice(0, 5)).join('-');
    return [String(slot.activity_name || 'Créneau').trim(), day, hours].filter(Boolean).join(' · ');
  }
  const live = rows => (rows || []).filter(r => r && !r.deleted);

  /** Données de l'année : séances des créneaux depuis le 1er août, et leurs pointages. */
  function yearData(data, today) {
    const start = schoolYearStart(today);
    const students = [...new Map(live(data.students).filter(s => s.licensed).map(s => [String(s.id), s])).values()];
    const ids = new Set(students.map(s => String(s.id)));
    const slots = live(data.slots);
    const sessions = live(data.sessions).filter(s => s.slot_id && Number(s.date_epoch_millis) >= start);
    const sessionIds = new Set(sessions.map(s => String(s.id)));
    const attendance = live(data.attendance).filter(a => sessionIds.has(String(a.session_id)));
    return { start, students, ids, slots, sessions, attendance };
  }

  function yearReport(data, today = new Date()) {
    const { start, students, ids, slots, sessions, attendance } = yearData(data, today);
    const rows = [];
    let appels = 0, pointes = 0, presents = 0;
    // 1. Créneaux : inscrits, appels faits, taux de présence sur les élèves pointés.
    for (const slot of [...slots].sort((a, b) => compare(slotLabel(a), slotLabel(b)))) {
      const inscrits = new Set(live(data.memberships).filter(m => String(m.slot_id) === String(slot.id) && ids.has(String(m.student_id))).map(m => String(m.student_id))).size;
      const siennes = sessions.filter(s => String(s.slot_id) === String(slot.id));
      const idsSeances = new Set(siennes.map(s => String(s.id)));
      const marks = attendance.filter(a => idsSeances.has(String(a.session_id)));
      const ok = marks.filter(a => a.present).length;
      appels += siennes.length; pointes += marks.length; presents += ok;
      rows.push(['Créneau', slotLabel(slot), `${siennes.length} appel(s)`, String(inscrits), pct(ok, marks.length)]);
    }
    // 2. Licenciés par catégorie et par sexe (les compétitions UNSS sont séparées).
    for (const category of CATEGORIES) for (const sex of ['F', 'M', '']) {
      const n = students.filter(s => String(s.category || 'MINIME').toUpperCase() === category && sexOf(s) === sex).length;
      if (n) rows.push(['Licenciés', LABELS[category][sex], '', String(n), pct(n, students.length)]);
    }
    const filles = students.filter(s => sexOf(s) === 'F').length, garcons = students.filter(s => sexOf(s) === 'M').length;
    const inconnus = students.length - filles - garcons;
    rows.push(['Licenciés', 'Filles', '', String(filles), pct(filles, students.length)]);
    rows.push(['Licenciés', 'Garçons', '', String(garcons), pct(garcons, students.length)]);
    if (inconnus) rows.push(['Licenciés', 'Sexe non renseigné', '', String(inconnus), pct(inconnus, students.length)]);
    rows.push(['Licenciés', 'Total', '', String(students.length), '']);
    // 3. Sorties AS de l'année : réalisées (date passée) ou à venir, avec leurs participants.
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const outings = live(data.outings).filter(o => Number(o.date) >= start).sort((a, b) => Number(a.date) - Number(b.date));
    let realisees = 0;
    for (const o of outings) {
      const done = Number(o.date) < todayStart;
      if (done) realisees++;
      rows.push(['Sortie AS', String(o.label || 'Sortie AS'), `${frDate(o.date)} · ${done ? 'réalisée' : 'à venir'}`, String(o.participants ?? ''), '']);
    }
    const summary = { licencies: students.length, filles, garcons, creneaux: slots.length, appels,
      tauxPresence: pct(presents, pointes), sortiesRealisees: realisees, sortiesAVenir: outings.length - realisees };
    return {
      title: `ASLVH · Bilan de l'année ${yearLabel(today)}`,
      headers: ['Rubrique', 'Élément', 'Détail', 'Nombre', 'Taux / part'],
      rows, summary,
      context: `${students.length} licencié(s) · ${appels} appel(s) · présence ${summary.tauxPresence} · ${realisees} sortie(s) réalisée(s) · depuis le ${frDate(start)}`
    };
  }

  /** Présences d'un élève à tous ses créneaux depuis le 1er août, de la plus récente à la plus ancienne. */
  function studentAttendance(data, student, today = new Date()) {
    const { start, slots, sessions, attendance } = yearData({ ...data, students: [{ ...student, licensed: true }] }, today);
    const bySession = new Map(sessions.map(s => [String(s.id), s]));
    const bySlot = new Map(slots.map(s => [String(s.id), s]));
    const marks = attendance.filter(a => String(a.student_id) === String(student.id) && bySession.has(String(a.session_id)))
      .map(a => ({ a, s: bySession.get(String(a.session_id)) }))
      .sort((x, y) => Number(y.s.date_epoch_millis) - Number(x.s.date_epoch_millis));
    const present = marks.filter(m => m.a.present).length;
    const name = `${String(student.last_name || '').toLocaleUpperCase('fr')} ${student.first_name || ''}`.trim();
    return {
      title: `ASLVH · Présences de ${name}`,
      headers: ['Date', 'Créneau', 'Présence'],
      rows: marks.map(({ a, s }) => [frDate(s.date_epoch_millis), bySlot.has(String(s.slot_id)) ? slotLabel(bySlot.get(String(s.slot_id))) : 'Créneau supprimé', a.present ? 'Présent(e)' : 'Absent(e)']),
      summary: { seances: marks.length, presents: present, absents: marks.length - present, taux: pct(present, marks.length) },
      context: `${marks.length} séance(s) pointée(s) · ${present} présence(s) · ${marks.length - present} absence(s) · taux ${pct(present, marks.length)} · depuis le ${frDate(start)}`
    };
  }

  const api = { yearReport, studentAttendance, schoolYearStart, yearLabel, slotLabel };
  root.EpsAsBilan = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
