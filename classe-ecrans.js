/*
 * Les ecrans d'une classe, dessines comme dans l'application.
 *
 * Ouvrir une classe mene directement a son tableau de bord : les chiffres du jour, les cours de
 * la semaine, quatre cartes (progression du cycle, evaluations / tests, documents, dispenses), le
 * bloc-notes et les equipes. Chaque carte ouvre son ecran dans le panneau de la classe, avec un
 * bandeau bleu et un retour : c'est l'organisation de l'application (TableauDeBordClasse.kt,
 * ClassDashboardDetailScreens.kt, EcranDispensesClasse.kt, StudentFolderScreens.kt).
 *
 * L'ecran Cours reste celui de classe-tableau-bord.js. Les donnees aussi : ce fichier ne lit rien
 * de plus que ce que l'application montre, et reutilise les enregistrements deja en place (notes,
 * documents, rendus, dispenses, grilles).
 */

// ---- Etat des ecrans --------------------------------------------------------------------

/** Le creneau retenu parmi les cours de la semaine : il choisit le cycle suivi. */
let ecCreneauChoisi = null;
let ecFiltreEvaluations = "Toutes";
let ecPeriodeEvaluations = 0; // 0 : toutes les périodes, indépendant de la période du tableau de bord.
let ecClassePeriodesEvaluations = null;
let ecFiltreDispenses = "En cours";
let ecFiltreEleves = "TOUS";
let ecRechercheEleves = "";
let ecDocumentsArchives = false;
/** Le document dont on coche les rendus eleve par eleve, ou null. */
let ecDocumentSuivi = null;
let ecToutesLesNotes = false;
let ecOngletRecap = "tests";
/** Ce qu'on regarde dans le recapitulatif : { type: "test"|"evaluation", id } ou null. */
let ecRecapChoix = null;
let ecEquipes = [];
/** Notes des grilles : criteres et notes, lus a la demande pour les jauges et le recapitulatif. */
let ecCriteres = [];
let ecNotes = [];
let ecResultatsTests = [];
let ecNotesChargees = false;
const EC_SUIVI_MOTIFS = {
  CHEWING_GUM: "Chewing-gum",
  BOUTEILLE_PLASTIQUE: "Bouteille en plastique",
  ECOUTEURS: "Écouteurs",
  TELEPHONE: "Téléphone",
  MATERIEL_OUBLIE: "Matériel oublié",
  TENUE_OUBLIEE: "Tenue oubliée ou inadaptée",
  COMPORTEMENT: "Comportement inadapté",
  REGLES: "Règles"
};

const EC_VUES = ["bord", "eleves", "suivi", "evaluations", "recap", "documents", "dispenses", "groupes"];

// ---- Petits outils ----------------------------------------------------------------------

