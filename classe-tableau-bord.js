/*
 * Tableau de bord d'une classe : periodes, seances datees, grilles proposees, emploi du temps.
 *
 * Sorti d'index.html. Script classique, comme les dix autres fichiers du site :
 * les fonctions restent accessibles depuis les autres fichiers sans rien exporter,
 * et ce fichier est charge avant le script principal qui s'en sert.
 */

// ---- Tableau de bord d'une classe (miroir de ClassPeriodDashboard.kt) ----
// Une periode a la fois : l'activite programmee, ses exercices rapides, et l'acces
// direct aux evaluations. C'est la vue qu'on ouvre juste avant un cours.

let dashboardClass = null;
let dashboardPeriod = 1;
let dashboardActivities = [];
let dashboardExerciseType = "WARMUP";
// Ce que le tableau de bord doit connaitre pour ressembler a celui de l'application : le
// cycle porte la seance en cours, les evaluations et les tests alimentent le recapitulatif,
// les dispenses la derniere carte.
let classesConnues = [];
let dashboardCycles = [];
let dashboardEvaluations = [];
let dashboardTests = [];
let dashboardDispenses = [];
let dashboardStudents = [];
let dashboardSeanceEnregistrable = true;
let dashboardSlots = [];
/** Jour choisi quand la periode porte deux activites differentes. Null = celui d'aujourd'hui. */
let dashboardJour = null;
// Numero choisi a la main pendant cette visite. Le calendrier reprend la main au rechargement :
// un decalage ponctuel (seance annulee) ne doit pas figer l'affichage pour le reste du cycle.
let dashboardSeanceManuelle = null;

// ---- Preparation temporaire d'une seance -----------------------------------------------
// Ce n'est volontairement PAS un appel : Pronote reste l'outil d'appel. Cette selection ne
// cree aucune absence ni dispense en base. Elle sert seulement a ne proposer, pendant le cours,
// que les eleves presents dans les outils, les tests et les grilles d'evaluation.
const CLE_PREPARATION_SEANCE = "eps-preparation-seance-v1";
let dashboardPreparationSeance = null;

const dateLocaleSeance = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function lirePreparationSeance() {
  try {
    const valeur = JSON.parse(localStorage.getItem(CLE_PREPARATION_SEANCE) || "null");
    if (!valeur || valeur.date !== dateLocaleSeance() || valeur.userId !== session?.user_id) return null;
    return valeur;
  } catch { return null; }
}

function enregistrerPreparationSeance(valeur) {
  dashboardPreparationSeance = valeur;
  if (valeur) localStorage.setItem(CLE_PREPARATION_SEANCE, JSON.stringify(valeur));
  else localStorage.removeItem(CLE_PREPARATION_SEANCE);
}

/** Preparation active de la classe demandee, jamais celle d'une autre classe ou d'un autre jour. */
function preparationSeancePourClasse(classId) {
  const valeur = dashboardPreparationSeance || lirePreparationSeance();
  if (!valeur || String(valeur.classId) !== String(classId) || valeur.date !== dateLocaleSeance()) return null;
  dashboardPreparationSeance = valeur;
  return valeur;
}

/** Filtre commun utilise par les outils et les evaluations. */
function elevesActifsPourSeance(classId, eleves) {
  const preparation = preparationSeancePourClasse(classId);
  if (!preparation) return eleves;
  return (eleves || []).filter(e => (preparation.statuts?.[e.id] || "present") === "present");
}

function ouvrirPreparationSeance() {
  if (!dashboardClass) return;
  const existante = preparationSeancePourClasse(dashboardClass.row.id);
  const dispensesConnues = new Set(dashboardDispenses
    .filter(d => !d.deleted && dispenseEnCours(d)).map(d => String(d.student_id)));
  const statuts = {};
  dashboardStudents.forEach(e => {
    statuts[e.id] = existante?.statuts?.[e.id]
      || (dispensesConnues.has(String(e.id)) ? "dispense" : "present");
  });
  const hote = hoteDetail();
  hote.innerHTML = `<div class="ec-feuille ec-preparation-seance">
    <div class="ec-carte-tete"><div><h3>Préparer la séance</h3>
      <small>${planningText(dashboardClass.label)} · aucune donnée n'est envoyée à Pronote</small></div></div>
    <p class="ec-aide">Tous les élèves sont présents par défaut. Les dispenses déjà connues sont préremplies ; une dispense cochée ici ne vaut que pour cette séance.</p>
    <div class="ec-preparation-compteurs" id="ecPreparationCompteurs"></div>
    <div class="ec-preparation-liste">${[...dashboardStudents]
      .sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`, "fr"))
      .map(e => `<div class="ec-preparation-eleve" data-preparation-eleve="${planningText(e.id)}">
        <strong>${planningText(String(e.last_name || "").toUpperCase())} ${planningText(e.first_name || "")}</strong>
        <div class="ec-statut-seance" role="group" aria-label="Statut de ${planningText(e.first_name || "l'élève")}">
          <button type="button" data-statut="present">Présent</button>
          <button type="button" data-statut="dispense">Dispensé</button>
          <button type="button" data-statut="absent">Absent</button>
        </div></div>`).join("")}
    </div>
    <div class="ec-dialogue-actions">
      <button type="button" class="secondary" id="ecAnnulerPreparation">Annuler</button>
      <button type="button" id="ecValiderPreparation">${existante ? "Mettre à jour" : "Commencer la séance"}</button>
    </div>
  </div>`;
  ouvrirDetailClasse();
  const dessiner = () => {
    hote.querySelectorAll("[data-preparation-eleve]").forEach(ligne => {
      const statut = statuts[ligne.dataset.preparationEleve] || "present";
      ligne.dataset.statut = statut;
      ligne.querySelectorAll("[data-statut]").forEach(b => b.classList.toggle("actif", b.dataset.statut === statut));
    });
    const valeurs = Object.values(statuts);
    const n = s => valeurs.filter(x => x === s).length;
    document.getElementById("ecPreparationCompteurs").innerHTML =
      `<b>${n("present")} présents</b><span>${n("dispense")} dispensés</span><span>${n("absent")} absents</span>`;
  };
  hote.querySelectorAll("[data-preparation-eleve] [data-statut]").forEach(b => b.onclick = () => {
    statuts[b.closest("[data-preparation-eleve]").dataset.preparationEleve] = b.dataset.statut;
    dessiner();
  });
  document.getElementById("ecAnnulerPreparation").onclick = fermerDetailClasse;
  document.getElementById("ecValiderPreparation").onclick = () => {
    enregistrerPreparationSeance({
      version: 1, userId: session.user_id, classId: dashboardClass.row.id,
      classLabel: dashboardClass.label, date: dateLocaleSeance(), startedAt: existante?.startedAt || new Date().toISOString(), statuts
    });
    fermerDetailClasse();
    renderClassDashboard();
  };
  dessiner();
}

function terminerPreparationSeance() {
  const preparation = preparationSeancePourClasse(dashboardClass?.row?.id);
  if (!preparation) return;
  const valeurs = Object.values(preparation.statuts || {});
  const presents = valeurs.filter(x => x === "present").length;
  const dispenses = valeurs.filter(x => x === "dispense").length;
  const absents = valeurs.filter(x => x === "absent").length;
  if (!confirm(`Terminer la séance ?\n\n${presents} présents · ${dispenses} dispensés · ${absents} absents\n\nLa classe complète sera de nouveau proposée dans les outils.`)) return;
  enregistrerPreparationSeance(null);
  // Un outil ouvert plus tard doit relire l'effectif complet et non conserver le tableau filtre.
  if (typeof toolStudents !== "undefined") toolStudents = [];
  renderClassDashboard();
}

Object.assign(globalThis, { preparationSeancePourClasse, elevesActifsPourSeance });

// ---- Calendrier des seances d'un cycle -------------------------------------------------
//
// Le professeur ne compte pas ses seances : il arrive un vendredi et veut la seance du
// vendredi. Les dates se deduisent du debut de periode et des creneaux de la classe - deux
// creneaux par semaine au college, un au lycee - sans rien demander de plus.

const JOURS_SEMAINE = ["DIMANCHE", "LUNDI", "MARDI", "MERCREDI", "JEUDI", "VENDREDI", "SAMEDI"];

/** Debut et fin de la periode affichee, en ISO. La Terminale a son propre decoupage. */
function bornesPeriode(grade, periode) {
    const nombre = planningPeriodCount(grade);
    if (grade === "TERMINALE") {
        const p = (periodesTerminale || []).find(x => Number(x.number) === periode);
        if (p) return { debut: p.start_date, fin: p.end_date };
    }
    const standard = PERIODES_STANDARD[Math.min(periode, PERIODES_STANDARD.length) - 1];
    if (!standard) return null;
    const ajustee = periodeStandard(periode, nombre);
    return { debut: ajustee.start, fin: ajustee.end };
}

/**
 * Les dates des seances, dans l'ordre.
 *
 * On avance semaine apres semaine sur les jours de cours de la classe, a partir du debut de
 * periode, jusqu'a avoir le nombre de seances du cycle. Les vacances ne sont pas retirees :
 * la fin de periode borne deja la plage, et une seance decalee se corrige avec les boutons.
 */
function datesDesSeances(grade, periode, creneaux, nombreDeSeances) {
    const bornes = bornesPeriode(grade, periode);
    if (!bornes || !creneaux.length) return [];
    const joursDeCours = [...new Set(creneaux
        .map(c => JOURS_SEMAINE.indexOf(String(c.day_of_week || "").toUpperCase()))
        .filter(i => i >= 0))].sort((a, b) => a - b);
    if (!joursDeCours.length) return [];

    const dates = [];
    const curseur = new Date(bornes.debut + "T12:00:00");
    const limite = new Date(bornes.debut + "T12:00:00");
    limite.setFullYear(limite.getFullYear() + 1);   // garde-fou : jamais de boucle infinie
    while (dates.length < nombreDeSeances && curseur <= limite) {
        if (joursDeCours.includes(curseur.getDay())) dates.push(new Date(curseur));
        curseur.setDate(curseur.getDate() + 1);
    }
    return dates;
}

/**
 * La seance qui correspond a aujourd'hui : celle du jour s'il y a cours, sinon la prochaine,
 * et la derniere quand le cycle est passe. Rend un numero 1-indexe, ou null.
 */
function seanceDuJour(dates) {
    if (!dates.length) return null;
    const aujourdhui = new Date();
    aujourdhui.setHours(12, 0, 0, 0);
    const index = dates.findIndex(d => d.getTime() >= aujourdhui.getTime());
    return index >= 0 ? index + 1 : dates.length;
}

function dateSeanceLisible(date) {
    if (!date) return "";
    return date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
}

// ---- Modeles d'evaluation (portage de CycleEvaluationTemplates.kt) ----------------------
//
// Trois grilles ponctuelles prises sur trois moments du cycle, et deux grilles finales : le
// bilan du cycle et la maitrise technique en situation de reference. Elles ne sont que des
// propositions - les utiliser cree des lignes independantes, modifiables ensuite.

/** Repartit 20 points sur les observables, au plus juste. */
function bareme20(observables) {
    const labels = [...new Set((observables || []).map(o => String(o).trim()).filter(Boolean))];
    if (!labels.length || labels.length > 20) return [];
    return labels.map((label, i) => ({
        label,
        max_points: Math.floor(20 / labels.length) + (i < 20 % labels.length ? 1 : 0)
    }));
}

function modelesEvaluation(contenu, grade, apsa) {
    if (!contenu || !contenu.sessions) return [];
    const seances = contenu.sessions;
    const pratique = seances
        .map((s, index) => ({ s, index }))
        .filter(x => !x.s.isDiagnostic && !x.s.isFinalEvaluation);
    if (pratique.length < 3) return [];

    const choisies = [pratique[0], pratique[Math.floor(pratique.length / 2)], pratique[pratique.length - 1]];
    const noyau = seance => (seance.situations || []).find(x => x.role === "NOYAU");
    const detail = situation => [
        situation.organization || "",
        ...(situation.instructions || []).map(i => "• " + i),
        (situation.execution || []).length ? "Repères de réalisation :" : "",
        ...(situation.execution || []).map(e => "• " + e)
    ].filter(Boolean).join("\n");

    const ponctuelles = choisies.map((x, i) => {
        const situation = noyau(x.s);
        if (!situation) return null;
        return {
            id: `${grade}:${apsa}:ponctuelle:${i}`, type: "PONCTUELLE",
            titre: `${apsa} · ${situation.title}`,
            source: `Cycle : S${x.index + 1} — ${x.s.theme}`,
            organisation: detail(situation),
            criteres: bareme20(situation.success)
        };
    }).filter(Boolean);

    const derniere = [...seances].reverse().find(s => s.isFinalEvaluation) || seances[seances.length - 1];
    const reference = noyau(derniere);
    const finale = contenu.finalEvaluation || {};
    const finales = [];
    if (finale.criteria && finale.criteria.length) {
        finales.push({
            id: `${grade}:${apsa}:finale:0`, type: "FINALE",
            titre: `${apsa} · Bilan du cycle`,
            source: `Évaluation finale du cycle · ${finale.referential || ""}`.trim(),
            organisation: finale.format || "",
            criteres: bareme20(finale.criteria)
        });
    }
    if (reference && (reference.execution || []).length) {
        finales.push({
            id: `${grade}:${apsa}:finale:1`, type: "FINALE",
            titre: `${apsa} · Maîtrise technique en situation finale`,
            source: `Grille technique — ${reference.title}`,
            organisation: detail(reference),
            criteres: bareme20(reference.execution)
        });
    }
    return ponctuelles.concat(finales);
}

/**
 * Tableau de bord d'une classe, calque sur celui de l'application (ClassPeriodDashboard.kt).
 *
 * Meme ordre, meme decoupage : periode, activite, seance en cours, fiches, evaluations,
 * recapitulatif, dispenses. Un professeur qui passe du telephone au navigateur doit
 * retrouver ses reperes sans reapprendre l'ecran.
 */
async function openClassDashboard(cls, label, options = {}) {
  const owner = session?.user_id;
  const request = {};
  globalThis.epsClassDashboardRequest = request;
  const isCurrent = () => session?.user_id === owner && globalThis.epsClassDashboardRequest === request
    && (!options.isCurrent || options.isCurrent());
  dashboardClass = { row: cls, label };
  dashboardPeriod = 1;
  dashboardSeanceManuelle = null;
  document.getElementById("classSchedulePanel").style.display = "none";
  const panel = document.getElementById("classDashboardPanel");
  panel.style.display = "block";
  panel.innerHTML = '<div class="muted">Chargement du tableau de bord...</div>';

  try {
    // Les activites d'une classe passent par ses creneaux : period_activities pointe sur le
    // creneau, pas sur la classe.
    // Le jour de la semaine sert a dater les seances : sans lui, impossible de dire que la
    // seance 2 tombe le vendredi.
    let slots;
    if (options.readRows) {
      slots = await options.readRows('class_schedule_slots', `class_schedule_slots?deleted=eq.false&class_id=eq.${cls.id}&select=*`, { ou: row => row.class_id === cls.id });
    } else if (modeHorsConnexion) {
      slots = (await modeHorsConnexion.lire("class_schedule_slots", { ou: s => s.class_id === cls.id })).rows;
    } else {
      const slotsRes = await apiFetch(`${SUPABASE_URL}/rest/v1/class_schedule_slots?deleted=eq.false&class_id=eq.${cls.id}&select=id,day_of_week,start_time`);
      slots = slotsRes.ok ? await slotsRes.json() : [];
    }
    if (!isCurrent()) return false;
    dashboardSlots = slots;
    // Le decoupage de la Terminale ne suit pas le calendrier commun : il vit en base.
    if (cls.grade === "TERMINALE" && !periodesTerminale.length) await loadPeriodDates().catch(() => {});
    if (!isCurrent()) return false;
    const [actRes, cyclesRes, studentsRes, dispRes, testsRes] = await Promise.all([
      slots.length
        ? apiFetch(`${SUPABASE_URL}/rest/v1/period_activities?deleted=eq.false&slot_id=in.(${slots.map(s => s.id).join(",")})&select=*`)
        : Promise.resolve(null),
      options.readRows
        ? options.readRows('cycles', `cycles?deleted=eq.false&class_id=eq.${cls.id}&select=*`, { ou: row => row.class_id === cls.id })
            .then(rows => ({ ok: true, json: async () => rows }))
        : modeHorsConnexion
        ? modeHorsConnexion.lire("cycles", { ou: c => c.class_id === cls.id })
            .then(r => ({ ok: true, json: async () => r.rows }))
        : apiFetch(`${SUPABASE_URL}/rest/v1/cycles?deleted=eq.false&class_id=eq.${cls.id}&select=*`),
      // Tout l'eleve : l'ecran Eleves affiche et modifie son niveau EPS.
      apiFetch(`${SUPABASE_URL}/rest/v1/students?deleted=eq.false&class_id=eq.${cls.id}&select=*`),
      // Un effacement laisse une trace au lieu de retirer la ligne : sans ce filtre, une
      // dispense supprimee - un doublon nettoye, par exemple - continue d'etre comptee ici,
      // et la carte annonce plus de dispenses que l'onglet Sante.
      apiFetch(`${SUPABASE_URL}/rest/v1/health_dispensations?deleted=eq.false&class_id=eq.${cls.id}&select=*`),
      apiFetch(`${SUPABASE_URL}/rest/v1/eps_test_sessions?deleted=eq.false&class_id=eq.${cls.id}&select=*`)
    ]);
    const [activities, cycles, students, dispenses, tests] = await Promise.all([
      actRes && actRes.ok ? actRes.json() : [], cyclesRes.ok ? cyclesRes.json() : [],
      studentsRes.ok ? studentsRes.json() : [], dispRes.ok ? dispRes.json() : [],
      testsRes.ok ? testsRes.json() : []
    ]);
    if (!isCurrent()) return false;
    const portableTests = await EpsPortableWorks.classTests(tests, cls.id);
    if (!isCurrent()) return false;
    dashboardActivities = activities;
    dashboardCycles = cycles;
    dashboardStudents = students;
    dashboardDispenses = dispenses;
    dashboardTests = portableTests;
    // Les anciennes saisies des aptitudes 6e vivaient dans « Travaux des outils ».
    // Les recopier sans supprimer l'original, puis relire la rubrique Tests EPS.
    if (!options.readOnly && globalThis.EpsAptitudes?.migrateLegacy) {
      try {
        const migrated = await EpsAptitudes.migrateLegacy(cls.id);
        if (migrated) dashboardTests = await lireTable("eps_test_sessions",
          `eps_test_sessions?class_id=eq.${cls.id}&deleted=eq.false&select=*`,
          { ou: t => String(t.class_id) === String(cls.id) && !t.deleted });
      } catch (error) { console.warn("Reprise des anciens tests 6e différée", error); }
    }
    if (!isCurrent()) return false;

    // Le compteur de seances n'existe cote serveur que depuis schema_cycle_seance_en_cours.sql.
    // Tant qu'il n'est pas applique, on affiche la seance sans permettre de l'avancer : mieux
    // vaut un bouton grise et explique qu'un bouton qui echoue en silence.
    dashboardSeanceEnregistrable = dashboardCycles.length === 0
      || Object.prototype.hasOwnProperty.call(dashboardCycles[0], "current_session_number");

    await chargerEvaluationsDuTableauDeBord({ isCurrent, readRows: options.readRows });
    if (!isCurrent()) return false;
    // Ouvrir une classe mene a son tableau de bord, comme dans l'application, sur la periode en
    // cours plutot que sur la premiere de l'annee.
    const vueDemandee = globalThis.vueClasseAccueilDemandee;
    vueClasse = ["bord", "eleves", "suivi", "evaluations", "recap", "documents", "dispenses", "groupes"].includes(vueDemandee)
      ? vueDemandee : "bord";
    globalThis.vueClasseAccueilDemandee = null;
    if (typeof ecPeriodeDuJour === "function") dashboardPeriod = ecPeriodeDuJour(cls.grade);
    if (typeof ecCreneauChoisi !== "undefined") {
      ecCreneauChoisi = null; ecDocumentSuivi = null; ecRecapChoix = null; ecNotesChargees = false;
    }
    await chargerTableauDeBordClasse({ isCurrent, readRows: options.readRows });
    if (!isCurrent()) return false;
    if (typeof ecChargerEquipes === "function") await ecChargerEquipes({ isCurrent });
  } catch (e) {
    if (!isCurrent()) return false;
    panel.innerHTML = `<div class="error">${planningText(e.message)}</div>`;
    if (options.readOnly) throw e;
    return false;
  }

  if (!isCurrent()) return false;
  renderClassDashboard();
  // Vrai haut de page, pas scrollIntoView sur le panneau : a l'ouverture de l'onglet CLASSE,
  // showTab() vient deja de remettre la page a (0,0), et scrollIntoView l'ecrasait en recalant
  // sur la position du panneau - le meme defaut que celui corrige dans Outils (resetToolsWorkspace).
  window.scrollTo({ top: 0, behavior: "smooth" });
  return true;
}

function fermerTableauDeBord() {
  classeOuverteId = null;
  document.getElementById("classDashboardPanel").style.display = "none";
  document.getElementById("classSchedulePanel").style.display = "none";
  document.querySelectorAll("#importsList .classePuce").forEach(b => b.classList.remove("active"));
}

/**
 * Le cycle qui porte la seance de cette periode.
 *
 * Meme regle que l'application : on cherche un cycle de la classe sur la meme APSA, en
 * preferant un cycle libre ; a defaut celui qui a ete cree depuis le planning pour cette
 * periode precise. Sans cette preference, un cycle d'evaluation ponctuelle prendrait la place
 * du cycle d'enseignement.
 */
function cyclePourPeriode(activity, periode) {
  if (!activity) {
    return dashboardCycles.find(c => c.priority_objective === `planning-period-${periode}`) || null;
  }
  const memeApsa = dashboardCycles.filter(c => memeActivite(c.apsa_name, activity.apsa_name));
  return memeApsa.find(c => !String(c.priority_objective || "").startsWith("planning-period-"))
    || memeApsa.find(c => c.priority_objective === `planning-period-${periode}`)
    || memeApsa[0] || null;
}

/**
 * Les activites de la periode, regroupees par jour de la semaine.
 *
 * Un niveau peut porter deux activites differentes dans la meme periode : natation le mercredi,
 * escalade le vendredi. Le tableau de bord n'en montrait qu'une, et enchainait les seances sur
 * tous les jours confondus - la seance du vendredi s'affichait donc en natation.
 *
 * Rend une entree par jour ayant une activite. Quand les deux jours portent la meme activite,
 * rend une seule entree portant les deux creneaux : c'est une continuite, un seul compteur.
 *
 * Les creneaux et activites sont des parametres, avec l'etat de l'ecran par defaut : c'est ce qui
 * rend la regle verifiable sans ouvrir une classe.
 */
function groupesDuJour(periode, creneaux = dashboardSlots, activites = dashboardActivities) {
  const parJour = new Map();
  for (const creneau of creneaux) {
    const jour = String(creneau.day_of_week || "").toUpperCase();
    if (!JOURS_SEMAINE.includes(jour)) continue;
    const activite = activites.find(a =>
      a.period_number === periode && a.slot_id === creneau.id);
    if (!activite || !String(activite.apsa_name || "").trim()) continue;
    if (!parJour.has(jour)) parJour.set(jour, { jour, activite, creneaux: [] });
    parJour.get(jour).creneaux.push(creneau);
  }
  const groupes = [...parJour.values()]
    .sort((a, b) => JOURS_SEMAINE.indexOf(a.jour) - JOURS_SEMAINE.indexOf(b.jour));

  // Meme activite partout : on n'a rien a separer. Les creneaux se rejoignent, le compteur reste
  // unique, et les seances s'enchainent d'un jour a l'autre comme avant.
  const nomsDistincts = new Set(groupes.map(g => texteNormaliseApsa(g.activite.apsa_name)));
  if (nomsDistincts.size <= 1) {
    return groupes.length
      ? [{ jour: null, activite: groupes[0].activite, creneaux: groupes.flatMap(g => g.creneaux) }]
      : [];
  }
  return groupes;
}

/** Le groupe a afficher : celui du jour s'il y a cours aujourd'hui, sinon le premier. */
function groupeAffiche(groupes) {
  if (!groupes.length) return null;
  if (dashboardJour) {
    const choisi = groupes.find(g => g.jour === dashboardJour);
    if (choisi) return choisi;
  }
  const aujourdhui = JOURS_SEMAINE[new Date().getDay()];
  return groupes.find(g => g.jour === aujourdhui) || groupes[0];
}

/**
 * Les onglets par jour, quand la periode porte deux activites differentes.
 *
 * Rien du tout quand il n'y en a qu'une : un seul onglet n'apprend rien et prend de la place.
 */
function ongletsJourHtml(groupes, choisi) {
  if (groupes.length < 2) return "";
  const aujourdhui = JOURS_SEMAINE[new Date().getDay()];
  return `<div class="dashJours">` + groupes.map(g => {
    const actif = choisi && g.jour === choisi.jour;
    const nom = (g.activite.apsa_name || "").trim();
    return `<button type="button" class="dashJour${actif ? " actif" : ""}" data-dash-jour="${g.jour}">
      <span class="dashJourIcone">${iconeApsa(nom)}</span>${planningText(libelleJour(g.jour))} · ${planningText(nom)}${
      g.jour === aujourdhui ? `<span class="dashJourAujourdhui">aujourd'hui</span>` : ""}
    </button>`;
  }).join("") + `</div>`;
}

/**
 * Un pictogramme par activite, dessine ici plutot que charge d'ailleurs.
 *
 * Une police d'icones venue d'Internet ne s'afficherait pas dans un gymnase sans reseau, ce qui
 * est precisement l'endroit ou cet ecran sert. Le trait est volontairement simple : la carte doit
 * se lire d'un coup d'oeil, pas s'admirer.
 */
function iconeApsa(nom) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${
    tracePourApsa(texteNormaliseApsa(nom))}</svg>`;
}

