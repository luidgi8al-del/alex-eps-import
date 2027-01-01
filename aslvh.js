/*
 * Onglet ASLVH : licencies, creneaux, groupes, appels et statistiques.
 *
 * Sorti d'index.html. Script classique, comme les dix autres fichiers du site :
 * les fonctions restent accessibles depuis les autres fichiers sans rien exporter,
 * et ce fichier est charge avant le script principal qui s'en sert.
 */

// ---- Onglet UNSS : repertoire "Eleve LVH" (general) / "Licencies AS" (categorie, voeux,
// taille maillot). Prive au compte (pas de partage entre collegues, contrairement a
// Planning/Programmation) : synchronise juste avec l'app via le meme compte.
const UNSS_CATEGORIES = [
  { value: "BENJAMIN", label: "Benjamin" }, { value: "MINIME", label: "Minime" },
  { value: "CADET", label: "Cadet" }, { value: "JUNIOR", label: "Junior" }
];

function computeUnssCategory(birthDateEpochMillis, schoolYear) {
  if (!birthDateEpochMillis) return "MINIME";
  const birthYear = new Date(birthDateEpochMillis).getFullYear();
  const startYear = parseInt(String(schoolYear || "").slice(0, 4), 10) || new Date().getFullYear();
  const age = startYear - birthYear;
  if (age <= 12) return "BENJAMIN";
  if (age <= 14) return "MINIME";
  if (age <= 16) return "CADET";
  return "JUNIOR";
}
/**
 * Les categories UNSS se declinent au masculin et au feminin, et les competitions sont
 * separees : "Minime Fille" n'est pas la meme categorie que "Minime Garcon". Le sexe n'est
 * pas toujours renseigne (saisie manuelle, ancien import), on retombe alors sur la forme
 * epicene plutot que d'imposer le masculin.
 */
const UNSS_CATEGORY_LABELS = {
  BENJAMIN: { M: "Benjamin", F: "Benjamine", "": "Benjamin(e)" },
  MINIME:   { M: "Minime Garcon", F: "Minime Fille", "": "Minime" },
  CADET:    { M: "Cadet", F: "Cadette", "": "Cadet(te)" },
  JUNIOR:   { M: "Junior", F: "Juniore", "": "Junior(e)" }
};
function unssCategoryLabel(value, sex) {
  const formes = UNSS_CATEGORY_LABELS[value];
  if (!formes) return (UNSS_CATEGORIES.find(c => c.value === value) || {}).label || value;
  return formes[sex === "M" || sex === "F" ? sex : ""];
}

/** "Masculin", "M", "Garcon", "H" -> M ; "Feminin", "F", "Fille" -> F ; sinon inconnu. */
function normalizeSex(value) {
  const v = String(value || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!v) return "";
  if (v.startsWith("m") || v.startsWith("g") || v.startsWith("h")) return "M";
  if (v.startsWith("f")) return "F";
  return "";
}