const ecTexte = v => planningText(v == null ? "" : String(v));
const ecPluriel = (n, mot, pluriel) => `${n} ${n > 1 ? (pluriel || mot + "s") : mot}`;
const ecNomEleve = e => e ? `${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim() : "Élève";
const ecEleve = id => dashboardStudents.find(s => s.id === id);
const ecJour = iso => iso ? new Date(String(iso).slice(0, 10) + "T12:00:00").toLocaleDateString("fr-FR") : "";
const ecDateCourte = ms => ms ? new Date(Number(ms) || Date.parse(ms)).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : "";
const ecDateLongue = ms => ms ? new Date(Number(ms) || Date.parse(ms)).toLocaleDateString("fr-FR", {
  weekday: "long", day: "numeric", month: "long"
}) : "Date non renseignée";
const ecDateNaissance = valeur => {
  if (valeur == null || valeur === "") return "Non renseignée";
  const nombre = Number(valeur);
  const date = Number.isFinite(nombre) ? new Date(nombre) : new Date(String(valeur).slice(0, 10) + "T12:00:00");
  return Number.isNaN(date.getTime()) ? "Non renseignée" : date.toLocaleDateString("fr-FR");
};
const ecNombre = v => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "";
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
};

/** La periode qui contient aujourd'hui, pour ouvrir la classe sur ce qu'on fait maintenant. */
function ecPeriodeDuJour(grade) {
  const jour = new Date().toISOString().slice(0, 10);
  const nombre = planningPeriodCount(grade);
  for (let p = 1; p <= nombre; p++) {
    const b = bornesPeriode(grade, p);
    if (b && b.debut <= jour && b.fin >= jour) return p;
  }
  return 1;
}

/**
 * Lit une table, en ligne ou dans la copie hors connexion.
 * @param {string} table   la table
 * @param {string} filtre  le filtre PostgREST, sans "deleted"
 * @param {(ligne:object)=>boolean} ou  le meme filtre, pour la copie locale
 */
async function ecLire(table, filtre, ou) {
  // La copie locale ne vaut que pour les tables qu'elle recopie a coup sur (premiere vague de
  // hors-connexion.js). Pour une autre, elle repond "aucune ligne" : on lirait une classe vide.
  const suivie = tableSuivie(table);
  if (suivie && typeof modeHorsConnexion !== "undefined" && modeHorsConnexion) {
    try { return (await modeHorsConnexion.lire(table, { ou })).rows; } catch { /* lecture reseau */ }
  }
  const res = await apiFetch(`${SUPABASE_URL}/rest/v1/${table}?deleted=eq.false&${filtre}&select=*`);
  return res.ok ? res.json() : [];
}

/**
 * L'appui prolonge : l'application supprime ou modifie par un appui d'une seconde. Au clavier
 * et a la souris, le clic droit fait la meme chose.
 */
function ecAppuiLong(el, action) {
  let minuteur = null, declenche = false, depart = null;
  const annuler = () => { clearTimeout(minuteur); minuteur = null; };
  el.classList.add("ec-appui-long");
  el.addEventListener("pointerdown", e => {
    if (e.button) return;
    declenche = false; depart = [e.clientX, e.clientY];
    minuteur = setTimeout(() => { declenche = true; minuteur = null; action(); }, 550);
  });
  el.addEventListener("pointermove", e => {
    if (minuteur && depart && Math.hypot(e.clientX - depart[0], e.clientY - depart[1]) > 10) annuler();
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach(t => el.addEventListener(t, annuler));
  // Le clic qui suit un appui prolonge ne doit pas ouvrir l'element en plus.
  el.addEventListener("click", e => {
    if (declenche) { e.stopImmediatePropagation(); e.preventDefault(); declenche = false; }
  }, true);
  el.addEventListener("contextmenu", e => { e.preventDefault(); annuler(); action(); });
}

/** Le bandeau bleu d'un ecran : retour, titre, et "+" quand on peut ajouter. */
function ecBandeau(titre, { sous = "", ajout = false, actions = "" } = {}) {
  return `<header class="ec-bandeau ec-bandeau-bulles">
    <button type="button" class="ec-retour" data-ec-retour aria-label="Retour">←</button>
    <div class="ec-bandeau-titre"><h2>${ecTexte(titre)}</h2>${sous ? `<small>${ecTexte(sous)}</small>` : ""}</div>
    ${actions}
    ${ajout ? `<button type="button" class="ec-plus" data-ec-ajout aria-label="Ajouter">+</button>` : ""}
  </header>`;
}

const ecStat = (valeur, libelle, couleur) =>
  `<div class="ec-stat"><b style="color:${couleur}">${ecTexte(valeur)}</b><small>${ecTexte(libelle)}</small></div>`;

const ecJauge = (part, couleur) =>
  `<div class="ec-jauge"><div style="width:${Math.round(Math.max(0, Math.min(1, part)) * 100)}%;background:${couleur}"></div></div>`;

function ecPastilles(nom, choix, actif) {
  return `<div class="ec-pastilles">${choix.map(([id, libelle]) =>
    `<button type="button" class="ec-pastille${id === actif ? " actif" : ""}" data-${nom}="${ecTexte(id)}">${ecTexte(libelle)}</button>`).join("")}</div>`;
}

/**
 * Une petite fenetre pour saisir un texte : une note, l'intitule d'un document. Elle remplace
 * prompt(), qu'aucun navigateur ne dessine comme le reste du site.
 * @returns {Promise<string|null>} le texte saisi, ou null si on annule
 */
function ecDemanderTexte({ titre, etiquette, valeur = "", indication = "", multiligne = false, bouton = "Enregistrer" }) {
  return new Promise(resoudre => {
    let voile = document.getElementById("ecDialogue");
    if (!voile) {
      voile = document.createElement("div");
      voile.id = "ecDialogue";
      voile.className = "searchOverlay";
      document.body.appendChild(voile);
    }
    const champ = multiligne
      ? `<textarea id="ecDialogueChamp" rows="4" placeholder="${ecTexte(indication)}">${ecTexte(valeur)}</textarea>`
      : `<input id="ecDialogueChamp" value="${ecTexte(valeur)}" placeholder="${ecTexte(indication)}">`;
    voile.innerHTML = `<div class="searchSheet ec-dialogue" role="dialog" aria-modal="true" aria-labelledby="ecDialogueTitre">
      <h3 id="ecDialogueTitre">${ecTexte(titre)}</h3>
      <label for="ecDialogueChamp">${ecTexte(etiquette)}</label>${champ}
      <div class="ec-dialogue-actions">
        <button type="button" class="secondary" id="ecDialogueAnnuler">Annuler</button>
        <button type="button" id="ecDialogueValider">${ecTexte(bouton)}</button>
      </div></div>`;
    voile.classList.add("open");
    const saisie = document.getElementById("ecDialogueChamp");
    const valider = document.getElementById("ecDialogueValider");
    const maj = () => { valider.disabled = !saisie.value.trim(); };
    const fermer = resultat => {
      voile.classList.remove("open"); voile.innerHTML = "";
      document.removeEventListener("keydown", clavier);
      resoudre(resultat);
    };
    const clavier = e => {
      if (e.key === "Escape") fermer(null);
      if (e.key === "Enter" && !multiligne && saisie.value.trim()) fermer(saisie.value.trim());
    };
    saisie.addEventListener("input", maj); maj();
    document.addEventListener("keydown", clavier);
    valider.onclick = () => fermer(saisie.value.trim());
    document.getElementById("ecDialogueAnnuler").onclick = () => fermer(null);
    voile.onclick = e => { if (e.target === voile) fermer(null); };
    setTimeout(() => saisie.focus(), 30);
  });
}

/**
 * Une fenetre d'actions, comme celle de l'appui prolonge dans l'application.
 * @param {string} titre
 * @param {string} sous
 * @param {{libelle:string, danger?:boolean, action:()=>void}[]} actions
 */
function ecActions(titre, sous, actions) {
  let voile = document.getElementById("ecDialogue");
  if (!voile) {
    voile = document.createElement("div");
    voile.id = "ecDialogue";
    voile.className = "searchOverlay";
    document.body.appendChild(voile);
  }
  voile.innerHTML = `<div class="searchSheet ec-dialogue" role="dialog" aria-modal="true">
    <header class="ec-actions-tete"><div><h3>${ecTexte(titre)}</h3>${sous ? `<small>${ecTexte(sous)}</small>` : ""}</div>
      <button type="button" class="ec-fermer-rond" id="ecActionsFermer" aria-label="Fermer">×</button></header>
    <div class="ec-actions-liste">${actions.map((a, i) =>
      `<button type="button" class="ec-action${a.danger ? " danger" : ""}" data-ec-action="${i}">${ecTexte(a.libelle)}</button>`).join("")}</div>
  </div>`;
  voile.classList.add("open");
  const fermer = () => { voile.classList.remove("open"); voile.innerHTML = ""; };
  document.getElementById("ecActionsFermer").onclick = fermer;
  voile.onclick = e => { if (e.target === voile) fermer(); };
  voile.querySelectorAll("[data-ec-action]").forEach(b => b.onclick = () => {
    fermer();
    actions[Number(b.dataset.ecAction)].action();
  });
}

// ---- Donnees propres a ces ecrans -------------------------------------------------------

/** Les equipes enregistrees de la classe, pour le tableau de bord et Divers EPS. */
async function ecChargerEquipes(options = {}) {
  const id = dashboardClass?.row?.id;
  const owner = session?.user_id;
  const isCurrent = () => session?.user_id === owner && dashboardClass?.row?.id === id
    && (!options.isCurrent || options.isCurrent());
  ecEquipes = [];
  if (!id) return;
  try {
    const rows = await ecLire("saved_teams", `class_id=eq.${id}&order=created_at.desc`, t => t.class_id === id);
    if (isCurrent()) ecEquipes = rows;
  } catch { if (isCurrent()) ecEquipes = []; }
}

/**
 * Criteres et notes des grilles de la classe, et resultats des tests.
 *
 * Ils donnent "12 / 28 eleves evalues" sous chaque grille et remplissent le recapitulatif. On
 * les relit a chaque ouverture de l'ecran : une note saisie entre-temps doit s'y voir.
 */
async function ecChargerNotes(options = {}) {
  const owner = session?.user_id, classId = dashboardClass?.row?.id;
  const isCurrent = () => session?.user_id === owner && dashboardClass?.row?.id === classId
    && (!options.isCurrent || options.isCurrent());
  const evals = dashboardEvaluations.map(e => e.id);
  const sessions = dashboardTests.map(t => t.id);
  const liste = ids => ids.map(x => `"${x}"`).join(",");
  const read = options.readRows
    ? (table, filter, predicate) => options.readRows(table, `${table}?deleted=eq.false&select=*&${filter}`, { ou: predicate })
    : ecLire;
  try {
    const criteresRows = evals.length
      ? await read("evaluation_criteria", `evaluation_id=in.(${liste(evals)})`, c => evals.includes(c.evaluation_id))
      : [];
    if (!isCurrent()) return false;
    const criteres = criteresRows.map(c => c.id);
    const notesRows = criteres.length
      ? await read("evaluation_scores", `criterion_id=in.(${liste(criteres)})`, s => criteres.includes(s.criterion_id))
      : [];
    if (!isCurrent()) return false;
    const resultsRows = sessions.length
      ? await read("eps_test_results", `session_id=in.(${liste(sessions)})`, r => sessions.includes(r.session_id))
      : [];
    if (!isCurrent()) return false;
    ecCriteres = criteresRows;
    ecNotes = notesRows;
    ecResultatsTests = resultsRows;
  } catch {
    if (!isCurrent()) return false;
    ecCriteres = []; ecNotes = []; ecResultatsTests = [];
  }
  ecNotesChargees = true;
}

/** Le nombre d'eleves notes sur une grille, et le bareme total. */
function ecAvancementGrille(evaluationId) {
  const criteres = ecCriteres.filter(c => c.evaluation_id === evaluationId);
  const ids = new Set(criteres.map(c => c.id));
  const notes = ecNotes.filter(n => ids.has(n.criterion_id) && n.points != null);
  return {
    evalues: new Set(notes.map(n => n.student_id)).size,
    maximum: criteres.reduce((t, c) => t + (Number(c.max_points) || 0), 0),
    criteres, notes
  };
}

// ---- Ce qui se lit sur le tableau de bord -----------------------------------------------

/**
 * Les cours de la semaine pour la periode : un par creneau qui porte une activite, du plus
 * proche au plus lointain a partir d'aujourd'hui.
 */
function ecCoursDeLaSemaine() {
  const aujourdhui = new Date().getDay();
  return dashboardSlots.map(creneau => {
    const jour = JOURS_SEMAINE.indexOf(String(creneau.day_of_week || "").toUpperCase());
    const activite = dashboardActivities.find(a => a.slot_id === creneau.id && a.period_number === dashboardPeriod);
    return activite && String(activite.apsa_name || "").trim() ? { creneau, activite, jour } : null;
  }).filter(Boolean).sort((a, b) =>
    ((a.jour - aujourdhui + 7) % 7) - ((b.jour - aujourdhui + 7) % 7)
    || String(a.creneau.start_time || "").localeCompare(String(b.creneau.start_time || "")));
}

/** Le cours retenu, son cycle et la seance ou l'on en est. */
function ecCoursRetenu() {
  const cours = ecCoursDeLaSemaine();
  const choisi = cours.find(c => c.creneau.id === ecCreneauChoisi) || cours[0] || null;
  const cycle = cyclePourPeriode(choisi ? choisi.activite : null, dashboardPeriod);
  let seance = null;
  if (cycle) {
    const memeActiviteCreneaux = choisi
      ? cours.filter(c => memeActivite(c.activite.apsa_name, choisi.activite.apsa_name)).map(c => c.creneau)
      : dashboardSlots;
    seance = seanceAffichee(cycle, memeActiviteCreneaux);
  }
  return { cours, choisi, cycle, seance };
}

/** Les grilles et les tests de ce qu'on suit : le cycle du cours retenu, sinon la periode. */
function ecEvaluationsSuivies() {
  const { cycle } = ecCoursRetenu();
  const cyclesPeriode = new Set(ecCoursDeLaSemaine()
    .map(c => cyclePourPeriode(c.activite, dashboardPeriod)).filter(Boolean).map(c => c.id));
  if (cycle) cyclesPeriode.add(cycle.id);
  const cycleParId = Object.fromEntries(dashboardCycles.map(c => [c.id, c]));
  const evaluations = dashboardEvaluations
    .filter(e => cycle ? e.cycle_id === cycle.id : cyclesPeriode.has(e.cycle_id))
    .map(e => ({ ...e, cycle: cycleParId[e.cycle_id], activite: cycleParId[e.cycle_id]?.apsa_name || "" }))
    .sort((a, b) => (Number(b.date_epoch_millis) || 0) - (Number(a.date_epoch_millis) || 0));
  const tests = dashboardTests.filter(t => (Number(t.period_number) || 1) === dashboardPeriod && !t.deleted)
    .sort((a, b) => (Number(b.created_at) || Date.parse(b.created_at) || 0) - (Number(a.created_at) || Date.parse(a.created_at) || 0));
  return { evaluations, tests, cycle };
}

function ecDocumentsManquants() {
  const actifs = documentsClasse.filter(d => !d.archived);
  return actifs.reduce((total, doc) => total + Math.max(0,
    dashboardStudents.length - rendusClasse.filter(r => r.document_id === doc.id && r.returned && !r.deleted).length), 0);
}

// ---- Aiguillage -------------------------------------------------------------------------

/** Dessine l'ecran courant de la classe. Rend faux si la vue n'est pas l'une des siennes. */
function renderEcranClasse() {
  const panel = document.getElementById("classDashboardPanel");
  if (!panel || !dashboardClass) return false;
  if (vueClasse === "menu") vueClasse = "bord";
  if (!EC_VUES.includes(vueClasse)) return false;
  panel.classList.add("ec-panneau");
  if (vueClasse === "bord") ecDessinerTableauDeBord(panel);
  else if (vueClasse === "eleves") ecDessinerEleves(panel);
  else if (vueClasse === "suivi") ecDessinerSuiviClasse(panel);
  else if (vueClasse === "evaluations") ecDessinerEvaluations(panel);
  else if (vueClasse === "recap") ecDessinerRecap(panel);
  else if (vueClasse === "documents") ecDessinerDocuments(panel);
  else if (vueClasse === "dispenses") ecDessinerDispenses(panel);
  else if (vueClasse === "groupes") ecDessinerGroupes(panel);
  if (typeof appliquerVisuelClasse === "function") appliquerVisuelClasse(panel);
  return true;
}

function ecAller(vue) {
  vueClasse = vue;
  if(vue === 'evaluations' && dashboardClass){
    const account=session?.user_id, classId=dashboardClass.row.id;
    EpsAssessmentStatus.load(classId,true).then(changed=>{
      if(changed && session?.user_id===account && dashboardClass?.row?.id===classId && vueClasse==='evaluations')renderClassDashboard();
    });
  }
  if (vue !== "documents") ecDocumentSuivi = null;
  if (vue !== "recap") ecRecapChoix = null;
  renderClassDashboard();
  document.getElementById("classDashboardPanel")?.scrollIntoView({ block: "start" });
}

// ---- Tableau de bord --------------------------------------------------------------------

function ecDessinerTableauDeBord(panel) {
  if(typeof classVisual==='function'&&classVisual()==='COMPACT')return ecDessinerClasseCartes(panel);
  const { row, label } = dashboardClass;
  const { cours, choisi, cycle, seance } = ecCoursRetenu();
  const { evaluations, tests } = ecEvaluationsSuivies();
  const dispenses = dashboardDispenses.filter(d => !d.deleted && dispenseEnCours(d));
  const manquants = ecDocumentsManquants();
  const total = seance ? seance.total : 0;
  const numero = seance ? seance.numero : 0;
  const part = total ? numero / total : 0;
  const nbEval = evaluations.length + tests.length;
  const aujourdhui = new Date().getDay();
  const notes = ecToutesLesNotes ? notesClasse : notesClasse.slice(0, 2);
  const preparation = preparationSeancePourClasse(row.id);
  const statutsPreparation = Object.values(preparation?.statuts || {});
  const nbPresentsSeance = statutsPreparation.filter(s => s === "present").length;
  const nbIndisponiblesSeance = statutsPreparation.filter(s => s !== "present").length;

  const carteCours = c => {
    const titre = c.jour === aujourdhui ? "Aujourd’hui" : libelleJour(JOURS_SEMAINE[c.jour]);
    const actif = choisi && c.creneau.id === choisi.creneau.id;
    return `<button type="button" class="ec-cours${actif ? " actif" : ""}" data-ec-creneau="${ecTexte(c.creneau.id)}">
      <span class="ec-cours-jour">📅 ${ecTexte(titre)}${c.creneau.start_time ? ` · ${ecTexte(String(c.creneau.start_time).slice(0, 5))}` : ""}</span>
      <b>${ecTexte(c.activite.apsa_name)}</b>
      ${c.activite.installation_name ? `<small>📍 ${ecTexte(c.activite.installation_name)}</small>` : ""}
    </button>`;
  };

  panel.innerHTML = `<section class="ec-ecran">
    ${ecBandeau(`${label} · tableau de bord`, {
      actions: `<div class="ec-bandeau-actions">
        <button type="button" data-classe-action="schedule">Emploi du temps</button>
        <button type="button" data-classe-action="edit">Modifier la classe</button>
        <button type="button" id="ecSyncRond" class="ec-sync-rond" aria-label="Synchroniser">⟳</button>
      </div>` })}
    <div class="ec-corps">
      <div class="ec-resume ec-resume-quatre">
        <button type="button" data-vue="eleves"><i>👥</i><span><b>${dashboardStudents.length} élèves</b><small>Effectif complet</small></span></button>
        <button type="button" data-vue="dispenses" class="vert"><i>🛡️</i><span><b>${dispenses.length} dispense${dispenses.length > 1 ? "s" : ""}</b><small>En cours dans la classe</small></span></button>
        <button type="button" data-vue="evaluations"><i>📝</i><span><b>${nbEval} évaluation${nbEval > 1 ? "s" : ""}</b><small>Tests et résultats</small></span></button>
        <button type="button" data-vue="documents" class="orange"><i>📄</i><span><b>${manquants} document${manquants > 1 ? "s" : ""}</b><small>À rendre</small></span></button>
      </div>

      <div class="ec-tableau-principal">
        <section class="ec-carte ec-prochain-cours">
          <div class="ec-carte-tete"><div><h3>Prochain cours</h3><small>${choisi ? ecTexte(libelleJour(JOURS_SEMAINE[choisi.jour])) : "Programmation"}</small></div><small>${total ? `${numero} / ${total} séances` : "Cycle à compléter"}</small></div>
          <div class="ec-semaine">${cours.length ? cours.slice(0, 2).map(carteCours).join("")
            : `<div class="ec-cours vide"><span class="ec-cours-jour">📅 Cours</span><b>Aucun cours programmé</b>
                <small>Renseignez l’activité de la période dans PROGRAMMATION.</small></div>`}</div>
          <button type="button" class="ec-progression" data-vue="cours">
            <span><b>Progression du cycle</b><small>${total ? `${ecPluriel(numero, "séance")} sur ${total}` : (cycle ? "Cycle sans séance" : "Aucun cycle")}</small></span>
            <span class="ec-barre"><i style="width:${Math.round(part * 100)}%"></i></span><strong>${Math.round(part * 100)} %</strong>
          </button>
        </section>

        <section class="ec-carte ec-actions-rapides">
          <div class="ec-carte-tete"><div><h3>Actions rapides</h3><small>Tout ce qui concerne cette classe</small></div></div>
          <button type="button" id="ecPreparerSeance" class="ec-action-seance${preparation ? " actif" : ""}"><i>▶</i><span><b>${preparation ? "Séance en cours" : "Commencer la séance"}</b><small>${preparation ? `${nbPresentsSeance} présents · ${nbIndisponiblesSeance} écartés des outils` : "Choisir présents, dispensés et absents"}</small></span><strong>›</strong></button>
          <button type="button" data-vue="suivi"><i>📊</i><span><b>Suivi de classe</b><small>Chewing-gum, tenue, matériel, téléphone…</small></span><strong>›</strong></button>
          <button type="button" data-vue="evaluations"><i>📝</i><span><b>Évaluations et tests</b><small>Créer, reprendre ou consulter</small></span><strong>›</strong></button>
          <button type="button" data-vue="documents"><i>📁</i><span><b>Documents</b><small>Donnés, rendus et manquants</small></span><strong>›</strong></button>
          <button type="button" data-vue="groupes"><i>👥</i><span><b>Groupes</b><small>Compositions classées par date et activité</small></span><strong>›</strong></button>
          ${preparation ? `<button type="button" id="ecTerminerSeance" class="ec-terminer-seance"><i>■</i><span><b>Terminer la séance</b><small>Rétablir l'effectif complet</small></span><strong>›</strong></button>` : ""}
        </section>
      </div>

      <section class="ec-carte">
        <div class="ec-carte-tete"><h3>Bloc-notes</h3>
          <button type="button" class="ec-plus-rond" id="ajoutNote" aria-label="Ajouter une note">+</button></div>
        ${notesClasse.length === 0
          ? `<p class="ec-vide">Aucune note · cliquez sur + pour en ajouter</p>`
          : notes.map(n => `<button type="button" class="ec-note" data-ec-note="${ecTexte(n.id)}">
              <i>✎</i><span>${ecTexte(n.content)}</span><small>${ecDateCourte(n.created_at)}</small></button>`).join("")}
        ${notesClasse.length > 2 ? `<button type="button" class="ec-lien" id="ecToutesNotes">${ecToutesLesNotes ? "Réduire" : `Voir les ${notesClasse.length} notes`}</button>` : ""}
        ${notesClasse.length ? `<p class="ec-aide">Clic : modifier · appui prolongé : supprimer</p>` : ""}
      </section>
    </div>
  </section>`;

  // Une classe est toujours ouverte : la fleche et le titre du bandeau n'ont plus a "revenir"
  // nulle part, ils ouvrent la liste des classes pour en choisir une autre - comme dans
  // l'application, ou le bandeau porte deja ce role. Bandeau plein ecran : c'etait la carte du
  // site (bordure, marge, coin arrondi) qui laissait un liseret vide de chaque cote.
  // Le tableau de bord et tous ses sous-ecrans partagent maintenant les memes bulles blanches.
  const ouvrirChoixClasse = () => { if (typeof toggleClasseAccordeon === "function") toggleClasseAccordeon(); };
  panel.querySelector("[data-ec-retour]").onclick = ouvrirChoixClasse;
  const titre = panel.querySelector(".ec-bandeau-titre");
  if (titre) {
    titre.style.cursor = "pointer";
    titre.onclick = ouvrirChoixClasse;
    titre.querySelector("h2")?.insertAdjacentHTML("beforeend", ` <span aria-hidden="true" style="font-size:14px">▾</span>`);
  }
  panel.querySelector('[data-classe-action="schedule"]').onclick = () => openClassSchedule(row, label);
  panel.querySelector('[data-classe-action="edit"]').onclick = () => openEditImport(row);
  panel.querySelector("#ecSyncRond")?.addEventListener("click", () => {
    if (typeof synchroniserClasses === "function") synchroniserClasses();
  });
  panel.querySelectorAll("[data-vue]").forEach(b => b.onclick = () => ecAller(b.dataset.vue));
  document.getElementById("ecPreparerSeance")?.addEventListener("click", ouvrirPreparationSeance);
  document.getElementById("ecTerminerSeance")?.addEventListener("click", terminerPreparationSeance);
  panel.querySelectorAll("[data-ec-creneau]").forEach(b => b.onclick = () => {
    ecCreneauChoisi = b.dataset.ecCreneau;
    // L'ecran Cours s'ouvrira sur le jour de ce creneau, et sur son cycle.
    const c = cours.find(x => x.creneau.id === ecCreneauChoisi);
    if (c) dashboardJour = JOURS_SEMAINE[c.jour];
    dashboardSeanceManuelle = null;
    renderClassDashboard();
  });
  document.getElementById("ajoutNote").onclick = () => ajouterNoteClasse();
  document.getElementById("ecToutesNotes")?.addEventListener("click", () => { ecToutesLesNotes = !ecToutesLesNotes; renderClassDashboard(); });
  panel.querySelectorAll("[data-ec-note]").forEach(b => {
    const note = notesClasse.find(n => n.id === b.dataset.ecNote);
    b.onclick = () => modifierNoteClasse(note);
    ecAppuiLong(b, () => supprimerNoteClasse(note.id));
  });
}

// ---- Suivi permanent de la classe ------------------------------------------------------

/**
 * Les colonnes du suivi de classe : en continu sur toute l'année, sans tenir compte des périodes
 * ni des cycles. Seulement les jours de cours de la classe, depuis la rentrée jusqu'à aujourd'hui,
 * sauf les jours sans cours du calendrier établissement : vacances scolaires, jours fériés et
 * dates saisies en « Vacances ». Une date déjà renseignée reste toujours affichée.
 */
let ecCalendrierSuivi = null;   // événements du calendrier établissement, lus une fois
let ecCalendrierSuiviDemande = false;

function ecChargerCalendrierSuivi(redessiner) {
  if (ecCalendrierSuiviDemande) return;
  ecCalendrierSuiviDemande = true;
  const fusion = lignes => (globalThis.EpsLvhCalendar ? EpsLvhCalendar.merge(lignes) : lignes);
  if (typeof calendarEvents !== "undefined" && calendarEvents.length) { ecCalendrierSuivi = calendarEvents; return; }
  ecCalendrierSuivi = fusion([]);
  if (typeof lireTable !== "function") return;
  lireTable("institution_calendar_events", "institution_calendar_events?deleted=eq.false&select=*", { ou: e => !e.deleted })
    .then(lignes => { ecCalendrierSuivi = fusion(lignes || []); redessiner?.(); })
    .catch(() => { ecCalendrierSuiviDemande = false; });
}

const EC_FIXES_AVEC_COURS = /rentree des eleves|fin des cours|fin du calendrier/;
function ecJourSansCoursSuivi(iso) {
  if (typeof calEnVacances === "function" && calEnVacances(iso)) return true;
  const fixe = typeof CAL_FIXES !== "undefined" ? CAL_FIXES[iso] : null;
  if (fixe && !EC_FIXES_AVEC_COURS.test(String(fixe[0]).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase())) return true;
  return (ecCalendrierSuivi || []).some(e => !e.deleted && e.kind === "VACANCES"
    && normaliserDateSuiviClasse(new Date(Number(e.start_date_epoch_millis))) <= iso
    && normaliserDateSuiviClasse(new Date(Number(e.end_date_epoch_millis || e.start_date_epoch_millis))) >= iso);
}

function ecJoursDeCoursSuivi() {
  const jours = new Set(dashboardSlots.map(c => JOURS_SEMAINE.indexOf(String(c.day_of_week || "").toUpperCase())).filter(i => i >= 0));
  const periodes = typeof PERIODES_STANDARD !== "undefined" ? PERIODES_STANDARD : [];
  if (!jours.size || !periodes.length) return [];
  const aujourdhui = dateLocaleSeance();
  const fin = periodes[periodes.length - 1].end;
  const dates = [];
  const curseur = new Date(periodes[0].start + "T12:00:00");
  for (let iso = periodes[0].start; iso <= aujourdhui && iso <= fin; curseur.setDate(curseur.getDate() + 1), iso = normaliserDateSuiviClasse(curseur)) {
    if (jours.has(curseur.getDay()) && !ecJourSansCoursSuivi(iso)) dates.push(iso);
  }
  return dates;
}

/** La colonne mise en avant : aujourd'hui s'il y a cours, sinon le dernier cours passé. */
function ecDateCibleSuivi() {
  const dates = ecJoursDeCoursSuivi();
  return dates[dates.length - 1] || dateLocaleSeance();
}

function ecDatesSuiviClasse() {
  const datesEnregistrees = EpsClassFollowupRules.observations(suiviClasse).map(x => normaliserDateSuiviClasse(x.date));
  return [...new Set([...ecJoursDeCoursSuivi(), ...datesEnregistrees].filter(Boolean))].sort();
}

function ecLibelleDateSuivi(iso) {
  const d = new Date(iso + "T12:00:00");
  return `<b>${d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "")}</b><small>${d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}</small>`;
}

function ecNombreMotifSuivi(studentId, motif) {
  return EpsClassFollowupRules.remaining(suiviClasse, studentId, motif).length;
}

function ecAlertesSuiviClasse(){return EpsClassFollowupRules.alerts(suiviClasse,ecDatesSuiviClasse());}
function ecEtatObservationSuivi(observation,alertes=ecAlertesSuiviClasse()){
  if(alertes.some(a=>a.studentId===String(observation.studentId)&&a.flaggedIds.includes(String(observation.id))))return 'À traiter';
  const motifs=observation.motifs.filter(m=>m!=='REGLES');
  return motifs.length&&motifs.every(m=>EpsClassFollowupRules.handled(suiviClasse,observation.studentId,m).has(String(observation.id)))?'Traité':'';
}

function ecOuvrirChoixSuivi(eleve, date) {
  const existante = suiviClasse.find(x => x.type !== 'traitement' && String(x.studentId) === String(eleve.id) && x.date === date);
  const avant = [...(existante?.motifs || [])];
  let voile = document.getElementById("ecDialogue");
  if (!voile) { voile = document.createElement("div"); voile.id = "ecDialogue"; voile.className = "searchOverlay"; document.body.appendChild(voile); }
  voile.innerHTML = `<div class="searchSheet ec-dialogue ec-suivi-dialogue" role="dialog" aria-modal="true">
    <header class="ec-actions-tete"><div><h3>${ecTexte(ecNomEleve(eleve))}</h3><small>Séance du ${ecTexte(ecJour(date))}</small></div><button type="button" class="ec-fermer-rond" id="ecSuiviFermer">×</button></header>
    <p class="ec-aide">Cochez ce qui a été observé pendant cette séance. Décochez tout pour effacer cette case.</p>
    <div class="ec-suivi-choix">${Object.entries(EC_SUIVI_MOTIFS).filter(([id]) => id !== 'REGLES' || String(eleve.sex || '').toUpperCase().startsWith('F') || avant.includes(id)).map(([id, libelle]) => {
      const nombre = id === 'REGLES' ? 0 : ecNombreMotifSuivi(eleve.id, id);
      return `<label><input type="checkbox" value="${id}"${avant.includes(id) ? " checked" : ""}><span><b>${ecTexte(libelle)}</b>${nombre ? `<small>${nombre} observation(s) non traitée(s)</small>` : ""}</span></label>`;
    }).join("")}</div>
    <div class="ec-dialogue-actions"><button type="button" class="secondary" id="ecSuiviAnnuler">Annuler</button><button type="button" id="ecSuiviValider">Valider</button></div>
    <div class="error" role="alert" id="ecSuiviErreur"></div></div>`;
  voile.classList.add("open");
  const fermer = () => { voile.classList.remove("open"); voile.innerHTML = ""; };
  document.getElementById("ecSuiviFermer").onclick = fermer;
  document.getElementById("ecSuiviAnnuler").onclick = fermer;
  voile.onclick = e => { if (e.target === voile) fermer(); };
  document.getElementById("ecSuiviValider").onclick = async e => {
    const bouton = e.currentTarget;
    const motifs = [...voile.querySelectorAll('.ec-suivi-choix input:checked')].map(x => x.value);
    const ajoutes = motifs.filter(m => !avant.includes(m));
    bouton.disabled = true;
    try {
      await enregistrerCelluleSuiviClasse(eleve.id, date, motifs);
      const repetitions=ecAlertesSuiviClasse().filter(a=>a.studentId===String(eleve.id)&&ajoutes.includes(a.motif)).map(a=>a.motif);
      fermer();
      renderClassDashboard();
      if (repetitions.length) ecAfficherAlerteSuivi(eleve, repetitions);
    } catch (erreur) {
      bouton.disabled = false;
      document.getElementById("ecSuiviErreur").textContent = erreur.message || "Enregistrement impossible.";
    }
  };
}

function ecAfficherAlerteSuivi(eleve, motifs) {
  let voile = document.getElementById("ecDialogue");
  if (!voile) { voile = document.createElement("div"); voile.id = "ecDialogue"; voile.className = "searchOverlay"; document.body.appendChild(voile); }
  const details = motifs.map(id => {
    return `<li><b>${ecTexte(EC_SUIVI_MOTIFS[id] || id)}</b> · deux séances consécutives <button type="button" data-ec-traiter-motif="${ecTexte(id)}">Traiter</button></li>`;
  }).join("");
  voile.innerHTML = `<div class="searchSheet ec-dialogue ec-suivi-alerte" role="alertdialog" aria-modal="true"><i>!</i><h3>Alerte à traiter</h3><p>${ecTexte(ecNomEleve(eleve))} : même motif pendant deux séances consécutives.</p><ul>${details}</ul><button type="button" id="ecSuiviAlerteOk">Plus tard</button></div>`;
  voile.classList.add("open");
  const fermer = () => { voile.classList.remove("open"); voile.innerHTML = ""; };
  document.getElementById("ecSuiviAlerteOk").onclick = fermer;
  voile.querySelectorAll('[data-ec-traiter-motif]').forEach(b=>b.onclick=()=>ecTraiterAlerteSuivi(eleve,b.dataset.ecTraiterMotif));
  voile.onclick = e => { if (e.target === voile) fermer(); };
}

function ecTraiterAlerteSuivi(eleve,motif){
  const alerte=ecAlertesSuiviClasse().find(a=>a.studentId===String(eleve.id)&&a.motif===motif);
  if(!alerte)return;
  const owner=session?.user_id,classId=dashboardClass.row.id;
  let voile=document.getElementById('ecDialogue');if(!voile){voile=document.createElement('div');voile.id='ecDialogue';voile.className='searchOverlay';document.body.append(voile);}
  voile.innerHTML=`<div class="searchSheet ec-dialogue" role="dialog" aria-modal="true" aria-labelledby="ecTraitementTitre"><h3 id="ecTraitementTitre">Traiter l’alerte</h3><p><b>${ecTexte(ecNomEleve(eleve))} · ${ecTexte(EC_SUIVI_MOTIFS[motif])}</b></p><p>Les observations restent conservées. Seul le compteur de ce motif repart à zéro.</p><label for="ecTraitementAction">Action menée (facultatif)</label><textarea id="ecTraitementAction" maxlength="500" rows="3" placeholder="Ex. : rappel fait à l’élève…"></textarea><div class="ec-dialogue-actions"><button type="button" class="secondary" id="ecTraitementAnnuler">Annuler</button><button type="button" id="ecTraitementValider">Marquer comme traité</button></div><p role="status" id="ecTraitementErreur"></p></div>`;
  voile.classList.add('open');
  const fermer=()=>{voile.classList.remove('open');voile.innerHTML='';};
  document.getElementById('ecTraitementAnnuler').onclick=fermer;voile.onclick=e=>{if(e.target===voile)fermer();};
  document.getElementById('ecTraitementValider').onclick=async()=>{
    if(session?.user_id!==owner||dashboardClass?.row?.id!==classId){document.getElementById('ecTraitementErreur').textContent='La classe ou le compte a changé. Fermez cette fenêtre.';return;}
    const action=document.getElementById('ecTraitementAction').value;voile.querySelectorAll('button,textarea').forEach(e=>e.disabled=true);voile.onclick=null;
    try{await enregistrerTraitementSuiviClasse(eleve.id,motif,alerte.observationIds,action);fermer();renderClassDashboard();}
    catch(e){if(session?.user_id===owner&&dashboardClass?.row?.id===classId){document.getElementById('ecTraitementErreur').textContent=e.message;voile.querySelectorAll('button,textarea').forEach(e=>e.disabled=false);}}
  };
}

function ecDessinerSuiviClasse(panel) {
  ecChargerCalendrierSuivi(() => { if (panel.isConnected && panel.querySelector('.ec-suivi-table')) ecDessinerSuiviClasse(panel); });
  const dates = ecDatesSuiviClasse();
  const dateCible = ecDateCibleSuivi();
  const eleves = [...dashboardStudents].sort((a, b) => ecNomEleve(a).localeCompare(ecNomEleve(b), "fr"));
  const alertes=ecAlertesSuiviClasse();
  const traitements=suiviClasse.filter(x=>x.type==='traitement'&&!x.deleted).sort((a,b)=>String(b.traiteLe).localeCompare(String(a.traiteLe)));
  panel.innerHTML = `<section class="ec-ecran">${ecBandeau(`${dashboardClass.label} · Suivi de classe`, { sous: "Un tableau permanent, séance après séance" })}<div class="ec-corps">
    <div class="ec-suivi-legende"><span>Cliquez sur une case pour saisir une observation.</span><b>${alertes.length} alerte${alertes.length > 1 ? 's' : ''} à traiter</b></div>
    ${alertes.length?`<section class="ec-suivi-alertes" aria-label="Alertes à traiter">${alertes.map((a,i)=>`<div><span><b>${ecTexte(ecNomEleve(ecEleve(a.studentId)||{first_name:'Élève'}))}</b><small>${ecTexte(EC_SUIVI_MOTIFS[a.motif]||a.motif)} · deux séances consécutives</small></span><button type="button" data-ec-traiter-alerte="${i}">Traiter</button></div>`).join('')}</section>`:''}
    <div class="ec-suivi-table-wrap"><table class="ec-suivi-table"><thead><tr><th>Élèves</th>${dates.map(d => `<th class="${d === dateCible ? "aujourdhui" : ""}">${ecLibelleDateSuivi(d)}</th>`).join("")}</tr></thead><tbody>${eleves.map(e => `<tr><th><button type="button" data-ec-dossier-suivi="${ecTexte(e.id)}">${ecTexte(ecNomEleve(e))}</button></th>${dates.map(date => {
      const cellule = suiviClasse.find(x => x.type !== 'traitement' && String(x.studentId) === String(e.id) && x.date === date);
      const motifs = cellule?.motifs || [];
      const repetee = cellule&&alertes.some(a=>a.flaggedIds.includes(String(cellule.id)));
      const traitee = cellule&&ecEtatObservationSuivi(cellule,alertes)==='Traité';
      return `<td><button type="button" class="ec-suivi-cellule${motifs.length ? " remplie" : ""}${repetee ? " repetee" : ""}${traitee?' traitee':''}" data-ec-suivi-eleve="${ecTexte(e.id)}" data-ec-suivi-date="${date}" aria-label="Suivi de ${ecTexte(ecNomEleve(e))} le ${date}${traitee?' · traité':''}">${motifs.length ? `<b>${motifs.length}</b><small>${motifs.map(m => ecTexte(EC_SUIVI_MOTIFS[m] || m)).join(" · ")}</small>${repetee ? '<i>!</i>' : ''}${traitee?'<small>Traité ✓</small>':''}` : '<span>+</span>'}</button></td>`;
    }).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="ec-aide">Deux séances consécutives avec le même motif déclenchent une alerte à traiter. « Règles » reste hors de ce compteur : sa saisie est limitée à 10 jours calendaires consécutifs renseignés.</p>
    ${traitements.length?`<details class="ec-suivi-historique"><summary>Historique des traitements · ${traitements.length}</summary>${traitements.map(t=>`<article><b>${ecTexte(ecNomEleve(ecEleve(t.studentId)||{first_name:'Élève'}))} · ${ecTexte(EC_SUIVI_MOTIFS[t.motif]||t.motif)}</b><small>Traité le ${ecTexte(new Date(t.traiteLe).toLocaleString('fr-FR'))} · compteur remis à zéro</small>${t.action?`<p>${ecTexte(t.action)}</p>`:''}</article>`).join('')}</details>`:''}
  </div></section>`;
  panel.querySelector("[data-ec-retour]").onclick = () => ecAller("bord");
  panel.querySelectorAll('[data-ec-traiter-alerte]').forEach(b=>b.onclick=()=>{const a=alertes[Number(b.dataset.ecTraiterAlerte)],eleve=ecEleve(a.studentId);if(eleve)ecTraiterAlerteSuivi(eleve,a.motif);});
  panel.querySelectorAll("[data-ec-dossier-suivi]").forEach(b => b.onclick = () => ouvrirDossierEleve(b.dataset.ecDossierSuivi));
  panel.querySelectorAll("[data-ec-suivi-eleve]").forEach(b => b.onclick = () => {
    const eleve = dashboardStudents.find(e => String(e.id) === String(b.dataset.ecSuiviEleve));
    if (eleve) ecOuvrirChoixSuivi(eleve, b.dataset.ecSuiviDate);
  });
  const courante = panel.querySelector(".ec-suivi-table th.aujourdhui");
  if (courante) courante.scrollIntoView({ inline: "center", block: "nearest" });
}

async function modifierNoteClasse(note) {
  if (!note) return;
  const texte = await ecDemanderTexte({ titre: "Modifier la note", etiquette: "Note", valeur: note.content, multiligne: true });
  if (!texte || texte === note.content) return;
  const maintenant = new Date().toISOString();
  try {
    await apiFetch(`${SUPABASE_URL}/rest/v1/class_notes?id=eq.${note.id}`,
      { method: "PATCH", body: JSON.stringify({ content: texte, updated_at: maintenant }) });
  } catch (e) { EpsDialog.alert(e.message); return; }
  note.content = texte; note.updated_at = maintenant;
  renderClassDashboard();
}

async function ecOuvrirEquipe(equipe) {
  if (!equipe) return;
  const hote = hoteDetail();
  hote.innerHTML = `<div class="ec-feuille"><p class="muted">Chargement de la composition…</p></div>`;
  ouvrirDetailClasse();
  let membres = [];
  try {
    membres = await ecLire("saved_team_members", `saved_team_id=eq.${equipe.id}&order=team_index.asc`, m => m.saved_team_id === equipe.id);
  } catch { membres = []; }
  const groupes = [];
  membres.forEach(m => { (groupes[Number(m.team_index) || 0] ??= []).push(m); });
  const { cycle } = ecCoursRetenu();
  hote.innerHTML = `<div class="ec-feuille">
    <h3>${ecTexte(equipe.name)}</h3>
    <p class="muted">${ecDateCourte(equipe.created_at)} · ${ecPluriel(groupes.filter(Boolean).length, "équipe")}</p>
    ${membres.length ? groupes.map((g, i) => g ? `<div class="ec-groupe"><b>Équipe ${i + 1}</b>${
      g.map(m => `<span>${ecTexte(ecNomEleve(ecEleve(m.student_id)))}</span>`).join("")}</div>` : "").join("")
      : `<p class="ec-vide">Cette composition ne contient aucun élève.</p>`}
    <p class="ec-aide">Les évaluations créées avec cette composition sont rangées dans Évaluations / Tests.</p>
    <div class="ec-dialogue-actions">
      <button type="button" class="danger" id="ecSupprimerEquipe">Supprimer</button>
      <button type="button" class="secondary" id="ecModifierGroupes">Modifier les groupes</button>
      <button type="button" id="ecEvaluerEquipe"${membres.length ? "" : " disabled"}>Créer une évaluation</button>
      <button type="button" class="secondary" id="ecFermerEquipe">Fermer</button>
    </div></div>`;
  document.getElementById("ecFermerEquipe").onclick = () => fermerDetailClasse();
  document.getElementById("ecSupprimerEquipe").onclick = () => ecSupprimerEquipe(equipe);
  document.getElementById("ecModifierGroupes").onclick = () => ecModifierGroupes(equipe, membres);
  document.getElementById("ecEvaluerEquipe").onclick = () => TeamEvaluation.editor(hote, {...equipe, period_number:dashboardPeriod}, groupes.map(g => (g || []).map(m => ecEleve(m.student_id) || { id:m.student_id, first_name:"Élève" })), null, () => ecOuvrirEquipe(equipe));
}

/**
 * Ecrit une ligne, dans la copie hors connexion quand la table y est suivie, sinon en direct :
 * la meme regle que les grilles creees depuis la classe.
 */
async function ecEnregistrer(table, ligne) {
  const suivie = typeof TABLES_HORS_CONNEXION !== "undefined" && TABLES_HORS_CONNEXION.includes(table);
  if (suivie && typeof modeHorsConnexion !== "undefined" && modeHorsConnexion) {
    await modeHorsConnexion.enregistrer(table, ligne.id, ligne);
    return;
  }
  const res = await apiFetch(`${SUPABASE_URL}/rest/v1/${table}`, { method: "POST", body: JSON.stringify(ligne) });
  if (res && res.ok === false) throw new Error(`Enregistrement refusé (${table}).`);
}

/**
 * Deplacer des eleves d'une equipe a l'autre, en ajouter ou en retirer.
 *
 * On modifie les lignes existantes plutot que de tout recreer : l'effacement doit voyager
 * jusqu'a l'application, et une evaluation d'equipe deja faite garde ses eleves.
 */
function ecModifierGroupes(equipe, membres) {
  const hote = hoteDetail();
  const choix = new Map(membres.map(m => [m.student_id, Number(m.team_index) || 0]));
  let nombre = Math.max(2, ...membres.map(m => (Number(m.team_index) || 0) + 1));
  const eleves = [...dashboardStudents].sort((a, b) => ecNomEleve(a).localeCompare(ecNomEleve(b), "fr"));
  const dessiner = () => {
    hote.innerHTML = `<div class="ec-feuille">
      <h3>Modifier les groupes · ${ecTexte(equipe.name)}</h3>
      <p class="muted">Choisissez l’équipe de chaque élève. « Aucune » le retire de la composition.</p>
      <div class="ec-repartition">${Array.from({ length: nombre }, (_, i) =>
        `<span class="ec-puce">Équipe ${i + 1} · ${[...choix.values()].filter(v => v === i).length}</span>`).join("")}</div>
      <div class="ec-liste">${eleves.map(e => `<label class="ec-ligne-groupe"><span>${ecTexte(ecNomEleve(e))}</span>
        <select data-ec-groupe="${ecTexte(e.id)}">
          <option value="">Aucune</option>
          ${Array.from({ length: nombre }, (_, i) => `<option value="${i}"${choix.get(e.id) === i ? " selected" : ""}>Équipe ${i + 1}</option>`).join("")}
        </select></label>`).join("")}</div>
      <div class="ec-dialogue-actions">
        <button type="button" class="secondary" id="ecAjouterGroupe">+ Ajouter une équipe</button>
        <button type="button" class="secondary" id="ecAnnulerGroupes">Annuler</button>
        <button type="button" id="ecEnregistrerGroupes">Enregistrer</button>
      </div></div>`;
    hote.querySelectorAll("[data-ec-groupe]").forEach(s => s.onchange = () => {
      if (s.value === "") choix.delete(s.dataset.ecGroupe); else choix.set(s.dataset.ecGroupe, Number(s.value));
      dessiner();
    });
    document.getElementById("ecAjouterGroupe").onclick = () => { nombre++; dessiner(); };
    document.getElementById("ecAnnulerGroupes").onclick = () => ecOuvrirEquipe(equipe);
    document.getElementById("ecEnregistrerGroupes").onclick = async bouton => {
      bouton.target.disabled = true;
      const maintenant = new Date().toISOString();
      try {
        for (const e of eleves) {
          const ligne = membres.find(m => m.student_id === e.id);
          const voulu = choix.has(e.id) ? choix.get(e.id) : null;
          if (ligne && voulu === null) {
            await apiFetch(`${SUPABASE_URL}/rest/v1/saved_team_members?id=eq.${ligne.id}`,
              { method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: maintenant }) });
          } else if (ligne && voulu !== (Number(ligne.team_index) || 0)) {
            await apiFetch(`${SUPABASE_URL}/rest/v1/saved_team_members?id=eq.${ligne.id}`,
              { method: "PATCH", body: JSON.stringify({ team_index: voulu, updated_at: maintenant }) });
          } else if (!ligne && voulu !== null) {
            await ecEnregistrer("saved_team_members", { id: crypto.randomUUID(), user_id: session.user_id,
              saved_team_id: equipe.id, student_id: e.id, team_index: voulu, updated_at: maintenant, deleted: false });
          }
        }
        await apiFetch(`${SUPABASE_URL}/rest/v1/saved_teams?id=eq.${equipe.id}`,
          { method: "PATCH", body: JSON.stringify({ updated_at: maintenant }) });
      } catch (err) {
        EpsDialog.alert(err.message || "Les groupes n’ont pas été enregistrés.");
        bouton.target.disabled = false;
        return;
      }
      ecOuvrirEquipe(equipe);
    };
  };
  dessiner();
}

