/* ASLVH · groupes AS et élèves inscrits par créneau.
 * Découpé de aslvh.js le 01/01/2027 sans changer le code : même portée globale,
 * chargé juste après aslvh.js (index.html). Les tests lisent l'ensemble via tests/aslvh-source.cjs. */

// ---- UNSS > Groupe : liste des groupes, detail (membres + historique des seances) ----

function renderUnssGroupsTab() {
  const wrap = document.getElementById("unssList");
  let html = `<div style="display:flex; justify-content:flex-end; margin-bottom:10px"><button id="unssNewGroupBtn" style="margin-top:0">Nouveau groupe</button></div>`;
  if (unssGroups.length === 0) {
    html += `<div class="muted">Aucun groupe UNSS. Touchez "Nouveau groupe" pour en créer un (ex : Escalade, mercredi 13h-15h).</div>`;
  } else {
    unssGroups.forEach(g => {
      const schedule = [g.day_of_week, g.start_time, g.end_time].filter(Boolean).join(" · ");
      html += `<div class="card unssPick" data-group="${g.id}" style="margin-top:8px">
        <strong>${g.activity_name}</strong>
        <div class="muted">${schedule}${g.responsible_teacher ? " · Responsable : " + g.responsible_teacher : ""}</div>
      </div>`;
    });
  }
  wrap.innerHTML = html;
  document.getElementById("unssNewGroupBtn").addEventListener("click", () => openUnssGroupEditPanel(null));
  wrap.querySelectorAll("[data-group]").forEach(el => {
    el.addEventListener("click", () => openUnssGroupDetailPanel(unssGroups.find(g => g.id === el.dataset.group)));
  });
}

function openUnssGroupEditPanel(group) {
  const panel = document.getElementById("unssPanel");
  panel.innerHTML = `
    <h2>${group ? "Modifier le groupe" : "Nouveau groupe UNSS"}</h2>
    <label for="unssGroupActivity">Activité (ex : Escalade)</label>
    <input type="text" id="unssGroupActivity" value="${group ? group.activity_name : ""}">
    <label for="unssGroupDay">Jour</label>
    <input type="text" id="unssGroupDay" value="${group ? group.day_of_week : ""}">
    <label for="unssGroupStart">Heure de début</label>
    <input type="text" id="unssGroupStart" value="${group ? group.start_time : ""}">
    <label for="unssGroupEnd">Heure de fin</label>
    <input type="text" id="unssGroupEnd" value="${group ? group.end_time : ""}">
    <label for="unssGroupResp">Professeur responsable</label>
    <input type="text" id="unssGroupResp" value="${group ? group.responsible_teacher : ""}">
    <button id="unssGroupSaveBtn">${group ? "Enregistrer" : "Créer"}</button>
    <button class="secondary" id="unssGroupCancelBtn">Annuler</button>`;
  ouvrirFenetreUnss();
  document.getElementById("unssGroupCancelBtn").addEventListener("click", () => fermerFenetreUnss());
  document.getElementById("unssGroupSaveBtn").addEventListener("click", async () => {
    const activityName = document.getElementById("unssGroupActivity").value.trim();
    if (!activityName) return;
    const body = {
      activity_name: activityName,
      day_of_week: document.getElementById("unssGroupDay").value.trim(),
      start_time: document.getElementById("unssGroupStart").value.trim(),
      end_time: document.getElementById("unssGroupEnd").value.trim(),
      responsible_teacher: document.getElementById("unssGroupResp").value.trim(),
      updated_at: new Date().toISOString()
    };
    if (group) {
      await enregistrerLigne("unss_groups", { ...group, ...body });
    } else {
      await enregistrerLigne("unss_groups",
        { id: crypto.randomUUID(), user_id: session.user_id, active: true, deleted: false, ...body });
    }
    fermerFenetreUnss();
    await loadUnssGroups();
    renderUnssTab();
  });
}