function parseFrDate(value) {
  const m = (value || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const d = new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
  return isNaN(d.getTime()) ? null : d.getTime();
}
function formatFrDate(epochMillis) {
  if (!epochMillis) return "";
  const d = new Date(epochMillis);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

// "all" ne s'atteint plus depuis ASLVH : le repertoire complet vit dans Classe > Liste eleve.
let unssMode = "licensed"; // "all" | "licensed" | "slots" | "groups" | "appel" | "dates"
let unssStudents = [];
let unssGroups = [];
let unssAppelGroupId = null;
let unssAppelMembers = [];
let unssAppelPresence = {};
/** Dispenses en cours, rangees par eleve, pour prevenir a l'appel AS. */
let unssAppelDispenses = new Map();

/**
 * Le repertoire AS et les eleves de classe sont deux tables sans lien : la dispense est posee
 * sur l'eleve de classe, l'appel se fait sur le membre AS. On les rapproche par nom, prenom et
 * date de naissance - la meme cle que le versement d'une division dans une classe.
 */
function cleEleve(nom, prenom, naissance) {
  return [String(nom || "").trim().toLowerCase(),
          String(prenom || "").trim().toLowerCase(),
          naissance == null || naissance === "" ? "" : String(naissance)].join("|");
}

/** Les dispenses qui couvrent la date du jour, rangees par cle d'eleve. */
function dispensesDuJour(dispenses, elevesDeClasse, jour) {
  const parId = new Map();
  elevesDeClasse.forEach(e => parId.set(e.id, e));
  const index = new Map();
  dispenses.forEach(d => {
    if (d.deleted) return;
    if (!(d.start_date <= jour && d.end_date >= jour)) return;
    // Une dispense posee depuis le repertoire designe directement le membre AS : elle n'a pas
    // d'eleve de classe, et le rapprochement par nom ne s'applique donc pas.
    if (d.unss_student_id) { index.set("unss:" + d.unss_student_id, d); return; }
    const eleve = parId.get(d.student_id);
    if (!eleve) return;
    index.set(cleEleve(eleve.last_name, eleve.first_name, eleve.birth_date_epoch_millis), d);
  });
  return index;
}
// `var` est volontaire ici : initUnssTab est appelable dès le premier affichage de la page.
// Une déclaration `let` placée plus bas provoquait une zone morte temporelle lorsque l'onglet
// ASLVH était restauré ou cliqué pendant l'initialisation asynchrone.
var unssTabReady = false;

async function initUnssTab() {
  // Le repertoire s'affiche dans deux conteneurs : "Liste eleve" sous Classe et "Licencies AS"
  // ici. Ouvrir cet onglet apres avoir consulte la liste sous Classe laissait la cible sur
  // l'autre conteneur, masque : l'ecran restait vide sans la moindre explication. On la remet en
  // place avant toute verification, sinon meme un message d'erreur atterrirait au mauvais endroit.
  // Le repertoire general reutilise aussi ce module avec le mode "all". En entrant ensuite dans
  // ASLVH, ce mode restait memorise : les 1 800 eleves du repertoire apparaissaient avant que
  // l'utilisateur clique sur "Licencies AS". L'entree ASLVH doit toujours commencer sur cet onglet.
  unssMode = "licensed";
  unssCibleRendu = "unssList";
  viderAutreRendu("unssList");
  // Plus d'écran blanc pendant le chargement (environ 2 s auparavant) : un message tout de suite,
  // et la vérification de version lancée en même temps que les trois lectures, qui sont
  // indépendantes et se faisaient jusqu'ici l'une après l'autre.
  const liste = document.getElementById("unssList");
  if (liste && !liste.children.length) liste.innerHTML = `<div class="muted">Chargement des licenciés AS…</div>`;
  const [asSchema, ...lectures] = await Promise.all([
    apiFetch(`${SUPABASE_URL}/rest/v1/rpc/eps_as_roster_version`),
    ...[loadUnssStudents, loadUnssGroups, loadUnssSlots].map(lire => lire().then(() => null, erreur => erreur || Error("Lecture AS impossible")))
  ]);
  if (!asSchema.ok || await asSchema.json() !== 2) {
    document.getElementById("unssList").textContent="Mise à jour AS nécessaire : exécutez schema_as_roster.sql dans Supabase avant de gérer les groupes et appels.";
    return;
  }
  if (!unssTabReady) {
    document.getElementById("unssSubtabs").addEventListener("click", (e) => {
      const btn = e.target.closest(".subtabbtn");
      if (btn) showUnssTab(btn.dataset.unsstab);
    });
    unssTabReady = true;
  }
  const echec = lectures.find(Boolean);
  if (echec) throw echec;
  document.querySelectorAll("#unssSubtabs .subtabbtn").forEach(b =>
    b.classList.toggle("active", b.dataset.unsstab === "licensed")
  );
  renderUnssTab();
}

async function showUnssTab(mode) {
  unssMode = mode;
  globalThis.afficherTitrePage?.("unssSubtabs", { licensed: "Licenciés AS", slots: "Créneaux AS", groups: "Groupes AS" }[mode] || "");
  unssCibleRendu = "unssList";
  viderAutreRendu("unssList");
  unssAdmin = await estAdministrateur();
  // La reponse peut ne pas etre encore revenue quand on entre par un autre chemin que le
  // chargement initial : sans cette attente, l'ecran se dessinait comme si le creneau ne
  // portait rien, et les boutons Eleves / Appel / Bilan manquaient.
  await verifierCreneauPorteTout();
  // Un créneau peut avoir été créé depuis l'application pendant que le site restait ouvert.
  // Relire cette petite table à chaque ouverture de l'onglet évite de conserver l'ancienne
  // liste jusqu'à une synchronisation manuelle ou un rechargement complet.
  if (mode === "slots" || mode === "appel") {
    await verifierAffectationCreneaux();
    await loadUnssSlots();
  }
  if (mode === "dates") await loadUnssDates();
  // L'appel doit toujours relire les pointages : sinon un retour dans l'onglet peut reutiliser
  // une ancienne liste en memoire et afficher tous les eleves presents.
  if (creneauPorteTout && (mode === "appel" || (unssInscriptions.length === 0 && unssSeances.length === 0))) {
    await loadUnssInscriptions();
  }
  // Cache par defaut dans le HTML : ne le montrer que si la migration n'est pas encore
  // appliquee, plutot que de le retirer apres coup (evite l'apparition breve au chargement).
  const ongletGroupe = document.querySelector('#unssSubtabs [data-unsstab="groups"]');
  if (ongletGroupe) ongletGroupe.style.display = creneauPorteTout ? "none" : "";
  if (creneauPorteTout && unssMode === "groups") unssMode = "slots";
  // Changer de liste change son contenu : rester en page 7 n'aurait aucun sens.
  unssPage = 1;
  document.querySelectorAll("#unssSubtabs .subtabbtn").forEach(b => b.classList.toggle("active", b.dataset.unsstab === mode));
  fermerFenetreUnss();
  renderUnssTab();
}

async function loadUnssStudents() {
  if (tableSuivie("unss_students")) {
    const lecture = await modeHorsConnexion.lire("unss_students", {
      trier: (a, b) => String(a.last_name || "").localeCompare(String(b.last_name || ""))
        || String(a.first_name || "").localeCompare(String(b.first_name || ""))
    });
    unssStudents = lecture.rows;
    return;
  }
  // Lecture paginee : le repertoire d'un etablissement depasse le millier de lignes, et
  // PostgREST plafonne ce qu'il rend par requete.
  const res = await apiFetchAll(`${SUPABASE_URL}/rest/v1/unss_students?deleted=eq.false&select=*&order=last_name.asc,first_name.asc`);
  unssStudents = res.ok ? res.rows : [];
}

let unssSlots = [];
let affectationCreneauxActive = false;

async function verifierAffectationCreneaux() {
  try {
    const res = await apiFetch(`${SUPABASE_URL}/rest/v1/eps_schema_marks?name=eq.as_slot_assignments&select=name`);
    affectationCreneauxActive = res.ok && (await res.json()).length > 0;
  } catch { affectationCreneauxActive = false; }
  return affectationCreneauxActive;
}

function peutFaireAppelCreneau(slot) {
  return !affectationCreneauxActive || slot?.assigned_teacher_id === session?.user_id;
}

/**
 * Creneaux AS : l'offre d'activites de l'association sportive, parmi laquelle l'eleve
 * formule ses trois voeux. Distincte des groupes, qui sont les listes d'eleves reellement
 * inscrits une fois les voeux traites.
 */
async function loadUnssSlots() {
  unssSlots = await lireTable("unss_slots", "unss_slots?deleted=eq.false&select=*&order=activity_name.asc",
    { trier: (a, b) => String(a.activity_name || "").localeCompare(String(b.activity_name || "")) });
}

const UNSS_SLOT_DAYS = ["LUNDI", "MARDI", "MERCREDI", "JEUDI", "VENDREDI", "SAMEDI"];

/**
 * Menu deroulant des creneaux AS pour un voeu. [ancienLibelle] couvre les voeux saisis en
 * texte libre avant ce module : plutot que de les perdre silencieusement, on les propose en
 * tete de liste, signales comme ne correspondant a aucun creneau existant.
 */
function menuCreneaux(id, slotIdChoisi, ancienLibelle) {
  const orphelin = !slotIdChoisi && ancienLibelle
    ? `<option value="" selected>${unssText(ancienLibelle)} (ancien voeu, hors créneaux)</option>`
    : "";
  const vide = `<option value=""${!slotIdChoisi && !ancienLibelle ? " selected" : ""}>Aucun voeu</option>`;
  const options = unssSlots.map(slot =>
    `<option value="${slot.id}"${slot.id === slotIdChoisi ? " selected" : ""}>${unssText(unssSlotLabel(slot))}</option>`
  ).join("");
  if (unssSlots.length === 0) {
    // Sans value="", un <option> renvoie son texte : la phrase partait telle quelle dans
    // wish1_slot_id, et le serveur refusait la ligne entiere sans qu'on comprenne pourquoi.
    return `<select id="${id}" disabled><option value="">Aucun créneau AS. Créez-en dans l'onglet Créneaux AS.</option></select>`;
  }
  return `<select id="${id}">${orphelin}${vide}${options}</select>`;
}

/** Les intitules de creneau sont saisis a la main : ils repassent par un echappement HTML. */
function unssText(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

function unssSlotLabel(slot) {
  if (!slot) return "";
  const horaire = [slot.start_time, slot.end_time].filter(Boolean).join("-");
  return [slot.activity_name, capitaliseJour(slot.day_of_week), horaire, slot.location]
    .filter(Boolean).join(" · ");
}

function capitaliseJour(jour) {
  if (!jour) return "";
  return jour.charAt(0) + jour.slice(1).toLowerCase();
}

/** Calcule la prochaine occurrence du créneau sans dépendre du planning général. */
function prochaineSeanceCreneau(slot) {
  const jours = { dimanche:0, lundi:1, mardi:2, mercredi:3, jeudi:4, vendredi:5, samedi:6 };
  const cle = String(slot?.day_of_week || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const cible = jours[cle];
  if (cible === undefined) return null;
  const maintenant = new Date();
  let ecart = (cible - maintenant.getDay() + 7) % 7;
  const heure = normaliserHeureCreneau(slot.start_time);
  if (ecart === 0 && heure) {
    const [h, m] = heure.split(":").map(Number);
    if (maintenant.getHours() * 60 + maintenant.getMinutes() >= h * 60 + m) ecart = 7;
  }
  const date = new Date(maintenant);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + ecart);
  return {
    date,
    jour: new Intl.DateTimeFormat("fr-FR", { weekday:"long", day:"numeric", month:"long" }).format(date),
    annee: date.getFullYear()
  };
}

/** Supabase ou une ancienne saisie peuvent rendre HH:MM:SS ; input[type=time] attend HH:MM. */
function normaliserHeureCreneau(valeur) {
  // Accepte les formes deja rencontrees dans les anciennes donnees : 13:00:00, 13h00,
  // 13.00 et 13h. Le formulaire HTML, lui, recoit toujours la forme stricte HH:MM.
  const trouve = String(valeur || "").trim().match(/^(\d{1,2})(?:\s*[:hH.]\s*(\d{2}))?/);
  if (!trouve) return "";
  const heure = Math.min(23, Math.max(0, Number(trouve[1])));
  const minute = Math.min(59, Math.max(0, Number(trouve[2] || 0)));
  return `${String(heure).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

async function loadUnssGroups() {
  unssGroups = await lireTable("unss_groups",
    "unss_groups?deleted=eq.false&active=eq.true&select=*&order=activity_name.asc",
    { ou: g => g.active !== false,
      trier: (a, b) => String(a.activity_name || "").localeCompare(String(b.activity_name || "")) });
}

/**
 * Decoupe une longue liste en pages numerotees.
 *
 * Mille quatre cents eleves affiches d'un bloc, c'est une page interminable ou l'on ne retrouve
 * rien. On en montre cent a la fois.
 */
const TAILLE_PAGE_LISTE = 100;

/**
 * Boutons de navigation : les premieres et dernieres pages restent toujours accessibles, et une
 * fenetre suit la page courante. Au-dela d'une dizaine de pages, tout afficher ferait une ligne
 * de chiffres illisible.
 */
function paginationHtml(page, total, nom) {
  if (total <= 1) return "";
  const numeros = new Set([1, total]);
  for (let n = page - 2; n <= page + 2; n++) if (n >= 1 && n <= total) numeros.add(n);
  const tries = [...numeros].sort((a, b) => a - b);

  let html = `<div class="pagination">`;
  html += `<button class="secondary" data-${nom}-page="${page - 1}" ${page === 1 ? "disabled" : ""}>Précédent</button>`;
  let precedent = 0;
  tries.forEach(n => {
    if (n - precedent > 1) html += `<span class="paginationEcart">…</span>`;
    html += `<button class="${n === page ? "" : "secondary"}" data-${nom}-page="${n}">${n}</button>`;
    precedent = n;
  });
  html += `<button class="secondary" data-${nom}-page="${page + 1}" ${page === total ? "disabled" : ""}>Suivant</button>`;
  return html + `</div>`;
}

/** Rend cliquables les boutons produits par paginationHtml. */
function wirePagination(wrap, nom, onPage) {
  wrap.querySelectorAll(`[data-${nom}-page]`).forEach(btn => {
    btn.addEventListener("click", () => {
      const cible = parseInt(btn.dataset[nom + "Page"], 10);
      if (!isNaN(cible)) onPage(cible);
    });
  });
}

/**
 * Verse les eleves coches dans une classe.
 *
 * C'est une recopie, pas un deplacement : une classe garde ses propres eleves, ou vivent le
 * niveau EPS, les evaluations et les dispenses. Le repertoire reste la source, la classe en
 * prend une copie de travail.
 *
 * Les eleves deja presents dans la classe sont laisses de cote plutot que dupliques : on
 * reconnait un eleve a son nom, son prenom et sa date de naissance, les trois seuls champs
 * fiables a ce stade.
 */
/**
 * Fenetre de choix de la classe, creee une fois et reutilisee.
 *
 * Le choix passait par un prompt() du navigateur : il ne sait afficher que du texte, donc les
 * classes y etaient numerotees et il fallait taper un chiffre. On clique desormais la classe.
 */
function fenetreChoixClasse() {
  let voile = document.getElementById("classPickOverlay");
  if (voile) return voile;
  voile = document.createElement("div");
  voile.className = "searchOverlay ui-modal-overlay";
  voile.id = "classPickOverlay";
  voile.innerHTML = `<div class="searchSheet ui-modal">
    <div class="ui-modal-head"><div><small>ÉLÈVES</small><h2 id="classPickTitre">Ajouter à une classe</h2></div>
      <button class="ui-modal-close" id="classPickClose" aria-label="Fermer">×</button></div>
    <div class="ui-modal-body" id="classPickBody"></div></div>`;
  document.body.appendChild(voile);
  voile.querySelector("#classPickClose").addEventListener("click", () => fermerFenetreChoixClasse());
  voile.addEventListener("click", e => { if (e.target === voile) fermerFenetreChoixClasse(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && voile.classList.contains("open")) fermerFenetreChoixClasse();
  });
  return voile;
}

function fermerFenetreChoixClasse() {
  const voile = document.getElementById("classPickOverlay");
  if (!voile) return;
  // Un bouton encore focalise garderait le clavier dans une fenetre invisible.
  if (voile.contains(document.activeElement)) document.activeElement.blur();
  voile.classList.remove("open");
}

async function ouvrirChoixClassePourEleves() {
  if (selectionEleves.size === 0) return;
  const voile = fenetreChoixClasse();
  const corps = voile.querySelector("#classPickBody");
  voile.querySelector("#classPickTitre").textContent =
    `Ajouter ${selectionEleves.size} élève(s) à une classe`;
  corps.innerHTML = `<div class="muted">Chargement de vos classes...</div>`;
  voile.classList.add("open");

  const res = await apiFetchAll(`${SUPABASE_URL}/rest/v1/classes?deleted=eq.false&select=id,name,grade,class_number&order=name.asc`);
  if (!res.ok) { corps.innerHTML = `<div class="error">Impossible de lire vos classes.</div>`; return; }
  const classes = res.rows;
  if (classes.length === 0) {
    corps.innerHTML = `<div class="muted">Aucune classe. Créez-en une d'abord dans Création classe.</div>`;
    return;
  }
  corps.innerHTML = `<div class="muted" style="margin-bottom:8px">Cliquez la classe qui doit les recevoir.</div>`
    + `<div style="display:flex; flex-direction:column; gap:6px">`
    + classes.map(c => `<button class="secondary" data-classe="${planningText(c.id)}"
        style="margin-top:0; text-align:left">${planningText(c.name)}</button>`).join("")
    + `</div>`;
  corps.querySelectorAll("[data-classe]").forEach(btn => btn.addEventListener("click", () => {
    const classe = classes.find(c => c.id === btn.dataset.classe);
    // Deux clics de suite verseraient deux fois : on ferme la liste des l'appui.
    corps.querySelectorAll("[data-classe]").forEach(b => { b.disabled = true; });
    if (classe) verserDansClasse(classe, corps);
  }));
}

/**
 * Etape facultative proposee juste apres la creation d'une classe.
 *
 * La classe cible est deja connue : on ne redemande donc pas de la choisir. L'enseignant
 * choisit une division du repertoire, peut retirer quelques eleves, puis verse la selection.
 * La copie vers `students` passe par verserDansClasse(), qui elimine deja les doublons.
 */
async function proposerAjoutElevesApresCreation(classe) {
  const voile = fenetreChoixClasse();
  const corps = voile.querySelector("#classPickBody");
  voile.querySelector("#classPickTitre").textContent = `Classe ${classe.name} créée`;
  corps.innerHTML = `<div class="post-create-class-prompt">
    <span aria-hidden="true">👥</span>
    <h3>Voulez-vous ajouter des élèves maintenant ?</h3>
    <p>Choisissez une division du répertoire, puis gardez toute la division ou seulement certains élèves.</p>
    <div><button id="postClassYes">Ajouter des élèves</button>
    <button class="secondary" id="postClassNo">Plus tard</button></div>
  </div>`;
  voile.classList.add("open");
  corps.querySelector("#postClassNo").addEventListener("click", fermerFenetreChoixClasse);
  corps.querySelector("#postClassYes").addEventListener("click", async () => {
    corps.innerHTML = `<div class="muted">Chargement du répertoire des élèves...</div>`;
    try { await loadUnssStudents(); }
    catch { corps.innerHTML = `<div class="error">Impossible de lire le répertoire des élèves.</div>`; return; }
    afficherChoixDivisionApresCreation(classe, corps);
  });
}

function afficherChoixDivisionApresCreation(classe, corps) {
  const divisions = divisionsConnues(unssStudents);
  if (divisions.length === 0) {
    corps.innerHTML = `<div class="post-create-empty"><b>Aucune division disponible</b>
      <p>Importez d’abord les élèves dans l’onglet Élèves, puis utilisez « Ajouter dans une classe ».</p>
      <button class="secondary" id="postClassDone">Fermer</button></div>`;
    corps.querySelector("#postClassDone").addEventListener("click", fermerFenetreChoixClasse);
    return;
  }
  let division = divisions[0].nom;
  let coches = new Set();
  const dessiner = () => {
    const eleves = trierEleves(elevesDeLaDivision(unssStudents, division));
    corps.innerHTML = `<div class="post-create-students">
      <label>Division<select id="postClassDivision">${divisions.map(d =>
        `<option value="${planningText(d.nom)}"${d.nom === division ? " selected" : ""}>${planningText(d.nom)} (${d.effectif})</option>`
      ).join("")}</select></label>
      <div class="post-create-toolbar"><button class="secondary" id="postClassAll">${eleves.every(e => coches.has(e.id)) ? "Tout décocher" : "Toute la division"}</button>
        <span>${coches.size} élève(s) sélectionné(s)</span></div>
      <div class="post-create-roster">${eleves.map(e => `<label class="${coches.has(e.id) ? "selected" : ""}">
        <input type="checkbox" data-post-student="${e.id}"${coches.has(e.id) ? " checked" : ""}>
        <span><b>${planningText(e.last_name)} ${planningText(e.first_name)}</b>
        <small>${planningText(e.division || "Division non renseignée")} · ${formatFrDate(e.birth_date_epoch_millis) || "Naissance non renseignée"}</small></span>
      </label>`).join("")}</div>
      <div class="post-create-actions"><button id="postClassAdd"${coches.size ? "" : " disabled"}>Ajouter à ${planningText(classe.name)} (${coches.size})</button>
      <button class="secondary" id="postClassCancel">Annuler</button></div>
    </div>`;
    corps.querySelector("#postClassDivision").addEventListener("change", e => {
      division = e.target.value;
      // Une nouvelle division remplace la selection precedente : l'intention ici est de
      // remplir une classe depuis une division, pas de composer plusieurs groupes invisibles.
      coches = new Set();
      dessiner();
    });
    corps.querySelector("#postClassAll").addEventListener("click", () => {
      const tous = eleves.length > 0 && eleves.every(e => coches.has(e.id));
      eleves.forEach(e => { if (tous) coches.delete(e.id); else coches.add(e.id); });
      dessiner();
    });
    corps.querySelectorAll("[data-post-student]").forEach(box => box.addEventListener("change", () => {
      if (box.checked) coches.add(box.dataset.postStudent); else coches.delete(box.dataset.postStudent);
      dessiner();
    }));
    corps.querySelector("#postClassCancel").addEventListener("click", fermerFenetreChoixClasse);
    corps.querySelector("#postClassAdd").addEventListener("click", async () => {
      selectionEleves = new Set(coches);
      await verserDansClasse(classe, corps);
    });
  };
  dessiner();
}

/** Verse les eleves coches dans la classe choisie, en laissant de cote ceux qui y sont deja. */
async function verserDansClasse(classe, corps) {
  const echec = message => { corps.innerHTML = `<div class="error">${planningText(message)}</div>`; };
  corps.innerHTML = `<div class="muted">Ajout en cours dans ${planningText(classe.name)}...</div>`;

  const existantsRes = await apiFetchAll(
    `${SUPABASE_URL}/rest/v1/students?deleted=eq.false&class_id=eq.${classe.id}&select=last_name,first_name,birth_date_epoch_millis`);
  if (!existantsRes.ok) { echec("Impossible de lire les élèves de cette classe. Rien n'a été ajouté."); return; }
  const cle = e => [ (e.last_name || "").trim().toLowerCase(),
                     (e.first_name || "").trim().toLowerCase(),
                     e.birth_date_epoch_millis || "" ].join("|");
  const deja = new Set(existantsRes.rows.map(cle));

  const maintenant = new Date().toISOString();
  const aVerser = unssStudents.filter(e => selectionEleves.has(e.id) && !deja.has(cle(e)));
  const ignores = selectionEleves.size - aVerser.length;
  if (aVerser.length === 0) {
    // La ligne peut deja exister sur le serveur sans etre encore dans la copie locale : l'ancien
    // parcours ecrivait directement dans Supabase, tandis que Classe lit toujours IndexedDB.
    // Un rattrapage force repare ce decalage au lieu de laisser l'eleve invisible indefiniment.
    try { await modeHorsConnexion?.rattraper(); } catch { /* la prochaine ouverture reessaiera */ }
    corps.innerHTML = `<div class="muted">Ces ${ignores} élève(s) sont déjà dans `
      + `${planningText(classe.name)}. La copie locale vient d'être actualisée.</div>`
      + `<button id="classPickFini" style="margin-top:10px">Fermer</button>`;
    corps.querySelector("#classPickFini").addEventListener("click", () => fermerFenetreChoixClasse());
    return;
  }

  const creation = await apiFetch(`${SUPABASE_URL}/rest/v1/students`, {
    method: "POST",
    body: JSON.stringify(aVerser.map(e => ({
      id: crypto.randomUUID(), class_id: classe.id, user_id: session.user_id,
      last_name: e.last_name, first_name: e.first_name,
      // Les deux tables n'encodent pas le sexe pareil : le repertoire AS dit "M" ou "F", les
      // eleves de classe disent "GARCON" ou "FILLE". Recopier tel quel produisait une valeur
      // qu'aucune option de la liste ne reconnait - et le navigateur affichait alors la
      // premiere, "FILLE", pour tout le monde.
      sex: sexFromValue(e.sex) || "NON_PRECISE",
      birth_date_epoch_millis: e.birth_date_epoch_millis || null,
      student_email: e.student_email || null, parent1_email: e.parent_email || null,
      updated_at: maintenant, deleted: false
    })))
  });
  if (!creation.ok) { echec("Ajout non confirmé. Rien n'a été ajouté."); return; }
  // Versement en lot direct, mais l'onglet Classe lit la copie locale. Le rattrapage force
  // compare les identifiants recents et recupere tout de suite les lignes creees ci-dessus,
  // meme si une synchronisation plus ancienne avait deja avance son curseur.
  try {
    await modeHorsConnexion?.rattraper();
    await modeHorsConnexion?.synchroniser();
  } catch { /* la lecture suivante reessaiera */ }

  selectionEleves.clear();
  renderUnssTab();
  corps.innerHTML = `<div><strong>${aVerser.length} élève(s) ajouté(s) à `
    + `${planningText(classe.name)}.</strong></div>`
    + (ignores > 0 ? `<div class="muted">${ignores} déjà présent(s), laissé(s) de côté.</div>` : "")
    + `<button id="classPickFini" style="margin-top:10px">Fermer</button>`;
  corps.querySelector("#classPickFini").addEventListener("click", () => fermerFenetreChoixClasse());
}
/**
 * Colonnes de la Liste eleve, dans un ordre fixe.
 *
 * Un tableau plutot que des fiches : on vient y chercher tous les eleves d'une meme division,
 * et comparer une colonne suppose qu'elle soit toujours au meme endroit.
 */
const COLONNES_ELEVE = [
  { cle: "last_name", titre: "Nom", valeur: e => e.last_name || "" },
  { cle: "first_name", titre: "Prenom", valeur: e => e.first_name || "" },
  { cle: "birth", titre: "Naissance", valeur: e => e.birth_date_epoch_millis || 0,
    texte: e => formatFrDate(e.birth_date_epoch_millis) },
  { cle: "division", titre: "Division", valeur: e => e.division || "" },
  { cle: "sex", titre: "Sexe", valeur: e => e.sex || "",
    texte: e => ({ M: "Garcon", F: "Fille" })[e.sex] || "" },
  { cle: "student_email", titre: "Mail eleve", valeur: e => e.student_email || "" },
  { cle: "parent_email", titre: "Mail parent", valeur: e => e.parent_email || "" }
];

/** Colonne triee et sens du tri. La division en premier : c'est par elle qu'on regroupe. */
let triEleve = { cle: "division", croissant: true };
/** Eleves coches, conserves d'une page a l'autre : une selection ne doit pas s'evaporer. */
let selectionEleves = new Set();
/** Division affichee seule, "" pour toutes. Verser une classe entiere passe par la. */
let divisionFiltre = "";
/** Recherche conservee pendant que l'on coche plusieurs eleves successivement. */
let rechercheEleveFiltre = "";

/** Divisions presentes au repertoire, avec leur effectif, dans l'ordre ou on les lit. */
function divisionsConnues(eleves) {
  const compte = new Map();
  eleves.forEach(e => {
    const d = (e.division || "").trim();
    if (d) compte.set(d, (compte.get(d) || 0) + 1);
  });
  return [...compte.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "fr", { numeric: true, sensitivity: "base" }))
    .map(([nom, effectif]) => ({ nom, effectif }));
}

/** Eleves d'une division, quelle que soit la page affichee. */
function elevesDeLaDivision(eleves, division) {
  return eleves.filter(e => (e.division || "").trim() === division);
}

function trierEleves(eleves) {
  const colonne = COLONNES_ELEVE.find(c => c.cle === triEleve.cle) || COLONNES_ELEVE[0];
  const sens = triEleve.croissant ? 1 : -1;
  return [...eleves].sort((a, b) => {
    const va = colonne.valeur(a), vb = colonne.valeur(b);
    // Une division vide se range apres les autres, quel que soit le sens : elle n'est pas
    // une division "petite", c'est une information manquante.
    if (typeof va === "string" && typeof vb === "string") {
      if (!va && vb) return 1;
      if (va && !vb) return -1;
      const c = va.localeCompare(vb, "fr", { numeric: true, sensitivity: "base" });
      if (c !== 0) return c * sens;
    } else if (va !== vb) {
      return (va < vb ? -1 : 1) * sens;
    }
    // A valeur egale, l'ordre alphabetique evite qu'une ligne saute d'une page a l'autre.
    return (a.last_name || "").localeCompare(b.last_name || "", "fr")
      || (a.first_name || "").localeCompare(b.first_name || "", "fr");
  });
}

function tableauElevesHtml(eleves) {
  let html = `<div style="overflow-x:auto"><table class="eleveTable"><thead><tr>`;
  html += `<th class="eleveCoche"><input type="checkbox" id="cocheToutesPages" aria-label="Sélectionner ou désélectionner tous les élèves de cette page"${eleves.length&&eleves.every(e=>selectionEleves.has(e.id))?' checked':''}></th>`;
  COLONNES_ELEVE.forEach(c => {
    const actif = triEleve.cle === c.cle;
    html += `<th><button type="button" class="eleveTri${actif ? " actif" : ""}" data-tri="${c.cle}">`
      + `${planningText(c.titre)}${actif ? (triEleve.croissant ? " \u25B2" : " \u25BC") : ""}</button></th>`;
  });
  if (unssCibleRendu === "studentsDirectoryList") html += `<th class="eleveActionTitre">Action</th>`;
  html += `</tr></thead><tbody>`;
  eleves.forEach(e => {
    html += `<tr data-eleve="${e.id}"${selectionEleves.has(e.id) ? ' class="choisi"' : ""}>`
      + `<td class="eleveCoche"><input type="checkbox" aria-label="Sélectionner cet élève" data-coche="${e.id}"${selectionEleves.has(e.id) ? " checked" : ""}></td>`
      + COLONNES_ELEVE.map(c => `<td>${planningText(c.texte ? c.texte(e) : c.valeur(e))}</td>`).join("")
      + (unssCibleRendu === "studentsDirectoryList"
        ? `<td class="eleveAction"><button type="button" class="student-edit-button" data-directory-edit="${e.id}">✎ Modifier</button></td>`
        : "")
      + `</tr>`;
  });
  return html + `</tbody></table></div>`;
}

/** Page affichee du repertoire. Repart a la premiere des que la liste change de nature. */
let unssPage = 1;
/** Connu avant le rendu : le tableau se construit d'un bloc, il ne peut pas attendre. */
let unssAdmin = false;

/**
 * Choisir une liste AS et son format, comme dans l'APK. Les données sont relues en entier :
 * la recherche et la pagination affichées ne limitent jamais le téléchargement.
 */
function showLicenciesExport(eleveInitial = null) {
  const owner = session?.user_id;
  const lireTout = async (table, isCurrent) => {
    if (!isCurrent()) throw Error('Compte changé');
    const rows = tableSuivie(table) ? (await modeHorsConnexion.lire(table)).rows
      : await (async () => {
        const response = await apiFetchAll(`${SUPABASE_URL}/rest/v1/${table}?deleted=eq.false&select=*`);
        if (!response.ok) throw Error('Lecture indisponible');
        return response.rows;
      })();
    if (!isCurrent() || !Array.isArray(rows)) throw Error('Lecture interrompue');
    return rows.filter(row => !row.deleted);
  };
  // Bilan et présences : mêmes règles que AsBilanReport.kt, sur les données de cet appareil.
  const donneesBilan = async isCurrent => {
    const [students, slots, memberships, sessions, attendance, events] = await Promise.all(
      ['unss_students','unss_slots','unss_memberships','unss_sessions','unss_attendance','institution_calendar_events'].map(t => lireTout(t, isCurrent)));
    const outings = events.filter(estVraieDateAs).map(e => {
      const ids = lireDetailsDateAs(e.comment).participantStudentIds;
      return { label: e.label, date: Number(e.start_date_epoch_millis || 0), participants: Array.isArray(ids) ? ids.length : null };
    });
    return { students, slots, memberships, sessions, attendance, outings };
  };
  return EpsAsDownloads.open({
    isCurrent: () => !!owner && session?.user_id === owner,
    initialStudent: eleveInitial,
    bilan: {
      year: async isCurrent => EpsAsBilan.yearReport(await donneesBilan(isCurrent)),
      student: async (id, isCurrent) => {
        const data = await donneesBilan(isCurrent);
        const eleve = data.students.find(s => String(s.id) === String(id));
        if (!eleve) throw Error('Élève introuvable');
        return EpsAsBilan.studentAttendance(data, eleve);
      }
    },
    load: async isCurrent => {
      const read = async table => {
        if (!isCurrent()) throw Error('Compte changé');
        let rows;
        if (tableSuivie(table)) rows = (await modeHorsConnexion.lire(table)).rows;
        else {
          const response = await apiFetchAll(`${SUPABASE_URL}/rest/v1/${table}?deleted=eq.false&select=*`);
          if (!response.ok) throw Error('Lecture indisponible');
          rows = response.rows;
        }
        if (!isCurrent() || !Array.isArray(rows)) throw Error('Lecture interrompue');
        return rows.filter(row => !row.deleted);
      };
      const [students, slots, memberships] = await Promise.all([read('unss_students'),read('unss_slots'),read('unss_memberships')]);
      const groups = memberships.some(m => !m.slot_id || String(m.slot_id)==='0') ? await read('unss_groups') : [];
      return {students,slots,memberships,groups};
    },
    download: (data, format) => {
      if (format === 'xlsx') return EpsToolDocuments.download(data,'Excel');
      const canvas=document.createElement('canvas'), context=canvas.getContext('2d');
      context.font='9px Arial';
      const pages=EpsAsDownloads.pdfCommands(data,text=>context.measureText(String(text)).width,asPdfText);
      const name=data.title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-').toLowerCase();
      asDownloadBlob(asPdfDocument(pages),name+'.pdf');
    }
  });
}

function libelleVoeuExport(student, rang) {
  const texte = student[`wish${rang}`];
  if (texte) return texte;
  const slot = unssSlots.find(s => s.id === student[`wish${rang}_slot_id`]);
  return slot ? unssSlotLabel(slot) : "";
}

/**
 * Excel transforme spontanement les divisions comme 2-01 ou 1-07 en dates.
 * Une formule texte fermee conserve exactement le libelle affiche dans l'application.
 */
function classeTableurAs(student) {
  const valeur = String(student?.division || student?.school_class_label || student?.class_label || "");
  return valeur ? `="${valeur.replaceAll('"', '""')}"` : "";
}

function celluleCsvAs(valeur) {
  const texte = String(valeur ?? "");
  const formuleTexteSure = /^="(?:[^"]|"")*"$/.test(texte);
  const contenu = formuleTexteSure ? texte : texte.replace(/^[=+@-]/, "'$&");
  return `"${contenu.replaceAll('"', '""')}"`;
}