function tracePourApsa(cle) {
  const contient = (...mots) => mots.some(m => cle.includes(m));
  // Nageur : la tete, le bras qui sort de l'eau, et la ligne d'eau.
  if (contient("natation", "aquathlon", "sauvetage")) {
    return `<circle cx="8" cy="6" r="1.8"/><path d="M4 12l4-2 4 3 3-4 5 2"/>
            <path d="M2 17c2 0 2 1.5 4 1.5S8 17 10 17s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5"/>`;
  }
  // Escalade : la paroi et une prise.
  if (contient("escalade")) {
    return `<path d="M4 21V5l8-2v18"/><path d="M12 8l8 2v11h-8"/><circle cx="16" cy="14" r="1.2"/>`;
  }
  if (contient("course", "duree", "sprint", "relais", "athletisme", "500 m", "pentabond")) {
    return `<circle cx="15" cy="4.5" r="1.8"/><path d="M13 9l-3 4 3 3 1 5"/><path d="M10 13l-4 1"/><path d="M16 12l4 2"/>`;
  }
  if (contient("musculation", "renforcement")) {
    return `<path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10"/>`;
  }
  if (contient("danse")) {
    return `<circle cx="12" cy="4.5" r="1.8"/><path d="M12 8v6l-4 7M12 14l4 7M7 10l10-1"/>`;
  }
  if (contient("gymnastique", "acrosport", "cirque")) {
    return `<circle cx="12" cy="4.5" r="1.8"/><path d="M8 21l4-5 4 5M6 9h12M9 9l3 7 3-7"/>`;
  }
  if (contient("volley", "basket", "hand", "ultimate", "rugby", "football")) {
    return `<circle cx="12" cy="12" r="8"/><path d="M12 4c3 3 3 13 0 16M4.5 9.5c4 1.5 11 1.5 15 0"/>`;
  }
  if (contient("badminton", "tennis")) {
    return `<circle cx="8.5" cy="8.5" r="5"/><path d="M12 12l7 8"/><path d="M5 6l7 5M6.5 12l5-7"/>`;
  }
  if (contient("lutte")) {
    return `<circle cx="8" cy="5" r="1.6"/><circle cx="16" cy="5" r="1.6"/><path d="M8 8l3 4 5-4M6 21l3-6M18 21l-3-6"/>`;
  }
  if (contient("golf")) {
    return `<path d="M11 20V4l7 3-7 3"/><circle cx="8" cy="20" r="1.6"/>`;
  }
  // Sans correspondance : un chronometre, neutre et lisible.
  return `<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 1.5M10 2h4"/>`;
}

function libelleJour(jour) {
  const j = String(jour || "").toLowerCase();
  return j ? j.charAt(0).toUpperCase() + j.slice(1) : "";
}