/**
 * Evaluer une composition d'equipes : une note par groupe et par critere, reportee sur chacun de
 * ses eleves dans une grille ordinaire du cycle (TeamEvaluationScreen.kt). Des groupes peuvent
 * etre associes le temps de l'evaluation, sans toucher a la composition enregistree.
 */
function ecEvaluerEquipe(equipe, membres, cycle) {
  if (!cycle) return;
  const hote = hoteDetail();
  const sources = new Map();
  membres.forEach(m => { const i = Number(m.team_index) || 0; if (!sources.has(i)) sources.set(i, []); sources.get(i).push(m); });
  const indices = [...sources.keys()].sort((a, b) => a - b);
  const etat = { titre: `Évaluation · ${equipe.name}`, criteres: [{ label: "Technique", max: "8" }],
    associer: false, choisis: new Set(), associations: [], notes: {} };
  const groupesEvalues = () => {
    if (!etat.associer) return indices.map(i => [i]);
    const utilises = new Set(etat.associations.flat());
    return [...etat.associations, ...indices.filter(i => !utilises.has(i)).map(i => [i])];
  };
  const prenoms = liste => liste.flatMap(i => sources.get(i) || []).map(m => ecEleve(m.student_id)?.first_name || "Élève").join(" · ");
  // Relire ce qui est saisi avant de redessiner : sinon ajouter un critere effacerait les notes.
  const relire = () => {
    const titre = document.getElementById("ecEqTitre");
    if (titre) etat.titre = titre.value;
    hote.querySelectorAll("[data-ec-crit-label]").forEach(c => { etat.criteres[+c.dataset.ecCritLabel].label = c.value; });
    hote.querySelectorAll("[data-ec-crit-max]").forEach(c => { etat.criteres[+c.dataset.ecCritMax].max = c.value; });
    hote.querySelectorAll("[data-ec-note-groupe]").forEach(c => { etat.notes[c.dataset.ecNoteGroupe] = c.value; });
  };
  const dessiner = (erreur = "") => {
    const groupes = groupesEvalues();
    const utilises = new Set(etat.associations.flat());
    const maximum = etat.criteres.reduce((t, c) => t + (parseInt(c.max, 10) || 0), 0);
    hote.innerHTML = `<div class="ec-feuille ec-eval-equipe">
      <h3>Évaluation d’équipe</h3>
      <p class="muted">${ecTexte(cycle.apsa_name)} · enregistrée dans Évaluations / Tests comme évaluation ponctuelle</p>
      <label for="ecEqTitre">Nom de l’évaluation</label><input id="ecEqTitre" value="${ecTexte(etat.titre)}">
      <section class="ec-eq-bloc violet"><b>Organisation</b>
        ${ecPastilles("ec-eq-mode", [["origine", "Groupes d’origine"], ["associer", "Associer"]], etat.associer ? "associer" : "origine")}
        ${etat.associer ? `<small>Les associations ne modifient jamais les groupes enregistrés.</small>
          ${indices.map(i => `<label class="ec-ligne-groupe${utilises.has(i) ? " pris" : ""}"><span><b>Groupe ${i + 1}</b> · ${ecTexte(prenoms([i]))}</span>
            <input type="checkbox" data-ec-choix="${i}"${etat.choisis.has(i) ? " checked" : ""}${utilises.has(i) ? " disabled" : ""}></label>`).join("")}
          <button type="button" id="ecEqAssocier"${etat.choisis.size >= 2 ? "" : " disabled"}>Créer l’association</button>
          ${etat.associations.map((a, n) => `<div class="ec-ligne-groupe"><b>Association ${n + 1} · ${a.map(i => `G${i + 1}`).join(" + ")}</b>
            <button type="button" class="secondary" data-ec-defaire="${n}">Défaire</button></div>`).join("")}` : ""}
      </section>
      <section class="ec-eq-bloc"><b>Critères et barèmes</b>
        ${etat.criteres.map((c, i) => `<div class="ec-eq-critere">
          <input data-ec-crit-label="${i}" value="${ecTexte(c.label)}" placeholder="Critère" aria-label="Critère ${i + 1}">
          <input data-ec-crit-max="${i}" value="${ecTexte(c.max)}" inputmode="numeric" placeholder="Sur" aria-label="Barème du critère ${i + 1}">
        </div>`).join("")}
        <button type="button" class="secondary" id="ecEqCritere">+ Ajouter un critère</button>
      </section>
      ${groupes.map((g, n) => {
        const cle = g.join("+");
        const total = etat.criteres.reduce((t, _, i) => t + (parseFloat(String(etat.notes[`${cle}|${i}`] || "").replace(",", ".")) || 0), 0);
        return `<section class="ec-eq-bloc blanc"><b>${g.length === 1 ? `Groupe ${g[0] + 1}` : `Association · ${g.map(i => `G${i + 1}`).join(" + ")}`}</b>
          <small>${ecTexte(prenoms(g))}</small>
          ${etat.criteres.map((c, i) => `<label class="ec-eq-note">${ecTexte(c.label || "Critère")} / ${ecTexte(c.max)}
            <input data-ec-note-groupe="${cle}|${i}" value="${ecTexte(etat.notes[`${cle}|${i}`] || "")}" inputmode="decimal"></label>`).join("")}
          <strong>Total : ${ecNombre(total)} / ${maximum}</strong></section>`;
      }).join("")}
      ${erreur ? `<div class="error">${ecTexte(erreur)}</div>` : ""}
      <div class="ec-dialogue-actions">
        <button type="button" class="secondary" id="ecEqAnnuler">Annuler</button>
        <button type="button" id="ecEqEnregistrer">Enregistrer dans Évaluations / Tests</button>
      </div></div>`;

    hote.querySelectorAll("[data-ec-eq-mode]").forEach(b => b.onclick = () => {
      relire(); etat.associer = b.dataset.ecEqMode === "associer"; etat.choisis.clear(); dessiner();
    });
    hote.querySelectorAll("[data-ec-choix]").forEach(c => c.onchange = () => {
      relire(); const i = +c.dataset.ecChoix; c.checked ? etat.choisis.add(i) : etat.choisis.delete(i); dessiner();
    });
    document.getElementById("ecEqAssocier")?.addEventListener("click", () => {
      relire(); etat.associations.push([...etat.choisis].sort((a, b) => a - b)); etat.choisis.clear(); dessiner();
    });
    hote.querySelectorAll("[data-ec-defaire]").forEach(b => b.onclick = () => {
      relire(); etat.associations.splice(+b.dataset.ecDefaire, 1); dessiner();
    });
    document.getElementById("ecEqCritere").onclick = () => { relire(); etat.criteres.push({ label: "", max: "" }); dessiner(); };
    hote.querySelectorAll("[data-ec-note-groupe]").forEach(c => c.onchange = () => { relire(); dessiner(); });
    document.getElementById("ecEqAnnuler").onclick = () => ecOuvrirEquipe(equipe);
    document.getElementById("ecEqEnregistrer").onclick = () => { relire(); enregistrer(); };
  };

  const enregistrer = async () => {
    const criteres = etat.criteres.map(c => ({ label: c.label.trim(), max: parseInt(c.max, 10) }));
    if (!etat.titre.trim() || criteres.some(c => !c.label || !(c.max > 0))) {
      dessiner("Complétez le nom, les critères et les barèmes.");
      return;
    }
    for (const [cle, valeur] of Object.entries(etat.notes)) {
      const n = parseFloat(String(valeur).replace(",", "."));
      const max = criteres[+cle.split("|")[1]]?.max;
      if (String(valeur).trim() && (!Number.isFinite(n) || n < 0 || n > max)) {
        dessiner(`Une note dépasse son barème ou n’est pas un nombre (${valeur}).`);
        return;
      }
    }
    const bouton = document.getElementById("ecEqEnregistrer");
    bouton.disabled = true; bouton.textContent = "Enregistrement…";
    const maintenant = new Date().toISOString();
    const evaluationId = crypto.randomUUID();
    try {
      await ecEnregistrer("evaluations", { id: evaluationId, user_id: session.user_id, cycle_id: cycle.id, type: "PONCTUELLE",
        label: etat.titre.trim(), date_epoch_millis: Date.now(), updated_at: maintenant, deleted: false });
      const lignesCriteres = criteres.map((c, i) => ({ id: crypto.randomUUID(), user_id: session.user_id, evaluation_id: evaluationId,
        label: c.label, max_points: c.max, order_index: i, updated_at: maintenant, deleted: false }));
      for (const c of lignesCriteres) await ecEnregistrer("evaluation_criteria", c);
      for (const g of groupesEvalues()) {
        const cle = g.join("+");
        const eleves = [...new Set(g.flatMap(i => sources.get(i) || []).map(m => m.student_id))];
        for (let i = 0; i < lignesCriteres.length; i++) {
          const valeur = parseFloat(String(etat.notes[`${cle}|${i}`] || "").replace(",", "."));
          if (!Number.isFinite(valeur)) continue;   // une case vide n'est pas un zero
          for (const eleve of eleves) {
            await ecEnregistrer("evaluation_scores", { id: crypto.randomUUID(), user_id: session.user_id,
              criterion_id: lignesCriteres[i].id, student_id: eleve, points: valeur, deleted: false, updated_at: maintenant });
          }
        }
      }
    } catch (e) {
      dessiner(`Évaluation non enregistrée : ${e.message}`);
      return;
    }
    await chargerEvaluationsDuTableauDeBord();
    fermerDetailClasse();
    ecAller("evaluations");
  };
  dessiner();
}