function exportLicenciesCsv(rows) {
  const lignes = [["Nom", "Prénom", "Classe / Division", "E-mail élève", "Taille maillot", "Vœu 1", "Vœu 2", "Vœu 3"],
    ...rows.map(s => [String(s.last_name || "").toUpperCase(), s.first_name || "", classeTableurAs(s), s.student_email || "", s.jersey_size || "", libelleVoeuExport(s, 1), libelleVoeuExport(s, 2), libelleVoeuExport(s, 3)])];
  const csv = "\ufeff" + lignes.map(r => r.map(celluleCsvAs).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `inscrits-as-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function printLicenciesPdf(rows) {
  const w = open("", "_blank");
  if (!w) { EpsDialog.alert("Autorisez les fenêtres surgissantes."); return; }
  w.document.write(`<html><head><meta charset=utf-8><title>Inscrits à l'AS</title><style>
    body{font:12px Arial;color:#123a59;padding:24px}
    header{background:#087dca;color:white;padding:18px;border-radius:12px}
    table{width:100%;border-collapse:collapse;margin-top:16px}
    th,td{border:1px solid #cad8e3;padding:6px;text-align:left;overflow-wrap:anywhere}
    @page{size:landscape;margin:12mm}
    @media print{button{display:none}}
  </style></head><body>
    <header><h1>Inscrits à l'association sportive</h1><p>${rows.length} élève(s) · ${new Date().toLocaleDateString("fr-FR")}</p></header>
    <table><tr><th>Nom</th><th>Prénom</th><th>Classe / Division</th><th>E-mail élève</th><th>Taille maillot</th><th>Vœu 1</th><th>Vœu 2</th><th>Vœu 3</th></tr>
    ${rows.map(s => `<tr><td>${unssText(String(s.last_name || "").toUpperCase())}</td><td>${unssText(s.first_name || "")}</td><td>${unssText(s.division || s.school_class_label || s.class_label || "")}</td><td>${unssText(s.student_email || "")}</td><td>${unssText(s.jersey_size || "")}</td><td>${unssText(libelleVoeuExport(s, 1))}</td><td>${unssText(libelleVoeuExport(s, 2))}</td><td>${unssText(libelleVoeuExport(s, 3))}</td></tr>`).join("")}
    </table>
    <button onclick="print()">Enregistrer / imprimer en PDF</button>
  </body></html>`);
  w.document.close();
}

/** Exporte la liste du seul créneau affiché, avec les informations utiles au professeur. */
function showCreneauExport(slot, rows) {
  document.getElementById("unssExportDialog")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "unssExportDialog";
  overlay.className = "unified-export-overlay";
  overlay.innerHTML = `<section class="unified-export-dialog"><header><i>${iconeActiviteAS(slot.activity_name)}</i><div><h3>${unssText(slot.activity_name)}</h3><p>${unssText(unssSlotLabel(slot))} · ${rows.length} élève(s)</p></div><button data-export-close>×</button></header><main>
    <h4>Télécharger la liste du créneau</h4>
    <button type="button" class="export-choice save" data-format="csv"><b>▦</b><span><strong>Excel</strong><small>Nom, prénom, classe, e-mail élève et catégorie</small></span><em>›</em></button>
    <button type="button" class="export-choice share" data-format="pdf"><b>▤</b><span><strong>PDF</strong><small>Fichier téléchargé directement</small></span><em>›</em></button>
    <button class="export-cancel" data-export-close>Annuler</button>
  </main></section>`;
  document.body.appendChild(overlay);
  overlay.querySelectorAll("[data-export-close]").forEach(b => b.onclick = () => overlay.remove());
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  overlay.querySelector('[data-format="csv"]').onclick = () => { overlay.remove(); exportCreneauCsv(slot, rows); };
  overlay.querySelector('[data-format="pdf"]').onclick = () => { overlay.remove(); downloadCreneauPdf(slot, rows); };
}

function exportCreneauCsv(slot, rows) {
  const lignes = [["Nom", "Prénom", "Classe", "E-mail élève", "Catégorie"], ...rows.map(s => [
    String(s.last_name || "").toUpperCase(), s.first_name || "", classeTableurAs(s),
    s.student_email || "", unssCategoryLabel(s.category, s.sex)
  ])];
  const csv = "\ufeff" + lignes.map(r => r.map(celluleCsvAs).join(";")).join("\r\n");
  const nom = String(slot.activity_name || "creneau-as").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `liste-${nom || "creneau-as"}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Encode le texte avec les caracteres acceptes par la police PDF standard WinAnsi. */
function asPdfText(value) {
  return String(value ?? "").normalize("NFC")
    .replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...")
    .replace(/œ/g, "oe").replace(/Œ/g, "OE").replace(/–|—/g, "-")
    .replace(/[^\x20-\xFF]/g, "?")
    .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** Produit un petit PDF autonome, sans ouvrir la fenetre d'impression du navigateur. */
function asPdfDocument(pages) {
  const objects = [null, "", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
  const kids = [];
  pages.forEach(content => {
    const pageId = objects.length;
    const contentId = pageId + 1;
    kids.push(`${pageId} 0 R`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(" ")}] >>`;

  let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([Uint8Array.from(pdf, char => char.charCodeAt(0) & 255)], { type: "application/pdf" });
}

function downloadCreneauPdf(slot, rows) {
  const professeur = slot.responsible_teacher || "Professeur non attribué";
  const entetes = ["Nom", "Prenom", "Classe", "E-mail eleve", "Categorie"];
  const donnees = rows.map(s => [
    String(s.last_name || "").toUpperCase(), s.first_name || "",
    s.division || s.school_class_label || s.class_label || "", s.student_email || "",
    unssCategoryLabel(s.category, s.sex)
  ]);
  const parPage = 22;
  const blocs = donnees.length ? Array.from({ length: Math.ceil(donnees.length / parPage) }, (_, i) => donnees.slice(i * parPage, (i + 1) * parPage)) : [[]];
  const x = [42, 178, 290, 360, 620];
  const limites = [22, 18, 11, 39, 22];
  const pages = blocs.map((lignes, pageIndex) => {
    const texte = (taille, px, py, valeur) => `BT /F1 ${taille} Tf ${px} ${py} Td (${asPdfText(valeur)}) Tj ET\n`;
    let contenu = "0.04 0.49 0.79 rg 36 507 770 52 re f\n";
    contenu += texte(20, 50, 540, slot.activity_name || "Créneau AS");
    contenu += texte(10, 50, 520, unssSlotLabel(slot));
    contenu += texte(10, 470, 540, `Enseignant : ${professeur}`);
    contenu += texte(9, 470, 522, `${rows.length} élève(s) · page ${pageIndex + 1}/${blocs.length}`);
    contenu += "0.91 0.96 0.99 rg 36 479 770 24 re f\n0.10 0.23 0.35 rg\n";
    entetes.forEach((entete, index) => { contenu += texte(9, x[index], 487, entete); });
    lignes.forEach((ligne, rowIndex) => {
      const y = 462 - rowIndex * 19;
      contenu += `0.82 0.87 0.91 RG 36 ${y - 5} 770 19 re S\n`;
      ligne.forEach((valeur, index) => {
        const court = String(valeur ?? "").length > limites[index] ? String(valeur).slice(0, limites[index] - 1) + "…" : valeur;
        contenu += texte(8, x[index], y, court);
      });
    });
    contenu += texte(8, 42, 26, `Document généré le ${new Date().toLocaleDateString("fr-FR")} · EPS LVH`);
    return contenu;
  });
  const nom = String(slot.activity_name || "creneau-as").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  const url = URL.createObjectURL(asPdfDocument(pages));
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = `liste-${nom || "creneau-as"}.pdf`;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Ceux dont le dossier n'est pas complet, tous ensemble : chaque carte ouvre la fiche pour
 * corriger (encaisser le paiement, recevoir le certificat), sans passer par la liste entiere. */
function ouvrirDocumentsManquants() {
  const panel = document.getElementById("unssPanel");
  ouvrirFenetreUnss();
  const concernes = unssStudents.filter(s => s.licensed && (s.payment_missing || s.medical_certificate_missing))
    .sort((a, b) => String(a.last_name || "").localeCompare(String(b.last_name || ""), "fr"));
  panel.classList.remove("as-full-panel");
  panel.classList.add("as-list-modal", "ui-modal-panel");
  panel.innerHTML = `<div class="as-list-modal-head ui-modal-head"><div><h2>Documents manquants</h2><small>${concernes.length} élève(s) concerné(s)</small></div><button type="button" class="ui-modal-close" id="unssDocsManquantsCloseBtn" aria-label="Fermer">×</button></div>
    <div class="as-list-modal-body ui-modal-body">${concernes.length === 0
      ? `<div class="muted">Plus aucun dossier incomplet.</div>`
      : concernes.map(s => `<button type="button" class="as-list-modal-row" data-fiche="${s.id}">
           <div>
             <div><strong>${unssText(String(s.last_name || "").toUpperCase())} ${unssText(s.first_name || "")}</strong></div>
             <small class="missing">${[s.payment_missing ? "⚠ Paiement manquant" : "", s.medical_certificate_missing ? "⚠ Certificat manquant" : ""].filter(Boolean).join(" · ")}</small>
           </div>
           <b>›</b></button>`).join("")
    }</div>`;
  panel.querySelectorAll("[data-fiche]").forEach(el => el.addEventListener("click", () => {
    const student = unssStudents.find(s => s.id === el.dataset.fiche);
    if (student) openUnssStudentPanel(student, true);
  }));
  document.getElementById("unssDocsManquantsCloseBtn").addEventListener("click", () => fermerFenetreUnss());
}

/** Les familles qui ont propose d'heberger, pour organiser un deplacement (competition, sortie).
 * Chaque carte ouvre la fiche pour voir/corriger la capacite, l'age et le sexe souhaites. */
function ouvrirHebergement() {
  const panel = document.getElementById("unssPanel");
  ouvrirFenetreUnss();
  const concernes = unssStudents.filter(s => s.licensed && s.host_available)
    .sort((a, b) => String(a.last_name || "").localeCompare(String(b.last_name || ""), "fr"));
  panel.classList.remove("as-full-panel");
  panel.classList.add("as-list-modal", "ui-modal-panel");
  panel.innerHTML = `<div class="as-list-modal-head ui-modal-head"><div><h2>Hébergement</h2><small>${concernes.length} famille(s) disponible(s)</small></div><button type="button" class="ui-modal-close" id="unssHebergementCloseBtn" aria-label="Fermer">×</button></div>
    <div class="as-list-modal-body ui-modal-body">${concernes.length === 0
      ? `<div class="muted">Aucune famille n'a proposé d'héberger pour l'instant.</div>`
      : concernes.map(s => `<button type="button" class="as-list-modal-row" data-fiche="${s.id}">
           <div>
             <div><strong>${unssText(String(s.last_name || "").toUpperCase())} ${unssText(s.first_name || "")}</strong></div>
             <small class="identity-meta">${unssText(s.division || s.school_class_label || s.class_label || "Classe non renseignée")} · ${unssText(unssCategoryLabel(s.category, s.sex))}</small>
             <small>🏠${s.host_capacity ? ` ${s.host_capacity} place(s)` : ""}${s.host_age_min || s.host_age_max ? ` · ${s.host_age_min || "?"}-${s.host_age_max || "?"} ans` : ""}${s.host_sex_pref ? ` · ${s.host_sex_pref === "F" ? "filles" : "garçons"}` : ""}</small>
           </div>
           <b>›</b></button>`).join("")
    }</div>`;
  panel.querySelectorAll("[data-fiche]").forEach(el => el.addEventListener("click", () => {
    const student = unssStudents.find(s => s.id === el.dataset.fiche);
    if (student) openUnssStudentPanel(student, true);
  }));
  document.getElementById("unssHebergementCloseBtn").addEventListener("click", () => fermerFenetreUnss());
}

function renderUnssTab() {
  if (unssMode === "slots") { renderUnssSlotsTab(); return; }
  if (unssMode === "groups") { renderUnssGroupsTab(); return; }
  if (unssMode === "appel") { renderUnssAppelTab(); return; }
  if (unssMode === "dates") { renderUnssDatesTab(); return; }
  const wrap = document.getElementById(unssCibleRendu);
  if (!wrap) return;
  // Liste eleve se lit en tableau : on y cherche une division entiere, pas une fiche.
  // Licencies AS garde ses cartes, ou l'on consulte les voeux et la taille de maillot.
  const enTableau = unssCibleRendu === "listeEleveList" || unssCibleRendu === "studentsDirectoryList";
  const brut = unssMode === "licensed" ? unssStudents.filter(s => s.licensed) : unssStudents;
  // Le filtre par division n'a de sens que sur le tableau : c'est la qu'on vient chercher une
  // classe entiere. Une division disparue du repertoire ne doit pas laisser un tableau vide.
  const divisions = enTableau ? divisionsConnues(brut) : [];
  if (divisionFiltre && !divisions.some(d => d.nom === divisionFiltre)) divisionFiltre = "";
  const parDivision = enTableau && divisionFiltre ? elevesDeLaDivision(brut, divisionFiltre) : brut;
  const rechercheNormalisee = chaineRecherche(rechercheEleveFiltre);
  const filtres = rechercheNormalisee
    ? parDivision.filter(e => chaineRecherche(`${e.last_name || ""} ${e.first_name || ""}`).includes(rechercheNormalisee))
    : parDivision;
  const rows = enTableau ? trierEleves(filtres) : filtres;
  const totalPages = Math.max(1, Math.ceil(rows.length / TAILLE_PAGE_LISTE));
  // Supprimer des eleves peut faire disparaitre la page courante sous les pieds.
  if (unssPage > totalPages) unssPage = totalPages;
  const debutPage = (unssPage - 1) * TAILLE_PAGE_LISTE;
  const rowsPage = rows.slice(debutPage, debutPage + TAILLE_PAGE_LISTE);
  let html = "";
  // Verser une classe entiere : on choisit sa division, puis on coche tout d'un geste. Sans
  // cela il fallait cliquer les eleves un par un, et une page de cent en melange plusieurs.
  if (enTableau) {
    const tousChoisis = rows.length > 0 && rows.every(e => selectionEleves.has(e.id));
    html += `<div class="student-directory-filters">
      <label class="student-directory-search">🔎<input id="rechercheEleveRepertoire" value="${planningText(rechercheEleveFiltre)}" placeholder="Rechercher un nom ou un prénom"></label>
      <label for="filtreDivision">Division</label>
      <select id="filtreDivision" style="margin-top:0; width:auto">
        <option value="">Toutes les divisions</option>
        ${divisions.map(d => `<option value="${planningText(d.nom)}"${d.nom === divisionFiltre ? " selected" : ""}>`
          + `${planningText(d.nom)} (${d.effectif})</option>`).join("")}
      </select>`;
    if (divisionFiltre) {
      html += `<button class="secondary" id="cocherDivision" style="margin-top:0">`
        + `${tousChoisis ? "Décocher" : "Cocher"} toute la division ${planningText(divisionFiltre)}`
        + ` (${rows.length})</button>`;
    }
    if (selectionEleves.size) {
      html += `<button class="secondary" id="viderSelection" style="margin-top:0">`
        + `Vider la sélection (${selectionEleves.size})</button>`;
    }
    html += `</div>`;
  }
  html += `<div style="display:flex; justify-content:flex-end; align-items:center; gap:8px; margin-bottom:10px; flex-wrap:wrap">`;
  // Recherche par nom/prenom : deja disponible sur la liste complete (filtres au-dessus), mais
  // absente des vues en cartes (Licencies AS, Tous les eleves) faute de place dans la barre.
  // Retrouver un licencie precis sans faire defiler toute la page.
  if (!enTableau) {
    html += `<label class="student-directory-search" style="flex:0 1 220px; margin-right:auto">🔎<input id="rechercheEleveRepertoire" value="${planningText(rechercheEleveFiltre)}" placeholder="Rechercher un nom ou un prénom"></label>`;
  }
  // Importer, ajouter et supprimer sont reserves a l'administrateur : ces actions touchent le
  // repertoire de tout l'etablissement. Corriger une fiche reste ouvert a chacun.
  // Un import CSV cree ou complete des fiches du repertoire general : il n'a pas sa place sur
  // Licencies AS, qui n'en est qu'un sous-ensemble filtre.
  if ((unssAdmin || unssCibleRendu === "studentsDirectoryList") && unssMode !== "licensed") {
    html += `<button class="secondary" id="unssImportBtn" style="margin-top:0">Importer CSV</button>`;
  }
  // La suppression porte exclusivement sur les coches, même si elles couvrent plusieurs pages/divisions.
  if (unssAdmin && unssMode !== "licensed" && enTableau) {
    html += `<button class="danger" id="unssDeleteSelectionBtn" style="margin-top:0;max-width:100%;white-space:normal" ${!selectionEleves.size || suppressionSelectionEnCours ? "disabled" : ""}>Supprimer la sélection (${selectionEleves.size})</button>`;
  }
  // Licencier un eleve ne cree personne : cela coche un eleve deja present, et reste ouvert.
  if (unssAdmin || unssMode === "licensed" || unssCibleRendu === "studentsDirectoryList") {
    html += `<button id="unssAddBtn" style="margin-top:0">${unssMode === "licensed" ? "Licencier un élève" : "Ajouter un élève"}</button>`;
  }
  // Retrouver d'un coup ceux dont le dossier n'est pas complet (paiement ou certificat manquant),
  // sans avoir a rouvrir chaque fiche pour le voir.
  if (unssMode === "licensed" && rows.some(s => s.payment_missing || s.medical_certificate_missing)) {
    html += `<button class="secondary" id="unssDocsManquantsBtn" style="margin-top:0">Document manquant</button>`;
  }
  // Retrouver d'un coup les familles qui ont propose d'heberger, pour un deplacement a organiser.
  if (unssMode === "licensed" && rows.some(s => s.host_available)) {
    html += `<button class="secondary" id="unssHebergementBtn" style="margin-top:0">Hébergement</button>`;
  }
  // L'administrateur confirme toutes les affectations en une seule opération : le serveur
  // regroupe les créneaux par élève et envoie un message distinct à chaque destinataire.
  if (unssMode === "licensed" && unssAdmin && rows.length > 0) {
    html += `<button class="secondary" id="unssGlobalEmailBtn" style="margin-top:0">E-mail</button>`;
  }
  // Telecharger la liste des inscrits : nom, prenom, classe/division, taille de maillot -
  // ce qu'on redonne au secretariat ou au club en fin d'annee.
  if (unssMode === "licensed" && rows.length > 0) {
    html += `<button class="secondary" id="unssExportBtn" style="margin-top:0">Télécharger</button>`;
  }
  // Verser une selection dans une classe : c'est le geste que le tableau doit rendre facile.
  if (enTableau) {
    html += `<button id="eleveVersClasseBtn" style="margin-top:0" ${selectionEleves.size ? "" : "disabled"}>`
      + `Ajouter dans une classe${selectionEleves.size ? ` (${selectionEleves.size})` : ""}</button>`;
  }
  html += `</div>`;

  if (rows.length === 0) {
    html += `<div class="muted">${unssMode === "licensed" ? "Aucun licencié AS. Cliquez sur \"Licencier un élève\" pour cocher un élève de Classe > Liste élève." : "Aucun élève dans le répertoire. Ajoutez-en un ou importez un CSV (nom, prénom, date de naissance)."}</div>`;
  } else {
    html += `<div class="muted" style="margin-bottom:8px">`
      + `${debutPage + 1}\u2013${debutPage + rowsPage.length} sur ${rows.length} élève(s)`
      + (enTableau && selectionEleves.size ? ` \u00b7 ${selectionEleves.size} selectionne(s)` : "")
      + `</div>`;
    html += paginationHtml(unssPage, totalPages, "unss");
    if (enTableau) {
      html += tableauElevesHtml(rowsPage);
    } else rowsPage.forEach(s => {
      const wishes = [s.wish1, s.wish2, s.wish3].filter(Boolean).join(", ");
      html += `<div class="card unssCard" data-edit="${s.id}">
        <div>
          <div><strong>${s.last_name} ${s.first_name}</strong></div>
          <div class="muted">${[unssCategoryLabel(s.category, s.sex), formatFrDate(s.birth_date_epoch_millis)].filter(Boolean).join(" · ")}${s.licensed && unssMode === "all" ? " · Licencié AS" : ""}</div>
          ${wishes ? `<div class="muted" style="font-size:12px">Voeux : ${wishes}</div>` : ""}
          ${unssMode === "licensed" && s.jersey_size ? `<div class="muted" style="font-size:12px">Taille maillot : ${s.jersey_size}</div>` : ""}
          ${unssMode === "licensed" && s.host_available ? `<div class="muted" style="font-size:12px">🏠 Peut héberger${s.host_capacity ? ` (${s.host_capacity})` : ""}${s.host_age_min || s.host_age_max ? ` · ${s.host_age_min || "?"}-${s.host_age_max || "?"} ans` : ""}${s.host_sex_pref ? ` · ${s.host_sex_pref === "F" ? "filles" : "garçons"}` : ""}</div>` : ""}
          ${unssMode === "licensed" && (s.payment_missing || s.medical_certificate_missing) ? `<div style="font-size:12px; color:#B3261E; font-weight:600">${[s.payment_missing ? "⚠ Paiement manquant" : "", s.medical_certificate_missing ? "⚠ Certificat manquant" : ""].filter(Boolean).join(" · ")}</div>` : ""}
        </div>
        ${unssAdmin ? `<button class="danger" data-delete="${s.id}" style="margin-top:0">Supprimer</button>` : ""}
      </div>`;
    });
    html += paginationHtml(unssPage, totalPages, "unss");
  }
  wrap.innerHTML = html;
  wrap.querySelectorAll("[data-tri]").forEach(btn => btn.addEventListener("click", () => {
    const cle = btn.dataset.tri;
    // Recliquer la meme colonne inverse le sens ; changer de colonne repart du croissant.
    triEleve = { cle, croissant: triEleve.cle === cle ? !triEleve.croissant : true };
    unssPage = 1;
    renderUnssTab();
  }));
  wrap.querySelectorAll("[data-coche]").forEach(box => box.addEventListener("change", () => {
    if (box.checked) selectionEleves.add(box.dataset.coche); else selectionEleves.delete(box.dataset.coche);
    renderUnssTab();
  }));
  wrap.querySelectorAll("[data-directory-edit]").forEach(btn => btn.addEventListener("click", e => {
    e.stopPropagation();
    const student = unssStudents.find(s => s.id === btn.dataset.directoryEdit);
    if (student) openUnssStudentPanel(student, false, true);
  }));
  wrap.querySelector("#unssExportBtn")?.addEventListener("click", () => showLicenciesExport());
  wrap.querySelector("#unssDocsManquantsBtn")?.addEventListener("click", () => ouvrirDocumentsManquants());
  wrap.querySelector("#unssHebergementBtn")?.addEventListener("click", () => ouvrirHebergement());
  wrap.querySelector("#unssGlobalEmailBtn")?.addEventListener("click", async () => {
    if (typeof showTab === "function") showTab("emails");
    await ouvrirEmailGlobalLicencies(brut);
  });
  const choixDivision = wrap.querySelector("#filtreDivision");
  if (choixDivision) choixDivision.addEventListener("change", () => {
    // Changer de division ne touche pas aux coches deja posees : on peut composer une classe
    // a partir de deux divisions sans repartir de zero.
    divisionFiltre = choixDivision.value;
    unssPage = 1;
    renderUnssTab();
  });
  const rechercheEleve = wrap.querySelector("#rechercheEleveRepertoire");
  if (rechercheEleve) rechercheEleve.addEventListener("input", () => {
    rechercheEleveFiltre = rechercheEleve.value;
    unssPage = 1;
    // Conserver le focus et le curseur pendant le redessin complet de la liste.
    const position = rechercheEleve.selectionStart;
    renderUnssTab();
    const nouveau = document.getElementById("rechercheEleveRepertoire");
    nouveau?.focus();
    nouveau?.setSelectionRange(position, position);
  });
  const cocherDivision = wrap.querySelector("#cocherDivision");
  if (cocherDivision) cocherDivision.addEventListener("click", () => {
    const dedans = elevesDeLaDivision(unssStudents, divisionFiltre);
    const tousChoisis = dedans.length > 0 && dedans.every(e => selectionEleves.has(e.id));
    dedans.forEach(e => { if (tousChoisis) selectionEleves.delete(e.id); else selectionEleves.add(e.id); });
    renderUnssTab();
  });
  const viderSelection = wrap.querySelector("#viderSelection");
  if (viderSelection) viderSelection.addEventListener("click", () => {
    selectionEleves.clear();
    renderUnssTab();
  });
  const cocheTout = wrap.querySelector("#cocheToutesPages");
  if(cocheTout){const boxes=[...wrap.querySelectorAll('[data-coche]')];cocheTout.indeterminate=boxes.some(box=>box.checked)&&!boxes.every(box=>box.checked)}
  if (cocheTout) cocheTout.addEventListener("change", () => {
    // Ne coche que la page affichee : cocher mille eleves d'un clic invisible serait piegeux.
    wrap.querySelectorAll("[data-coche]").forEach(box => {
      if (cocheTout.checked) selectionEleves.add(box.dataset.coche); else selectionEleves.delete(box.dataset.coche);
    });
    renderUnssTab();
  });
  const versClasse = wrap.querySelector("#eleveVersClasseBtn");
  if (versClasse) versClasse.addEventListener("click", () => ouvrirChoixClassePourEleves());

  wirePagination(wrap, "unss", page => {
    unssPage = page;
    renderUnssTab();
    wrap.scrollIntoView({ block: "start" });
  });

  const addBtn = document.getElementById("unssAddBtn");
  if (addBtn) addBtn.addEventListener("click", async () => {
    if (unssMode === "licensed") openUnssPickPanel();
    else if (await autoriserGestionRepertoire())
      openUnssStudentPanel(null, false, unssCibleRendu === "studentsDirectoryList");
  });
  const importBtn = document.getElementById("unssImportBtn");
  if (importBtn) importBtn.addEventListener("click", async () => {
    if (await autoriserGestionRepertoire()) unssFileInput().click();
  });
  wrap.querySelector("#unssDeleteSelectionBtn")?.addEventListener("click", supprimerSelectionRepertoire);
  wrap.querySelectorAll("[data-edit]").forEach(el => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-delete]")) return;
      const student = unssStudents.find(s => s.id === el.dataset.edit);
      if (student) openUnssStudentPanel(student, student.licensed);
    });
  });
  wrap.querySelectorAll("[data-delete]").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      try { await supprimerLigne("unss_students", btn.dataset.delete); }
      catch (erreur) { EpsDialog.alert(erreur.message); return; }
      await loadUnssStudents();
      renderUnssTab();
    });
  });
}

/**
 * Les boutons restent visibles dans le repertoire : si le contrôle du profil a échoué, les
 * faire disparaître ressemble à une suppression de fonction. Au clic, on relit les droits et
 * on explique clairement un refus réel. La base conserve dans tous les cas le dernier mot.
 */
async function autoriserGestionRepertoire() {
  const autorise = await estAdministrateur(true);
  unssAdmin = autorise;
  if (autorise) return true;
  EpsDialog.alert("L’import CSV, l’ajout manuel et la suppression du répertoire sont réservés à l’administrateur de l’établissement. Si vous êtes administrateur, vérifiez la connexion puis réessayez.");
  return false;
}

/**
 * Les exports de Pronote/SIECLE sortent en Windows-1252, pas en UTF-8. Lus en UTF-8, les
 * octets accentues deviennent U+FFFD : l'entete "Prenom" n'est alors plus reconnu et chaque
 * ligne est rejetee faute de prenom (l'import annonce alors 0 eleve importe).
 * On decode donc en UTF-8, et on retombe sur Windows-1252 des qu'un caractere est invalide.
 */
async function readCsvText(file) {
  const buffer = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(buffer);
  return utf8.includes("�") ? new TextDecoder("windows-1252").decode(buffer) : utf8;
}

let unssHiddenFileInput = null;
function unssFileInput() {
  if (unssHiddenFileInput) return unssHiddenFileInput;
  const input = document.createElement("input");
  input.type = "file"; input.accept = ".csv,text/csv"; input.style.display = "none";
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    const text = await readCsvText(file);
    await importUnssCsv(text, unssMode === "licensed");
    input.value = "";
  });
  document.body.appendChild(input);
  unssHiddenFileInput = input;
  return input;
}

/** Retire seulement les élèves cochés, par la même file hors connexion que les suppressions individuelles. */
let suppressionSelectionEnCours = false;
async function supprimerSelectionRepertoire() {
  if (suppressionSelectionEnCours || !selectionEleves.size) return;
  const owner = session?.user_id;
  if (!owner) return;
  const current = () => session?.user_id === owner;
  const ids = new Set([...selectionEleves].map(String));
  const choisis = unssStudents.filter(s => !s.deleted && ids.has(String(s.id)));
  if (!choisis.length) { EpsDialog.alert("Aucun élève disponible dans cette sélection. Actualisez le répertoire."); return; }
  suppressionSelectionEnCours = true;
  let supprimes = 0;
  let suppressionTentative = false;
  const bouton = document.getElementById("unssDeleteSelectionBtn");
  if (bouton) bouton.disabled = true;
  try {
    if (!await autoriserGestionRepertoire() || !current()) return;
    let adhesions;
    if (tableSuivie("unss_memberships")) {
      adhesions = (await modeHorsConnexion.lire("unss_memberships")).rows;
    } else {
      const response = await apiFetchAll(`${SUPABASE_URL}/rest/v1/unss_memberships?deleted=eq.false&select=student_id`);
      if (!response.ok) throw Error("Inscriptions indisponibles");
      adhesions = response.rows;
    }
    if (!current()) return;
    if (!Array.isArray(adhesions)) throw Error("Inscriptions indisponibles");
    const inscrits = new Set(adhesions.filter(m => !m.deleted).map(m => String(m.student_id)));
    const aSupprimer = choisis.filter(s => !s.licensed && !inscrits.has(String(s.id))
      && unssStudents.some(actuel => String(actuel.id) === String(s.id) && !actuel.deleted && !actuel.licensed));
    const preserves = choisis.length - aSupprimer.length;
    if (!aSupprimer.length) {
      EpsDialog.alert("Les élèves cochés sont licenciés AS ou déjà inscrits à une activité : ils sont conservés.");
      return;
    }
    const noms = aSupprimer.slice(0,10).map(s => `• ${s.last_name || ""} ${s.first_name || ""} (${s.division || s.school_class_label || s.class_label || "division non renseignée"})`).join("\n");
    const message = `Supprimer uniquement ${aSupprimer.length} élève(s) coché(s) du répertoire partagé ?\n\n${noms}`
      + (aSupprimer.length > 10 ? `\n… et ${aSupprimer.length - 10} autre(s) élève(s) coché(s).` : "")
      + (preserves ? `\n\n${preserves} élève(s) coché(s) sont conservés : licenciés AS ou inscrits à une activité.` : "")
      + "\n\nLes élèves non cochés restent inchangés. Cette suppression sera synchronisée avec les autres appareils.";
    if (!(await EpsDialog.confirm(message)) || !current()) return;
    for (const student of aSupprimer) {
      if (!current()) return;
      suppressionTentative = true;
      const response = await supprimerLigne("unss_students", student.id);
      if (!current()) return;
      if (response?.ok === false) throw Error("Suppression refusée");
      supprimes++;
      // Ne retirer une coche qu'après l'enregistrement réussi de cette suppression.
      for (const id of selectionEleves) if (String(id) === String(student.id)) selectionEleves.delete(id);
      unssStudents = unssStudents.filter(s => String(s.id) !== String(student.id));
    }
    EpsDialog.alert(`${supprimes} suppression(s) enregistrée(s).` + (preserves ? ` ${preserves} élève(s) coché(s) conservé(s) pour l’AS.` : ""));
  } catch (_) {
    if (current()) EpsDialog.alert(supprimes
      ? `${supprimes} suppression(s) enregistrée(s), puis l’opération s’est interrompue. Les autres élèves restent cochés ; réessayez.`
      : suppressionTentative ? "La suppression n’a pas pu être confirmée. Votre sélection est conservée ; synchronisez le répertoire avant de réessayer."
      : "Les droits ou les inscriptions AS n’ont pas pu être vérifiés. Aucun élève n’a été supprimé. Votre sélection est conservée.");
  } finally {
    suppressionSelectionEnCours = false;
    if (current()) renderUnssTab();
  }
}

/** Meme principe que le CSV Planning : intitules reconnus dans n'importe quel ordre. */
async function importUnssCsv(csv, markLicensed) {
  const lines = csv.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length === 0) return;
  const delimiter = (lines[0].split(";").length > lines[0].split(",").length) ? ";" : ",";
  // NFD separe la lettre de son accent, et on retire les accents : couvre tout l'alphabet
  // francais au lieu de la liste ecrite a la main. Le BOM d'un CSV Excel est retire aussi,
  // sinon la premiere colonne s'appellerait "﻿nom" et ne serait jamais reconnue.
  const norm = (v) => v.replace(/^﻿/, "").trim().toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    // "Classe d'origine" et "Classe d’origine" designent la meme colonne : le tableur choisit
    // l'apostrophe droite ou courbe selon l'humeur du logiciel qui a produit l'export.
    .replace(/['’]/g, " ")
    // "Ne(e) le" est la meme colonne que "Ne le" : la parenthese ne sert qu'a l'accord.
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ").trim();

  /**
   * Compare un en-tete a un intitule connu, au singulier pres.
   *
   * Les exports ecrivent "Mail parents" ou "Emails parents" selon le logiciel, et la colonne
   * restait muette pour un seul "s" - donc aucun mail parent n'etait importe, sans un mot.
   */
  const auSingulier = (v) => v.split(" ").map(m => m.replace(/s$/, "")).join(" ");
  const memeEntete = (entete, intitule) => auSingulier(entete) === auSingulier(intitule);
  const ALIASES = {
    nom: ["nom", "nom de famille", "lastname", "last name"],
    prenom: ["prenom", "firstname", "first name"],
    naissance: ["date de naissance", "date naissance", "naissance", "ddn", "ne le", "née le"],
    voeu1: ["voeu 1", "activite voeu 1", "activite 1", "voeu1"],
    voeu2: ["voeu 2", "activite voeu 2", "activite 2", "voeu2"],
    voeu3: ["voeu 3", "activite voeu 3", "activite 3", "voeu3"],
    emailEleve: ["email eleve", "mail eleve", "email"],
    emailParent: ["email parent", "mail parent", "emails parent", "emails parents"],
    sexe: ["sexe", "sex", "genre", "civilite"],
    // L'export d'etablissement nomme cette colonne de plusieurs facons selon le logiciel.
    division: ["division", "classe", "classe origine", "classe d origine", "groupe classe", "div"]
  };
  const header = lines[0].split(delimiter).map(norm);
  const idx = (key) => header.findIndex(h => ALIASES[key].some(intitule => memeEntete(h, intitule)));
  const iNom = idx("nom"), iPrenom = idx("prenom"), iNaissance = idx("naissance");
  const iVoeu1 = idx("voeu1"), iVoeu2 = idx("voeu2"), iVoeu3 = idx("voeu3");
  const iEmailEleve = idx("emailEleve"), iEmailParent = idx("emailParent");
  const iSexe = idx("sexe"), iDivision = idx("division");
  const hasHeader = iNom >= 0 || iPrenom >= 0;
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const schoolYear = (document.getElementById("schoolYear") || {}).value || "2026-2027";

  const rows = [];
  let ignorees = 0, entetesRepetees = 0;
  for (const line of dataLines) {
    const fields = line.split(delimiter).map(f => f.trim());
    const lastName = hasHeader ? (fields[iNom] || "") : (fields[0] || "");
    const firstName = hasHeader ? (fields[iPrenom] || "") : (fields[1] || "");
    if (!lastName || !firstName) { ignorees++; continue; }
    // Un export d'etablissement est parfois plusieurs extractions collees bout a bout : la
    // ligne d'entete reapparait alors au milieu du fichier, et creerait un eleve "Nom Prenom".
    if (ALIASES.nom.some(i => memeEntete(norm(lastName), i)) && ALIASES.prenom.some(i => memeEntete(norm(firstName), i))) {
      entetesRepetees++; continue;
    }
    const birthDate = iNaissance >= 0 ? parseFrDate(fields[iNaissance]) : null;
    // Ni identifiant ni categorie ici : le premier depend du rapprochement (une fiche reconnue
    // garde le sien), la seconde se deduit de la date de naissance au moment d'enregistrer.
    rows.push({
      last_name: lastName, first_name: firstName,
      birth_date_epoch_millis: birthDate,
      sex: iSexe >= 0 ? normalizeSex(fields[iSexe]) : "",
      division: iDivision >= 0 ? (fields[iDivision] || "").trim() : "",
      wish1: iVoeu1 >= 0 ? (fields[iVoeu1] || "") : "",
      wish2: iVoeu2 >= 0 ? (fields[iVoeu2] || "") : "",
      wish3: iVoeu3 >= 0 ? (fields[iVoeu3] || "") : "",
      student_email: iEmailEleve >= 0 ? (fields[iEmailEleve] || null) : null,
      parent_email: iEmailParent >= 0 ? (fields[iEmailParent] || null) : null
    });
  }

  // On ne cree plus a l'aveugle : on compare d'abord au repertoire, puis on montre ce qu'on
  // compte faire. Un export d'etablissement arrive rarement complet, et il faut pouvoir le
  // reimporter enrichi sans doubler tout le college.
  const rapport = ImportEleves.rapprocherEleves(unssStudents, rows);
  rapport.contexte = { markLicensed, schoolYear, ignorees, entetesRepetees };
  rapport.affectations = await analyserChangementsDeDivision(rapport);
  importEnCours = rapport;
  choixDivergences = {};
  choixAmbigus = {};
  choixAffectations = {};
  renderRapportImport();
}


// Les parties import, créneaux, groupes et dates AS sont dans aslvh-*.js (même portée globale).

// ---- UNSS > Appel : choisir un groupe, cocher present/absent, enregistrer une seance ----

/** Un appel enregistré localement n'est pas encore une autorisation d'envoyer ses absences. */
async function verifierAppelAvantEmails(sessionId) {
  const owner = session?.user_id;
  const verifierCompte = () => { if (!owner || session?.user_id !== owner) throw new Error('Le compte a changé. Rouvrez l’appel avant l’envoi.'); };
  verifierCompte();
  if (navigator.onLine === false) throw new Error('Une connexion est nécessaire pour confirmer l’appel avant l’envoi. Aucun e-mail envoyé.');
  const selection = r => String(r.session_id) === String(sessionId) && !r.deleted;
  const lirePresences = async () => modeHorsConnexion && tableSuivie('unss_attendance')
    ? (await modeHorsConnexion.lire('unss_attendance', {ou:selection})).rows.filter(selection)
    : unssPresences.filter(selection);
  const signature = rows => JSON.stringify(rows.map(r => [String(r.id), String(r.student_id), r.present]).sort((a,b) => a[0].localeCompare(b[0])));
  const attendues = structuredClone(await lirePresences());
  verifierCompte();
  if (!attendues.length || attendues.some(r => typeof r.present !== 'boolean') || new Set(attendues.map(r => String(r.student_id))).size !== attendues.length) {
    throw new Error('L’appel doit être rechargé et vérifié avant l’envoi. Aucun e-mail envoyé.');
  }
  if (modeHorsConnexion && tableSuivie('unss_attendance')) {
    // Une synchronisation déjà engagée peut avoir pris son lot avant la dernière correction.
    await modeHorsConnexion.synchroniser();
    verifierCompte();
    await modeHorsConnexion.synchroniser();
    verifierCompte();
  }
  const base = `${SUPABASE_URL}/rest/v1/`;
  const [appel, presences, messages] = await Promise.all([
    apiFetchAll(base + `unss_sessions?id=eq.${encodeURIComponent(sessionId)}&deleted=eq.false&select=id,user_id`),
    apiFetchAll(base + `unss_attendance?session_id=eq.${encodeURIComponent(sessionId)}&deleted=eq.false&select=id,student_id,present,user_id,session_id`),
    apiFetchAll(base + `unss_absence_email_queue?session_id=eq.${encodeURIComponent(sessionId)}&status=in.(pending,failed)&select=attendance_id`)
  ]);
  verifierCompte();
  if (!appel.ok || !presences.ok || !messages.ok) throw new Error('Impossible de confirmer l’appel sur le serveur. Aucun e-mail envoyé. Réessayez avec du réseau.');
  const ids = new Set(attendues.map(r => String(r.id)));
  if (!appel.rows.some(r => String(r.id) === String(sessionId) && r.user_id === owner)
    || presences.rows.some(r => r.user_id !== owner || String(r.session_id) !== String(sessionId))
    || signature(attendues) !== signature(presences.rows)
    || messages.rows.some(m => !ids.has(String(m.attendance_id)))) {
    throw new Error('Les corrections de l’appel ne sont pas encore confirmées sur le serveur. Aucun e-mail envoyé. Réessayez après synchronisation.');
  }
  if (signature(attendues) !== signature(await lirePresences())) throw new Error('L’appel a été modifié pendant la vérification. Réenregistrez-le avant l’envoi.');
  verifierCompte();
}

async function envoyerEmailsParentsAbsents(sessionId, bouton, resultat) {
  if (bouton.disabled) return false;
  bouton.disabled = true;
  resultat.textContent = "Synchronisation et vérification des présences…";
  try {
    await verifierAppelAvantEmails(sessionId);
    resultat.textContent = "Présences confirmées · envoi en cours…";
    // Les messages de CET appel seulement rejoignent la file des e-mails AS : envoi espacé,
    // arrêt au premier refus de Gmail, et fenêtre « E-mails envoyés » à la fin, même page fermée.
    const response = await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-absence-email`, {
      method: "POST", body: JSON.stringify({ sessionId, background: true })
    });
    const bilan = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(bilan.error || "Envoi impossible");
    if (bilan.queued) {
      resultat.textContent = `${bilan.total} e-mail(s) d’absence en cours d’envoi. Vous pouvez fermer : une fenêtre vous préviendra à la fin.`;
      globalThis.EpsEmailBackground?.suivre?.();
      bouton.remove();
      return true;
    }
    resultat.textContent = bilan.stopped
      ? `Gmail a refusé un message : envoi arrêté après ${bilan.sent || 0} e-mail(s). Réessayez dans quelques minutes ; personne ne le recevra deux fois.`
      : bilan.failed > 0
      ? `${bilan.sent || 0} e-mail(s) envoyé(s), ${bilan.failed} échec(s). Vous pourrez réessayer.`
      : bilan.sent > 0
        ? `${bilan.sent} e-mail(s) envoyé(s) aux parents.`
        : "Aucun nouvel e-mail à envoyer : message déjà envoyé, en cours d’envoi ou adresse parentale absente.";
    const echec = bilan.failed > 0 || bilan.stopped;
    if (!echec) bouton.remove(); else bouton.disabled = false;
    return !echec;
  } catch (erreur) {
    resultat.textContent = `L’appel reste enregistré, mais les e-mails n’ont pas été envoyés : ${erreur.message || "connexion indisponible"}.`;
    bouton.disabled = false;
    return false;
  }
}

/** Le bouton d'envoi n'est plus proposé quand tous les messages de cet appel sont déjà partis. */
async function emailsAbsenceAppelTermines(sessionId) {
  try {
    const lignes = await lireTable("unss_absence_email_queue",
      `unss_absence_email_queue?session_id=eq.${encodeURIComponent(sessionId)}&select=status`);
    return lignes.length > 0 && lignes.every(ligne => ["sent", "cancelled"].includes(ligne.status));
  } catch {
    // Si l'état ne peut pas être contrôlé, on conserve l'action : l'envoi serveur est idempotent.
    return false;
  }
}

let fermerMenuActionsAppelActif = null;

/**
 * Affiche les actions d'un appel au-dessus de la page.
 *
 * Le menu vivait auparavant dans le tableau. Comme ce tableau masque ce qui depasse afin de
 * conserver ses coins arrondis, le clic ouvrait bien le menu mais celui-ci restait invisible.
 * Le placer directement dans la page evite aussi le meme probleme sur tablette et mobile.
 */
function ouvrirMenuActionsAppel(ancre, actions) {
  fermerMenuActionsAppelActif?.();
  const menu = document.createElement("div");
  menu.className = "as-call-actions-popover";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Actions de l’appel");
  menu.innerHTML = `<strong>Actions de l’appel</strong><div class="as-call-actions-list"></div><small class="as-call-actions-result" aria-live="polite"></small>`;
  document.body.appendChild(menu);

  const liste = menu.querySelector(".as-call-actions-list");
  const resultat = menu.querySelector(".as-call-actions-result");
  const fermer = () => {
    document.removeEventListener("click", fermerSiExterieur, true);
    document.removeEventListener("keydown", fermerAvecEchap);
    menu.remove();
    ancre.setAttribute("aria-expanded", "false");
    if (fermerMenuActionsAppelActif === fermer) fermerMenuActionsAppelActif = null;
  };
  const fermerSiExterieur = event => {
    if (!menu.contains(event.target) && event.target !== ancre) fermer();
  };
  const fermerAvecEchap = event => {
    if (event.key === "Escape") { fermer(); ancre.focus(); }
  };
  fermerMenuActionsAppelActif = fermer;
  ancre.setAttribute("aria-expanded", "true");

  actions.forEach(action => {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.setAttribute("role", "menuitem");
    bouton.textContent = action.label;
    if (action.danger) bouton.classList.add("danger");
    bouton.addEventListener("click", async event => {
      event.stopPropagation();
      if (!action.keepOpen) fermer();
      await action.run?.(bouton, resultat, fermer);
    });
    liste.appendChild(bouton);
  });

  const rect = ancre.getBoundingClientRect();
  const largeur = Math.min(260, window.innerWidth - 24);
  menu.style.width = `${largeur}px`;
  const hauteur = menu.offsetHeight;
  menu.style.left = `${Math.max(12, Math.min(rect.right - largeur, window.innerWidth - largeur - 12))}px`;
  menu.style.top = `${Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - hauteur - 12))}px`;
  menu.querySelector("button")?.focus();
  setTimeout(() => document.addEventListener("click", fermerSiExterieur, true), 0);
  document.addEventListener("keydown", fermerAvecEchap);
}

/** Ouvre un nouvel appel ou une correction dans une vraie fenetre, jamais sous l'historique. */
function ouvrirEditeurAppel(creneau, seance = null) {
  const panel = document.getElementById("unssPanel");
  ouvrirFenetreUnss();
  panel.classList.remove("as-full-panel");
  panel.classList.add("as-list-modal", "as-call-modal", "ui-modal-panel");
  panel.innerHTML = `<div class="as-list-modal-head ui-modal-head"><div><h2>${seance ? "Modifier l’appel" : "Nouvel appel"}</h2><small>${unssText(creneau.activity_name)} · ${seance ? dateSeance(seance.date_epoch_millis) : "Aujourd’hui"}</small></div><button type="button" class="ui-modal-close" id="unssCallModalClose" aria-label="Fermer">×</button></div><div id="unssAppelBody" class="as-list-modal-body as-call-modal-body ui-modal-body"></div>`;
  document.getElementById("unssCallModalClose").addEventListener("click", () => fermerFenetreUnss());
  renderUnssAppelBody(creneau, seance);
}

function renderUnssAppelTab() {
  const wrap = document.getElementById("unssList");
  // Tant que le creneau ne porte pas tout, l'appel reste sur les groupes : on ne change pas
  // l'ecran sous les pieds d'une base qui n'a pas encore la colonne slot_id.
  if (!creneauPorteTout) { renderUnssAppelGroupes(); return; }

  // Même l'administrateur ne fait l'appel que de ses propres créneaux : son rôle lui permet
  // d'organiser et d'affecter, pas d'encombrer son écran avec les activités des collègues.
  const creneaux = unssSlots.filter(s => !s.deleted && peutFaireAppelCreneau(s));
  if (creneaux.length === 0) {
    wrap.innerHTML = `<div class="muted">Aucun créneau AS ne vous est affecté. Un administrateur peut vous
      attribuer un créneau depuis <strong>Créneaux AS → Modifier le créneau</strong>.</div>`;
    return;
  }
  if (!creneaux.some(s => s.id === unssAppelSlotId)) unssAppelSlotId = creneaux[0].id;
  const creneau = creneaux.find(s => s.id === unssAppelSlotId);
  const seances = seancesDuCreneau(unssAppelSlotId);
  const inscrits = elevesDuCreneau(unssAppelSlotId);
  const idsSeances = new Set(seances.map(s => String(s.id)));
  const bilanEleves = inscrits.map(e => {
    const lignes = unssPresences.filter(p => String(p.student_id) === String(e.id) && idsSeances.has(String(p.session_id)));
    const presents = lignes.filter(p => p.present).length;
    return { eleve: e, presents, absents: lignes.length - presents, total: lignes.length,
      taux: lignes.length ? Math.round(presents * 100 / lignes.length) : 0 };
  }).sort((a,b) => String(a.eleve.last_name || "").localeCompare(String(b.eleve.last_name || ""), "fr"));
  const totalPointages = bilanEleves.reduce((total, ligne) => total + ligne.total, 0);
  const totalPresents = bilanEleves.reduce((total, ligne) => total + ligne.presents, 0);
  const tauxGlobal = totalPointages ? Math.round(totalPresents * 100 / totalPointages) : 0;
  const prochaine = prochaineSeanceCreneau(creneau);
  const professeur = creneau.responsible_teacher || creneau.teacher_name || creneau.assigned_teacher_name || "Non renseigné";
  const horaire = [normaliserHeureCreneau(creneau.start_time), normaliserHeureCreneau(creneau.end_time)].filter(Boolean).join(" – ");
  const contenuHistorique = `<section class="as-call-panel">
      <div class="as-call-panel-head"><div><span class="as-call-eyebrow">HISTORIQUE</span><h2>Appels enregistrés</h2></div>
        <button id="unssNouvelAppel" class="as-call-primary" ${inscrits.length ? "" : "disabled"}><span>＋</span> Nouvel appel</button></div>
      ${inscrits.length === 0
        ? `<div class="as-call-empty">Aucun élève inscrit à ce créneau.
             Ajoutez-en depuis <strong>Créneaux AS</strong>.</div>`
        : seances.length === 0
          ? `<div class="as-call-empty">Aucun appel enregistré. Cliquez sur « Nouvel appel » pour commencer.</div>`
          : `<div class="as-history-table"><div class="as-history-row as-history-head"><span>Date</span><span>Créneau</span><span>Présents</span><span>Absents</span><span>Actions</span></div>${
              seances.map(s => {
                const pointees = unssPresences.filter(p => String(p.session_id) === String(s.id));
                const presents = pointees.filter(p => p.present).length;
                const absents = pointees.length - presents;
                return `<div class="as-history-row as-history-entry" data-seance="${s.id}" role="button" tabindex="0" aria-label="Ouvrir les actions de l’appel du ${unssText(dateSeance(s.date_epoch_millis))}"><span class="as-history-date"><b>${dateSeance(s.date_epoch_millis)}</b><small>${new Date(Number(s.date_epoch_millis)).getFullYear()}</small></span><span class="as-history-slot"><b>${unssText(horaire || "Horaire non renseigné")}</b><small>${unssText(creneau.location || "Lieu non renseigné")}</small></span><span><b class="as-call-count yes">${presents}</b></span><span><b class="as-call-count no">${absents}</b></span><div class="as-history-actions"><button type="button" class="as-history-actions-button" data-actions-seance="${s.id}" aria-haspopup="menu" aria-expanded="false">Actions <span aria-hidden="true">⌄</span></button></div></div>`;
              }).join("")}</div>`}
    </section>`;
  const contenuBilan = `<section class="as-attendance-summary as-call-panel">
      <div class="as-attendance-heading"><div><span class="as-call-eyebrow">ASSIDUITÉ</span><h2>Taux de présence</h2><p>${unssText(creneau.activity_name)} uniquement · ${seances.length} appel(s)</p></div><b>${inscrits.length}</b></div>
      ${bilanEleves.length ? `<div class="as-attendance-list">${bilanEleves.map(l => `<article><div><strong>${unssText(String(l.eleve.last_name || "").toUpperCase())} ${unssText(l.eleve.first_name || "")}</strong><small>${unssText(l.eleve.school_class_label || l.eleve.class_label || "")}</small></div><span>${l.presents} présent${l.presents>1?"s":""} · ${l.absents} absent${l.absents>1?"s":""}</span><b class="${l.taux < 60 ? "low" : l.taux < 80 ? "mid" : "good"}">${l.taux} %</b></article>`).join("")}</div>` : `<div class="muted">Aucun élève inscrit à ce créneau.</div>`}
    </section>`;

  wrap.innerHTML = `<div class="as-call-page">
    <nav class="as-call-breadcrumb" aria-label="Fil d’Ariane"><span>ASLVH</span><i>›</i><b>Appels</b></nav>
    <section class="as-slot-compact"><div class="as-slot-summary"><h1>${unssText(creneau.activity_name)} · ${unssText(capitaliseJour(creneau.day_of_week))}</h1><p><span>◷ ${unssText(horaire || "Horaire non renseigné")}</span><span>⌖ ${unssText(creneau.location || "Lieu non renseigné")}</span><span>♙ ${unssText(professeur)}</span></p></div><label class="as-slot-picker"><span>Changer de créneau</span><select id="unssAppelSlotSelect">${creneaux.map(s =>
      `<option value="${s.id}"${s.id === unssAppelSlotId ? " selected" : ""}>${unssText(unssSlotLabel(s))}</option>`).join("")}</select></label></section>
    <section class="as-call-kpis ui-indicator-grid"><button type="button" id="unssNouvelAppelMobile" class="as-mobile-call-action" ${inscrits.length ? "" : "disabled"}><b>APPEL</b><span>Faire l’appel</span></button><article id="unssAppelStudents" class="as-call-kpi-link as-call-kpi-students ui-indicator" role="button" tabindex="0" aria-label="Voir les ${inscrits.length} élèves inscrits"><i>♙</i><div><b>${inscrits.length}</b><span>Élèves inscrits</span></div></article><article id="unssAppelsEnregistres" class="as-call-kpi-link as-call-kpi-recorded ui-indicator" role="button" tabindex="0" aria-label="Accéder aux ${seances.length} appels enregistrés"><i>▣</i><div><b>${seances.length}</b><span>Appels enregistrés</span></div></article><article class="as-call-kpi-rate ui-indicator"><i class="as-rate-ring" style="--rate:${tauxGlobal * 3.6}deg"><em>${tauxGlobal}%</em></i><div><b>${tauxGlobal}%</b><span>Présence moyenne</span></div></article></section>
    <div class="as-call-layout"><main class="as-call-main"><div class="as-call-tabs"><button data-appel-vue="historique" class="${unssAppelVue === "historique" ? "active" : ""}">Appels enregistrés</button><button data-appel-vue="bilan" class="${unssAppelVue === "bilan" ? "active" : ""}">Taux de présence</button></div>${unssAppelVue === "bilan" ? contenuBilan : contenuHistorique}</main>
      <aside class="as-next-card"><span class="as-call-eyebrow">PROCHAINE SÉANCE</span>${prochaine ? `<div class="as-next-date"><b>${unssText(prochaine.jour)}</b><span>${prochaine.annee}</span></div>` : `<div class="as-next-date"><b>Date à définir</b></div>`}<dl><div><dt>◷ Horaire</dt><dd>${unssText(horaire || "Non renseigné")}</dd></div><div><dt>⌖ Lieu</dt><dd>${unssText(creneau.location || "Non renseigné")}</dd></div><div><dt>♙ Enseignant</dt><dd>${unssText(professeur)}</dd></div></dl><p class="as-next-note"><b>✓ Pense-bête</b><span>L’appel pourra être créé dès le début de la séance.</span></p></aside>
    </div></div>`;

  document.getElementById("unssAppelSlotSelect").addEventListener("change", (e) => {
    unssAppelSlotId = e.target.value;
    unssAppelVue = "historique";
    unssAppelPresence = {};
    renderUnssAppelTab();
  });
  const ouvrirInscrits = () => ouvrirListeInscritsCreneau(creneau, () => fermerFenetreUnss());
  document.getElementById("unssAppelStudents").addEventListener("click", ouvrirInscrits);
  document.getElementById("unssAppelStudents").addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); ouvrirInscrits(); }
  });
  wrap.querySelectorAll("[data-appel-vue]").forEach(b => b.addEventListener("click", () => { unssAppelVue = b.dataset.appelVue; renderUnssAppelTab(); }));
  const ouvrirNouvelAppel = () => {
    unssAppelMembers = elevesDuCreneau(unssAppelSlotId);
    unssAppelPresence = {};
    unssAppelMembers.forEach(e => { unssAppelPresence[e.id] = true; });
    chargerDispensesAppel().then(() => ouvrirEditeurAppel(creneau, null));
  };
  document.getElementById("unssNouvelAppel")?.addEventListener("click", ouvrirNouvelAppel);
  document.getElementById("unssNouvelAppelMobile")?.addEventListener("click", ouvrirNouvelAppel);
  // Supprimer un appel pointe par erreur (mauvaise date, doublon).
  //
  // Seule la seance est effacee, pas ses presences une par une : une presence dont la seance
  // n'est plus la n'est de toute facon jamais lue (bilans et taux partent des seances non
  // supprimees). Les effacer aussi envoyait une suppression par eleve, refusee des que la ligne
  // n'etait pas encore arrivee au serveur - et remplissait "Saisies a trancher" de refus.
  const supprimerAppel = async (seance, btn, fermerMenu = () => {}) => {
    if (!seance) return;
    if (!confirm(`Supprimer l'appel du ${dateSeance(seance.date_epoch_millis)} ? Les présences pointées ce jour-là ne seront plus comptées.`)) return;
    btn.disabled = true;
    try {
      await supprimerLigne("unss_sessions", seance.id);
    } catch (erreur) {
      btn.disabled = false;
      alert(erreur.message || "Appel non supprimé. Vérifiez la connexion.");
      return;
    }
    fermerMenu();
    unssPresences = unssPresences.filter(p => String(p.session_id) !== String(seance.id));
    unssSeances = unssSeances.filter(s => String(s.id) !== String(seance.id));
    renderUnssAppelTab();
  };
  const modifierAppel = seance => {
    if (!seance) return;
    unssAppelMembers = membresPourSeance(unssAppelSlotId, seance);
    unssAppelPresence = {};
    unssAppelMembers.forEach(e => {
      const pointee = unssPresences.find(p => String(p.session_id) === String(seance.id) && String(p.student_id) === String(e.id));
      unssAppelPresence[e.id] = pointee ? !!pointee.present : true;
    });
    chargerDispensesAppel().then(() => ouvrirEditeurAppel(creneau, seance));
  };
  const ouvrirActionsSeance = async (seance, ancre) => {
    if (!seance) return;
    const pointees = unssPresences.filter(p => String(p.session_id) === String(seance.id));
    const absents = pointees.filter(p => !p.present).length;
    const emailsDejaEnvoyes = absents > 0 && await emailsAbsenceAppelTermines(seance.id);
    ouvrirMenuActionsAppel(ancre, [
      { label: "Modifier l’appel", run: () => modifierAppel(seance) },
      ...(absents > 0 && !emailsDejaEnvoyes ? [{
        label: "Envoyer le mail d’absence",
        keepOpen: true,
        run: (bouton, resultat) => envoyerEmailsParentsAbsents(seance.id, bouton, resultat)
      }] : []),
      { label: "Supprimer l’appel", danger: true, keepOpen: true, run: (bouton, resultat, fermer) => supprimerAppel(seance, bouton, fermer) }
    ]);
  };
  wrap.querySelectorAll("[data-actions-seance]").forEach(btn => btn.addEventListener("click", async event => {
    event.stopPropagation();
    const seance = seances.find(s => String(s.id) === String(btn.dataset.actionsSeance));
    await ouvrirActionsSeance(seance, btn);
  }));
  wrap.querySelectorAll(".as-history-entry").forEach(ligne => {
    const ouvrir = () => {
      const seance = seances.find(s => String(s.id) === String(ligne.dataset.seance));
      const ancre = ligne.querySelector("[data-actions-seance]") || ligne;
      ouvrirActionsSeance(seance, ancre);
    };
    ligne.addEventListener("click", ouvrir);
    ligne.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); ouvrir(); }
    });
  });
  const ouvrirHistorique = () => {
    if (!seances.length) return;
    if (unssAppelVue !== "historique") {
      unssAppelVue = "historique";
      renderUnssAppelTab();
    }
    requestAnimationFrame(() => {
      document.querySelector(".as-call-main")?.scrollIntoView({ behavior: "smooth", block: "start" });
      // Avec un seul appel, le raccourci ouvre directement les trois actions attendues.
      if (seances.length === 1) document.querySelector(".as-history-entry")?.click();
    });
  };
  document.getElementById("unssAppelsEnregistres")?.addEventListener("click", ouvrirHistorique);
  document.getElementById("unssAppelsEnregistres")?.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); ouvrirHistorique(); }
  });
}