/** Comparaison tolerante, comme memeActivite mais sur une seule chaine. */
function texteNormaliseApsa(nom) {
  return String(nom || "").toLowerCase().normalize("NFD")
    .replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Deux noms d'activite designent-ils la meme chose ?
 *
 * Le cycle est cree dans Cours, l'activite est posee dans Programmation : casse, accents et
 * ponctuation different sans que le professeur ait rien fait d'incoherent. Comparer les
 * chaines telles quelles faisait passer un cycle existant pour absent.
 */
function memeActivite(a, b) {
  const reduire = v => String(v || "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  return reduire(a) !== "" && reduire(a) === reduire(b);
}

function dispensesEnCours() {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  return dashboardDispenses.filter(d => d.start_date <= aujourdhui && d.end_date >= aujourdhui);
}

function renderClassDashboard() {
  const panel = document.getElementById("classDashboardPanel");
  const { row, label } = dashboardClass;
  // Le tableau de bord et ses ecrans (eleves, evaluations, documents, dispenses) vivent dans
  // classe-ecrans.js ; ici ne reste que l'ecran Cours.
  panel.classList.remove("ec-panneau");
  if (typeof renderEcranClasse === "function" && renderEcranClasse()) return;
  const periodCount = planningPeriodCount(row.grade);
  if (dashboardPeriod > periodCount) dashboardPeriod = periodCount;

  const groupes = groupesDuJour(dashboardPeriod);
  const groupe = groupeAffiche(groupes);
  const activity = groupe ? groupe.activite
    : dashboardActivities.find(a => a.period_number === dashboardPeriod);
  // Les creneaux du groupe seul : sans cela les dates de seance melangeraient les deux jours.
  const creneauxDuGroupe = groupe ? groupe.creneaux : dashboardSlots;
  const cycle = cyclePourPeriode(activity, dashboardPeriod);
  // Un retour vers le menu : sinon on ne sort de Cours qu'en refermant la classe.
  const retour = `<button class="secondary" id="retourMenuDepuisCours" style="margin-top:0">‹ ${planningText(label)}</button>`;
  const chips = [];
  for (let p = 1; p <= periodCount; p++) {
    chips.push(`<button class="periodChip${p === dashboardPeriod ? " active" : ""}" data-dash-period="${p}">Période ${p}</button>`);
  }

  // Le recapitulatif couvre la periode entiere, pas seulement le jour affiche.
  //
  // Il ne regardait que le cycle en cours d'affichage. Depuis qu'une periode peut porter deux
  // activites - natation le mercredi, escalade le vendredi - cela revenait a masquer la moitie du
  // travail : un vendredi, les evaluations de natation devenaient introuvables. Un recapitulatif
  // de periode doit montrer ce qui a ete fait dans la periode, quel que soit le jour ouvert.
  const cyclesDeLaPeriode = groupes.length
    ? groupes.map(g => cyclePourPeriode(g.activite, dashboardPeriod)).filter(Boolean)
    : (cycle ? [cycle] : []);
  const activiteParCycle = Object.fromEntries(cyclesDeLaPeriode.map(c => [c.id, c.apsa_name || ""]));
  // L'activite accompagne chaque evaluation : avec deux activites dans la periode, "Grille 1" ne
  // dit pas si elle porte sur la natation ou l'escalade.
  const cycleParId = Object.fromEntries(cyclesDeLaPeriode.map(c => [c.id, c]));
  const evalsPeriode = dashboardEvaluations
    .filter(e => Object.prototype.hasOwnProperty.call(activiteParCycle, e.cycle_id))
    .map(e => ({ ...e, activite: activiteParCycle[e.cycle_id], cycle: cycleParId[e.cycle_id] }));
  const testsPeriode = dashboardTests.filter(t => (t.period_number || 1) === dashboardPeriod);
  const dispenses = dispensesEnCours();

  // Audit du 12/12/2026 : cet ecran portait "‹ classe" ET "Fermer", plus un menu Actions qui
  // refaisait l'organisation de la classe. "Fermer" masquait tout le panneau et laissait une
  // page blanche, la liste des classes qu'il revelait autrefois n'existant plus. Il prend
  // desormais le bandeau commun des ecrans de classe : un seul retour, vers la classe.
  const entete = typeof ecBandeau === "function"
    ? `<section class="ec-ecran">${ecBandeau(`${label} · Cours du cycle`, { sous: row.school_year || "" })}</section>`
    : `${retour}
    <div class="top dashEntete">
      <div class="dashIdentite">
        <div>
          <h2 style="margin:0">${planningText(label)}</h2>
          <div class="muted">${planningText(row.school_year || "")}</div>
        </div>
      </div>
    </div>`;
  panel.innerHTML = `
    ${entete}

    ${rappelDocumentsHtml()}

    <div class="periodBar" style="display:flex; margin-top:12px">${chips.join("")}</div>

    ${ongletsJourHtml(groupes, groupe)}

    <div class="card dashActivite">
      <div class="dashActiviteIcone">${iconeApsa(activity ? activity.apsa_name : "")}</div>
      <div>
        <div class="dashActiviteEyebrow">Période ${dashboardPeriod}${groupe && groupe.jour ? " · " + planningText(libelleJour(groupe.jour)) : ""}</div>
        <div class="dashActiviteNom">${activity ? planningText(activity.apsa_name) : "Aucune activité renseignée"}</div>
        <div class="dashActiviteLieu">${activity && activity.installation_name ? planningText(activity.installation_name) : "Installation non renseignée"}</div>
      </div>
    </div>

    ${carteSeanceHtml(cycle, creneauxDuGroupe)}

    <div id="dashExercises"></div>

    <div class="dashDuo">
      <button type="button" id="dashEvalPonctuelle" style="background:#FFE8D2">Évaluation<br>ponctuelle</button>
      <button type="button" id="dashEvalFinale" style="background:#EDE6FF">Évaluation<br>finale</button>
    </div>



`;

  panel.querySelectorAll("[data-dash-period]").forEach(b =>
    b.onclick = () => {
      dashboardPeriod = Number(b.dataset.dashPeriod);
      // Le jour choisi appartient a la periode qu'on quitte : le garder ferait afficher un jour
      // qui n'a pas d'activite dans la nouvelle. On repart de celui d'aujourd'hui.
      dashboardJour = null;
      dashboardSeanceManuelle = null;
      renderClassDashboard();
    });
  panel.querySelectorAll("[data-dash-jour]").forEach(b =>
    b.onclick = () => {
      dashboardJour = b.dataset.dashJour;
      // Chaque jour porte son propre cycle, donc son propre compteur : l'ecart saisi a la main
      // sur l'un n'a aucun sens sur l'autre.
      dashboardSeanceManuelle = null;
      renderClassDashboard();
    });

  const retourCours = document.getElementById("retourMenuDepuisCours") || panel.querySelector("[data-ec-retour]");
  if (retourCours) retourCours.onclick = () => retourMenuClasse();
  document.getElementById("dashEvalPonctuelle").onclick = () => ouvrirEvaluationDepuisClasse(cycle, "PONCTUELLE");
  document.getElementById("dashEvalFinale").onclick = () => ouvrirEvaluationDepuisClasse(cycle, "FINALE");
  // Le detail ouvert se repeint avec le tableau de bord. Sans cela il gardait la liste d'avant :
  // on supprimait une grille, le compte de la carte descendait, et la fenetre continuait de
  // l'afficher - il fallait la fermer et la rouvrir pour voir la verite.
  if (detailOuvert === "recap") afficherRecapPeriode(evalsPeriode, testsPeriode);
  else if (detailOuvert === "dispenses") afficherDispenses(dispenses);

  brancherCarteSeance(cycle);
  renderDashboardExercises(activity);
}

/**
 * La seance a afficher, et sa date.
 *
 * Le calendrier fait foi : la seance du jour se deduit du debut de periode et des creneaux de
 * la classe. Les boutons ne servent qu'a s'en ecarter ponctuellement, le temps de la visite.
 */
function seanceAffichee(cycle, creneaux) {
    const total = Math.max(1, Number(cycle.session_count) || 8);
    const dates = datesDesSeances(dashboardClass.row.grade, dashboardPeriod, creneaux || dashboardSlots, total);
    const duJour = seanceDuJour(dates);
    const numero = dashboardSeanceManuelle
        ?? duJour
        ?? Math.min(total, Math.max(1, Number(cycle.current_session_number) || 1));
    return { total, numero: Math.min(total, Math.max(1, numero)), dates, date: dates[numero - 1] || null, duJour };
}

/** La carte "Seance x/y", avec sa jauge et ses deux boutons ronds. */
function carteSeanceHtml(cycle, creneaux) {
  if (!cycle) {
    const activite = dashboardActivities.find(a => a.period_number === dashboardPeriod);
    return `<div class="card dashSeance" style="margin-top:8px">
      <div class="dashTitre">Aucun cycle pour cette période</div>
      <div class="dashSous">${activite
        ? "Le cycle n'existe pas encore : créez-le ici, il apparaîtra aussi dans COURS."
        : "Renseignez d'abord l'activité de la période dans PROGRAMMATION."}</div>
      ${activite ? `<button type="button" id="creerCycleBtn" style="margin-top:10px">Créer le cycle ${planningText(activite.apsa_name)}</button>` : ""}
    </div>`;
  }
  const { total, numero, date, dates } = seanceAffichee(cycle, creneaux);
  const avancement = Math.round((numero / total) * 100);
  const quand = date ? dateSeanceLisible(date)
    : (dates.length ? "" : "Posez les créneaux de la classe pour dater les séances");
  return `<div class="card dashSeance" style="margin-top:8px">
    <button type="button" id="ouvrirSeanceBtn" style="all:unset; cursor:pointer; display:block; width:100%">
      <div class="dashTitre">Séance ${numero}/${total}</div>
      <div class="dashSous">${planningText(cycle.apsa_name || "")}${quand ? " · " + planningText(quand) : ""}</div>
      <div class="dashSous" style="color:var(--primary); font-weight:600; margin-top:2px">Ouvrir la séance ›</div>
    </button>
    <div style="display:flex; align-items:center; gap:12px; margin-top:10px">
      <button type="button" class="dashRond" id="seanceMoins" ${numero <= 1 ? "disabled" : ""}>−</button>
      <div class="dashJauge"><div style="width:${avancement}%"></div></div>
      <button type="button" class="dashRond" id="seancePlus" ${numero >= total ? "disabled" : ""}>+</button>
    </div>
    ${dashboardSeanceEnregistrable ? "" :
      `<div class="muted" style="margin-top:8px">Compteur en lecture seule : appliquez schema_cycle_seance_en_cours.sql dans Supabase pour l'avancer depuis le site.</div>`}
  </div>`;
}

function brancherCarteSeance(cycle) {
  const creer = document.getElementById("creerCycleBtn");
  if (creer) creer.onclick = () => creerCyclePourPeriode();
  const ouvrir = document.getElementById("ouvrirSeanceBtn");
  if (ouvrir && cycle) ouvrir.onclick = () => ouvrirFicheSeance(cycle);
  const moins = document.getElementById("seanceMoins");
  const plus = document.getElementById("seancePlus");
  if (!moins || !plus) return;
  moins.onclick = () => changerSeance(cycle, -1);
  plus.onclick = () => changerSeance(cycle, 1);
}

/**
 * Avance ou recule la seance en cours.
 *
 * L'ecran est redessine avant l'envoi : le geste doit repondre tout de suite. En cas de refus
 * du serveur, on remet la valeur d'avant et on le dit - jamais l'inverse, sinon le compteur
 * afficherait une seance que l'application ne connaitrait pas.
 */
async function changerSeance(cycle, delta) {
  const { total, numero: avant } = seanceAffichee(cycle);
  const apres = Math.min(total, Math.max(1, avant + delta));
  if (apres === avant) return;

  dashboardSeanceManuelle = apres;
  cycle.current_session_number = apres;
  renderClassDashboard();
  // Le compteur reste en lecture seule tant que la colonne n'existe pas cote serveur :
  // l'ecran suit le geste, mais on n'envoie rien qui serait refuse.
  if (!dashboardSeanceEnregistrable) return;
  try {
    // La fiche entiere, et non le seul compteur : la fusion se fait champ par champ, et les
    // colonnes absentes passeraient pour des effacements volontaires.
    const maj = { ...cycle, current_session_number: apres, updated_at: new Date().toISOString() };
    if (modeHorsConnexion) await modeHorsConnexion.enregistrer("cycles", cycle.id, maj);
    else await apiFetch(`${SUPABASE_URL}/rest/v1/cycles?id=eq.${cycle.id}`, {
      method: "PATCH",
      body: JSON.stringify({ current_session_number: apres, updated_at: new Date().toISOString() })
    });
  } catch (e) {
    cycle.current_session_number = avant;
    renderClassDashboard();
    const detail = hoteDetail();
    if (detail) detail.innerHTML = `<div class="error">Séance non enregistrée : ${planningText(e.message)}</div>`;
    ouvrirDetailClasse();
  }
}

/**
 * Cree le cycle de la periode affichee, comme le fait l'application au moment d'ouvrir une
 * seance (CoursRepository.findOrCreatePlanningCycle) : meme classe, meme activite, huit
 * seances, et le marqueur de periode qui permettra de le retrouver.
 */
async function creerCyclePourPeriode() {
  const activite = dashboardActivities.find(a => a.period_number === dashboardPeriod);
  if (!activite) return;
  const bouton = document.getElementById("creerCycleBtn");
  if (bouton) { bouton.disabled = true; bouton.textContent = "Création..."; }
  // Construction dans le try : une session expiree faisait echouer la ligne suivante hors du
  // filet, et le bouton restait bloque sur "Création..." sans un mot.
  try {
    const nouveau = {
      id: crypto.randomUUID(), user_id: session.user_id, class_id: dashboardClass.row.id,
      grade: dashboardClass.row.grade, apsa_name: activite.apsa_name, session_count: 8,
      current_session_number: 1, priority_objective: `planning-period-${dashboardPeriod}`,
      installation: activite.installation_name || null,
      school_year: dashboardClass.row.school_year || "2026-2027",
      updated_at: new Date().toISOString(), deleted: false
    };
    if (modeHorsConnexion) await modeHorsConnexion.enregistrer("cycles", nouveau.id, nouveau);
    else await apiFetch(`${SUPABASE_URL}/rest/v1/cycles`, { method: "POST", body: JSON.stringify(nouveau) });
    dashboardCycles.push(nouveau);
    renderClassDashboard();
  } catch (e) {
    if (bouton) { bouton.disabled = false; bouton.textContent = "Créer le cycle"; }
    const detail = hoteDetail();
    if (detail) detail.innerHTML = `<div class="error">Cycle non créé : ${planningText(e.message)}</div>`;
    ouvrirDetailClasse();
  }
}

/**
 * Ouvre la fiche de la seance affichee.
 *
 * La fiche vit dans l'onglet COURS : on y bascule plutot que de la dupliquer, comme
 * l'application ouvre l'ecran de seance depuis la classe.
 */
async function ouvrirFicheSeance(cycle) {
  const { numero, total } = seanceAffichee(cycle);
  const saved=(await savedLessons(cycle)).find(s=>s.orderIndex===numero-1);
  if(saved){showTab('cours');showCoursTab('cours');showSavedLesson(saved,`${dashboardClass.label} · ${cycle.apsa_name}`);return;}
  const contenu = await loadCycleContent(dashboardClass.row.grade, cycle.apsa_name);
  const ordonnees = orderedSessions(contenu, dashboardClass.row.grade, total);
  const ecrite = ordonnees[numero - 1];
  if (!ecrite) {
    const detail = hoteDetail();
    if (detail) detail.innerHTML = `<div class="muted" style="margin-top:10px">Aucune fiche rédigée pour la séance ${numero} en ${planningText(GRADE_LABELS[dashboardClass.row.grade] || dashboardClass.row.grade)} · ${planningText(cycle.apsa_name)}.</div>`;
    ouvrirDetailClasse();
    return;
  }
  sessionSheetContext = `${dashboardClass.label} · ${cycle.apsa_name}`;
  showTab("cours");
  showCoursTab("cours");
  showSessionSheet(contenu, ecrite, numero);
}

/** Les deux boutons d'evaluation menent au meme ecran que l'application, dans COURS. */
async function ouvrirEvaluationDepuisClasse(cycle, type) {
  detailOuvert = null;   // ce panneau-la se recharge par son propre chemin
  const detail = hoteDetail();
  if (!detail) return;
  if (!cycle) {
    detail.innerHTML = `<div class="muted" style="margin-top:10px">Aucun cycle sur cette période : créez-le d'abord ci-dessus.</div>`;
    ouvrirDetailClasse();
    return;
  }
  detail.innerHTML = `<div class="muted" style="margin-top:10px">Chargement des grilles...</div>`;
  ouvrirDetailClasse();

  const [contenu, res] = await Promise.all([
    loadCycleContent(dashboardClass.row.grade, cycle.apsa_name),
    modeHorsConnexion
      ? modeHorsConnexion.lire("evaluations", { ou: e => e.cycle_id === cycle.id && e.type === type })
          .then(r => ({ ok: true, json: async () => r.rows }))
      : apiFetch(`${SUPABASE_URL}/rest/v1/evaluations?deleted=eq.false&cycle_id=eq.${cycle.id}&type=eq.${type}&select=*`)
  ]);
  const existantes = res.ok ? await res.json() : [];
  const modeles = modelesEvaluation(contenu, dashboardClass.row.grade, cycle.apsa_name)
    .filter(m => m.type === type);
  const libelle = type === "FINALE" ? "Évaluation finale" : "Évaluation ponctuelle";

  detail.innerHTML = `
    <div class="card" style="margin-top:10px">
      <div class="top"><h3 style="margin:0">${libelle} · ${planningText(cycle.apsa_name)}</h3>
        <button class="secondary" id="fermerDetail" style="margin-top:0">Fermer</button></div>
      ${existantes.length ? `<div style="margin-top:8px">
        <div class="muted" style="margin-bottom:6px">${existantes.length} grille(s) déjà créée(s)</div>
        ${existantes.map(e => `<button class="secondary" data-grille="${e.id}" style="margin-top:6px; width:100%; text-align:left">${
          planningText(e.label || "Grille")} <span class="muted">· ouvrir le tableau de notes</span></button>`).join("")}
      </div>` : ""}
      ${modeles.length ? modeles.map(m => `
        <div class="card" style="margin-top:8px">
          <strong>${planningText(m.titre)}</strong>
          <div class="muted" style="font-size:12px">${planningText(m.source)}</div>
          <ul class="tight" style="margin:8px 0 0; padding-left:18px">${
            m.criteres.map(c => `<li>${planningText(c.label)} <span class="muted">· ${c.max_points} pts</span></li>`).join("")}</ul>
          <button class="secondary" data-modele="${m.id}" style="margin-top:8px">Utiliser cette grille</button>
        </div>`).join("")
        : `<div class="muted" style="margin-top:8px">Aucune grille proposée pour ce niveau et cette activité. Créez-en une dans COURS.</div>`}
    </div>`;
  ouvrirDetailClasse();
  document.getElementById("fermerDetail").onclick = () => fermerDetailClasse();
  detail.querySelectorAll("[data-modele]").forEach(b =>
    b.onclick = () => utiliserModele(cycle, modeles.find(m => m.id === b.dataset.modele), b, existantes));
  // Ouvrir une grille existante sans quitter CLASSE : le tableau de notes vient par-dessus la
  // page, et le tableau de bord se redessine a la fermeture pour que le recapitulatif compte la
  // grille qu'on vient de remplir.
  detail.querySelectorAll("[data-grille]").forEach(b =>
    b.onclick = () => ouvrirTableauDeNotes(cycle, type, b.dataset.grille));
}

/**
 * (Re)charge les evaluations des cycles de la classe.
 *
 * Elle n'etait lue qu'a l'ouverture du tableau de bord. Supprimer une grille depuis la fenetre
 * ne changeait donc rien au recapitulatif : il continuait d'en compter quatre alors qu'il n'en
 * restait que trois, et rien n'expliquait l'ecart.
 */
async function chargerEvaluationsDuTableauDeBord(options = {}) {
  const owner = session?.user_id, classId = dashboardClass?.row?.id;
  const isCurrent = () => session?.user_id === owner && dashboardClass?.row?.id === classId
    && (!options.isCurrent || options.isCurrent());
  dashboardEvaluations = [];
  if (!dashboardCycles.length) return;
  if (options.readRows) {
    const cycles = new Set(dashboardCycles.map(c => c.id));
    const rows = await options.readRows('evaluations', `evaluations?deleted=eq.false&cycle_id=in.(${[...cycles].join(',')})&select=*`,
      { ou: row => cycles.has(row.cycle_id) });
    if (!isCurrent()) return false;
    dashboardEvaluations = rows;
  } else if (modeHorsConnexion) {
    const cycles = new Set(dashboardCycles.map(c => c.id));
    const rows = (await modeHorsConnexion.lire("evaluations", { ou: e => cycles.has(e.cycle_id) })).rows;
    if (!isCurrent()) return false;
    dashboardEvaluations = rows;
  } else {
    const evalRes = await apiFetch(`${SUPABASE_URL}/rest/v1/evaluations?deleted=eq.false&cycle_id=in.(${dashboardCycles.map(c => c.id).join(",")})&select=*`);
    const rows = evalRes.ok ? await evalRes.json() : [];
    if (!isCurrent()) return false;
    dashboardEvaluations = rows;
  }
  // Les jauges et le recapitulatif relisent leurs notes : une grille vient peut-etre de changer.
  if (typeof ecNotesChargees !== "undefined") ecNotesChargees = false;
}

/**
 * Le detail du tableau de bord - recapitulatif, grilles proposees, dispenses - vient par-dessus
 * la page au lieu de s'ajouter en bas.
 *
 * Il s'affichait sous les cartes : cliquer sur "Recapitulatif" ne montrait rien tant qu'on
 * n'avait pas fait defiler, et on perdait de vue ce qu'on venait de cliquer. Le voile est pose
 * sur le corps du document, et non dans le tableau de bord, parce que celui-ci est entierement
 * redessine a chaque changement de periode : un noeud place a l'interieur disparaitrait avec.
 */
function hoteDetail() {
  let voile = document.getElementById("dashDetailOverlay");
  if (!voile) {
    voile = document.createElement("div");
    voile.className = "searchOverlay ui-modal-overlay";
    voile.id = "dashDetailOverlay";
    // Une fermeture propre a la fenetre, en plus des boutons "Fermer" que portent certains
    // panneaux : les messages simples - "aucun cycle sur cette periode" - n'en ont pas, et
    // laissaient la fenetre sans issue visible.
    const feuille = document.createElement("div");
    feuille.className = "searchSheet ui-modal ui-modal-wide";
    feuille.innerHTML = `<div class="ui-modal-head"><div><small>CLASSE</small><h2>Détail</h2></div>
      <button class="ui-modal-close" id="dashDetailClose" aria-label="Fermer">×</button></div>
      <div class="ui-modal-body" id="dashDetailContenu"></div>`;
    voile.appendChild(feuille);
    feuille.querySelector("#dashDetailClose").addEventListener("click", () => fermerDetailClasse());
    document.body.appendChild(voile);
    voile.addEventListener("click", e => { if (e.target === voile) fermerDetailClasse(); });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && voile.classList.contains("open")) fermerDetailClasse();
    });
  }
  return document.getElementById("dashDetailContenu");
}