async function ecSupprimerEquipe(equipe) {
  if (!equipe) return;
  if (!(await EpsDialog.confirm(`Supprimer « ${equipe.name} » et sa composition ? Aucun élève de la classe n’est supprimé.`))) return;
  const maintenant = new Date().toISOString();
  try {
    await apiFetch(`${SUPABASE_URL}/rest/v1/saved_team_members?saved_team_id=eq.${equipe.id}`,
      { method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: maintenant }) });
    await apiFetch(`${SUPABASE_URL}/rest/v1/saved_teams?id=eq.${equipe.id}`,
      { method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: maintenant }) });
  } catch (e) { EpsDialog.alert(e.message); return; }
  ecEquipes = ecEquipes.filter(t => t.id !== equipe.id);
  fermerDetailClasse();
  renderClassDashboard();
}

// ---- Groupes ---------------------------------------------------------------------------

function ecDessinerGroupes(panel) {
  const { label } = dashboardClass;
  const equipes = [...ecEquipes].filter(e => !e.deleted).sort((a, b) =>
    (Number(b.created_at) || Date.parse(b.created_at) || 0) - (Number(a.created_at) || Date.parse(a.created_at) || 0));
  panel.innerHTML = `<section class="ec-ecran">
    ${ecBandeau(`${label} · Groupes`, { sous: `${ecPluriel(equipes.length, "composition")} enregistrée${equipes.length > 1 ? "s" : ""}` })}
    <div class="ec-corps">
      <div class="ec-titre-liste"><h3>Groupes créés</h3><small>Classés par date et activité</small></div>
      <div class="ec-groupes-historique">${equipes.length ? equipes.map(equipe => `
        <button type="button" class="ec-groupe-date" data-ec-equipe="${ecTexte(equipe.id)}">
          <span class="ec-groupe-calendrier">📅</span><span><small>${ecTexte(ecDateLongue(equipe.created_at))}</small>
          <b>${ecTexte(equipe.name || "Groupes")}</b><em>Cliquez pour afficher la composition</em></span><strong>›</strong>
        </button>`).join("") : `<div class="ec-carte"><p class="ec-vide">Aucun groupe enregistré pour cette classe.</p></div>`}</div>
      <p class="ec-aide">Clic : afficher les groupes · appui prolongé : supprimer la composition</p>
    </div></section>`;
  panel.querySelector("[data-ec-retour]").onclick = () => ecAller("bord");
  panel.querySelectorAll("[data-ec-equipe]").forEach(b => {
    const equipe = ecEquipes.find(t => t.id === b.dataset.ecEquipe);
    b.onclick = () => ecOuvrirEquipe(equipe);
    ecAppuiLong(b, () => ecSupprimerEquipe(equipe));
  });
}

// ---- Eleves -----------------------------------------------------------------------------

const EC_NIVEAUX = ["Débutant", "Fragile", "Moyen", "Bon", "Très bon"];

/** Le niveau EPS se stocke de 1 a 5 ; d'anciennes lignes portent encore "MOYEN". */
function ecNiveau(e) {
  const v = String(e.eps_level ?? "").trim().toUpperCase();
  const n = parseInt(v, 10);
  if (n >= 1 && n <= 5) return n;
  return { DEBUTANT: 1, FRAGILE: 2, MOYEN: 3, BON: 4, TRES_BON: 5 }[v] || 3;
}

function ecDessinerEleves(panel) {
  const { label } = dashboardClass;
  const idsDispenses = new Set(dashboardDispenses.filter(d => !d.deleted && dispenseEnCours(d)).map(d => d.student_id));
  const documentsActifs = documentsClasse.filter(d => !d.archived);
  const manquantsDe = e => documentsActifs.filter(doc =>
    !rendusClasse.some(r => r.document_id === doc.id && r.student_id === e.id && r.returned && !r.deleted)).length;
  const q = ecRechercheEleves.trim().toLowerCase();
  const tries = [...dashboardStudents].sort((a, b) =>
    String(a.last_name || "").localeCompare(String(b.last_name || ""), "fr") || String(a.first_name || "").localeCompare(String(b.first_name || ""), "fr"));
  const visibles = tries.filter(e =>
    (!q || `${e.last_name} ${e.first_name}`.toLowerCase().includes(q))
    && (ecFiltreEleves === "DISPENSES" ? idsDispenses.has(e.id) : ecFiltreEleves === "DOCUMENTS" ? manquantsDe(e) > 0 : true));

  panel.innerHTML = `<section class="ec-ecran">
    ${ecBandeau(`${label} · Élèves`, { sous: `${ecPluriel(dashboardStudents.length, "élève")} dans la classe` })}
    <div class="ec-corps">
      <label class="ec-recherche">🔎<input id="ecRechercheEleves" placeholder="Rechercher un élève" value="${ecTexte(ecRechercheEleves)}" aria-label="Rechercher un élève"></label>
      ${ecPastilles("ec-filtre-eleves", [["TOUS", `Tous · ${dashboardStudents.length}`], ["DISPENSES", `Dispensés · ${idsDispenses.size}`], ["DOCUMENTS", "Documents manquants"]], ecFiltreEleves)}
      <div class="ec-titre-liste"><h3>Liste des élèves</h3><small>Classés par nom</small></div>
      <div class="ec-liste" id="ecListeEleves">${visibles.length ? visibles.map(e => {
        const dispense = idsDispenses.has(e.id), manque = manquantsDe(e);
        const etat = dispense ? "Dispensé actuellement" : manque ? `${ecPluriel(manque, "document")} manquant${manque > 1 ? "s" : ""}` : "Dossier à jour";
        const niveau = ecNiveau(e);
        const parent = e.parent_email || e.parent1_email || e.parent_1_email || "Non renseigné";
        const parent2 = e.parent2_email || e.parent_2_email || "";
        return `<div class="ec-eleve" data-ec-dossier-card="${ecTexte(e.id)}">
          <button type="button" class="ec-eleve-nom" data-ec-dossier="${ecTexte(e.id)}"><b>${ecTexte(ecNomEleve(e))}</b>
            <span class="ec-eleve-infos"><small><strong>Naissance</strong>${ecTexte(ecDateNaissance(e.birth_date_epoch_millis || e.birth_date))}</small>
            <small><strong>Sexe</strong>${ecTexte(e.sex || "Non renseigné")}</small>
            <small><strong>Mail élève</strong>${ecTexte(e.student_email || "Non renseigné")}</small>
            <small><strong>Mail parent</strong>${ecTexte(parent)}${parent2 ? `<br>${ecTexte(parent2)}` : ""}</small></span>
            <small class="ec-eleve-etat ${dispense ? "rouge" : ""}">${ecTexte(etat)}</small></button>
          <div class="ec-eleve-commandes"><select class="ec-niveau" data-ec-niveau="${ecTexte(e.id)}" aria-label="Niveau EPS de ${ecTexte(ecNomEleve(e))}">${
            EC_NIVEAUX.map((n, i) => `<option value="${i + 1}"${i + 1 === niveau ? " selected" : ""}>Niveau ${i + 1} · ${n}</option>`).join("")}</select>
            <details class="ui-actions ec-eleve-actions"><summary>Actions</summary><div class="ui-actions-menu">
              <button type="button" class="danger" data-ec-retirer-eleve="${ecTexte(e.id)}">Retirer de cette classe</button>
            </div></details></div>
        </div>`;
      }).join("") : `<p class="ec-vide">Aucun élève ne correspond.</p>`}</div>
      <button type="button" class="ec-bouton-large" id="ecPdfListe">Télécharger la liste en PDF</button>
    </div></section>`;

  panel.querySelector("[data-ec-retour]").onclick = () => ecAller("bord");
  const recherche = document.getElementById("ecRechercheEleves");
  recherche.oninput = () => {
    ecRechercheEleves = recherche.value;
    const position = recherche.selectionStart;
    renderClassDashboard();
    const champ = document.getElementById("ecRechercheEleves");
    champ.focus(); champ.setSelectionRange(position, position);
  };
  panel.querySelectorAll("[data-ec-filtre-eleves]").forEach(b => b.onclick = () => { ecFiltreEleves = b.dataset.ecFiltreEleves; renderClassDashboard(); });
  panel.querySelectorAll("[data-ec-dossier]").forEach(b => b.onclick = () => ouvrirDossierEleve(b.dataset.ecDossier));
  panel.querySelectorAll("[data-ec-dossier-card]").forEach(carte => carte.onclick = evenement => {
    if (evenement.target.closest(".ec-eleve-commandes")) return;
    ouvrirDossierEleve(carte.dataset.ecDossierCard);
  });
  panel.querySelectorAll("[data-ec-retirer-eleve]").forEach(b => b.onclick = () => ecRetirerEleveDeClasse(b.dataset.ecRetirerEleve, b));
  panel.querySelectorAll("[data-ec-niveau]").forEach(s => s.onchange = () => ecChangerNiveau(s.dataset.ecNiveau, s.value, s));
  document.getElementById("ecPdfListe").onclick = () => ecImprimerListe();
}

