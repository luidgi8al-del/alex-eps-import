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
  const asSchema = await apiFetch(`${SUPABASE_URL}/rest/v1/rpc/eps_as_roster_version`);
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
  await loadUnssStudents();
  await loadUnssGroups();
  await loadUnssSlots();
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
function showLicenciesExport() {
  const owner = session?.user_id;
  return EpsAsDownloads.open({
    isCurrent: () => !!owner && session?.user_id === owner,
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
  if (!w) { alert("Autorisez les fenêtres surgissantes."); return; }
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
      catch (erreur) { alert(erreur.message); return; }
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
  alert("L’import CSV, l’ajout manuel et la suppression du répertoire sont réservés à l’administrateur de l’établissement. Si vous êtes administrateur, vérifiez la connexion puis réessayez.");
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
  if (!choisis.length) { alert("Aucun élève disponible dans cette sélection. Actualisez le répertoire."); return; }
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
      alert("Les élèves cochés sont licenciés AS ou déjà inscrits à une activité : ils sont conservés.");
      return;
    }
    const noms = aSupprimer.slice(0,10).map(s => `• ${s.last_name || ""} ${s.first_name || ""} (${s.division || s.school_class_label || s.class_label || "division non renseignée"})`).join("\n");
    const message = `Supprimer uniquement ${aSupprimer.length} élève(s) coché(s) du répertoire partagé ?\n\n${noms}`
      + (aSupprimer.length > 10 ? `\n… et ${aSupprimer.length - 10} autre(s) élève(s) coché(s).` : "")
      + (preserves ? `\n\n${preserves} élève(s) coché(s) sont conservés : licenciés AS ou inscrits à une activité.` : "")
      + "\n\nLes élèves non cochés restent inchangés. Cette suppression sera synchronisée avec les autres appareils.";
    if (!confirm(message) || !current()) return;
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
    alert(`${supprimes} suppression(s) enregistrée(s).` + (preserves ? ` ${preserves} élève(s) coché(s) conservé(s) pour l’AS.` : ""));
  } catch (_) {
    if (current()) alert(supprimes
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

// ---- Import du repertoire : ce qu'on compte faire, avant de le faire ----
//
// Trois decisions restent au professeur, et aucune n'est prise a sa place : arbitrer une valeur
// qui differe, dire qui est qui quand deux homonymes se ressemblent, et valider l'ensemble.
// Tant qu'il n'a pas valide, rien n'est envoye.

let importEnCours = null;
let choixDivergences = {};   // "indexReconnu|champ" -> "nouvelle"
let choixAmbigus = {};       // "indexAmbigu" -> id d'un eleve existant, ou "nouveau"
let choixAffectations = {};  // index reconnu -> conserver, deplacer, retirer ou ajouter

function divisionVersClasse(division) {
  const brut = ImportEleves.texteNormalise(division).replace(/\s+/g, "");
  const morceaux = brut.match(/^(6|5|4|3|2|1|t)(?:e|eme|nde|ere|le)?[.\-_]?(\d{1,2})$/i);
  if (!morceaux) return null;
  const grades = { "6": "SIXIEME", "5": "CINQUIEME", "4": "QUATRIEME", "3": "TROISIEME",
    "2": "SECONDE", "1": "PREMIERE", t: "TERMINALE" };
  return { grade: grades[morceaux[1].toLowerCase()], numero: Number(morceaux[2]) };
}

function memeEleveDeClasse(repertoire, eleve) {
  return ImportEleves.texteNormalise(repertoire.last_name) === ImportEleves.texteNormalise(eleve.last_name)
    && ImportEleves.texteNormalise(repertoire.first_name) === ImportEleves.texteNormalise(eleve.first_name)
    && (ImportEleves.estVide(repertoire.birth_date_epoch_millis)
      || ImportEleves.estVide(eleve.birth_date_epoch_millis)
      || ImportEleves.memeValeur("birth_date_epoch_millis", repertoire.birth_date_epoch_millis,
        eleve.birth_date_epoch_millis));
}

/** Prepare les propositions, sans changer la moindre affectation. */
async function analyserChangementsDeDivision(rapport) {
  const changements = rapport.reconnus.map((reconnu, index) => ({ reconnu, index,
    divergence: reconnu.divergences.find(d => d.champ === "division") })).filter(x => x.divergence);
  if (!changements.length) return [];
  try {
    const [classesRes, elevesRes] = await Promise.all([
      apiFetchAll(`${SUPABASE_URL}/rest/v1/classes?deleted=eq.false&select=id,name,grade,class_number`),
      apiFetchAll(`${SUPABASE_URL}/rest/v1/students?deleted=eq.false&select=*`)
    ]);
    if (!classesRes.ok || !elevesRes.ok) return [];
    const classes = classesRes.rows;
    return changements.map(({ reconnu, index, divergence }) => {
      const correspondance = divisionVersClasse(divergence.nouvelle);
      const destinations = correspondance ? classes.filter(c =>
        baseSchoolLevel(c.grade) === correspondance.grade && Number(c.class_number) === correspondance.numero) : [];
      const fiches = elevesRes.rows.filter(e => memeEleveDeClasse(reconnu.existant, e));
      const classeParId = new Map(classes.map(c => [c.id, c]));
      return { index, eleve: reconnu.existant, ancienne: divergence.ancienne, nouvelle: divergence.nouvelle,
        fiches, classesActuelles: [...new Set(fiches.map(e => classeParId.get(e.class_id)?.name).filter(Boolean))],
        destination: destinations.length === 1 ? destinations[0] : null,
        destinationAmbigue: destinations.length > 1 };
    }).filter(a => a.fiches.length || a.destination);
  } catch { return []; }
}

function valeurLisible(champ, valeur) {
  if (valeur === null || valeur === undefined || valeur === "") return "(vide)";
  // Heure locale, comme partout ailleurs dans le repertoire : forcer UTC affichait la veille.
  if (champ === "birth_date_epoch_millis") return formatFrDate(valeur) || String(valeur);
  return String(valeur);
}

function nomComplet(e) {
  return `${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim();
}

function renderRapportImport() {
  // Le repertoire s'affiche dans deux conteneurs selon l'onglet : "Liste eleve" sous Classe, et
  // "Licencies AS" sous ASLVH. Le recapitulatif doit prendre la place de celui qui est visible,
  // sinon il s'ecrit dans un element masque et le professeur ne voit rien se passer.
  const wrap = document.getElementById(unssCibleRendu) || document.getElementById("unssList");
  const r = importEnCours;
  if (!r) return;
  const chiffres = r.resume;

  let html = `<div class="card">
    <div class="top"><h2 style="margin:0">Import : ce qui va être fait</h2>
      <button class="secondary" id="importAnnuler" style="margin-top:0">Annuler</button></div>
    <ul class="tight" style="margin:10px 0 0; padding-left:18px">
      <li><strong>${chiffres.reconnus}</strong> élève(s) reconnu(s)</li>
      <li><strong>${chiffres.completes}</strong> fiche(s) completee(s)</li>
      <li><strong>${chiffres.divergences}</strong> divergence(s) à vérifier</li>
      <li><strong>${chiffres.nouveaux}</strong> nouvel(s) élève(s)</li>
      <li><strong>${chiffres.ambigus}</strong> cas ambigu(s) à trancher</li>
      <li><strong>0</strong> doublon créé</li>
    </ul>
    <div class="muted" style="margin-top:8px">${r.absentsDuFichier.length} élève(s) du répertoire
      ne figurent pas dans ce fichier : ils ne sont pas touches.</div>`;

  if (r.contexte.ignorees || r.contexte.entetesRepetees) {
    html += `<div class="muted" style="margin-top:6px">${r.contexte.ignorees} ligne(s) sans nom ni
      prénom et ${r.contexte.entetesRepetees} ligne(s) d'en-tête ignorées dans le fichier.</div>`;
  }
  html += `</div>`;

  // --- Les divergences : une valeur des deux cotes, mais pas la meme ---
  const avecDesaccord = r.reconnus
    .map((reconnu, index) => ({ reconnu, index }))
    .filter(x => x.reconnu.divergences.length > 0);
  if (avecDesaccord.length) {
    html += `<div class="card" style="margin-top:12px">
      <h3 style="margin:0 0 4px">Divergences</h3>
      <div class="muted">Sans choix de votre part, l'ancienne valeur est conservée.</div>`;
    avecDesaccord.forEach(({ reconnu, index }) => {
      html += `<div class="card" style="margin-top:8px"><strong>${planningText(nomComplet(reconnu.existant))}</strong>`;
      reconnu.divergences.forEach(d => {
        const cle = `${index}|${d.champ}`;
        html += `<div style="margin-top:6px">
          <div class="muted" style="font-size:12px">${planningText(ImportEleves.LIBELLES[d.champ] || d.champ)}</div>
          <label style="margin-right:14px"><input type="radio" name="div-${cle}" value="ancienne"
            data-divergence="${cle}" ${choixDivergences[cle] === "nouvelle" ? "" : "checked"}>
            ${planningText(valeurLisible(d.champ, d.ancienne))} <span class="muted">(actuelle)</span></label>
          <label><input type="radio" name="div-${cle}" value="nouvelle"
            data-divergence="${cle}" ${choixDivergences[cle] === "nouvelle" ? "checked" : ""}>
            ${planningText(valeurLisible(d.champ, d.nouvelle))} <span class="muted">(fichier)</span></label>
        </div>`;
      });
      html += `</div>`;
    });
    html += `</div>`;
  }

  if (r.affectations?.length) {
    html += `<div class="card" style="margin-top:12px">
      <h3 style="margin:0 0 4px">Affectation dans vos classes EPS</h3>
      <div class="muted">Ces actions ne seront appliquées que si vous retenez la nouvelle division du fichier.</div>`;
    r.affectations.forEach(a => {
      const choix = choixAffectations[a.index] || "conserver";
      const actuelle = a.classesActuelles.length ? a.classesActuelles.join(", ") : "aucune classe EPS";
      html += `<div class="card" style="margin-top:8px">
        <strong>${planningText(nomComplet(a.eleve))}</strong>
        <div class="muted">Division ${planningText(a.ancienne || "inconnue")} → ${planningText(a.nouvelle)} · Classe actuelle : ${planningText(actuelle)}</div>
        <label style="display:block;margin-top:7px"><input type="radio" name="aff-${a.index}" value="conserver" data-affectation="${a.index}" ${choix === "conserver" ? "checked" : ""}> Conserver l’affectation actuelle</label>`;
      if (a.fiches.length === 1 && a.destination && a.fiches[0].class_id !== a.destination.id) {
        html += `<label style="display:block"><input type="radio" name="aff-${a.index}" value="deplacer" data-affectation="${a.index}" ${choix === "deplacer" ? "checked" : ""}> Déplacer vers ${planningText(a.destination.name)}</label>`;
      } else if (!a.fiches.length && a.destination) {
        html += `<label style="display:block"><input type="radio" name="aff-${a.index}" value="ajouter" data-affectation="${a.index}" ${choix === "ajouter" ? "checked" : ""}> Ajouter à ${planningText(a.destination.name)}</label>`;
      }
      if (a.fiches.length) html += `<label style="display:block"><input type="radio" name="aff-${a.index}" value="retirer" data-affectation="${a.index}" ${choix === "retirer" ? "checked" : ""}> Retirer de ${planningText(actuelle)}</label>`;
      if (!a.destination && !a.destinationAmbigue) html += `<div class="muted" style="margin-top:6px">Aucune classe EPS ${planningText(a.nouvelle)} n’existe actuellement.</div>`;
      if (a.destinationAmbigue) html += `<div class="error" style="margin-top:6px">Plusieurs classes correspondent à ${planningText(a.nouvelle)} : affectation conservée.</div>`;
      html += `</div>`;
    });
    html += `</div>`;
  }

  // --- Les cas ambigus : on ne devine pas, on demande ---
  if (r.ambigus.length) {
    html += `<div class="card" style="margin-top:12px">
      <h3 style="margin:0 0 4px">Cas ambigus</h3>
      <div class="muted">Sans choix de votre part, ces lignes sont ignorées : mieux vaut les
        reprendre plus tard qu'écrire dans la mauvaise fiche.</div>`;
    r.ambigus.forEach((cas, index) => {
      html += `<div class="card" style="margin-top:8px">
        <strong>${planningText(nomComplet(cas.importe))}</strong>
        <div class="muted" style="font-size:12px">${planningText(cas.raison)}</div>
        <div style="margin-top:6px">
          <label style="display:block"><input type="radio" name="amb-${index}" value=""
            data-ambigu="${index}" ${choixAmbigus[index] ? "" : "checked"}> Ignorer cette ligne</label>
          ${cas.candidats.map(c => `<label style="display:block"><input type="radio" name="amb-${index}"
            value="${planningText(c.id)}" data-ambigu="${index}"
            ${choixAmbigus[index] === c.id ? "checked" : ""}> Compléter ${planningText(nomComplet(c))}
            <span class="muted">${planningText(valeurLisible("birth_date_epoch_millis", c.birth_date_epoch_millis))}
            · ${planningText(c.division || "sans division")}</span></label>`).join("")}
          <label style="display:block"><input type="radio" name="amb-${index}" value="nouveau"
            data-ambigu="${index}" ${choixAmbigus[index] === "nouveau" ? "checked" : ""}>
            Créer un nouvel élève</label>
        </div>
      </div>`;
    });
    html += `</div>`;
  }

  html += `<div class="card" style="margin-top:12px">
    <button id="importValider">Valider l'import</button>
    <button class="secondary" id="importAnnuler2">Annuler</button>
    <div class="error" id="importErreur"></div>
  </div>`;

  wrap.innerHTML = html;

  wrap.querySelectorAll("[data-divergence]").forEach(radio => radio.addEventListener("change", () => {
    choixDivergences[radio.dataset.divergence] = radio.value;
  }));
  wrap.querySelectorAll("[data-ambigu]").forEach(radio => radio.addEventListener("change", () => {
    choixAmbigus[radio.dataset.ambigu] = radio.value;
  }));
  wrap.querySelectorAll("[data-affectation]").forEach(radio => radio.addEventListener("change", () => {
    choixAffectations[radio.dataset.affectation] = radio.value;
  }));
  const annuler = () => { importEnCours = null; renderUnssTab(); };
  document.getElementById("importAnnuler").onclick = annuler;
  document.getElementById("importAnnuler2").onclick = annuler;
  document.getElementById("importValider").onclick = appliquerImport;
}

/**
 * Enregistre ce que le recapitulatif annonce.
 *
 * Les fiches reconnues gardent leur identifiant : c'est ce qui evite le doublon. Les envois
 * partent par paquets - un export d'etablissement depasse facilement le millier de lignes - et on
 * s'arrete au premier paquet refuse pour annoncer un total honnete.
 */
async function appliquerImport() {
  const r = importEnCours;
  if (!r) return;
  const bouton = document.getElementById("importValider");
  const erreur = document.getElementById("importErreur");
  bouton.disabled = true; bouton.textContent = "Enregistrement...";
  erreur.textContent = "";

  const { markLicensed, schoolYear } = r.contexte;
  const maintenant = new Date().toISOString();

  const preparer = (fiche, existant) => {
    const complete = { ...fiche };
    // La categorie se deduit de la date de naissance : elle se recalcule des que celle-ci arrive,
    // au lieu d'etre arbitree comme une donnee.
    complete.category = computeUnssCategory(complete.birth_date_epoch_millis, schoolYear);
    // Un import de licencies rend licencie ; il ne retire jamais une licence.
    complete.licensed = markLicensed || Boolean(existant && existant.licensed);
    complete.user_id = complete.user_id || session.user_id;
    complete.updated_at = maintenant;
    complete.deleted = false;
    return complete;
  };

  const aEnvoyer = [];
  // La page peut rester ouverte pendant qu'une synchronisation mobile actualise une fiche.
  // On garde l'etat qui a servi au rapprochement afin de ne reporter ensuite que les apports
  // du fichier sur la version la plus recente de chaque eleve.
  const basesParId = new Map();
  const ajouter = (fiche, existant) => {
    const complete = preparer(fiche, existant);
    if (existant?.id) basesParId.set(existant.id, existant);
    aEnvoyer.push(complete);
  };
  r.reconnus.forEach((reconnu, index) => {
    const choix = {};
    reconnu.divergences.forEach(d => {
      if (choixDivergences[`${index}|${d.champ}`] === "nouvelle") choix[d.champ] = "nouvelle";
    });
    const fiche = ImportEleves.ficheFusionnee(reconnu, choix);
    if (reconnu.aCompleter.length === 0 && Object.keys(choix).length === 0) return; // rien a ecrire
    ajouter(fiche, reconnu.existant);
  });

  r.ambigus.forEach((cas, index) => {
    const decision = choixAmbigus[index];
    if (!decision) return;                                    // ignore, comme annonce
    if (decision === "nouveau") {
      ajouter({ ...cas.importe, id: crypto.randomUUID() }, null);
      return;
    }
    const existant = cas.candidats.find(c => c.id === decision);
    if (!existant) return;
    const reconnu = { existant, importe: cas.importe,
      aCompleter: ImportEleves.CHAMPS
        .filter(([champ]) => !ImportEleves.estVide(cas.importe[champ]) && ImportEleves.estVide(existant[champ]))
        .map(([champ]) => ({ champ, valeur: cas.importe[champ] })),
      divergences: [] };
    ajouter(ImportEleves.ficheFusionnee(reconnu), existant);
  });

  r.nouveaux.forEach(nouveau => {
    ajouter({ ...nouveau, id: crypto.randomUUID() }, null);
  });

  /** Recharge le lot et reporte seulement les apports de cet import sur les fiches recentes. */
  async function lotSurVersionsRecentes(lot) {
    const ids = lot.filter(fiche => basesParId.has(fiche.id)).map(fiche => fiche.id);
    if (!ids.length) return lot;
    const lecture = await apiFetchAll(`${SUPABASE_URL}/rest/v1/unss_students?id=in.(${ids.map(encodeURIComponent).join(",")})&select=*`);
    if (!lecture.ok) throw new Error("Impossible d'actualiser les fiches avant l'import.");
    const recentes = new Map(lecture.rows.map(fiche => [fiche.id, fiche]));
    return lot.map(fiche => {
      const base = basesParId.get(fiche.id);
      const recente = recentes.get(fiche.id);
      if (!base || !recente) return fiche;
      const fusion = { ...recente };
      for (const [champ] of ImportEleves.CHAMPS) {
        if (!ImportEleves.memeValeur(champ, fiche[champ], base[champ])) fusion[champ] = fiche[champ];
      }
      if (fiche.licensed && !base.licensed) fusion.licensed = true;
      fusion.category = computeUnssCategory(fusion.birth_date_epoch_millis, schoolYear);
      fusion.updated_at = new Date().toISOString();
      fusion.deleted = false;
      return fusion;
    });
  }

  async function appliquerAffectationsDeClasse() {
    for (const affectation of r.affectations || []) {
      if (choixDivergences[`${affectation.index}|division`] !== "nouvelle") continue;
      const decision = choixAffectations[affectation.index] || "conserver";
      if (decision === "conserver") continue;
      if (decision === "deplacer" && affectation.fiches.length === 1 && affectation.destination) {
        const ficheRes = await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(affectation.fiches[0].id)}&select=*`);
        const [ficheRecente] = ficheRes.ok ? await ficheRes.json() : [];
        if (!ficheRecente) throw new Error(`Impossible de retrouver ${nomComplet(affectation.eleve)} dans son ancienne classe.`);
        await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(ficheRecente.id)}`, {
          method: "PATCH", body: JSON.stringify({ ...ficheRecente, class_id: affectation.destination.id,
            updated_at: new Date().toISOString() })
        });
      } else if (decision === "retirer" && affectation.fiches.length) {
        for (const ancienneFiche of affectation.fiches) {
          const ficheRes = await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(ancienneFiche.id)}&select=*`);
          const [ficheRecente] = ficheRes.ok ? await ficheRes.json() : [];
          if (ficheRecente) await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(ficheRecente.id)}`, {
            method: "PATCH", body: JSON.stringify({ ...ficheRecente, deleted: true, updated_at: new Date().toISOString() })
          });
        }
      } else if (decision === "ajouter" && affectation.destination) {
        const reconnu = r.reconnus[affectation.index];
        const choix = {};
        reconnu.divergences.forEach(d => {
          if (choixDivergences[`${affectation.index}|${d.champ}`] === "nouvelle") choix[d.champ] = "nouvelle";
        });
        const source = ImportEleves.ficheFusionnee(reconnu, choix);
        const dejaRes = await apiFetchAll(`${SUPABASE_URL}/rest/v1/students?deleted=eq.false&class_id=eq.${encodeURIComponent(affectation.destination.id)}&select=*`);
        if (!dejaRes.rows.some(e => memeEleveDeClasse(source, e))) {
          await apiFetch(`${SUPABASE_URL}/rest/v1/students`, { method: "POST", body: JSON.stringify({
            id: crypto.randomUUID(), class_id: affectation.destination.id, user_id: session.user_id,
            last_name: source.last_name, first_name: source.first_name,
            birth_date_epoch_millis: source.birth_date_epoch_millis || null,
            sex: sexFromValue(source.sex) || "NON_PRECISE", eps_level: "3",
            student_email: source.student_email || null, parent1_email: source.parent_email || null,
            updated_at: new Date().toISOString(), deleted: false
          }) });
        }
      }
    }
  }

  let envoyes = 0;
  const TAILLE_LOT = 200;
  try {
    for (let i = 0; i < aEnvoyer.length; i += TAILLE_LOT) {
      const originaux = aEnvoyer.slice(i, i + TAILLE_LOT);
      const lot = await lotSurVersionsRecentes(originaux);
      const nouveaux = lot.filter(fiche => !basesParId.has(fiche.id));
      const existants = lot.filter(fiche => basesParId.has(fiche.id));

      // Un POST avec resolution=merge-duplicates passe d'abord par le declencheur INSERT, qui
      // remet la version a 1 avant l'UPDATE. Toute fiche deja en version 2 ou plus est alors
      // refusee. Les nouvelles fiches restent groupees, les existantes passent par PATCH.
      if (nouveaux.length) {
        const aCreer = nouveaux.map(({ version, ...fiche }) => fiche);
        await apiFetch(`${SUPABASE_URL}/rest/v1/unss_students`, {
          method: "POST", body: JSON.stringify(aCreer)
        });
        envoyes += nouveaux.length;
      }

      // Douze mises a jour simultanees gardent l'import fluide sans envoyer plusieurs centaines
      // de requetes d'un seul coup a Supabase.
      for (let debut = 0; debut < existants.length; debut += 12) {
        const tranche = existants.slice(debut, debut + 12);
        await Promise.all(tranche.map(async fiche => {
          const original = originaux.find(x => x.id === fiche.id) || fiche;
          try {
            await apiFetch(`${SUPABASE_URL}/rest/v1/unss_students?id=eq.${encodeURIComponent(fiche.id)}`, {
              method: "PATCH", body: JSON.stringify(fiche)
            });
          } catch (e) {
            if (!/HTTP 409|Version perimee/i.test(String(e.message || e))) throw e;
            const [actualisee] = await lotSurVersionsRecentes([original]);
            await apiFetch(`${SUPABASE_URL}/rest/v1/unss_students?id=eq.${encodeURIComponent(fiche.id)}`, {
              method: "PATCH", body: JSON.stringify(actualisee)
            });
          }
        }));
        envoyes += tranche.length;
      }
    }
    await appliquerAffectationsDeClasse();
    // L'import part en lots directs - mille fiches n'ont rien a faire dans une file d'attente
    // pensee pour la saisie a l'unite, et il se fait devant un ordinateur, pas sur un terrain.
    // Mais l'affichage, lui, lit la copie locale : sans synchronisation ici, la liste montrerait
    // l'etat d'avant l'import.
    try { await modeHorsConnexion?.synchroniser(); } catch { /* la lecture suivante reessaiera */ }
  } catch (e) {
    bouton.disabled = false; bouton.textContent = "Valider l'import";
    // Reimporter le meme fichier ne creera pas de doublon : les fiches deja envoyees seront
    // reconnues. C'est tout l'interet du rapprochement, et il faut le dire.
    erreur.textContent = `${e.message} Vous pouvez relancer le même fichier : les élèves déjà enregistrés seront reconnus, sans doublon.`;
    return;
  }

  importEnCours = null;
  await loadUnssStudents();
  renderUnssTab();
  alert(`${r.resume.reconnus} élève(s) reconnu(s), ${r.resume.nouveaux} ajouté(s), aucun doublon.`);
}

