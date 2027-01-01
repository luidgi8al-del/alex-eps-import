/* ASLVH · statistiques d'un élève et Dates AS.
 * Découpé de aslvh.js le 01/01/2027 sans changer le code : même portée globale,
 * chargé juste après aslvh.js (index.html). Les tests lisent l'ensemble via tests/aslvh-source.cjs. */

// ---- Statistiques UNSS d'un eleve (miroir de StudentUnssStatsScreen.kt) ----
// Seances du groupe, presences, absences, taux, puis l'historique date par date.
// Une seance sans ligne d'appel pour cet eleve compte comme une absence, comme dans l'app.

async function openUnssStudentStats(group, student, sessions) {
  const panel = document.getElementById("unssPanel");
  ouvrirFenetreUnss();
  panel.innerHTML = '<div class="muted">Chargement des statistiques...</div>';

  const sessionIds = sessions.map(s => s.id);
  let attendance = [];
  if (sessionIds.length) {
    attendance = await lireTable("unss_attendance",
      `unss_attendance?student_id=eq.${student.id}&session_id=in.(${sessionIds.join(",")})&select=*`,
      { ou: a => a.student_id === student.id && sessionIds.includes(a.session_id) });
  }

  const presenceBySession = {};
  attendance.forEach(a => { presenceBySession[a.session_id] = !!a.present; });

  const total = sessions.length;
  const present = sessions.filter(s => presenceBySession[s.id]).length;
  const absent = total - present;
  const rate = total === 0 ? 0 : Math.round((present / total) * 100);

  const ordered = sessions.slice().sort((a, b) => b.date_epoch_millis - a.date_epoch_millis);
  const history = total === 0
    ? '<div class="muted">Aucune séance enregistrée pour ce groupe.</div>'
    : ordered.map(s => {
        const ok = presenceBySession[s.id];
        const date = new Date(s.date_epoch_millis).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
        return `<div class="top" style="padding:7px 0; border-bottom:1px solid var(--border)">
          <div>${date}${s.label ? ` <span class="muted">— ${s.label}</span>` : ""}</div>
          <strong style="color:${ok ? "var(--primary)" : "var(--danger)"}">${ok ? "Present" : "Absent"}</strong>
        </div>`;
      }).join("");

  const stat = (label, value) =>
    `<div style="text-align:center; flex:1"><div style="font-size:24px; font-weight:700">${value}</div><div class="muted">${label}</div></div>`;

  panel.innerHTML = `
    <div class="top">
      <h2 style="margin:0">${student.last_name.toUpperCase()} ${student.first_name}</h2>
      <button class="secondary" id="closeStudentStats" style="margin-top:0">Fermer</button>
    </div>
    <div class="muted">${group.activity_name}</div>
    <div class="card" style="display:flex; gap:10px">
      ${stat("Séances", total)}${stat("Present", present)}${stat("Absent", absent)}${stat("Taux", rate + " %")}
    </div>
    <h2 style="margin-top:16px; font-size:15px">Historique</h2>
    ${history}`;

  document.getElementById("closeStudentStats").onclick = () => openUnssGroupDetailPanel(group);
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
}


// ---- ASLVH > Dates AS : même fiche sur le site et dans l'application -----------------

const AS_DETAILS_PREFIX = "EPS_AS_DETAILS:";
let unssDateEvents = [];
let unssCalendarEvents = [];

function lireDetailsDateAs(commentaire) {
  const brut = String(commentaire || "");
  if (!brut.startsWith(AS_DETAILS_PREFIX)) return {};
  try { return JSON.parse(brut.slice(AS_DETAILS_PREFIX.length)) || {}; } catch { return {}; }
}

function ecrireDetailsDateAs(details) {
  return AS_DETAILS_PREFIX + JSON.stringify(details || {});
}

/**
 * Le type SORTIE sert aussi au calendrier général de l'établissement. Les lignes importées
 * depuis son calendrier (stages STMG, salons, MISMUN…) ne sont donc pas des dates AS. On garde
 * toutefois les anciennes sorties créées manuellement avant l'existence de la fiche AS.
 */
function estVraieDateAs(evenement) {
  const commentaire = String(evenement?.comment || "");
  return evenement?.kind === "SORTIE"
    && !commentaire.startsWith("Calendrier établissement LVH");
}