async function ecChangerNiveau(studentId, niveau, champ) {
  const eleve = ecEleve(studentId);
  if (!eleve) return;
  const avant = eleve.eps_level;
  champ.disabled = true;
  try {
    const res = await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${studentId}`,
      { method: "PATCH", body: JSON.stringify({ eps_level: String(niveau), updated_at: new Date().toISOString() }) });
    if (res && res.ok === false) throw new Error("Le niveau n’a pas été enregistré.");
    eleve.eps_level = String(niveau);
  } catch (e) {
    eleve.eps_level = avant;
    EpsDialog.alert(e.message);
  }
  champ.disabled = false;
  renderClassDashboard();
}

function ecImprimerListe() {
  const eleves = [...dashboardStudents].sort((a, b) => String(a.last_name || "").localeCompare(String(b.last_name || ""), "fr"));
  ecImprimerTableau({
    titre: `Liste des élèves · ${dashboardClass.label}`,
    entetes: ["N°", "Nom", "Prénom", "Niveau"],
    lignes: eleves.map((e, i) => [String(i + 1), String(e.last_name || "").toUpperCase(), e.first_name || "", `Niveau ${ecNiveau(e)}`])
  });
}

// ---- Evaluations / Tests ----------------------------------------------------------------

function ecPeriodesEvaluation(e, cycle) {
  const explicite = Number(e.period_number || cycle?.period_number || String(cycle?.priority_objective || '').match(/^planning-period-(\d+)$/)?.[1]);
  if (explicite > 0) return [explicite];
  const slots = new Set(dashboardSlots.map(s => s.id));
  const periodes = [...new Set(dashboardActivities.filter(a => !a.deleted && slots.has(a.slot_id)
    && cyclePourPeriode(a, Number(a.period_number))?.id === cycle?.id).map(a => Number(a.period_number)).filter(p => p > 0))];
  if (periodes.length === 1) return periodes;
  if (Number.isFinite(Number(e.date_epoch_millis)) && Number(e.date_epoch_millis) > 0) {
    const jour = new Date(Number(e.date_epoch_millis)).toLocaleDateString('sv-SE');
    for (let p = 1; p <= planningPeriodCount(dashboardClass.row.grade); p++) {
      const bornes = bornesPeriode(dashboardClass.row.grade, p);
      if (bornes && bornes.debut <= jour && bornes.fin >= jour && (!periodes.length || periodes.includes(p))) return [p];
    }
  }
  return periodes;
}

function ecEvaluationsToutesPeriodes() {
  const cycles = new Map(dashboardCycles.filter(c => !c.deleted).map(c => [c.id, c]));
  const evaluations = dashboardEvaluations.filter(e => !e.deleted && cycles.has(e.cycle_id)).map(e => {
    const cycle = cycles.get(e.cycle_id);
    return {...e, cycle, activite:cycle.apsa_name || '', periodes:ecPeriodesEvaluation(e, cycle)};
  }).filter(e => !ecPeriodeEvaluations || e.periodes.includes(ecPeriodeEvaluations));
  const tests = dashboardTests.filter(t => !t.deleted && (!ecPeriodeEvaluations || (Number(t.period_number) || 1) === ecPeriodeEvaluations));
  return {evaluations, tests, cycle:ecCoursRetenu().cycle};
}

function ecDessinerEvaluations(panel) {
  const { label } = dashboardClass;
  const key = `${session?.user_id}:${dashboardClass.row.id}`;
  if (ecClassePeriodesEvaluations !== key) { ecClassePeriodesEvaluations = key; ecPeriodeEvaluations = 0; }
  const nombrePeriodes = planningPeriodCount(dashboardClass.row.grade);
  if (ecPeriodeEvaluations > nombrePeriodes) ecPeriodeEvaluations = 0;
  const { evaluations, tests, cycle } = ecEvaluationsToutesPeriodes();
  const libellePeriode = ecPeriodeEvaluations ? `Période ${ecPeriodeEvaluations}` : 'Toutes les périodes';
  const nombreResultatsTest = id => new Set(ecResultatsTests
    .filter(r => r.session_id === id && EpsStudentResults.complete(r)).map(r => r.student_id)).size;
  const eleves = dashboardStudents.length;
  const cartesEvaluations = evaluations.map(e => {
    const { evalues } = ecAvancementGrille(e.id);
    return {
      genre: "evaluation",
      id: String(e.id),
      source: e,
      titre: e.label || "Évaluation",
      type: e.type === "FINALE" ? "Finale" : "Ponctuelle",
      activite: e.activite || "",
      periodes: e.periodes,
      evalues,
      complet: EpsAssessmentStatus.completed(dashboardClass.row.id, 'evaluation', e.id, eleves > 0 && evalues >= eleves),
      couleur: "#2E7CC4",
      date: Number(e.date_epoch_millis) || 0,
      dateTexte: ecDateCourte(e.date_epoch_millis)
    };
  });
  const cartesTests = tests.map(t => {
    const evalues = EpsPortableWorks.completed(t,dashboardStudents) ?? nombreResultatsTest(t.id);
    const date = Number(t.created_at) || Date.parse(t.created_at) || 0;
    return {
      genre: "test",
      id: String(t.id),
      source: t,
      titre: t.test_name || "Test EPS",
      type: "Test EPS",
      activite: "Créé depuis les outils",
      periodes: [Number(t.period_number) || 1],
      evalues,
      complet: EpsAssessmentStatus.completed(dashboardClass.row.id, 'test', t.id, eleves > 0 && evalues >= eleves),
      couleur: "#7356B8",
      date,
      dateTexte: ecDateCourte(date)
    };
  });
  const toutesCartes = cartesEvaluations.concat(cartesTests).sort((a, b) => b.date - a.date);
  const terminees = toutesCartes.filter(c => c.complet).length;
  const aPoursuivre = toutesCartes.length - terminees;
  const cartes = toutesCartes.filter(c => ecFiltreEvaluations === "Toutes"
    || (ecFiltreEvaluations === "À reprendre" && !c.complet)
    || (ecFiltreEvaluations === "Terminées" && c.complet)
    || (ecFiltreEvaluations === "Tests" && c.genre === "test")
    || (ecFiltreEvaluations === "Ponctuelles" && c.genre === "evaluation" && c.source.type !== "FINALE")
    || (ecFiltreEvaluations === "Finales" && c.genre === "evaluation" && c.source.type === "FINALE"));

  const dessinerCarte = c => {
    const ouvrirAttribut = c.genre === "test" ? `data-ec-open-test="${ecTexte(c.id)}"` : `data-ec-open-grid="${ecTexte(c.id)}"`;
    const menuAttribut = c.genre === "test" ? `data-ec-menu-test="${ecTexte(c.id)}"` : `data-ec-menu-grid="${ecTexte(c.id)}"`;
    const action = c.complet ? "Consulter" : "Reprendre";
    const progression = ecNotesChargees || c.genre === "test" ? `${c.evalues} / ${eleves}` : "…";
    return `<article class="ec-evaluation ec-evaluation-ligne ${c.genre === "test" ? "ec-evaluation-test" : ""} ${c.complet ? "est-terminee" : "est-a-reprendre"}">
      <button type="button" class="ec-evaluation-cible" ${ouvrirAttribut}>
        <span class="ec-evaluation-identite">
          <span class="ec-evaluation-titre"><b>${ecTexte(c.titre)}</b><em>${ecTexte(c.type)}</em>${!c.complet && c === cartes.find(x => !x.complet) ? '<em class="reprendre">À reprendre</em>' : ""}</span>
          <small>${c.periodes.length ? c.periodes.map(p => `P${p}`).join(' / ') : 'Période non renseignée'} · ${c.complet ? 'Terminée · ' : ''}${ecTexte(c.activite)}${c.dateTexte ? ` · ${ecTexte(c.dateTexte)}` : ""}</small>
        </span>
        <span class="ec-evaluation-progression">
          <span><small>Élèves évalués</small><strong class="${c.complet ? "vert" : ""}">${progression}</strong></span>
          ${ecJauge(eleves ? c.evalues / eleves : 0, c.couleur)}
        </span>
      </button>
      <span class="ec-evaluation-commandes">
        <button type="button" class="${!c.complet && c === cartes.find(x => !x.complet) ? "primaire" : "secondary"}" ${ouvrirAttribut}>${action}</button>
        <button type="button" class="secondary ec-evaluation-menu" ${menuAttribut} aria-label="Autres actions pour ${ecTexte(c.titre)}">•••</button>
      </span>
    </article>`;
  };

  const dessinerListe = () => {
    if (!cartes.length) return `<div class="ec-eval-vide">
      <i aria-hidden="true">✓</i>
      <b>${ecFiltreEvaluations === "Tests" ? "Aucun test pour ce filtre" : ecFiltreEvaluations === "Terminées" ? "Aucune évaluation terminée" : ecFiltreEvaluations === "À reprendre" ? "Aucune évaluation à reprendre" : "Aucune évaluation pour ce filtre"}</b>
      <span>${ecFiltreEvaluations === "Tests" ? "Les tests enregistrés depuis les outils apparaîtront ici automatiquement." : ecFiltreEvaluations === "À reprendre" ? "Aucune évaluation à poursuivre dans cette sélection." : "Choisissez une autre période ou créez une évaluation."}</span>
      ${ecFiltreEvaluations === "Tests" ? '<button type="button" id="ecPremierTest">Créer un test EPS</button>' : ['À reprendre','Terminées'].includes(ecFiltreEvaluations) ? "" : '<button type="button" id="ecPremiereEvaluation">Créer la première évaluation</button>'}
    </div>`;
    if (ecFiltreEvaluations !== "Toutes") return cartes.map(dessinerCarte).join("");
    const enCours = cartes.filter(c => !c.complet);
    const finies = cartes.filter(c => c.complet);
    return `${enCours.length ? `<div class="ec-evaluation-section">À reprendre</div>${enCours.map(dessinerCarte).join("")}` : ""}
      ${finies.length ? `<div class="ec-evaluation-section">Terminées</div>${finies.map(dessinerCarte).join("")}` : ""}`;
  };

  const actionsPrincipales = `<div class="ec-bandeau-actions ec-eval-actions-principales">
    <button type="button" class="ec-eval-action-primaire" id="ecNouvelleEvaluation"><span aria-hidden="true">＋</span> Nouvelle évaluation</button>
    <button type="button" id="ecNouveauTest"><span aria-hidden="true">＋</span> Nouveau test EPS</button>
  </div>`;

  panel.innerHTML = `<section class="ec-ecran ec-ecran-evaluations">
    ${ecBandeau(`${label} · Évaluations / Tests`, {
      sous: libellePeriode,
      actions: actionsPrincipales
    })}
    <div class="ec-corps">
      <div class="ec-eval-stats" aria-label="Résumé des évaluations">
        <div class="ec-eval-stat"><i class="bleu" aria-hidden="true">▣</i><span><b>${evaluations.length + tests.length}</b><small>Évaluations</small></span></div>
        <div class="ec-eval-stat"><i class="vert" aria-hidden="true">✓</i><span><b>${terminees}</b><small>Terminées</small></span></div>
        <div class="ec-eval-stat"><i class="orange" aria-hidden="true">◷</i><span><b>${aPoursuivre}</b><small>À poursuivre</small></span></div>
      </div>
      <section class="ec-evaluations-carte" aria-labelledby="ecEvaluationsTitre">
        <div class="ec-evaluations-entete"><h3 id="ecEvaluationsTitre">Évaluations</h3><small>Triées par date récente</small></div>
        <div class="ec-eval-periodes" role="group" aria-label="Période des évaluations">
          ${[[0, 'Toutes les périodes'], ...Array.from({length:nombrePeriodes}, (_, i) => [i + 1, `P${i + 1}`])].map(([p, texte]) => `<button type="button" class="ec-pastille${p === ecPeriodeEvaluations ? ' actif' : ''}" data-ec-eval-periode="${p}" aria-pressed="${p === ecPeriodeEvaluations}">${texte}</button>`).join('')}
        </div>
        ${EpsAssessmentStatus.error(dashboardClass.row.id) ? `<p role="status">${ecTexte(EpsAssessmentStatus.error(dashboardClass.row.id))}</p>` : ''}
        ${ecPastilles("ec-filtre-eval", [["À reprendre", `À reprendre · ${aPoursuivre}`], ["Toutes", `Toutes · ${toutesCartes.length}`], ["Terminées", `Terminées · ${terminees}`], ["Tests", "Tests"], ["Ponctuelles", "Ponctuelles"], ["Finales", "Finales"]], ecFiltreEvaluations)}
        <div class="ec-liste ec-evaluations-liste">${dessinerListe()}</div>
        <div id="ecTeamEvaluationResults"></div>
        <footer class="ec-evaluations-pied">
          <button type="button" class="secondary" id="ecActionsEvaluations">Actions <span aria-hidden="true">⌄</span></button>
          <small>Récapitulatif, PDF, tableur, courriel et divers EPS</small>
        </footer>
      </section>
    </div></section>`;

  panel.querySelector("[data-ec-retour]").onclick = () => ecAller("bord");
  panel.querySelectorAll('[data-ec-eval-periode]').forEach(b => b.onclick = () => { ecPeriodeEvaluations = Number(b.dataset.ecEvalPeriode); renderClassDashboard(); });
  panel.querySelectorAll("[data-ec-filtre-eval]").forEach(b => b.onclick = () => { ecFiltreEvaluations = b.dataset.ecFiltreEval; renderClassDashboard(); });
  const choisirEvaluation = () => {
    if (ecPeriodeEvaluations) dashboardPeriod = ecPeriodeEvaluations;
    const cycleCreation = ecCoursRetenu().cycle;
    ecActions("Nouvelle évaluation", cycleCreation ? `${cycleCreation.apsa_name} · période ${dashboardPeriod}` : `Période ${dashboardPeriod}`, [
      { libelle: "Évaluation ponctuelle · suivre les progrès", action: () => ouvrirEvaluationDepuisClasse(cycleCreation, "PONCTUELLE") },
      { libelle: "Évaluation finale · bilan du cycle", action: () => ouvrirEvaluationDepuisClasse(cycleCreation, "FINALE") }
    ]);
  };
  document.getElementById("ecNouvelleEvaluation").onclick = choisirEvaluation;
  document.getElementById("ecPremiereEvaluation")?.addEventListener("click", choisirEvaluation);
  const creerTest = () => { if (ecPeriodeEvaluations) dashboardPeriod = ecPeriodeEvaluations; return ecCreerNouveauTest(); };
  document.getElementById("ecNouveauTest").onclick = creerTest;
  document.getElementById("ecPremierTest")?.addEventListener("click", creerTest);
  document.getElementById("ecActionsEvaluations").onclick = () => ecActions("Actions", `${label} · période ${dashboardPeriod}`, [
    { libelle: `Récapitulatif · PDF, tableur et courriel`, action: () => { ecOngletRecap = "tests"; ecAller("recap"); } },
    { libelle: "Divers EPS · groupes Acrosport et travaux", action: () => ecOuvrirDivers() }
  ]);
  panel.querySelectorAll("[data-ec-open-grid]").forEach(b => {
    const e = evaluations.find(x => String(x.id) === String(b.dataset.ecOpenGrid));
    b.onclick = () => { if (e?.cycle) ouvrirTableauDeNotes(e.cycle, e.type, e.id); };
    if (b.classList.contains("ec-evaluation-cible")) ecAppuiLong(b, () => ecChoisirClassePourCopie(e));
  });
  panel.querySelectorAll("[data-ec-menu-grid]").forEach(b => {
    const e = evaluations.find(x => String(x.id) === String(b.dataset.ecMenuGrid));
    b.onclick = () => ecActions(e?.label || "Évaluation", e.periodes.map(p => `P${p}`).join(' / ') || 'Période non renseignée', [
      { libelle: "Ouvrir l’évaluation", action: () => { if (e?.cycle) ouvrirTableauDeNotes(e.cycle, e.type, e.id); } },
      ...EpsAssessmentStatus.actions('evaluation', e, dashboardClass.row.id, e.periodes[0] || dashboardPeriod, cartesEvaluations.find(c => c.id === String(e.id))?.complet, () => renderClassDashboard()),
      { libelle: "Dupliquer vers une classe", action: () => ecChoisirClassePourCopie(e) }
    ]);
  });
  panel.querySelectorAll("[data-ec-open-test]").forEach(b => {
    const test = tests.find(t => String(t.id) === String(b.dataset.ecOpenTest));
    const ouvrir = () => ecOuvrirTestEnFenetre(test);
    b.onclick = ouvrir;
    if (b.classList.contains("ec-evaluation-cible")) ecAppuiLong(b, () => ecActions(test?.test_name || "Test EPS", `Période ${Number(test?.period_number) || dashboardPeriod}`, [
      { libelle: "Ouvrir et modifier", action: ouvrir },
      ...EpsAssessmentStatus.actions('test', test, dashboardClass.row.id, Number(test.period_number) || 1, cartesTests.find(c => c.id === String(test.id))?.complet, () => renderClassDashboard()),
      { libelle: "Supprimer", danger: true, action: () => ecSupprimerTest(test) }
    ]));
  });
  panel.querySelectorAll("[data-ec-menu-test]").forEach(b => {
    const test = tests.find(t => String(t.id) === String(b.dataset.ecMenuTest));
    const ouvrir = () => ecOuvrirTestEnFenetre(test);
    b.onclick = () => ecActions(test?.test_name || "Test EPS", `Période ${Number(test?.period_number) || dashboardPeriod}`, [
      { libelle: "Ouvrir et modifier", action: ouvrir },
      ...EpsAssessmentStatus.actions('test', test, dashboardClass.row.id, Number(test.period_number) || 1, cartesTests.find(c => c.id === String(test.id))?.complet, () => renderClassDashboard()),
      { libelle: "Supprimer", danger: true, action: () => ecSupprimerTest(test) }
    ]);
  });
  ecChargerEvaluationsEquipes(panel);
  const statusClassId = dashboardClass.row.id, statusAccount = session?.user_id;
  EpsAssessmentStatus.load(statusClassId).then(changed => {
    if (changed && session?.user_id === statusAccount && String(dashboardClass?.row?.id) === String(statusClassId) && vueClasse === 'evaluations') renderClassDashboard();
  });
  // Les jauges se remplissent une fois les notes relues.
  if (!ecNotesChargees) ecChargerNotes().then(() => { if (vueClasse === "evaluations") renderClassDashboard(); });
}

/** Retire la fiche de la liste active sans effacer physiquement les données liées. */
async function ecRetirerEleveDeClasse(studentId, bouton) {
  const eleve = ecEleve(studentId);
  if (!eleve) return;
  const nom = ecNomEleve(eleve);
  if (!(await EpsDialog.confirm(`Retirer ${nom} de la classe ${dashboardClass.label} ?\n\nL’élève disparaîtra de cette classe. Ses résultats et son historique ne seront pas effacés physiquement.`))) return;
  bouton.disabled = true;
  try {
    if (modeHorsConnexion) {
      await modeHorsConnexion.supprimer("students", studentId);
    } else {
      const res = await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(studentId)}`, {
        method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: new Date().toISOString() })
      });
      if (!res.ok) throw new Error("Le retrait n’a pas été confirmé par le serveur.");
    }
    dashboardStudents = dashboardStudents.filter(e => String(e.id) !== String(studentId));
    renderClassDashboard();
  } catch (e) {
    bouton.disabled = false;
    EpsDialog.alert(e.message || "Impossible de retirer cet élève pour le moment.");
  }
}