// ---- UNSS > Creneaux AS : l'offre d'activites parmi laquelle se formulent les voeux ----

function renderUnssSlotsTab() {
  const wrap = document.getElementById("unssList");
  let html = `<div style="display:flex; justify-content:flex-end; gap:8px; margin-bottom:10px">
    <button id="unssSlotsDownloadBtn" class="secondary" style="margin-top:0" ${unssSlots.length ? "" : "disabled"}>Téléchargement</button>
    <button id="unssSlotAddBtn" style="margin-top:0">Ajouter un créneau</button></div>`;

  if (unssSlots.length === 0) {
    html += `<div class="muted">Aucun créneau AS. Créez-en un : c'est parmi ces créneaux que
      les élèves formulent leurs trois voeux au moment de leur licence.</div>`;
  } else {
    html += unssSlots.map(slot => {
      const detail = [capitaliseJour(slot.day_of_week),
        [slot.start_time, slot.end_time].filter(Boolean).join(" - "),
        slot.location].filter(Boolean).join(" · ");
      const demandes = compterVoeux(slot.id);
      const places = slot.max_places ? ` / ${slot.max_places} places` : "";
      // La carte reste une entree simple vers la fiche de l'activite. Les actions detaillees
      // (eleves, bilan, export, e-mail) vivent dans cette fiche, pas en double sous chaque carte.
      const inscrits = creneauPorteTout ? elevesDuCreneau(slot.id).length : 0;
      return `<div class="as-slot-entry"><button class="as-slot-tile" data-slot="${slot.id}">
        <span class="as-sport-icon">${iconeActiviteAS(slot.activity_name)}</span>
        <span><strong>${unssText(slot.activity_name || "Créneau sans nom")}</strong>
        <small>⌖ ${unssText(slot.location || "Lieu non renseigné")} · ◷ ${unssText(detail) || "Horaire non renseigné"}</small>
        <small>👤 ${unssText(slot.responsible_teacher || "Professeur non attribué")}</small>
        <small>${inscrits} inscrit(s) · ${demandes} vœu(x)${places}</small></span><b>›</b></button></div>`;
    }).join("");
  }
  wrap.innerHTML = html;

  document.getElementById("unssSlotAddBtn").addEventListener("click", () => openUnssSlotPanel(null));
  document.getElementById("unssSlotsDownloadBtn").addEventListener("click", showAllSlotsExport);
  wrap.querySelectorAll("[data-slot]").forEach(el => {
    el.addEventListener("click", () => ouvrirFicheCreneau(unssSlots.find(x => x.id === el.dataset.slot)));
  });
  wrap.querySelectorAll("[data-slot-delete]").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await supprimerCreneau(btn.dataset.slotDelete);
    });
  });
}

function iconeActiviteAS(nom) {
  const n = String(nom || "").toLowerCase();
  if (n.includes("bad")) return "🏸"; if (n.includes("basket")) return "🏀";
  if (n.includes("foot")) return "⚽"; if (n.includes("volley")) return "🏐";
  if (n.includes("escal")) return "🧗"; if (n.includes("natation") || n.includes("sauvetage")) return "🏊";
  if (n.includes("vélo") || n.includes("vtt") || n.includes("route")) return "🚴";
  if (n.includes("athl") || n.includes("course")) return "🏃"; if (n.includes("danse")) return "💃";
  if (n.includes("gym")) return "🤸"; if (n.includes("pad")) return "🎾"; if (n.includes("aquathlon")) return "🏊‍♂️";
  return "🏆";
}

function emailsAS(value) {
  return [...new Set(String(value || "").split(/[;,\s]+/).map(v => v.trim().toLowerCase())
    .filter(v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)))];
}

function lirePieceJointeAS(file) {
  if (!file) return Promise.resolve(null);
  const type = globalThis.EpsEmailAttachments?.typeOf(file);
  if (!type) throw new Error("Formats acceptés : PDF, PNG, JPEG, Word, Excel, PowerPoint ou LibreOffice.");
  if (file.size > 3 * 1024 * 1024) throw new Error("La pièce jointe ne doit pas dépasser 3 Mo.");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Impossible de lire la pièce jointe."));
    reader.onload = () => resolve({ name: file.name, type, content: String(reader.result || "").split(",")[1] || "" });
    reader.readAsDataURL(file);
  });
}

/** Fenêtre d'envoi confidentiel aux inscrits d'un créneau. Le serveur relit lui-même le créneau
 * et ses inscriptions : le navigateur ne décide jamais seul des destinataires. */
function signatureProfesseurAS(value) {
  const nom = String(value || "").trim();
  if (!nom) return "Le professeur EPS";
  // Civilités confirmées par l'établissement, y compris si une ancienne saisie porte M.
  const sansTitre = nom.replace(/^(?:M\.?|Mme\.?|Mlle\.?|Monsieur|Madame|Mademoiselle)\s+/i, "");
  if (/(?:^|[\s.,;@-])(?:eisenmann|schmitt|thooris)(?:[a-z]?@|$|[\s.,;-])/i.test(sansTitre)) return `Mme ${sansTitre}`;
  if (/^(?:M\.?|Monsieur)\s+/i.test(nom)) return nom.replace(/^(?:M\.?|Monsieur)\s+/i, "M. ");
  if (/^(?:Mme\.?|Madame)\s+/i.test(nom)) return nom.replace(/^(?:Mme\.?|Madame)\s+/i, "Mme ");
  if (/^(?:Mlle\.?|Mademoiselle)\s+/i.test(nom)) return nom.replace(/^(?:Mlle\.?|Mademoiselle)\s+/i, "Mlle ");
  return `M. ${nom}`;
}

function allSlotsExportRows(slots = unssSlots) {
  return slots.filter(slot => !slot.deleted).map(slot => [
    slot.activity_name || "Activité non renseignée",
    slot.responsible_teacher ? signatureProfesseurAS(slot.responsible_teacher) : "Non attribué",
    capitaliseJour(slot.day_of_week) || "À préciser",
    heureEmailAS(slot.start_time) || "À préciser",
    heureEmailAS(slot.end_time) || "À préciser"
  ]);
}

function allSlotsStudentGroups(slots = unssSlots) {
  return slots.filter(slot => !slot.deleted).map(slot => ({
    slot,
    students: elevesDuCreneau(slot.id)
  }));
}

function asDownloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function allSlotsCsv(mode) {
  if (mode === "students") {
    const rows = [["Créneau", "Jour", "Horaire", "Nom", "Prénom", "Classe"]];
    allSlotsStudentGroups().forEach(({ slot, students }) => {
      const horaire = [heureEmailAS(slot.start_time), heureEmailAS(slot.end_time)].filter(Boolean).join(" - ");
      if (!students.length) rows.push([slot.activity_name || "", capitaliseJour(slot.day_of_week), horaire, "Aucun élève inscrit", "", ""]);
      students.forEach(student => rows.push([
        slot.activity_name || "", capitaliseJour(slot.day_of_week), horaire,
        String(student.last_name || "").toUpperCase(), student.first_name || "",
        classeTableurAs(student)
      ]));
    });
    return { filename: "eleves-par-creneau-aslvh.csv", rows };
  }
  return { filename: "creneaux-professeurs-aslvh.csv", rows: [["Activité", "Professeur", "Jour", "Début", "Fin"], ...allSlotsExportRows()] };
}

function downloadAllSlotsCsv(mode) {
  const exportData = allSlotsCsv(mode);
  const csv = "\ufeff" + exportData.rows.map(row => row.map(celluleCsvAs).join(";")).join("\r\n");
  asDownloadBlob(new Blob([csv], { type:"text/csv;charset=utf-8" }), exportData.filename);
}

function asDirectoryRows({categories = [], studentMail = false, parentMail = false} = {}) {
  const wanted = new Set(categories.map(String));
  const students = unssStudents.filter(s => s.licensed && !s.deleted && (!wanted.size || wanted.has(String(s.category || s.sex || ""))));
  const headers = ["Nom", "Prénom", "Classe", "Catégorie"];
  if (studentMail) headers.push("Mail élève");
  if (parentMail) headers.push("Mail parent");
  const parent = s => [...new Set([s.parent_email, s.parent1_email, s.parent2_email].flatMap(v => String(v || "").split(/[;,\n]+/)).map(v => v.trim()).filter(Boolean))].join(" ; ");
  const rows = students.map(s => {
    const row = [String(s.last_name || "").toUpperCase(), s.first_name || "", classeTableurAs(s), unssCategoryLabel(s.category, s.sex)];
    if (studentMail) row.push(s.student_email || "");
    if (parentMail) row.push(parent(s));
    return row;
  });
  return {headers, rows, count: students.length};
}

function downloadAsDirectory(format, options) {
  const data = asDirectoryRows(options);
  if (format === "csv") {
    const csv = "\ufeff" + [data.headers, ...data.rows].map(row => row.map(celluleCsvAs).join(";")).join("\r\n");
    asDownloadBlob(new Blob([csv], {type:"text/csv;charset=utf-8"}), "eleves-aslvh-selection.csv");
    return;
  }
  const pages = [];
  for (let i = 0; i < Math.max(1, data.rows.length); i += 25) {
    const chunk = data.rows.slice(i, i + 25), lines = [
      {type:"title", values:["ASLVH · Élèves sélectionnés", `${data.count} élève(s)`]},
      {type:"head", values:data.headers},
      ...chunk.map(values => ({type:"student", values}))
    ];
    pages.push(lines);
  }
  const widths = data.headers.map((_, i) => i === 0 ? 120 : i === 1 ? 115 : i === 2 ? 100 : 90);
  const xs = []; widths.reduce((sum, width, i) => {xs[i] = 45 + sum; return sum + width;}, 0);
  const contents = pages.map(lines => {
    const text = (size, x, y, value) => `BT /F1 ${size} Tf ${x} ${y} Td (${asPdfText(value)}) Tj ET\\n`;
    let content = text(18, 42, 550, lines[0].values[0]) + text(9, 600, 550, lines[0].values[1]);
    let y = 520;
    lines.slice(1).forEach(line => {content += line.type === "head" ? `0.91 0.96 0.99 rg 36 ${y-6} 770 20 re f\\n` : `0.82 0.87 0.91 RG 36 ${y-6} 770 19 re S\\n`;line.values.forEach((v, i) => content += text(line.type === "head" ? 8 : 7, xs[i], y, String(v).slice(0, i >= 4 ? 30 : 19)));y -= 20;});
    return content;
  });
  asDownloadBlob(asPdfDocument(contents), "eleves-aslvh-selection.pdf");
}

function allSlotsPdfLines(mode) {
  if (mode === "students") {
    const lines = [];
    allSlotsStudentGroups().forEach(({ slot, students }) => {
      const horaire = [heureEmailAS(slot.start_time), heureEmailAS(slot.end_time)].filter(Boolean).join(" - ");
      lines.push({ type: "slot", values: [slot.activity_name || "Créneau AS", `${capitaliseJour(slot.day_of_week)} · ${horaire}`] });
      lines.push({ type: "head", values: ["Nom", "Prénom", "Classe"] });
      if (!students.length) lines.push({ type: "empty", values: ["Aucun élève inscrit", "", ""] });
      students.forEach(student => lines.push({ type: "student", values: [
        String(student.last_name || "").toUpperCase(), student.first_name || "",
        student.division || student.school_class_label || student.class_label || ""
      ] }));
    });
    return lines;
  }
  return allSlotsExportRows().map(row => ({ type: "teacher", values: row }));
}