async function openUnssGroupDetailPanel(group) {
  const panel = document.getElementById("unssPanel");
  panel.innerHTML = `<h2>${group.activity_name}</h2><div class="muted">Chargement...</div>`;
  ouvrirFenetreUnss();

  const [memberships, sessions] = await Promise.all([
    lireTable("unss_memberships", `unss_memberships?group_id=eq.${group.id}&deleted=eq.false&select=*`,
      { ou: m => m.group_id === group.id }),
    lireTable("unss_sessions", `unss_sessions?group_id=eq.${group.id}&select=*&order=date_epoch_millis.desc`,
      { ou: x => x.group_id === group.id,
        trier: (a, b) => Number(b.date_epoch_millis || 0) - Number(a.date_epoch_millis || 0) })
  ]);
  const studentIds = memberships.map(m => m.student_id);
  let members = [];
  if (studentIds.length > 0) {
    members = await lireTable("unss_students",
      `unss_students?id=in.(${studentIds.join(",")})&select=*&order=last_name.asc`,
      { ou: e => studentIds.includes(e.id),
        trier: (a, b) => String(a.last_name || "").localeCompare(String(b.last_name || "")) });
  }

  const schedule = [group.day_of_week, group.start_time, group.end_time].filter(Boolean).join(" · ");
  panel.innerHTML = `
    <h2>${group.activity_name}</h2>
    <div class="muted">${schedule}${group.responsible_teacher ? " · Responsable : " + group.responsible_teacher : ""}</div>
    <h2 style="margin-top:16px; font-size:15px">Membres (${members.length})</h2>
    <div id="unssMembersList"></div>
    <button class="secondary" id="unssAddMemberBtn" style="margin-top:8px">+ Ajouter un membre</button>
    <h2 style="margin-top:16px; font-size:15px">Historique des séances (${sessions.length})</h2>
    <div class="muted">${sessions.length === 0 ? "Aucune séance." : sessions.map(s => new Date(s.date_epoch_millis).toLocaleDateString("fr-FR") + (s.label ? " — " + s.label : "")).join("<br>")}</div>
    <button id="unssGroupEditBtn" style="margin-top:14px">Modifier</button>
    <button class="secondary" id="unssGroupCloseBtn">Fermer</button>
    <button class="danger" id="unssGroupDeleteBtn">Supprimer le groupe</button>`;

  const membersListEl = document.getElementById("unssMembersList");
  membersListEl.innerHTML = members.length === 0
    ? `<div class="muted">Aucun membre. Ajoutez-en un.</div>`
    : members.map(s => `<div class="unssCard" style="padding:6px 0">
        <div>${s.last_name.toUpperCase()} ${s.first_name}</div>
        <div style="display:flex; gap:6px">
          <button class="secondary" data-member-stats="${s.id}" style="margin-top:0">Statistiques</button>
          <button class="danger" data-remove-member="${s.id}" style="margin-top:0">Retirer</button>
        </div>
      </div>`).join("");
  membersListEl.querySelectorAll("[data-member-stats]").forEach(btn => {
    btn.addEventListener("click", () => {
      const student = members.find(m => m.id === btn.dataset.memberStats);
      openUnssStudentStats(group, student, sessions);
    });
  });
  membersListEl.querySelectorAll("[data-remove-member]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const membership = memberships.find(m => m.student_id === btn.dataset.removeMember);
      if (membership) {
        try { await supprimerLigne("unss_memberships", membership.id); }
        catch (erreur) { EpsDialog.alert(erreur.message); return; }
      }
      openUnssGroupDetailPanel(group);
    });
  });
  document.getElementById("unssAddMemberBtn").addEventListener("click", () => openUnssAddMemberPanel(group, members.map(m => m.id)));
  document.getElementById("unssGroupEditBtn").addEventListener("click", () => openUnssGroupEditPanel(group));
  document.getElementById("unssGroupCloseBtn").addEventListener("click", () => fermerFenetreUnss());
  document.getElementById("unssGroupDeleteBtn").addEventListener("click", async () => {
    try { await supprimerLigne("unss_groups", group.id); }
    catch (erreur) { EpsDialog.alert(erreur.message); return; }
    fermerFenetreUnss();
    await loadUnssGroups();
    renderUnssTab();
  });
}

/**
 * Les panneaux ASLVH s'ouvrent par-dessus la page, comme Reglages et "Modifier la classe".
 *
 * Ils vivaient dans le flux de l'onglet : licencier un eleve, ajouter un membre ou ouvrir un
 * groupe faisait apparaitre un bloc plus bas, qu'il fallait aller chercher. Sept panneaux
 * partagent ce meme conteneur, et passent donc tous en fenetre d'un coup.
 *
 * Le noeud est deplace, pas refait : il garde ses identifiants et ses ecouteurs en changeant de
 * parent, la ou reecrire son balisage aurait tout casse.
 */
function fenetreUnss() {
  let voile = document.getElementById("unssPanelOverlay");
  if (voile) return voile;
  const panneau = document.getElementById("unssPanel");
  if (!panneau) return null;

  voile = document.createElement("div");
  voile.className = "searchOverlay ui-modal-overlay";
  voile.id = "unssPanelOverlay";
  const feuille = document.createElement("div");
  feuille.className = "searchSheet ui-modal";
  voile.appendChild(feuille);
  // Le même formulaire s'ouvre depuis ASLVH et depuis l'onglet principal Élèves. S'il reste
  // enfant de l'onglet ASLVH, `display:none` sur cet onglet masque aussi la fenêtre pourtant
  // ouverte. La fenêtre appartient donc au document, indépendamment de l'onglet de départ.
  document.body.appendChild(voile);
  feuille.appendChild(panneau);
  panneau.style.display = "block";
  panneau.style.margin = "0";
  panneau.style.boxShadow = "none";

  voile.addEventListener("click", e => { if (e.target === voile) fermerFenetreUnss(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && voile.classList.contains("open")) fermerFenetreUnss();
  });
  return voile;
}

function ouvrirFenetreUnss() { fenetreUnss()?.classList.add("open"); }
function fermerFenetreUnss() {
  document.getElementById("unssPanelOverlay")?.classList.remove("open");
  document.getElementById("unssPanel")?.classList.remove("as-full-panel", "as-list-modal", "as-call-modal", "as-date-panel", "ui-modal-panel");
  document.querySelector("#unssPanelOverlay .searchSheet")?.classList.remove("ui-modal-wide");
}