/** Ouvre directement le catalogue Tests EPS pour cette classe et cette période. */
async function ecChargerEvaluationsEquipes(panel) {
  const host=panel.querySelector('#ecTeamEvaluationResults');
  if(!host)return;
  const classId=dashboardClass.row.id,period=ecPeriodeEvaluations;
  try {
    const all=await TeamEvaluation.rows('team_evaluations',`class_id=eq.${encodeURIComponent(classId)}&order=created_at.desc`);
    if(!host.isConnected)return;
    const list=all.filter(e=>!e.deleted && (!period || Number(e.scores_json?._meta?.period || 1)===period));
    const stats=panel.querySelectorAll('.ec-eval-stat b');
    const complete=list.filter(e=>TeamEvaluation.isComplete(e)).length;
    if(stats.length===3){stats[0].textContent=Number(stats[0].textContent)+list.length;stats[1].textContent=Number(stats[1].textContent)+complete;stats[2].textContent=Number(stats[2].textContent)+list.length-complete;}
    if(ecFiltreEvaluations==='Finales'||ecFiltreEvaluations==='Tests')return;
    const visibles=ecFiltreEvaluations==='À reprendre' ? list.filter(e=>!TeamEvaluation.isComplete(e)) : ecFiltreEvaluations==='Terminées' ? list.filter(e=>TeamEvaluation.isComplete(e)) : list;
    host.innerHTML=visibles.map(e=>{
      const terminee=TeamEvaluation.isComplete(e);
      return `<article class="ec-evaluation ec-evaluation-ligne ec-evaluation-equipes ${terminee ? 'est-terminee' : 'est-a-reprendre'}">
        <button type="button" class="ec-evaluation-cible" data-team-result="${ecTexte(e.id)}">
          <span class="ec-evaluation-identite"><span class="ec-evaluation-titre"><b>${ecTexte(e.title)}</b><em>Ponctuelle</em><em>Par équipes</em></span>
          <small>P${Number(e.scores_json?._meta?.period || 1)} · Évaluation par équipes · ${ecDateCourte(e.created_at)}</small></span>
          <span class="ec-evaluation-progression"><span><small>État</small><strong class="${terminee ? 'vert' : ''}">${terminee ? 'Terminée' : 'À poursuivre'}</strong></span>${ecJauge(terminee ? 1 : 0, '#2E7CC4')}</span>
        </button>
        <span class="ec-evaluation-commandes"><button type="button" class="${terminee ? 'secondary' : 'primaire'}" data-team-result="${ecTexte(e.id)}">${terminee ? 'Consulter' : 'Reprendre'}</button></span>
      </article>`;
    }).join('');
    if(visibles.length)panel.querySelector('.ec-eval-vide')?.remove();
    host.querySelectorAll('[data-team-result]').forEach(b=>b.onclick=()=>ecOuvrirEvaluationEquipe(list.find(e=>String(e.id)===String(b.dataset.teamResult))));
  }catch(e){if(host.isConnected)host.textContent=e.message;}
}

async function ecOuvrirEvaluationEquipe(evaluation) {
  const host=hoteDetail();ouvrirDetailClasse();host.innerHTML='<p>Chargement de l’évaluation…</p>';
  try {
    let groups=evaluation.scores_json?._meta?.groups;
    if(!groups){groups=[];const members=await TeamEvaluation.rows('saved_team_members',`saved_team_id=eq.${encodeURIComponent(evaluation.saved_team_id)}`);members.forEach(m=>(groups[m.team_index]??=[]).push(ecEleve(m.student_id)||{id:m.student_id,first_name:'Élève'}));}
    const composition={id:evaluation.saved_team_id,class_id:evaluation.class_id,name:evaluation.scores_json?._meta?.compositionName || 'Équipes enregistrées',period_number:Number(evaluation.scores_json?._meta?.period || 1)};
    TeamEvaluation.editor(host,composition,groups,evaluation,()=>{fermerDetailClasse();ecAller('evaluations');});
  }catch(e){host.textContent=e.message;}
}

function ecCreerNouveauTest() {
  return ecEnFenetreOutil(async () => {
    toolPanel = document.getElementById("toolPanel");
    toolClassId = dashboardClass.row.id;
    epsTestPeriod = dashboardPeriod;
    epsOpenCategory = null;
    epsOpenTest = null;
    resetGenericTestState();
    await renderEpsTests();
  });
}

function ecOuvrirTests(tests) {
  const hote = hoteDetail();
  const resultats = id => new Set(ecResultatsTests.filter(r => r.session_id === id && EpsStudentResults.complete(r)).map(r => r.student_id)).size;
  hote.innerHTML = `<div class="ec-feuille">
    <h3>Tests EPS enregistrés</h3>
    <p class="muted">Période ${dashboardPeriod} · cliquez un test pour le reprendre ou le modifier</p>
    <div class="ec-liste">${tests.length ? tests.map(t => {
      const n = EpsPortableWorks.completed(t,dashboardStudents) ?? resultats(t.id);
      return `<div class="ec-test-ligne">
        <button type="button" class="ec-test" data-ec-test="${ecTexte(t.id)}"><b>${ecTexte(t.test_name || "Test")}</b>
          <small>Période ${Number(t.period_number) || 1} · ${new Date(Number(t.created_at) || Date.parse(t.created_at)).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })} · ${n ? ecPluriel(n, "élève") : "aucun résultat"}</small>
          <em>Cliquez pour consulter ou modifier</em></button>
        <button type="button" class="danger ec-test-suppr" data-ec-test-suppr="${ecTexte(t.id)}" aria-label="Supprimer ${ecTexte(t.test_name || "ce test")}">Supprimer</button>
      </div>`;
    }).join("") : `<p class="ec-vide">Aucun test EPS enregistré pour cette classe sur la période.</p>`}</div>
    <div class="ec-dialogue-actions"><button type="button" class="secondary" id="ecFermerTests">Fermer</button></div>
  </div>`;
  ouvrirDetailClasse();
  document.getElementById("ecFermerTests").onclick = () => fermerDetailClasse();
  hote.querySelectorAll("[data-ec-test]").forEach(b => {
    const t = tests.find(x => x.id === b.dataset.ecTest);
    const ouvrir = () => ecOuvrirTestEnFenetre(t);
    b.onclick = ouvrir;
    ecAppuiLong(b, () => ecActions(t.test_name || "Test", `Période ${Number(t.period_number) || 1}`, [
      { libelle: "Ouvrir et modifier", action: ouvrir },
      { libelle: "Supprimer", danger: true, action: () => ecSupprimerTest(t) }
    ]));
  });
  hote.querySelectorAll("[data-ec-test-suppr]").forEach(b =>
    b.onclick = () => ecSupprimerTest(tests.find(x => x.id === b.dataset.ecTestSuppr)));
}

/**
 * Ouvre un outil PAR-DESSUS la classe, comme l'application : on reprend le test sans quitter
 * l'ecran, et la fleche ramene a la classe.
 *
 * Les outils dessinent dans #toolPanel, qui vit dans l'onglet Outils. On le deplace le temps de
 * l'ouverture dans une fenetre plein ecran, et on le remet a sa place a la fermeture. showTab est
 * neutralise pendant l'ouverture : les fonctions d'ouverture l'appellent pour basculer sur Outils,
 * ce qui nous ferait quitter la classe.
 * @param {() => Promise<void>} lancer  ouvre l'outil dans #toolPanel
 * @param {() => void} [retour]  ce qu'on rouvre a la fermeture : la liste d'ou l'on vient
 */
async function ecEnFenetreOutil(lancer, retour) {
  fermerDetailClasse();
  document.getElementById("ecOutilFenetre")?.remove();
  const panneau = document.getElementById("toolPanel");
  const origine = { parent: panneau.parentNode, suivant: panneau.nextSibling };
  const fenetre = document.createElement("div");
  fenetre.id = "ecOutilFenetre";
  fenetre.className = "ec-outil-fenetre";
  fenetre.innerHTML = `<div class="ec-outil-barre"><button type="button" id="ecOutilRetour">← Retour à la classe</button>
    <span>${ecTexte(dashboardClass.label)}</span></div><div class="ec-outil-corps"></div>`;
  document.body.appendChild(fenetre);
  document.body.classList.add("ec-outil-ouvert");
  document.documentElement.classList.add("ec-outil-ouvert");
  fenetre.querySelector(".ec-outil-corps").appendChild(panneau);

  let ferme = false;
  const fermer = async () => {
    if (ferme) return;
    ferme = true;
    observateur.disconnect();
    try { stopToolTimer(); } catch { /* aucun chrono en cours */ }
    panneau.style.display = "none";
    panneau.innerHTML = "";
    origine.parent.insertBefore(panneau, origine.suivant);
    fenetre.remove();
    globalThis.returnFromPronoteTransfer?.();
    document.body.classList.remove("ec-outil-ouvert");
    document.documentElement.classList.remove("ec-outil-ouvert");
    document.getElementById("toolsWorkspace")?.removeAttribute("hidden");
    // Ce qui vient d'etre saisi doit se voir : les tests de la classe sont relus.
    try {
      dashboardTests = await ecLire("eps_test_sessions", `class_id=eq.${dashboardClass.row.id}`, t => t.class_id === dashboardClass.row.id);
      dashboardTests = await EpsPortableWorks.classTests(dashboardTests,dashboardClass.row.id);
      await chargerEvaluationsDuTableauDeBord();
    } catch { /* on garde ce qu'on avait */ }
    if (dashboardClass) renderClassDashboard();
    if (retour) retour();
  };
  // La fleche de l'outil lui-meme (closeModernTool) vide et cache le panneau : la fenetre suit.
  const observateur = new MutationObserver(() => { if (panneau.style.display === "none") fermer(); });
  observateur.observe(panneau, { attributes: true, attributeFilter: ["style"] });
  document.getElementById("ecOutilRetour").onclick = fermer;
  // Les fleches de l'outil menent a SES ecrans (la liste des tests d'Outils, ses parametres) :
  // depuis la classe, elles doivent ramener a la classe. On les intercepte avant l'outil.
  fenetre.addEventListener("click", e => {
    if (e.target.closest("#closeToolBtn, #fitnessBack, #fitnessReturn")) {
      e.stopImmediatePropagation(); e.preventDefault();
      fermer();
    }
  }, true);

  // Un blip reseau d'une fraction de seconde (Wifi, veille) ne doit pas laisser la fenetre bloquee
  // sur une erreur sans issue : on propose de reessayer sans avoir a fermer et rouvrir.
  const essayer = async () => {
    const showTabOrigine = globalThis.showTab;
    globalThis.showTab = () => {};
    panneau.innerHTML = `<p class="muted" style="margin:14px">Ouverture…</p>`;
    try {
      await lancer();
    } catch (e) {
      panneau.innerHTML = `<div class="error" style="margin:14px">Ouverture impossible : ${ecTexte(e.message)}</div>
        <button type="button" id="ecOutilReessayer" style="margin:0 14px 14px">Réessayer</button>`;
      document.getElementById("ecOutilReessayer").onclick = essayer;
      return;
    } finally {
      globalThis.showTab = showTabOrigine;
    }
    panneau.style.display = "block";
    // Un panneau resté vide ne doit jamais s'afficher sans un mot.
    if (!panneau.innerText.trim() && !panneau.querySelector("*")) {
      panneau.innerHTML = `<div class="error" style="margin:14px">Cet outil ne s'est pas ouvert. Rechargez la page (Ctrl+F5) puis réessayez.</div>
        <button type="button" id="ecOutilReessayer" style="margin:0 14px 14px">Réessayer</button>`;
      document.getElementById("ecOutilReessayer").onclick = essayer;
    }
    fenetre.scrollTop = 0;
  };
  await essayer();
}

/** Reprend un test enregistre, par-dessus la classe. */
function ecOuvrirTestEnFenetre(t) {
  return ecEnFenetreOutil(async () => {
    // La classe lit ses tests sur le serveur, les outils sur la copie locale : un test fait dans
    // l'application peut ne pas y etre encore. On la complete avant d'ouvrir, au lieu de laisser
    // l'outil se dessiner sur rien.
    const mode = typeof modeHorsConnexion !== "undefined" ? modeHorsConnexion : null;
    if (mode?.rattraper) {
      try {
        const locale = await mode.lire("eps_test_sessions", { ou: x => x.id === t.id });
        if (!locale.rows.length) await mode.rattraper();
      } catch { /* l'outil tentera sa propre lecture */ }
    }
    await ouvrirSessionTestDepuisClasse(t.id, dashboardClass.row.id, t.period_number || 1, t.test_name);
  }, () => ecAller("evaluations"));
}