/**
 * Les eleves a pointer sur une seance deja enregistree.
 *
 * Un eleve inscrit cette semaine n'a rien a faire dans l'appel du mois dernier : il n'etait pas
 * la. On ne garde donc que ceux qui etaient deja inscrits a la date de la seance (l'inscription
 * porte sa date dans updated_at, posee a la creation et jamais retouchee ensuite), plus ceux qui
 * y ont deja ete pointes - un eleve retire du creneau depuis ne doit pas disparaitre d'un appel
 * passe qu'il faudrait corriger.
 */
function membresPourSeance(slotId, seance) {
  const tous = elevesDuCreneau(slotId);
  if (!seance) return tous;
  const quand = Number(seance.date_epoch_millis) || 0;
  const dateInscription = id => {
    const ligne = unssInscriptions.find(i => i.slot_id === slotId && i.student_id === id);
    return ligne ? new Date(ligne.updated_at || 0).getTime() : 0;
  };
  const dejaPointes = new Set(unssPresences
    .filter(p => String(p.session_id) === String(seance.id))
    .map(p => String(p.student_id)));
  const retenus = tous.filter(e => dejaPointes.has(String(e.id)) || dateInscription(e.id) <= quand);
  // Un eleve pointe a l'epoque mais retire du creneau depuis reste corrigeable.
  const manquants = unssStudents.filter(e => dejaPointes.has(String(e.id)) && !retenus.some(r => r.id === e.id));
  return [...retenus, ...manquants].sort((a, b) =>
    String(a.last_name || "").localeCompare(String(b.last_name || ""), "fr"));
}

