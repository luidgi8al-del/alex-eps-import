/*
 * Demarrage du mode hors connexion, commun a toutes les rubriques.
 *
 * Vivait dans equipement.js, parce que les installations ont ete la premiere rubrique raccordee.
 * Ce n'etait plus sa place des que d'autres s'y ajoutent : la liste des tables suivies et le
 * rafraichissement des ecrans concernent tout le site.
 *
 * Script classique, comme les autres fichiers.
 */

/**
 * Les tables qui vivent aussi sur cet ordinateur.
 *
 * On n'ajoute une table qu'une fois ses ecrans raccordes : une table suivie mais lue en direct
 * ferait travailler le moteur pour rien, et une table raccordee mais non suivie ne recevrait
 * jamais les modifications des collegues.
 */
/*
 * L'ordre compte : les tables sont descendues l'une apres l'autre, et un ecran ne peut rien
 * afficher avant que la sienne soit arrivee. Le repertoire des eleves passait avant les creneaux
 * du planning : sur une copie neuve, il fallait attendre plus d'un millier de fiches pour voir
 * apparaitre un emploi du temps qui en compte quelques dizaines.
 *
 * Les petites tables d'abord, donc, et les grosses a la fin. Le planning et les cours
 * apparaissent en quelques secondes, le reste se remplit derriere sans qu'on l'attende.
 */
const TABLES_HORS_CONNEXION = [
  // Planning : peu de lignes, et c'est le premier ecran qu'on ouvre.
  "sport_installations", "classes", "class_schedule_slots", "period_activities",
  // Cours : cycles, grilles et criteres. C'est ici que le hors connexion sert le plus - on note
  // une classe sur un terrain, pas devant un ordinateur.
  "cycles", "evaluations", "evaluation_criteria",
  // Les deux plus grosses, gardees pour la fin : un millier d'eleves, et une note par eleve et
  // par critere.
  "students", "evaluation_scores"
];

/**
 * Deuxieme vague : ASLVH, tests EPS, sante, equipement, programmation.
 *
 * Elle ne s'allume que si schema_hors_connexion_2.sql a ete applique. Ce fichier pose les
 * colonnes manquantes et, surtout, l'index (updated_at, id) de chaque table. Sans cet index la
 * base parcourt et trie la table entiere a chaque page : c'est ce qui a mis l'instance a genoux
 * dans la nuit du 3 au 4 septembre 2026, quatre tables ayant ete raccordees sans lui.
 *
 * D'ou la marque plutot qu'un simple commentaire d'avertissement : le code peut etre publie avant
 * que le SQL soit passe, sans rien risquer, et le raccordement s'allume de lui-meme ensuite.
 * Personne n'a a se souvenir de l'ordre des operations.
 */
const TABLES_HORS_CONNEXION_VAGUE_2 = [
  // Meme principe : les petites d'abord.
  "unss_groups", "unss_slots", "unss_memberships", "unss_sessions",
  "eps_test_sessions",
  "health_dispensations", "health_accidents",
  "equipment", "epi_items", "epi_inspections", "installation_conflict_overrides",
  "official_programs", "annual_plan_blocks", "institution_calendar_events", "eps_period_dates",
  // Les volumineuses en dernier : le repertoire AS, l'appel et les resultats de tests.
  "unss_students", "unss_attendance", "eps_test_results"
];

/** Vrai si schema_hors_connexion_2.sql a ete applique sur cette base. */
async function schemaVague2Applique() {
  const key = `eps:offline-schema:${SUPABASE_URL}:${session?.user_id || ""}`;
  const cached = () => { try { return localStorage.getItem(key) === "2"; } catch { return false; } };
  if (navigator.onLine === false) return cached();
  try {
    const res = await apiFetch(
      `${SUPABASE_URL}/rest/v1/eps_schema_marks?name=eq.hors_connexion_2&select=name`);
    if (!res.ok) return cached();
    const available = (await res.json()).length > 0;
    try { if (available) localStorage.setItem(key, "2"); else localStorage.removeItem(key); } catch {}
    return available;
  } catch {
    // Pas de reseau, pas de table, pas de droit : dans le doute on n'allume pas.
    return cached();
  }
}

/**
 * Lecture et ecriture sans que l'appelant ait a savoir si la table est suivie.
 *
 * Chaque rubrique raccordee repetait le meme bloc : "si le mode hors connexion existe, lire la
 * copie locale, sinon interroger le serveur". Ce bloc a maintenant une autre raison d'exister :
 * la deuxieme vague de tables ne s'allume qu'une fois schema_hors_connexion_2.sql applique, donc
 * une meme table est lue localement ou en direct selon l'etat de la base. L'ecrire a la main dans
 * chaque fonction, c'etait la garantie d'en oublier un.
 *
 * Le chemin direct reste obligatoire : c'est lui qui sert tant que la table n'est pas suivie.
 */