async function ecSupprimerTest(t) {
  if (!t) return;
  if (!(await EpsDialog.confirm(`Supprimer le test « ${t.test_name || "Test"} » et ses résultats ?`))) return;
  const maintenant = new Date().toISOString();
  try {
    // Effacement = ligne marquee, jamais une suppression SQL : c'est ce qui le fait aussi
    // disparaitre de l'application a la synchronisation suivante.
    if(t._toolWork)await enregistrerLigne('eps_saved_tool_works',{...t._toolWork,deleted:true,updated_at:maintenant});
    else await enregistrerLigne("eps_test_sessions", { ...t, deleted: true, updated_at: maintenant });
    try {
      await apiFetch(`${SUPABASE_URL}/rest/v1/eps_test_results?session_id=eq.${t.id}`,
        { method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: maintenant }) });
    } catch { /* la session effacee suffit a les masquer */ }
  } catch (e) { EpsDialog.alert(e.message || "Suppression impossible."); return; }
  dashboardTests = dashboardTests.filter(x => x.id !== t.id);
  ecResultatsTests = ecResultatsTests.filter(r => r.session_id !== t.id);
  fermerDetailClasse();
  renderClassDashboard();
}

/** Choisir la classe qui recoit la copie d'une grille. */
function ecChoisirClassePourCopie(evaluation) {
  if (!evaluation) return;
  const hote = hoteDetail();
  const cibles = (classesConnues || []).filter(c => !c.deleted && c.id !== dashboardClass.row.id)
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "fr", { numeric: true }));
  hote.innerHTML = `<div class="ec-feuille">
    <h3>Dupliquer vers une classe</h3>
    <p class="muted">« ${ecTexte(evaluation.label || "Évaluation")} » et ses critères, sans les notes. La copie rejoint le cycle
      ${ecTexte(evaluation.activite || "de la même activité")} de la classe choisie, créé au besoin.</p>
    <div class="ec-liste">${cibles.length ? cibles.map(c => `<button type="button" class="ec-ligne" data-ec-cible="${ecTexte(c.id)}">
      <span><b>${ecTexte(c.name || "Classe")}</b></span><em>›</em></button>`).join("")
      : `<p class="ec-vide">Aucune autre classe.</p>`}</div>
    <div class="ec-dialogue-actions"><button type="button" class="secondary" id="ecAnnulerCopie">Annuler</button></div>
  </div>`;
  ouvrirDetailClasse();
  document.getElementById("ecAnnulerCopie").onclick = () => fermerDetailClasse();
  hote.querySelectorAll("[data-ec-cible]").forEach(b => b.onclick = () =>
    ecDupliquerEvaluation(evaluation, cibles.find(c => c.id === b.dataset.ecCible)));
}

/**
 * Copie une grille et ses criteres dans une autre classe, comme duplicateEvaluation de
 * l'application : le cycle d'enseignement de la meme activite s'il existe, sinon celui de la
 * periode 1 cree depuis le planning, cree ici au besoin. Les notes ne suivent pas.
 */
async function ecDupliquerEvaluation(evaluation, cible) {
  if (!evaluation || !cible) return;
  const hote = hoteDetail();
  hote.innerHTML = `<div class="ec-feuille"><p class="muted">Copie vers ${ecTexte(cible.name)}…</p></div>`;
  const source = evaluation.cycle || dashboardCycles.find(c => c.id === evaluation.cycle_id);
  const maintenant = new Date().toISOString();
  const fin = html => {
    hote.innerHTML = `<div class="ec-feuille">${html}
      <div class="ec-dialogue-actions"><button type="button" id="ecFinCopie">Fermer</button></div></div>`;
    document.getElementById("ecFinCopie").onclick = () => fermerDetailClasse();
  };
  try {
    if (!source) throw new Error("le cycle de la grille est introuvable");
    if (!ecNotesChargees) await ecChargerNotes();
    const cycles = typeof modeHorsConnexion !== "undefined" && modeHorsConnexion
      ? (await modeHorsConnexion.lire("cycles", { ou: c => c.class_id === cible.id })).rows
      : await (await apiFetch(`${SUPABASE_URL}/rest/v1/cycles?deleted=eq.false&class_id=eq.${cible.id}&select=*`)).json();
    const memes = cycles.filter(c => !c.deleted && memeActivite(c.apsa_name, source.apsa_name));
    let cycle = memes.find(c => !String(c.priority_objective || "").startsWith("planning-period-"))
      || memes.find(c => c.priority_objective === "planning-period-1");
    if (!cycle) {
      cycle = { id: crypto.randomUUID(), user_id: session.user_id, class_id: cible.id, grade: cible.grade,
        apsa_name: source.apsa_name, session_count: 8, current_session_number: 1, priority_objective: "planning-period-1",
        installation: source.installation || null, school_year: cible.school_year || dashboardClass.row.school_year || null,
        updated_at: maintenant, deleted: false };
      await ecEnregistrer("cycles", cycle);
    }
    const copieId = crypto.randomUUID();
    await ecEnregistrer("evaluations", { id: copieId, user_id: session.user_id, cycle_id: cycle.id, type: evaluation.type,
      label: `${evaluation.label || "Évaluation"} (copie)`, date_epoch_millis: Number(evaluation.date_epoch_millis) || Date.now(),
      updated_at: maintenant, deleted: false });
    const criteres = ecCriteres.filter(c => c.evaluation_id === evaluation.id && !c.deleted)
      .sort((a, b) => (Number(a.order_index) || 0) - (Number(b.order_index) || 0));
    for (let i = 0; i < criteres.length; i++) {
      await ecEnregistrer("evaluation_criteria", { id: crypto.randomUUID(), user_id: session.user_id, evaluation_id: copieId,
        label: criteres[i].label, max_points: criteres[i].max_points, order_index: i, updated_at: maintenant, deleted: false });
    }
    fin(`<h3>Copie créée</h3><p id="ecCopieFaite">« ${ecTexte(evaluation.label || "Évaluation")} (copie) » est dans ${ecTexte(cible.name)},
      cycle ${ecTexte(source.apsa_name)}, avec ${ecPluriel(criteres.length, "critère")}.</p>`);
  } catch (e) {
    fin(`<div class="error">Copie impossible : ${ecTexte(e.message)}</div>`);
  }
}

/**
 * Rouvre un travail d'outil enregistre, avec son contenu et sa classe.
 *
 * Les outils savent reprendre un travail (renderTournamentWeb(travail)...), mais repartaient en
 * « Utilisation libre » : on repose la classe et la periode, comme au moment de l'enregistrement.
 */
async function ecRouvrirTravail(travail) {
  if(travail.compatibilityError){EpsDialog.alert(travail.compatibilityError);return}
  const outils = { tournament: "renderTournamentWeb", observer: "renderObserverWeb",
    rotations: "renderRotationsWeb", acrosport: "renderAcrosportWeb",measures:"renderMeasures",effort:"renderEffortWeb",random:"renderRandomWeb",'bac-grid':'renderBacGridWeb','bac-climb':'renderBacClimbWeb','running-observation':'renderRunningObservationWeb' };
  const dessin = ['volley-evaluation','basket-evaluation'].includes(travail.type)?renderTeamSportEvaluationWeb:globalThis[outils[travail.type]] || (travail.type === "climb-observation" ? renderClimbObservationWeb : travail.type === "climb-test" ? renderClimbTestWeb : ["swim","aptitudes","speed","impacts"].includes(travail.type) ? w => renderPersistedTool(travail.type,w) : null);
  return ecEnFenetreOutil(async () => {
    stopToolTimer();
    toolPanel = document.getElementById("toolPanel");
    document.getElementById("toolsWorkspace")?.setAttribute("hidden", "");
    toolPanel.style.display = "block";
    toolPanel.classList.add("modern-tool-panel");
    if (typeof dessin !== "function") { openTool(travail.type); return; }
    await dessin(travail);
    // Le renderer restaure lui-même le contexte avant de dessiner les élèves.
  }, () => ecOuvrirDivers());
}