async function openUnssAddMemberPanel(group, excludeIds) {
  const panel = document.getElementById("unssPanel");
  panel.innerHTML = `<h2>Ajouter un membre</h2><div class="muted">Chargement...</div>`;
  const students = await lireTable("unss_students",
    "unss_students?deleted=eq.false&select=*&order=last_name.asc",
    { trier: (a, b) => String(a.last_name || "").localeCompare(String(b.last_name || "")) });
  const candidates = students.filter(s => !excludeIds.includes(s.id));
  // Un groupe AS se compose de licencies : les proposer d'abord, et tout de suite, plutot que
  // de noyer les quelques licencies dans les 1811 eleves du repertoire.
  const licencies = candidates.filter(s => s.licensed);
  panel.innerHTML = `<h2>Ajouter un membre</h2>` +
    (candidates.length === 0
      ? `<div class="muted">Aucun élève disponible dans Élèves LVH / Licenciés AS. Ajoutez les élèves au répertoire AS.</div>`
      : `${licencies.length === 0
            ? `<div class="muted" style="margin-bottom:8px">Aucun licencié AS pour l'instant : licenciez un élève depuis
                 <strong>Licenciés AS</strong>, ou cherchez ci-dessous dans tout le répertoire.</div>`
            : `<label style="display:flex; align-items:center; gap:8px; margin-bottom:8px">
                 <input type="checkbox" id="unssMemberTous" style="width:auto">
                 <span>Chercher dans tout le répertoire (${candidates.length} élèves), pas seulement les ${licencies.length} licencié(s)</span>
               </label>`}
         <input type="search" id="unssMemberSearch" placeholder="Rechercher un nom ou un prénom" autocomplete="off" style="width:100%">
         <div class="muted" id="unssMemberCount" style="margin:6px 0"></div>
         <div id="unssMemberResults"></div>`
    ) +
    `<button class="secondary" id="unssAddMemberCancel" style="margin-top:14px">Fermer</button>`;

  const zoneMembres = document.getElementById("unssMemberResults");
  if (zoneMembres) {
    const champ = document.getElementById("unssMemberSearch");
    const compteur = document.getElementById("unssMemberCount");
    const LIMITE_AFFICHAGE = 50;
    const caseTous = document.getElementById("unssMemberTous");
    const afficher = () => {
      const recherche = champ.value.trim();
      // Sans licencie, ou si l'on a coche la case, on cherche dans tout le repertoire.
      const source = (caseTous && !caseTous.checked && licencies.length) ? licencies : candidates;
      const trouves = chercherEleves(source, recherche);
      if (!recherche && source.length > LIMITE_AFFICHAGE) {
        compteur.textContent = `${source.length} élèves disponibles. Tapez un nom ou un prénom pour filtrer.`;
        zoneMembres.innerHTML = "";
        return;
      }
      const affiches = trouves.slice(0, LIMITE_AFFICHAGE);
      compteur.textContent = trouves.length === 0
        ? "Aucun élève ne correspond."
        : `${trouves.length} eleve(s)${trouves.length > affiches.length ? ` — ${affiches.length} premiers affichés` : ""}`;
      zoneMembres.innerHTML = affiches.map(s =>
        `<div class="card unssPick" data-add-member="${s.id}" style="margin-top:6px">${s.last_name.toUpperCase()} ${s.first_name}</div>`
      ).join("");
      zoneMembres.querySelectorAll("[data-add-member]").forEach(el => {
        el.addEventListener("click", async () => {
          try {
            await enregistrerLigne("unss_memberships", {
              id: crypto.randomUUID(), user_id: session.user_id, group_id: group.id,
              student_id: el.dataset.addMember, enrolled_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted: false
            });
          } catch (erreur) { EpsDialog.alert(erreur.message); return; }
          openUnssGroupDetailPanel(group);
        });
      });
    };
    champ.addEventListener("input", afficher);
    if (caseTous) caseTous.addEventListener("change", afficher);
    afficher();
    champ.focus();
  }
  document.getElementById("unssAddMemberCancel").addEventListener("click", () => openUnssGroupDetailPanel(group));
}

// ---- UNSS > le creneau porte ses eleves, ses seances et son bilan ----------------------------
//
// Il y avait deux objets qui disaient presque la meme chose : le creneau, qui ne servait qu'aux
// voeux, et le groupe, qui portait les eleves et les appels. Creer une activite demandait de la
// saisir deux fois. Le creneau porte desormais tout.
//
// La bascule attend schema_as_creneaux.sql : sans lui, la colonne slot_id n'existe pas et
// l'ancien onglet Groupe reste en place plutot que de laisser un ecran qui refuse d'enregistrer.

/** Inscriptions et seances de tous les creneaux, relues avec l'onglet. */
let unssInscriptions = [];
let unssSeances = [];
let unssPresences = [];
/** Creneau ouvert dans l'ecran Appel. */
let unssAppelSlotId = null;
let unssAppelVue = "historique";
/** Vrai une fois schema_as_creneaux.sql applique. Demande une seule fois. */
let creneauPorteTout = false;
let creneauPromesse = null;