const TABLES_HORS_CONNEXION_VAGUE_3 = ["eps_saved_tool_works", "sport_installation_contacts", "sport_installation_incidents"];
const TABLES_HORS_CONNEXION_VAGUE_4 = ["class_notes"];
const TABLES_HORS_CONNEXION_VAGUE_5 = ["class_documents", "class_document_returns"];
async function schemaVague4Applique() {
  const key=`eps:offline-schema-4:${SUPABASE_URL}:${session?.user_id||''}`;
  const cached=()=>{try{return localStorage.getItem(key)==='4'}catch{return false}};
  if(navigator.onLine===false)return cached();
  try {
    const res=await apiFetch(`${SUPABASE_URL}/rest/v1/eps_schema_marks?name=eq.hors_connexion_4&select=name`);
    if(!res.ok)return cached();
    const ready=(await res.json()).length>0;
    if(ready)localStorage.setItem(key,'4');else localStorage.removeItem(key);
    return ready;
  }catch{return cached()}
}
async function schemaVague5Applique() {
  const key=`eps:offline-schema-5:${SUPABASE_URL}:${session?.user_id||''}`;
  const cached=()=>{try{return localStorage.getItem(key)==='5'}catch{return false}};
  if(navigator.onLine===false)return cached();
  try {
    const res=await apiFetch(`${SUPABASE_URL}/rest/v1/eps_schema_marks?name=eq.hors_connexion_5&select=name`);
    if(!res.ok)return cached();
    const ready=(await res.json()).length>0;
    if(ready)localStorage.setItem(key,'5');else localStorage.removeItem(key);
    return ready;
  }catch{return cached()}
}
async function schemaVague3Applique() {
  const key = `eps:offline-schema-3:${SUPABASE_URL}:${session?.user_id || ""}`;
  const cached = () => { try { return localStorage.getItem(key) === "3"; } catch { return false; } };
  if (navigator.onLine === false) return cached();
  try {
    const res = await apiFetch(`${SUPABASE_URL}/rest/v1/eps_schema_marks?name=eq.hors_connexion_3&select=name`);
    if (!res.ok) return cached();
    const ready = (await res.json()).length > 0;
    try { if (ready) localStorage.setItem(key, "3"); else localStorage.removeItem(key); } catch {}
    return ready;
  } catch { return cached(); }
}

function tableSuivie(entite) {
  return Boolean(modeHorsConnexion?.adapter?.tables?.includes(entite));
}

/**
 * @param {string} entite table
 * @param {string} cheminDirect chemin PostgREST complet, filtres compris, pour la lecture serveur
 * @param {{ou?: Function, trier?: Function, avecSupprimes?: boolean}} [options] filtre et tri appliques a la copie locale
 */
async function lireTable(entite, cheminDirect, { ou, trier, avecSupprimes = false } = {}) {
  if (tableSuivie(entite)) {
    const lecture = await modeHorsConnexion.lire(entite, { ou, trier, avecSupprimes });
    return lecture.rows;
  }
  const res = await apiFetch(`${SUPABASE_URL}/rest/v1/${cheminDirect}`);
  return res.ok ? await res.json() : [];
}

/**
 * Enregistre une ligne complete. Hors connexion elle attend dans la file ; sinon elle part.
 *
 * Leve si le compte n'a pas le droit : le message doit s'afficher la ou l'on vient de cliquer,
 * pas plus tard.
 */
async function enregistrerLigne(entite, ligne, originalData) {
  try {
  // La colonne eps_test_sessions.created_at est un bigint (millisecondes).
  // Tous les outils passent par cette fonction : on protège donc aussi les anciens
  // écrans qui pourraient encore conserver une date ISO dans leur état local.
  if (entite === "eps_test_sessions" && ligne && Object.hasOwn(ligne, "created_at")) {
    const valeur = typeof ligne.created_at === "string"
      ? (/^\d+$/.test(ligne.created_at) ? Number(ligne.created_at) : Date.parse(ligne.created_at))
      : ligne.created_at;
    if (!Number.isSafeInteger(valeur) || valeur <= 0) {
      throw Error("Date de séance invalide : enregistrement interrompu avant la synchronisation.");
    }
    ligne = { ...ligne, created_at: valeur };
  }
  if (tableSuivie(entite)) {
    const result=await modeHorsConnexion.enregistrer(entite, ligne.id, ligne, originalData);
    globalThis.EpsToolSave?.written(true);return result;
  }
  const existe = await apiFetch(`${SUPABASE_URL}/rest/v1/${entite}?id=eq.${encodeURIComponent(ligne.id)}&select=id`);
  const dejaLa = existe.ok && (await existe.json()).length > 0;
  if (dejaLa) {
    const response=await apiFetch(`${SUPABASE_URL}/rest/v1/${entite}?id=eq.${encodeURIComponent(ligne.id)}`,
      { method: "PATCH", body: JSON.stringify(ligne) });
    if(!response.ok)throw Error(`Enregistrement refusé (${response.status}).`);
    globalThis.EpsToolSave?.written(false);return response;
  }
  const response=await apiFetch(`${SUPABASE_URL}/rest/v1/${entite}`, { method: "POST", body: JSON.stringify(ligne) });
  if(!response.ok)throw Error(`Enregistrement refusé (${response.status}).`);
  globalThis.EpsToolSave?.written(false);return response;
  }catch(error){globalThis.EpsToolSave?.failed();throw error}
}