/** Quel detail est affiche, pour le repeindre quand le tableau de bord change. */
let detailOuvert = null;

function ouvrirDetailClasse() { hoteDetail(); document.getElementById("dashDetailOverlay")?.classList.add("open"); }
function fermerDetailClasse() {
  detailOuvert = null;
  document.getElementById("dashDetailOverlay")?.classList.remove("open");
  const c = document.getElementById("dashDetailContenu");
  if (c) c.innerHTML = "";
}

/**
 * Ouvre le tableau de notes d'une grille, par-dessus la page, sans quitter l'onglet CLASSE.
 *
 * A la fermeture, le tableau de bord est redessine : c'est ce qui fait apparaitre la grille dans
 * le recapitulatif de la periode, et met a jour le nombre d'evaluations annonce sur la carte.
 */
async function ouvrirTableauDeNotes(cycle, type, grilleId) {
  // Relire avant de redessiner : une grille supprimee doit disparaitre du recapitulatif, et le
  // compte de la carte suivre. Redessiner seul repeindrait la meme liste peripee.
  fermetureEvaluation = async () => {
    await chargerEvaluationsDuTableauDeBord();
    renderClassDashboard();
  };
  await openEvaluationPanel(cycle, { type, id: grilleId });
}

/**
 * Cree une grille a partir d'un modele.
 *
 * Le modele n'est qu'une proposition : ce qui est enregistre est une evaluation ordinaire,
 * avec ses criteres, que le professeur pourra modifier ou supprimer comme les autres.
 */
async function utiliserModele(cycle, modele, bouton, existantes = []) {
  if (!modele) return;

  // Utiliser deux fois le meme modele n'en cree pas deux grilles : on rouvre celle qui existe.
  // Sans cela, revenir sur l'ecran et recliquer empilait des grilles identiques - six pour la
  // meme natation - sans que rien ne le signale, et sans moyen de faire le tri ensuite.
  const deja = existantes.find(e => e.type === modele.type
    && String(e.label || "").trim() === String(modele.titre || "").trim());
  if (deja) { await ouvrirTableauDeNotes(cycle, modele.type, deja.id); return; }

  bouton.disabled = true; bouton.textContent = "Création...";
  const id = crypto.randomUUID();
  const maintenant = new Date().toISOString();
  try {
    const grille = {
      id, user_id: session.user_id, cycle_id: cycle.id, type: modele.type,
      label: modele.titre, date_epoch_millis: Date.now(), updated_at: maintenant, deleted: false
    };
    const criteres = modele.criteres.map((c, i) => ({
      id: crypto.randomUUID(), user_id: session.user_id, evaluation_id: id,
      label: c.label, max_points: c.max_points, order_index: i,
      updated_at: maintenant, deleted: false
    }));
    if (modeHorsConnexion) {
      await modeHorsConnexion.enregistrer("evaluations", id, grille);
      for (const c of criteres) await modeHorsConnexion.enregistrer("evaluation_criteria", c.id, c);
    } else {
      await apiFetch(`${SUPABASE_URL}/rest/v1/evaluations`, { method: "POST", body: JSON.stringify(grille) });
      await apiFetch(`${SUPABASE_URL}/rest/v1/evaluation_criteria`, { method: "POST", body: JSON.stringify(criteres) });
    }
    // On ne quitte plus l'onglet CLASSE : le tableau de notes vient par-dessus la page. Avant, on
    // basculait dans COURS, ou la liste des cycles se redessinait au-dessus du panneau et
    // repoussait la grille hors de vue - on se croyait renvoye sur une autre classe.
    bouton.disabled = false; bouton.textContent = "Utiliser cette grille";
    await ouvrirTableauDeNotes(cycle, modele.type, id);
  } catch (e) {
    bouton.disabled = false; bouton.textContent = "Utiliser cette grille";
    bouton.insertAdjacentHTML("afterend", `<div class="error">Grille non créée : ${planningText(e.message)}</div>`);
  }
}

function afficherRecapPeriode(evaluations, tests) {
  const hote = hoteDetail();
  if (!hote) return;
  if (!evaluations.length && !tests.length) {
    hote.innerHTML = `<div class="muted" style="margin-top:10px">Aucun test ni évaluation sur cette période.</div>`;
    ouvrirDetailClasse();
    return;
  }
  hote.innerHTML = `
    <div class="card" style="margin-top:10px">
      <div class="top"><h3 style="margin:0">Tests de la classe · Évaluations P${dashboardPeriod}</h3>
        <button class="secondary" id="fermerDetail" style="margin-top:0">Fermer</button></div>
      ${tests.length ? `<h4 style="margin:12px 0 4px">Tests</h4><div style="display:grid;gap:7px">${
        tests.map(t => `<button class="secondary" data-recap-test="${planningText(t.id)}" data-test-name="${planningText(t.test_name||'Test')}" data-test-period="${t.period_number || 1}" style="margin:0;text-align:left"><b>${planningText(t.test_name||'Test')}</b><span class="muted"> · P${t.period_number || 1} · ${new Date(t.created_at).toLocaleString("fr-FR")} · ouvrir, modifier ou supprimer</span></button>`).join("")}</div>` : ""}
      ${evaluations.length ? `<h4 style="margin:12px 0 4px">Évaluations</h4>${
        evaluations.map(e => `<button class="secondary" data-recap-eval="${e.id}" style="margin-top:6px; width:100%; text-align:left">${
          planningText(e.label || "Évaluation")} <span class="muted">· ${e.type === "FINALE" ? "finale" : "ponctuelle"}${
          e.activite ? " · " + planningText(e.activite) : ""}</span></button>`).join("")}` : ""}
    </div>`;
  ouvrirDetailClasse();
  document.getElementById("fermerDetail").onclick = () => fermerDetailClasse();
  // Depuis le recapitulatif, on ouvre la grille : la consulter, la corriger ou la supprimer se
  // fait au meme endroit. Elle n'etait qu'une ligne de texte, sans aucun moyen d'y revenir.
  hote.querySelectorAll("[data-recap-eval]").forEach(b => b.onclick = () => {
    const e = evaluations.find(x => x.id === b.dataset.recapEval);
    if (e?.cycle) ouvrirTableauDeNotes(e.cycle, e.type, e.id);
  });
  hote.querySelectorAll("[data-recap-test]").forEach(b => b.onclick = () =>
    ouvrirSessionTestDepuisClasse(b.dataset.recapTest, dashboardClass.row.id, b.dataset.testPeriod, b.dataset.testName));
}

/**
 * Les dispenses en cours de la classe. La carte du tableau de bord n'en donnait que le
 * nombre : le bouton appelait une fonction qui n'existait pas, et ne faisait donc rien.
 */
function afficherDispenses(dispenses) {
  const hote = hoteDetail();
  if (!hote) return;
  // Meme quand personne n'est dispense, on doit pouvoir en poser une : on est deja dans la
  // classe, avec ses eleves sous les yeux.
  const boutonAjout = `<button id="ajoutDispense" style="margin-top:10px">Saisir une dispense</button>`;
  const brancherAjout = () => {
    const bouton = document.getElementById("ajoutDispense");
    if (!bouton) return;
    bouton.onclick = () => {
      if (typeof openClassDispenses === "function") {
        openClassDispenses(dashboardClass.row.id);
      }
    };
  };
  if (!dispenses.length) {
    hote.innerHTML = `<div class="card" style="margin-top:10px">
      <div class="top"><h3 style="margin:0">Dispenses</h3>
        <button class="secondary" id="fermerDetail" style="margin-top:0">Fermer</button></div>
      <div class="muted" style="margin-top:6px">Aucun élève dispensé aujourd'hui.</div>
      ${boutonAjout}</div>`;
    ouvrirDetailClasse();
    document.getElementById("fermerDetail").onclick = () => fermerDetailClasse();
    brancherAjout();
    return;
  }
  const nom = id => {
    const e = dashboardStudents.find(s => s.id === id);
    return e ? `${planningText((e.last_name || "").toUpperCase())} ${planningText(e.first_name || "")}` : "Élève";
  };
  const jour = d => d ? new Date(d + "T12:00:00").toLocaleDateString("fr-FR") : "";
  const motif = d => (typeof motifLibelle === "function" ? motifLibelle(d.reason_kind) : "") || "";
  // Chaque ligne s'ouvre : consulter sans pouvoir corriger obligeait a repasser par l'onglet
  // Sante pour changer une date ou supprimer une dispense.
  hote.innerHTML = `
    <div class="card" style="margin-top:10px">
      <div class="top"><h3 style="margin:0">Dispenses en cours</h3>
        <button class="secondary" id="fermerDetail" style="margin-top:0">Fermer</button></div>
      <div class="muted" style="margin-top:6px">Touchez une ligne pour modifier ou supprimer.</div>
      <div style="display:flex; flex-direction:column; gap:6px; margin-top:8px">${
        dispenses.map(d => `<button class="secondary" data-dispense="${planningText(d.id)}"
          style="margin-top:0; text-align:left">${nom(d.student_id)}
          <span class="muted">· du ${jour(d.start_date)} au ${jour(d.end_date)}${motif(d) ? ` · ${planningText(motif(d))}` : ""}</span>
        </button>`).join("")}</div>
      ${boutonAjout}
    </div>`;
  ouvrirDetailClasse();
  document.getElementById("fermerDetail").onclick = () => fermerDetailClasse();
  brancherAjout();
  hote.querySelectorAll("[data-dispense]").forEach(bouton => bouton.onclick = () => {
    const ligne = dispenses.find(d => d.id === bouton.dataset.dispense);
    if (ligne && typeof ouvrirFichePourDispense === "function") {
      ouvrirFichePourDispense(ligne, nom(ligne.student_id));
    }
  });
}