async function verifierCreneauPorteTout() {
  if (!creneauPromesse) {
    creneauPromesse = (async () => {
      try {
        const res = await apiFetch(`${SUPABASE_URL}/rest/v1/eps_schema_marks?name=eq.as_creneaux&select=name`);
        return res.ok && (await res.json()).length > 0;
      } catch { return false; }
    })();
  }
  creneauPorteTout = await creneauPromesse;
  return creneauPorteTout;
}

async function loadUnssInscriptions() {
  if (!creneauPorteTout) { unssInscriptions = []; unssSeances = []; unssPresences = []; return; }
  [unssInscriptions, unssSeances] = await Promise.all([
    lireTable("unss_memberships", "unss_memberships?deleted=eq.false&select=*"),
    lireTable("unss_sessions", "unss_sessions?deleted=eq.false&select=*")
  ]);
  const idsSeances = unssSeances.map(s => s.id);
  unssPresences = idsSeances.length
    ? await lireTable("unss_attendance",
        `unss_attendance?deleted=eq.false&session_id=in.(${idsSeances.join(",")})&select=*`,
        { ou: a => idsSeances.includes(a.session_id) })
    : [];
}

/** Eleves inscrits a un creneau, dans l'ordre alphabetique. */
function elevesDuCreneau(slotId) {
  const ids = unssInscriptions.filter(i => i.slot_id === slotId).map(i => i.student_id);
  return unssStudents.filter(e => ids.includes(e.id))
    .sort((a, b) => String(a.last_name || "").localeCompare(String(b.last_name || ""), "fr")
      || String(a.first_name || "").localeCompare(String(b.first_name || ""), "fr"));
}

/** Seances d'un creneau, de la plus recente a la plus ancienne. */
function seancesDuCreneau(slotId) {
  return unssSeances.filter(s => s.slot_id === slotId)
    .sort((a, b) => Number(b.date_epoch_millis || 0) - Number(a.date_epoch_millis || 0));
}

const dateSeance = ms => new Date(Number(ms || 0)).toLocaleDateString("fr-FR",
  { weekday: "long", day: "numeric", month: "long" });
// En-tete de colonne du bilan : couper la date longue ne gardait que le jour, et deux
// seances d'un meme creneau s'affichaient toutes deux « lundi ».
const dateSeanceCourte = ms => new Date(Number(ms || 0)).toLocaleDateString("fr-FR",
  { day: "2-digit", month: "2-digit" });

/** Rien a afficher tant que les inscriptions ne sont pas revenues : on les attend. */
async function assurerInscriptions() {
  await verifierCreneauPorteTout();
  if (creneauPorteTout && unssInscriptions.length === 0 && unssSeances.length === 0) {
    await loadUnssInscriptions();
  }
}

/** Les eleves d'un creneau : ajouter, retirer. */
/** Une section par rang de vœu : chaque candidat avec son propre bouton Ajouter, pas une case a
 * cocher - on veut pouvoir en ajouter un sans manipuler les autres. */
function rangsVoeuxCreneau(eleve, slotId) {
  return [1, 2, 3].filter(rang => eleve[`wish${rang}_slot_id`] && String(eleve[`wish${rang}_slot_id`]) === String(slotId));
}