/** Efface une ligne. L'effacement laisse une trace : sans elle, la ligne reviendrait. */
async function supprimerLigne(entite, id) {
  if (tableSuivie(entite)) return modeHorsConnexion.supprimer(entite, id);
  return apiFetch(`${SUPABASE_URL}/rest/v1/${entite}?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: new Date().toISOString() })
  });
}

/**
 * Les conflits s'ouvrent depuis le bandeau qui les annonce.
 *
 * Le panneau vivait dans Equipement > Installations - la premiere rubrique raccordee, et il n'en
 * a jamais bouge. Le bandeau "Conflit a verifier" s'affichait donc dans l'en-tete, sans dire ou
 * aller, et le panneau attendait dans un onglet sans rapport. Une saisie a trancher restait ainsi
 * en suspens sans que personne la voie.
 *
 * Le voile est pose sur le corps du document : le bandeau est visible partout, la fenetre doit
 * l'etre aussi.
 */
let conflitFocusRetour = null;
function fenetreConflits() {
  let voile = document.getElementById("conflictOverlay");
  if (voile) return voile;
  const panneau = document.getElementById("conflictPanel");
  if (!panneau) return null;

  voile = document.createElement("div");
  voile.className = "searchOverlay ui-modal-overlay";
  voile.id = "conflictOverlay";
  voile.innerHTML = `<div class="searchSheet" role="dialog" aria-modal="true" aria-labelledby="conflictTitle">
    <div class="top" style="margin-bottom:6px"><h2 id="conflictTitle" style="margin:0">Saisies à trancher</h2>
      <button class="secondary" id="conflictClose" style="margin-top:0">Fermer</button></div></div>`;
  document.body.appendChild(voile);
  voile.querySelector(".searchSheet").appendChild(panneau);
  voile.querySelector("#conflictClose").addEventListener("click", () => fermerFenetreConflits());
  voile.addEventListener("click", e => { if (e.target === voile) fermerFenetreConflits(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && voile.classList.contains("open")) fermerFenetreConflits();
  });
  return voile;
}

function fermerFenetreConflits() {
  document.getElementById("conflictOverlay")?.classList.remove("open");
  if (conflitFocusRetour?.isConnected && conflitFocusRetour.getClientRects().length) conflitFocusRetour.focus({ preventScroll: true });
  conflitFocusRetour = null;
}

async function ouvrirFenetreConflits() {
  const overlay = fenetreConflits();
  if (!overlay) return;
  if (!overlay.classList.contains('open')) conflitFocusRetour = document.activeElement;
  overlay.classList.add("open");
  overlay.querySelector('#conflictClose')?.focus({ preventScroll: true });
  try { await modeHorsConnexion?.rafraichirConflits(); } catch { /* le panneau dira ce qu'il sait */ }
}

/** Ce qu'il faut redessiner quand le retard est rattrape, selon l'onglet ouvert. */
function rafraichirApresSynchro() {
  if (currentWebTab === "home") {
    if (typeof loadHomeModuleSummaries === "function") loadHomeModuleSummaries();
    if (typeof loadTodayCard === "function") loadTodayCard();
  }
  if (currentWebTab === "equipement") { loadInstallationsList(); loadEquipmentList?.(); loadEpiList?.(); }
  if (currentWebTab === "classes") loadImports();
  if (currentWebTab === "planning" || currentWebTab === "programmation") renderPlanningTab();
  if (currentWebTab === "unss") rafraichirAslvhApresSynchro?.();
  if (currentWebTab === "health") rafraichirSanteApresSynchro?.();
  if (currentWebTab === "outils") rafraichirOutilsApresSynchro?.();
}

/**
 * Demarre le mode hors connexion (la partie "application installable" du site).
 *
 * Charge a la demande, et jamais bloquant : une panne de ce cote ne doit pas empecher
 * d'utiliser le site. D'ou le catch silencieux - chaque rubrique raccordee sait retomber sur
 * son fonctionnement d'avant, en direct avec Supabase.
 */
let modeHorsConnexion = null;
/** Cadence de rafraichissement pendant une synchronisation en cours. */
const DELAI_RAFRAICHISSEMENT_MS = 3000;
let dernierRafraichissement = 0;
let demarrageHorsConnexion = null;
async function demarrerModeHorsConnexion() {
  if (modeHorsConnexion) return modeHorsConnexion;
  if (!demarrageHorsConnexion) demarrageHorsConnexion = initialiserModeHorsConnexion().finally(() => { demarrageHorsConnexion = null; });
  return demarrageHorsConnexion;
}
async function schemaLessonRecoveryApplied() {
  const key=`eps:lesson-recovery:${session?.user_id || ''}`;
  if(!navigator.onLine)return localStorage.getItem(key)==='1';
  try {
    const response=await apiFetch(`${SUPABASE_URL}/rest/v1/eps_lesson_archives?select=id,cycle_id,version,updated_at&limit=0`);
    if(!response.ok)return false;
    localStorage.setItem(key,'1');return true;
  }catch{return localStorage.getItem(key)==='1';}
}
async function initialiserModeHorsConnexion() {
  try {
    const tablesSuivies = (await schemaVague2Applique())
      ? [...TABLES_HORS_CONNEXION, ...TABLES_HORS_CONNEXION_VAGUE_2]
      : TABLES_HORS_CONNEXION;
    if (await schemaVague3Applique()) tablesSuivies.push(...TABLES_HORS_CONNEXION_VAGUE_3);
    if (await schemaVague4Applique()) tablesSuivies.push(...TABLES_HORS_CONNEXION_VAGUE_4);
    if (await schemaVague5Applique()) tablesSuivies.push(...TABLES_HORS_CONNEXION_VAGUE_5);
    if (await schemaLessonRecoveryApplied()) tablesSuivies.push('eps_lesson_archives');
    const module = await import("./pwa/bootstrap.js");
    modeHorsConnexion = await module.demarrerHorsConnexion({
      url: SUPABASE_URL,
      anonKey: SUPABASE_KEY,
      // Relue a chaque appel : une bascule de compte ne doit pas figer le moteur sur l'ancien.
      session: () => session,
      // Au retour du reseau, la file d'attente a justement quelque chose a envoyer : c'est le
      // pire moment pour qu'un jeton expire arrete tout.
      renouveler: () => (typeof renouvelerSession === "function" ? renouvelerSession() : Promise.resolve(false)),
      statusElement: document.getElementById("syncStatus"),
      conflictElement: document.getElementById("conflictPanel"),
      // Miroir des regles de la base : ce qui sera refuse n'entre pas dans la file d'attente.
      droits: droitEcriture,
      // Le reste du site continue de parler a Supabase en direct.
      tables: tablesSuivies
    });
    // Le banc d'essai doit pouvoir reproduire une connexion fermee sous les pieds.
    globalThis.__baseHorsConnexion = async () => {
      const base = await import("./pwa/storage/database.js");
      return { fermerConnexion: () => base.fermerConnexionPourEssai() };
    };
    modeHorsConnexion?.surEtat(detail => {
      // Le bandeau devient un bouton quand il y a quelque chose a trancher : il annonce, il doit
      // aussi mener.
      const bandeau = document.getElementById("syncStatus");
      if (bandeau) {
        const aTrancher = Boolean(detail.conflicts);
        bandeau.classList.toggle("cliquable", aTrancher);
        bandeau.title = aTrancher ? "Cliquez pour trancher les saisies en conflit" : (bandeau.title || "");
      }
      if (detail.state === "synced") { dernierRafraichissement = 0; rafraichirApresSynchro(); return; }
      // Pendant une longue premiere lecture, l'ecran restait vide jusqu'au bout, puis se
      // remplissait d'un coup. On le redessine au fil de l'eau, sans le faire a chaque page :
      // le rendu coute plus cher que la lecture qui vient de l'alimenter.
      //
      // Ce rafraichissement doit rester local. Il ne l'etait pas : la liste des classes relisait
      // le contexte d'equipe a chaque passage, soit une fonction SQL couteuse toutes les
      // secondes et demie pendant plusieurs minutes. Le contexte est desormais retenu le temps
      // de la session (voir loadTeamContext). Avant d'ajouter un ecran ici, verifier qu'il se
      // redessine sans rien demander au serveur.
      if (detail.state === "syncing" && detail.lues) {
        const maintenant = Date.now();
        if (maintenant - dernierRafraichissement < DELAI_RAFRAICHISSEMENT_MS) return;
        dernierRafraichissement = maintenant;
        rafraichirApresSynchro();
      }
    });
  } catch (e) {
    console.warn("Mode hors connexion indisponible :", e.message);
    modeHorsConnexion = null;
  }
  document.getElementById("syncStatus")?.addEventListener("click", () => {
    if (document.getElementById("syncStatus").classList.contains("cliquable")) ouvrirFenetreConflits();
  });
  return modeHorsConnexion;
}