function allSlotsStudentPdfPages() {
  const pages = [[]];
  allSlotsStudentGroups().forEach(({ slot, students }) => {
    const horaire = [heureEmailAS(slot.start_time), heureEmailAS(slot.end_time)].filter(Boolean).join(" - ");
    const chunks = students.length
      ? Array.from({ length: Math.ceil(students.length / 18) }, (_, i) => students.slice(i * 18, (i + 1) * 18))
      : [[]];
    chunks.forEach((chunk, chunkIndex) => {
      const block = [
        { type: "slot", values: [`${slot.activity_name || "Créneau AS"}${chunkIndex ? " (suite)" : ""}`, `${capitaliseJour(slot.day_of_week)} · ${horaire}`] },
        { type: "head", values: ["Nom", "Prénom", "Classe"] },
        ...(chunk.length ? chunk.map(student => ({ type: "student", values: [
          String(student.last_name || "").toUpperCase(), student.first_name || "",
          student.division || student.school_class_label || student.class_label || ""
        ] })) : [{ type: "empty", values: ["Aucun élève inscrit", "", ""] }])
      ];
      let page = pages[pages.length - 1];
      if (page.length && page.length + block.length > 22) {
        page = [];
        pages.push(page);
      }
      page.push(...block);
    });
  });
  return pages;
}

function downloadAllSlotsPdf(mode) {
  const students = mode === "students";
  const titre = students ? "ASLVH · Élèves inscrits par créneau" : "ASLVH · Créneaux et professeurs";
  const lines = allSlotsPdfLines(mode);
  const perPage = 24;
  const blocs = students ? allSlotsStudentPdfPages()
    : (lines.length ? Array.from({ length: Math.ceil(lines.length / perPage) }, (_, i) => lines.slice(i * perPage, (i + 1) * perPage)) : [[]]);
  const pages = blocs.map((bloc, pageIndex) => {
    const texte = (taille, x, y, valeur) => `BT /F1 ${taille} Tf ${x} ${y} Td (${asPdfText(valeur)}) Tj ET\n`;
    let content = texte(20, 42, 545, titre);
    content += texte(9, 42, 525, `Édité le ${new Date().toLocaleDateString("fr-FR")} · page ${pageIndex + 1}/${blocs.length}`);
    if (!students) {
      const heads = ["Activité", "Professeur", "Jour", "Début", "Fin"], x = [42, 255, 430, 555, 640], max = [31, 25, 17, 11, 11];
      content += "0.91 0.96 0.99 rg 36 486 770 25 re f\n";
      heads.forEach((head, i) => { content += texte(9, x[i], 495, head); });
      bloc.forEach((line, rowIndex) => {
        const y = 469 - rowIndex * 19;
        content += `0.82 0.87 0.91 RG 36 ${y - 5} 770 19 re S\n`;
        line.values.forEach((value, i) => content += texte(8, x[i], y, String(value).slice(0, max[i])));
      });
    } else {
      const x = [56, 335, 570], max = [39, 31, 22];
      let y = 493;
      bloc.forEach(line => {
        if (line.type === "slot") {
          content += `0.04 0.49 0.79 rg 40 ${y - 6} 762 20 re f\n1 1 1 rg\n`;
          content += texte(10, 50, y, line.values[0]); content += texte(9, 430, y, line.values[1]);
        } else {
          if (line.type === "head") content += `0.91 0.96 0.99 rg 40 ${y - 6} 762 19 re f\n0.10 0.23 0.35 rg\n`;
          else content += `0.82 0.87 0.91 RG 40 ${y - 6} 762 19 re S\n0.10 0.23 0.35 rg\n`;
          line.values.forEach((value, i) => content += texte(line.type === "head" ? 9 : 8, x[i], y, String(value).slice(0, max[i])));
        }
        y -= 20;
      });
    }
    return content;
  });
  asDownloadBlob(asPdfDocument(pages), students ? "eleves-par-creneau-aslvh.pdf" : "creneaux-professeurs-aslvh.pdf");
}

async function showAllSlotsExport() {
  await assurerInscriptions().catch(() => {});
  const overlay = document.createElement("div");
  overlay.className = "unified-export-overlay";
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  const bindClose = () => {
    overlay.querySelectorAll("[data-close]").forEach(button => button.onclick = close);
    overlay.onclick = event => { if (event.target === overlay) close(); };
  };
  const chooseContent = () => {
    overlay.innerHTML = `<section class="unified-export-dialog" role="dialog" aria-modal="true" aria-label="Télécharger les créneaux AS"><header><div><h3>Télécharger</h3><p>Choisissez les informations à inclure</p></div><button data-close aria-label="Fermer">×</button></header><main>
      <button class="export-choice save" data-export-content="teachers"><b>👤</b><span><strong>Créneaux et professeurs</strong><small>Activité, professeur, jour et horaires</small></span><em>›</em></button>
      <button class="export-choice share" data-export-content="students"><b>♟</b><span><strong>Élèves par créneau</strong><small>Nom, prénom et classe de tous les élèves inscrits</small></span><em>›</em></button>
      <button class="export-cancel" data-close>Annuler</button></main></section>`;
    bindClose();
    overlay.querySelectorAll("[data-export-content]").forEach(button => button.onclick = () => button.dataset.exportContent === "students" ? chooseStudentSelection() : chooseFormat(button.dataset.exportContent));
  };
  const chooseStudentSelection = () => {
    const values = [...new Set(unssStudents.filter(s => s.licensed && !s.deleted).map(s => String(s.category || s.sex || "")).filter(Boolean))];
    overlay.innerHTML = `<section class="unified-export-dialog" role="dialog" aria-modal="true"><header><div><h3>Élèves ASLVH</h3><p>Choisissez les élèves et les informations à exporter</p></div><button data-close aria-label="Fermer">×</button></header><main><label class="as-export-all"><input type="checkbox" id="asExportAll" checked> Tous les élèves inscrits</label><fieldset class="as-export-categories"><legend>Catégories d’âge</legend>${values.map(value => `<label><input type="checkbox" data-as-category value="${unssText(value)}"><span>${unssText(unssCategoryLabel(value, value))}</span></label>`).join("") || '<span class="muted">Aucune catégorie disponible</span>'}</fieldset><label class="as-export-check"><input type="checkbox" id="asExportStudentMail"> Ajouter le mail élève</label><label class="as-export-check"><input type="checkbox" id="asExportParentMail"> Ajouter le mail parent</label><div class="as-export-selection-count" id="asExportSelectionCount"></div><div class="as-export-format-actions"><button type="button" class="export-choice save" data-directory-format="csv"><b>▦</b><span><strong>Excel</strong><small>Fichier CSV compatible Excel</small></span><em>›</em></button><button type="button" class="export-choice share" data-directory-format="pdf"><b>▤</b><span><strong>PDF</strong><small>Liste imprimable</small></span><em>›</em></button></div><button class="export-cancel" data-back>← Retour</button></main></section>`;
    bindClose();
    const all = overlay.querySelector('#asExportAll'), cats = [...overlay.querySelectorAll('[data-as-category]')], count = overlay.querySelector('#asExportSelectionCount');
    const refresh = () => {const selected = all.checked ? [] : cats.filter(c => c.checked).map(c => c.value);count.textContent = `${asDirectoryRows({categories:selected}).count} élève(s) sélectionné(s)`;};
    all.onchange = () => {cats.forEach(c => c.checked = false);refresh();}; cats.forEach(c => c.onchange = () => {all.checked = false;refresh();}); refresh();
    overlay.querySelector('[data-back]').onclick = chooseContent;
    overlay.querySelectorAll('[data-directory-format]').forEach(button => button.onclick = () => {const selected = all.checked ? [] : cats.filter(c => c.checked).map(c => c.value);if(!all.checked && !selected.length){count.textContent = 'Choisissez au moins une catégorie ou cochez tous les élèves.';return;}downloadAsDirectory(button.dataset.directoryFormat,{categories:selected,studentMail:overlay.querySelector('#asExportStudentMail').checked,parentMail:overlay.querySelector('#asExportParentMail').checked});close();});
  };
  const chooseFormat = mode => {
    const eleves = mode === "students";
    overlay.innerHTML = `<section class="unified-export-dialog" role="dialog" aria-modal="true"><header><div><h3>${eleves ? "Élèves par créneau" : "Créneaux et professeurs"}</h3><p>Choisissez le format du fichier</p></div><button data-close aria-label="Fermer">×</button></header><main>
      <button class="export-choice save" data-format="csv"><b>▦</b><span><strong>Excel</strong><small>Tableau CSV compatible Excel</small></span><em>›</em></button>
      <button class="export-choice share" data-format="pdf"><b>▤</b><span><strong>PDF</strong><small>Fichier téléchargé directement</small></span><em>›</em></button>
      <button class="export-cancel" data-back>← Retour</button></main></section>`;
    bindClose();
    overlay.querySelector("[data-back]").onclick = chooseContent;
    overlay.querySelector('[data-format="csv"]').onclick = () => { downloadAllSlotsCsv(mode); close(); };
    overlay.querySelector('[data-format="pdf"]').onclick = () => { downloadAllSlotsPdf(mode); close(); };
  };
  chooseContent();
}

function allSlotsPrintHtml(rows) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Créneaux ASLVH</title><style>@page{size:A4 portrait;margin:14mm}body{font:12px Arial,sans-serif;color:#163a5f;margin:0}h1{font-size:24px;margin:0 0 8px}p{color:#526e83}table{width:100%;border-collapse:collapse;margin-top:20px;table-layout:fixed}th,td{padding:10px 8px;border:1px solid #ccdae5;text-align:left;overflow-wrap:anywhere}th{background:#eaf4fb}th:first-child{width:29%}th:nth-child(2){width:25%}tr{break-inside:avoid}thead{display:table-header-group}button{margin:20px 0;padding:12px;background:#087dca;color:white;border:0;border-radius:8px}@media print{button{display:none}}</style></head><body><h1>ASLVH · Créneaux des activités</h1><p>${rows.length} créneau(x) · Édité le ${new Date().toLocaleDateString("fr-FR")}</p><table><thead><tr>${["Activité", "Professeur", "Jour", "Début", "Fin"].map(value => `<th>${value}</th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(value => `<td>${unssText(value)}</td>`).join("")}</tr>`).join("")}</tbody></table><button onclick="print()">Enregistrer / imprimer en PDF</button></body></html>`;
}