/**
 * Relit les dispenses de la classe apres une correction faite dans la fiche.
 *
 * Sans cela, la carte continuait d'annoncer l'ancien nombre et la liste ouverte gardait la
 * dispense qu'on venait de supprimer - il fallait quitter la classe et y revenir.
 */
async function rafraichirDispensesClasse() {
  if (!dashboardClass) return;
  try {
    const res = await apiFetch(
      `${SUPABASE_URL}/rest/v1/health_dispensations?deleted=eq.false&class_id=eq.${dashboardClass.row.id}&select=*`);
    if (!res.ok) return;
    dashboardDispenses = await res.json();
  } catch { return; }
  renderClassDashboard();
}

/**
 * Exercices rapides de l'activite de la periode. Le catalogue vit dans quick-exercises.js ;
 * s'il n'est pas charge, la carte disparait plutot que de casser le tableau de bord.
 */
function renderDashboardExercises(activity) {
  const host = document.getElementById("dashExercises");
  if (!host) return;
  if (!activity || typeof QuickExercises === "undefined") { host.innerHTML = ""; return; }

  const all = QuickExercises.forActivity(activity.apsa_name, dashboardClass.row.grade);
  const list = all.filter(e => e.type === dashboardExerciseType);

  // Changer de type redessine la carte : sans retenir son etat, elle repartait fermee et le
  // clic sur "Exercice / Jeu" donnait l'impression que rien ne se passait - tout se repliait.
  const deplie = host.querySelector("details")?.open === true;

  // Une carte repliee, comme dans l'application : deplie, le catalogue occupait tout l'ecran
  // et repoussait les evaluations et le recapitulatif hors de vue.
  host.innerHTML = `
    <details class="card"${deplie ? " open" : ""} style="background:#E5F7E9; border:0; margin-top:8px">
    <summary style="cursor:pointer; font-weight:700; color:#102F4A; list-style:none">
      Fiches Exercices / Jeux <span class="muted" style="font-weight:400">— ${planningText(activity.apsa_name)}</span>
    </summary>
    <div class="subtabbar" style="margin-top:10px">
      <button class="subtabbtn${dashboardExerciseType === "WARMUP" ? " active" : ""}" data-ex-type="WARMUP">Échauffement</button>
      <button class="subtabbtn${dashboardExerciseType === "GAME" ? " active" : ""}" data-ex-type="GAME">Exercice / Jeu</button>
    </div>
    ${list.map((e, i) => `
      <details class="card" style="margin-top:8px">
        <summary style="cursor:pointer"><strong>${e.title}</strong> <span class="muted">· ${e.durationMinutes} min</span></summary>
        <div class="muted" style="margin-top:6px">${e.material}</div>
        <canvas data-diagram="${e.diagramKind}" width="520" height="240" style="width:100%; max-width:520px; margin-top:10px; border:1px solid var(--border); border-radius:10px; background:#fff"></canvas>
        <div style="margin-top:10px">${e.organization}</div>
        <div style="margin-top:8px"><strong>Consignes</strong><div>${e.instructions}</div></div>
        ${e.steps && e.steps.length ? `<div style="margin-top:8px"><strong>Déroulement</strong><ul class="tight" style="margin:2px 0 0; padding-left:18px">${e.steps.map(s => `<li>${s}</li>`).join("")}</ul></div>` : ""}
        <div style="margin-top:8px"><strong>Réussite</strong><div>${e.successCriteria}</div></div>
        <div class="muted" style="margin-top:8px">Plus facile — ${e.easier}</div>
        <div class="muted">Plus difficile — ${e.harder}</div>
        ${e.safety ? `<div style="margin-top:8px; padding:8px 10px; border-left:3px solid var(--danger); background:#FDEEED; border-radius:0 4px 4px 0"><strong style="color:var(--danger)">Sécurité</strong><div>${e.safety}</div></div>` : ""}
      </details>`).join("")}
    </details>`;

  host.querySelectorAll("[data-ex-type]").forEach(b =>
    b.onclick = () => { dashboardExerciseType = b.dataset.exType; renderDashboardExercises(activity); });

  // Les schemas ne se dessinent qu'a l'ouverture du detail : inutile de peindre 10 canvas.
  host.querySelectorAll("details").forEach(d => d.addEventListener("toggle", () => {
    if (!d.open) return;
    const canvas = d.querySelector("canvas[data-diagram]");
    if (canvas && !canvas.dataset.drawn) {
      QuickExercises.drawDiagram(canvas, canvas.dataset.diagram);
      canvas.dataset.drawn = "1";
    }
  }));
}

// ---- Emploi du temps d'une classe (miroir de ClassScheduleScreen.kt) ----
// Les jours ou la classe a EPS chaque semaine : c'est ce qui permet de calculer la duree
// et les dates d'un cycle. Les creneaux sont les memes que ceux du Planning.

let scheduleClass = null;