function dateAsComplete(details) {
  const commun = details.activity && details.accompanyingTeacher && details.exactLocation
    && details.schoolNeeds && details.asNeeds;
  if (!commun) return false;
  return details.travelRequired
    ? !!(details.departureLocation && details.departureTime && details.returnTime && details.transportMethod)
    : !!(details.meetingTime && details.endTime);
}

function dateAsAdministrationComplete(event) {
  const details = lireDetailsDateAs(event.comment);
  if (details.ficheValidee === true) return true;
  if (!dateAsComplete(details) || !globalThis.AsAdministrationTracking) return false;
  const status = AsAdministrationTracking.status(AsAdministrationTracking.snapshot(event, unssStudents));
  return !!(status.known && status.form && status.participants);
}

async function loadUnssDates() {
  unssCalendarEvents = await lireTable("institution_calendar_events",
    "institution_calendar_events?deleted=eq.false&select=*&order=start_date_epoch_millis.asc",
    { ou: e => !e.deleted,
      trier: (a, b) => Number(a.start_date_epoch_millis || 0) - Number(b.start_date_epoch_millis || 0) });
  unssDateEvents = unssCalendarEvents.filter(estVraieDateAs);
  if(globalThis.AsAdministrationTracking)await AsAdministrationTracking.load(true);
}

/** Signale tout ce qui occupe déjà la journée, y compris les repères calculés du calendrier. */
function conflitsDateAs(millis, idIgnore) {
  const debutJour = new Date(millis); debutJour.setHours(0, 0, 0, 0);
  const finJour = new Date(millis); finJour.setHours(23, 59, 59, 999);
  const conflits = unssCalendarEvents
    .filter(e => e.id !== idIgnore && !e.deleted
      && Number(e.start_date_epoch_millis || 0) <= finJour.getTime()
      && Number(e.end_date_epoch_millis || e.start_date_epoch_millis || 0) >= debutJour.getTime())
    .map(e => e.label || "Événement sans titre");
  const iso = new Date(millis).toISOString().slice(0, 10);
  if (typeof CAL_FIXES !== "undefined" && CAL_FIXES[iso]) conflits.push(CAL_FIXES[iso][0]);
  if (typeof calEnVacances === "function" && calEnVacances(iso)) conflits.push("Vacances scolaires");
  if (typeof datesCcfBac === "function") {
    datesCcfBac().filter(e => e.lundi === iso || e.jeudi === iso)
      .forEach(e => conflits.push(`BAC EPS CCF${e.numero || ""}`));
  }
  return [...new Set(conflits.filter(Boolean))];
}