function prenomEmailAS(value) {
  return String(value || "").trim().toLocaleLowerCase("fr-FR")
    .replace(/(^|[\s'’\-])([a-zà-öø-ÿ])/g, (_m, sep, lettre) => `${sep}${lettre.toLocaleUpperCase("fr-FR")}`);
}
function heureEmailAS(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value || ""));
  return match ? `${Number(match[1])}h${match[2] === "00" ? "" : match[2]}` : String(value || "");
}
function ligneCreneauEmailAS(slot) {
  const jourBrut = String(slot?.day_of_week || "").trim().toLocaleLowerCase("fr-FR");
  const jour = jourBrut ? jourBrut.charAt(0).toLocaleUpperCase("fr-FR") + jourBrut.slice(1) : "Jour à préciser";
  const debut = heureEmailAS(slot?.start_time), fin = heureEmailAS(slot?.end_time);
  const horaire = debut && fin ? ` de ${debut} à ${fin}` : debut ? ` à ${debut}` : "";
  return `• ${String(slot?.activity_name || "Activité AS").trim()} — ${jour}${horaire}`;
}
function personnaliserEmailAS(texte, eleve, creneaux) {
  const prenom = prenomEmailAS(eleve?.first_name);
  const nom = String(eleve?.last_name || "").trim().toLocaleUpperCase("fr-FR");
  const classe = String(eleve?.division || eleve?.school_class_label || eleve?.class_label || "Classe non renseignée").trim();
  return String(texte || "").replaceAll("{prenom}", prenom).replaceAll("{nom}", nom)
    .replaceAll("{enfant}", `${nom} ${prenom}`.trim()).replaceAll("{classe}", classe)
    .replaceAll("{creneaux}", creneaux);
}

async function ouvrirEmailGlobalLicencies(rows) {
  await assurerInscriptions();
  // Une inscription dans plusieurs créneaux ne crée qu'un destinataire par élève.
  rows = [...new Map(rows.filter(e => !e.deleted).map(e => [String(e.id), e])).values()];
  const idsRetenus = new Set(unssInscriptions.map(i => i.student_id));
  const etatGmailOuverture = typeof gmailDraftState === "function" ? gmailDraftState() : { connected: false, email: "" };
  const gmailProfessionnelActif = Boolean(etatGmailOuverture.connected && etatGmailOuverture.email);
  if (!rows.length) {
    alert("Aucun élève licencié à contacter.");
    return;
  }
  document.getElementById("asSlotEmailOverlay")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "asSlotEmailOverlay";
  overlay.className = "as-slot-email-overlay ui-modal-overlay open";
  overlay.innerHTML = `<section class="as-slot-email-dialog ui-modal" role="dialog" aria-modal="true" aria-labelledby="asGlobalEmailTitle">
    <header><div><small>LICENCES AS</small><h2 id="asGlobalEmailTitle">Contacter les licenciés AS</h2><p>Choisissez un message proposé ou rédigez librement le vôtre</p></div><button type="button" data-email-close aria-label="Fermer">×</button></header>
    <main>
      <details class="ui-accordion" id="asEmailReasonStep" open><summary><span>1. Raison et objet</span><small id="asEmailReasonChoice">À choisir</small></summary><div class="as-email-section ui-accordion-body">
        <label>Raison du message<select id="asEmailReason">
          <option value="">Choisir une raison</option><option value="free">Raison libre</option><option value="cancelled">Annulation AS</option>
          <option value="missing_certificate">Document manquant — certificat médical</option><option value="missing_payment">Frais d’inscription manquants</option>
          <option value="confirmation">Confirmation d’inscription</option><option value="host_available">Hébergement</option>
        </select></label>
        <label>Objet du mail<input id="asEmailSubject" maxlength="180" placeholder="Objet de votre message"></label>
        <label id="asEmailCancelDateWrap" hidden>Date de la séance annulée<input id="asEmailCancelDate" type="date"><small>Cochez ensuite le ou les créneaux annulés à l’étape 2 : chaque élève ne recevra que le sien.</small></label>
        <button type="button" class="secondary" id="asEmailToRecipients">Continuer vers les destinataires</button>
      </div></details>
      <details class="ui-accordion" id="asEmailRecipients"><summary><span>2. Destinataires</span><small id="asEmailAudienceChoice">À choisir</small></summary><div class="as-email-section ui-accordion-body">
        <p id="asEmailAutomaticRecipients" hidden></p>
        <label id="asEmailDestinationWrap">À qui envoyer ?<select id="asEmailDestination">
          <option value="">Choisir les destinataires</option><option value="students">Élèves</option><option value="parents_personalized">Parents</option>
          <option value="both">Élèves et parents</option><option value="manual">Choisir les élèves manuellement</option><option value="recent_retained">Nouvelles inscriptions depuis une date</option>
        </select></label>
        <div id="asEmailManualWrap" hidden>
          <label>Rechercher un élève<input id="asEmailManualSearch" type="search" placeholder="Nom, prénom ou classe"></label>
          <fieldset class="as-email-filter"><legend>Catégories d’âge</legend><div class="as-email-filter-options" id="asEmailCategoryFilters"></div></fieldset>
          <fieldset class="as-email-filter"><legend>Créneaux ASLVH</legend><div class="as-email-filter-options" id="asEmailSlotFilters"></div></fieldset>
          <p class="as-email-help">Plusieurs catégories et créneaux peuvent être cochés. La liste affiche les élèves correspondant aux deux filtres. Sans filtre, tous les licenciés sont affichés.</p>
          <label class="as-email-choice as-email-check-all"><input type="checkbox" id="asEmailManualAll"><span id="asEmailManualAllLabel">Cocher tous les élèves affichés</span></label>
          <button type="button" class="secondary" id="asEmailManualClear">Tout décocher</button>
          <p id="asEmailManualCount" aria-live="polite"></p>
          <div id="asEmailManualSelected" class="as-email-selected" aria-label="Élèves sélectionnés"></div>
          <p class="as-email-help">Les élèves cochés restent sélectionnés quand vous changez de filtre ou de recherche.</p>
          <div id="asEmailManualList"></div>
        </div>
        <label id="asEmailRecentSinceWrap" hidden>Inscrits à partir du<input id="asEmailRecentSince" type="date"><small>La date est incluse. Envoi aux élèves concernés et à leurs parents. Les anciennes inscriptions sans date d’origine connue sont exclues. Ce filtre ne vérifie pas si un message a déjà été envoyé.</small></label>
        <div class="as-email-recipient-summary" id="asEmailRecipientSummary"></div>
        <details><summary>Reprendre un envoi interrompu</summary><label>Premier élève à contacter<select id="asEmailResumeStudent"><option value="">Nouvel envoi — commencer au premier élève</option></select><small>Choisissez le premier élève qui n’a pas encore reçu le message. Il sera inclus dans la reprise.</small></label></details>
        <button type="button" class="secondary" id="asEmailToMessage">Continuer vers le message</button>
      </div></details>
      <details class="ui-accordion" id="asEmailMessageStep"><summary><span>3. Message</span><small id="asEmailTemplateChoice">Message proposé</small></summary><div class="as-email-section ui-accordion-body">
        <label>Modèle de message<select id="asEmailTemplate"><option value="suggested">Message proposé selon la raison</option><option value="short">Version courte</option><option value="reminder">Relance courtoise</option><option value="free">Message libre</option></select></label>
        <label>Message<textarea id="asEmailMessage" rows="9" maxlength="8000" placeholder="Écrivez votre message ici"></textarea></label>
        <p class="as-email-help">Les champs {nom}, {prenom}, {classe} et {creneaux} sont remplacés automatiquement pour chaque élève. Tous les modèles restent modifiables.</p>
      </div></details>
      <details class="ui-accordion" id="asEmailAttachmentStep"><summary>4. Pièces jointes facultatives</summary><div class="as-email-section ui-accordion-body"><label>PDF, images, Word, Excel, PowerPoint ou LibreOffice · 10 fichiers, 3 Mo au total<input id="asEmailAttachment" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.pptx,.odt,.ods,.odp"></label></div></details>
      ${gmailProfessionnelActif ? `<details class="ui-accordion" id="asEmailGmailStep"><summary><span>5. Gmail professionnel</span><small id="asEmailGmailStatus">${unssText(etatGmailOuverture.email)}</small></summary><div class="as-email-section ui-accordion-body">
        <p>Commencez par un brouillon test. Après l’avoir envoyé depuis Gmail et vérifié sa réception, préparez la campagne par petits lots.</p>
        <label>Adresse du test<input id="asEmailGmailTestAddress" type="email" autocomplete="email" placeholder="Votre adresse Hotmail"></label>
        <button type="button" class="secondary" id="asEmailGmailTest">Créer un brouillon test</button>
        <label>Nombre maximum de brouillons à préparer maintenant<select id="asEmailGmailBatchSize"><option value="10">10 brouillons</option><option value="20" selected>20 brouillons</option><option value="50">50 brouillons</option></select></label>
        <p class="as-email-help">Créer un brouillon ne l’envoie pas. Vous gardez le contrôle depuis votre boîte Gmail professionnelle.</p>
      </div></details>` : ""}
      <div class="as-email-result" id="asEmailResult"></div>
    </main>
    <footer><button type="button" class="secondary" data-email-close>Annuler</button>${gmailProfessionnelActif ? '<button type="button" class="secondary" id="asEmailGmailDrafts" disabled>Préparer dans Gmail</button><button type="button" id="asEmailSend" disabled>Envoyer avec le compte AS</button>' : '<button type="button" id="asEmailSend" disabled>Envoyer</button>'}</footer>
  </section>`;
  document.body.appendChild(overlay);

  const nomProfil = typeof loadPrefs === "function" ? loadPrefs().teacherName : "";
  const professeur = signatureProfesseurAS(nomProfil || session?.email?.split("@")[0]);
  const raison = () => overlay.querySelector("#asEmailReason").value;
  const raisonsAutomatiques = new Set(["missing_certificate", "missing_payment", "host_available"]);
  const destination = () => overlay.querySelector("#asEmailDestination").value;
  const choixEleves = () => ["students", "parents_personalized", "both", "manual"].includes(destination());
  const audience = () => raisonsAutomatiques.has(raison()) || ["manual", "recent_retained"].includes(destination()) ? "both" : destination();
  const filtre = () => !raison() ? "" : raisonsAutomatiques.has(raison()) ? raison() : choixEleves() ? "manual" : destination() === "recent_retained" ? "recent_retained" : "";
  const dateInscriptionDepuis = () => overlay.querySelector("#asEmailRecentSince")?.value || "";
  const inscriptionDepuisIso = () => dateInscriptionDepuis() ? new Date(`${dateInscriptionDepuis()}T00:00:00`).toISOString() : "";
  const modeleMessage = () => overlay.querySelector("#asEmailTemplate").value;
  // Annulation depuis E-mail : la date et les créneaux annulés sont demandés, comme depuis le
  // créneau, et le message ne part jamais avec un trou à remplir entre crochets (17/12/2026).
  const dateAnnulee = () => overlay.querySelector("#asEmailCancelDate")?.value || "";
  const dateAnnuleeTexte = () => dateAnnulee() ? new Date(`${dateAnnulee()}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "[date de la séance]";
  let dateAnnuleeAffichee = "[date de la séance]";
  const reprendreEleveId = () => String(overlay.querySelector("#asEmailResumeStudent")?.value || "");
  const testEmailInput = overlay.querySelector("#asEmailGmailTestAddress");
  if (testEmailInput) testEmailInput.value = localStorage.getItem("eps_gmail_test_address") || "";
  const piecesJointes = EpsEmailAttachments.mount(overlay,{onChange:()=>selectionModifiee()});
  let envoiEnCours = false;
  let envoiTermine = false;
  let brouillonsGmailPrepares = [];
  let campagneHistoriqueGmail = "";
  let livraisonsGmailConfirmees = [];
  const selectionManuelle = new Set();
  const categoriesSelectionnees = new Set(), creneauxSelectionnes = new Set();
  const categoriesEmail = [
    ["BF", "BENJAMIN", "F", "Benjamines"], ["BG", "BENJAMIN", "M", "Benjamins"],
    ["MF", "MINIME", "F", "Minimes filles"], ["MG", "MINIME", "M", "Minimes garçons"],
    ["CF", "CADET", "F", "Cadettes"], ["CG", "CADET", "M", "Cadets"],
    ["JF", "JUNIOR", "F", "Juniores"], ["JG", "JUNIOR", "M", "Juniors"],
    ["SF", "SENIOR", "F", "Seniors filles"], ["SG", "SENIOR", "M", "Seniors garçons"]
  ];
  const categorieEmail = e => categoriesEmail.find(c => c[1] === String(e.category || "").toUpperCase() && c[2] === normalizeSex(e.sex))?.[0] || "unknown";
  const creneauxEmail = unssSlots.filter(s => !s.deleted && s.active !== false)
    .sort((a, b) => unssSlotLabel(a).localeCompare(unssSlotLabel(b), "fr"));
  const idsCreneauxEmail = new Set(creneauxEmail.map(s => String(s.id)));
  const inscriptionsEmail = unssInscriptions.filter(i => !i.deleted && idsCreneauxEmail.has(String(i.slot_id)));
  const creneauxParEleveEmail = new Map();
  const libellesCreneauxEmail = new Map(creneauxEmail.map(s => [String(s.id), unssSlotLabel(s)]));
  inscriptionsEmail.forEach(i => {
    const id = String(i.student_id);
    if (!creneauxParEleveEmail.has(id)) creneauxParEleveEmail.set(id, new Set());
    creneauxParEleveEmail.get(id).add(String(i.slot_id));
  });
  const casesFiltres = (id, options, attr) => {
    overlay.querySelector(id).innerHTML = `<button type="button" class="secondary" data-email-filter-all="${attr}" aria-pressed="true">${attr === "category" ? "Toutes" : "Tous"}</button>` + options.map(([value, label, title]) =>
      `<label><input type="checkbox" data-email-${attr}="${unssText(value)}"><span>${unssText(label)}${title ? `<small>${unssText(title)}</small>` : ""}</span></label>`).join("");
  };
  casesFiltres("#asEmailCategoryFilters", [...categoriesEmail.filter(c => !c[0].startsWith("S") || rows.some(e => categorieEmail(e) === c[0])).map(c => [c[0], c[0], c[3]]),
    ...(rows.some(e => categorieEmail(e) === "unknown") ? [["unknown", "Non renseignée", "Catégorie ou sexe manquant"]] : [])], "category");
  casesFiltres("#asEmailSlotFilters", creneauxEmail.map(s => [String(s.id), unssSlotLabel(s)]), "slot");
  const verrouillerDestinataires = bloque => { piecesJointes.lock(bloque);overlay.querySelectorAll('#asEmailReasonStep input, #asEmailReasonStep select, #asEmailReasonStep button, #asEmailRecipients input, #asEmailRecipients select, #asEmailRecipients button').forEach(el => el.disabled = bloque);};
  const normaliserRechercheAS = texte => String(texte || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
  const elevesVisibles = () => {
    const recherche = normaliserRechercheAS(overlay.querySelector("#asEmailManualSearch").value);
    const inscrits = new Set(inscriptionsEmail.filter(i => creneauxSelectionnes.has(String(i.slot_id))).map(i => String(i.student_id)));
    return rows.filter(e => (!categoriesSelectionnees.size || categoriesSelectionnees.has(categorieEmail(e))) &&
      (!creneauxSelectionnes.size || inscrits.has(String(e.id))) &&
      normaliserRechercheAS(`${e.last_name} ${e.first_name} ${e.division || ""}`).includes(recherche))
      .sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`, "fr"));
  };
  const afficherSelectionManuelle = () => {
    const visibles = elevesVisibles();
    overlay.querySelector("#asEmailManualList").innerHTML = visibles.length ? visibles.map(e =>
      `<label class="as-email-choice"><input type="checkbox" data-manual-student="${unssText(String(e.id))}" ${selectionManuelle.has(String(e.id)) ? "checked" : ""}><span><b>${unssText(e.last_name)} ${unssText(e.first_name)}</b><small>${unssText(e.division || "Classe non renseignée")} · ${unssText(unssCategoryLabel(e.category, normalizeSex(e.sex)) || "Catégorie non renseignée")}</small><small>${unssText([...(creneauxParEleveEmail.get(String(e.id)) || [])].map(id => libellesCreneauxEmail.get(id)).join(" · ") || "Aucun créneau actif")}</small></span></label>`).join("") : "<p>Aucun élève trouvé pour ces filtres.</p>";
    const coches = visibles.filter(e => selectionManuelle.has(String(e.id))).length;
    const tous = overlay.querySelector("#asEmailManualAll");
    tous.checked = visibles.length > 0 && coches === visibles.length;
    tous.indeterminate = coches > 0 && coches < visibles.length;
    tous.disabled = envoiEnCours || !visibles.length;
    overlay.querySelector("#asEmailManualAllLabel").textContent = `Cocher tous les élèves affichés (${visibles.length})`;
    overlay.querySelector("#asEmailManualCount").textContent = `${selectionManuelle.size} élève(s) coché(s) au total · ${visibles.length} affiché(s) · ${selectionManuelle.size - coches} sélectionné(s) hors de cette liste`;
    overlay.querySelector("#asEmailManualSelected").innerHTML = rows.filter(e => selectionManuelle.has(String(e.id))).map(e =>
      `<button type="button" class="secondary" data-email-remove="${unssText(String(e.id))}" aria-label="Retirer ${unssText(`${e.last_name} ${e.first_name}`)}">${unssText(e.last_name)} ${unssText(e.first_name)} ×</button>`).join("");
  };
  const elevesFiltres = () => {
    if (filtre() === "all_licensed") return rows;
    if (filtre() === "manual") return rows.filter(e => selectionManuelle.has(String(e.id)));
    if (filtre() === "all_retained") return rows.filter(e => idsRetenus.has(e.id));
    if (filtre() === "recent_retained") {
      if (!dateInscriptionDepuis()) return [];
      const debut = new Date(`${dateInscriptionDepuis()}T00:00:00`).getTime();
      const idsRecents = new Set(unssInscriptions.filter(inscription => {
        const date = Date.parse(inscription.enrolled_at || "");
        return !inscription.deleted && unssSlots.some(slot => slot.id === inscription.slot_id && slot.active !== false && !slot.deleted) && Number.isFinite(date) && date >= debut;
      }).map(inscription => String(inscription.student_id)));
      return rows.filter(e => idsRecents.has(String(e.id)));
    }
    if (filtre() === "missing_certificate") return rows.filter(e => e.medical_certificate_missing);
    if (filtre() === "missing_payment") return rows.filter(e => e.payment_missing);
    if (filtre() === "host_available") return rows.filter(e => e.host_available);
    return [];
  };
  const compteur = mode => {
    let nombre = 0, manquants = 0;
    elevesFiltres().forEach(e => {
      const mailsEleve = emailsAS(e.student_email), mailsParent = emailsAS(e.parent_email);
      const mails = mode === "students" ? mailsEleve : mode === "parents_personalized" ? mailsParent : [...mailsEleve, ...mailsParent];
      if (!mails.length) manquants++; else nombre += new Set(mails).size;
    });
    return { nombre, manquants };
  };
  const remplirMessage = (majObjet = false) => {
    if (!raison()) return;
    const famille = audience() === "parents_personalized";
    let objet = "Information – Association sportive";
    let message = `Bonjour,\n\nCe message concerne {nom} {prenom}, classe {classe}.\n\n[Votre message]\n\nCordialement,\n${professeur}`;
    if (raison() === "confirmation") {
      objet = "Confirmation de vos inscriptions à l’AS";
      message = famille
        ? `Bonjour,\n\nVotre enfant {nom} {prenom}, classe {classe}, est retenu(e) dans les activités suivantes :\n\n{creneaux}\n\nCordialement,\n${professeur}`
        : `Bonjour,\n\nNous vous confirmons que {nom} {prenom}, classe {classe}, est retenu(e) dans les activités suivantes :\n\n{creneaux}\n\nCordialement,\n${professeur}`;
    } else if (raison() === "missing_certificate") {
      objet = "Dossier AS – certificat médical manquant";
      message = `Bonjour,\n\nLe certificat médical de {nom} {prenom}, classe {classe}, est indiqué comme manquant dans son dossier AS.\n\nMerci de nous le transmettre afin de compléter le dossier.\n\nCordialement,\n${professeur}`;
    } else if (raison() === "missing_payment") {
      objet = "Dossier AS – paiement à régulariser";
      message = `Bonjour,\n\nLe paiement de l’inscription AS de {nom} {prenom}, classe {classe}, est indiqué comme manquant.\n\nMerci de régulariser la situation ou de nous signaler si le règlement a déjà été remis.\n\nCordialement,\n${professeur}`;
    } else if (raison() === "host_available") {
      objet = "Hébergement – Association sportive";
      message = `Bonjour,\n\nVous avez indiqué pouvoir héberger dans le cadre de l’association sportive pour {nom} {prenom}, classe {classe}.\n\n[Précisez ici votre demande concernant l’hébergement.]\n\nCordialement,\n${professeur}`;
    }
    if (raison() === "cancelled") {
      objet = `Annulation d’une séance AS – ${dateAnnuleeTexte()}`;
      message = `Bonjour,\n\nLa séance AS du ${dateAnnuleeTexte()} est annulée pour {nom} {prenom}, classe {classe} :\n\n{creneaux}\n\nCordialement,\n${professeur}`;
    }
    if (majObjet) overlay.querySelector("#asEmailSubject").value = raison() === "free" ? "" : objet;
    if (modeleMessage() === "free") { overlay.querySelector("#asEmailMessage").value = ""; return; }
    if (modeleMessage() === "short") {
      const textes = {
        confirmation: "L’inscription de {nom} {prenom} est confirmée pour :\n{creneaux}",
        cancelled: `La séance AS du ${dateAnnuleeTexte()} est annulée :\n{creneaux}`,
        missing_certificate: "Le certificat médical de {nom} {prenom} manque au dossier AS. Merci de nous le transmettre.",
        missing_payment: "Les frais d’inscription AS de {nom} {prenom} restent à régulariser. Merci de nous contacter si le règlement a déjà été effectué.",
        host_available: "Vous avez proposé un hébergement pour l’AS. [Précisez les dates et les modalités à confirmer.]",
        free: "[Votre message concernant {nom} {prenom}]"
      };
      message = `Bonjour,\n\n${textes[raison()]}\n\nCordialement,\n${professeur}`;
    } else if (modeleMessage() === "reminder") {
      message = message.replace("Bonjour,", "Bonjour,\n\nNous revenons vers vous concernant notre précédent message.");
    }
    overlay.querySelector("#asEmailMessage").value = message;
    dateAnnuleeAffichee = dateAnnuleeTexte();
  };
  const elevesHorsCreneauxAnnules = () => elevesFiltres().filter(e => ![...(creneauxParEleveEmail.get(String(e.id)) || [])].some(id => creneauxSelectionnes.has(id)));
  const problemeAvantEnvoi = (objet, message) => {
    if (raison() === "cancelled") {
      if (!dateAnnulee()) { ouvrirEtape("asEmailReasonStep"); return "Choisissez la date de la séance annulée (étape 1)."; }
      if (!choixEleves() || !creneauxSelectionnes.size) { ouvrirEtape("asEmailRecipients"); return "Cochez le ou les créneaux annulés dans « Créneaux ASLVH » (étape 2), puis les élèves."; }
      const hors = elevesHorsCreneauxAnnules();
      if (hors.length) { ouvrirEtape("asEmailRecipients"); return `${hors.length} élève(s) coché(s) ne sont dans aucun créneau annulé : ${hors.slice(0, 4).map(e => `${e.last_name} ${e.first_name}`).join(", ")}${hors.length > 4 ? "…" : ""}. Décochez-les.`; }
    }
    const reste = `${objet}\n${message}`.match(/\[[^\]\n]{1,80}\]/)?.[0];
    if (reste) { ouvrirEtape(objet.includes(reste) ? "asEmailReasonStep" : "asEmailMessageStep"); return `Remplacez « ${reste} » dans ${objet.includes(reste) ? "l’objet" : "le message"} avant l’envoi.`; }
    return "";
  };
  const creneauxAnnules = () => raison() === "cancelled" ? [...creneauxSelectionnes] : undefined;
  const actualiser = () => {
    if (envoiTermine) return;
    overlay.querySelector("#asEmailAudienceChoice").textContent = raisonsAutomatiques.has(raison()) ? "Automatique · élèves et parents" : ({students:"Élèves",parents_personalized:"Parents",both:"Élèves et parents",manual:"Sélection manuelle",recent_retained:"Depuis une date"}[destination()] || "À choisir");
    const c = compteur(audience());
    const lots = Math.ceil(c.nombre / 100);
    const dateRecentRequise = filtre() === "recent_retained" && !dateInscriptionDepuis();
    overlay.querySelector("#asEmailRecipientSummary").innerHTML = dateRecentRequise
      ? `<span>Choisissez la date de début des nouvelles inscriptions.</span>`
      : filtre() && audience()
      ? `<b>${elevesFiltres().length} élève(s) sélectionné(s) · ${c.nombre} e-mail(s)</b>${!elevesFiltres().length ? '<span>Aucun destinataire. Choisissez les élèves manuellement ou changez de filtre.</span>' : `<span>${lots} lot(s) de 100 maximum seront envoyés successivement.</span>${c.manquants ? `<span>${c.manquants} élève(s) sans adresse adaptée.</span>` : `<span class="ok">Toutes les adresses nécessaires sont renseignées.</span>`}`}`
      : `<span>Choisissez le groupe à contacter et les adresses utilisées.</span>`;
    overlay.querySelector("#asEmailSend").disabled = !filtre() || dateRecentRequise || !c.nombre;
    const boutonBrouillons = overlay.querySelector("#asEmailGmailDrafts");
    const boutonTestGmail = overlay.querySelector("#asEmailGmailTest");
    if (boutonBrouillons) boutonBrouillons.disabled = !filtre() || dateRecentRequise || !c.nombre;
    if (boutonTestGmail) boutonTestGmail.disabled = !filtre() || dateRecentRequise || !c.nombre;
    const selectReprise = overlay.querySelector("#asEmailResumeStudent");
    const choixActuel = selectReprise.value;
    const elevesOrdonnes = [...elevesFiltres()].sort((a, b) =>
      `${a.last_name || ""} ${a.first_name || ""}`.localeCompare(`${b.last_name || ""} ${b.first_name || ""}`, "fr"));
    selectReprise.innerHTML = `<option value="">Nouvel envoi — commencer au premier élève</option>${elevesOrdonnes.map(e =>
      `<option value="${unssText(e.id)}">Reprendre à partir de ${unssText(String(e.last_name || "").toLocaleUpperCase("fr-FR"))} ${unssText(e.first_name || "")}${e.division ? ` · ${unssText(e.division)}` : ""}</option>`).join("")}`;
    if ([...selectReprise.options].some(option => option.value === choixActuel)) selectReprise.value = choixActuel;
  };
  const libelles = { students: "Élèves", parents_personalized: "Familles", both: "Élèves + familles" };
  const libellesFiltres = { all_licensed: "Tous les licenciés", manual: "Sélection manuelle", all_retained: "Inscriptions confirmées", recent_retained: "Nouvelles inscriptions", missing_certificate: "Certificat manquant", missing_payment: "Paiement manquant", host_available: "Peuvent héberger" };
  const selectionModifiee = () => {
    overlay.querySelector("#asEmailResumeStudent").value = "";
    if (brouillonsGmailPrepares.length) {
      brouillonsGmailPrepares = [];
      overlay.querySelector("#asEmailResult").textContent = "Sélection modifiée : préparez un nouveau lot. Les anciens brouillons restent dans Gmail mais ne seront pas envoyés depuis cette fenêtre.";
    }
    actualiser();
  };
  overlay.querySelector("#asEmailManualSearch").oninput = afficherSelectionManuelle;
  for (const [attr, selected] of [["category", categoriesSelectionnees], ["slot", creneauxSelectionnes]]) {
    const container = overlay.querySelector(attr === "category" ? "#asEmailCategoryFilters" : "#asEmailSlotFilters");
    container.onchange = event => {
      const value = event.target.getAttribute(`data-email-${attr}`);
      if (value === null || envoiEnCours) return;
      if (event.target.checked) selected.add(value); else selected.delete(value);
      container.querySelector("button").setAttribute("aria-pressed", String(!selected.size));
      afficherSelectionManuelle();
    };
    container.querySelector("button").onclick = () => {
      if (envoiEnCours) return;
      selected.clear(); container.querySelectorAll("input").forEach(input => input.checked = false);
      container.querySelector("button").setAttribute("aria-pressed", "true"); afficherSelectionManuelle();
    };
  }
  overlay.querySelector("#asEmailManualAll").onchange = event => {
    if (envoiEnCours) return;
    elevesVisibles().forEach(e => event.target.checked ? selectionManuelle.add(String(e.id)) : selectionManuelle.delete(String(e.id)));
    selectionModifiee(); afficherSelectionManuelle();
  };
  overlay.querySelector("#asEmailManualSelected").onclick = event => {
    const button = event.target.closest("[data-email-remove]");
    if (!button || envoiEnCours) return;
    selectionManuelle.delete(button.dataset.emailRemove); selectionModifiee(); afficherSelectionManuelle();
  };
  overlay.querySelector("#asEmailManualList").onchange = event => {
    const id = event.target.dataset.manualStudent;
    if (!id || envoiEnCours) return;
    if (event.target.checked) selectionManuelle.add(id); else selectionManuelle.delete(id);
    selectionModifiee(); afficherSelectionManuelle();
  };
  overlay.querySelector("#asEmailManualClear").onclick = () => {
    if (envoiEnCours) return;
    selectionManuelle.clear(); selectionModifiee(); afficherSelectionManuelle();
  };
  const fermerEmail = () => { if (!envoiEnCours) overlay.remove(); };
  overlay.querySelectorAll("[data-email-close]").forEach(b => b.onclick = fermerEmail);
  overlay.onclick = e => { if (e.target === overlay) fermerEmail(); };
  const ouvrirEtape = id => {
    overlay.querySelectorAll("main > details.ui-accordion").forEach(el => el.open = el.id === id);
  };
  overlay.querySelectorAll("main > details.ui-accordion").forEach(el => el.addEventListener("toggle", () => {
    if (el.open) overlay.querySelectorAll("main > details.ui-accordion").forEach(autre => { if (autre !== el) autre.open = false; });
  }));
  const adapterDestinataires = () => {
    const automatique = raisonsAutomatiques.has(raison());
    overlay.querySelector("#asEmailDestinationWrap").hidden = automatique;
    overlay.querySelector("#asEmailDestination").disabled = automatique || !raison();
    const explications = {
      missing_certificate: "Sélection automatique : élèves dont le certificat médical est manquant, et leurs parents.",
      missing_payment: "Sélection automatique : élèves dont les frais d’inscription sont manquants, et leurs parents.",
      host_available: "Sélection automatique : élèves ayant répondu Oui pour l’hébergement, et leurs parents."
    };
    overlay.querySelector("#asEmailAutomaticRecipients").hidden = !automatique;
    overlay.querySelector("#asEmailAutomaticRecipients").textContent = explications[raison()] || "";
    overlay.querySelector("#asEmailManualWrap").hidden = automatique || !choixEleves();
    overlay.querySelector("#asEmailRecentSinceWrap").hidden = automatique || destination() !== "recent_retained";
    overlay.querySelector("#asEmailCancelDateWrap").hidden = raison() !== "cancelled";
    if (!automatique && choixEleves()) afficherSelectionManuelle();
    selectionModifiee();
  };
  overlay.querySelector("#asEmailReason").onchange = () => {
    overlay.querySelector("#asEmailReasonChoice").textContent = overlay.querySelector("#asEmailReason").selectedOptions[0].textContent;
    overlay.querySelector("#asEmailTemplate").value = raison() === "free" ? "free" : "suggested";
    overlay.querySelector("#asEmailTemplateChoice").textContent = raison() === "free" ? "Message libre" : "Message proposé";
    remplirMessage(true); adapterDestinataires();
  };
  overlay.querySelector("#asEmailDestination").onchange = adapterDestinataires;
  overlay.querySelector("#asEmailRecentSince").onchange = selectionModifiee;
  overlay.querySelector("#asEmailCancelDate").onchange = () => {
    const nouvelle = dateAnnuleeTexte();
    for (const id of ["#asEmailSubject", "#asEmailMessage"]) {
      const champ = overlay.querySelector(id);
      if (champ.value.includes(dateAnnuleeAffichee)) champ.value = champ.value.replaceAll(dateAnnuleeAffichee, nouvelle);
    }
    dateAnnuleeAffichee = nouvelle;
    selectionModifiee();
  };
  overlay.querySelector("#asEmailToRecipients").onclick = () => {
    if (!raison()) { overlay.querySelector("#asEmailReason").focus(); return; }
    ouvrirEtape("asEmailRecipients");
  };
  overlay.querySelector("#asEmailToMessage").onclick = () => ouvrirEtape("asEmailMessageStep");
  overlay.querySelector("#asEmailTemplate").onchange = () => {
    overlay.querySelector("#asEmailTemplateChoice").textContent = overlay.querySelector("#asEmailTemplate").selectedOptions[0].textContent;
    remplirMessage(); selectionModifiee();
  };
  adapterDestinataires();

  const construireBrouillons = (adresseTest = "") => {
    const objet = overlay.querySelector("#asEmailSubject").value.trim();
    const message = overlay.querySelector("#asEmailMessage").value.trim();
    const slotsParEleve = new Map();
    unssInscriptions.forEach(inscription => {
      const slot = unssSlots.find(item => String(item.id) === String(inscription.slot_id));
      if (!slot || slot.deleted) return;
      const cle = String(inscription.student_id), liste = slotsParEleve.get(cle) || [];
      if (!liste.some(item => String(item.id) === String(slot.id))) liste.push(slot);
      slotsParEleve.set(cle, liste);
    });
    const livraisons = [], deja = new Set();
    const eleves = [...elevesFiltres()].sort((a, b) => `${a.last_name || ""}|${a.first_name || ""}|${a.id}`.localeCompare(`${b.last_name || ""}|${b.first_name || ""}|${b.id}`, "fr"));
    const source = adresseTest ? eleves.slice(0, 1) : eleves;
    source.forEach(eleve => {
      const focus = creneauxAnnules();
      const lignes = (slotsParEleve.get(String(eleve.id)) || []).filter(slot => !focus || focus.includes(String(slot.id))).sort((a, b) => ligneCreneauEmailAS(a).localeCompare(ligneCreneauEmailAS(b), "fr")).map(ligneCreneauEmailAS).join("\n");
      const destinataires = adresseTest ? [adresseTest] : audience() === "students" ? emailsAS(eleve.student_email) : audience() === "parents_personalized" ? emailsAS(eleve.parent_email) : [...emailsAS(eleve.student_email), ...emailsAS(eleve.parent_email)];
      destinataires.forEach(to => {
        const cle = `${eleve.id}|${String(to).toLowerCase()}`;
        if (deja.has(cle)) return;
        deja.add(cle);
        livraisons.push({
          to, studentId: String(eleve.id), studentName: `${String(eleve.last_name || "").toLocaleUpperCase("fr-FR")} ${prenomEmailAS(eleve.first_name)}`.trim(),
          division: String(eleve.division || ""),
          recipientType: emailsAS(eleve.student_email).includes(String(to).toLowerCase()) ? "student" : "parent",
          subject: personnaliserEmailAS(objet, eleve, lignes), message: personnaliserEmailAS(message, eleve, lignes)
        });
      });
    });
    if (adresseTest) return livraisons;
    const reprise = reprendreEleveId();
    if (!reprise) return livraisons;
    const index = livraisons.findIndex(item => item.studentId === reprise);
    return index >= 0 ? livraisons.slice(index) : [];
  };
  const verifierCompteGmail = async () => {
    const state = await ensureGmailProfessional();
    const attendu = String((typeof loadPrefs === "function" ? loadPrefs().proEmail : "") || "").trim().toLowerCase();
    if (attendu && state.email !== attendu && !confirm(`Le compte Gmail connecté est ${state.email}, alors que le profil enseignant indique ${attendu}. Continuer avec ${state.email} ?`)) throw Error("Choisissez votre compte Gmail professionnel.");
    overlay.querySelector("#asEmailGmailStatus").textContent = state.email;
    return state;
  };
  const afficherAccesBrouillons = (texte, proposerEnvoi = false) => {
    const resultat = overlay.querySelector("#asEmailResult");
    resultat.innerHTML = `<b>${unssText(texte)}</b><button type="button" class="secondary" id="asOpenGmailDrafts">Ouvrir les brouillons Gmail</button>${proposerEnvoi ? '<button type="button" id="asSendPreparedGmailDrafts">Envoyer ce lot avec Gmail professionnel</button><span>Vérifiez d’abord les brouillons. L’envoi du lot demandera une nouvelle confirmation.</span>' : ""}`;
    resultat.querySelector("#asOpenGmailDrafts").onclick = openConnectedGmailDrafts;
    if (proposerEnvoi) resultat.querySelector("#asSendPreparedGmailDrafts").onclick = envoyerLotGmailPrepare;
  };
  const boutonTestGmail = overlay.querySelector("#asEmailGmailTest");
  if (boutonTestGmail) boutonTestGmail.onclick = async () => {
    const bouton = overlay.querySelector("#asEmailGmailTest"), resultat = overlay.querySelector("#asEmailResult");
    if (!testEmailInput.reportValidity() || !testEmailInput.value.trim()) return;
    if (!overlay.querySelector("#asEmailSubject").value.trim() || !overlay.querySelector("#asEmailMessage").value.trim()) { resultat.textContent = "L’objet et le message sont obligatoires."; return; }
    const problemeTest = problemeAvantEnvoi(overlay.querySelector("#asEmailSubject").value, overlay.querySelector("#asEmailMessage").value);
    if (problemeTest) { resultat.textContent = problemeTest; return; }
    localStorage.setItem("eps_gmail_test_address", testEmailInput.value.trim());
    bouton.disabled = true; resultat.textContent = "Connexion à Gmail et création du brouillon test…";
    try {
      const state = await verifierCompteGmail();
      const livraison = construireBrouillons(testEmailInput.value.trim())[0];
      if (!livraison) throw Error("Aucun élève ne correspond au groupe choisi.");
      livraison.attachments = await piecesJointes.read();
      await createGmailDraft(livraison);
      afficherAccesBrouillons(`Brouillon test créé dans ${state.email}. Ouvrez Gmail, envoyez-le puis vérifiez sa réception avant de poursuivre.`);
    } catch (error) { resultat.innerHTML = `<span class="error">${unssText(error.message || "Création du brouillon impossible.")}</span>`; }
    finally { bouton.disabled = false; }
  };
  const boutonBrouillonsGmail = overlay.querySelector("#asEmailGmailDrafts");
  if (boutonBrouillonsGmail) boutonBrouillonsGmail.onclick = async () => {
    const bouton = overlay.querySelector("#asEmailGmailDrafts"), resultat = overlay.querySelector("#asEmailResult");
    const problemeBrouillons = problemeAvantEnvoi(overlay.querySelector("#asEmailSubject").value, overlay.querySelector("#asEmailMessage").value);
    if (problemeBrouillons) { resultat.textContent = problemeBrouillons; return; }
    const toutes = construireBrouillons();
    if (!toutes.length) { resultat.textContent = "Aucun destinataire à préparer."; return; }
    const limite = Number(overlay.querySelector("#asEmailGmailBatchSize").value || 20);
    let fin = 0;
    while (fin < toutes.length) {
      const eleve = toutes[fin].studentId;
      let finEleve = fin + 1;
      while (finEleve < toutes.length && toutes[finEleve].studentId === eleve) finEleve++;
      if (fin > 0 && finEleve > limite) break;
      fin = finEleve;
      if (fin >= limite) break;
    }
    const lot = toutes.slice(0, fin);
    if (!confirm(`Créer ${lot.length} brouillon(s) personnalisés dans votre Gmail professionnel ? Aucun message ne sera envoyé automatiquement.`)) return;
    envoiEnCours = true; bouton.disabled = true; verrouillerDestinataires(true);
    overlay.querySelectorAll("[data-email-close]").forEach(b => b.disabled = true);
    let crees = 0;
    try {
      const state = await verifierCompteGmail();
      const attachments = await piecesJointes.read();
      lot.forEach(item => item.attachments = attachments);
      brouillonsGmailPrepares = [];
      await createGmailDrafts(lot, progression => {
        crees = progression.created;
        brouillonsGmailPrepares.push({ draftId: progression.draft.id, delivery: progression.delivery });
        resultat.innerHTML = `<b>${crees}/${lot.length} brouillon(s) créé(s) dans ${unssText(state.email)}…</b>`;
      });
      const prochain = toutes[fin];
      if (prochain) overlay.querySelector("#asEmailResumeStudent").value = prochain.studentId;
      afficherAccesBrouillons(`${crees} brouillon(s) créé(s) dans ${state.email}.${prochain ? ` Pour le prochain lot, la reprise est positionnée sur ${prochain.studentName}.` : " Tous les destinataires sélectionnés sont préparés."}`, true);
    } catch (error) {
      const prochain = lot[Math.min(crees, lot.length - 1)];
      if (prochain) overlay.querySelector("#asEmailResumeStudent").value = prochain.studentId;
      resultat.innerHTML = `<span class="error">${unssText(error.message || "Création interrompue.")} ${crees} brouillon(s) ont été créés ; la reprise est positionnée sur ${unssText(prochain?.studentName || "le prochain élève")}.</span>`;
    } finally {
      envoiEnCours = false; bouton.disabled = false; verrouillerDestinataires(false);
      overlay.querySelectorAll("[data-email-close]").forEach(b => b.disabled = false);
    }
  };

  async function envoyerLotGmailPrepare() {
    const resultat = overlay.querySelector("#asEmailResult");
    if (!brouillonsGmailPrepares.length) { resultat.textContent = "Aucun lot de brouillons n’est prêt dans cette fenêtre."; return; }
    const state = await verifierCompteGmail().catch(error => { resultat.innerHTML = `<span class="error">${unssText(error.message)}</span>`; return null; });
    if (!state) return;
    if (!confirm(`Envoyer maintenant ${brouillonsGmailPrepares.length} message(s) depuis ${state.email} ? Les messages partiront progressivement. Cette action ne peut pas être annulée.`)) return;
    envoiEnCours = true; verrouillerDestinataires(true);
    overlay.querySelectorAll("button").forEach(button => button.disabled = true);
    const lotInitial = [...brouillonsGmailPrepares];
    let envoyes = 0;
    try {
      if (!campagneHistoriqueGmail) {
        if (typeof createEmailHistoryCampaign !== "function") throw Error("L’historique des e-mails n’est pas prêt.");
        campagneHistoriqueGmail = await createEmailHistoryCampaign({
          senderEmail: state.email, senderName: professeur, channel: "gmail", reason: raison(),
          recipientFilter: filtre(), audience: audience(), subject: overlay.querySelector("#asEmailSubject").value.trim(),
          message: overlay.querySelector("#asEmailMessage").value.trim(), attachmentName: piecesJointes.names()
        });
      }
      await sendGmailDrafts(lotInitial, progression => {
        envoyes = progression.sent;
        livraisonsGmailConfirmees.push(progression.item.delivery);
        resultat.innerHTML = `<b>${envoyes}/${lotInitial.length} message(s) accepté(s) par Gmail…</b><span>Ne fermez pas cette fenêtre pendant l’envoi.</span>`;
      });
      await recordEmailHistoryDeliveries(campagneHistoriqueGmail, livraisonsGmailConfirmees.map(item => ({ ...item, recipient: item.to, status: "sent" })));
      await completeEmailHistoryCampaign(campagneHistoriqueGmail, { sent: livraisonsGmailConfirmees.length });
      brouillonsGmailPrepares = [];
      resultat.innerHTML = `<b>${envoyes} message(s) accepté(s) par Gmail professionnel.</b><span class="ok">Le lot est terminé. Cela confirme l’envoi par Gmail, pas l’ouverture par les destinataires.</span>`;
    } catch (error) {
      const confirmes = Number(error.sentCount || envoyes);
      if (campagneHistoriqueGmail && livraisonsGmailConfirmees.length) {
        await recordEmailHistoryDeliveries(campagneHistoriqueGmail, livraisonsGmailConfirmees.map(item => ({ ...item, recipient: item.to, status: "sent" }))).catch(() => {});
        await completeEmailHistoryCampaign(campagneHistoriqueGmail, { sent: livraisonsGmailConfirmees.length, failed: 1, status: "partial" }).catch(() => {});
      }
      brouillonsGmailPrepares = lotInitial.slice(confirmes);
      resultat.innerHTML = `<span class="error">Envoi interrompu après ${confirmes} message(s) accepté(s) par Gmail : ${unssText(error.message || "erreur inconnue")}. ${brouillonsGmailPrepares.length} brouillon(s) restent à envoyer.</span><button type="button" id="asRetryPreparedGmailDrafts">Reprendre les brouillons restants</button>`;
      resultat.querySelector("#asRetryPreparedGmailDrafts").onclick = envoyerLotGmailPrepare;
    } finally {
      envoiEnCours = false;
      overlay.querySelectorAll("button").forEach(button => button.disabled = false);
      verrouillerDestinataires(false); actualiser();
    }
  }

  overlay.querySelector("#asEmailSend").onclick = async () => {
    const bouton = overlay.querySelector("#asEmailSend");
    const resultat = overlay.querySelector("#asEmailResult");
    const subject = overlay.querySelector("#asEmailSubject").value.trim();
    const message = overlay.querySelector("#asEmailMessage").value.trim();
    const c = compteur(audience());
    const resumeStudentId = reprendreEleveId();
    // Freeze the campaign before the first asynchronous step, including every batch.
    const recipientFilter = filtre(), campagneAudience = audience(), reason = raison();
    const selectedStudentIds = recipientFilter === "manual" ? elevesFiltres().map(e => String(e.id)) : undefined;
    const enrolledSince = recipientFilter === "recent_retained" ? inscriptionDepuisIso() : "";
    if (!filtre() || !audience() || !c.nombre) { resultat.textContent = "Choisissez un groupe et des destinataires disposant d’une adresse."; return; }
    if (!subject || !message) { resultat.textContent = "L’objet et le message sont obligatoires."; return; }
    const probleme = problemeAvantEnvoi(subject, message);
    if (probleme) { resultat.textContent = probleme; return; }
    const focusSlotIds = creneauxAnnules();
    const eleveReprise = elevesFiltres().find(e => String(e.id) === resumeStudentId);
    const lotsPrevus = Math.ceil(c.nombre / 100);
    const confirmation = resumeStudentId
      ? `Reprendre l’envoi à partir de ${String(eleveReprise?.last_name || "").toLocaleUpperCase("fr-FR")} ${eleveReprise?.first_name || ""}, inclus(e), puis continuer par lots de 100 ?`
      : `Envoyer ${c.nombre} e-mail(s) séparés en ${lotsPrevus} lot(s) de 100 maximum au groupe « ${libellesFiltres[filtre()]} » ?`;
    if (!confirm(confirmation)) return;
    envoiEnCours = true; verrouillerDestinataires(true);
    overlay.querySelectorAll("[data-email-close]").forEach(b => b.disabled = true);
    bouton.disabled = true; resultat.textContent = resumeStudentId ? "Préparation de la reprise…" : `Préparation de ${lotsPrevus} lot(s)…`;
    try {
      const attachmentPayload = await piecesJointes.forServer();
      const requestId = crypto.randomUUID();
      // Le serveur sait envoyer seul : la campagne part en arrière-plan et la page peut se fermer.
      // Sinon (SQL pas encore lancé), l'envoi par lots ci-dessous reste celui d'avant.
      if (globalThis.EpsEmailBackground && await EpsEmailBackground.disponible()) {
        const response = await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-slot-email`, { method: "POST", body: JSON.stringify({
          requestId, mode: "global_confirmations", recipientFilter, selectedStudentIds, enrolledSince, focusSlotIds, reason, audience: campagneAudience, subject, message, ...attachmentPayload, senderName: professeur,
          resumeStudentId, background: true
        }) });
        const bilan = await response.json();
        if (!response.ok) throw new Error(bilan.error || "L’envoi n’a pas pu être lancé.");
        resultat.innerHTML = resumeEnvoiFond(bilan);
        resultat.scrollIntoView({ block: "nearest" });
        bouton.textContent = "Envoi lancé";
        envoiTermine = true;
        EpsEmailBackground.suivre();
        return;
      }
      let offset = 0, envoyes = 0, echecs = 0, totalServeur = c.nombre, manquants = [];
      while (true) {
        const numeroLot = Math.floor(offset / 100) + 1;
        const nombreLots = Math.max(1, Math.ceil(totalServeur / 100));
        resultat.innerHTML = `<b>Envoi du lot ${numeroLot}/${nombreLots}…</b><span>${envoyes} e-mail(s) déjà envoyé(s).</span>`;
        const response = await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-slot-email`, { method: "POST", body: JSON.stringify({
          requestId, mode: "global_confirmations", recipientFilter, selectedStudentIds, enrolledSince, focusSlotIds, reason, audience: campagneAudience, subject, message, ...attachmentPayload, senderName: professeur,
          // Un lot visible de 100 est traité en sous-étapes courtes : Supabase ne dépasse
          // ainsi plus sa limite de ressources après plusieurs dizaines de messages.
          batchOffset: offset, batchSize: 10, resumeStudentId
        }) });
        const bilan = await response.json();
        if (!response.ok) throw new Error(bilan.error || `Le lot ${numeroLot} n’a pas pu être envoyé.`);
        totalServeur = Number(bilan.total || totalServeur);
        envoyes += Number(bilan.sent || 0);
        echecs += Number(bilan.failed || 0);
        if (Array.isArray(bilan.missing)) manquants = bilan.missing;
        if (bilan.failed) {
          const premierEchec = bilan.failures?.[0] || {};
          if (premierEchec.studentId) overlay.querySelector("#asEmailResumeStudent").value = String(premierEchec.studentId);
          const nomReprise = premierEchec.studentName ? ` à partir de ${premierEchec.studentName}` : "";
          throw new Error(`Gmail a refusé un message après ${envoyes} envoi(s) réussi(s). L’envoi a été arrêté immédiatement ; reprenez plus tard${nomReprise}.`);
        }
        resultat.innerHTML = `<b>${envoyes}/${totalServeur} e-mail(s) envoyé(s).</b><span>Lot ${Math.min(Math.floor(bilan.nextOffset / 100) + 1, Math.max(1, Math.ceil(totalServeur / 100)))}/${Math.max(1, Math.ceil(totalServeur / 100))} en cours.</span>`;
        if (!bilan.hasMore) break;
        if (!Number.isFinite(Number(bilan.nextOffset)) || Number(bilan.nextOffset) <= offset) throw new Error("La progression de l’envoi est incohérente.");
        offset = Number(bilan.nextOffset);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      resultat.innerHTML = `<b>${envoyes} e-mail(s) envoyé(s) sur ${totalServeur}.</b>${echecs ? `<span>${echecs} échec(s).</span>` : `<span class="ok">Tous les lots sont terminés.</span>`}${manquants.length ? `<span>${manquants.length} élève(s) sans adresse adaptée.</span>` : ""}`;
      bouton.textContent = echecs ? "Terminé avec erreurs" : "Envoyé";
      envoiTermine = echecs === 0;
    } catch (error) {
      resultat.innerHTML += `<span class="error">${unssText(error.message || "L’envoi a échoué.")} Les lots déjà confirmés ne seront pas relancés automatiquement.</span>`;
      bouton.textContent = "Envoi interrompu";
    } finally {
      envoiEnCours = false; verrouillerDestinataires(false);
      overlay.querySelectorAll("[data-email-close]").forEach(b => b.disabled = false);
      if (!envoiTermine) actualiser();
      if (envoiTermine) {
        overlay.querySelectorAll("main input, main select, main textarea, main button").forEach(el => el.disabled = true);
        overlay.querySelectorAll("footer button").forEach(el => el.hidden = el !== bouton);
        bouton.textContent = "Terminer";
        bouton.disabled = false;
        bouton.onclick = fermerEmail;
        bouton.focus();
      }
    }
  };
}