/** Les dispenses du jour, pour prevenir qu'un eleve ne peut pas faire la seance. */
async function chargerDispensesAppel() {
  try {
    const jour = new Date().toISOString().slice(0, 10);
    const [dispenses, elevesDeClasse] = await Promise.all([
      lireTable("health_dispensations", "health_dispensations?deleted=eq.false&select=*"),
      lireTable("students", "students?deleted=eq.false&select=id,last_name,first_name,birth_date_epoch_millis")
    ]);
    unssAppelDispenses = dispensesDuJour(dispenses, elevesDeClasse, jour);
  } catch {
    unssAppelDispenses = new Map();
  }
}


/** L'ancien appel, par groupe. Reste en place tant que schema_as_creneaux.sql n'est pas passe. */
function renderUnssAppelGroupes() {
  const wrap = document.getElementById("unssList");
  wrap.innerHTML = `<label for="unssAppelGroupSelect">Groupe</label>
    <select id="unssAppelGroupSelect">
      <option value="">Choisir...</option>
      ${unssGroups.map(g => `<option value="${g.id}"${g.id === unssAppelGroupId ? " selected" : ""}>${unssText(g.activity_name)}</option>`).join("")}
    </select>
    <div id="unssAppelBody" style="margin-top:14px"></div>`;
  document.getElementById("unssAppelGroupSelect").addEventListener("change", async (e) => {
    unssAppelGroupId = e.target.value || null;
    await loadUnssAppelMembers();
    renderUnssAppelBody(null, null);
  });
  if (unssAppelGroupId) renderUnssAppelBody(null, null);
}