function renderUnssDatesTab() {
  const wrap = document.getElementById("unssList");
  const maintenant = new Date(); maintenant.setHours(0, 0, 0, 0);
  const aVenir = unssDateEvents.filter(e => Number(e.end_date_epoch_millis || e.start_date_epoch_millis) >= maintenant.getTime());
  const passees = unssDateEvents.filter(e => Number(e.end_date_epoch_millis || e.start_date_epoch_millis) < maintenant.getTime());
  // Une date passée ne demande plus rien : pas de badge « À remplir » (demande du 15/12/2026, comme l’app).
  const cartes = (rows, passee = false) => rows.map(e => {
    const d = new Date(Number(e.start_date_epoch_millis));
    const details = lireDetailsDateAs(e.comment);
    const complete = dateAsAdministrationComplete(e);
    return `<button class="as-date-card" data-as-date="${e.id}"><span class="as-date-day"><b>${d.getDate()}</b><small>${d.toLocaleDateString("fr-FR", { month:"short" }).replace(".", "")}</small></span><span><b>${unssText(e.label || "Sortie AS")}</b><small>${unssText(d.toLocaleDateString("fr-FR", { weekday:"long", day:"numeric", month:"long", year:"numeric" }))}</small>${details.activity ? `<em>${unssText(details.activity)}${details.exactLocation ? ` · ${unssText(details.exactLocation)}` : ""}</em>` : ""}</span>${passee && !complete ? "" : `<i class="${complete ? "complete" : "pending"}">${complete ? "Fiche complétée" : "À remplir"}</i>`}<strong>›</strong></button>`;
  }).join("");
  wrap.innerHTML = `<div class="as-dates-page"><nav class="as-call-breadcrumb" aria-label="Fil d’Ariane"><span>ASLVH</span><i>›</i><b>Dates AS</b></nav><header class="as-dates-compact"><div><h1>Dates AS</h1><p>Rencontres, déplacements et besoins partagés avec l’application.</p></div><button id="asDateAdd">＋ Ajouter une date AS</button></header><section class="as-dates-summary ui-indicator-grid"><article class="ui-indicator"><i>📅</i><span><b>${aVenir.length}</b><small>À venir</small></span></article><article class="ui-indicator"><i>✓</i><span><b>${unssDateEvents.filter(dateAsAdministrationComplete).length}</b><small>Fiches complétées</small></span></article><article class="ui-indicator"><i>↻</i><span><b>${unssDateEvents.length}</b><small>Dates partagées</small></span></article></section><section class="as-dates-section"><div class="as-dates-heading"><div><span>PROCHAINES DATES</span><h2>Événements à préparer</h2></div></div>${aVenir.length ? `<div class="as-date-list">${cartes(aVenir)}</div>` : `<div class="as-call-empty">Aucune date AS à venir.</div>`}</section>${passees.length ? `<details class="as-dates-past ui-accordion"><summary>Dates passées (${passees.length})</summary><div class="as-date-list ui-accordion-body">${cartes(passees.reverse(), true)}</div></details>` : ""}</div>`;
  document.getElementById("asDateAdd").onclick = () => openUnssDatePanel(null);
  if(globalThis.AsAdministrationTracking){
    const reminders=AsAdministrationTracking.reminders(unssDateEvents);
    const card=document.createElement('button');card.type='button';card.className='ui-indicator as-admin-reminder-card';card.setAttribute('aria-expanded','false');card.setAttribute('aria-controls','asAdminReminders');card.innerHTML='<i>📄</i><span><b>'+reminders.length+'</b><small>À transmettre</small></span>';wrap.querySelector('.as-dates-summary article').after(card);
    {const section=document.createElement('section');section.id='asAdminReminders';section.hidden=true;section.className='as-admin-reminders';section.innerHTML='<b>À transmettre à l’administration</b><small>Formulaire à J−15 · participants à J−10 · fiche complète à J−7 : le rappel part alors automatiquement aux professeurs accompagnants.</small>'+reminders.map(r=>`<button type="button" data-as-date="${unssText(r.event.id)}">${unssText(r.event.label)} · ${r.days===0?"aujourd’hui":"dans "+r.days+" jours"}<br><b>${unssText(r.label)}</b></button>`).join('');if(!reminders.length)section.innerHTML='<b>Tout est à jour</b><small>Aucun document à transmettre ni fiche à compléter.</small>';wrap.querySelector('.as-dates-summary').after(section);card.onclick=()=>{section.hidden=!section.hidden;card.setAttribute('aria-expanded',String(!section.hidden));};}
    wrap.querySelectorAll('.as-date-card').forEach(card=>{if(card.closest('.as-dates-past'))return;const event=unssDateEvents.find(e=>e.id===card.dataset.asDate);if(event){const status=document.createElement('div');status.innerHTML=AsAdministrationTracking.describe(AsAdministrationTracking.snapshot(event,unssStudents));card.children[1].append(status);}});
  }
  wrap.querySelectorAll("[data-as-date]").forEach(btn => btn.onclick = () => {
    const event = unssDateEvents.find(e => e.id === btn.dataset.asDate);
    if (event) openUnssDatePanel(event);
  });
}

function exporterParticipantsDateAs(label, eleves) {
  const lignes = [["Nom", "Prénom", "Classe", "Catégorie"], ...eleves.map(e => [
    String(e.last_name || "").toUpperCase(), e.first_name || "",
    classeTableurAs(e), unssCategoryLabel(e.category, e.sex)
  ])];
  const csv = "\uFEFF" + lignes.map(ligne => ligne.map(celluleCsvAs).join(";")).join("\r\n");
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(new Blob([csv], { type:"text/csv;charset=utf-8" }));
  lien.download = `participants-${chaineRecherche(label || "date-as").replace(/\s+/g, "-") || "date-as"}.csv`;
  lien.click(); URL.revokeObjectURL(lien.href);
}