function dateInscriptionCreneauCourte(studentId, slotId) {
  const inscriptions = typeof unssInscriptions === "undefined" ? [] : unssInscriptions;
  const dates = inscriptions
    .filter(i => String(i.student_id) === String(studentId) && String(i.slot_id) === String(slotId) && i.enrolled_at)
    .map(i => new Date(i.enrolled_at)).filter(d => !Number.isNaN(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  return dates.length ? dates[0].toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) : "—";
}

function identiteEleveCreneauHtml(eleve, rangs = []) {
  const categorie = unssCategoryLabel(eleve.category, eleve.sex) || "Catégorie non renseignée";
  return `<div class="as-slot-student-identity"><strong>${unssText(String(eleve.last_name || "").toUpperCase())} ${unssText(eleve.first_name || "")}</strong><span class="as-slot-student-badge">${unssText(categorie)}</span><span class="as-slot-student-badge wish">${rangs.length ? rangs.map(r => `Vœu ${r}`).join(" · ") : "Hors vœux"}</span></div>`;
}

function sectionVoeuHtml(rang, eleves) {
  if (eleves.length === 0) return "";
  return `<div class="muted" style="font-weight:600;margin:12px 0 4px">Ont classé cette activité en vœu ${rang} (${eleves.length})</div>
    ${eleves.map(e => `<div class="unssCard" style="padding:6px 0">
         ${identiteEleveCreneauHtml(e, [rang])}
         <button data-ajouter-voeu="${e.id}" style="margin-top:0">Ajouter</button>
       </div>`).join("")}`;
}

/** Retirer un élève du créneau, avec notification parentale facultative et motivée. */
function ouvrirRetraitEleveCreneau(slot, eleve, inscription) {
  document.getElementById("asRemoveStudentOverlay")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "asRemoveStudentOverlay";
  overlay.className = "as-slot-email-overlay ui-modal-overlay open";
  const identite = `${String(eleve.last_name || "").toLocaleUpperCase("fr-FR")} ${eleve.first_name || ""}`.trim();
  overlay.innerHTML = `<section class="as-slot-email-dialog as-remove-student-dialog ui-modal" role="dialog" aria-modal="true" aria-labelledby="asRemoveStudentTitle">
    <header><div><small>CRÉNEAU AS</small><h2 id="asRemoveStudentTitle">Retirer ${unssText(identite)}</h2><p>${unssText(slot.activity_name)} · ${unssText(unssSlotLabel(slot))}</p></div><button type="button" data-remove-close aria-label="Fermer">×</button></header>
    <main><p>L’élève sera retiré de ce créneau. Que souhaitez-vous faire ?</p>
      <div class="as-removal-choices" id="asRemovalChoices"><button type="button" class="secondary" id="asRemoveOnly"><b>Retirer uniquement</b><small>Aucun e-mail ne sera envoyé</small></button><button type="button" id="asRemoveAndEmail"><b>Retirer et prévenir les parents</b><small>Choisir le motif avant l’envoi</small></button></div>
      <section class="as-removal-reason" id="asRemovalReason" hidden><label>Motif<select id="asRemovalReasonSelect"><option value="absences">Trop d’absences</option><option value="behavior">Comportement inadéquat avec l’activité</option><option value="free">Motif libre</option></select></label><label id="asRemovalFreeLine" hidden>Motif à indiquer<textarea id="asRemovalFreeText" rows="3" maxlength="500" placeholder="Expliquez brièvement le motif"></textarea></label><p class="muted">L’e-mail sera envoyé séparément aux adresses parentales enregistrées.</p></section>
      <div class="as-email-result" id="asRemovalResult" aria-live="polite"></div>
    </main><footer><button type="button" class="secondary" data-remove-close>Annuler</button><button type="button" id="asRemovalConfirm" hidden>Retirer et envoyer</button></footer>
  </section>`;
  document.body.appendChild(overlay);

  const fermer = () => overlay.remove();
  overlay.querySelectorAll("[data-remove-close]").forEach(button => button.addEventListener("click", fermer));
  overlay.addEventListener("click", event => { if (event.target === overlay) fermer(); });
  const resultat = overlay.querySelector("#asRemovalResult");
  const terminer = messageSupplementaire => {
    overlay.querySelector("main").innerHTML = `<div class="as-removal-success"><b>Élève retiré du créneau</b><span>${unssText(identite)} n’apparaît plus dans les inscrits.</span>${messageSupplementaire || ""}</div>`;
    const footer = overlay.querySelector("footer");
    footer.innerHTML = `<button type="button" id="asRemovalFinish">Terminer</button>`;
    footer.querySelector("#asRemovalFinish").addEventListener("click", () => { overlay.remove(); ouvrirElevesCreneau(slot); });
  };
  const retirer = async envoyerEmail => {
    overlay.querySelectorAll("button,select,textarea").forEach(element => { element.disabled = true; });
    resultat.textContent = envoyerEmail ? "Retrait et envoi en cours…" : "Retrait en cours…";
    try {
      await supprimerLigne("unss_memberships", inscription.id);
      unssInscriptions = unssInscriptions.filter(item => item.id !== inscription.id);
    } catch (erreur) {
      overlay.querySelectorAll("button,select,textarea").forEach(element => { element.disabled = false; });
      resultat.textContent = erreur.message || "L’élève n’a pas pu être retiré.";
      return;
    }
    if (!envoyerEmail) { overlay.remove(); ouvrirElevesCreneau(slot); return; }

    const raison = overlay.querySelector("#asRemovalReasonSelect").value;
    const libre = overlay.querySelector("#asRemovalFreeText").value.trim();
    const motif = { absences: "Trop d’absences", behavior: "Comportement inadéquat avec l’activité", free: libre }[raison] || libre;
    const professeur = signatureProfesseurAS(slot.responsible_teacher);
    const horaire = [slot.start_time, slot.end_time].filter(Boolean).join("–") || "horaire à préciser";
    const sujet = `Retrait de l’activité AS – ${slot.activity_name}`;
    const message = `Bonjour,\n\nNous vous informons que votre enfant {nom} {prenom}, classe {classe}, est retiré(e) de l’activité ${slot.activity_name} du ${capitaliseJour(slot.day_of_week || "")} de ${horaire}.\n\nMotif : ${motif}.\n\nCordialement,\n${professeur}`;
    try {
      const response = await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-slot-email`, { method: "POST", body: JSON.stringify({
        requestId: crypto.randomUUID(), mode: "removal_notice", membershipId: inscription.id,
        studentId: eleve.id, slotId: slot.id, audience: "parents_personalized",
        removalReason: raison, subject: sujet, message, senderName: professeur
      }) });
      const bilan = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(bilan.error || "L’e-mail n’a pas pu être envoyé.");
      terminer(Number(bilan.sent || 0) > 0
        ? `<span class="ok">${Number(bilan.sent)} e-mail(s) envoyé(s) aux parents.</span>`
        : `<span class="error">Aucune adresse parentale utilisable : aucun e-mail n’a été envoyé.</span>`);
    } catch (erreur) {
      terminer(`<span class="error">L’élève est bien retiré, mais l’e-mail n’a pas été envoyé : ${unssText(erreur.message || "connexion indisponible")}</span>`);
    }
  };

  overlay.querySelector("#asRemoveOnly").addEventListener("click", () => retirer(false));
  overlay.querySelector("#asRemoveAndEmail").addEventListener("click", () => {
    overlay.querySelector("#asRemovalChoices").hidden = true;
    overlay.querySelector("#asRemovalReason").hidden = false;
    overlay.querySelector("#asRemovalConfirm").hidden = false;
  });
  overlay.querySelector("#asRemovalReasonSelect").addEventListener("change", event => {
    overlay.querySelector("#asRemovalFreeLine").hidden = event.target.value !== "free";
  });
  overlay.querySelector("#asRemovalConfirm").addEventListener("click", () => {
    if (overlay.querySelector("#asRemovalReasonSelect").value === "free" && !overlay.querySelector("#asRemovalFreeText").value.trim()) {
      resultat.textContent = "Indiquez le motif libre avant l’envoi.";
      overlay.querySelector("#asRemovalFreeText").focus();
      return;
    }
    retirer(true);
  });
}

/**
 * "Inscrits" (le chiffre sur la fiche du créneau) : juste la liste, en lecture seule - nom,
 * prénom, classe, catégorie. Ajouter ou retirer un élève reste réservé au bouton "+ Élèves"
 * (ouvrirElevesCreneau), pour ne pas mélanger consultation rapide et modification.
 */
async function ouvrirListeInscritsCreneau(slot, fermerDepuisAppel = null) {
  const panel = document.getElementById("unssPanel");
  ouvrirFenetreUnss();
  panel.innerHTML = `<div class="muted">Chargement…</div>`;
  await assurerInscriptions();
  const eleves = elevesDuCreneau(slot.id);
  panel.classList.remove("as-full-panel", "as-list-modal", "as-call-modal", "as-date-panel");
  panel.classList.add("ui-modal-panel");
  panel.closest(".searchSheet")?.classList.add("ui-modal-wide");
  panel.innerHTML = `<div class="as-panel-title ui-modal-head"><button class="ui-modal-close" id="unssListeInscritsCloseBtn" aria-label="${fermerDepuisAppel ? "Fermer" : "Retour"}">${fermerDepuisAppel ? "×" : "←"}</button><div><h2>Élèves inscrits</h2><small>${unssText(slot.activity_name)} · ${unssText(unssSlotLabel(slot))}</small></div><button class="as-panel-export" id="unssListeInscritsExportBtn">⇩ Télécharger</button></div>
    ${eleves.length === 0
      ? `<div class="muted" style="margin-top:10px">Aucun élève inscrit.</div>`
      : `<div style="overflow-x:auto; margin-top:10px"><table class="eleveTable"><thead><tr><th>Nom</th><th>Prénom</th><th>Classe</th><th>Catégorie</th><th>Vœu</th><th title="Date d’inscription">D.I</th></tr></thead><tbody>${
          eleves.map(e => `<tr><td>${unssText(String(e.last_name || "").toUpperCase())}</td><td>${unssText(e.first_name || "")}</td><td>${unssText(e.division || "")}</td><td>${unssText(unssCategoryLabel(e.category, e.sex))}</td><td><span class="as-slot-student-badge wish">${rangsVoeuxCreneau(e, slot.id).map(r => `Vœu ${r}`).join(" · ") || "Hors vœux"}</span></td><td><span class="as-slot-enrollment-date">${dateInscriptionCreneauCourte(e.id, slot.id)}</span></td></tr>`).join("")
        }</tbody></table></div>`
    }`;
  document.getElementById("unssListeInscritsCloseBtn").addEventListener("click", () => fermerDepuisAppel ? fermerDepuisAppel() : ouvrirFicheCreneau(slot));
  document.getElementById("unssListeInscritsExportBtn").addEventListener("click", () => showCreneauExport(slot, eleves));
}

async function ouvrirElevesCreneau(slot) {
  const panel = document.getElementById("unssPanel");
  ouvrirFenetreUnss();
  panel.innerHTML = `<div class="muted">Chargement…</div>`;
  await assurerInscriptions();
  const eleves = elevesDuCreneau(slot.id);
  const dejaLa = eleves.map(e => e.id);
  const voeu1 = unssStudents.filter(s => s.licensed && s.wish1_slot_id === slot.id && !dejaLa.includes(s.id));
  const voeu2 = unssStudents.filter(s => s.licensed && s.wish2_slot_id === slot.id && !dejaLa.includes(s.id));
  const voeu3 = unssStudents.filter(s => s.licensed && s.wish3_slot_id === slot.id && !dejaLa.includes(s.id));
  panel.classList.remove("as-full-panel", "as-list-modal", "as-call-modal", "as-date-panel");
  panel.classList.add("ui-modal-panel");
  panel.closest(".searchSheet")?.classList.add("ui-modal-wide");
  panel.innerHTML = `<div class="as-panel-title ui-modal-head"><button class="ui-modal-close" id="unssCreneauCloseBtn">←</button><div><h2>Élèves inscrits</h2><small>${unssText(slot.activity_name)} · ${unssText(unssSlotLabel(slot))}</small></div><button class="as-panel-export" id="unssCreneauExportBtn">⇩ Télécharger</button></div>
    <div class="muted">${unssText(unssSlotLabel(slot))}</div>
    <div id="unssCreneauEleves" style="margin-top:10px">${
      eleves.length === 0
        ? `<div class="muted">Aucun élève inscrit. Ajoutez-en un.</div>`
        : eleves.map(e => `<div class="unssCard" style="padding:6px 0">
             ${identiteEleveCreneauHtml(e, rangsVoeuxCreneau(e, slot.id))}
             <button class="danger" data-retirer="${e.id}" style="margin-top:0">Retirer</button>
           </div>`).join("")
    }</div>
    <div id="unssCreneauVoeux">${sectionVoeuHtml(1, voeu1)}${sectionVoeuHtml(2, voeu2)}${sectionVoeuHtml(3, voeu3)}</div>
    <button class="secondary" id="unssCreneauAddBtn" style="margin-top:12px">Chercher un autre élève</button>
    `;
  panel.querySelectorAll("[data-retirer]").forEach(btn => btn.addEventListener("click", () => {
    const inscription = unssInscriptions.find(i => i.slot_id === slot.id && i.student_id === btn.dataset.retirer);
    const eleve = unssStudents.find(item => String(item.id) === String(btn.dataset.retirer));
    if (inscription && eleve) ouvrirRetraitEleveCreneau(slot, eleve, inscription);
  }));
  panel.querySelectorAll("[data-ajouter-voeu]").forEach(btn => btn.addEventListener("click", async () => {
    btn.disabled = true;
    const ligne = { id: crypto.randomUUID(), user_id: session.user_id, slot_id: slot.id,
      student_id: btn.dataset.ajouterVoeu, enrolled_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted: false };
    try { await enregistrerLigne("unss_memberships", ligne); }
    catch (erreur) { btn.disabled = false; EpsDialog.alert(erreur.message); return; }
    unssInscriptions.push(ligne);
    ouvrirElevesCreneau(slot);
  }));
  document.getElementById("unssCreneauAddBtn").addEventListener("click",
    () => ouvrirAjoutElevesCreneau(slot));
  document.getElementById("unssCreneauExportBtn").addEventListener("click", () => showCreneauExport(slot, eleves));
  document.getElementById("unssCreneauCloseBtn").addEventListener("click", () => ouvrirFicheCreneau(slot));
}


/**
 * Recherche libre dans tout le repertoire : le vœu 1 s'inscrit tout seul a la licence
 * (inscrireAutomatiquementVoeu1), et les vœux 2/3 s'ajoutent d'un bouton directement depuis
 * "Élèves inscrits" (sectionVoeuHtml) - ce panneau ne sert donc plus qu'a chercher un eleve qui
 * n'a pas classe cette activite dans ses vœux.
 */
function ouvrirAjoutElevesCreneau(slot) {
  const panel = document.getElementById("unssPanel");
  const dejaLa = elevesDuCreneau(slot.id).map(e => e.id);
  const candidats = unssStudents.filter(e => !dejaLa.includes(e.id));
  const licencies = candidats.filter(e => e.licensed);
  panel.innerHTML = `<h2>Chercher un élève · ${unssText(slot.activity_name)}</h2>` +
    (candidats.length === 0
      ? `<div class="muted">Tous les élèves du répertoire sont déjà inscrits à ce créneau.</div>`
      : `${licencies.length === 0
            ? `<div class="muted" style="margin-bottom:8px">Aucun licencié AS pour l'instant : licenciez un élève depuis
                 <strong>Licenciés AS</strong>, ou cherchez ci-dessous dans tout le répertoire.</div>`
            : `<label style="display:flex; align-items:center; gap:8px; margin-bottom:8px">
                 <input type="checkbox" id="creneauTous" style="width:auto">
                 <span>Chercher dans tout le répertoire (${candidats.length} élèves), pas seulement les ${licencies.length} licencié(s)</span>
               </label>`}
         <input type="search" id="creneauRecherche" placeholder="Rechercher un nom ou un prénom" autocomplete="off" style="width:100%">
         <div class="muted" id="creneauCompte" style="margin:6px 0"></div>
         <div id="creneauResultats"></div>`) +
    `<button class="secondary" id="creneauRetour" style="margin-top:14px">Retour</button>`;

  const inscrireEleves = async ids => {
    for (const id of ids) {
      const ligne = { id: crypto.randomUUID(), user_id: session.user_id, slot_id: slot.id,
        student_id: id, enrolled_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted: false };
      try { await enregistrerLigne("unss_memberships", ligne); }
      catch (erreur) { EpsDialog.alert(erreur.message); return false; }
      unssInscriptions.push(ligne);
    }
    return true;
  };

  const zone = document.getElementById("creneauResultats");
  if (zone) {
    const champ = document.getElementById("creneauRecherche");
    const compteur = document.getElementById("creneauCompte");
    const caseTous = document.getElementById("creneauTous");
    const LIMITE = 50;
    const afficher = () => {
      const recherche = champ.value.trim();
      const source = (caseTous && !caseTous.checked && licencies.length) ? licencies : candidats;
      const trouves = chercherEleves(source, recherche);
      if (!recherche && source.length > LIMITE) {
        compteur.textContent = `${source.length} élèves disponibles. Tapez un nom ou un prénom pour filtrer.`;
        zone.innerHTML = "";
        return;
      }
      const affiches = trouves.slice(0, LIMITE);
      compteur.textContent = trouves.length === 0 ? "Aucun élève ne correspond."
        : `${trouves.length} eleve(s)${trouves.length > affiches.length ? ` — ${affiches.length} premiers affichés` : ""}`;
      zone.innerHTML = affiches.map(e =>
        `<div class="card unssPick" data-inscrire="${e.id}" style="margin-top:6px">${identiteEleveCreneauHtml(e, rangsVoeuxCreneau(e, slot.id))}</div>`).join("");
      zone.querySelectorAll("[data-inscrire]").forEach(el => el.addEventListener("click", async () => {
        if (await inscrireEleves([el.dataset.inscrire])) ouvrirElevesCreneau(slot);
      }));
    };
    champ.addEventListener("input", afficher);
    if (caseTous) caseTous.addEventListener("change", afficher);
    afficher();
    champ.focus();
  }
  document.getElementById("creneauRetour").addEventListener("click", () => ouvrirElevesCreneau(slot));
}

/**
 * Le bilan d'un creneau : qui est venu, combien de fois.
 *
 * C'est ce qu'on cherche en fin de trimestre, et il fallait jusqu'ici ouvrir la fiche de chaque
 * eleve l'une apres l'autre pour le reconstituer.
 */
async function ouvrirBilanCreneau(slot) {
  const panel = document.getElementById("unssPanel");
  ouvrirFenetreUnss();
  panel.innerHTML = `<div class="muted">Chargement…</div>`;
  await assurerInscriptions();
  const seances = seancesDuCreneau(slot.id);
  const idsSeances = seances.map(s => s.id);
  const eleves = elevesDuCreneau(slot.id);
  const lignes = eleves.map(e => {
    const siennes = unssPresences.filter(p => p.student_id === e.id && idsSeances.includes(p.session_id));
    const presents = siennes.filter(p => p.present).length;
    return { eleve: e, presents, absents: siennes.length - presents, notees: siennes.length };
  }).sort((a, b) => b.presents - a.presents
    || String(a.eleve.last_name || "").localeCompare(String(b.eleve.last_name || ""), "fr"));
  panel.classList.remove("as-full-panel", "as-list-modal", "as-call-modal", "as-date-panel");
  panel.classList.add("ui-modal-panel");
  panel.closest(".searchSheet")?.classList.add("ui-modal-wide");
  const tauxGlobal = lignes.reduce((a,l)=>a+l.presents,0);
  const totalPointe = lignes.reduce((a,l)=>a+l.notees,0);
  panel.innerHTML = `<div class="as-panel-title ui-modal-head"><button class="ui-modal-close" id="unssBilanClose">×</button><div><h2>Bilan de présence</h2><small>${unssText(slot.activity_name)} · ${unssText(unssSlotLabel(slot))}</small></div></div>
    <div class="as-bilan-metrics ui-indicator-grid"><article class="ui-indicator"><i>▣</i><span><b>${seances.length}</b><small>appels</small></span></article><article class="ui-indicator"><i>♟</i><span><b>${eleves.length}</b><small>élèves</small></span></article><article class="ui-indicator"><i>%</i><span><b>${totalPointe?Math.round(tauxGlobal*100/totalPointe):0} %</b><small>présence</small></span></article></div>
    ${eleves.length === 0
      ? `<div class="muted" style="margin-top:10px">Aucun élève inscrit à ce créneau.</div>`
      : `<div class="as-bilan-table"><table class="eleveTable"><thead><tr>
           <th>Élève</th>${seances.map(s=>`<th>${dateSeanceCourte(s.date_epoch_millis)}</th>`).join('')}<th>%</th></tr></thead><tbody>${
           lignes.map(l => `<tr><td>${unssText(String(l.eleve.last_name || "").toUpperCase())} ${unssText(l.eleve.first_name || "")}</td>${seances.map(s=>{const p=unssPresences.find(x=>x.student_id===l.eleve.id&&x.session_id===s.id);return `<td><i class="as-presence-dot ${!p?'none':p.present?'yes':'no'}">${!p?'–':p.present?'P':'A'}</i></td>`}).join('')}<td><b>${l.notees?Math.round(l.presents*100/l.notees):0}%</b></td></tr>`).join("")
         }</tbody></table></div>`}
    `;
  document.getElementById("unssBilanClose").addEventListener("click", () => fermerFenetreUnss());
}