async function ouvrirNouvelEmailAS() {
  await Promise.all([loadUnssStudents(), loadUnssSlots()]);
  await loadUnssInscriptions();
  const licencies = unssStudents.filter(student => student.licensed && !student.deleted);
  return ouvrirEmailGlobalLicencies(licencies);
}
globalThis.ouvrirNouvelEmailAS = ouvrirNouvelEmailAS;

async function ouvrirEmailCreneau(slot) {
  await assurerInscriptions();
  const eleves = elevesDuCreneau(slot.id);
  document.getElementById("asSlotEmailOverlay")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "asSlotEmailOverlay";
  overlay.className = "as-slot-email-overlay ui-modal-overlay open";
  overlay.innerHTML = `<section class="as-slot-email-dialog ui-modal" role="dialog" aria-modal="true" aria-labelledby="asEmailTitle">
    <header><div><small>CRÉNEAU AS</small><h2 id="asEmailTitle">Envoyer un e-mail</h2><p>${unssText(slot.activity_name)} · ${unssText(unssSlotLabel(slot))}</p></div><button type="button" data-email-close aria-label="Fermer">×</button></header>
    <main>
      <details class="ui-accordion" id="asEmailRecipients"><summary><span>1. Destinataires</span><small id="asEmailAudienceChoice">À choisir</small></summary><div class="as-email-section ui-accordion-body">
        <label class="as-email-choice"><input type="radio" name="asEmailAudience" value="students"><span><b>Aux élèves</b><small>Adresse e-mail de chaque élève</small></span></label>
        <label class="as-email-choice"><input type="radio" name="asEmailAudience" value="parents"><span><b>Aux familles</b><small>Adresses parentales, envois confidentiels</small></span></label>
        <label class="as-email-choice"><input type="radio" name="asEmailAudience" value="both"><span><b>Aux élèves et aux familles</b><small>Personne ne voit les autres adresses</small></span></label>
        <label class="as-email-choice"><input type="radio" name="asEmailAudience" value="parents_personalized"><span><b>Message personnalisé aux familles</b><small>Un e-mail par enfant avec son nom</small></span></label>
        <div class="as-email-recipient-summary" id="asEmailRecipientSummary"></div>
      </div></details>
      <details class="ui-accordion" id="asEmailMessageStep"><summary><span>2. Message</span><small id="asEmailTemplateChoice">À compléter</small></summary><div class="as-email-section ui-accordion-body">
        <label>Modèle<select id="asEmailTemplate"><option value="confirmation">Confirmation d’inscription</option><option value="cancellation">Séance annulée</option><option value="information">Information importante</option><option value="free">Message libre</option></select></label>
        <label id="asEmailDateLine" hidden>Date de la séance annulée<input id="asEmailDate" type="date"></label>
        <label>Objet<input id="asEmailSubject" maxlength="180"></label>
        <label>Message<textarea id="asEmailMessage" rows="9" maxlength="8000"></textarea></label>
        <p class="as-email-help">Les champs {prenom}, {nom}, {enfant} et {classe} sont remplacés automatiquement pour chaque élève.</p>
      </div></details>
      <details class="ui-accordion"><summary>3. Pièces jointes facultatives</summary><div class="as-email-section ui-accordion-body"><label>Document de confirmation, PDF, images, Word, Excel, PowerPoint ou LibreOffice · 10 fichiers, 3 Mo au total<input id="asEmailAttachment" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.pptx,.odt,.ods,.odp"></label></div></details>
      <div class="as-email-result" id="asEmailResult"></div>
    </main>
    <footer><button type="button" class="secondary" data-email-close>Annuler</button><button type="button" id="asEmailSend" disabled>Envoyer</button></footer>
  </section>`;
  document.body.appendChild(overlay);
  const piecesJointes = EpsEmailAttachments.mount(overlay);

  const heure = [slot.start_time, slot.end_time].filter(Boolean).join("–") || "horaire à préciser";
  const jour = capitaliseJour(slot.day_of_week || "");
  const professeur = signatureProfesseurAS(slot.responsible_teacher);
  const audience = () => overlay.querySelector('input[name="asEmailAudience"]:checked')?.value || "";
  const compteur = mode => {
    const adresses = new Set(), manquants = [];
    eleves.forEach(e => {
      const mailsEleve = emailsAS(e.student_email);
      const mailsParent = emailsAS(e.parent_email);
      const mails = mode === "students" ? mailsEleve : mode === "parents" || mode === "parents_personalized" ? mailsParent : [...mailsEleve, ...mailsParent];
      if (!mails.length) manquants.push(`${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim());
      mails.forEach(m => adresses.add(mode === "parents_personalized" ? `${e.id}|${m}` : m));
    });
    return { nombre: adresses.size, manquants };
  };
  const actualiserDestinataires = () => {
    const bouton = overlay.querySelector("#asEmailSend");
    if (!audience()) {
      overlay.querySelector("#asEmailRecipientSummary").innerHTML = `<span>Choisissez les destinataires de ce message.</span>`;
      bouton.disabled = true;
      return;
    }
    const c = compteur(audience());
    const manque = c.manquants.length ? `<span>${c.manquants.length} sans adresse : ${unssText(c.manquants.slice(0, 4).join(", "))}${c.manquants.length > 4 ? "…" : ""}</span>` : `<span class="ok">Toutes les adresses nécessaires sont renseignées.</span>`;
    overlay.querySelector("#asEmailRecipientSummary").innerHTML = `<b>${c.nombre} e-mail(s) seront envoyés séparément</b>${manque}`;
    bouton.disabled = !c.nombre;
  };
  const appliquerModele = () => {
    const mode = overlay.querySelector("#asEmailTemplate").value;
    const typeDestinataire = audience();
    const dateInput = overlay.querySelector("#asEmailDate");
    overlay.querySelector("#asEmailDateLine").hidden = mode !== "cancellation";
    const date = dateInput.value ? new Date(`${dateInput.value}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "[date à sélectionner]";
    const introduction = typeDestinataire === "students"
      ? `Bonjour {nom} {prenom},\n\nClasse : {classe}\n\n`
      : `Bonjour,\n\nCe message concerne {nom} {prenom}, classe {classe}.\n\n`;
    let objet = "", message = "";
    if (mode === "confirmation") {
      objet = `Confirmation d’inscription – ${slot.activity_name}`;
      message = typeDestinataire === "parents" || typeDestinataire === "parents_personalized"
        ? `Bonjour,\n\nVotre enfant {nom} {prenom}, classe {classe}, est retenu(e) dans l’activité ${slot.activity_name} du ${jour} de ${heure}.\n\nCordialement,\n${professeur}`
        : typeDestinataire === "students"
          ? `Bonjour {nom} {prenom},\n\nClasse : {classe}\n\nCe message vous confirme que vous êtes retenu(e) dans l’activité ${slot.activity_name} du ${jour} de ${heure}.\n\nCordialement,\n${professeur}`
          : `Bonjour,\n\nCe message confirme l’inscription de {nom} {prenom}, classe {classe}, dans l’activité ${slot.activity_name} du ${jour} de ${heure}.\n\nCordialement,\n${professeur}`;
    } else if (mode === "cancellation") {
      objet = `Séance d’AS ${slot.activity_name} annulée – ${date}`;
      message = `${introduction}La séance d’AS ${slot.activity_name} du ${date}, prévue de ${heure}, est annulée.\n\nCordialement,\n${professeur}`;
    } else if (mode === "information") {
      objet = `Information AS – ${slot.activity_name}`;
      message = `${introduction}Nous vous transmettons une information concernant l’activité ${slot.activity_name} du ${jour} de ${heure} :\n\n[Votre information]\n\nCordialement,\n${professeur}`;
    }
    overlay.querySelector("#asEmailSubject").value = objet;
    overlay.querySelector("#asEmailMessage").value = message;
    overlay.querySelector("#asEmailTemplateChoice").textContent = overlay.querySelector("#asEmailTemplate").selectedOptions[0]?.textContent || "À compléter";
  };
  overlay.querySelectorAll("[data-email-close]").forEach(b => b.onclick = () => overlay.remove());
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  const libellesAudience = { students: "Élèves", parents: "Familles", both: "Élèves + familles", parents_personalized: "Familles · personnalisé" };
  overlay.querySelectorAll('input[name="asEmailAudience"]').forEach(r => r.onchange = () => {
    overlay.querySelector("#asEmailAudienceChoice").textContent = libellesAudience[audience()] || "À choisir";
    actualiserDestinataires(); appliquerModele();
    overlay.querySelector("#asEmailRecipients").open = false;
    overlay.querySelector("#asEmailMessageStep").open = true;
  });
  overlay.querySelector("#asEmailTemplate").onchange = () => {
    appliquerModele();
    if (overlay.querySelector("#asEmailTemplate").value === "cancellation") {
      const dateInput = overlay.querySelector("#asEmailDate");
      dateInput.focus();
      try { dateInput.showPicker?.(); } catch { /* Le champ reste visible et focalisé. */ }
    }
  };
  overlay.querySelector("#asEmailDate").onchange = appliquerModele;
  actualiserDestinataires(); appliquerModele();

  overlay.querySelector("#asEmailSend").onclick = async () => {
    const bouton = overlay.querySelector("#asEmailSend");
    const resultat = overlay.querySelector("#asEmailResult");
    const subject = overlay.querySelector("#asEmailSubject").value.trim();
    const message = overlay.querySelector("#asEmailMessage").value.trim();
    if (!audience()) { resultat.textContent = "Choisissez d’abord les destinataires."; overlay.querySelector("#asEmailRecipients").open = true; return; }
    const c = compteur(audience());
    if (!c.nombre) { resultat.textContent = "Aucune adresse utilisable pour ce choix."; return; }
    if (overlay.querySelector("#asEmailTemplate").value === "cancellation" && !overlay.querySelector("#asEmailDate").value) {
      resultat.textContent = "Choisissez la date de la séance annulée.";
      overlay.querySelector("#asEmailMessageStep").open = true;
      const dateInput = overlay.querySelector("#asEmailDate"); dateInput.focus();
      try { dateInput.showPicker?.(); } catch { /* Le champ reste visible et focalisé. */ }
      return;
    }
    if (!subject || !message) { resultat.textContent = "L’objet et le message sont obligatoires."; return; }
    const resteCreneau = `${subject}\n${message}`.match(/\[[^\]\n]{1,80}\]/)?.[0];
    if (resteCreneau) { resultat.textContent = `Remplacez « ${resteCreneau} » dans ${subject.includes(resteCreneau) ? "l’objet" : "le message"} avant l’envoi.`; overlay.querySelector("#asEmailMessageStep").open = true; return; }
    if (!confirm(`Envoyer ${c.nombre} e-mail(s) séparés et confidentiels ?`)) return;
    bouton.disabled = true; piecesJointes.lock(true); resultat.textContent = "Envoi en cours…";
    try {
      const attachmentPayload = await piecesJointes.forServer();
      if (globalThis.EpsEmailBackground && await EpsEmailBackground.disponible()) {
        const response = await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-slot-email`, { method: "POST", body: JSON.stringify({
          requestId: crypto.randomUUID(), slotId: slot.id, audience: audience(), subject, message,
          template: overlay.querySelector("#asEmailTemplate").value, selectedDate: overlay.querySelector("#asEmailDate").value || null,
          ...attachmentPayload, senderName: professeur, background: true
        }) });
        const bilan = await response.json();
        if (!response.ok) throw Error(bilan.error || "L’envoi n’a pas pu être lancé.");
        resultat.innerHTML = resumeEnvoiFond(bilan);
        resultat.scrollIntoView({ block: "nearest" });
        bouton.textContent = "Envoi lancé";
        EpsEmailBackground.suivre();
        return;
      }
      const response = await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-slot-email`, { method: "POST", body: JSON.stringify({
        requestId: crypto.randomUUID(), slotId: slot.id, audience: audience(), subject, message,
        template: overlay.querySelector("#asEmailTemplate").value, selectedDate: overlay.querySelector("#asEmailDate").value || null,
        ...attachmentPayload, senderName: professeur
      }) });
      const bilan = await response.json();
      if(!response.ok)throw Error(bilan.error||"L’envoi a échoué.");
      resultat.innerHTML = `<b>${bilan.sent || 0} e-mail(s) envoyé(s).</b>${bilan.failed ? `<span>${bilan.failed} échec(s).</span>` : ""}${bilan.missing?.length ? `<span>${bilan.missing.length} élève(s) sans adresse adaptée.</span>` : ""}`;
      if (!bilan.failed) bouton.textContent = "Envoyé";
    } catch (error) {
      resultat.textContent = error.message || "L’envoi a échoué.";
      bouton.disabled = false;piecesJointes.lock(false);
    }
  };
}

/** Ce que la fenêtre d'envoi affiche quand la campagne est partie en arrière-plan. */
function resumeEnvoiFond(bilan) {
  const sansAdresse = Array.isArray(bilan.missing) ? bilan.missing.length : 0;
  const note = sansAdresse ? `<span>${sansAdresse} élève(s) sans adresse adaptée, non prévenu(s).</span>` : "";
  if (!bilan.queued) return `<b>Aucun e-mail à envoyer.</b>${note}`;
  return `<b>Envoi lancé : ${Number(bilan.total || 0)} e-mail(s) partent en arrière-plan.</b>`
    + `<span class="ok">Vous pouvez fermer cette fenêtre ou quitter le site : l’envoi continue, et une fenêtre vous préviendra à la fin.</span>${note}`;
}

async function ouvrirFicheCreneau(slot) {
  if (!slot) return;
  const panel = document.getElementById("unssPanel"); ouvrirFenetreUnss();
  panel.classList.remove("as-full-panel", "as-list-modal", "as-call-modal", "as-date-panel");
  panel.classList.add("ui-modal-panel");
  panel.innerHTML = `<div class="ui-modal-head"><div><small>CRÉNEAU AS</small><h2>${unssText(slot.activity_name)}</h2></div><button class="ui-modal-close" id="asClose" aria-label="Fermer">×</button></div><div class="ui-modal-body"><section class="as-main-card"><div class="as-main-title"><i>${iconeActiviteAS(slot.activity_name)}</i><div><h2>${unssText(slot.activity_name)}</h2><p>⌖ ${unssText(slot.location || "Lieu non renseigné")}</p><p>👤 ${unssText(slot.responsible_teacher || "Professeur non attribué")}</p><p>▣ ${unssText(capitaliseJour(slot.day_of_week))} · ${unssText(slot.start_time || "")}–${unssText(slot.end_time || "")}</p></div></div></section><div class="ui-indicator-grid"><button class="ui-indicator" id="asMetricInscrits"><i>♟</i><span><b>${elevesDuCreneau(slot.id).length}</b><small>élèves inscrits</small></span></button><div class="ui-indicator"><i>▣</i><span><b>${seancesDuCreneau(slot.id).length}</b><small>appels enregistrés</small></span></div></div><div class="as-action-grid"><button id="asStudents">♟＋<b>Élèves</b></button><button id="asBalance">▥<b>Bilan</b></button></div><div class="top" style="margin:12px 0"><div class="muted">Les appels se créent et se modifient uniquement depuis l’onglet <strong>Appel AS</strong>.</div><details class="ui-actions"><summary>Actions</summary><div class="ui-actions-menu"><button id="asEmail">✉ Envoyer un e-mail</button><button id="asExport">⇩ Télécharger</button><button id="asEdit">✎ Modifier le créneau</button><button class="danger" id="asDelete">⌫ Supprimer ce créneau</button></div></details></div><section class="as-about"><h3>▤ À propos</h3><p>${unssText(slot.notes || "Créneau ouvert aux élèves inscrits. Pensez à vérifier le matériel et les dispenses avant l’appel.")}</p></section></div>`;
  asClose.onclick=()=>fermerFenetreUnss(); asStudents.onclick=()=>ouvrirElevesCreneau(slot); asBalance.onclick=()=>ouvrirBilanCreneau(slot); asExport.onclick=()=>showCreneauExport(slot,elevesDuCreneau(slot.id)); asEmail.onclick=()=>ouvrirEmailCreneau(slot);asEdit.onclick=()=>openUnssSlotPanel(slot);asDelete.onclick=()=>supprimerCreneau(slot.id);
  const extraireEmails=document.createElement('button');
  extraireEmails.id='asExtractEmails';extraireEmails.type='button';extraireEmails.textContent='⇩ Extraire les e-mails';
  document.getElementById('asExport').after(extraireEmails);
  extraireEmails.onclick=()=>{
    try { exporterEmailsCreneau(slot); }
    catch(error) { alert(error.message||'Le fichier Excel n’a pas pu être créé.'); }
  };
  document.getElementById("asMetricInscrits").onclick=()=>ouvrirListeInscritsCreneau(slot);
}

/** Tous les inscrits actifs du créneau, sans dépendre des filtres ou de la pagination. */
function exporterEmailsCreneau(slot) {
  const ids=new Set(unssInscriptions.filter(i=>!i.deleted&&String(i.slot_id)===String(slot.id)).map(i=>String(i.student_id)));
  const students=unssStudents.filter(s=>!s.deleted&&ids.has(String(s.id))).sort((a,b)=>String(a.last_name||'').localeCompare(String(b.last_name||''),'fr')||String(a.first_name||'').localeCompare(String(b.first_name||''),'fr'));
  if(!students.length)throw Error('Aucun élève inscrit dans ce créneau : aucun fichier à extraire.');
  const parents=s=>[...new Map([s.parent_email,s.parent1_email,s.parent2_email].flatMap(value=>String(value||'').split(/[;,\n]+/)).map(value=>value.trim()).filter(Boolean).map(value=>[value.toLowerCase(),value])).values()].join(' ; ');
  EpsToolDocuments.download({
    title:`E-mails AS — ${slot.activity_name||'Créneau'} — ${slot.day_of_week||''} ${slot.start_time||''}`.trim(),
    context:`${students.length} élève(s) inscrit(s) · Les adresses non renseignées restent vides.`,
    headers:['Nom','Prénom','E-mail élève','E-mail parent(s)'],
    rows:students.map(s=>[s.last_name||'',s.first_name||'',s.student_email||'',parents(s)])
  },'Excel');
}

/** Nombre d'eleves ayant place ce creneau dans l'un de leurs trois voeux. */
function compterVoeux(slotId) {
  return unssStudents.filter(s =>
    s.wish1_slot_id === slotId || s.wish2_slot_id === slotId || s.wish3_slot_id === slotId).length;
}

/**
 * Supprimer un creneau demande par des eleves effacerait leur voeu sans que rien ne le
 * signale : on annonce le nombre concerne avant de confirmer. Les voeux gardent leur
 * intitule lisible (wish1/2/3), seule la reference au creneau disparait.
 */
async function supprimerCreneau(slotId) {
  const demandes = compterVoeux(slotId);
  const slot = unssSlots.find(x => x.id === slotId);
  const avertissement = demandes > 0
    ? `

Attention : ${demandes} élève(s) ont placé ce créneau dans leurs voeux. Le voeu restera lisible mais ne pointera plus sur un créneau.`
    : "";
  if (!confirm(`Supprimer le créneau "${slot ? slot.activity_name : ""}" ?${avertissement}`)) return;
  try { await supprimerLigne("unss_slots", slotId); }
  catch (erreur) { alert(erreur.message || "Créneau non supprimé. Vérifiez votre connexion."); return; }
  await loadUnssSlots();
  renderUnssTab();
}

async function openUnssSlotPanel(slot) {
  const panel = document.getElementById("unssPanel");
  const isNew = !slot;
  const contexte = await loadTeamContext().catch(() => null);
  const professeurs = contexte?.members || [];
  const responsableActuel = slot?.responsible_teacher || "";
  const responsableIdActuel = slot?.assigned_teacher_id ||
    professeurs.find(p => (p.name || p.email) === responsableActuel)?.id || "";
  // Une ancienne valeur saisie librement doit rester sélectionnable même si le compte associé
  // n'est plus dans l'établissement : la modifier ne doit pas l'effacer silencieusement.
  const nomsProfesseurs = [...new Set(professeurs.map(p => p.name || p.email).filter(Boolean))];
  if (responsableActuel && !nomsProfesseurs.includes(responsableActuel)) nomsProfesseurs.unshift(responsableActuel);
  panel.classList.remove("as-full-panel", "as-list-modal", "as-call-modal", "as-date-panel");
  panel.classList.add("ui-modal-panel");
  panel.innerHTML = `<div class="ui-modal-head"><div><small>CRÉNEAU AS</small><h2>${isNew ? "Nouveau créneau AS" : "Modifier le créneau"}</h2></div><button type="button" class="ui-modal-close" id="unssSlotCloseBtn" aria-label="Fermer">×</button></div><div class="ui-modal-body">
    <label for="unssSlotActivity">Activité</label>
    <input type="text" id="unssSlotActivity" value="${slot ? unssText(slot.activity_name) : ""}" placeholder="Badminton, Cross, Futsal...">
    <label for="unssSlotDay">Jour</label>
    <select id="unssSlotDay">
      <option value="">Non renseigné</option>
      ${UNSS_SLOT_DAYS.map(j => `<option value="${j}"${slot && slot.day_of_week === j ? " selected" : ""}>${capitaliseJour(j)}</option>`).join("")}
    </select>
    <label for="unssSlotStart">Heure de début</label>
    <input type="time" id="unssSlotStart" value="${normaliserHeureCreneau(slot?.start_time)}">
    <label for="unssSlotEnd">Heure de fin</label>
    <input type="time" id="unssSlotEnd" value="${normaliserHeureCreneau(slot?.end_time)}">
    <label for="unssSlotLocation">Lieu</label>
    <input type="text" id="unssSlotLocation" value="${slot ? unssText(slot.location) : ""}" placeholder="Gymnase, stade...">
    <label for="unssSlotPlaces">Places (facultatif)</label>
    <input type="number" id="unssSlotPlaces" min="1" value="${slot && slot.max_places ? slot.max_places : ""}">
    <label for="unssSlotTeacher">Professeur responsable</label>
    <select id="unssSlotTeacher">
      <option value="">Non attribué</option>
      ${professeurs.map(prof => {
        const nom = prof.name || prof.email;
        return `<option value="${unssText(prof.id)}"${prof.id === responsableIdActuel ? " selected" : ""}>${unssText(nom)}</option>`;
      }).join("")}
    </select>
    ${nomsProfesseurs.length === 0 ? `<div class="muted">Aucun autre compte professeur n’est disponible dans cet établissement.</div>` : ""}
    <label for="unssSlotComment">Commentaire</label>
    <input type="text" id="unssSlotComment" value="${slot ? unssText(slot.comment) : ""}">
    <div class="error" id="unssSlotError"></div></div><div class="ui-modal-footer"><button class="secondary" id="unssSlotCancelBtn">Annuler</button><button id="unssSlotSaveBtn">Enregistrer</button></div>`;
  ouvrirFenetreUnss();

  document.getElementById("unssSlotCloseBtn").addEventListener("click", () => fermerFenetreUnss());
  document.getElementById("unssSlotCancelBtn").addEventListener("click", () => fermerFenetreUnss());
  document.getElementById("unssSlotSaveBtn").addEventListener("click", async () => {
    const activite = document.getElementById("unssSlotActivity").value.trim();
    if (!activite) { document.getElementById("unssSlotError").textContent = "L'activité est obligatoire."; return; }
    const places = parseInt(document.getElementById("unssSlotPlaces").value, 10);
    const professeurChoisi = document.getElementById("unssSlotTeacher");
    const body = {
      activity_name: activite,
      day_of_week: document.getElementById("unssSlotDay").value,
      start_time: normaliserHeureCreneau(document.getElementById("unssSlotStart").value),
      end_time: normaliserHeureCreneau(document.getElementById("unssSlotEnd").value),
      location: document.getElementById("unssSlotLocation").value.trim(),
      max_places: Number.isFinite(places) && places > 0 ? places : null,
      responsible_teacher: professeurChoisi.selectedOptions[0]?.textContent === "Non attribué"
        ? "" : professeurChoisi.selectedOptions[0]?.textContent || "",
      comment: document.getElementById("unssSlotComment").value.trim(),
      updated_at: new Date().toISOString()
    };
    if (affectationCreneauxActive) body.assigned_teacher_id = professeurChoisi.value || null;
    try {
      // institution_id est pose par le declencheur cote base : ne pas l'envoyer d'ici.
      if (isNew) {
        await enregistrerLigne("unss_slots",
          { id: crypto.randomUUID(), user_id: session.user_id, deleted: false, ...body });
      } else {
        await enregistrerLigne("unss_slots", { ...slot, ...body });
      }
    } catch (erreur) {
      document.getElementById("unssSlotError").textContent =
        erreur.message || "Créneau non enregistré. Vérifiez votre connexion.";
      return;
    }
    fermerFenetreUnss();
    await loadUnssSlots();
    renderUnssTab();
  });
}

/** Etape 1 pour licencier : on coche l'eleve deja present dans le repertoire Eleve LVH. */
/** Comparaison tolerante : sans accent, sans casse, pour chercher "Benoit" et trouver "Benoit". */
function chaineRecherche(valeur) {
  return String(valeur || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

/**
 * Classe les eleves par pertinence : un nom qui commence par la recherche passe avant un nom
 * qui la contient au milieu. Sur un repertoire d'etablissement de plus de mille eleves, une
 * simple liste alphabetique obligerait a faire defiler pour rien.
 */
function chercherEleves(eleves, recherche) {
  const q = chaineRecherche(recherche);
  if (!q) return eleves;
  const mots = q.split(/\s+/).filter(Boolean);
  return eleves
    .map(s => {
      const nom = chaineRecherche(s.last_name), prenom = chaineRecherche(s.first_name);
      // Chaque mot tape doit se retrouver quelque part : "abat nil" trouve ABAT Nil.
      if (!mots.every(m => nom.includes(m) || prenom.includes(m))) return null;
      const debut = mots.some(m => nom.startsWith(m) || prenom.startsWith(m));
      return { eleve: s, score: debut ? 0 : 1 };
    })
    .filter(Boolean)
    .sort((a, b) => a.score - b.score ||
      a.eleve.last_name.localeCompare(b.eleve.last_name, "fr") ||
      a.eleve.first_name.localeCompare(b.eleve.first_name, "fr"))
    .map(r => r.eleve);
}

/** Page courante de la fenetre de licence. Le repertoire depasse le millier de fiches. */
let pageLicence = 1;

/**
 * Choisir un eleve a licencier, dans le meme tableau que la Liste eleve.
 *
 * La fenetre n'affichait qu'une liste de noms : dans un repertoire de mille huit cents eleves,
 * deux "BENNANI Lina" ne se distinguent pas. On y retrouve donc les memes colonnes qu'ailleurs -
 * naissance, division, sexe, adresses - et la meme pagination, pour reconnaitre l'eleve avant de
 * le licencier plutot qu'apres.
 *
 * Sans case a cocher : licencier ouvre la fiche de l'eleve pour y saisir categorie, voeux et
 * taille de maillot. C'est un geste par eleve, pas une selection multiple.
 */
function openUnssPickPanel() {
  pageLicence = 1;
  const candidates = unssStudents.filter(s => !s.licensed);
  const panel = document.getElementById("unssPanel");
  panel.innerHTML = `<h2>Choisir un élève à licencier</h2>` +
    (candidates.length === 0
      ? `<div class="muted">Tous les élèves du répertoire sont déjà licenciés, ou le répertoire Élève LVH est vide. Importez-le d'abord dans cet onglet.</div>`
      : `<input type="search" id="unssPickSearch" placeholder="Rechercher un nom ou un prénom" autocomplete="off" style="width:100%">
         <div class="muted" id="unssPickCount" style="margin:8px 0"></div>
         <div id="unssPickResults"></div>`
    ) +
    `<button class="secondary" id="unssPickCancel" style="margin-top:14px">Annuler</button>`;
  ouvrirFenetreUnss();

  const resultats = document.getElementById("unssPickResults");
  if (resultats) {
    const champ = document.getElementById("unssPickSearch");
    const compteur = document.getElementById("unssPickCount");

    const afficher = () => {
      const trouves = trierEleves(chercherEleves(candidates, champ.value.trim()));
      const totalPages = Math.max(1, Math.ceil(trouves.length / TAILLE_PAGE_LISTE));
      if (pageLicence > totalPages) pageLicence = totalPages;
      const debut = (pageLicence - 1) * TAILLE_PAGE_LISTE;
      const page = trouves.slice(debut, debut + TAILLE_PAGE_LISTE);

      compteur.textContent = trouves.length === 0
        ? "Aucun élève ne correspond."
        : `${debut + 1}–${debut + page.length} sur ${trouves.length} élève(s) à licencier`;
      resultats.innerHTML = paginationHtml(pageLicence, totalPages, "licence")
        + tableauLicenceHtml(page);

      resultats.querySelectorAll("[data-licence-page]").forEach(b =>
        b.addEventListener("click", () => { pageLicence = Number(b.dataset.licencePage); afficher(); }));
      resultats.querySelectorAll("[data-licence-tri]").forEach(b =>
        b.addEventListener("click", () => {
          const cle = b.dataset.licenceTri;
          triEleve = { cle, croissant: triEleve.cle === cle ? !triEleve.croissant : true };
          afficher();
        }));
      resultats.querySelectorAll("[data-licence-eleve]").forEach(ligne =>
        ligne.addEventListener("click", () => {
          openUnssStudentPanel(unssStudents.find(s => s.id === ligne.dataset.licenceEleve), true);
        }));
    };

    champ.addEventListener("input", () => { pageLicence = 1; afficher(); });
    afficher();
    champ.focus();
  }
  document.getElementById("unssPickCancel").addEventListener("click", () => fermerFenetreUnss());
}

/** Le tableau de la fenetre de licence : memes colonnes que la Liste eleve, sans case a cocher. */
function tableauLicenceHtml(eleves) {
  let html = `<div class="tableDefilante"><table class="eleveTable"><thead><tr>`;
  COLONNES_ELEVE.forEach(c => {
    const actif = triEleve.cle === c.cle;
    html += `<th><button type="button" class="eleveTri${actif ? " actif" : ""}" data-licence-tri="${c.cle}">`
      + `${planningText(c.titre)}${actif ? (triEleve.croissant ? " ▲" : " ▼") : ""}</button></th>`;
  });
  html += `</tr></thead><tbody>`;
  eleves.forEach(e => {
    html += `<tr class="unssPickLigne" data-licence-eleve="${e.id}">`
      + COLONNES_ELEVE.map(c => `<td>${planningText(c.texte ? c.texte(e) : c.valeur(e))}</td>`).join("")
      + `</tr>`;
  });
  return html + `</tbody></table></div>`;
}

/** Etape 2 (ou modification directe) : identite + categorie + voeux + taille maillot + emails. */
function openUnssStudentPanel(student, licensing, directoryEditing = false) {
  // Keep the exact pre-edit record, even if a sync refreshes the shared student list.
  student = student ? structuredClone(student) : student;
  const panel = document.getElementById("unssPanel");
  const isNew = !student;
  const category = student ? student.category : "MINIME";
  panel.classList.remove("as-full-panel", "as-list-modal", "as-call-modal", "as-date-panel");
  panel.classList.add("ui-modal-panel");
  panel.innerHTML = `
    <div class="student-editor-hero"><span aria-hidden="true">👤</span><div>
      <small>RÉPERTOIRE DES ÉLÈVES</small>
      <h2>${licensing ? "Licencier " + planningText(student.first_name || "") : (isNew ? "Nouvel élève" : "Modifier l’élève")}</h2>
      <p>${isNew ? "Complétez l’identité et les coordonnées." : "Les changements seront synchronisés avec l’application."}</p>
    </div></div>
    <div class="student-editor-section"><h3>Identité</h3>
    <div class="student-editor-grid">
    <label for="unssLastName">Nom</label>
    <input type="text" id="unssLastName" value="${student ? planningText(student.last_name) : ""}">
    <label for="unssFirstName">Prénom</label>
    <input type="text" id="unssFirstName" value="${student ? planningText(student.first_name) : ""}">
    <label for="unssDivision">Division (classe d'origine)</label>
    <input type="text" id="unssDivision" placeholder="ex : 2.1, 6e3" value="${student ? planningText(student.division || "") : ""}">
    <label for="unssBirth">Date de naissance (JJ/MM/AAAA)</label>
    <input type="text" id="unssBirth" value="${formatFrDate(student ? student.birth_date_epoch_millis : null)}">
    <label for="unssSex">Sexe</label>
    <select id="unssSex">
      <option value=""${!student || !student.sex ? " selected" : ""}>Non renseigné</option>
      <option value="M"${student && student.sex === "M" ? " selected" : ""}>Garçon</option>
      <option value="F"${student && student.sex === "F" ? " selected" : ""}>Fille</option>
    </select>
    <label for="unssCategory">Catégorie</label>
    <select id="unssCategory">${UNSS_CATEGORIES.map(c => `<option value="${c.value}"${c.value === category ? " selected" : ""}>${unssCategoryLabel(c.value, student ? student.sex : "")}</option>`).join("")}</select>
    </div></div>
    ${licensing || (student && student.licensed) ? `
      <div class="student-editor-section"><h3>Association sportive</h3>
      <div class="student-editor-grid">
      ${[1, 2, 3].map(n => `
        <label for="unssWish${n}">Voeu ${n}</label>
        ${menuCreneaux(`unssWish${n}`, student ? student[`wish${n}_slot_id`] : null, student ? student[`wish${n}`] : "")}
      `).join("")}
      <label for="unssJersey">Taille maillot</label>
      <input type="text" id="unssJersey" value="${student ? planningText(student.jersey_size || "") : ""}">
      </div></div>
      <div class="student-editor-section"><h3>Hébergement</h3>
      <div class="student-editor-grid">
      <label for="unssHostAvailable">Peut héberger un(e) camarade</label>
      <select id="unssHostAvailable">
        <option value="non"${!student || !student.host_available ? " selected" : ""}>Non</option>
        <option value="oui"${student && student.host_available ? " selected" : ""}>Oui</option>
      </select>
      </div>
      <div class="student-editor-grid" id="unssHostDetails" style="${student && student.host_available ? "" : "display:none"}">
      <label for="unssHostCapacity">Nombre de places</label>
      <input type="number" id="unssHostCapacity" min="1" value="${student && student.host_capacity ? student.host_capacity : ""}">
      <label for="unssHostAgeMin">Âge souhaité (si possible)</label>
      <div style="display:flex; gap:8px">
        <input type="number" id="unssHostAgeMin" min="0" max="25" placeholder="de" value="${student && student.host_age_min ? student.host_age_min : ""}" style="width:80px">
        <input type="number" id="unssHostAgeMax" min="0" max="25" placeholder="à" value="${student && student.host_age_max ? student.host_age_max : ""}" style="width:80px">
      </div>
      <label for="unssHostSexPref">Sexe souhaité</label>
      <select id="unssHostSexPref">
        <option value=""${!student || !student.host_sex_pref ? " selected" : ""}>Indifférent</option>
        <option value="F"${student && student.host_sex_pref === "F" ? " selected" : ""}>Fille</option>
        <option value="M"${student && student.host_sex_pref === "M" ? " selected" : ""}>Garçon</option>
      </select>
      </div></div>
      <div class="student-editor-section"><h3>Dossier administratif</h3>
      <div class="student-editor-grid">
      <label for="unssMissingPayment">Il manque le paiement</label>
      <input type="checkbox" id="unssMissingPayment" style="width:auto; justify-self:start"${student && student.payment_missing ? " checked" : ""}>
      <label for="unssMissingCertificate">Il manque le certificat médical</label>
      <input type="checkbox" id="unssMissingCertificate" style="width:auto; justify-self:start"${student && student.medical_certificate_missing ? " checked" : ""}>
      </div></div>
    ` : ""}
    ${directoryEditing || licensing || (student && student.licensed) ? `
      <div class="student-editor-section"><h3>Coordonnées</h3>
      <div class="student-editor-grid">
      <label for="unssEmailEleve">Email élève</label>
      <input type="email" id="unssEmailEleve" value="${student ? planningText(student.student_email || "") : ""}">
      <label for="unssEmailParent">Email parent</label>
      <input type="email" id="unssEmailParent" value="${student ? planningText(student.parent_email || "") : ""}">
      </div></div>
    ` : ""}
    <div class="student-editor-actions"><button id="unssSaveBtn">✓ Enregistrer</button>
    ${!isNew && student.licensed && unssAdmin ? `<button class="secondary" id="unssUnlicenseBtn">Retirer la licence AS</button>` : ""}
    <button class="secondary" id="unssCancelBtn">Annuler</button></div>
    <div class="error" id="unssError"></div>`;
  ouvrirFenetreUnss();
  panel.closest(".searchSheet")?.classList.add("ui-modal-wide");

  document.getElementById("unssBirth").addEventListener("change", () => {
    if (!isNew) return;
    const birth = parseFrDate(document.getElementById("unssBirth").value);
    const schoolYear = (document.getElementById("schoolYear") || {}).value || "2026-2027";
    document.getElementById("unssCategory").value = computeUnssCategory(birth, schoolYear);
  });
  document.getElementById("unssSex").addEventListener("change", () => {
    // Les intitules de categorie s'accordent au sexe : on les reecrit sans perdre la selection.
    const select = document.getElementById("unssCategory");
    const choisie = select.value, sexe = document.getElementById("unssSex").value;
    select.innerHTML = UNSS_CATEGORIES
      .map(c => `<option value="${c.value}"${c.value === choisie ? " selected" : ""}>${unssCategoryLabel(c.value, sexe)}</option>`)
      .join("");
  });
  document.getElementById("unssHostAvailable")?.addEventListener("change", () => {
    const details = document.getElementById("unssHostDetails");
    if (details) details.style.display = document.getElementById("unssHostAvailable").value === "oui" ? "" : "none";
  });
  document.getElementById("unssCancelBtn").addEventListener("click", () => fermerFenetreUnss());
  // Retirer la licence sans effacer la fiche : l'eleve redevient un simple eleve du repertoire,
  // ses voeux et sa taille de maillot n'ont plus de raison d'etre gardes. A distinguer de
  // "Supprimer", qui efface toute la fiche (identite comprise) et n'a rien a voir avec cette
  // demande frequente : ne plus le voir dans les licencies AS sans perdre son dossier eleve.
  document.getElementById("unssUnlicenseBtn")?.addEventListener("click", async () => {
    if (!confirm(`Retirer la licence AS de ${student.first_name} ${student.last_name} ? L'élève reste dans le répertoire, mais disparaît des licenciés AS.`)) return;
    try {
      await enregistrerLigne("unss_students", {
        ...student, licensed: false,
        wish1_slot_id: null, wish1: "", wish2_slot_id: null, wish2: "", wish3_slot_id: null, wish3: "",
        jersey_size: "", host_available: false, host_capacity: null, host_age_min: null, host_age_max: null,
        host_sex_pref: null, payment_missing: false, medical_certificate_missing: false,
        updated_at: new Date().toISOString()
      }, student);
    } catch (erreur) {
      document.getElementById("unssError").textContent = erreur.message || "Licence non retirée. Vérifiez la connexion.";
      return;
    }
    fermerFenetreUnss();
    await loadUnssStudents();
    renderUnssTab();
  });
  document.getElementById("unssSaveBtn").addEventListener("click", async () => {
    const lastName = document.getElementById("unssLastName").value.trim();
    const firstName = document.getElementById("unssFirstName").value.trim();
    if (!lastName || !firstName) { document.getElementById("unssError").textContent = "Nom et prénom obligatoires."; return; }
    const birth = parseFrDate(document.getElementById("unssBirth").value);
    const body = {
      last_name: lastName, first_name: firstName, birth_date_epoch_millis: birth,
      category: document.getElementById("unssCategory").value,
      sex: document.getElementById("unssSex").value,
      division: document.getElementById("unssDivision").value.trim(),
      updated_at: new Date().toISOString()
    };
    const emailEleveField = document.getElementById("unssEmailEleve");
    const emailParentField = document.getElementById("unssEmailParent");
    if (emailEleveField) body.student_email = emailEleveField.value.trim() || null;
    if (emailParentField) body.parent_email = emailParentField.value.trim() || null;
    const wishField = document.getElementById("unssWish1");
    if (wishField) {
      body.licensed = true;
      // On enregistre la reference au creneau et son intitule lisible : l'intitule survit a
      // la suppression du creneau, et reste affichable pour les voeux saisis avant ce module.
      for (const n of [1, 2, 3]) {
        const slotId = document.getElementById(`unssWish${n}`).value;
        const slot = unssSlots.find(x => x.id === slotId);
        body[`wish${n}_slot_id`] = slotId || null;
        body[`wish${n}`] = slot ? unssSlotLabel(slot) : "";
      }
      body.jersey_size = document.getElementById("unssJersey").value;
      const hebergeOui = document.getElementById("unssHostAvailable").value === "oui";
      body.host_available = hebergeOui;
      body.host_capacity = hebergeOui ? (+document.getElementById("unssHostCapacity").value || null) : null;
      body.host_age_min = hebergeOui ? (+document.getElementById("unssHostAgeMin").value || null) : null;
      body.host_age_max = hebergeOui ? (+document.getElementById("unssHostAgeMax").value || null) : null;
      body.host_sex_pref = hebergeOui ? (document.getElementById("unssHostSexPref").value || null) : null;
      body.payment_missing = document.getElementById("unssMissingPayment").checked;
      body.medical_certificate_missing = document.getElementById("unssMissingCertificate").checked;
    }
    // Ligne entiere : la file d'attente ne porte pas de retouches, et un envoi differe qui
    // n'emporterait que les champs saisis effacerait les autres.
    const studentId = isNew ? crypto.randomUUID() : student.id;
    try {
      if (isNew) {
        await enregistrerLigne("unss_students",
          { id: studentId, user_id: session.user_id, licensed: false, deleted: false, ...body });
      } else {
        // L'identifiant reste identique : une correction de division ne duplique pas l'eleve
        // et conserve ses licences, ses voeux et ses inscriptions AS.
        await enregistrerLigne("unss_students", { ...student, ...body }, student);
      }
      // Le voeu 1 est le choix prioritaire de l'eleve : l'inscrire tout de suite au creneau
      // correspondant evite un aller-retour ("Ajouter des eleves" > le retrouver > confirmer)
      // pour ce qui est deja decide. Les voeux 2 et 3 restent proposes (precoches) depuis le
      // creneau, au cas ou la place manque sur le premier choix.
      if (body.wish1_slot_id) await inscrireAutomatiquementVoeu1(studentId, body.wish1_slot_id);
    } catch (erreur) {
      document.getElementById("unssError").textContent =
        erreur.message || "Élève non enregistré. Vérifiez la connexion.";
      return;
    }
    fermerFenetreUnss();
    await loadUnssStudents();
    renderUnssTab();
  });
}

/**
 * Inscrit l'eleve a son creneau de voeu 1, sans doublon si une inscription existe deja (voeu
 * modifie deux fois, ou saisi hors ligne puis rejoue). Silencieuse en cas d'echec reseau : la
 * fiche eleve est deja enregistree, l'inscription se rattrapera au prochain "Ajouter des eleves"
 * plutot que de faire echouer toute la licence pour cette seule etape.
 */
async function inscrireAutomatiquementVoeu1(studentId, slotId) {
  try {
    // unss_memberships est une table suivie (hors-connexion.js) : le filtre s'applique en JS via
    // "ou", pas dans la requete - le chemin direct ci-dessous ne sert qu'au repli non suivi.
    const existantes = await lireTable("unss_memberships",
      `unss_memberships?slot_id=eq.${encodeURIComponent(slotId)}&student_id=eq.${encodeURIComponent(studentId)}&deleted=eq.false&select=id`,
      { ou: r => r.slot_id === slotId && r.student_id === studentId });
    if (existantes.length) return false;
    const ligne = {
      id: crypto.randomUUID(), user_id: session.user_id, slot_id: slotId,
      student_id: studentId, enrolled_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted: false
    };
    await enregistrerLigne("unss_memberships", ligne);
    // unss_memberships n'est relue qu'une fois par session (chargement paresseux, voir
    // loadUnssInscriptions) : sans ce push, l'eleve resterait absent de l'ecran "Eleves inscrits"
    // tant que l'onglet Creneaux AS n'est pas rouvert depuis zero.
    unssInscriptions.push(ligne);
    return true;
  } catch { return false; /* la fiche eleve reste enregistree ; l'inscription se fera manuellement si besoin */ }
}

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
        catch (erreur) { alert(erreur.message); return; }
      }
      openUnssGroupDetailPanel(group);
    });
  });
  document.getElementById("unssAddMemberBtn").addEventListener("click", () => openUnssAddMemberPanel(group, members.map(m => m.id)));
  document.getElementById("unssGroupEditBtn").addEventListener("click", () => openUnssGroupEditPanel(group));
  document.getElementById("unssGroupCloseBtn").addEventListener("click", () => fermerFenetreUnss());
  document.getElementById("unssGroupDeleteBtn").addEventListener("click", async () => {
    try { await supprimerLigne("unss_groups", group.id); }
    catch (erreur) { alert(erreur.message); return; }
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
          } catch (erreur) { alert(erreur.message); return; }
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
    catch (erreur) { btn.disabled = false; alert(erreur.message); return; }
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
      catch (erreur) { alert(erreur.message); return false; }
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
    if (elementsManquants.length && !confirm(`Cette fiche comporte ${elementsManquants.join(" et ")}.\n\nL’enregistrer quand même ?`)) {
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
      const toutEstBon = confirm("La fiche de cette date est-elle complète ?\n\nOK : tout est bon, l’alerte « à remplir » disparaît.\nAnnuler : il manque des choses, l’alerte reste.");
      nouveauxDetails.ficheValidee = toutEstBon;
      nouveauxDetails.ficheValideeLe = new Date().toISOString();
    }
    const millis = new Date(date + "T12:00:00").getTime();
    const conflits = conflitsDateAs(millis, event?.id);
    if (conflits.length && (!forAdministration || !event || date!==new Date(Number(event.start_date_epoch_millis)).toISOString().slice(0,10)) && !confirm(`Conflit de calendrier le ${new Date(millis).toLocaleDateString("fr-FR")} :\n\n• ${conflits.join("\n• ")}\n\nEnregistrer quand même cette date AS ?`)) {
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
    if (!confirm(`Supprimer la date AS « ${event.label} » ?`)) return;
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