async function loadUnssAppelMembers() {
  unssAppelMembers = [];
  unssAppelPresence = {};
  if (!unssAppelGroupId) return;
  const memberships = await lireTable("unss_memberships",
    `unss_memberships?group_id=eq.${unssAppelGroupId}&deleted=eq.false&select=*`,
    { ou: m => m.group_id === unssAppelGroupId });
  const studentIds = memberships.map(m => m.student_id);
  if (studentIds.length === 0) return;
  unssAppelMembers = await lireTable("unss_students",
    `unss_students?id=in.(${studentIds.join(",")})&select=*&order=last_name.asc`,
    { ou: e => studentIds.includes(e.id),
      trier: (a, b) => String(a.last_name || "").localeCompare(String(b.last_name || "")) });
  unssAppelMembers.forEach(s => { unssAppelPresence[s.id] = true; });

  // Les dispenses arrivent de l'onglet Sante : un eleve dispense ne peut pas faire la seance,
  // et l'appel doit le dire avant qu'on le pointe present.
  try {
    const jour = new Date().toISOString().slice(0, 10);
    const [dispenses, elevesDeClasse] = await Promise.all([
      lireTable("health_dispensations", "health_dispensations?deleted=eq.false&select=*"),
      lireTable("students", "students?deleted=eq.false&select=id,last_name,first_name,birth_date_epoch_millis")
    ]);
    unssAppelDispenses = dispensesDuJour(dispenses, elevesDeClasse, jour);
  } catch {
    // Sans dispenses lisibles l'appel reste possible : mieux vaut un appel sans rappel qu'un
    // ecran bloque au bord d'un gymnase.
    unssAppelDispenses = new Map();
  }
}