/** Les travaux d'outils enregistres et synchronises pour cette classe (tools-workspace.js). */
async function ecTravauxDeLaClasse() {
  try {
    const rows = await lireTable("eps_saved_tool_works",
      `eps_saved_tool_works?class_id=eq.${dashboardClass.row.id}&deleted=eq.false&select=*&order=updated_at.desc`,
      { ou: w => String(w.class_id) === String(dashboardClass.row.id) && !w.deleted,
        trier: (a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")) });
    // Use the same adapter/cache as the tool library, including preservation of foreign fields.
    return (await EpsToolWorks.read()).filter(w=>w.type!=='multi-free'&&String(w.classId)===String(dashboardClass.row.id));
  } catch { return []; }
}

async function ecOuvrirDivers() {
  const hote = hoteDetail();
  const acro = ecEquipes.filter(t => String(t.mode || "").startsWith("ACROSPORT_P"));
  hote.innerHTML = `<div class="ec-feuille"><h3>${ecTexte(dashboardClass.label)} · Divers EPS</h3><p class="muted">Chargement des travaux…</p></div>`;
  ouvrirDetailClasse();
  const travaux = await ecTravauxDeLaClasse();
  hote.innerHTML = `<div class="ec-feuille">
    <h3>${ecTexte(dashboardClass.label)} · Divers EPS</h3>
    <p class="muted">Clic : ouvrir et modifier · appui prolongé : supprimer</p>
    <div class="ec-liste">
      ${acro.map(t => `<button type="button" class="ec-test vert" data-ec-acro="${ecTexte(t.id)}"><b>${ecTexte(t.name)}</b>
        <small>Période ${ecTexte(String(t.mode).replace("ACROSPORT_P", "").split("_")[0])} · créé le ${ecJour(t.created_at)}</small>
        <em>Groupes Acrosport</em></button>`).join("")}
      ${travaux.map(w => `<button type="button" class="ec-test" data-ec-travail="${ecTexte(w.id)}"><b>${ecTexte(w.title || "Travail")}</b>
        <small>${ecTexte((globalThis.EpsToolsCatalog || []).find(o => o.id === w.type)?.title || "Travail EPS")} · période ${Number(w.period) || 1} · ${ecJour(w.updatedAt)}</small></button>`).join("")}
      ${acro.length || travaux.length ? "" : `<div class="ec-vide-carte"><b>Aucun travail enregistré</b>
        <span>Les groupes, observations, tournois et mesures de ${ecTexte(dashboardClass.label)} apparaîtront ici.</span></div>`}
    </div>
    <div class="ec-dialogue-actions"><button type="button" class="secondary" id="ecFermerDivers">Fermer</button></div>
  </div>`;
  ouvrirDetailClasse();
  document.getElementById("ecFermerDivers").onclick = () => fermerDetailClasse();
  hote.querySelectorAll("[data-ec-acro]").forEach(b => {
    const t = acro.find(x => x.id === b.dataset.ecAcro);
    // Les groupes Acrosport enregistres par l'application sont des compositions : elles
    // s'ouvrent comme les autres equipes, pour les consulter ou les modifier.
    b.onclick = () => ecOuvrirEquipe(t);
    ecAppuiLong(b, () => ecSupprimerEquipe(t));
  });
  hote.querySelectorAll("[data-ec-travail]").forEach(b => {
    const w = travaux.find(x => x.id === b.dataset.ecTravail);
    b.onclick = () => ecRouvrirTravail(w);
    ecAppuiLong(b, async () => {
      if (!(await EpsDialog.confirm(`Supprimer « ${w.title || "Travail"} » ?`))) return;
      try { await enregistrerLigne("eps_saved_tool_works", { ...w._raw, deleted: true, updated_at: new Date().toISOString() }); }
      catch (e) { EpsDialog.alert(e.message || "Suppression impossible."); return; }
      ecOuvrirDivers();
    });
  });
}

// ---- Recapitulatif ----------------------------------------------------------------------

/** Le resultat d'un test, tel qu'on le lit : "incomplet · 3/6 ateliers" reste en toutes lettres. */
function ecResultatTest(r) {
  if(!EpsStudentResults.complete(r))return 'À compléter';
  const unite = String(r.result_unit || "");
  if (unite.includes("brouillon")) return "À compléter";
  if (unite.startsWith("incomplet")) return unite;
  return `${ecNombre(r.result_value)} ${unite}`.trim();
}

/** Le tableau de ce qu'on regarde : un test ou une grille, eleve par eleve. */
function ecTableauRecap() {
  if (!ecRecapChoix) return null;
  if (ecRecapChoix.type === "test") {
    const t = dashboardTests.find(x => x.id === ecRecapChoix.id);
    const lignes = ecResultatsTests.filter(r => r.session_id === ecRecapChoix.id)
      .map(r => ({ eleve: ecEleve(r.student_id), r }))
      .sort((a, b) => ecNomEleve(a.eleve).localeCompare(ecNomEleve(b.eleve), "fr"));
    return {
      titre: `${t?.test_name || "Test"} · ${dashboardClass.label} · P${Number(t?.period_number) || dashboardPeriod}`,
      entetes: ["Élève", "Résultat"],
      lignes: lignes.map(({ eleve, r }) => [ecNomEleve(eleve), ecResultatTest(r)])
    };
  }
  const e = dashboardEvaluations.find(x => x.id === ecRecapChoix.id);
  const { maximum, criteres, notes } = ecAvancementGrille(ecRecapChoix.id);
  const eleves = [...dashboardStudents].sort((a, b) => ecNomEleve(a).localeCompare(ecNomEleve(b), "fr"));
  return {
    titre: `${e?.label || "Évaluation"} · ${dashboardClass.label} · P${dashboardPeriod}`,
    entetes: ["Élève", ...criteres.map(c => `${c.label} / ${ecNombre(c.max_points)}`), "Note", "Barème"],
    lignes: eleves.map(el => {
      const siennes = notes.filter(n => n.student_id === el.id);
      const parCritere = criteres.map(c => {
        const n = siennes.find(x => x.criterion_id === c.id);
        return n && n.points != null ? ecNombre(n.points) : "";
      });
      const total = siennes.reduce((t, n) => t + (Number(n.points) || 0), 0);
      return [ecNomEleve(el), ...parCritere, siennes.length ? ecNombre(total) : "non noté", ecNombre(maximum)];
    })
  };
}

function ecDessinerRecap(panel) {
  const { label } = dashboardClass;
  const { evaluations, tests } = ecEvaluationsSuivies();
  const tableau = ecTableauRecap();
  let contenu;
  if (!ecNotesChargees) {
    contenu = `<p class="muted">Chargement des résultats…</p>`;
  } else if (tableau) {
    contenu = `<button type="button" class="ec-lien" id="ecRecapListe">‹ ${ecOngletRecap === "tests" ? "Liste des tests" : "Liste des évaluations"}</button>
      <h3 class="ec-recap-titre">${ecTexte(tableau.titre)}</h3>
      <div class="ec-tableau-defile"><table class="ec-tableau">
        <thead><tr>${tableau.entetes.map(h => `<th>${ecTexte(h)}</th>`).join("")}</tr></thead>
        <tbody>${tableau.lignes.length ? tableau.lignes.map(l => `<tr>${l.map(c => `<td>${ecTexte(c)}</td>`).join("")}</tr>`).join("")
          : `<tr><td colspan="${tableau.entetes.length}" class="ec-vide">Aucun résultat.</td></tr>`}</tbody>
      </table></div>
      <div class="ec-export">
        <button type="button" id="ecExportPdf">PDF</button>
        <button type="button" id="ecExportCsv">Tableur</button>
        <button type="button" id="ecExportMail">Courriel</button>
      </div>`;
  } else if (ecOngletRecap === "tests") {
    contenu = tests.length ? `<div class="ec-liste">${tests.map(t => {
      const n = new Set(ecResultatsTests.filter(r => r.session_id === t.id && EpsStudentResults.complete(r)).map(r => r.student_id)).size;
      return `<button type="button" class="ec-ligne" data-ec-recap-test="${ecTexte(t.id)}"><span><b>${ecTexte(t.test_name || "Test")}</b>
        <small>${ecPluriel(n, "résultat")}</small></span><em>›</em></button>`;
    }).join("")}</div>` : `<p class="ec-vide">Aucun test enregistré pendant cette période.</p>`;
  } else {
    contenu = evaluations.length ? `<div class="ec-liste">${evaluations.map(e => {
      const { evalues } = ecAvancementGrille(e.id);
      return `<button type="button" class="ec-ligne" data-ec-recap-eval="${ecTexte(e.id)}"><span><b>${ecTexte(e.label || "Évaluation")}</b>
        <small>${e.type === "FINALE" ? "finale" : "ponctuelle"} · ${ecPluriel(evalues, "élève")} noté${evalues > 1 ? "s" : ""}</small></span><em>›</em></button>`;
    }).join("")}</div>` : `<p class="ec-vide">Aucune évaluation créée pendant cette période.</p>`;
  }

  panel.innerHTML = `<section class="ec-ecran" id="ecRecap">
    ${ecBandeau(`${label} · Récapitulatif`, { sous: `Période ${dashboardPeriod}` })}
    <div class="ec-corps">
      ${ecPastilles("ec-onglet-recap", [["tests", "Tests"], ["evaluations", "Évaluations"]], ecOngletRecap)}
      ${contenu}
    </div></section>`;

  panel.querySelector("[data-ec-retour]").onclick = () => ecAller("evaluations");
  panel.querySelectorAll("[data-ec-onglet-recap]").forEach(b => b.onclick = () => {
    ecOngletRecap = b.dataset.ecOngletRecap; ecRecapChoix = null; renderClassDashboard();
  });
  panel.querySelectorAll("[data-ec-recap-test]").forEach(b => b.onclick = () => { ecRecapChoix = { type: "test", id: b.dataset.ecRecapTest }; renderClassDashboard(); });
  panel.querySelectorAll("[data-ec-recap-eval]").forEach(b => b.onclick = () => { ecRecapChoix = { type: "evaluation", id: b.dataset.ecRecapEval }; renderClassDashboard(); });
  document.getElementById("ecRecapListe")?.addEventListener("click", () => { ecRecapChoix = null; renderClassDashboard(); });
  if (tableau) {
    document.getElementById("ecExportPdf").onclick = () => ecImprimerTableau(tableau);
    document.getElementById("ecExportCsv").onclick = () => ecTelechargerCsv(tableau);
    document.getElementById("ecExportMail").onclick = () => ecEnvoyerCourriel(tableau);
  }
  if (!ecNotesChargees) ecChargerNotes().then(() => { if (vueClasse === "recap") renderClassDashboard(); });
}

// ---- Exports ----------------------------------------------------------------------------

const ecNomFichier = titre => String(titre).normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "export";

/** Le point-virgule et le BOM : c'est ce qu'attend Excel en francais. */
function ecTelechargerCsv(tableau) {
  const cellule = v => {
    const s = String(v ?? "");
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const texte = "﻿" + [tableau.entetes, ...tableau.lignes].map(l => l.map(cellule).join(";")).join("\r\n");
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(new Blob([texte], { type: "text/csv;charset=utf-8" }));
  lien.download = `${ecNomFichier(tableau.titre)}.csv`;
  document.body.appendChild(lien); lien.click(); lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
}

/** Une page propre a imprimer ou enregistrer en PDF, avec l'en-tete du lycee. */
function ecImprimerTableau(tableau) {
  const w = open("", "_blank");
  if (!w) { alert("Autorisez les fenêtres surgissantes pour enregistrer le PDF."); return; }
  const e = v => planningText(String(v ?? ""));
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${e(tableau.titre)}</title>
    <base href="${location.href.replace(/[^/]*$/, "")}">
    <style>@page{size:A4;margin:14mm}body{font:12px Arial,sans-serif;color:#173a57;margin:0}
    .tête{display:flex;align-items:center;border-bottom:3px solid #2E7CC4;padding-bottom:10px}
    .tête img{width:200px;max-height:70px;object-fit:contain}.tête div{margin-left:auto;text-align:right;line-height:1.5}
    h1{font-size:19px;color:#2E7CC4;margin:18px 0 10px}table{width:100%;border-collapse:collapse}
    th,td{border:1px solid #ccd9e2;padding:7px;text-align:left}th{background:#2E7CC4;color:#fff}
    tr:nth-child(even) td{background:#f4f8fc}.pied{margin-top:20px;color:#607b8d}
    button{margin-top:16px;padding:10px 16px;border:0;border-radius:8px;background:#2E7CC4;color:#fff;font-weight:700}
    @media print{button{display:none}}</style></head><body>
    <header class="tete"><img src="assets/lvh.jpeg" alt=""><div><b>Lycée Victor Hugo</b><br>Service EPS</div></header>
    <h1>${e(tableau.titre)}</h1>
    <table><thead><tr>${tableau.entetes.map(h => `<th>${e(h)}</th>`).join("")}</tr></thead>
    <tbody>${tableau.lignes.map(l => `<tr>${l.map(c => `<td>${e(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <p class="pied">Document généré le ${new Date().toLocaleDateString("fr-FR")} depuis l’espace EPS.</p>
    <button onclick="print()">Enregistrer / imprimer en PDF</button></body></html>`);
  w.document.close();
}

/** Le meme tableau dans le corps d'un courriel : la messagerie du poste choisit le destinataire. */
function ecEnvoyerCourriel(tableau) {
  const corps = [tableau.titre, "", tableau.entetes.join(" · "), ...tableau.lignes.map(l => l.join(" · "))].join("\n");
  location.href = `mailto:?subject=${encodeURIComponent(tableau.titre)}&body=${encodeURIComponent(corps)}`;
}

// ---- Documents a rendre -----------------------------------------------------------------

function ecDessinerDocuments(panel) {
  const { label } = dashboardClass;
  const eleves = [...dashboardStudents].sort((a, b) => ecNomEleve(a).localeCompare(ecNomEleve(b), "fr"));
  const actifs = documentsClasse.filter(d => !d.archived);
  const archives = documentsClasse.filter(d => d.archived);
  const rendu = (docId, eleveId) => rendusClasse.some(r => r.document_id === docId && r.student_id === eleveId && r.returned && !r.deleted);
  const nbRendus = docId => eleves.filter(e => rendu(docId, e.id)).length;
  const totalRendus = documentsClasse.reduce((t, d) => t + nbRendus(d.id), 0);
  const totalManquants = documentsClasse.reduce((t, d) => t + Math.max(0, eleves.length - nbRendus(d.id)), 0);
  const suivi = ecDocumentSuivi ? documentsClasse.find(d => d.id === ecDocumentSuivi) : null;

  let contenu;
  if (suivi) {
    contenu = `<div class="ec-suivi-tete"><button type="button" class="ec-retour-doux" id="ecFinSuivi" aria-label="Retour aux documents">←</button>
        <span><b>${ecTexte(suivi.title)}</b><small>${nbRendus(suivi.id)} / ${eleves.length} rendus · cliquez un élève pour changer son état</small></span></div>
      <div class="ec-liste">${eleves.map(e => {
        const ok = rendu(suivi.id, e.id);
        return `<button type="button" class="ec-rendu-ligne ${ok ? "ok" : "ko"}" data-ec-rendu="${ecTexte(e.id)}">
          <b>${ecTexte(ecNomEleve(e))}</b><span>${ok ? "✔ Rendu" : "○ Manquant"}</span></button>`;
      }).join("") || `<p class="ec-vide">Aucun élève dans la classe.</p>`}</div>
      <div class="ec-dialogue-actions">
        <button type="button" class="secondary" id="ecArchiverSuivi">${suivi.archived ? "Restaurer dans À rendre" : "Archiver ce document"}</button>
        <button type="button" id="ecFinSuivi2">Terminé</button>
      </div>`;
  } else if (ecDocumentsArchives) {
    contenu = archives.length ? `<div class="ec-liste">${archives.map(d => `<button type="button" class="ec-ligne" data-ec-doc="${ecTexte(d.id)}">
        <i class="ec-doc-icone">📄</i><span><b>${ecTexte(d.title)}</b><small>Créé le ${ecDateCourte(d.created_at)} · ${nbRendus(d.id)} / ${eleves.length} rendus</small></span><em>›</em></button>`).join("")}</div>
        <p class="ec-aide">Appui prolongé : modifier ou supprimer</p>`
      : `<div class="ec-vide-carte"><b>Aucun document classé pour le moment</b></div>`;
  } else if (!actifs.length) {
    contenu = `<button type="button" class="ec-vide-carte ec-cliquable" id="ecPremierDocument"><b>Ajouter le premier document</b>
      <span>Autorisation de sortie, fiche santé, coupon signé : cochez ensuite qui l’a rapporté.</span></button>`;
  } else {
    contenu = `<div class="ec-grille-docs" style="--colonnes:${actifs.length}">
        <div class="ec-grille-coin"><b>ÉLÈVES</b><small>${ecPluriel(eleves.length, "inscrit")}</small></div>
        ${actifs.map(d => `<button type="button" class="ec-grille-doc" data-ec-doc="${ecTexte(d.id)}"><b>${ecTexte(d.title)}</b>
          <small>${nbRendus(d.id)} / ${eleves.length} rendus</small></button>`).join("")}
        ${eleves.map(e => `<div class="ec-grille-nom"><b>${ecTexte(String(e.last_name || "").toUpperCase())}</b><small>${ecTexte(e.first_name || "")}</small></div>
          ${actifs.map(d => {
            const ok = rendu(d.id, e.id);
            return `<button type="button" class="ec-grille-case ${ok ? "ok" : "ko"}" data-ec-case="${ecTexte(d.id)}|${ecTexte(e.id)}"
              aria-label="${ecTexte(ecNomEleve(e))} · ${ecTexte(d.title)} : ${ok ? "rendu" : "manquant"}">${ok ? "✔ Rendu" : "○ Manquant"}</button>`;
          }).join("")}`).join("")}
        <div class="ec-grille-coin vide"></div>
        ${actifs.map(d => `<button type="button" class="secondary ec-grille-archiver" data-ec-archiver="${ecTexte(d.id)}">Archiver</button>`).join("")}
      </div>
      <p class="ec-aide">Faites glisser les documents · clic sur un titre : suivi · appui prolongé : modifier ou supprimer</p>`;
  }

  panel.innerHTML = `<section class="ec-ecran">
    ${ecBandeau(`${label} · Documents à rendre`, { ajout: true })}
    <div class="ec-corps">
      ${suivi ? "" : ecPastilles("ec-onglet-docs", [["rendre", `À rendre (${actifs.length})`], ["archives", `Archives · classés (${archives.length})`]], ecDocumentsArchives ? "archives" : "rendre")}
      ${suivi ? "" : `<div class="ec-stats">${ecStat(documentsClasse.length, "documents", "#185FA5")}${ecStat(totalRendus, "rendus", "#0F6E56")}${ecStat(totalManquants, "manquants", "#A32D2D")}</div>`}
      ${contenu}
    </div></section>`;

  panel.querySelector("[data-ec-retour]").onclick = () => suivi ? (ecDocumentSuivi = null, renderClassDashboard()) : ecAller("bord");
  panel.querySelector("[data-ec-ajout]").onclick = () => ajouterDocumentClasse();
  document.getElementById("ecPremierDocument")?.addEventListener("click", () => ajouterDocumentClasse());
  panel.querySelectorAll("[data-ec-onglet-docs]").forEach(b => b.onclick = () => { ecDocumentsArchives = b.dataset.ecOngletDocs === "archives"; renderClassDashboard(); });
  panel.querySelectorAll("[data-ec-doc]").forEach(b => {
    const doc = documentsClasse.find(d => d.id === b.dataset.ecDoc);
    b.onclick = () => { ecDocumentSuivi = doc.id; renderClassDashboard(); };
    ecAppuiLong(b, () => ecActionsDocument(doc));
  });
  panel.querySelectorAll("[data-ec-case]").forEach(b => b.onclick = async () => {
    const [docId, eleveId] = b.dataset.ecCase.split("|");
    b.disabled = true;
    await basculerRenduClasse(docId, eleveId);
    renderClassDashboard();
  });
  panel.querySelectorAll("[data-ec-rendu]").forEach(b => b.onclick = async () => {
    b.disabled = true;
    await basculerRenduClasse(suivi.id, b.dataset.ecRendu);
    renderClassDashboard();
  });
  panel.querySelectorAll("[data-ec-archiver]").forEach(b => b.onclick = () => basculerArchiveDocument(documentsClasse.find(d => d.id === b.dataset.ecArchiver)));
  const finSuivi = () => { ecDocumentSuivi = null; renderClassDashboard(); };
  document.getElementById("ecFinSuivi")?.addEventListener("click", finSuivi);
  document.getElementById("ecFinSuivi2")?.addEventListener("click", finSuivi);
  document.getElementById("ecArchiverSuivi")?.addEventListener("click", () => { ecDocumentSuivi = null; basculerArchiveDocument(suivi); });
}

function ecActionsDocument(doc) {
  if (!doc) return;
  ecActions(doc.title, "Actions sur le document", [
    { libelle: "Modifier les rendus", action: () => { ecDocumentSuivi = doc.id; renderClassDashboard(); } },
    { libelle: "Renommer", action: () => ecRenommerDocument(doc) },
    { libelle: doc.archived ? "Restaurer dans À rendre" : "Archiver", action: () => basculerArchiveDocument(doc) },
    { libelle: "Supprimer", danger: true, action: () => supprimerDocumentClasse(doc) }
  ]);
}

async function ecRenommerDocument(doc) {
  const titre = await ecDemanderTexte({ titre: "Modifier le document", etiquette: "Nom du document", valeur: doc.title });
  if (!titre || titre === doc.title) return;
  try {
    await modifierDocumentClasse(doc, { title: titre });
  } catch (e) { EpsDialog.alert(e.message); return; }
  renderClassDashboard();
}

// ---- Dispenses --------------------------------------------------------------------------

function ecDessinerDispenses(panel) {
  const { label } = dashboardClass;
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const toutes = dashboardDispenses.filter(d => !d.deleted);
  const enCours = toutes.filter(d => dispenseEnCours(d)).sort((a, b) => String(a.end_date).localeCompare(String(b.end_date)));
  const passees = toutes.filter(d => String(d.end_date) < aujourdhui).sort((a, b) => String(b.end_date).localeCompare(String(a.end_date)));
  const moi = typeof session !== "undefined" ? session?.user_id : null;
  const motif = d => (typeof motifLibelle === "function" ? motifLibelle(d.reason_kind) : "") || "";
  const carte = (d, actif) => `<button type="button" class="ec-dispense${actif ? " actif" : ""}" data-dispense="${ecTexte(d.id)}">
    <b>${ecTexte(ecNomEleve(ecEleve(d.student_id)))}</b>
    <small>${ecTexte([`Du ${ecJour(d.start_date)} au ${ecJour(d.end_date)}`, motif(d), d.reason, d.adapted_activities].filter(Boolean).join(" · "))}</small>
    ${d.user_id && moi && d.user_id !== moi ? `<em>Saisie par un collègue</em>` : ""}
  </button>`;
  const liste = ecFiltreDispenses === "En cours"
    ? `<div class="ec-titre-liste"><h3>EN COURS</h3></div>
       ${enCours.length ? enCours.map(d => carte(d, true)).join("")
         : `<button type="button" class="ec-vide-carte ec-cliquable" id="ecPremiereDispense"><b>Aucun élève dispensé</b><span>Cliquez pour en poser une</span></button>`}`
    : `<div class="ec-titre-liste"><h3>PASSÉES</h3></div>
       ${passees.length ? passees.map(d => carte(d, false)).join("") : `<p class="ec-vide">Aucune dispense terminée.</p>`}`;

  panel.innerHTML = `<section class="ec-ecran">
    ${ecBandeau(`${label} · Dispenses`, { ajout: true })}
    <div class="ec-corps">
      ${ecPastilles("ec-filtre-dispenses", [["En cours", "En cours"], ["Historique", "Historique"]], ecFiltreDispenses)}
      <div class="ec-stats">${ecStat(enCours.length, "en cours", "#0F6E56")}${ecStat(toutes.length, "cette année", "#0F6E56")}${ecStat(dashboardStudents.length, "élèves", "#0F6E56")}</div>
      <div class="ec-liste">${liste}</div>
      <p class="ec-aide">Clic : ouvrir la fiche · appui prolongé sur une de vos dispenses : la supprimer</p>
      <button type="button" class="ec-bouton-large" id="ajoutDispense">Saisir une dispense</button>
    </div></section>`;

  panel.querySelector("[data-ec-retour]").onclick = () => ecAller("bord");
  // Le formulaire complet de Sante (photo du justificatif comprise), la classe deja choisie.
  const nouvelle = () => { if (typeof openClassDispenses === "function") openClassDispenses(dashboardClass.row.id); };
  panel.querySelector("[data-ec-ajout]").onclick = nouvelle;
  document.getElementById("ajoutDispense").onclick = nouvelle;
  document.getElementById("ecPremiereDispense")?.addEventListener("click", nouvelle);
  panel.querySelectorAll("[data-ec-filtre-dispenses]").forEach(b => b.onclick = () => { ecFiltreDispenses = b.dataset.ecFiltreDispenses; renderClassDashboard(); });
  panel.querySelectorAll("[data-dispense]").forEach(b => {
    const d = toutes.find(x => x.id === b.dataset.dispense);
    b.onclick = () => { if (typeof ouvrirFichePourDispense === "function") ouvrirFichePourDispense(d, ecNomEleve(ecEleve(d.student_id))); };
    // Une dispense saisie par un collegue ne se supprime pas d'ici : la base la refuserait.
    if (!d.user_id || !moi || d.user_id === moi) ecAppuiLong(b, () => ecSupprimerDispense(d));
  });
}

async function ecSupprimerDispense(d) {
  if (!(await EpsDialog.confirm(`Supprimer la dispense de ${ecNomEleve(ecEleve(d.student_id))} ?`))) return;
  try {
    await apiFetch(`${SUPABASE_URL}/rest/v1/health_dispensations?id=eq.${d.id}`,
      { method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: new Date().toISOString() }) });
  } catch (e) { EpsDialog.alert(e.message || "Suppression impossible."); return; }
  dashboardDispenses = dashboardDispenses.filter(x => x.id !== d.id);
  renderClassDashboard();
}