async function openClassSchedule(cls, label) {
  scheduleClass = { row: cls, label };
  document.getElementById("editImportPanel").style.display = "none";
  const panel = document.getElementById("classSchedulePanel");
  panel.style.display = "block";
  panel.innerHTML = '<div class="muted">Chargement de l\'emploi du temps...</div>';
  await renderClassSchedule();
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function renderClassSchedule() {
  const panel = document.getElementById("classSchedulePanel");
  const { row, label } = scheduleClass;

  let brut;
  if (modeHorsConnexion) {
    brut = (await modeHorsConnexion.lire("class_schedule_slots", { ou: s => s.class_id === row.id })).rows;
  } else {
    const res = await apiFetch(`${SUPABASE_URL}/rest/v1/class_schedule_slots?deleted=eq.false&class_id=eq.${row.id}&select=*`);
    brut = res.ok ? await res.json() : [];
  }
  const slots = brut
    .sort((a, b) => {
      const d = PLANNING_DAYS.findIndex(x => x.key === a.day_of_week) - PLANNING_DAYS.findIndex(x => x.key === b.day_of_week);
      return d !== 0 ? d : slotStartMinutes(a) - slotStartMinutes(b);
    });

  const rows = slots.length === 0
    ? '<div class="muted">Aucun créneau. Ajoutez-en un ci-dessous.</div>'
    : slots.map(s => {
        const day = PLANNING_DAYS.find(d => d.key === s.day_of_week);
        const dayLabel = day ? day.key.charAt(0) + day.key.slice(1).toLowerCase() : s.day_of_week;
        const detail = [s.start_time, `${s.duration_minutes} min`, s.installation_name].filter(Boolean).join(" · ");
        return `<div class="top" style="padding:9px 0; border-bottom:1px solid var(--border)">
          <div><strong>${dayLabel}</strong><div class="muted">${detail}</div></div>
          <button class="danger" data-remove-slot="${s.id}" style="margin-top:0">Supprimer</button>
        </div>`;
      }).join("");

  panel.innerHTML = `
    <div class="top">
      <div>
        <h2 style="margin:0">Emploi du temps · ${label}</h2>
        <div class="muted">Jours où la classe a EPS chaque semaine. Sert à calculer la durée et les dates d'un cycle.</div>
      </div>
      <button class="secondary" id="closeScheduleBtn" style="margin-top:0">Fermer</button>
    </div>
    <div style="margin-top:12px">${rows}</div>
    <h2 style="margin:18px 0 0; font-size:15px">Nouveau créneau EPS</h2>
    <div class="row">
      <div>
        <label for="slotDay">Jour</label>
        <select id="slotDay">${PLANNING_DAYS.map(d =>
          `<option value="${d.key}">${d.key.charAt(0) + d.key.slice(1).toLowerCase()}</option>`).join("")}</select>
      </div>
      <div>
        <label for="slotStart">Heure de début</label>
        <input type="time" id="slotStart" value="08:00">
      </div>
      <div>
        <label for="slotDuration">Durée</label>
        <select id="slotDuration">${PLANNING_DURATIONS.map(([m, l]) =>
          `<option value="${m}"${m === 60 ? " selected" : ""}>${l}</option>`).join("")}</select>
      </div>
    </div>
    <button id="addSlotBtn">Ajouter le créneau</button>
    <div class="error" id="slotError"></div>`;

  document.getElementById("closeScheduleBtn").onclick = () => { panel.style.display = "none"; };
  panel.querySelectorAll("[data-remove-slot]").forEach(b =>
    b.onclick = () => removeClassScheduleSlot(b.dataset.removeSlot));
  document.getElementById("addSlotBtn").onclick = addClassScheduleSlot;
}

async function addClassScheduleSlot() {
  const errorEl = document.getElementById("slotError");
  errorEl.textContent = "";
  const day = document.getElementById("slotDay").value;
  const start = document.getElementById("slotStart").value;
  const duration = parseInt(document.getElementById("slotDuration").value, 10);
  if (!start) { errorEl.textContent = "Indiquez une heure de début."; return; }
  try {
    const cls = scheduleClass.row;
    await apiFetch(`${SUPABASE_URL}/rest/v1/class_schedule_slots`, {
      method: "POST",
      body: JSON.stringify({
        id: crypto.randomUUID(), user_id: session.user_id, class_id: cls.id,
        day_of_week: day, start_time: start, duration_minutes: duration,
        installation_name: null, class_label: scheduleClass.label,
        teacher_label: session.email || "?",
        updated_at: new Date().toISOString(), deleted: false
      })
    });
    await renderClassSchedule();
  } catch (e) {
    errorEl.textContent = e.message;
  }
}

async function removeClassScheduleSlot(slotId) {
  await apiFetch(`${SUPABASE_URL}/rest/v1/class_schedule_slots?id=eq.${slotId}`, {
    method: "PATCH",
    body: JSON.stringify({ deleted: true, updated_at: new Date().toISOString() })
  });
  await renderClassSchedule();
}

async function refreshCoursClassOptions() {
  const select = document.getElementById("coursClass");
  try {
    const res = await apiFetch(`${SUPABASE_URL}/rest/v1/classes?deleted=eq.false&select=*&order=name.asc`);
    const rows = res.ok ? await res.json() : [];
    select.innerHTML = rows.length
      ? rows.map(r => `<option value="${r.id}" data-grade="${r.grade}">${planningText(planningClassLabel(r))}</option>`).join("")
      : '<option value="">Aucune classe enregistrée</option>';
    refreshCoursApsaOptions();
  } catch (e) {
    select.innerHTML = '<option value="">Aucune classe enregistrée</option>';
  }
}

function refreshCoursApsaOptions() {
  const select = document.getElementById("coursClass");
  const grade = select.selectedOptions[0]?.dataset.grade;
  document.getElementById("coursApsa").innerHTML = grade ? apsaOptionsHtml(grade) : "";
}

function initCoursTab({deferInitialView = false} = {}) {
  if (!coursTabReady) {
    ["cycleGrade", "cycleApsa", "cycleSessions"].forEach(id =>
      document.getElementById(id).addEventListener("change", () => {
        if (id === "cycleGrade") document.getElementById("cycleApsa").innerHTML = apsaOptionsHtml(document.getElementById("cycleGrade").value);
        renderCyclePreview();
      }));
    document.getElementById("coursClass").addEventListener("change", refreshCoursApsaOptions);
    document.getElementById("createCoursBtn").addEventListener("click", createCours);
    document.getElementById("coursSubtabs").addEventListener("click", e => {
      const btn = e.target.closest(".subtabbtn");
      if (btn) showCoursTab(btn.dataset.courstab);
    });
    document.getElementById("coursPeriodBar").addEventListener("click", e => {
      const button = e.target.closest("[data-cours-period]");
      if (!button) return;
      selectedCoursPeriod = parseInt(button.dataset.coursPeriod, 10);
      document.querySelectorAll("[data-cours-period]").forEach(b => b.classList.toggle("active", b === button));
      renderCreatedCourses();
    });
    coursTabReady = true;
  }
  document.getElementById("cycleApsa").innerHTML = apsaOptionsHtml(document.getElementById("cycleGrade").value);
  if (!deferInitialView) showCoursTab("cycles");
}

async function createCours() {
  const errorEl = document.getElementById("coursError");
  errorEl.textContent = "";
  const classSelect = document.getElementById("coursClass");
  const classId = classSelect.value;
  const grade = classSelect.selectedOptions[0]?.dataset.grade;
  const apsa = document.getElementById("coursApsa").value;
  const sessions = parseInt(document.getElementById("coursSessions").value, 10);
  if (!classId || !grade) { errorEl.textContent = "Créez d'abord une classe dans l'onglet Classes."; return; }
  if (!apsa) { errorEl.textContent = "Choisissez une activité."; return; }
  try {
    const nouveau = {
      id: crypto.randomUUID(), user_id: session.user_id, class_id: classId,
      grade, apsa_name: apsa, session_count: sessions, current_session_number: 1,
      school_year: document.getElementById("schoolYear").value || "2026-2027",
      updated_at: new Date().toISOString(), deleted: false
    };
    if (modeHorsConnexion) {
      await modeHorsConnexion.enregistrer("cycles", nouveau.id, nouveau);
    } else {
      const res = await apiFetch(`${SUPABASE_URL}/rest/v1/cycles`, { method: "POST", body: JSON.stringify(nouveau) });
      if (!res.ok) throw new Error("Échec de création du cours.");
    }
    showCoursTab("cours");
  } catch (e) {
    errorEl.textContent = e.message;
  }
}

async function loadCycles({isCurrent = () => true, readRows} = {}) {
  const cycleOwner = session?.user_id;
  const current = () => session?.user_id === cycleOwner && isCurrent();
  if (!cycleOwner || !current()) return false;
  const listEl = document.getElementById("cyclesList");
  listEl.innerHTML = '<div class="muted">Chargement...</div>';
  try {
    const lireLocal = (table, options) => modeHorsConnexion.lire(table, options)
      .then(r => ({ ok: true, json: async () => r.rows }));
    const lireRecherche = (table, path, options) => readRows(table, path, options)
      .then(rows => ({ok:true, json:async()=>rows}));
    const [res, classesRes, slotsRes, activitiesRes] = await Promise.all(readRows
      ? [
          lireRecherche('cycles', 'cycles?deleted=eq.false&select=*&order=updated_at.desc'),
          lireRecherche('classes', 'classes?deleted=eq.false&select=*'),
          lireRecherche('class_schedule_slots', 'class_schedule_slots?deleted=eq.false&select=id,class_id'),
          lireRecherche('period_activities', 'period_activities?deleted=eq.false&select=slot_id,period_number,apsa_name')
        ]
      : modeHorsConnexion
      ? [
          lireLocal("cycles", { trier: (a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")) }),
          lireLocal("classes"), lireLocal("class_schedule_slots"), lireLocal("period_activities")
        ]
      : [
          apiFetch(`${SUPABASE_URL}/rest/v1/cycles?deleted=eq.false&select=*&order=updated_at.desc`),
          apiFetch(`${SUPABASE_URL}/rest/v1/classes?deleted=eq.false&select=*`),
          apiFetch(`${SUPABASE_URL}/rest/v1/class_schedule_slots?deleted=eq.false&select=id,class_id`),
          apiFetch(`${SUPABASE_URL}/rest/v1/period_activities?deleted=eq.false&select=slot_id,period_number,apsa_name`)
        ]);
    const rows = await res.json();
    if (!res.ok) throw new Error("Impossible de charger les cycles.");
    const classes = classesRes.ok ? await classesRes.json() : [];
    const slots = slotsRes.ok ? await slotsRes.json() : [];
    const activities = activitiesRes.ok ? await activitiesRes.json() : [];
    if (!current()) return false;
    const classById = Object.fromEntries(classes.map(c => [c.id, c]));
    const classBySlot = Object.fromEntries(slots.map(s => [s.id, s.class_id]));
    const normalizeApsa = value => String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
    loadedCourses = rows.map(course => {
      const periods = activities
        .filter(a => classBySlot[a.slot_id] === course.class_id && normalizeApsa(a.apsa_name) === normalizeApsa(course.apsa_name))
        .map(a => Number(a.period_number)).filter(p => p >= 1 && p <= 5);
      return { ...course, period_number: periods[0] || null, classRow: classById[course.class_id] || null };
    });
    renderCreatedCourses();
    return true;
  } catch (e) {
    if (!current()) return false;
    listEl.innerHTML = `<div class="error">${e.message}</div>`;
    return false;
  }
}

function renderCreatedCourses() {
  const listEl = document.getElementById("cyclesList");
  const rows = loadedCourses.filter(r => r.period_number === selectedCoursPeriod);
  document.getElementById("createdCoursePanel").style.display = "none";
  document.getElementById("evaluationPanel").style.display = "none";
  if (rows.length === 0) {
    listEl.innerHTML = `<div class="card muted">Aucun cours créé en période ${selectedCoursPeriod}.</div>`;
    return;
  }
  listEl.innerHTML = "";
  rows.forEach(r => {
      const div = document.createElement("div");
      div.className = "card";
      const classLabel = r.classRow ? planningText(planningClassLabel(r.classRow)) : "Classe";
      div.innerHTML = `
        <div class="top">
          <div><strong>${classLabel}</strong> · ${r.apsa_name} · ${r.session_count} séances</div>
          <div>
            <button data-action="open" style="margin-top:0">Ouvrir</button>
            <button class="secondary" data-action="evaluations" style="margin-top:0" ${r.class_id ? "" : "disabled title='Aucune classe rattachee'"}>Évaluations</button>
          </div>
        </div>
        <div class="cycle-carte-pied">
          <div class="muted">${programmeFor(r.grade, r.school_year)}</div>
          <button class="danger cycle-carte-supprimer" data-action="delete" style="margin-top:0">Supprimer</button>
        </div>`;
      div.querySelector('[data-action="open"]').addEventListener("click", () => openCreatedCourse(r, classLabel));
      // Audit du 12/12/2026 : un seul toucher effacait le cycle, sans question, et le bouton
      // touchait "Ouvrir". Il est descendu dans le pied de la carte et demande confirmation.
      div.querySelector('[data-action="delete"]').addEventListener("click", async () => {
        if (!(await EpsDialog.confirm(`Supprimer le cours ${r.classRow ? planningClassLabel(r.classRow) : "sans classe"} · ${r.apsa_name || ""} ?`))) return;
        deleteCycle(r.id);
      });
      const evalBtn = div.querySelector('[data-action="evaluations"]');
      if (r.class_id) evalBtn.addEventListener("click", () => openEvaluationPanel(r));
      listEl.appendChild(div);
    });
}

async function openCreatedCourse(course, classLabel, {isCurrent = () => true} = {}) {
  const courseOwner = session?.user_id;
  const current = () => session?.user_id === courseOwner && isCurrent();
  if (!courseOwner || !current()) return false;
  const panel = document.getElementById("createdCoursePanel");
  panel.className = "card";
  panel.style.display = "block";
  panel.innerHTML = '<div class="muted">Chargement du cours...</div>';
  const content = await loadCycleContent(course.grade, course.apsa_name);
  if (!current()) return false;
  const saved=await savedLessons(course,{isCurrent:current});
  if (!current()) return false;
  const ordered = orderedSessions(content, course.grade, course.session_count);
  let sessionsHtml = "";
  for (let i = 1; i <= course.session_count; i++) {
    const written = ordered[i - 1];
    const title = saved.find(s=>s.orderIndex===i-1)?.title || written?.theme || content?.plannedTitles?.[i - 1] || `Séance ${i}`;
    sessionsHtml += `<button class="secondary createdSessionBtn" data-session="${i}" style="display:block;width:100%;text-align:left">S${i} · ${title}</button>`;
  }
  panel.innerHTML = `<div class="top"><div><h2 style="margin:0">${classLabel} · ${course.apsa_name}</h2><div class="muted">Période ${selectedCoursPeriod} · ${course.session_count} séances</div></div><button class="secondary" id="closeCreatedCourse" style="margin-top:0">Fermer</button></div>${sessionsHtml}`;
  document.getElementById("closeCreatedCourse").onclick = () => { panel.style.display = "none"; };
  panel.querySelectorAll("[data-session]").forEach(button => button.onclick = () => {
    const savedLesson=saved.find(s=>s.orderIndex===Number(button.dataset.session)-1);
    if(savedLesson){showSavedLesson(savedLesson,`${classLabel} · ${course.apsa_name}`);return;}
    const n = Number(button.dataset.session);
    const written = ordered[n - 1];
    sessionSheetContext = `${classLabel} · ${course.apsa_name}`;
    if (written) { showSessionSheet(content, written, n); return; }
    // Le titre d'une seance peut venir du programme sans qu'une fiche existe pour ce niveau.
    // Le clic ne faisait alors rien : mieux vaut le dire que de laisser croire a une panne.
    const sheet = document.getElementById("sessionSheet");
    sheet.style.display = "block";
    sheet.innerHTML = `<div class="top"><h2 style="margin:0">S${n}</h2>
      <button class="secondary" id="closeSheetBtn" style="margin-top:0">Fermer</button></div>
      <div class="muted" style="margin-top:8px">Aucune fiche rédigée pour cette séance en
      ${planningText(GRADE_LABELS[course.grade] || course.grade)} · ${planningText(course.apsa_name)}.</div>`;
    document.getElementById("closeSheetBtn").onclick = () => { sheet.style.display = "none"; };
    sheet.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
  return true;
}

async function deleteCycle(id) {
  if (modeHorsConnexion) await modeHorsConnexion.supprimer("cycles", id);
  else await apiFetch(`${SUPABASE_URL}/rest/v1/cycles?id=eq.${id}`, {
    method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: new Date().toISOString() })
  });
  loadCycles();
}

// ---- Menu d'une classe : quatre entrees avant les seances -------------------------------------
//
// Ouvrir une classe menait droit a l'activite de la periode. Les dispenses et le recapitulatif y
// etaient enfouis : il fallait deja etre entre pour les trouver.

/** "menu" au premier abord, puis "cours", "bord", "dispenses" ou "recap". */
let vueClasse = "bord";
let notesClasse = [];
let suiviClasse = [];
let documentsClasse = [];
let rendusClasse = [];
let documentsArchivesOuverts = false;
let ongletDossierEleve = "synthese";
const PREFIXE_SUIVI_CLASSE = "__EPS_SUIVI_CLASSE__:";

function normaliserDateSuiviClasse(valeur) {
  if (!valeur) return "";
  if (typeof valeur === "string" && /^\d{4}-\d{2}-\d{2}/.test(valeur)) return valeur.slice(0, 10);
  const date = valeur instanceof Date ? valeur : new Date(valeur);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function decoderSuiviClasse(ligne) {
  if (!String(ligne?.content || "").startsWith(PREFIXE_SUIVI_CLASSE)) return null;
  try {
    const valeur = JSON.parse(String(ligne.content).slice(PREFIXE_SUIVI_CLASSE.length));
    const date = normaliserDateSuiviClasse(valeur.date);
    if (!valeur.studentId || !date || !Array.isArray(valeur.motifs)) return null;
    if (valeur.type === 'traitement' && (!valeur.motif || valeur.motif === 'REGLES' || !Array.isArray(valeur.observationIds))) return null;
    return { ...valeur, date, id: ligne.id, created_at: ligne.created_at, updated_at: ligne.updated_at };
  } catch { return null; }
}

function encoderSuiviClasse(valeur) {
  return PREFIXE_SUIVI_CLASSE + JSON.stringify({
    version: 1, studentId: valeur.studentId, date: normaliserDateSuiviClasse(valeur.date),
    motifs: [...new Set(valeur.motifs || [])]
  });
}

async function ecrireNoteClasse(ligne, modification=false) {
  await demarrerModeHorsConnexion();
  if(tableSuivie('class_notes')) {
    if(modification) {
      const originals=await lireTable('class_notes','',{ou:r=>String(r.id)===String(ligne.id)});
      const original=originals[0];
      if(!original)throw Error('Cette observation n’est pas disponible sur cet appareil. Synchronisez avant de la modifier.');
      if(ligne.deleted)return supprimerLigne('class_notes',ligne.id);
      return enregistrerLigne('class_notes',{...original,...ligne},original);
    }
    return enregistrerLigne('class_notes',ligne);
  }
  if(navigator.onLine===false)throw Error('Le suivi hors connexion doit être activé sur le serveur puis préparé sur cet appareil. Votre saisie n’a pas été enregistrée.');
  const url=`${SUPABASE_URL}/rest/v1/class_notes`+(modification?`?id=eq.${encodeURIComponent(ligne.id)}`:'');
  const res=await apiFetch(url,{method:modification?'PATCH':'POST',body:JSON.stringify(ligne)});
  if(!res?.ok)throw Error('Le suivi n’a pas été enregistré. Réessayez sans fermer votre saisie.');
}

async function enregistrerCelluleSuiviClasse(studentId, date, motifs) {
  date = normaliserDateSuiviClasse(date);
  if (!date) throw new Error("La date de la séance n’est pas valide.");
  const owner = session?.user_id, classId = dashboardClass.row.id;
  const verifierContexte = () => { if (session?.user_id !== owner || dashboardClass?.row?.id !== classId) throw Error('La classe ou le compte a changé. Rouvrez le suivi.'); };
  const existante = suiviClasse.find(x => x.type !== 'traitement' && String(x.studentId) === String(studentId) && x.date === date);
  if (motifs.includes('REGLES')) {
    const serie = EpsClassFollowupRules.healthRun(suiviClasse, studentId, date);
    if (serie.count > 10) throw Error(`Saisie non enregistrée : ${serie.count} jours calendaires consécutifs renseignés « Règles » (du ${serie.start} au ${serie.end}). La limite est de 10 jours. Vérifiez les dates déjà cochées.`);
  }
  const maintenant = new Date().toISOString();
  if (!motifs.length) {
    if (!existante) return;
    await ecrireNoteClasse({id:existante.id,deleted:true,updated_at:maintenant},true);
    verifierContexte();
    suiviClasse = suiviClasse.filter(x => x.id !== existante.id);
    return;
  }
  const valeur = { studentId, date, motifs };
  if (existante) {
    await ecrireNoteClasse({id:existante.id,content:encoderSuiviClasse(valeur),updated_at:maintenant},true);
    verifierContexte();
    Object.assign(existante, valeur, { updated_at: maintenant });
  } else {
    const ligne = { id: crypto.randomUUID(), user_id: owner, class_id: classId,
      content: encoderSuiviClasse(valeur), created_at: maintenant, updated_at: maintenant, deleted: false };
    await ecrireNoteClasse(ligne);
    verifierContexte();
    suiviClasse.push({ ...valeur, id: ligne.id, created_at: maintenant, updated_at: maintenant });
  }
}

async function enregistrerTraitementSuiviClasse(studentId, motif, observationIds, action) {
  const owner=session?.user_id,classId=dashboardClass.row.id;
  if (!owner || motif==='REGLES' || !EC_SUIVI_MOTIFS[motif]) throw Error('Motif de traitement invalide.');
  const alerte=ecAlertesSuiviClasse().find(a=>a.studentId===String(studentId)&&a.motif===motif);
  const ids=[...new Set(observationIds.map(String))];
  if (!alerte || !ids.length || ids.some(id=>!alerte.observationIds.includes(id))) throw Error('Cette alerte a changé ou a déjà été traitée. Rouvrez le suivi.');
  const maintenant=new Date().toISOString();
  const date=EpsClassFollowupRules.observations(suiviClasse).filter(o=>ids.includes(String(o.id))).map(o=>o.date).sort().at(-1);
  const valeur={version:2,type:'traitement',studentId:String(studentId),date,motifs:[],motif,observationIds:ids,action:String(action||'').trim().slice(0,500),traiteLe:maintenant};
  const ligne={id:crypto.randomUUID(),user_id:owner,class_id:classId,content:PREFIXE_SUIVI_CLASSE+JSON.stringify(valeur),created_at:maintenant,updated_at:maintenant,deleted:false};
  await ecrireNoteClasse(ligne);
  if(session?.user_id!==owner||dashboardClass?.row?.id!==classId)throw Error('La classe ou le compte a changé. Rouvrez le suivi.');
  suiviClasse.push({...valeur,id:ligne.id,created_at:maintenant,updated_at:maintenant});
}

function retourMenuClasse() {
  vueClasse = "bord";
  detailOuvert = null;
  fermerDetailClasse();
  renderClassDashboard();
}

function ouvrirListeDossiersEleves() {
  const hote=hoteDetail();if(!hote)return;
  hote.innerHTML=`<section class="student-folder-screen"><div class="top"><div><h2>Dossiers des élèves</h2><p class="muted">${planningText(dashboardClass.label)}</p></div><button class="secondary" id="fermerDetail">Fermer</button></div><label class="student-folder-search">🔎<input id="rechercheDossierEleve" placeholder="Rechercher un nom ou un prénom"></label><div id="listeDossiersEleves"></div></section>`;
  ouvrirDetailClasse();document.getElementById('fermerDetail').onclick=fermerDetailClasse;
  const draw=()=>{const q=String(rechercheDossierEleve.value||'').trim().toLowerCase();const list=dashboardStudents.filter(s=>!q||`${s.last_name} ${s.first_name}`.toLowerCase().includes(q));listeDossiersEleves.innerHTML=list.map(s=>{const disp=dashboardDispenses.some(d=>d.student_id===s.id&&!d.deleted&&dispenseEnCours(d));const returned=rendusClasse.filter(r=>r.student_id===s.id&&r.returned&&!r.deleted).length;return `<button class="student-folder-row" data-student-folder="${planningText(s.id)}"><i>${planningText((s.first_name||'?')[0])}${planningText((s.last_name||'?')[0])}</i><span><b>${planningText(String(s.last_name||'').toUpperCase())} ${planningText(s.first_name||'')}</b><small>${disp?'Dispensé actuellement':`${returned}/${documentsClasse.filter(d=>!d.archived).length} document(s) rendu(s)`}</small></span><strong>›</strong></button>`}).join('')||'<div class="muted">Aucun élève trouvé.</div>';listeDossiersEleves.querySelectorAll('[data-student-folder]').forEach(b=>b.onclick=()=>{ongletDossierEleve='synthese';ouvrirDossierEleve(b.dataset.studentFolder)})};
  rechercheDossierEleve.oninput=draw;draw();
}

async function ouvrirDossierEleve(studentId, options = {}) {
  const owner = session?.user_id, classId = dashboardClass?.row?.id;
  const isCurrent = () => session?.user_id === owner && dashboardClass?.row?.id === classId
    && (!options.isCurrent || options.isCurrent());
  if (!isCurrent()) return false;
  const student=dashboardStudents.find(s=>String(s.id)===String(studentId));if(!student)return;
  const hote=hoteDetail();hote.innerHTML='<div class="card muted">Chargement du dossier…</div>';
  if(!ecNotesChargees)await ecChargerNotes({ isCurrent, readRows: options.readRows });
  if (!isCurrent()) return false;
  let incidents=[];
  try{const r=await apiFetch(`${SUPABASE_URL}/rest/v1/health_accidents?student_id=eq.${studentId}&deleted=eq.false&select=id,occurred_at,urgency_code,decision_taken&order=occurred_at.desc`);if(r.ok)incidents=await r.json()}catch{}
  if (!isCurrent()) return false;
  const allTestResults=ecResultatsTests.filter(r=>String(r.student_id)===String(studentId)&&!r.deleted);
  const testResults=allTestResults.filter(EpsStudentResults.complete);
  const dispenses=dashboardDispenses.filter(d=>d.student_id===studentId&&!d.deleted);
  const actifs=dispenses.filter(d=>dispenseEnCours(d));
  const observationsSuivi=EpsClassFollowupRules.observations(suiviClasse).filter(x=>String(x.studentId)===String(studentId)).sort((a,b)=>b.date.localeCompare(a.date));
  const documents=documentsClasse.map(d=>({doc:d,returned:!!rendusClasse.find(r=>r.document_id===d.id&&r.student_id===studentId&&r.returned&&!r.deleted)}));
  const evaluations=dashboardEvaluations.map(e=>{
    const criteres=ecCriteres.filter(c=>c.evaluation_id===e.id&&!c.deleted);
    const ids=new Set(criteres.map(c=>c.id));
    const notes=ecNotes.filter(n=>String(n.student_id)===String(studentId)&&ids.has(n.criterion_id)&&n.points!=null&&!n.deleted);
    if(!criteres.length || notes.length !== criteres.length)return null;
    const total=notes.reduce((s,n)=>s+(Number(n.points)||0),0),maximum=criteres.reduce((s,c)=>s+(Number(c.max_points)||0),0);
    return {...e,criteres,notes,total,maximum,note20:maximum?total/maximum*20:null};
  }).filter(Boolean).sort((a,b)=>(Number(b.date_epoch_millis)||0)-(Number(a.date_epoch_millis)||0));
  const notes=evaluations.map(e=>e.note20).filter(Number.isFinite),average=notes.length?notes.reduce((a,b)=>a+b,0)/notes.length:null;
  const competences=new Map();
  evaluations.forEach(e=>e.criteres.forEach(c=>{
    const n=e.notes.find(x=>x.criterion_id===c.id);if(!n)return;
    const cle=(dashboardCycles.find(x=>String(x.id)===String(e.cycle_id))?.apsa_name||String(e.cycle_id||''))+' · '+String(c.label||'Compétence').trim(),courante=competences.get(cle)||{points:0,max:0,fois:0};
    courante.points+=Number(n.points)||0;courante.max+=Number(c.max_points)||0;courante.fois++;competences.set(cle,courante);
  }));
  const bilanCompetences=[...competences].map(([label,v])=>({label,part:v.max?v.points/v.max:0,...v})).sort((a,b)=>a.part-b.part);
  const objectif=bilanCompetences[0]?.label||'Renseigner une première évaluation pour proposer un objectif.';
  const progression=EpsStudentResults.series(allTestResults,dashboardTests).length+EpsStudentResults.evaluationSeries(evaluations,dashboardCycles).length;
  const sessionTest=id=>dashboardTests.find(t=>String(t.id)===String(id));
  const naissanceEpoch=student.birth_date_epoch_millis!=null?Number(student.birth_date_epoch_millis):null;
  const birth=student.birth_date?new Date(student.birth_date+'T12:00:00').toLocaleDateString('fr-FR'):Number.isFinite(naissanceEpoch)?new Date(naissanceEpoch).toLocaleDateString('fr-FR'):'Non renseignée';
  const adaptation=d=>d.aptitude==='SPORT_ADAPTE'?(d.adapted_activities||'Pratique adaptée possible'):'Dispensé de pratique';
  const panels={
    synthese:`${EpsStudentResults.html(allTestResults,dashboardTests,planningText,evaluations,dashboardCycles)}<div class="student-progress-layout"><div><article class="student-progress-card"><div class="student-progress-title"><h3>Compétences principales</h3><small>${bilanCompetences.length} compétence(s) renseignée(s)</small></div>${bilanCompetences.length?bilanCompetences.slice(0,6).map(c=>`<div class="student-skill"><span>${planningText(c.label)}</span><i><b style="width:${Math.round(c.part*100)}%"></b></i><strong>${c.part>=.75?'Acquis':c.part>=.5?'En cours':'À travailler'}</strong></div>`).join(''):'<p class="muted">Les compétences apparaîtront après la première évaluation.</p>'}</article><article class="student-progress-card"><div class="student-progress-title"><h3>Activité récente</h3><small>Évaluations, tests et adaptations</small></div>${[...evaluations.slice(0,3).map(e=>({date:Number(e.date_epoch_millis)||0,titre:e.label||'Évaluation',detail:`${e.note20.toFixed(1).replace('.',',')} / 20`})),...testResults.slice(0,3).map(r=>{const t=sessionTest(r.session_id);return{date:Number(t?.created_at)||Date.parse(t?.created_at)||0,titre:t?.test_name||'Test EPS',detail:`${r.result_value??'—'} ${r.result_unit||''}`}}),...actifs.map(d=>({date:Date.parse(d.start_date),titre:'Adaptation en cours',detail:adaptation(d)}))].sort((a,b)=>b.date-a.date).slice(0,6).map(e=>`<div class="student-timeline-row"><i></i><span><b>${planningText(e.titre)}</b><small>${planningText(e.detail)}</small></span><time>${e.date?new Date(e.date).toLocaleDateString('fr-FR'):'—'}</time></div>`).join('')||'<p class="muted">Aucune activité enregistrée.</p>'}</article></div><aside><article class="student-progress-card student-objective"><small>OBJECTIF PROPOSÉ</small><p>${planningText(objectif)}</p></article><article class="student-progress-card student-health-summary"><h3>Adaptation utile au cours</h3>${actifs.length?actifs.map(d=>`<p><b>${planningText(adaptation(d))}</b><small>Du ${new Date(d.start_date+'T12:00:00').toLocaleDateString('fr-FR')} au ${new Date(d.end_date+'T12:00:00').toLocaleDateString('fr-FR')}</small></p>`).join(''):'<p class="muted">Pratique normale actuellement.</p>'}<small class="student-private-note">Le motif médical détaillé n’est pas affiché ici.</small></article></aside></div>`,
    evaluations:`<div class="student-progress-card"><h3>Évaluations</h3>${evaluations.length?evaluations.map(e=>`<div class="student-result-row"><span><b>${planningText(e.label||'Évaluation')}</b><small>${e.type==='FINALE'?'Finale':'Ponctuelle'} · ${ecDateCourte(e.date_epoch_millis)}</small></span><strong>${Number.isFinite(e.note20)?`${e.note20.toFixed(1).replace('.',',')} / 20`:'Renseignée'}</strong></div>`).join(''):'<p class="muted">Aucune évaluation renseignée.</p>'}<h3 class="student-section-space">Tests EPS</h3>${testResults.length?testResults.map(r=>{const t=sessionTest(r.session_id);return`<div class="student-result-row"><span><b>${planningText(t?.test_name||'Test EPS')}</b><small>${t?ecDateCourte(Number(t.created_at)||Date.parse(t.created_at)):''}</small></span><strong>${planningText(r.result_value??'—')} ${planningText(r.result_unit||'')}</strong></div>`}).join(''):'<p class="muted">Aucun test enregistré.</p>'}</div>`,
    participation:`<div class="student-progress-card"><h3>Participation</h3><div class="student-info-callout"><b>Les appels restent gérés dans Pronote</b><span>Le dossier EPS n’enregistre pas une seconde liste d’absences.</span></div><div class="student-result-row"><span><b>Séances adaptées connues</b><small>À partir des dispenses actives et passées</small></span><strong>${dispenses.length}</strong></div><div class="student-result-row"><span><b>Évaluations renseignées</b><small>Participation observable dans les grilles</small></span><strong>${evaluations.length}</strong></div><div class="student-result-row"><span><b>Tests réalisés</b><small>Résultats enregistrés depuis les outils</small></span><strong>${testResults.length}</strong></div></div>`,
    observations:`<div class="student-progress-card"><h3>Suivi en cours</h3>${observationsSuivi.length?observationsSuivi.map(o=>`<div class="student-result-row"><span><b>${o.motifs.map(m=>planningText(EC_SUIVI_MOTIFS[m]||m)).join(' · ')}</b><small>Séance du ${new Date(o.date+'T12:00:00').toLocaleDateString('fr-FR')}</small></span><strong>${planningText(ecEtatObservationSuivi(o))}</strong></div>`).join(''):'<p class="muted">Aucune observation de séance.</p>'}<h3 class="student-section-space">Incidents déclarés</h3>${incidents.length?incidents.map(i=>`<div class="student-result-row"><span><b>Incident déclaré</b><small>${new Date(i.occurred_at).toLocaleDateString('fr-FR')} · informations sensibles masquées</small></span><strong>${planningText(i.urgency_code||'')}</strong></div>`).join(''):'<p class="muted">Aucun incident rattaché à cet élève.</p>'}</div>`,
    adaptation:`<div class="student-progress-card"><h3>Dispenses et adaptations</h3>${dispenses.length?dispenses.map(d=>`<div class="student-result-row"><span><b>${planningText(adaptation(d))}</b><small>${new Date(d.start_date+'T12:00:00').toLocaleDateString('fr-FR')} → ${new Date(d.end_date+'T12:00:00').toLocaleDateString('fr-FR')}</small></span><strong>${dispenseEnCours(d)?'En cours':'Terminée'}</strong></div>`).join(''):'<p class="muted">Aucune adaptation enregistrée.</p>'}<p class="student-private-note">Seules les consignes utiles à la pratique sont affichées. Le diagnostic et le motif détaillé restent dans l’espace Santé autorisé.</p></div>`,
    documents:`<div class="student-progress-card"><h3>Documents</h3>${documents.length?documents.map(x=>`<div class="student-result-row"><span><b>${planningText(x.doc.title)}</b></span><strong class="${x.returned?'ok-text':'missing-text'}">${x.returned?'Rendu':'Manquant'}</strong></div>`).join(''):'<p class="muted">Aucun document suivi.</p>'}</div>`
  };
  if(!panels[ongletDossierEleve])ongletDossierEleve='synthese';
  hote.innerHTML=`<section class="student-folder-screen student-progress-screen"><header class="student-folder-hero"><button id="retourListeDossiers">←</button><i>${planningText((student.first_name||'?')[0])}${planningText((student.last_name||'?')[0])}</i><div><small>DOSSIER DE PROGRESSION</small><h2>${planningText(String(student.last_name||'').toUpperCase())} ${planningText(student.first_name||'')}</h2><p>${planningText(dashboardClass.label)} · né(e) le ${birth}</p></div><div class="student-folder-hero-actions"><button id="modifierFicheEleve">✎ Modifier la fiche</button><button id="exportDossierPdf">▤ Bilan PDF</button></div></header><div class="student-folder-metrics ui-indicator-grid"><article class="ui-indicator"><i>📋</i><span><b>${average==null?'—':average.toFixed(1).replace('.',',')}</b><small>moyenne évaluations /20</small></span></article><article class="ui-indicator"><i>↗</i><span><b>${progression}</b><small>courbes comparables</small></span></article><article class="ui-indicator"><i>🛡️</i><span><b>${actifs.length}</b><small>adaptation en cours</small></span></article><article class="ui-indicator"><i>📄</i><span><b>${documents.filter(x=>x.returned).length}/${documents.length}</b><small>documents rendus</small></span></article></div><nav class="student-progress-tabs" aria-label="Rubriques du dossier">${[['synthese','Synthèse'],['evaluations','Évaluations et tests'],['participation','Participation'],['observations','Observations'],['adaptation','Adaptation'],['documents','Documents']].map(([id,label])=>`<button type="button" data-student-progress-tab="${id}" class="${id===ongletDossierEleve?'active':''}">${label}</button>`).join('')}</nav><div id="studentProgressPanel">${panels[ongletDossierEleve]}</div><div class="student-folder-exports"><button class="secondary" id="exportDossierExcel">▦ Excel</button></div></section>`;
  document.getElementById('retourListeDossiers').onclick=ouvrirListeDossiersEleves;
  document.getElementById('modifierFicheEleve').onclick=()=>modifierFicheEleve(student.id);
  document.getElementById('exportDossierExcel').onclick=()=>exporterDossierEleveCsv(student,documents,dispenses,testResults);
  document.getElementById('exportDossierPdf').onclick=()=>imprimerDossierEleve(student,documents,dispenses,testResults);
  hote.querySelectorAll('[data-student-progress-tab]').forEach(b=>b.onclick=()=>{ongletDossierEleve=b.dataset.studentProgressTab;ouvrirDossierEleve(student.id)});
  return true;
}

function modifierFicheEleve(studentId){
  const student=dashboardStudents.find(s=>String(s.id)===String(studentId));if(!student)return;
  const hote=hoteDetail();
  const naissance=student.birth_date|| (student.birth_date_epoch_millis!=null?new Date(Number(student.birth_date_epoch_millis)).toISOString().slice(0,10):'');
  const sexe=String(student.sex||'NON_PRECISE').toUpperCase();
  hote.innerHTML=`<section class="student-folder-screen student-edit-sheet"><div class="top"><div><small>DOSSIER ÉLÈVE</small><h2>Modifier la fiche</h2><p class="muted">${planningText(String(student.last_name||'').toUpperCase())} ${planningText(student.first_name||'')}</p></div><button class="secondary" id="annulerFicheEleve">Annuler</button></div><div class="student-edit-grid"><label>Nom<input id="ficheNom" value="${planningText(student.last_name||'')}"></label><label>Prénom<input id="fichePrenom" value="${planningText(student.first_name||'')}"></label><label>Date de naissance<input id="ficheNaissance" type="date" value="${planningText(naissance)}"></label><label>Sexe<select id="ficheSexe"><option value="NON_PRECISE"${!['FILLE','GARCON','F','M'].includes(sexe)?' selected':''}>Non renseigné</option><option value="FILLE"${['FILLE','F'].includes(sexe)?' selected':''}>Fille</option><option value="GARCON"${['GARCON','M'].includes(sexe)?' selected':''}>Garçon</option></select></label><label>Niveau EPS<select id="ficheNiveau">${EC_NIVEAUX.map((n,i)=>`<option value="${i+1}"${ecNiveau(student)===i+1?' selected':''}>Niveau ${i+1} · ${n}</option>`).join('')}</select></label><label>E-mail élève<input id="ficheMailEleve" type="email" value="${planningText(student.student_email||'')}"></label><label>E-mail parent 1<input id="ficheMailParent1" type="email" value="${planningText(student.parent1_email||student.parent_email||'')}"></label><label>E-mail parent 2<input id="ficheMailParent2" type="email" value="${planningText(student.parent2_email||'')}"></label><label>Téléphone parent<input id="ficheTelParent" type="tel" value="${planningText(student.parent_phone||'')}"></label></div><div class="ec-dialogue-actions"><button class="secondary" id="retourFicheEleve">Retour au dossier</button><button id="enregistrerFicheEleve">Enregistrer</button></div><div class="error" id="erreurFicheEleve"></div></section>`;
  document.getElementById('annulerFicheEleve').onclick=()=>fermerDetailClasse();
  document.getElementById('retourFicheEleve').onclick=()=>ouvrirDossierEleve(student.id);
  document.getElementById('enregistrerFicheEleve').onclick=async()=>{
    const bouton=document.getElementById('enregistrerFicheEleve'),erreur=document.getElementById('erreurFicheEleve');
    const nom=document.getElementById('ficheNom').value.trim(),prenom=document.getElementById('fichePrenom').value.trim();
    if(!nom||!prenom){erreur.textContent='Le nom et le prénom sont obligatoires.';return}
    const date=document.getElementById('ficheNaissance').value;
    const changements={last_name:nom,first_name:prenom,birth_date_epoch_millis:date?new Date(`${date}T12:00:00`).getTime():null,sex:document.getElementById('ficheSexe').value,eps_level:document.getElementById('ficheNiveau').value,student_email:document.getElementById('ficheMailEleve').value.trim()||null,parent1_email:document.getElementById('ficheMailParent1').value.trim()||null,parent2_email:document.getElementById('ficheMailParent2').value.trim()||null,parent_phone:document.getElementById('ficheTelParent').value.trim()||null,updated_at:new Date().toISOString()};
    bouton.disabled=true;erreur.textContent='';
    try{
      if(modeHorsConnexion)await modeHorsConnexion.enregistrer('students',student.id,{...student,...changements});
      else{const r=await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(student.id)}`,{method:'PATCH',body:JSON.stringify(changements)});if(!r.ok)throw new Error('La modification n’a pas été confirmée par le serveur.');}
      Object.assign(student,changements,{birth_date:date||null});
      ouvrirDossierEleve(student.id);
    }catch(e){erreur.textContent=e.message||'Enregistrement impossible.';bouton.disabled=false}
  };
}

function exporterDossierEleveCsv(student,documents,dispenses,tests){const rows=[['Dossier élève',`${student.last_name} ${student.first_name}`],['Classe',dashboardClass.label],[],['TESTS'],['Valeur','Résultat'],...tests.map(t=>[t.input_value,`${t.result_value} ${t.result_unit||''}`]),[],['DOCUMENTS'],['Document','État'],...documents.map(x=>[x.doc.title,x.returned?'Rendu':'Manquant']),[],['DISPENSES'],['Début','Fin'],...dispenses.map(d=>[d.start_date,d.end_date])];const csv='\ufeff'+rows.map(r=>r.map(v=>`"${String(v??'').replaceAll('"','""')}"`).join(';')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`dossier-${student.last_name}-${student.first_name}.csv`;a.click();URL.revokeObjectURL(a.href)}
function imprimerDossierEleve(student,documents,dispenses,tests){const w=open('','_blank');if(!w)return EpsDialog.alert('Autorisez les fenêtres surgissantes.');const birth=student.birth_date?new Date(student.birth_date+'T12:00:00').toLocaleDateString('fr-FR'):'Non renseignée';w.document.write(`<html><head><meta charset="utf-8"><title>Dossier élève</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:12px Arial;color:#173a57;margin:0}.head{display:flex;align-items:center;border-bottom:3px solid #087dca;padding-bottom:10px}.head img{width:245px;max-height:82px;object-fit:contain}.head div{margin-left:auto;text-align:right;line-height:1.5}.identity{background:#edf6ff;border-radius:14px;padding:14px;margin:18px 0}.identity h1{font-size:23px;color:#087dca;margin:0 0 7px}.identity p{margin:3px 0}h2{font-size:16px;color:#173a57;border-left:5px solid #087dca;padding-left:8px;margin-top:20px}table{width:100%;border-collapse:collapse;margin:9px 0}td,th{border:1px solid #ccd9e2;padding:8px;text-align:left}th{background:#087dca;color:white}.empty{color:#607b8d;padding:9px;border:1px dashed #ccd9e2}.foot{margin-top:28px;border-top:1px solid #ccd9e2;padding-top:8px;color:#607b8d}@media print{button{display:none}}</style></head><body><header class="head"><img src="assets/lvh.jpeg"><div><b>Lycée Victor Hugo</b><br>Lycée français de Marrakech<br>Service EPS</div></header><section class="identity"><h1>DOSSIER INDIVIDUEL DE L’ÉLÈVE</h1><p><b>${planningText(String(student.last_name||'').toUpperCase())} ${planningText(student.first_name)}</b></p><p>Classe : ${planningText(dashboardClass.label)} · Date de naissance : ${birth}</p></section><h2>Évaluations et tests</h2>${tests.length?`<table><tr><th>Épreuve</th><th>Résultat</th></tr>${tests.map(t=>`<tr><td>${planningText(t.input_unit||'Test')}</td><td>${t.result_value} ${planningText(t.result_unit||'')}</td></tr>`).join('')}</table>`:'<div class="empty">Aucun résultat enregistré.</div>'}<h2>Documents à rendre</h2>${documents.length?`<table><tr><th>Document</th><th>État</th></tr>${documents.map(x=>`<tr><td>${planningText(x.doc.title)}</td><td>${x.returned?'Rendu':'Manquant'}</td></tr>`).join('')}</table>`:'<div class="empty">Aucun document suivi.</div>'}<h2>Dispenses</h2>${dispenses.length?`<table><tr><th>Début</th><th>Fin</th></tr>${dispenses.map(d=>`<tr><td>${d.start_date}</td><td>${d.end_date}</td></tr>`).join('')}</table>`:'<div class="empty">Aucune dispense.</div>'}<p class="foot">Document généré le ${new Date().toLocaleDateString('fr-FR')} depuis l’espace EPS LVH.</p><button onclick="print()">Enregistrer / imprimer en PDF</button></body></html>`);w.document.close()}

/** Une dispense qui couvre aujourd'hui. */
function dispenseEnCours(d) {
  const jour = new Date().toISOString().slice(0, 10);
  return d.start_date <= jour && d.end_date >= jour;
}

async function chargerTableauDeBordClasse(options = {}) {
  const id = dashboardClass?.row?.id;
  const owner = session?.user_id;
  const isCurrent = () => session?.user_id === owner && dashboardClass?.row?.id === id
    && (!options.isCurrent || options.isCurrent());
  if (!id) return;
  try {
    await demarrerModeHorsConnexion();
    if (!isCurrent()) return false;
    const toutesLesNotes=await (options.readRows || lireTable)('class_notes',`class_notes?deleted=eq.false&class_id=eq.${id}&select=*&order=created_at.desc`,{
      ou:r=>!r.deleted&&String(r.class_id)===String(id),trier:(a,b)=>String(b.created_at).localeCompare(String(a.created_at))
    });
    if (!isCurrent()) return false;
    suiviClasse=toutesLesNotes.map(decoderSuiviClasse).filter(Boolean);
    notesClasse=toutesLesNotes.filter(n=>!decoderSuiviClasse(n));
  }catch{if (!isCurrent()) return false; notesClasse=[];suiviClasse=[];}
  try {
    const documents = await (options.readRows || lireTable)("class_documents",
      `class_documents?deleted=eq.false&class_id=eq.${id}&select=*&order=created_at.desc`, {
        ou: d => !d.deleted && String(d.class_id) === String(id),
        trier: (a, b) => String(b.created_at || "").localeCompare(String(a.created_at || ""))
      });
    if (!isCurrent()) return false;
    const ids = documents.map(d => `"${d.id}"`).join(",");
    const idsDocuments = new Set(documents.map(d => String(d.id)));
    const returns = ids ? await (options.readRows || lireTable)("class_document_returns",
      `class_document_returns?deleted=eq.false&document_id=in.(${ids})&select=*`, {
        ou: r => !r.deleted && idsDocuments.has(String(r.document_id))
      }) : [];
    if (!isCurrent()) return false;
    documentsClasse = documents;
    rendusClasse = returns;
  } catch {
    if (!isCurrent()) return false;
    // Avant l'activation de la vague 5, le repli reseau peut echouer sans bloquer la classe.
    documentsClasse = []; rendusClasse = [];
  }
}

async function ajouterNoteClasse() {
  const texte = await ecDemanderTexte({ titre: "Nouvelle note", etiquette: "Note", multiligne: true });
  if (!texte || !texte.trim()) return;
  const maintenant = new Date().toISOString();
  const ligne = { id: crypto.randomUUID(), user_id: session.user_id, class_id: dashboardClass.row.id,
    content: texte.trim(), created_at: maintenant, updated_at: maintenant, deleted: false };
  try { await ecrireNoteClasse(ligne); }
  catch (e) { EpsDialog.alert(e.message); return; }
  notesClasse.unshift(ligne);
  renderClassDashboard();
}

async function supprimerNoteClasse(id) {
  if (!(await EpsDialog.confirm("Supprimer cette note ?"))) return;
  try {
    await ecrireNoteClasse({id,deleted:true,updated_at:new Date().toISOString()},true);
  } catch (e) { EpsDialog.alert(e.message); return; }
  notesClasse = notesClasse.filter(n => n.id !== id);
  renderClassDashboard();
}

async function ajouterDocumentClasse() {
  const titre = await ecDemanderTexte({ titre: "Nouveau document à rendre", etiquette: "Nom du document",
    indication: "Ex. Autorisation de sortie", bouton: "Créer le document" });
  if (!titre || !titre.trim()) return;
  const maintenant = new Date().toISOString();
  const ligne = { id: crypto.randomUUID(), user_id: session.user_id, class_id: dashboardClass.row.id,
    title: titre.trim(), created_at: maintenant, updated_at: maintenant, archived: false, deleted: false };
  try {
    await demarrerModeHorsConnexion();
    await enregistrerLigne("class_documents", ligne);
  }
  catch (e) { EpsDialog.alert(e.message); return; }
  documentsClasse.unshift(ligne);
  renderClassDashboard();
}

/** Modifie un document dans la copie locale puis le laisse partir par la file de synchronisation. */
async function modifierDocumentClasse(doc, changements) {
  await demarrerModeHorsConnexion();
  const original = { ...doc };
  const ligne = { ...doc, ...changements, updated_at: new Date().toISOString() };
  await enregistrerLigne("class_documents", ligne, original);
  Object.assign(doc, ligne);
  return doc;
}

/** La liste des eleves d'un document : on touche un nom pour marquer qu'il a rendu. */
function ouvrirDocumentClasse(documentId) {
  const doc = documentsClasse.find(d => d.id === documentId);
  if (!doc) return;
  const hote = hoteDetail();
  if (!hote) return;
  const rendu = eleveId => rendusClasse.find(r => r.document_id === documentId && r.student_id === eleveId && r.returned);
  hote.innerHTML = `
    <div class="card" style="margin-top:10px">
      <div class="top"><h3 style="margin:0">${planningText(doc.title)}</h3>
        <button class="secondary" id="fermerDetail" style="margin-top:0">Fermer</button></div>
      <div class="muted" style="margin-top:6px">Cliquez un élève pour marquer qu'il a rendu.</div>
      <div style="display:flex; flex-direction:column; gap:4px; margin-top:8px">${
        dashboardStudents.map(e => `<button type="button" class="secondary" data-rendu="${planningText(e.id)}"
          style="margin-top:0; text-align:left">${rendu(e.id) ? "☑" : "☐"}
          ${planningText(String(e.last_name || "").toUpperCase())} ${planningText(e.first_name || "")}</button>`).join("")}
      </div>
      <div class="document-actions">
        <button id="classerDocument">${doc.archived ? 'Restaurer dans les documents à rendre' : 'Archiver ce document'}</button>
        ${doc.archived ? '<button class="danger" id="supprimerDocument">Supprimer</button>' : ''}
      </div>
    </div>`;
  ouvrirDetailClasse();
  document.getElementById("fermerDetail").onclick = () => fermerDetailClasse();
  hote.querySelectorAll("[data-rendu]").forEach(b => b.onclick = async () => {
    b.disabled = true;
    await basculerRenduClasse(documentId, b.dataset.rendu);
    ouvrirDocumentClasse(documentId);
  });
  document.getElementById("classerDocument").onclick = () => basculerArchiveDocument(doc);
  document.getElementById("supprimerDocument")?.addEventListener("click", () => supprimerDocumentClasse(doc));
}

async function basculerArchiveDocument(doc) {
  const maintenant = new Date().toISOString();
  try {
    const archive = !doc.archived;
    await modifierDocumentClasse(doc, { archived: archive, archived_at: archive ? maintenant : null });
    fermerDetailClasse();renderClassDashboard();
  } catch(e) { EpsDialog.alert(e.message || "Archivage impossible. Exécutez schema_rattrapage_web.sql."); }
}

async function supprimerDocumentClasse(doc) {
  if (!(await EpsDialog.confirm(`Supprimer définitivement « ${doc.title} » ?`))) return;
  try {
    await demarrerModeHorsConnexion();
    await supprimerLigne("class_documents", doc.id);
    documentsClasse=documentsClasse.filter(d=>d.id!==doc.id);fermerDetailClasse();renderClassDashboard();
  } catch(e) { EpsDialog.alert(e.message); }
}

/**
 * Marque - ou demarque - qu'un eleve a rendu.
 *
 * Deux clics de suite ne doivent pas creer deux lignes : le compte des rendus serait faux. On
 * modifie donc la ligne existante plutot que d'en ajouter une.
 */
async function basculerRenduClasse(documentId, studentId) {
  const existante = rendusClasse.find(r => r.document_id === documentId && r.student_id === studentId);
  const maintenant = new Date().toISOString();
  try {
    await demarrerModeHorsConnexion();
    if (existante) {
      const valeur = !existante.returned;
      const original = { ...existante };
      const ligne = { ...existante, returned: valeur, returned_at: valeur ? maintenant : null, updated_at: maintenant };
      await enregistrerLigne("class_document_returns", ligne, original);
      Object.assign(existante, ligne);
    } else {
      const ligne = { id: crypto.randomUUID(), user_id: session.user_id, document_id: documentId,
        student_id: studentId, returned: true, returned_at: maintenant, updated_at: maintenant, deleted: false };
      await enregistrerLigne("class_document_returns", ligne);
      rendusClasse.push(ligne);
    }
  } catch (e) { EpsDialog.alert(e.message); }
}

/**
 * Le rappel des documents non rendus, en tete de l'ecran Cours.
 *
 * Une notification sonnerait a un moment ou la classe n'est pas la. Ce bandeau, lui, est sous les
 * yeux au moment ou l'on peut reclamer.
 */
function rappelDocumentsHtml() {
  if (!dashboardStudents.length) return "";
  const manquants = documentsClasse.filter(doc => !doc.archived).map(doc => {
    const rendus = rendusClasse.filter(r => r.document_id === doc.id && r.returned && !r.deleted).length;
    return { titre: doc.title, combien: dashboardStudents.length - rendus };
  }).filter(d => d.combien > 0);
  if (!manquants.length) return "";
  return `<div class="card" style="border-left:3px solid var(--danger); background:#FDEEED; margin-top:10px">${
    manquants.map(d => `<div><strong>${d.combien} élève(s) n'ont pas rendu</strong>
      <div class="muted">${planningText(d.titre)}</div></div>`).join("")}</div>`;
}