function renderUnssAppelBody(creneau, seance) {
  const body = document.getElementById("unssAppelBody");
  if (!creneau && !unssAppelGroupId) { body.innerHTML = ""; return; }
  if (unssAppelMembers.length === 0) {
    body.innerHTML = creneau
      ? `<div class="muted">Aucun élève inscrit à ce créneau. Ajoutez-en depuis <strong>Créneaux AS</strong>.</div>`
      : `<div class="muted">Ce groupe n'a aucun membre. Ajoutez-en depuis l'onglet Groupe.</div>`;
    return;
  }
  // Une seance deja pointee se rouvre pour correction : on garde sa date, on ne la recree pas.
  const quand = seance ? Number(seance.date_epoch_millis) : Date.now();
  const todayLabel = new Date(quand).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const dispenseDe = s => unssAppelDispenses.get("unss:" + s.id)
    || unssAppelDispenses.get(cleEleve(s.last_name, s.first_name, s.birth_date_epoch_millis));
  const dispenses = unssAppelMembers.filter(dispenseDe);
  const dateFr = d => d ? new Date(d + "T12:00:00").toLocaleDateString("fr-FR") : "";
  const motif = d => (typeof motifLibelle === "function" ? motifLibelle(d.reason_kind) : "") || "";
  body.innerHTML = `<div class="muted" style="margin-bottom:10px">Appel du ${todayLabel}</div>` +
    (dispenses.length
      ? `<div class="card" style="border-left:3px solid var(--danger); margin-bottom:10px">
           <strong>${dispenses.length} élève(s) dispense(s) aujourd'hui</strong>
           <div class="muted">Ils ne peuvent pas faire la séance. Pointez-les selon leur présence
             au gymnase, mais ne les faites pas pratiquer.</div>
         </div>`
      : "") +
    unssAppelMembers.map(s => {
      const d = dispenseDe(s);
      return `
      <div class="unssCard" style="padding:8px 0${d ? "; background:#FDEEED" : ""}">
        <div>${s.last_name.toUpperCase()} ${s.first_name}${d
          ? `<div class="muted" style="font-size:12px; color:var(--danger)">Dispense jusqu'au ${dateFr(d.end_date)}${motif(d) ? ` · ${motif(d)}` : ""}${d.reason ? ` · ${d.reason}` : ""}</div>`
          : ""}</div>
        <div>
          <button data-present="${s.id}" style="margin-top:0; ${unssAppelPresence[s.id] ? "" : "background:var(--surface); color:var(--text); border:1px solid var(--border)"}">Présent</button>
          <button data-absent="${s.id}" class="${unssAppelPresence[s.id] ? "secondary" : "danger"}" style="margin-top:0">Absent</button>
        </div>
      </div>`; }).join("") +
    `<button id="unssAppelSaveBtn" style="margin-top:14px; width:100%">${seance ? "Enregistrer les corrections" : "Enregistrer l'appel"}</button>
     <div class="ok" id="unssAppelOk"></div>`;
  body.querySelectorAll("[data-present]").forEach(btn => btn.addEventListener("click", () => { unssAppelPresence[btn.dataset.present] = true; renderUnssAppelBody(creneau, seance); }));
  body.querySelectorAll("[data-absent]").forEach(btn => btn.addEventListener("click", () => { unssAppelPresence[btn.dataset.absent] = false; renderUnssAppelBody(creneau, seance); }));
  document.getElementById("unssAppelSaveBtn").addEventListener("click", async () => {
    const saveButton = document.getElementById("unssAppelSaveBtn");
    saveButton.disabled = true;
    try {
    // L'appel se fait dans un gymnase, c'est-a-dire souvent sans reseau. La seance et les
    // presences sont retenues ici et partiront a la reconnexion ; la seance d'abord, car une
    // presence qui arriverait seule designerait une seance inexistante.
    const sessionId = seance ? seance.id : crypto.randomUUID();
    const maintenant = new Date().toISOString();
    try {
      const ligneSeance = {
        id: sessionId, user_id: session.user_id,
        date_epoch_millis: quand, label: seance ? (seance.label || "") : "",
        updated_at: maintenant, deleted: false
      };
      if (creneau) ligneSeance.slot_id = creneau.id; else ligneSeance.group_id = unssAppelGroupId;
      await enregistrerLigne("unss_sessions", ligneSeance);
      if (creneau && !seance) unssSeances.unshift(ligneSeance);
      for (const eleve of unssAppelMembers) {
        // Corriger un appel modifie la ligne existante : en creer une seconde ferait compter
        // deux fois le meme eleve dans le bilan.
        const dejaLa = unssPresences.find(p => String(p.session_id) === String(sessionId) && String(p.student_id) === String(eleve.id));
        const lignePresence = {
          id: dejaLa ? dejaLa.id : crypto.randomUUID(), user_id: session.user_id,
          session_id: sessionId, student_id: eleve.id, present: !!unssAppelPresence[eleve.id],
          updated_at: maintenant, deleted: false
        };
        await enregistrerLigne("unss_attendance", lignePresence);
        if (dejaLa) Object.assign(dejaLa, lignePresence); else unssPresences.push(lignePresence);
      }
    } catch (erreur) {
      saveButton.disabled = false;
      throw new Error(erreur.message || "L'appel n'a pas pu être enregistré.");
    }
    const presents = unssAppelMembers.filter(eleve => !!unssAppelPresence[eleve.id]);
    const absents = unssAppelMembers.filter(eleve => !unssAppelPresence[eleve.id]);
    const fermerEtRafraichir = () => {
      unssAppelPresence = {};
      unssAppelVue = "historique";
      fermerFenetreUnss();
      if (creneau) renderUnssAppelTab();
    };
    if (!absents.length) {
      body.innerHTML = `<div class="as-call-save-choice"><strong>Appel enregistré · ${presents.length} présent${presents.length > 1 ? "s" : ""}</strong><p>Aucun élève absent.</p><div><button type="button" id="unssCallFinish">Terminer</button></div></div>`;
      document.getElementById("unssCallFinish").addEventListener("click", fermerEtRafraichir);
      return;
    }
    // L'appel est deja range. La fenetre demande maintenant si le professeur souhaite envoyer
    // les messages, puis se ferme quelle que soit l'option choisie.
    body.innerHTML = `<div class="as-call-save-choice"><strong>Appel enregistré · ${presents.length} présent${presents.length > 1 ? "s" : ""}</strong><p>${absents.length} absent${absents.length > 1 ? "s" : ""}. Souhaitez-vous prévenir les parents maintenant ?</p><div><button type="button" id="unssCallSendAbsence">Envoyer le mail aux absents</button><button type="button" class="secondary" id="unssCallSkipAbsence">Pas maintenant</button></div><small id="unssCallEmailResult"></small></div>`;
    document.getElementById("unssCallSkipAbsence").addEventListener("click", fermerEtRafraichir);
    document.getElementById("unssCallSendAbsence").addEventListener("click", async event => {
      const reussi = await envoyerEmailsParentsAbsents(sessionId, event.currentTarget, document.getElementById("unssCallEmailResult"));
      if (reussi) window.setTimeout(fermerEtRafraichir, 2500);
    });
    } finally {
      saveButton.disabled = false;
    }
  });
}