async function openUnssDatePanel(event) {
  const nouveau = !event;
  const gestionAutorisee = nouveau || !globalThis.AsAdministrationTracking || AsAdministrationTracking.canManage(event);
  const details = lireDetailsDateAs(event?.comment);
  const contexte = await loadTeamContext().catch(() => null);
  const nomsEnregistres = String(details.accompanyingTeacher || "").split(/\r?\n|;/).map(v => v.trim()).filter(Boolean);
  const idsProfesseurs = new Set((details.accompanyingTeacherIds || []).map(String));
  const professeurs = [...(contexte?.members || [])];
  nomsEnregistres.forEach(nom => {
    if (!professeurs.some(p => (p.name || p.email) === nom)) professeurs.push({ id:`legacy:${nom}`, name:nom });
  });
  const elevesAs = unssStudents.filter(s => s.licensed && !s.deleted)
    .sort((a,b) => String(a.last_name || "").localeCompare(String(b.last_name || ""), "fr") || String(a.first_name || "").localeCompare(String(b.first_name || ""), "fr"));
  const participantsSelectionnes = new Set((details.participantStudentIds || []).map(String));
  await assurerInscriptions();
  const creneauxDisponibles = unssSlots.filter(s => !s.deleted);
  const classesDisponibles = [...new Set(elevesAs.map(e => e.division || e.school_class_label || e.class_label || "").filter(Boolean))]
    .sort((a,b) => a.localeCompare(b, "fr", { numeric:true }));
  const dateIso = event ? new Date(Number(event.start_date_epoch_millis)).toISOString().slice(0, 10) : "";
  const panel = document.getElementById("unssPanel");
  ouvrirFenetreUnss();
  panel.classList.remove("as-full-panel", "as-list-modal", "as-call-modal");
  panel.classList.add("as-date-panel", "ui-modal-panel");
  panel.closest(".searchSheet")?.classList.add("ui-modal-wide");
  panel.innerHTML = `<div class="as-panel-title ui-modal-head"><button class="ui-modal-close" id="asDateClose" aria-label="Fermer">×</button><div><small>DATE AS</small><h2>${nouveau ? "Nouvelle date AS" : unssText(event.label)}</h2></div><b>📅</b></div><div class="as-date-form ui-modal-body"><section class="as-date-selection-summary ui-indicator-grid"><article class="ui-indicator"><i>👤</i><span><b id="asDateTeacherSummary">0</b><small>accompagnateur</small></span></article><article class="ui-indicator"><i>👥</i><span><b id="asDateStudentSummary">0</b><small>participant</small></span></article></section><section class="as-date-form-card"><h3>🏆 L’événement</h3><div class="as-form-grid"><label>Date<input id="asDateValue" type="date" value="${dateIso}"></label><label>Intitulé<input id="asDateLabel" value="${unssText(event?.label || "")}" placeholder="Ex : Cross départemental"></label><label>Activité<input id="asDateActivity" value="${unssText(details.activity || "")}" placeholder="Ex : Cross-country"></label></div><details class="as-date-picker ui-accordion" id="asDateTeacherPicker"><summary><span>Professeurs accompagnants</span><small id="asDateTeacherCount"></small></summary><div class="as-date-choice-list ui-accordion-body">${professeurs.length ? professeurs.map(prof => { const nom=prof.name || prof.email; const choisi=idsProfesseurs.has(String(prof.id)) || nomsEnregistres.includes(nom); return `<label><input type="checkbox" data-date-teacher value="${unssText(prof.id)}" data-name="${unssText(nom)}" ${choisi ? "checked" : ""}><span>${unssText(nom)}</span></label>`; }).join("") : `<div class="muted">Aucun compte professeur enregistré dans cet établissement.</div>`}</div></details></section><section class="as-date-form-card"><div class="as-date-card-title"><h3>👥 Élèves participants</h3><button type="button" class="secondary" id="asDateExportStudents" ${participantsSelectionnes.size ? "" : "disabled"}>⇩ Télécharger la liste</button></div><div id="asDateSelectedStudents" class="as-date-selected-students"></div><details class="as-date-picker ui-accordion" id="asDateStudentPicker"><summary><span>Ajouter des élèves de l’AS</span><small id="asDateStudentCount"></small></summary><div class="ui-accordion-body"><div class="as-date-student-filters"><select id="asDateSlotFilter"><option value="">Tous les créneaux AS</option>${creneauxDisponibles.map(slot => `<option value="${slot.id}">${unssText(unssSlotLabel(slot))}</option>`).join("")}</select><select id="asDateClassFilter"><option value="">Toutes les classes</option>${classesDisponibles.map(classe => `<option value="${unssText(classe)}">${unssText(classe)}</option>`).join("")}</select><button type="button" id="asDateAddSlot" disabled>Ajouter tout le créneau</button></div><input type="search" id="asDateStudentSearch" placeholder="Rechercher un nom ou un prénom" autocomplete="off"><div id="asDateStudentResults" class="as-date-choice-list"></div></div></details></section><section class="as-date-form-card"><h3>⌖ Destination</h3><label>Lieu exact de la sortie<input id="asDateLocation" value="${unssText(details.exactLocation || "")}"></label></section><section class="as-date-form-card"><h3>🚌 Déplacement</h3><label class="as-travel-toggle"><input id="asDateTravel" type="checkbox" ${details.travelRequired ? "checked" : ""}><span>Un déplacement est nécessaire</span></label><div id="asDateTravelFields" class="as-form-grid"><label>Lieu de départ<input id="asDateDepartureLocation" value="${unssText(details.departureLocation || "")}"></label><label>Départ<input id="asDateDeparture" type="time" value="${unssText(details.departureTime || "")}"></label><label>Retour<input id="asDateReturn" type="time" value="${unssText(details.returnTime || "")}"></label><label>Moyen de déplacement<input id="asDateTransport" value="${unssText(details.transportMethod || "")}"></label></div><div id="asDateNoTravelFields" class="as-form-grid"><label>Heure de rendez-vous<input id="asDateMeeting" type="time" value="${unssText(details.meetingTime || "")}"></label><label>Heure de fin<input id="asDateEnd" type="time" value="${unssText(details.endTime || "")}"></label></div></section><div class="as-needs-grid"><section class="as-date-form-card"><h3>🏫 Besoins établissement</h3><textarea id="asDateSchoolNeeds" rows="5" placeholder="Un besoin par ligne">${unssText(details.schoolNeeds || "")}</textarea></section><section class="as-date-form-card needs"><h3>⭐ Besoins AS</h3><textarea id="asDateAsNeeds" rows="5" placeholder="Un besoin par ligne">${unssText(details.asNeeds || "")}</textarea></section></div><div class="as-date-actions ui-modal-footer"><button id="asDateSave">Enregistrer la fiche</button>${nouveau ? "" : `<button class="danger" id="asDateDelete">Supprimer la date</button>`}<button class="secondary" id="asDateCancel">Annuler</button></div><div class="error" id="asDateError"></div></div>`;
  if(!gestionAutorisee){
    const notice=document.createElement('p');notice.className='as-date-readonly-notice';notice.textContent='Consultation seule : cette sortie est accessible uniquement à son créateur, aux professeurs sélectionnés et au modérateur.';panel.querySelector('.as-date-form')?.prepend(notice);
    panel.querySelectorAll('input,textarea,select,button').forEach(control=>{if(!['asDateClose','asDateCancel','asDateExportStudents'].includes(control.id))control.disabled=true;});
  }
  panel.querySelectorAll("[data-date-teacher]").forEach(input => {
    const prof = professeurs.find(p => String(p.id) === String(input.value));
    if (prof?.email) input.dataset.email = prof.email;
  });
  const slotFilterUi = document.getElementById("asDateSlotFilter");
  const slotChoices = document.createElement("div");
  slotChoices.className = "as-date-slot-checkboxes";
  slotChoices.setAttribute("aria-label", "Créneaux AS à sélectionner");
  slotChoices.innerHTML = creneauxDisponibles.map(slot => `<label><input type="checkbox" data-date-slot value="${unssText(slot.id)}"><span>${unssText(unssSlotLabel(slot))}</span></label>`).join("");
  slotFilterUi.hidden = true;
  slotFilterUi.insertAdjacentElement("beforebegin", slotChoices);
  const selectedSlotIds = () => [...slotChoices.querySelectorAll("[data-date-slot]:checked")].map(input => input.value);
  document.getElementById("asDateAddSlot").textContent = "Ajouter tous les élèves";
  const participantsHeader = panel.querySelector('.as-date-card-title');
  const ajouterEleves = document.createElement('button');
  ajouterEleves.type = 'button';
  ajouterEleves.className = 'secondary';
  ajouterEleves.id = 'asDateAddStudents';
  ajouterEleves.textContent = '＋ Ajouter des élèves';
  participantsHeader?.insertBefore(ajouterEleves, document.getElementById('asDateExportStudents'));
  ajouterEleves.addEventListener('click', () => {
    const picker = document.getElementById('asDateStudentPicker');
    picker.open = true;
    picker.querySelector('input[type=search]')?.focus();
  });
  const actualiserProfesseurs = () => {
    const total = panel.querySelectorAll("[data-date-teacher]:checked").length;
    document.getElementById("asDateTeacherCount").textContent = total ? `${total} sélectionné${total > 1 ? "s" : ""}` : "À choisir";
    document.getElementById("asDateTeacherSummary").textContent = total;
    document.getElementById("asDateTeacherSummary").nextElementSibling.textContent = `accompagnateur${total > 1 ? "s" : ""}`;
  };
  panel.querySelectorAll("[data-date-teacher]").forEach(input => input.addEventListener("change", actualiserProfesseurs));
  actualiserProfesseurs();
  const afficherElevesDate = () => {
    const recherche = chaineRecherche(document.getElementById("asDateStudentSearch").value);
    const slotIds = selectedSlotIds();
    const classe = document.getElementById("asDateClassFilter").value;
    const idsCreneau = slotIds.length ? new Set(slotIds.flatMap(id => elevesDuCreneau(id).map(e => String(e.id)))) : null;
    const trouves = elevesAs.filter(e => (!idsCreneau || idsCreneau.has(String(e.id)))
      && (!classe || (e.division || e.school_class_label || e.class_label || "") === classe)
      && (!recherche || chaineRecherche(`${e.last_name} ${e.first_name} ${e.division || e.school_class_label || ""}`).includes(recherche)));
    document.getElementById("asDateStudentResults").innerHTML = trouves.length ? trouves.slice(0,100).map(e => `<label><input type="checkbox" data-date-student="${e.id}" ${participantsSelectionnes.has(String(e.id)) ? "checked" : ""}><span><b>${unssText(String(e.last_name || "").toUpperCase())} ${unssText(e.first_name || "")}</b><small>${unssText(e.division || e.school_class_label || e.class_label || "Classe non renseignée")}</small></span></label>`).join("") : `<div class="muted">Aucun licencié AS trouvé.</div>`;
    document.getElementById("asDateSelectedStudents").innerHTML = participantsSelectionnes.size ? elevesAs.filter(e => participantsSelectionnes.has(String(e.id))).map(e => `<div class="as-date-selected-row"><span><b>${unssText(String(e.last_name || "").toUpperCase())} ${unssText(e.first_name || "")}</b><small>${unssText(e.division || e.school_class_label || e.class_label || "Classe non renseignée")}</small></span><button type="button" data-remove-date-student="${e.id}" aria-label="Retirer ${unssText(e.first_name || "")}">×</button></div>`).join("") : `<span class="muted">Aucun élève ajouté.</span>`;
    document.getElementById("asDateStudentCount").textContent = `${participantsSelectionnes.size} ajouté${participantsSelectionnes.size > 1 ? "s" : ""}`;
    document.getElementById("asDateStudentSummary").textContent = participantsSelectionnes.size;
    document.getElementById("asDateStudentSummary").nextElementSibling.textContent = `participant${participantsSelectionnes.size > 1 ? "s" : ""}`;
    document.getElementById("asDateExportStudents").disabled = participantsSelectionnes.size === 0;
    const boutonTout = document.getElementById("asDateAddSlot");
    boutonTout.disabled = !slotIds.length || !idsCreneau?.size;
    boutonTout.textContent = slotIds.length ? `Ajouter tous les élèves (${idsCreneau?.size || 0})` : "Ajouter tous les élèves";
    panel.querySelectorAll("[data-date-student]").forEach(input => input.addEventListener("change", () => { if (input.checked) participantsSelectionnes.add(String(input.dataset.dateStudent)); else participantsSelectionnes.delete(String(input.dataset.dateStudent)); afficherElevesDate(); }));
    panel.querySelectorAll("[data-remove-date-student]").forEach(btn => btn.addEventListener("click", () => { participantsSelectionnes.delete(String(btn.dataset.removeDateStudent)); afficherElevesDate(); }));
  };
  document.getElementById("asDateStudentSearch").addEventListener("input", afficherElevesDate);
  slotChoices.addEventListener("change", afficherElevesDate);
  document.getElementById("asDateClassFilter").addEventListener("change", afficherElevesDate);
  document.getElementById("asDateAddSlot").addEventListener("click", () => {
    const slotIds = selectedSlotIds();
    slotIds.flatMap(id => elevesDuCreneau(id)).filter(e => e.licensed)
      .forEach(e => participantsSelectionnes.add(String(e.id)));
    afficherElevesDate();
  });
  document.getElementById("asDateExportStudents").addEventListener("click", () => {
    exporterParticipantsDateAs(document.getElementById("asDateLabel").value, elevesAs.filter(e => participantsSelectionnes.has(String(e.id))));
  });
  afficherElevesDate();
  const travel = document.getElementById("asDateTravel");
  const toggleTravel = () => { document.getElementById("asDateTravelFields").style.display = travel.checked ? "grid" : "none"; document.getElementById("asDateNoTravelFields").style.display = travel.checked ? "none" : "grid"; };
  travel.onchange = toggleTravel; toggleTravel();
  if (globalThis.AsAdministration) AsAdministration.mount(panel, { details, editable:gestionAutorisee, getSnapshot: () => {
    const value = id => panel.querySelector('#'+id).value.trim();
    const selected = [...panel.querySelectorAll('[data-date-teacher]:checked')];
    return {
      eventId:event?.id, date:value('asDateValue'), label:value('asDateLabel'),
      saveBeforeSend:async()=>{const line=await saveDateAs({close:false,forAdministration:true});if(!line)throw Error(panel.querySelector('#asDateError').textContent||'Enregistrement de la date annulé.');return line.id;},
      participants:elevesAs.filter(e => participantsSelectionnes.has(String(e.id))),
      missingParticipants:[...participantsSelectionnes].some(id => !elevesAs.some(e => String(e.id) === id)),
        details:{activity:value('asDateActivity'), participantStudentIds:[...participantsSelectionnes], accompanyingTeacher:selected.map(e => e.dataset.name).join('\n'), accompanyingTeacherEmails:selected.map(e => e.dataset.email||'').filter(Boolean),
        exactLocation:value('asDateLocation'), travelRequired:travel.checked,
        departureLocation:value('asDateDepartureLocation'), departureTime:value('asDateDeparture'), returnTime:value('asDateReturn'),
        transportMethod:value('asDateTransport'), meetingTime:value('asDateMeeting'), endTime:value('asDateEnd'),
        schoolNeeds:value('asDateSchoolNeeds'), asNeeds:value('asDateAsNeeds')}
    };
  }});
  document.getElementById("asDateClose").onclick = fermerFenetreUnss;
  document.getElementById("asDateCancel").onclick = fermerFenetreUnss;
  const saveDateAs = async ({close=true,forAdministration=false}={}) => {
    if(!gestionAutorisee){ document.getElementById("asDateError").textContent='Vous n’êtes pas autorisé à modifier cette sortie.'; return; }
    const error = document.getElementById("asDateError");
    const date = document.getElementById("asDateValue").value;
    const label = document.getElementById("asDateLabel").value.trim();
    if (!date || !label) { error.textContent = "Indiquez la date et l’intitulé."; return; }
    const valeur = id => document.getElementById(id).value.trim();
    const accompagnateurs = [...panel.querySelectorAll("[data-date-teacher]:checked")];
    const elementsManquants = [];
    if (!accompagnateurs.length) elementsManquants.push("aucun professeur accompagnateur");
    if (!participantsSelectionnes.size&&!forAdministration) elementsManquants.push("aucun élève participant");
    if (elementsManquants.length && !(await EpsDialog.confirm(`Cette fiche comporte ${elementsManquants.join(" et ")}.\n\nL’enregistrer quand même ?`))) {
      error.textContent = "Complétez les accompagnateurs ou les participants avant d’enregistrer.";
      return;
    }
    const nomsParticipants = elevesAs.filter(e => participantsSelectionnes.has(String(e.id)))
      .map(e => `${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim());
    const nouveauxDetails = {
      activity:valeur("asDateActivity"),
      accompanyingTeacher:accompagnateurs.map(input => input.dataset.name).join("\n"),
      accompanyingTeacherIds:accompagnateurs.map(input => input.value).filter(id => !id.startsWith("legacy:")),
      accompanyingTeacherEmails:accompagnateurs.map(input => input.dataset.email||'').filter(Boolean),
      participantStudentIds:[...participantsSelectionnes], participantStudentNames:nomsParticipants,
      exactLocation:valeur("asDateLocation"), travelRequired:travel.checked,
      departureLocation:valeur("asDateDepartureLocation"), departureTime:valeur("asDateDeparture"),
      returnTime:valeur("asDateReturn"), transportMethod:valeur("asDateTransport"),
      meetingTime:valeur("asDateMeeting"), endTime:valeur("asDateEnd"),
      schoolNeeds:valeur("asDateSchoolNeeds"), asNeeds:valeur("asDateAsNeeds"),
      administration:globalThis.AsAdministration ? AsAdministration.collect(panel) : details.administration || {}
    };
    // Le professeur dit lui-même si la fiche est complète : « Tout est bon » retire l'alerte
    // de cette date, « Il manque des choses » la garde « à remplir ». Un enregistrement fait
    // automatiquement avant un envoi garde la réponse précédente.
    if (forAdministration) {
      if (details.ficheValidee !== undefined) { nouveauxDetails.ficheValidee = details.ficheValidee; nouveauxDetails.ficheValideeLe = details.ficheValideeLe; }
    } else {
      const toutEstBon = (await EpsDialog.confirm("La fiche de cette date est-elle complète ?\n\nOK : tout est bon, l’alerte « à remplir » disparaît.\nAnnuler : il manque des choses, l’alerte reste."));
      nouveauxDetails.ficheValidee = toutEstBon;
      nouveauxDetails.ficheValideeLe = new Date().toISOString();
    }
    const millis = new Date(date + "T12:00:00").getTime();
    const conflits = conflitsDateAs(millis, event?.id);
    if (conflits.length && (!forAdministration || !event || date!==new Date(Number(event.start_date_epoch_millis)).toISOString().slice(0,10)) && !(await EpsDialog.confirm(`Conflit de calendrier le ${new Date(millis).toLocaleDateString("fr-FR")} :\n\n• ${conflits.join("\n• ")}\n\nEnregistrer quand même cette date AS ?`))) {
      error.textContent = "Enregistrement annulé : choisissez une autre date ou confirmez le conflit.";
      return;
    }
    const ligne = Object.assign({}, event || {}, { id:event?.id || crypto.randomUUID(), user_id:event?.user_id || session.user_id, label, kind:"SORTIE", start_date_epoch_millis:millis, end_date_epoch_millis:millis, comment:ecrireDetailsDateAs(nouveauxDetails), deleted:false, updated_at:new Date().toISOString() });
    try { await enregistrerLigne("institution_calendar_events", ligne); event=ligne; await loadUnssDates(); if(close){if (typeof loadInstitutionCalendar === "function") await loadInstitutionCalendar(); fermerFenetreUnss(); renderUnssDatesTab();}return ligne; }
    catch (e) { error.textContent = e.message || "Enregistrement impossible."; }
  };
  document.getElementById("asDateSave").onclick=()=>saveDateAs();
  document.getElementById("asDateDelete")?.addEventListener("click", async () => {
    if(!gestionAutorisee)return;
    if (!(await EpsDialog.confirm(`Supprimer la date AS « ${event.label} » ?`))) return;
    await supprimerLigne("institution_calendar_events", event.id); await loadUnssDates(); if (typeof loadInstitutionCalendar === "function") await loadInstitutionCalendar(); fermerFenetreUnss(); renderUnssDatesTab();
  });
}

/** Redessine ASLVH quand une synchronisation ramene des saisies faites ailleurs. */
globalThis.rafraichirAslvhApresSynchro = async () => {
  if (!document.getElementById("unssList")) return;
  await verifierCreneauPorteTout();
  await Promise.all([loadUnssStudents(), loadUnssSlots(), loadUnssGroups(), loadUnssDates()]);
  await loadUnssInscriptions();
  // L'onglet Groupe ne sert plus une fois que le creneau porte tout : on le retire de la barre
  // plutot que de laisser deux chemins pour la meme chose.
  // Cache par defaut dans le HTML : ne le montrer que si la migration n'est pas encore
  // appliquee, plutot que de le retirer apres coup (evite l'apparition breve au chargement).
  const ongletGroupe = document.querySelector('#unssSubtabs [data-unsstab="groups"]');
  if (ongletGroupe) ongletGroupe.style.display = creneauPorteTout ? "none" : "";
  if (creneauPorteTout && unssMode === "groups") unssMode = "slots";
  renderUnssTab();
};
