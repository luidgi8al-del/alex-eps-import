/*
 * Onglet OUTILS : outils de terrain, tests EPS, VMA, savoir-nager, chronos.
 *
 * Sorti d'index.html. Script classique, comme les dix autres fichiers du site :
 * les fonctions restent accessibles depuis les autres fichiers sans rien exporter,
 * et ce fichier est charge avant le script principal qui s'en sert.
 */

// ---- Outils terrain : equivalents web des outils de l'application ----
let toolTimerId = null;
let toolElapsed = 0;
let toolStartedAt = 0;
let toolRunning = false;
// Panneau actif : la meme boite a outils sert dans l'onglet Outils et dans le mode cours
// en cours, ou elle s'ouvre par-dessus la seance sans quitter l'ecran.
let toolPanel = document.getElementById("toolPanel");

function stopToolTimer() {
  if (toolTimerId) clearInterval(toolTimerId);
  toolTimerId = null; toolRunning = false;
}
function formatToolTime(ms) {
  const cs = Math.floor(ms / 10), min = Math.floor(cs / 6000), sec = Math.floor(cs / 100) % 60;
  return `${String(min).padStart(2,"0")}:${String(sec).padStart(2,"0")}.${String(cs % 100).padStart(2,"0")}`;
}
function openTool(name, target, options = {}) {
  if (globalThis.EpsGlobalSearchTools?.canOpen?.(options.searchRequest) === false) {
    if (typeof alert === 'function') EpsDialog.alert('Un outil est en cours d’ouverture. Patientez quelques instants avant d’en ouvrir un autre.');
    return false;
  }
  globalThis.EpsToolSave?.reset();
  stopToolTimer();
  speedRunning = false;
  toolPanel = target || document.getElementById("toolPanel");
  toolPanel.__epsSearchOpenToken = options.searchRequest || null;
  document.getElementById("toolsWorkspace")?.setAttribute("hidden", "");
  toolPanel.style.display = "block";
  toolPanel.classList.add("modern-tool-panel");
  let rendered;
  if (name === "timers") rendered = renderTimersHub();
  if (name === "score") rendered = renderScoreboard();
  if (name === "measures") rendered = renderMeasures();
  if (name === "signals") rendered = renderSignals();
  if (name === "tests") rendered = renderEpsTests(options);
  if (name === "bac-eps") rendered = openBacEps();
  if (name === "bac-climb") rendered = renderBacClimbWeb().catch(e=>{if(options.isCurrent)throw e;EpsDialog.alert(e.message)});
  if (name === "teams") rendered = renderTeamsTool(options);
  if (name === "speed") rendered = renderSpeedTracker();
  if (name === "impacts") rendered = renderImpactMarker();
  if (name === "vma") rendered = renderVmaTest();
  if (name === "swim") rendered = renderSwimCertificate(options);
  if (name === "aptitudes") rendered = renderAptitudes();
  if (name === "multi-chrono") rendered = renderMultiChronoWeb();
  if (name === "tournament") rendered = renderTournamentWeb();
  if (name === "observer") rendered = renderObserverWeb();
  if (name === "volley-evaluation") rendered = renderTeamSportEvaluationWeb(null,'volley');
  if (name === "basket-evaluation") rendered = renderTeamSportEvaluationWeb(null,'basket');
  if (name === "rotations") rendered = renderRotationsWeb();
  if (name === "random") rendered = renderRandomWeb();
  if (name === "effort") rendered = renderEffortWeb();
  if (name === "acrosport") rendered = renderAcrosportWeb();
  if (name === "condition-fitness") rendered = renderConditionFitnessWeb();
  if (name === "swim-observation") rendered = renderSwimObservationWeb();
  if (name === "gym-observation") rendered = renderGymObservationWeb();
  if (name === "climb-observation") rendered = renderClimbObservationWeb();
  if (name === "climb-knot") { epsOpenTest=null; rendered = renderClimbTestWeb(null,"knot"); }
  if (name === "climb-test") { epsOpenTest=null; rendered = renderClimbTestWeb(); }
  toolPanel.scrollIntoView({behavior:"smooth", block:"start"});
  return rendered;
}
document.querySelectorAll("#tab-outils [data-tool]").forEach(button => button.addEventListener("click", () => openTool(button.dataset.tool)));

// ---- Selection classe / eleves partagee par les outils (miroir de ToolRoster) ----
// Chaque outil marche soit sur une classe reelle, soit en "usage libre" quand on veut
// juste le calculateur sans rattacher les resultats a des eleves.
const FREE_USE = "__libre__";
let toolClasses = [];
let toolStudents = [];
let toolClassId = FREE_USE;
let toolRosterOwner = null;

// Les outils servent sur la piste, pas au bureau : classes et eleves viennent de la copie locale.
async function loadToolClasses(options = {}) {
  const searchRenderCurrent = globalThis.EpsGlobalSearchTools?.captureRenderCheck?.();
  const owner = session?.user_id;
  if (toolRosterOwner !== owner) {
    toolClasses = []; toolStudents = [];
    if (toolRosterOwner !== null) toolClassId = FREE_USE;
    toolRosterOwner = owner;
  }
  const isCurrent = () => session?.user_id === owner && (!options.isCurrent || options.isCurrent());
  if (!isCurrent()) return false;
  if (toolClasses.length) return toolClasses;
  const rows = await (options.readRows || lireTable)("classes",
    "classes?deleted=eq.false&select=id,name,grade&order=name.asc",
    { trier: (a, b) => String(a.name || "").localeCompare(String(b.name || "")) });
  if (searchRenderCurrent && !searchRenderCurrent()) throw new Error('L’ouverture de cet outil a été interrompue.');
  if (!isCurrent()) return false;
  toolClasses = rows;
  return toolClasses;
}

async function loadToolStudents(classId, options = {}) {
  const searchRenderCurrent = globalThis.EpsGlobalSearchTools?.captureRenderCheck?.();
  const owner = session?.user_id;
  const isCurrent = () => session?.user_id === owner && (!options.isCurrent || options.isCurrent());
  if (!isCurrent()) return false;
  if (!classId || classId === FREE_USE) { toolStudents = []; return toolStudents; }
  const rows = await lireTable("students",
    `students?class_id=eq.${classId}&deleted=eq.false&select=id,first_name,last_name,sex&order=last_name.asc`,
    { ou: e => e.class_id === classId,
      trier: (a, b) => String(a.last_name || "").localeCompare(String(b.last_name || "")) });
  if (searchRenderCurrent && !searchRenderCurrent()) throw new Error('L’ouverture de cet outil a été interrompue.');
  if (!isCurrent()) return false;
  toolStudents = rows;
  if (typeof globalThis.elevesActifsPourSeance === "function") {
    toolStudents = globalThis.elevesActifsPourSeance(classId, toolStudents);
  }
  return toolStudents;
}

/**
 * Enregistre une seance de test et ses resultats.
 *
 * Un test se saisit sur la piste, souvent sans reseau. Chaque ligne part par la file d'attente :
 * elle est retenue ici et envoyee des que la connexion revient, plutot que perdue.
 *
 * La seance est ecrite avant ses resultats. L'ordre compte : un resultat qui arriverait seul
 * designerait une seance inexistante.
 */
async function enregistrerSeanceDeTest(seance, resultats) {
  await enregistrerLigne("eps_test_sessions", seance);
  for (const ligne of resultats) await enregistrerLigne("eps_test_results", ligne);
}

/** Redessine les tests quand une synchronisation ramene ceux d'un autre appareil. */
function rafraichirOutilsApresSynchro() {
  if (typeof drawEpsTests === "function" && document.getElementById("epsTestsPanel")) drawEpsTests();
}

function toolRosterHtml() {
  return `<div class="card" style="background:#F7FAFC">
    <label for="toolClass">Classe</label>
    <select id="toolClass">
      <option value="${FREE_USE}"${toolClassId === FREE_USE ? " selected" : ""}>Usage libre (sans classe)</option>
      ${toolClasses.map(c => `<option value="${c.id}"${c.id === toolClassId ? " selected" : ""}>${c.name}</option>`).join("")}
    </select>
    <div class="muted" style="margin-top:6px" id="toolRosterInfo"></div>
  </div>`;
}
function runningHeaderRosterHtml(){
  return `<div class="running-header-class"><label for="toolClass">Classe</label><select id="toolClass"><option value="${FREE_USE}" ${toolClassId===FREE_USE?'selected':''}>Usage libre (sans classe)</option>${toolClasses.map(c=>`<option value="${toolHistoryEscape(c.id)}" ${c.id===toolClassId?'selected':''}>${toolHistoryEscape(c.name)}</option>`).join('')}</select></div>`;
}

/** Branche le selecteur : `onChange` est rappele une fois les eleves charges. */
function bindToolRoster(onChange) {
  const select = document.getElementById("toolClass");
  if (!select) return;
  select.onchange = async () => {
    toolClassId = select.value;
    await loadToolStudents(toolClassId);
    if(toolClassId!==FREE_USE&&globalThis.EpsCompactTools)epsTestPeriod=await EpsCompactTools.periodForClass(toolClassId);
    return onChange();
  };
  const info = document.getElementById("toolRosterInfo");
  if (info) {
    const preparation = toolClassId !== FREE_USE && typeof globalThis.preparationSeancePourClasse === "function"
      ? globalThis.preparationSeancePourClasse(toolClassId) : null;
    info.textContent = toolClassId === FREE_USE
      ? "Usage libre · pensez à enregistrer le travail avant de quitter."
      : `${toolStudents.length} élève(s)${preparation ? " présents dans la séance" : ""} · utilisez Enregistrer pour conserver votre travail.`;
  }
}

const toolNumber = raw => {
  const n = parseFloat(String(raw).replace(",", "."));
  return isNaN(n) ? null : n;
};
const studentLabel = s => `${(s.last_name || "").toUpperCase()} ${s.first_name || ""}`.trim();
const onRealClass = () => toolClassId && toolClassId !== FREE_USE;

// ---- Tests EPS (miroir de EpsTestsScreen / TestAccordion) ----
// Deux familles de tests en accordeon. Sur une classe, chaque eleve a son champ et le
// resultat part dans le recapitulatif ; en usage libre, c'est un simple calculateur.

let epsTestPeriod = 1;
let epsOpenCategory = null;
let epsOpenTest = null;
let epsGenericSessionId = null;
let epsGenericSessionRecord = null;
let epsGenericResultRecords = {};
let epsGenericValues = {};
let epsGenericGroupCount = 1;
let epsGenericActiveGroup = 0;
let epsGenericSessions = [];
let epsGenericGroupAssignments = {};
let epsTestStarted = false;
// Notation en couleurs : la mesure se releve toujours (on chronometre), mais l'appreciation
// portee a cote peut etre une pastille plutot qu'un calcul. Aucun seuil n'est invente - c'est
// l'enseignant qui pose la couleur, comme en observation natation ou gymnastique.
let epsGenericMode = "note", epsGenericColors = {}, epsGenericModeChoisi = false, epsGenericModeClasse = null;
function resetGenericTestState(){epsGenericSessionId=null;epsGenericSessionRecord=null;epsGenericResultRecords={};epsGenericValues={};epsGenericGroupAssignments={};epsGenericGroupCount=1;epsGenericActiveGroup=0;epsGenericSessions=[];epsGenericColors={};epsGenericModeChoisi=false;epsGenericModeClasse=null}
const toolHistoryEscape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
function evaluationHistoryHtml(sessions,currentId,openAttribute,deleteAttribute,empty='Aucune séance enregistrée'){
  if(!sessions.length)return `<span class="muted">${toolHistoryEscape(empty)}</span>`;
  const chosen=sessions.find(row=>String(row.id)===String(currentId))||sessions[0],date=row=>{const value=new Date(row.created_at||row.updated_at);return Number.isNaN(value.getTime())?'Date non renseignée':value.toLocaleString('fr-FR')};
  return `<details class="running-history evaluation-history"><summary><b>${toolHistoryEscape(chosen.test_name||'Séance enregistrée')}</b><small>${date(chosen)} · ${currentId?'séance sélectionnée':'dernière séance'} · choisir une autre date</small></summary><div class="running-history-options">${sessions.map(row=>`<div class="running-session-card${String(row.id)===String(currentId)?' active':''}"><button ${openAttribute}="${toolHistoryEscape(row.id)}"><b>${toolHistoryEscape(row.test_name||'Séance enregistrée')}</b><small>${date(row)} · P${row.period_number}</small></button>${deleteAttribute?`<button class="danger" ${deleteAttribute}="${toolHistoryEscape(row.id)}">Supprimer</button>`:''}</div>`).join('')}</div></details>`;
}

async function renderEpsTests(options = {}) {
  const owner = session?.user_id;
  const isCurrent = () => session?.user_id === owner && (!options.isCurrent || options.isCurrent());
  await loadToolClasses({ isCurrent });
  if (!isCurrent()) return false;
  await loadToolStudents(toolClassId, { isCurrent });
  if (!isCurrent()) return false;
  return drawEpsTests();
}

function drawEpsTests() {
  if (epsOpenTest === 'ESCALADE') return renderClimbTestWeb();
  const cls = toolClasses.find(c => c.id === toolClassId);
  const periodCount = cls ? planningPeriodCount(cls.grade) : 5;
  // A reopened test keeps its original period, even after the school's period count changes.
  const periods = [];
  for (let p = 1; p <= periodCount; p++) periods.push(`<button class="periodChip${p === epsTestPeriod ? " active" : ""}" data-eps-period="${p}">P${p}</button>`);

  if (epsOpenTest) {
    const test = EpsTests.TESTS[epsOpenTest];
    const category = EpsTests.CATEGORIES.find(cat => cat.tests.includes(epsOpenTest));
    const compactRunning=true;
    toolPanel.innerHTML = toolHeader(test.label, compactRunning?(category?.name||'Tests EPS'):`${category?.name || "Tests EPS"}${cls ? ` · ${cls.name} · P${epsTestPeriod}` : " · utilisation libre"}`, compactRunning?runningHeaderRosterHtml():'')
      + `<main class="eps-test-fullscreen">
          ${compactRunning?'':`<section class="eps-test-context" ${epsTestStarted?'hidden':''}>${toolRosterHtml()}
            ${onRealClass() ? `<label>Période du test</label><div class="periodBar" style="display:flex">${periods.join("")}</div>` : ""}
          </section>`}
          ${epsTestStarted?(compactRunning?'':`<section class="field-tool-card field-tool-row"><b>${cls?.name||'Usage libre'} · P${epsTestPeriod}</b><button class="secondary" id="epsEditPreparation">Modifier la classe ou les groupes</button></section>`):onRealClass()&&test.special!=='running-series'?'<button id="epsBegin">Commencer le test</button>':''}
          <div class="ok" id="epsSaveMsg"></div><div id="epsTestBody"></div>
        </main>`;
    bindToolClose();
    bindToolRoster(async () => {
      epsTestStarted = false;
      resetGenericTestState();
      resetRunningSession();
      if(compactRunning&&onRealClass()){
        const grade=toolClasses.find(c=>c.id===toolClassId)?.grade;
        if(grade==='TERMINALE')try{await loadPeriodDates()}catch{/* Cached school dates remain usable offline. */}
        epsTestPeriod=ecPeriodeDuJour(grade);
      }
      drawEpsTests();
    });
    if(compactRunning){const selector=document.getElementById('toolClass'),change=selector.onchange;selector.onchange=async()=>{if(selector.value===toolClassId)return;if(Object.values(runningValues).some(times=>times.some(v=>String(v).trim()))&&!(await EpsDialog.confirm('Changer de classe ? Enregistrez vos temps avant de changer. Le brouillon reste conservé sur cet appareil.'))){selector.value=toolClassId;return}globalThis.EpsToolResume?.capture();await change()};}
    toolPanel.querySelectorAll("[data-eps-period]").forEach(b => b.onclick = () => {
      epsTestPeriod = Number(b.dataset.epsPeriod);
      epsTestStarted = false;
      resetGenericTestState();
      resetRunningSession();
      drawEpsTests();
    });
    const back = document.getElementById("closeToolBtn");
    if (back) back.onclick = () => { epsOpenTest = null; resetGenericTestState(); globalThis.returnFromPronoteTransfer?.(); drawEpsTests(); };
    document.getElementById('epsBegin')?.addEventListener('click',()=>{if(test.special==='stops'&&stopGroupEditing!=null)return EpsDialog.alert('Enregistrez ou annulez la modification du groupe avant de commencer.');epsTestStarted=true;drawEpsTests()});
    document.getElementById('epsEditPreparation')?.addEventListener('click',()=>{epsTestStarted=false;drawEpsTests()});
    return drawEpsTestBody(epsOpenTest);
  }

  const categories = EpsTests.CATEGORIES.map(cat => {
    const tests = cat.tests.map(key => {
      const test = EpsTests.TESTS[key];
      const favorite = typeof isToolFavorite === "function" && isToolFavorite(`eps-test:${key}`);
      return `<article class="eps-modern-test-card" data-eps-test="${key}">
        <div class="eps-modern-test-icon">${epsTestCardIcon(key)}</div>
        <div class="eps-modern-test-copy"><strong>${test.label}</strong><small>${test.protocol || cat.subtitle}</small></div>
        <button class="eps-test-favorite ${favorite ? "active" : ""}" data-eps-favorite="${key}" aria-label="${favorite ? "Retirer des favoris" : "Ajouter aux favoris"}">${favorite ? "★" : "☆"}</button>
        <span class="eps-modern-test-open">›</span>
      </article>`;
    }).join("");
    return `<section class="eps-modern-category" style="--eps-category-color:${cat.color}">
      <header><div><strong>${cat.name}</strong><small>${cat.subtitle}</small></div><span>${cat.tests.length} test${cat.tests.length > 1 ? "s" : ""}</span></header>
      <div class="eps-modern-test-grid">${tests}</div>
    </section>`;
  }).join("");

  toolPanel.innerHTML = toolHeader("Tests EPS", "Calculs, groupes et protocoles terrain")
    + `<main class="eps-tests-setup">${toolRosterHtml()}
      ${onRealClass() ? `<label>Période du test</label><div class="periodBar" style="display:flex">${periods.join("")}</div>` : ""}
      <div class="eps-modern-categories">${categories}</div>
      <div class="muted eps-tests-note">Les résultats sont des repères pédagogiques et restent modifiables après enregistrement.</div>
    </main>`;

  bindToolClose();
  bindToolRoster(drawEpsTests);
  toolPanel.querySelectorAll("[data-eps-period]").forEach(b => b.onclick = () => { epsTestPeriod = Number(b.dataset.epsPeriod); drawEpsTests(); });
  toolPanel.querySelectorAll("[data-eps-test]").forEach(b => b.onclick = e => { if (e.target.closest("[data-eps-favorite]")) return; resetGenericTestState(); epsOpenTest = b.dataset.epsTest;epsTestStarted=false; drawEpsTests(); toolPanel.scrollIntoView({block:"start"}); });
  toolPanel.querySelectorAll("[data-eps-favorite]").forEach(b => b.onclick = e => { e.stopPropagation(); if (typeof toggleToolFavorite === "function") toggleToolFavorite(`eps-test:${b.dataset.epsFavorite}`); drawEpsTests(); });
}

function epsTestCardIcon(key) {
  if (key.includes("500") || key.includes("sprint") || key.includes("vma") || key.includes("course")) return "🏃";
  if (key.includes("saut") || key.includes("pentabond")) return "↗";
  if (key.includes("lancer")) return "🥏";
  if (key.includes("nat") || key.includes("nage")) return "🏊";
  if (key.includes("force") || key.includes("traction") || key.includes("pompe")) return "💪";
  return "📋";
}

async function drawEpsTestBody(key) {
  const host = document.getElementById("epsTestBody");
  if (!host) return;
  const test = EpsTests.TESTS[key];
  if (test.special === "stops") return drawStopCourseTest(test);
  if (test.special === "running-series") return drawRunningSeriesTest(test);

  if (!onRealClass()) {
    // Usage libre : soit deux temps a comparer (haies, relais), soit une seule valeur.
    if (test.dual) {
      host.innerHTML = `<div class="muted">${test.protocol}</div>
        <label>${test.dual.firstLabel}</label><input type="text" inputmode="decimal" id="epsDualA">
        <label>${test.dual.secondLabel}</label><input type="text" inputmode="decimal" id="epsDualB">
        <div class="ok" id="epsDualOut"></div>`;
      const recompute = () => {
        const a = toolNumber(document.getElementById("epsDualA").value);
        const b = toolNumber(document.getElementById("epsDualB").value);
        document.getElementById("epsDualOut").textContent =
          (a != null && b != null && a > 0 && b > 0) ? test.dual.result(a, b) : "";
      };
      host.querySelectorAll("input").forEach(i => i.oninput = recompute);
      return;
    }
    host.innerHTML = `<div class="muted">${test.protocol}</div>
      <label>${test.fieldLabel}</label><input type="text" inputmode="decimal" id="epsFree">
      <div class="ok" id="epsFreeOut"></div>`;
    document.getElementById("epsFree").oninput = e => {
      const v = toolNumber(e.target.value);
      document.getElementById("epsFreeOut").textContent = v == null ? "" : (test.freeText(v) || "");
    };
    return;
  }

  epsGenericSessions = await lireTable("eps_test_sessions",
    `eps_test_sessions?class_id=eq.${toolClassId}&period_number=eq.${epsTestPeriod}&test_name=eq.${encodeURIComponent(test.label)}&deleted=eq.false&select=*&order=created_at.desc`,
    {ou:r=>String(r.class_id)===String(toolClassId)&&+r.period_number===+epsTestPeriod&&r.test_name===test.label&&!r.deleted,trier:(a,b)=>(b.created_at||0)-(a.created_at||0)});
  const groupOf=s=>Number(epsGenericGroupAssignments[s.id])||0;
  const displayed=epsGenericActiveGroup>0?toolStudents.filter(s=>groupOf(s)===epsGenericActiveGroup):toolStudents;
  const groupTabs=`<div class="running-group-tabs"><button class="${epsGenericActiveGroup===0?'':'secondary'}" data-generic-group="0">Tous · ordre alphabétique</button>${Array.from({length:epsGenericGroupCount},(_,i)=>`<button class="${epsGenericActiveGroup===i+1?'':'secondary'}" data-generic-group="${i+1}">Groupe ${i+1}</button>`).join('')}${!epsTestStarted?`<label>Groupes<select id="genericGroupCount">${[1,2,3,4,5,6,7,8].map(n=>`<option value="${n}" ${n===epsGenericGroupCount?'selected':''}>${n===1?'Sans groupe':n+' groupes'}</option>`).join('')}</select></label>`:''}</div>`;
  const preparationGroups=!epsTestStarted&&epsGenericGroupCount>1?`<section class="field-tool-card"><h3>Composition des groupes</h3><div class="fitness-table-wrap">${toolStudents.map(s=>`<label class="field-tool-row"><span>${studentLabel(s)}</span><select data-generic-student-group="${s.id}">${Array.from({length:epsGenericGroupCount},(_,i)=>`<option value="${i+1}" ${groupOf(s)===i+1?'selected':''}>Groupe ${i+1}</option>`).join('')}</select></label>`).join('')}</div></section>`:'';
  const sessions=evaluationHistoryHtml(epsGenericSessions,epsGenericSessionId,'data-generic-session','data-delete-generic-session','Aucun test enregistré');
  // Couleur d'office en 6e, comme partout ailleurs, tant que l'enseignant n'a pas choisi.
  if(!epsGenericSessionId&&!epsGenericModeChoisi&&epsGenericModeClasse!==toolClassId){epsGenericMode=socleModeParDefaut(toolClassId);epsGenericModeClasse=toolClassId}
  // Tableau du socle : les noms restent en vue pendant que les colonnes defilent.
  const colonnes=[{titre:test.inputLabel,aide:"Mesure relevée"}];
  const lignes=displayed.map(s=>({eleve:s,
    sousTitre:epsGenericGroupCount>1?`Groupe ${groupOf(s)}`:"",
    cellules:[`<input type="text" inputmode="decimal" data-eps-input="${s.id}" value="${epsGenericValues[s.id]??''}">`],
    total:epsGenericMode==="couleur"
      ? socleCouleurCelluleHtml(epsGenericColors[s.id],`data-eps-couleur="${s.id}"`)
      : `<span data-eps-out="${s.id}">—</span>`}));
  host.innerHTML = `<details class="test-protocol"><summary>Protocole du test</summary><p>${test.protocol}</p></details>
    <div class="field-tool-row">${socleSelecteurModeHtml(epsGenericMode,"epsGenericMode")}</div>${groupTabs}${preparationGroups}
    <div class="modern-test-summary"><b>${toolStudents.length}</b><span>élèves · saisie partielle autorisée · P${epsTestPeriod}</span></div>
    <div class="fitness-web" ${epsTestStarted?'':'hidden'}>${socleTableauHtml(colonnes,lignes,epsGenericMode==="couleur"?"Appréciation":"Résultat")}</div>
    <div class="tool-savebar evaluation-actionbar" ${epsTestStarted?'':'hidden'}><button id="epsSaveBtn">💾 Enregistrer</button><button class="secondary" id="epsNewBtn">＋ Nouvelle saisie</button><button class="secondary" id="epsResumeBtn">↻ Retrouver</button><button class="secondary" id="epsExportBtn">▦ Exporter</button></div>
    <div class="tool-dangerbar" ${epsTestStarted?'':'hidden'}><button class="danger" id="epsResetBtn">↺ Réinitialiser les résultats</button></div>
    <section class="field-tool-card evaluation-history-card"><h3>Tests enregistrés</h3>${sessions}</section>`;

  const refresh = () => {
    let ready = 0;
    host.querySelectorAll("[data-eps-input]").forEach(input => {
      const v = toolNumber(input.value);
      const out = host.querySelector(`[data-eps-out="${input.dataset.epsInput}"]`);
      if (v == null) { if (out) out.textContent = "—"; return; }
      const r = test.compute(v);
      if (out) out.textContent = `${EpsTests.fr(r.value, 1)} ${r.unit}`;
      ready++;
    });
    document.getElementById("epsSaveBtn").disabled = ready === 0;
  };
  host.querySelectorAll("[data-eps-input]").forEach(i => i.oninput = () => { epsGenericValues[i.dataset.epsInput]=i.value;refresh(); });
  refresh();
  document.getElementById("epsSaveBtn").disabled=false;
  document.getElementById("epsSaveBtn").onclick = () => saveEpsTest(key,false);
  document.getElementById('epsNewBtn').onclick=async()=>{if(!(await EpsDialog.confirm('Commencer une nouvelle saisie ? Enregistrez auparavant les résultats à conserver.')))return;epsGenericSessionId=null;epsGenericSessionRecord=null;epsGenericResultRecords={};epsGenericValues={};epsGenericColors={};await drawEpsTestBody(key)};
  document.getElementById('epsResumeBtn').onclick=()=>{const history=host.querySelector('.evaluation-history');if(history){history.open=true;history.scrollIntoView({behavior:'smooth',block:'nearest'})}};
  document.getElementById('epsExportBtn').onclick=()=>{const groups=globalThis.EpsCommonGroups?.read('eps'),groupName=id=>groups?.groups.find(g=>String(g.id)===String(groups.assignments[id]))?.name||'';EpsToolWorkflow.csv(`${test.label}-resultats.csv`,[['Élève','Groupe','Mesure','Résultat'],...toolStudents.map(student=>{const value=toolNumber(epsGenericValues[student.id]);const result=value==null?'':test.compute(value);return [studentLabel(student),groupName(student.id),epsGenericValues[student.id]??'',result?`${EpsTests.fr(result.value,1)} ${result.unit}`:'']})])};
  if(document.getElementById("genericGroupCount"))document.getElementById("genericGroupCount").onchange=e=>{epsGenericGroupCount=+e.target.value;epsGenericActiveGroup=0;drawEpsTestBody(key)};
  host.querySelectorAll("[data-generic-student-group]").forEach(select=>select.onchange=()=>{epsGenericGroupAssignments[select.dataset.genericStudentGroup]=+select.value;drawEpsTestBody(key)});
  host.querySelectorAll("[data-generic-group]").forEach(b=>b.onclick=()=>{epsGenericActiveGroup=+b.dataset.genericGroup;drawEpsTestBody(key)});
  // La pastille passe au niveau suivant a chaque appui, puis revient au vide : c'est le meme
  // geste qu'en observation natation, pour ne pas avoir a reapprendre.
  host.querySelectorAll("[data-eps-couleur]").forEach(b=>b.onclick=()=>{const id=b.dataset.epsCouleur;epsGenericColors[id]=socleCouleurSuivante(epsGenericColors[id]);drawEpsTestBody(key)});
  document.getElementById("epsGenericMode").onchange=e=>{epsGenericMode=e.target.value;epsGenericModeChoisi=true;drawEpsTestBody(key)};
  document.getElementById('epsResetBtn').onclick=async()=>{if(!(await EpsDialog.confirm('Effacer les résultats ? Les groupes et les tests enregistrés sont conservés.')))return;const previous=structuredClone({id:epsGenericSessionId,record:epsGenericSessionRecord,records:epsGenericResultRecords,values:epsGenericValues,colors:epsGenericColors});epsGenericSessionId=null;epsGenericSessionRecord=null;epsGenericResultRecords={};epsGenericValues={};epsGenericColors={};await drawEpsTestBody(key);EpsToolWorkflow.offerUndo(async()=>{epsGenericSessionId=previous.id;epsGenericSessionRecord=previous.record;epsGenericResultRecords=previous.records;epsGenericValues=previous.values;epsGenericColors=previous.colors;await drawEpsTestBody(key)})};
  host.querySelectorAll("[data-generic-session]").forEach(b=>b.onclick=()=>openGenericTestSession(b.dataset.genericSession,key));
  host.querySelectorAll("[data-delete-generic-session]").forEach(b=>b.onclick=()=>deleteGenericTestSession(b.dataset.deleteGenericSession,key));
}

const stopCourseCounts = {};
let stopSessionId=null,stopSessionRecord=null,stopResultRecords={},stopSessions=[],stopGroupCount=0,stopActiveGroup=0,stopGroupAssignments={};
// Deux facons de traduire les arrets : une note qui part du bareme choisi (sur 20, 15, 10 ou 5),
// ou quatre bandes de couleur (Vert +, Vert, Orange, Rouge). Le nombre d'arrets par palier et les
// points retires a chaque palier sont reglables. Le reglage est memorise par seance (dans
// input_unit de chaque resultat), pour qu'une reouverture le retrouve ; une seance enregistree
// avant ce reglage se relit sur 20 avec 0,5 point par palier, comme elle avait ete notee.
const STOP_BANDS=["Vert +","Vert","Orange","Rouge"];
const STOP_BAND_COLORS={"Vert +":"#0e9f5f","Vert":"#4caf50","Orange":"#f39c12","Rouge":"#e74c3c"};
const STOP_SURS=[20,15,10,5];
let stopMode="note",stopSeuil=2,stopSur=20,stopRetrait=0.5,stopAutoAppliedFor=null;
function stopPalier(n){return Math.floor(n/Math.max(1,stopSeuil))}
function stopNote(n){return Math.max(0,Math.round((stopSur-stopPalier(n)*stopRetrait)*100)/100)}
function stopNoteTexte(n){const v=stopNote(n);return EpsTests.fr(v,Number.isInteger(Math.round(v*100)/10)?1:2)}
function stopBande(n){return STOP_BANDS[Math.min(STOP_BANDS.length-1,stopPalier(n))]}
function stopBadge(n){return stopMode==="couleur"?`<strong style="color:${STOP_BAND_COLORS[stopBande(n)]}">${stopBande(n)}</strong>`:`<strong>${stopNoteTexte(n)} / ${stopSur}</strong>`}
function stopModeSelectorHtml(){const choix=stopMode==="couleur"?"couleur":String(stopSur);return `<div class="field-tool-row"><label>Notation<select id="stopMode">${STOP_SURS.map(s=>`<option value="${s}"${choix===String(s)?" selected":""}>Sur ${s}</option>`).join('')}<option value="couleur"${choix==="couleur"?" selected":""}>Couleur (Vert + · Vert · Orange · Rouge)</option></select></label><label>Arrêts par palier<input id="stopSeuil" type="number" min="1" value="${stopSeuil}"></label>${stopMode==="couleur"?"":`<label>Points retirés par palier<input id="stopRetrait" type="number" min="0.25" max="${stopSur}" step="0.25" value="${stopRetrait}"></label>`}</div>`}
/** Lit les trois reglages affiches ; une saisie vide ou nulle garde la valeur precedente. */
function stopLireReglages(){const m=document.getElementById('stopMode')?.value;if(m==='couleur')stopMode='couleur';else if(m){stopMode='note';stopSur=STOP_SURS.includes(+m)?+m:20}const s=document.getElementById('stopSeuil');if(s)stopSeuil=Math.max(1,Math.round(+s.value)||1);const r=document.getElementById('stopRetrait');if(r){const v=+String(r.value).replace(',','.');if(v>0)stopRetrait=Math.round(v*100)/100}stopRetrait=Math.min(stopRetrait,stopSur)}
let stopGroupEditing=null, stopGroupSelection=new Set();
// Pendant la course, les eleves s'affichent en Grille (une case par eleve, rose pour une fille,
// bleue pour un garcon : prenom + initiale du nom, toucher = +1 arret) ou en Liste (les lignes d'avant) ; le choix est garde sur cet appareil.
// "Agrandir" fait occuper tout l'ecran a la grille, dimensionnee pour que la classe y tienne ;
// "Annuler" defait les derniers arrets saisis, dans l'ordre inverse.
let stopPlein=false,stopHistorique=[],stopVue=(()=>{try{return localStorage.getItem('eps_stop_vue')==='liste'?'liste':'grille'}catch{return 'grille'}})();
function stopNomCourt(s){const p=String(s.first_name||'').trim(),n=String(s.last_name||'').trim();return p?(n?`${p} ${n[0].toUpperCase()}.`:p):studentLabel(s)}
/** Fille ou garcon, quel que soit l'ecrit (FILLE/GARCON des classes, F/M de l'AS) ; vide sinon. */
function stopSexe(s){const v=String(s?.sex||'').trim().toUpperCase();return v.startsWith('F')?'fille':(v.startsWith('G')||v.startsWith('H')||v==='M')?'garcon':''}
function stopClasseSexe(s){const x=stopSexe(s);return x?' stop-'+x:''}
/** La case dit fille (rose) ou garcon (bleu) et ne change pas avec la note, ecrite dans la case. */
function stopTeinteSexe(s){return {fille:'#c2185b',garcon:'#1565c0'}[stopSexe(s)]||'#8da8ba'}
function stopRappel(){const p=`${stopSeuil} arrêt${stopSeuil>1?'s':''} par palier`,legende=toolStudents.some(s=>stopSexe(s))?' · <span class="stop-legende"><i class="stop-fille"></i>Filles <i class="stop-garcon"></i>Garçons</span>':'';return (stopMode==='couleur'?`Couleur · ${p}`:`Sur ${stopSur} · ${p} · −${String(stopRetrait).replace('.',',')} pt`)+legende}
function stopBarreHtml(){const vue=(v,l)=>`<button type="button" class="${stopVue===v?'':'secondary'}" data-stop-vue="${v}" aria-pressed="${stopVue===v}">${l}</button>`;return `<div class="stop-grille-barre"><span class="stop-vue" role="group" aria-label="Affichage des élèves">${vue('grille','Grille')}${vue('liste','Liste')}</span><span class="stop-rappel">${stopRappel()}</span><button type="button" class="secondary" id="stopAnnuler">↶ Annuler le dernier arrêt</button>${stopVue==='grille'?`<button type="button" class="secondary" id="stopAgrandir">${stopPlein?'⤡ Réduire':'⤢ Agrandir'}</button>`:''}</div>`}
/** En plein ecran, choisit le nombre de colonnes qui donne les plus grandes cases sans defilement. */
function stopAjusterGrille(){
  const grille=document.querySelector('.stop-course .stop-grille');if(!grille)return;
  if(!stopPlein){grille.style.gridTemplateColumns='';grille.style.gridAutoRows='';grille.style.removeProperty('--tuile-h');return}
  const n=grille.querySelectorAll('.stop-tile').length;if(!n)return;
  const gap=8,W=grille.clientWidth,H=Math.max(120,innerHeight-grille.getBoundingClientRect().top-12);
  let colonnes=1,taille=0;
  for(let c=1;c<=n;c++){const w=(W-gap*(c-1))/c;if(c>1&&w<105)break;const rangs=Math.ceil(n/c),h=(H-gap*(rangs-1))/rangs,t=Math.min(w,h*1.5);if(t>taille){taille=t;colonnes=c}}
  const rangs=Math.ceil(n/colonnes),h=Math.max(84,Math.floor((H-gap*(rangs-1))/rangs));
  grille.style.gridTemplateColumns=`repeat(${colonnes},minmax(0,1fr))`;grille.style.gridAutoRows=`${h}px`;grille.style.setProperty('--tuile-h',h+'px');
}
function stopBasculerPlein(plein){
  stopPlein=plein;document.querySelector('.stop-course')?.classList.toggle('stop-plein',plein);
  const b=document.getElementById('stopAgrandir');if(b){b.textContent=plein?'⤡ Réduire':'⤢ Agrandir'}
  stopAjusterGrille();
}
addEventListener('keydown',e=>{if(e.key==='Escape'&&stopPlein&&document.querySelector('.stop-course.stop-plein'))stopBasculerPlein(false)});
addEventListener('resize',()=>{if(stopPlein)stopAjusterGrille()});
const stopEscape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const stopGroupOf=s=>Number(stopGroupAssignments[s.id]??0);
async function drawStopCourseTest(test) {
  const host=document.getElementById('epsTestBody');if(!host)return;
  stopPlein=false;
  if(!onRealClass()){
    // Le champ "Points retires" apparait ou disparait avec la notation : on redessine en gardant le nombre saisi.
    const libre=Math.max(0,+document.getElementById('stopFree')?.value||0);
    host.innerHTML=`<div class="muted">${test.protocol}</div>${stopModeSelectorHtml()}<label>Nombre d’arrêts</label><input id="stopFree" type="number" min="0" value="${libre}"><div class="ok" id="stopFreeOut">${stopBadge(libre)}</div>`;
    const input=document.getElementById('stopFree');
    host.querySelectorAll('#stopMode,#stopSeuil,#stopRetrait').forEach(c=>c.onchange=()=>{stopLireReglages();setTimeout(()=>drawStopCourseTest(test))});
    input.oninput=()=>{document.getElementById('stopFreeOut').innerHTML=stopBadge(Math.max(0,+input.value||0))};return;
  }
  if(!stopSessionId&&stopAutoAppliedFor!==toolClassId){stopMode=toolClasses.find(c=>String(c.id)===String(toolClassId))?.grade==='SIXIEME'?'couleur':'note';stopAutoAppliedFor=toolClassId;}
  stopSessions=await lireTable('eps_test_sessions',`eps_test_sessions?class_id=eq.${toolClassId}&period_number=eq.${epsTestPeriod}&test_name=eq.${encodeURIComponent(test.label)}&deleted=eq.false&select=*&order=created_at.desc`,{ou:r=>String(r.class_id)===String(toolClassId)&&+r.period_number===+epsTestPeriod&&r.test_name===test.label&&!r.deleted,trier:(a,b)=>(b.created_at||0)-(a.created_at||0)});
  paintStopCourseTest(test);
}
function paintStopCourseTest(test){
  const host=document.getElementById('epsTestBody');if(!host)return;
  const history=evaluationHistoryHtml(stopSessions,stopSessionId,'data-stop-session','data-stop-delete','Aucun test enregistré');
  const visible=stopActiveGroup?toolStudents.filter(s=>stopGroupOf(s)===stopActiveGroup):toolStudents;
  const groupTabs=Array.from({length:stopGroupCount},(_,i)=>`<button class="${stopActiveGroup===i+1?'':'secondary'}" data-stop-group="${i+1}">Groupe ${i+1} · ${toolStudents.filter(s=>stopGroupOf(s)===i+1).length}</button>`).join('');
  const builder=stopGroupEditing==null?'':`<section class="stop-group-editor"><h3>${stopGroupEditing>stopGroupCount?'Créer':'Modifier'} le groupe ${stopGroupEditing}</h3><p>Touchez le nom d’un élève pour le sélectionner. Ceux des autres groupes restent à leur place.</p><div class="stop-group-students">${toolStudents.filter(s=>!stopGroupOf(s)||stopGroupOf(s)===stopGroupEditing).map(s=>{const id=stopEscape(s.id),selected=stopGroupSelection.has(String(s.id));return `<button type="button" class="stop-group-student${selected?' selected':''}" data-stop-pick-row="${id}" aria-pressed="${selected}"><span class="stop-group-check" aria-hidden="true">${selected?'✓':''}</span><span>${stopEscape(studentLabel(s))}</span></button>`}).join('')}</div><div class="stop-group-actions"><button id="stopApplyGroup" ${stopGroupSelection.size?'':'disabled'}>Enregistrer le groupe</button><button class="secondary" id="stopCancelGroup">Annuler</button>${stopGroupEditing<=stopGroupCount?'<button class="danger" id="stopDeleteGroup">Supprimer ce groupe</button>':''}</div></section>`;
  const lignes=visible.map(s=>{const id=stopEscape(s.id),n=stopCourseCounts[s.id]||0;return `<article class="stop-pupil${stopClasseSexe(s)}" data-stop-card="${id}"><button class="stop-pupil-name" data-stop-student="${id}" aria-label="Ajouter un arrêt pour ${stopEscape(studentLabel(s))}"><strong>${stopEscape(studentLabel(s))}</strong><small>${stopGroupOf(s)?'Groupe '+stopGroupOf(s):'Sans groupe'} · toucher pour +1</small></button><div class="stop-pupil-results"><div class="stop-counter"><button class="secondary" data-stop-moins="${id}" aria-label="Retirer un arrêt" ${n?'':'disabled'}>−1</button><span><b data-stop-count="${id}">${n}</b><small>arrêt(s)</small></span><button data-stop-student="${id}" aria-label="Ajouter un arrêt">+1</button></div><div class="stop-score"><small>${stopMode==='couleur'?'Appréciation':'Note'}</small><span data-stop-score="${id}" aria-live="polite">${stopBadge(n)}</span></div></div></article>`}).join('');
  const tuiles=visible.map(s=>{const id=stopEscape(s.id),n=stopCourseCounts[s.id]||0,nom=stopEscape(studentLabel(s));return `<article class="stop-tile${stopClasseSexe(s)}" data-stop-card="${id}" style="--teinte:${stopTeinteSexe(s)}"><button type="button" class="stop-tile-plus" data-stop-student="${id}" aria-label="Ajouter un arrêt pour ${nom}"><span class="stop-tile-nom">${stopEscape(stopNomCourt(s))}</span><b class="stop-tile-n" data-stop-count="${id}">${n}</b><span class="stop-tile-score" data-stop-score="${id}" aria-live="polite">${stopBadge(n)}</span></button><button type="button" class="secondary stop-tile-moins" data-stop-moins="${id}" aria-label="Retirer un arrêt à ${nom}" ${n?'':'disabled'}>−</button></article>`}).join('');
  const cards=stopVue==='grille'?tuiles:lignes;
  const groupControls=`<div class="stop-group-actions" style="${epsTestStarted?'display:none':''}"><button id="stopCreateGroup">＋ Groupe libre</button>${stopActiveGroup?'<button id="stopEditGroup" class="secondary">Modifier ce groupe</button>':''}<label>Répartition automatique<select id="stopGroupCount"><option value="">Choisir…</option>${[1,2,3,4,5,6,7,8].map(n=>`<option value="${n}">${n} groupe(s)</option>`).join('')}</select></label></div><div class="stop-group-tabs"><button class="${stopActiveGroup?'secondary':''}" data-stop-group="0">Tous · ${toolStudents.length}</button>${groupTabs}</div>`;
  const evaluation=`${groupControls}<div style="${epsTestStarted?'':'display:none'}">${stopBarreHtml()}<div class="stop-pupils${stopVue==='grille'?' stop-grille':''}">${cards||'<p class="muted">Aucun élève dans ce groupe.</p>'}</div><div class="tool-savebar evaluation-actionbar"><button id="stopSave">💾 Enregistrer</button><button id="stopNew" class="secondary">＋ Nouvelle saisie</button><button id="stopResume" class="secondary">↻ Retrouver</button><button id="stopExport" class="secondary">▦ Exporter</button></div><div class="tool-dangerbar"><button id="stopReset" class="danger">↺ Réinitialiser les résultats</button></div><p id="stopMessage" role="status"></p><section class="field-tool-card evaluation-history-card"><h3>Tests enregistrés</h3>${history}</section></div>`;
  host.innerHTML=`<section class="stop-course${stopPlein?' stop-plein':''}"><details class="test-protocol"><summary>Protocole</summary><p>${test.protocol}</p></details>${stopModeSelectorHtml()}${stopGroupEditing==null?evaluation:builder}</section>`;
  // Redessin differe : un champ modifie puis quitte par un clic declenche "change" pendant son
  // propre retrait de la page, et un redessin immediat a ce moment-la est refuse par le navigateur.
  stopAjusterGrille();
  host.querySelectorAll('#stopMode,#stopSeuil,#stopRetrait').forEach(c=>c.onchange=()=>{stopLireReglages();setTimeout(()=>paintStopCourseTest(test))});
  // Update in place: no network request, lost scroll position or missed rapid taps.
  const update=(id,delta,annulation=false)=>{const avant=stopCourseCounts[id]||0,n=stopCourseCounts[id]=Math.max(0,avant+delta);if(n!==avant&&!annulation)stopHistorique.push([id,n-avant]);host.querySelectorAll('[data-stop-card]').forEach(card=>{if(card.dataset.stopCard===id){card.querySelector('[data-stop-count]').textContent=n;card.querySelector('[data-stop-score]').innerHTML=stopBadge(n);card.querySelector('[data-stop-moins]').disabled=!n;}})};
  document.getElementById('stopAnnuler')?.addEventListener('click',()=>{const h=stopHistorique.pop();if(h)update(h[0],-h[1],true)});
  document.getElementById('stopAgrandir')?.addEventListener('click',()=>stopBasculerPlein(!stopPlein));
  host.querySelectorAll('[data-stop-vue]').forEach(b=>b.onclick=()=>{stopVue=b.dataset.stopVue;try{localStorage.setItem('eps_stop_vue',stopVue)}catch{}if(stopVue!=='grille')stopPlein=false;paintStopCourseTest(test)});
  host.querySelectorAll('[data-stop-student]').forEach(b=>b.onclick=()=>update(b.dataset.stopStudent,1));
  host.querySelectorAll('[data-stop-moins]').forEach(b=>b.onclick=()=>update(b.dataset.stopMoins,-1));
  host.querySelectorAll('[data-stop-group]').forEach(b=>b.onclick=()=>{stopActiveGroup=+b.dataset.stopGroup;stopGroupEditing=null;paintStopCourseTest(test)});
  document.getElementById('stopCreateGroup')?.addEventListener('click',()=>{stopGroupEditing=stopGroupCount+1;stopGroupSelection=new Set();paintStopCourseTest(test)});
  const edit=document.getElementById('stopEditGroup');if(edit)edit.onclick=()=>{stopGroupEditing=stopActiveGroup;stopGroupSelection=new Set(toolStudents.filter(s=>stopGroupOf(s)===stopActiveGroup).map(s=>String(s.id)));paintStopCourseTest(test)};
  const rememberGroups=()=>{const old=structuredClone({count:stopGroupCount,assignments:stopGroupAssignments});return ()=>{stopGroupCount=old.count;stopGroupAssignments=old.assignments;stopActiveGroup=0;stopGroupEditing=null;paintStopCourseTest(test)}};
  if(document.getElementById('stopGroupCount'))document.getElementById('stopGroupCount').onchange=async e=>{const count=+e.target.value;if(!count)return;if(stopGroupCount&&!(await EpsDialog.confirm('Remplacer la composition des groupes par une répartition automatique ? Les résultats sont conservés.'))){e.target.value='';return;}const undo=rememberGroups();stopGroupCount=count;stopGroupAssignments=Object.fromEntries(toolStudents.map((s,i)=>[s.id,i%count+1]));stopActiveGroup=1;stopGroupEditing=null;paintStopCourseTest(test);EpsToolWorkflow.offerUndo(undo)};
  if(stopGroupEditing!=null){
    host.querySelectorAll('[data-stop-pick-row]').forEach(row=>row.onclick=()=>{const id=row.dataset.stopPickRow;if(stopGroupSelection.has(id))stopGroupSelection.delete(id);else stopGroupSelection.add(id);row.classList.toggle('selected',stopGroupSelection.has(id));row.setAttribute('aria-pressed',String(stopGroupSelection.has(id)));row.querySelector('.stop-group-check').textContent=stopGroupSelection.has(id)?'✓':'';document.getElementById('stopApplyGroup').disabled=!stopGroupSelection.size;});
    document.getElementById('stopCancelGroup').onclick=()=>{stopGroupEditing=null;paintStopCourseTest(test)};
    document.getElementById('stopApplyGroup').onclick=()=>{if(!stopGroupSelection.size)return;const undo=rememberGroups(),g=stopGroupEditing;Object.keys(stopGroupAssignments).forEach(id=>{if(stopGroupAssignments[id]===g)stopGroupAssignments[id]=0});stopGroupSelection.forEach(id=>stopGroupAssignments[id]=g);stopGroupCount=Math.max(stopGroupCount,g);stopActiveGroup=g;stopGroupEditing=null;paintStopCourseTest(test);EpsToolWorkflow.offerUndo(undo)};
    const del=document.getElementById('stopDeleteGroup');if(del)del.onclick=async ()=>{if(!(await EpsDialog.confirm('Supprimer ce groupe ? Les élèves et leurs résultats sont conservés.')))return;const undo=rememberGroups(),g=stopGroupEditing;Object.keys(stopGroupAssignments).forEach(id=>{const old=stopGroupAssignments[id];stopGroupAssignments[id]=old===g?0:old>g?old-1:old});stopGroupCount--;stopActiveGroup=0;stopGroupEditing=null;paintStopCourseTest(test);EpsToolWorkflow.offerUndo(undo)};
  }
  if(stopGroupEditing!=null)return;
  document.getElementById('stopReset').onclick=async ()=>{if(!(await EpsDialog.confirm('Effacer les compteurs ? Les groupes et les tests enregistrés sont conservés.')))return;const previous=structuredClone({id:stopSessionId,record:stopSessionRecord,records:stopResultRecords,values:stopCourseCounts});stopSessionId=null;stopSessionRecord=null;stopResultRecords={};Object.keys(stopCourseCounts).forEach(k=>delete stopCourseCounts[k]);stopHistorique=[];paintStopCourseTest(test);EpsToolWorkflow.offerUndo(()=>{stopSessionId=previous.id;stopSessionRecord=previous.record;stopResultRecords=previous.records;Object.assign(stopCourseCounts,previous.values);paintStopCourseTest(test)})};
  document.getElementById('stopNew').onclick=async ()=>{if(!(await EpsDialog.confirm('Commencer une nouvelle saisie ? Enregistrez auparavant les résultats à conserver.')))return;stopSessionId=null;stopSessionRecord=null;stopResultRecords={};Object.keys(stopCourseCounts).forEach(k=>delete stopCourseCounts[k]);stopHistorique=[];paintStopCourseTest(test)};
  document.getElementById('stopResume').onclick=()=>{const history=host.querySelector('.evaluation-history');if(history){history.open=true;history.scrollIntoView({behavior:'smooth',block:'nearest'})}};
  document.getElementById('stopExport').onclick=()=>EpsToolWorkflow.csv('arret-course-resultats.csv',[['Élève','Groupe','Arrêts',stopMode==='couleur'?'Appréciation':`Note /${stopSur}`],...toolStudents.map(student=>{const count=stopCourseCounts[student.id]||0;return [studentLabel(student),stopGroupOf(student)||'',count,stopMode==='couleur'?stopBande(count):stopNote(count)]})]);
  EpsPronoteTools.attach(document.getElementById('stopExport'),()=>({classId:toolClassId,className:toolClasses.find(c=>c.id===toolClassId)?.name,title:`Arrêts de course · P${epsTestPeriod}`,date:stopSessionRecord?.created_at,rows:toolStudents.map(student=>({student,score:stopNote(stopCourseCounts[student.id]||0),scale:stopSur,complete:stopMode==='note'}))}));
  EpsToolActionMenus.register(document.getElementById('stopSave').closest('.tool-savebar'),{final:stopMode==='note'&&onRealClass()?()=>openRunningFinal({testName:test.label,scale:stopSur}):null,deleteGroups:()=>{if(!confirm('Supprimer les groupes sans modifier les arrêts ?'))return;const before=structuredClone({groups:stopGroupAssignments,count:stopGroupCount});stopGroupAssignments={};stopGroupCount=0;stopActiveGroup=0;paintStopCourseTest(test);EpsToolWorkflow.offerUndo(()=>{if(Object.values(stopGroupAssignments).some(Boolean))throw Error('Les groupes ont changé.');stopGroupAssignments=before.groups;stopGroupCount=before.count;paintStopCourseTest(test)})}});
  const save=async asNew=>{
    const saveButtons=[document.getElementById('stopSave')];saveButtons.forEach(b=>b.disabled=true);
    try{const cls=toolClasses.find(c=>c.id===toolClassId),id=asNew||!stopSessionId?crypto.randomUUID():stopSessionId,now=new Date().toISOString();
      const sessionRow=asNew||!stopSessionRecord?{id,user_id:session.user_id,class_id:toolClassId,period_number:epsTestPeriod,test_name:test.label,created_at:Date.now(),class_label:cls?.name||'',updated_at:now,deleted:false}:{...stopSessionRecord,updated_at:now,deleted:false};
      await enregistrerLigne('eps_test_sessions',sessionRow);
      for(const s of toolStudents){const n=stopCourseCounts[s.id]||0,old=!asNew?stopResultRecords[s.id]:null;const row={...(old||{}),id:old?.id||crypto.randomUUID(),user_id:old?.user_id||session.user_id,session_id:id,student_id:s.id,input_value:n,result_value:stopMode==='couleur'?n:stopNote(n),input_unit:`group:${stopGroupOf(s)}|groups:${stopGroupCount}|Arrêts|mode:${stopMode}|seuil:${stopSeuil}|sur:${stopSur}|retrait:${stopRetrait}`,result_unit:stopMode==='couleur'?`arrêt(s) · ${stopBande(n)}`:`/${stopSur}`,updated_at:now,deleted:false};await enregistrerLigne('eps_test_results',row);stopResultRecords[s.id]=row;}
      // Pupils filtered out for this lesson keep their previous results.
      stopSessionId=id;stopSessionRecord=sessionRow;await drawStopCourseTest(test);document.getElementById('stopMessage').textContent='Test enregistré.';
    }catch(e){document.getElementById('stopMessage').textContent='Enregistrement non confirmé : '+e.message;saveButtons.forEach(b=>b.disabled=false);}
  };
  document.getElementById('stopSave').onclick=()=>save(false);
  host.querySelectorAll('[data-stop-session]').forEach(b=>b.onclick=()=>openStopSession(b.dataset.stopSession,test));
  host.querySelectorAll('[data-stop-delete]').forEach(b=>b.onclick=()=>deleteStopSession(b.dataset.stopDelete,test));
}
async function openStopSession(id,test){const saved=stopSessions.find(s=>String(s.id)===String(id));if(!saved)return;const rows=await lireTable('eps_test_results',`eps_test_results?session_id=eq.${id}&deleted=eq.false&select=*`,{ou:r=>String(r.session_id)===String(id)&&!r.deleted});epsTestStarted=true;stopSessionId=saved.id;stopSessionRecord=saved;stopResultRecords={};stopGroupAssignments={};stopGroupCount=0;stopGroupEditing=null;Object.keys(stopCourseCounts).forEach(k=>delete stopCourseCounts[k]);stopHistorique=[];rows.forEach(r=>{stopResultRecords[r.student_id]=r;stopCourseCounts[r.student_id]=+r.input_value||0;const unit=String(r.input_unit||'');const g=Number(unit.match(/^group:(\d+)/)?.[1]??1);stopGroupAssignments[r.student_id]=g;stopGroupCount=Math.max(stopGroupCount,g,Number(unit.match(/\|groups:(\d+)/)?.[1]||0));const mode=unit.match(/mode:(note|couleur)/)?.[1],seuil=+unit.match(/seuil:(\d+)/)?.[1],sur=+unit.match(/\|sur:(\d+)/)?.[1],retrait=+unit.match(/\|retrait:([\d.]+)/)?.[1];if(mode)stopMode=mode;if(seuil)stopSeuil=seuil;stopSur=STOP_SURS.includes(sur)?sur:20;stopRetrait=retrait>0?retrait:0.5});stopActiveGroup=0;await drawEpsTests()}
async function deleteStopSession(id,test){if(!(await EpsDialog.confirm('Supprimer ce test et ses résultats ?')))return;const saved=stopSessions.find(s=>String(s.id)===String(id));if(saved)await enregistrerLigne('eps_test_sessions',{...saved,deleted:true,updated_at:new Date().toISOString()});if(String(stopSessionId)===String(id)){stopSessionId=null;stopSessionRecord=null;stopResultRecords={};Object.keys(stopCourseCounts).forEach(k=>delete stopCourseCounts[k])}await drawStopCourseTest(test)}

let runningDistance=500,runningCount=3,runningDifficulty=0,runningSessionId=null,runningCreatedAt=null,runningSessionRecord=null;
let runningSessions=[],runningResultRecords={},runningExpandedStudent=null;
let runningGroups=[],runningActiveGroup=-1,runningManageGroups=false,runningEditingGroup=null,runningGroupSelection=new Set(),runningAutoSize=4;
let runningIgnoreGroupClickUntil=0;
let runningWalking=new Set();
const RUNNING_REMOVED='__REMOVED__';
const runningValues={};
let runningUndo = null;
function rememberRunningUndo(kind) {
  const groups=structuredClone(runningGroups), active=runningActiveGroup;
  const snapshot=kind==='results'?{values:structuredClone(runningValues),walking:[...runningWalking],id:runningSessionId,created:runningCreatedAt,record:runningSessionRecord,records:structuredClone(runningResultRecords)}:null;
  runningUndo={classId:toolClassId,period:epsTestPeriod,restore:()=>{
    if(snapshot){Object.keys(runningValues).forEach(k=>delete runningValues[k]);Object.assign(runningValues,snapshot.values);runningWalking=new Set(snapshot.walking);runningSessionId=snapshot.id;runningCreatedAt=snapshot.created;runningSessionRecord=snapshot.record;runningResultRecords=snapshot.records;}
    else {runningGroups=groups;runningActiveGroup=active;}
  }};
}
function compactRunningSeconds(raw){const clean=String(raw??'').trim();if(!/^\d{1,3}$/.test(clean))return null;const n=+clean,m=Math.floor(n/100),s=n%100;return n>0&&s<60?m*60+s:null}
function runningHasInvalidTimes(raw){return raw.some(v=>v!==RUNNING_REMOVED&&String(v??'').trim()!==''&&compactRunningSeconds(v)==null)}
function runningRegularity(total){if(total<=2)return 6;if(total<=4)return 5.7;if(total<=6)return 5.4;if(total<=8)return 5.1;if(total<=10)return 4.8;if(total===11)return 4.5;if(total>25)return 0;return Math.max(0,4.2-(total-12)*.3)}
const runningGirls=[270,255,240,226,214,202,190,180,170,164,156,148,140,137,135,133,131,128,125,122,120,118,116,114,112];
const runningBoys=[240,230,214,200,188,174,162,152,140,133,125,118,112,110,109,108,107,106,104,102,100,98,95,92,89];
function runningEquivalent(avg,distance=runningDistance,difficulty=runningDifficulty){return (distance===250?avg*2:avg)/(1-difficulty/100)}
function runningPerformance(avg,sex,distance=runningDistance,difficulty=runningDifficulty){const code=String(sex||'').trim().toUpperCase(),cuts=code.includes('F')?runningGirls:code.includes('G')||code==='M'||code==='MALE'?runningBoys:null;if(!cuts)return null;const equivalent=runningEquivalent(avg,distance,difficulty);let score=0;cuts.forEach((c,i)=>{if(equivalent<=c)score=i*.25});return Math.min(6,score)}
function walkingPerformance(avg,distance=runningDistance,difficulty=runningDifficulty){const e=runningEquivalent(avg,distance,difficulty);return Math.max(0,Math.min(3,e<=225?3:e<=240?3-(e-225)*.1:e<260?1.5-(e-240)*.075:0))}
function runningSummary(s){const raw=runningValues[s.id]||Array(runningCount).fill('');if(runningHasInvalidTimes(raw))return null;const valid=raw.filter(v=>v!==RUNNING_REMOVED).map(compactRunningSeconds).filter(v=>v!=null);if(!valid.length)return null;const walking=runningWalking.has(String(s.id)),avg=valid.reduce((a,b)=>a+b,0)/valid.length,gaps=valid.slice(1).map((v,i)=>Math.abs(v-valid[i])),reg=valid.length>1?runningRegularity(gaps.reduce((a,b)=>a+b,0))*(walking?1.5:1):null,perf=walking?walkingPerformance(avg):runningPerformance(avg,s.sex),total=perf==null?null:(reg==null?perf:reg+perf);return{raw,valid,avg,gaps,reg,perf,total,walking,regMax:walking?9:6,perfMax:walking?3:6}}
function runningTimeLabel(avg){return `${Math.floor(avg/60)}:${String(Math.round(avg)%60).padStart(2,'0')}`}
function resetRunningSession(preserveGroups=false){const groupesConserves=preserveGroups?runningGroups.map(g=>[...g]):[],groupeActif=runningActiveGroup;runningSessionId=null;runningCreatedAt=null;runningSessionRecord=null;runningResultRecords={};runningExpandedStudent=null;runningGroups=groupesConserves;runningActiveGroup=groupesConserves.length?Math.max(0,Math.min(groupeActif,groupesConserves.length-1)):-1;runningManageGroups=false;runningEditingGroup=null;runningGroupSelection=new Set();runningWalking=new Set();Object.keys(runningValues).forEach(k=>delete runningValues[k]);toolStudents.forEach(s=>runningValues[s.id]=Array(runningCount).fill(''))}
let runningSessionFormats={};
function runningSavedFormat(unit){const match=/^runs:(250|500):(\d+)(?=:|$)/.exec(String(unit||''));return match&&+match[2]>=1&&+match[2]<=10?`${+match[2]} × ${+match[1]} m`:null}
function runningSessionDate(value){const date=new Date(value);return Number.isNaN(date.getTime())?'Date non renseignée':date.toLocaleString('fr-FR')}
function runningEditableStudentIds(groups,destination,allStudentIds){
  const assignedElsewhere=new Set(groups.flatMap((group,index)=>index===destination?[]:group).map(String));
  return allStudentIds.map(String).filter(id=>!assignedElsewhere.has(id));
}
function runningHistoryHtml(){
  if(!runningSessions.length)return '<span class="muted">Aucune séance enregistrée</span>';
  const chosen=runningSessions.find(s=>String(s.id)===String(runningSessionId))||runningSessions[0];
  const label=s=>`${runningSessionDate(s.created_at)} · ${runningSessionFormats[s.id]||'Format non renseigné'}`;
  return `<details class="running-history"><summary><b>${label(chosen)}</b><small>${runningSessionId?'Séance sélectionnée':'Dernière séance enregistrée'} · choisir une autre date</small></summary><div class="running-history-options">${runningSessions.map(s=>`<button class="running-session-card${String(s.id)===String(runningSessionId)?' active':''}" data-running-session="${s.id}"><b>${label(s)}</b><small>Période ${s.period_number}</small></button>`).join('')}</div></details>`;
}
async function loadRunningSessions(){
  if(!onRealClass()){runningSessions=[];runningSessionFormats={};return}
  const all=await lireTable('eps_test_sessions',`eps_test_sessions?class_id=eq.${toolClassId}&period_number=eq.${epsTestPeriod}&test_name=eq.${encodeURIComponent('3 × 500 m')}&deleted=eq.false&select=*&order=created_at.desc`,{ou:r=>String(r.class_id)===String(toolClassId)&&+r.period_number===+epsTestPeriod&&r.test_name==='3 × 500 m'&&!r.deleted,trier:(a,b)=>new Date(b.created_at)-new Date(a.created_at)});
  runningSessions=all.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));runningSessionFormats={};
  for(let start=0;start<all.length;start+=40){
    const ids=all.slice(start,start+40).map(s=>String(s.id)),wanted=new Set(ids);
    const rows=await lireTable('eps_test_results',`eps_test_results?session_id=in.(${ids.map(encodeURIComponent).join(',')})&deleted=eq.false&select=*`,{ou:r=>wanted.has(String(r.session_id))&&!r.deleted});
    rows.forEach(r=>{const format=runningSavedFormat(r.input_unit);if(format&&!runningSessionFormats[r.session_id])runningSessionFormats[r.session_id]=format});
  }
}
async function openRunningSession(id,test){const saved=runningSessions.find(s=>String(s.id)===String(id));if(!saved)return;runningUndo=null;const rows=await lireTable('eps_test_results',`eps_test_results?session_id=eq.${id}&deleted=eq.false&select=*`,{ou:r=>String(r.session_id)===String(id)&&!r.deleted});runningSessionId=saved.id;runningCreatedAt=saved.created_at;runningSessionRecord=saved;runningResultRecords={};runningGroups=[];runningWalking=new Set();runningActiveGroup=-1;runningManageGroups=false;Object.keys(runningValues).forEach(k=>delete runningValues[k]);const first=rows[0]?.input_unit||'',parts=first.split(':');if(parts[0]==='runs'){runningDistance=+parts[1]||500;runningCount=Math.max(1,Math.min(10,+parts[2]||3));runningDifficulty=Math.max(-30,Math.min(30,+first.split(':difficulty:')[1]?.split(':')[0]||0))}toolStudents.forEach(s=>runningValues[s.id]=Array(runningCount).fill(''));const groupMap=new Map();rows.forEach(r=>{runningResultRecords[r.student_id]=r;const unit=String(r.input_unit||''),times=unit.split(':times:')[1],group=+unit.split(':group:')[1]?.split(':')[0];if(unit.includes(':mode:walk:'))runningWalking.add(String(r.student_id));if(times!=null)runningValues[r.student_id]=times.split('|').slice(0,runningCount).concat(Array(runningCount).fill('')).slice(0,runningCount);if(Number.isInteger(group)&&group>=0){if(!groupMap.has(group))groupMap.set(group,[]);groupMap.get(group).push(String(r.student_id))}});runningGroups=[...groupMap.entries()].sort((a,b)=>a[0]-b[0]).map(x=>x[1]);if(runningGroups.length)runningActiveGroup=0;paintRunningSeriesTest(test)}
function bindRunningLongPress(nodes,handler){nodes.forEach(node=>{let timer=null,startX=0,startY=0;const cancel=()=>{clearTimeout(timer);timer=null};node.addEventListener('pointerdown',e=>{startX=e.clientX;startY=e.clientY;timer=setTimeout(()=>{timer=null;handler(node)},650)});node.addEventListener('pointermove',e=>{if(Math.abs(e.clientX-startX)>12||Math.abs(e.clientY-startY)>12)cancel()});node.addEventListener('pointerup',cancel);node.addEventListener('pointercancel',cancel);node.addEventListener('contextmenu',e=>{e.preventDefault();handler(node)})})}
async function drawRunningSeriesTest(test){const host=document.getElementById('epsTestBody');if(!onRealClass()){toolStudents=[{id:FREE_USE,first_name:'Participant',last_name:'libre',sex:'GARCON'}];runningSessions=[];if(!runningValues[FREE_USE])resetRunningSession();paintRunningSeriesTest(test);return}await loadRunningSessions();if(!runningSessionId&&!Object.keys(runningValues).length)resetRunningSession();await runGroupesOuvrir();paintRunningSeriesTest(test)}
function paintRunningSeriesTest(test){
  const libraryState=globalThis.EpsClassGroups?.fromArrays(toolClassId,runningGroups);
  const host=document.getElementById('epsTestBody');if(!host)return;runGroupesPartager();toolStudents.forEach(s=>{const old=runningValues[s.id]||[];runningValues[s.id]=old.slice(0,runningCount).concat(Array(Math.max(0,runningCount-old.length)).fill(''))});
  const displayedStudents=runningActiveGroup>=0?(runningGroups[runningActiveGroup]||[]).map(id=>toolStudents.find(s=>String(s.id)===String(id))).filter(Boolean):toolStudents;
  const sessions=runningHistoryHtml();
  const groupTabs=`<div class="running-group-tabs"><button class="${runningActiveGroup<0?'':'secondary'}" data-running-group="-1">Sans groupe · ordre alphabétique</button>${runningGroups.map((g,i)=>`<button class="${runningActiveGroup===i?'':'secondary'}" data-running-group="${i}"><span>Groupe ${i+1} · ${g.length}</span><small>Appui prolongé : modifier</small></button>`).join('')}<button class="secondary" id="runningManageGroups">＋ Groupe libre</button><label>Élèves par groupe<input id="runningAutoSize" type="number" min="2" max="10" value="${runningAutoSize}"></label><button class="secondary" id="runningAutoGroups">Répartition automatique</button></div>`;
  const editableIds=runningManageGroups?new Set(runningEditableStudentIds(runningGroups,runningEditingGroup,toolStudents.map(s=>s.id))):new Set();
  const groupEditor=runningManageGroups?`<div class="running-group-overlay" id="runningGroupOverlay" role="presentation"><section class="running-group-editor" role="dialog" aria-modal="true" aria-labelledby="runningGroupTitle"><div class="top"><div><b id="runningGroupTitle">${runningEditingGroup==null?`Créer le groupe ${runningGroups.length+1}`:`Modifier le groupe ${runningEditingGroup+1}`}</b><small>Décochez un membre pour le remettre sans groupe. Cochez un élève disponible pour l’ajouter.</small></div></div><div class="running-group-students">${toolStudents.filter(s=>editableIds.has(String(s.id))).map(s=>{const id=String(s.id);return `<label class="${runningGroupSelection.has(id)?'selected':''}"><input type="checkbox" data-running-group-student="${s.id}" ${runningGroupSelection.has(id)?'checked':''}><span>${studentLabel(s)}</span></label>`}).join('')}</div><div class="running-group-actions"><button id="runningSaveGroup" ${runningEditingGroup==null&&!runningGroupSelection.size?'disabled':''}>${runningEditingGroup==null?'Créer le groupe':'Enregistrer'}</button><button class="secondary" id="runningCloseGroups">Annuler</button>${runningEditingGroup!=null?'<button class="danger" id="runningDeleteGroup">Supprimer ce groupe</button>':''}</div></section></div>`:'';
  const heads=Array.from({length:runningCount},(_,i)=>`<th data-run-column="${i}">${runningDistance} m · ${i+1}<small>Appui prolongé pour supprimer</small></th>`).join('');
  const rows=displayedStudents.map(s=>{const summary=runningSummary(s),values=runningValues[s.id],walk=runningWalking.has(String(s.id));return `<tr><th class="running-sticky"><button class="running-name" data-run-name="${s.id}"><b>${studentLabel(s)}${walk?' <span class="running-walk-badge">M.R</span>':''}</b><small data-run-score="${s.id}">Note : ${summary?.total!=null?EpsTests.fr(summary.total,2):'—'}</small></button></th>${values.map((v,i)=>`<td>${v===RUNNING_REMOVED?`<button class="running-removed" data-run-student="${s.id}" data-run-index="${i}">Retirée</button>`:`<input inputmode="numeric" maxlength="3" placeholder="315" title="Temps positif au format 315 pour 3 min 15 s (secondes de 00 à 59)" aria-invalid="${runningHasInvalidTimes([v])}" data-run-student="${s.id}" data-run-index="${i}" value="${toolHistoryEscape(v)}">`}</td>`).join('')}</tr>`}).join('');
  const detailStudent=toolStudents.find(s=>String(s.id)===String(runningExpandedStudent)),detail=detailStudent?runningSummary(detailStudent):null;
  host.innerHTML=`${runReglagesHtml(`<details class="test-protocol"><summary>Protocole du test</summary><p>${test.protocol}</p></details><div class="running-settings"><label>Format<select id="runDistance"><option value="500" ${runningDistance===500?'selected':''}>500 m</option><option value="250" ${runningDistance===250?'selected':''}>250 m</option></select></label><label>Nombre de courses<select id="runCount">${Array.from({length:10},(_,i)=>`<option value="${i+1}" ${runningCount===i+1?'selected':''}>${i+1}</option>`).join('')}</select></label><label class="running-difficulty">Difficulté <b id="runningDifficultyLabel">${runningDifficulty>0?'+'+runningDifficulty:runningDifficulty} %</b><input id="runningDifficulty" type="range" min="-30" max="30" step="1" value="${runningDifficulty}"><small>−30 % plus facile · +30 % plus difficile</small></label></div>`)}${runBarreHtml()}${onRealClass()?runGroupesHtml(groupTabs):''}${onRealClass()?groupEditor:''}<div class="running-session-toolbar">${onRealClass()?`<div class="running-session-list">${sessions||'<span class="muted">Aucune session enregistrée</span>'}</div>`:'<span class="muted">Utilisation libre · aucun enregistrement dans une classe</span>'}</div>${runTerrainHtml(displayedStudents,`<div class="running-grid-wrap"><table class="running-grid"><thead><tr><th class="running-sticky">Nom et prénom</th>${heads}</tr></thead><tbody>${rows}</tbody></table></div>`)}${detailStudent?`<div class="running-result"><b>${studentLabel(detailStudent)}${detail?.walking?' · M.R':''}</b>${detail?`<span>Moyenne de ${detail.valid.length} course(s) : ${runningTimeLabel(detail.avg)} · Régularité ${detail.reg==null?'—':EpsTests.fr(detail.reg,1)}/${detail.regMax} · Performance ${detail.perf==null?'sexe non renseigné':EpsTests.fr(detail.perf,2)+'/'+detail.perfMax}</span>`:'<span>Renseignez au moins un temps.</span>'}</div>`:''}<div class="tool-savebar evaluation-actionbar">${onRealClass()?'<button id="runningSave">💾 Enregistrer</button>':''}<button class="secondary" id="runningBlank">＋ Nouvelle saisie</button><button class="secondary" id="runningResume">↻ Retrouver</button><button class="secondary" id="runningExport">▦ Exporter</button></div><div class="tool-dangerbar"><button class="danger" id="runningResetAll">↺ Réinitialiser les résultats</button></div><div id="runningMsg" class="ok"></div>`;
  const distanceSelect=document.getElementById('runDistance'),countSelect=document.getElementById('runCount'),difficultySlider=document.getElementById('runningDifficulty'),difficultyLabel=document.getElementById('runningDifficultyLabel'),blankButton=document.getElementById('runningBlank');
  distanceSelect.onchange=()=>{runningDistance=+distanceSelect.value;paintRunningSeriesTest(test)};
  countSelect.onchange=()=>{runningCount=+countSelect.value;paintRunningSeriesTest(test)};
  difficultySlider.oninput=()=>{runningDifficulty=+difficultySlider.value;difficultyLabel.textContent=`${runningDifficulty>0?'+':''}${runningDifficulty} %`};
  difficultySlider.onchange=()=>paintRunningSeriesTest(test);
  blankButton.onclick=()=>{rememberRunningUndo('results');resetRunningSession(true);paintRunningSeriesTest(test)};
  document.getElementById('runningResume').onclick=()=>{const history=host.querySelector('.running-history');if(history){history.open=true;history.scrollIntoView({behavior:'smooth',block:'nearest'})}};
  document.getElementById('runningExport').onclick=exportRunningCsv;
  if(onRealClass()) { const finalButton=document.createElement('button');finalButton.className='secondary';finalButton.textContent='Calculer une note finale';finalButton.onclick=()=>openRunningFinal();document.getElementById('runningExport').after(finalButton); }
  EpsPronoteTools.attach(document.getElementById('runningExport'),()=>({classId:toolClassId,className:toolClasses.find(c=>c.id===toolClassId)?.name,title:`${runningCount} × ${runningDistance} m · P${epsTestPeriod}`,date:runningCreatedAt,rows:toolStudents.map(student=>{const r=runningSummary(student);return {student,score:r?.total,scale:r?(r.valid.length>1?r.regMax+r.perfMax:r.perfMax):12,complete:!!r&&r.valid.length===r.raw.filter(v=>v!==RUNNING_REMOVED).length};})}));
  const resetButton=document.getElementById('runningResetAll');
  resetButton.textContent='↺ Réinitialiser les résultats';
  resetButton.onclick=async ()=>{if(!(await EpsDialog.confirm('Effacer tous les temps du travail en cours ? Les groupes et les sessions déjà enregistrées seront conservés.')))return;rememberRunningUndo('results');resetRunningSession(true);paintRunningSeriesTest(test)};
  if(runningGroups.length){const b=document.createElement('button');b.id='runningDeleteGroups';b.className='danger';b.textContent='Supprimer les groupes';resetButton.after(b);b.onclick=async ()=>{if(!(await EpsDialog.confirm('Supprimer les groupes ? Les temps saisis seront conservés.')))return;rememberRunningUndo('groups');runningGroups=[];runningActiveGroup=-1;runningManageGroups=false;paintRunningSeriesTest(test)}}
  if(runningUndo?.classId===toolClassId&&runningUndo.period===epsTestPeriod){const b=document.createElement('button');b.id='runningUndo';b.className='secondary';b.textContent='Annuler la dernière remise à zéro / suppression';resetButton.parentElement.append(b);b.onclick=()=>{runningUndo.restore();runningUndo=null;paintRunningSeriesTest(test)}}
  host.querySelectorAll('[data-running-group]').forEach(b=>b.onclick=()=>{if(Date.now()<runningIgnoreGroupClickUntil)return;runningActiveGroup=+b.dataset.runningGroup;runningManageGroups=false;runningExpandedStudent=null;paintRunningSeriesTest(test)});
  bindRunningLongPress(host.querySelectorAll('[data-running-group]:not([data-running-group="-1"])'),b=>{runningIgnoreGroupClickUntil=Date.now()+800;runningManageGroups=true;runningEditingGroup=+b.dataset.runningGroup;runningGroupSelection=new Set(runningGroups[runningEditingGroup]||[]);paintRunningSeriesTest(test)});
  const manageGroups=document.getElementById('runningManageGroups');if(manageGroups)manageGroups.onclick=()=>{runningManageGroups=true;runningEditingGroup=null;runningGroupSelection=new Set();paintRunningSeriesTest(test)};
  const autoGroups=document.getElementById('runningAutoGroups');if(autoGroups)autoGroups.onclick=async ()=>{const input=document.getElementById('runningAutoSize');runningAutoSize=Math.max(2,Math.min(10,+input.value||4));if(runningGroups.length&&!(await EpsDialog.confirm('Remplacer les groupes actuels par une répartition automatique ? Les temps sont conservés.')))return;rememberRunningUndo('groups');runningGroups=[];for(let i=0;i<toolStudents.length;i+=runningAutoSize)runningGroups.push(toolStudents.slice(i,i+runningAutoSize).map(s=>String(s.id)));runningActiveGroup=runningGroups.length?0:-1;runningManageGroups=false;paintRunningSeriesTest(test)};
  if(libraryState?.classId){autoGroups?.closest('.running-group-tabs')?.insertAdjacentHTML('afterend',EpsClassGroups.controls(libraryState));EpsClassGroups.bind(libraryState,toolStudents,()=>{runningGroups=EpsClassGroups.arrays(libraryState);runningActiveGroup=-1;paintRunningSeriesTest(test)})}
  if(runningManageGroups){const cancelGroupEdit=()=>{runningManageGroups=false;runningEditingGroup=null;runningGroupSelection=new Set();paintRunningSeriesTest(test)};document.getElementById('runningCloseGroups').onclick=cancelGroupEdit;document.getElementById('runningGroupOverlay').onclick=e=>{if(e.target.id==='runningGroupOverlay')cancelGroupEdit()};host.querySelectorAll('[data-running-group-student]').forEach(box=>box.onchange=()=>{if(box.checked)runningGroupSelection.add(String(box.dataset.runningGroupStudent));else runningGroupSelection.delete(String(box.dataset.runningGroupStudent));paintRunningSeriesTest(test)});document.getElementById('runningSaveGroup').onclick=()=>{const ids=[...runningGroupSelection];if(runningEditingGroup==null&&!ids.length)return;const destination=runningEditingGroup==null?runningGroups.length:runningEditingGroup;if(runningEditingGroup==null)runningGroups.push(ids);else runningGroups[runningEditingGroup]=ids;runningActiveGroup=destination;runningManageGroups=false;runningEditingGroup=null;runningGroupSelection=new Set();paintRunningSeriesTest(test)};const deleteGroup=document.getElementById('runningDeleteGroup');if(deleteGroup)deleteGroup.onclick=async ()=>{if(!(await EpsDialog.confirm(`Supprimer le groupe ${runningEditingGroup+1} ? Les temps saisis restent conservés.`)))return;runningGroups.splice(runningEditingGroup,1);runningActiveGroup=runningGroups.length?Math.min(runningEditingGroup,runningGroups.length-1):-1;runningManageGroups=false;runningEditingGroup=null;runningGroupSelection=new Set();paintRunningSeriesTest(test)}}
  host.querySelectorAll('[data-running-session]').forEach(b=>b.onclick=()=>openRunningSession(b.dataset.runningSession,test));host.querySelectorAll('[data-run-name]').forEach(b=>b.onclick=()=>{runningExpandedStudent=runningExpandedStudent===b.dataset.runName?null:b.dataset.runName;paintRunningSeriesTest(test)});
  host.querySelectorAll('input[data-run-student]').forEach(input=>{input.oninput=()=>{const clean=input.value.replace(/[^0-9]/g,'?').slice(0,3);input.value=clean;input.setAttribute('aria-invalid',String(runningHasInvalidTimes([clean])));const studentId=input.dataset.runStudent;runningValues[studentId][+input.dataset.runIndex]=clean;const student=toolStudents.find(s=>String(s.id)===String(studentId)),summary=student?runningSummary(student):null;host.querySelectorAll('[data-run-score]').forEach(score=>{if(String(score.dataset.runScore)===String(studentId))score.textContent=`Note : ${summary?.total!=null?EpsTests.fr(summary.total,2):'—'}`})};input.onchange=input.oninput});
  bindRunningLongPress(host.querySelectorAll('[data-run-column]'),node=>{const index=+node.dataset.runColumn;if(runningCount<=1||!confirm(`Supprimer la course ${index+1} pour tous les élèves ?`))return;toolStudents.forEach(s=>runningValues[s.id].splice(index,1));runningCount--;paintRunningSeriesTest(test)});
  bindRunningLongPress(host.querySelectorAll('[data-run-student]'),node=>{const student=toolStudents.find(s=>String(s.id)===String(node.dataset.runStudent)),index=+node.dataset.runIndex,current=runningValues[node.dataset.runStudent][index],restore=current===RUNNING_REMOVED;if(!confirm(restore?`Restaurer la course ${index+1} de ${studentLabel(student)} ?`:`Retirer uniquement la course ${index+1} de ${studentLabel(student)} ?`))return;runningValues[node.dataset.runStudent][index]=restore?'':RUNNING_REMOVED;paintRunningSeriesTest(test)});
  bindRunningLongPress(host.querySelectorAll('[data-run-name]'),node=>{const id=String(node.dataset.runName),student=toolStudents.find(s=>String(s.id)===id),walk=confirm(`${studentLabel(student)}\n\nOK : Marche rapide\nAnnuler : Course`);if(walk)runningWalking.add(id);else runningWalking.delete(id);paintRunningSeriesTest(test)});
  const deleteOne=document.getElementById('runningDeleteGroup');if(deleteOne){const remove=deleteOne.onclick;deleteOne.onclick=()=>{rememberRunningUndo('groups');remove()}}
  ['runningSaveGroup','runningDeleteGroup'].forEach(id=>{const button=document.getElementById(id);if(!button)return;const original=button.onclick;button.onclick=()=>{const before=structuredClone(runningGroups),active=runningActiveGroup,classId=toolClassId,period=epsTestPeriod;original();const expected=JSON.stringify(runningGroups);if(expected===JSON.stringify(before))return;EpsToolWorkflow.offerUndo(()=>{if(toolClassId!==classId||epsTestPeriod!==period||JSON.stringify(runningGroups)!==expected)throw Error('Les groupes ont changé depuis. Annulation interrompue pour conserver ces changements.');runningGroups=before;runningActiveGroup=active;paintRunningSeriesTest(test);EpsToolResume?.capture()})}});
  runTerrainBind(host,test,displayedStudents);
  if(onRealClass())runningSave.onclick=()=>saveRunningSeries(test,false);
}
async function saveRunningSeries(test,asNew){const cls=toolClasses.find(c=>c.id===toolClassId),id=asNew||!runningSessionId?crypto.randomUUID():runningSessionId,now=new Date().toISOString(),created=asNew||!runningCreatedAt?Date.now():runningCreatedAt;const selected=toolStudents.map(s=>[s,runningSummary(s),runningValues[s.id],runningGroups.findIndex(g=>g.includes(String(s.id)))]).filter(([s,r,raw,group])=>globalThis.RunningBac?.state.enabled||r||raw.some(v=>String(v??'').trim()!=='')||group>=0||runningWalking.has(String(s.id)));const sessionRow=asNew||!runningSessionRecord?{id,user_id:session.user_id,class_id:toolClassId,period_number:epsTestPeriod,test_name:test.label,created_at:created,class_label:cls?.name||'',updated_at:now,deleted:false}:{...runningSessionRecord,updated_at:now,deleted:false};await enregistrerLigne('eps_test_sessions',sessionRow);const kept=new Set();for(const [s,r,raw,group] of selected){const old=!asNew?runningResultRecords[s.id]:null,resultId=old?.id||crypto.randomUUID();kept.add(String(resultId));const valid=r?.valid||[],active=raw.filter(v=>v!==RUNNING_REMOVED).length,walk=runningWalking.has(String(s.id));await enregistrerLigne('eps_test_results',{...(old||{}),id:resultId,user_id:old?.user_id||session.user_id,session_id:id,student_id:s.id,input_value:r?.avg||0,result_value:r?.total||0,input_unit:`runs:${runningDistance}:${runningCount}:group:${group}:difficulty:${runningDifficulty}:mode:${walk?'walk':'run'}${globalThis.RunningBac?.wire().replace('__AFL__',String(globalThis.RunningBac.state.afl[s.id]??''))||''}:times:${raw.join('|')}`,result_unit:`${valid.length>1?'/12':walk?'/3':'/6'}${valid.length<active?' · en cours':''}`,updated_at:now,deleted:false})}if(!asNew)for(const old of Object.values(runningResultRecords))if(!kept.has(String(old.id)))await enregistrerLigne('eps_test_results',{...old,deleted:true,updated_at:now});runningSessionId=id;runningCreatedAt=created;runningSessionRecord=sessionRow;await loadRunningSessions();await openRunningSession(id,test);const msg=document.getElementById('runningMsg');if(msg)msg.textContent=asNew?'Nouvelle session enregistrée.':'Session mise à jour.'}
async function ouvrirSessionTrois500DepuisClasse(sessionId,classId,period){showTab('outils');toolPanel=document.getElementById('toolPanel');toolPanel.style.display='block';toolPanel.classList.add('modern-tool-panel');toolClassId=classId;epsTestPeriod=+period||1;epsOpenCategory='Athle';epsOpenTest='TROIS_500';runningSessionId=null;Object.keys(runningValues).forEach(k=>delete runningValues[k]);await renderEpsTests();await loadRunningSessions();await openRunningSession(sessionId,EpsTests.TESTS.TROIS_500);document.getElementById('epsTestBody')?.scrollIntoView({behavior:'smooth',block:'start'})}
async function ouvrirSessionTestDepuisClasse(sessionId,classId,period,testName){if(['Volley-ball · Évaluation /20','Basket-ball · Évaluation /20'].includes(testName)){const w=(await EpsToolWorks.read()).find(w=>w.id===sessionId&&['volley-evaluation','basket-evaluation'].includes(w.type));if(!w)throw Error('Évaluation introuvable. Synchronisez la classe.');showTab('outils');toolPanel=document.getElementById('toolPanel');toolPanel.style.display='block';toolPanel.classList.add('modern-tool-panel');return renderTeamSportEvaluationWeb(w);}if(testName==='3 × 500 m · Observation'){const w=(await EpsToolWorks.read()).find(w=>w.id===sessionId&&w.type==='running-observation');if(!w)throw Error('Observation introuvable. Synchronisez la classe.');if(w.compatibilityError)throw Error(w.compatibilityError);showTab('outils');toolPanel=document.getElementById('toolPanel');toolPanel.style.display='block';toolPanel.classList.add('modern-tool-panel');return renderRunningObservationWeb(w);}if(String(testName).endsWith(' · Bac AFL1 /12')){const w=(await EpsToolWorks.read()).find(w=>w.id===sessionId&&w.type==='bac-grid');if(!w)throw Error('Évaluation introuvable. Synchronisez la classe.');if(w.compatibilityError)throw Error(w.compatibilityError);showTab('outils');toolPanel=document.getElementById('toolPanel');toolPanel.style.display='block';toolPanel.classList.add('modern-tool-panel');return renderBacGridWeb(w);}if(testName==='Escalade · AFL1 /12'){const w=(await EpsToolWorks.read()).find(w=>w.id===sessionId&&w.type==='bac-climb');if(!w)throw Error('Évaluation introuvable. Synchronisez la classe.');if(w.compatibilityError)throw Error(w.compatibilityError);showTab('outils');toolPanel=document.getElementById('toolPanel');toolPanel.style.display='block';toolPanel.classList.add('modern-tool-panel');return renderBacClimbWeb(w);}if(['Escalade /20','Nœud de huit /5'].includes(testName)){showTab('outils');toolPanel=document.getElementById('toolPanel');toolPanel.style.display='block';return openClimbTest(sessionId);}if(testName==='3 × 500 m')return ouvrirSessionTrois500DepuisClasse(sessionId,classId,period);if(testName==='Multi-chrono'&&typeof ouvrirMultiChronoDepuisClasse==='function')return ouvrirMultiChronoDepuisClasse(sessionId,classId,period);const key=Object.keys(EpsTests.TESTS).find(k=>EpsTests.TESTS[k].label===testName);showTab('outils');toolPanel=document.getElementById('toolPanel');toolPanel.style.display='block';toolPanel.classList.add('modern-tool-panel');toolClassId=classId;epsTestPeriod=+period||1;if(testName==='Aptitudes physiques 6e'&&globalThis.EpsAptitudes)return EpsAptitudes.openSession(sessionId,classId,period);if(key){epsOpenCategory=EpsTests.CATEGORIES.find(c=>c.tests.includes(key))?.name||'Athle';epsOpenTest=key;resetGenericTestState();epsTestStarted=true;await renderEpsTests();if(EpsTests.TESTS[key].special==='stops')await openStopSession(sessionId,EpsTests.TESTS[key]);else await openGenericTestSession(sessionId,key);document.getElementById('epsTestBody')?.scrollIntoView({behavior:'smooth',block:'start'});return}if(testName==='Condition physique générale'&&typeof ouvrirConditionPhysiqueDepuisClasse==='function')return ouvrirConditionPhysiqueDepuisClasse(sessionId,classId,period);if(testName==='Observation Natation'&&typeof ouvrirObservationNatationDepuisClasse==='function')return ouvrirObservationNatationDepuisClasse(sessionId,classId,period);if(testName==='Observation Gymnastique'&&typeof ouvrirObservationGymnastiqueDepuisClasse==='function')return ouvrirObservationGymnastiqueDepuisClasse(sessionId,classId,period);if(String(testName).startsWith('Test VMA')){await renderVmaTest();await openVmaSession(sessionId);return}}
function runningExportData(){return toolStudents.map(s=>({student:s,summary:runningSummary(s)})).filter(x=>x.summary)}
function runningDocumentData(){return {title:`Résultats ${runningCount} × ${runningDistance} m`,context:`${toolClasses.find(c=>c.id===toolClassId)?.name||'Usage libre'} · Période ${epsTestPeriod} · Difficulté ${runningDifficulty} %`,headers:['Nom','Prénom','Mode',...Array.from({length:runningCount},(_,i)=>`Course ${i+1}`),'Moyenne','Régularité','Performance','Note','Barème'],rows:toolStudents.map(s=>{const r=runningSummary(s);return[s.last_name,s.first_name,runningWalking.has(String(s.id))?'Marche rapide':'Course',...(runningValues[s.id]||Array(runningCount).fill('')).map(v=>v===RUNNING_REMOVED?'Retirée':v),r?runningTimeLabel(r.avg):'',r?.reg??'',r?.perf??'',r?.total??'',r?`/${r.valid.length>1?12:r.perfMax}${r.valid.length<r.raw.filter(v=>v!==RUNNING_REMOVED).length?' · en cours':''}`:'Non noté']})}}
function exportRunningCsv(){const headers=['Nom','Prénom','Mode',...Array.from({length:runningCount},(_,i)=>`Course ${i+1}`),'Moyenne','Écarts','Régularité','Performance','Note /12'],rows=runningExportData().map(({student:s,summary:r})=>[s.last_name,s.first_name,r.walking?'M.R':'Course',...r.raw.map(v=>v===RUNNING_REMOVED?'Retirée':v),`${Math.floor(r.avg/60)}:${String(Math.round(r.avg)%60).padStart(2,'0')}`,r.gaps.join(' + '),`${r.reg??''}/${r.regMax}`,`${r.perf??''}/${r.perfMax}`,r.total??'']);const csv='\ufeff'+[headers,...rows].map(row=>row.map(v=>`"${String(v??'').replaceAll('"','""')}"`).join(';')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`résultats-${runningCount}x${runningDistance}m-P${epsTestPeriod}.csv`;a.click();URL.revokeObjectURL(a.href)}
function printRunningPdf(){const rows=runningExportData(),w=open('','_blank');if(!w)return EpsDialog.alert('Autorisez les fenêtres surgissantes.');w.document.write(`<html><head><title>Résultats ${runningCount} × ${runningDistance} m</title><style>body{font:12px Arial;color:#173a57;padding:24px}h1{color:#087dca}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cad8e3;padding:6px;text-align:center}th:first-child,td:first-child{text-align:left}@media print{button{display:none}}</style></head><body><h1>${runningCount} × ${runningDistance} m · ${toolClasses.find(c=>c.id===toolClassId)?.name||''}</h1><p>Difficulté : ${runningDifficulty>0?'+':''}${runningDifficulty} %</p><table><tr><th>Élève</th>${Array.from({length:runningCount},(_,i)=>`<th>C${i+1}</th>`).join('')}<th>Moyenne</th><th>Régularité</th><th>Performance</th><th>Note</th></tr>${rows.map(({student:s,summary:r})=>`<tr><td>${studentLabel(s)}${r.walking?' · M.R':''}</td>${r.raw.map(v=>`<td>${v===RUNNING_REMOVED?'Retirée':v}</td>`).join('')}<td>${Math.floor(r.avg/60)}:${String(Math.round(r.avg)%60).padStart(2,'0')}</td><td>${r.reg??'—'} / ${r.regMax}</td><td>${r.perf??'—'} / ${r.perfMax}</td><td>${r.total??'—'} / ${r.valid.length>1?12:r.perfMax}</td></tr>`).join('')}</table><button onclick="print()">Enregistrer / imprimer en PDF</button></body></html>`);w.document.close()}

async function saveEpsTest(key, asNew=false) {
  const test = EpsTests.TESTS[key];
  const host = document.getElementById("epsTestBody");
  const rows = [];
  toolStudents.forEach(student => {
    const v = toolNumber(epsGenericValues[student.id]);
    const r = v == null ? null : test.compute(v);
    rows.push({ studentId: student.id, input: v, value: r?.value??0, unit: r?.unit||"", draft:v==null });
  });

  const cls = toolClasses.find(c => c.id === toolClassId);
  const sessionId = asNew||!epsGenericSessionId?crypto.randomUUID():epsGenericSessionId;
  const now=new Date().toISOString();
  try {
    const sessionRow=asNew||!epsGenericSessionRecord?{
      id: sessionId, user_id: session.user_id, class_id: toolClassId,
      period_number: epsTestPeriod, test_name: test.label, created_at: Date.now(),
      class_label: cls ? cls.name : "", updated_at: now, deleted: false
    }:{...epsGenericSessionRecord,updated_at:now,deleted:false};
    await enregistrerLigne("eps_test_sessions",sessionRow);
    const kept=new Set();
    for(const r of rows){const old=!asNew?epsGenericResultRecords[r.studentId]:null,resultId=old?.id||crypto.randomUUID();kept.add(String(resultId));await enregistrerLigne("eps_test_results",{
      ...(old||{}),id:resultId, user_id: old?.user_id||session.user_id, session_id: sessionId,
      student_id: r.studentId, input_value: r.input??0, result_value: r.value,
      input_unit: `group:${epsGenericGroupCount>1?(epsGenericGroupAssignments[r.studentId]||((toolStudents.findIndex(s=>String(s.id)===String(r.studentId))%epsGenericGroupCount)+1)):1}|${test.inputLabel}|workflow:${EpsCommonGroups.encode("eps")}|mode:${epsGenericMode}${epsGenericColors[r.studentId]?`|couleur:${epsGenericColors[r.studentId]}`:""}`,
      result_unit: r.draft?"brouillon":(epsGenericMode==="couleur"&&epsGenericColors[r.studentId]?socleCouleurParCode(epsGenericColors[r.studentId]).libelle:r.unit),
      updated_at: now, deleted: false
    })}
    if(!asNew)for(const old of Object.values(epsGenericResultRecords))if(!kept.has(String(old.id)))await enregistrerLigne("eps_test_results",{...old,deleted:true,updated_at:now});
    epsGenericSessionId=sessionId;epsGenericSessionRecord=sessionRow;
    await openGenericTestSession(sessionId,key);
    const completed=rows.filter(r=>!r.draft).length;document.getElementById("epsSaveMsg").textContent = `${test.label} enregistré${completed?` pour ${completed} élève(s)`:" comme brouillon"} · P${epsTestPeriod}`;
  } catch (e) {
    document.getElementById("epsSaveMsg").textContent = "Échec de l'enregistrement : " + e.message;
  }
}

async function openGenericTestSession(sessionId,key){const test=EpsTests.TESTS[key],saved=epsGenericSessions.find(s=>String(s.id)===String(sessionId))||await lireTable("eps_test_sessions",`eps_test_sessions?id=eq.${sessionId}&select=*`).then(r=>r[0]);if(!saved)return;const rows=await lireTable("eps_test_results",`eps_test_results?session_id=eq.${sessionId}&deleted=eq.false&select=*`,{ou:r=>String(r.session_id)===String(sessionId)&&!r.deleted});epsTestStarted=true;epsGenericSessionId=saved.id;epsGenericSessionRecord=saved;epsGenericResultRecords={};epsGenericValues={};epsGenericGroupAssignments={};epsGenericColors={};let maxGroup=1;rows.forEach(r=>{epsGenericResultRecords[r.student_id]=r;epsGenericValues[r.student_id]=String(r.result_unit||'').includes('brouillon')?'':String(r.input_value??'');const g=+String(r.input_unit||'').match(/^group:(\d+)/)?.[1]||1;epsGenericGroupAssignments[r.student_id]=g;maxGroup=Math.max(maxGroup,g);const u=String(r.input_unit||'');const modeVu=u.match(/mode:(note|couleur)/)?.[1];if(modeVu){epsGenericMode=modeVu;epsGenericModeChoisi=true}const couleurVue=u.match(/couleur:([a-z-]+)/)?.[1];if(couleurVue)epsGenericColors[r.student_id]=couleurVue});epsGenericGroupCount=maxGroup;epsGenericActiveGroup=0;await drawEpsTests()}
async function deleteGenericTestSession(sessionId,key){if(!(await EpsDialog.confirm("Supprimer ce test et ses résultats ?")))return;const saved=epsGenericSessions.find(s=>String(s.id)===String(sessionId));if(saved)await enregistrerLigne("eps_test_sessions",{...saved,deleted:true,updated_at:new Date().toISOString()});if(String(epsGenericSessionId)===String(sessionId)){epsGenericSessionId=null;epsGenericSessionRecord=null;epsGenericResultRecords={};epsGenericValues={}}await drawEpsTestBody(key)}

// ---- Tests VMA (miroir de VmaTestScreen) ----
let vmaProtocol = "VAMEVAL";
let vmaStarted = false;
let vmaRenderRevision = 0;
let vmaSessionId=null,vmaSessionRecord=null,vmaResultRecords={},vmaValues={},vmaGroupCount=1,vmaActiveGroup=0,vmaGroupAssignments={},vmaSessions=[];
// Meme principe que les autres tests : la mesure se releve toujours, l'appreciation peut etre
// une pastille de couleur plutot qu'une VMA chiffree (couleur d'office en 6e).
let vmaMode="note",vmaColors={},vmaModeChoisi=false,vmaModeClasse=null;

async function renderVmaTest() {
  vmaStarted = false;
  await loadToolClasses();
  await loadToolStudents(toolClassId);
  await drawVmaTest();
}

async function drawVmaTest() {
  const revision = ++vmaRenderRevision;
  const proto = EpsTests.VMA_PROTOCOLS.find(p => p.key === vmaProtocol);
  if(!vmaSessionId&&!vmaModeChoisi&&vmaModeClasse!==toolClassId){vmaMode=socleModeParDefaut(toolClassId);vmaModeClasse=toolClassId}
  const cible = onRealClass() ? toolStudents : [{ id: FREE_USE, first_name: "Participant", last_name: "libre" }];
  if(onRealClass())vmaSessions=await lireTable('eps_test_sessions',`eps_test_sessions?class_id=eq.${toolClassId}&period_number=eq.${epsTestPeriod}&test_name=like.Test%20VMA*&deleted=eq.false&select=*&order=created_at.desc`,{ou:r=>String(r.class_id)===String(toolClassId)&&+r.period_number===+epsTestPeriod&&String(r.test_name||'').startsWith('Test VMA')&&!r.deleted,trier:(a,b)=>(b.created_at||0)-(a.created_at||0)});else vmaSessions=[];
  if (revision !== vmaRenderRevision) return;
  const groupOf=s=>Number(vmaGroupAssignments[s.id])||0;
  const visible=onRealClass()&&vmaActiveGroup?cible.filter(s=>groupOf(s)===vmaActiveGroup):cible;
  const groups=onRealClass()?`<div class="running-group-tabs"><button class="${vmaActiveGroup===0?'':'secondary'}" data-vma-group="0">Tous</button>${Array.from({length:vmaGroupCount},(_,i)=>`<button class="${vmaActiveGroup===i+1?'':'secondary'}" data-vma-group="${i+1}">Groupe ${i+1}</button>`).join('')}<label>Groupes<select id="vmaGroupCount">${[1,2,3,4,5,6,7,8].map(n=>`<option value="${n}" ${n===vmaGroupCount?'selected':''}>${n===1?'Sans groupe':n+' groupes'}</option>`).join('')}</select></label></div>`:'';
  const saved=onRealClass()?`<section class="field-tool-card evaluation-history-card"><h3>Tests VMA enregistrés</h3>${evaluationHistoryHtml(vmaSessions,vmaSessionId,'data-vma-session','data-vma-delete','Aucun test VMA enregistré')}</section>`:'';

  toolPanel.innerHTML = toolHeader("Tests VMA", "VAMEVAL, Leger-Boucher, Cooper et demi-Cooper")
    + `<section id="vmaPreparation" ${vmaStarted?'hidden':''}>` + toolRosterHtml()
    + `<label>Période<select id="vmaPeriod">${Array.from({length:planningPeriodCount(toolClasses.find(c=>c.id===toolClassId)?.grade)},(_,i)=>`<option value="${i+1}" ${i+1===epsTestPeriod?'selected':''}>P${i+1}</option>`).join('')}</select></label><div class="toolActions" style="margin-top:10px">${EpsTests.VMA_PROTOCOLS.map(p =>
        `<button class="${p.key === vmaProtocol ? "" : "secondary"}" data-vma-proto="${p.key}">${p.label}</button>`).join("")}</div>
      <div class="card" style="background:#F2F8FF"><strong>${proto.label}</strong><div class="muted">${proto.hint}</div></div>
      <div class="field-tool-row">${socleSelecteurModeHtml(vmaMode,"vmaMode")}</div>
      </section>${groups}
      <button id="${vmaStarted?'vmaEditPreparation':'vmaBegin'}" class="secondary">${vmaStarted?'Modifier la préparation ou les groupes':'Commencer le test'}</button>
      <section id="vmaResults" ${vmaStarted?'':'hidden'}><div class="fitness-web">${socleTableauHtml(
        [...(onRealClass()&&vmaGroupCount>1?[{titre:"Groupe"}]:[]),{titre:vmaProtocol.includes("Cooper")?"Distance (m)":"Palier",aide:"Mesure relevée"}],
        visible.map(s=>({eleve:s,
          sousTitre:onRealClass()&&vmaGroupCount>1?`Groupe ${groupOf(s)}`:"",
          cellules:[
            ...(onRealClass()&&vmaGroupCount>1?[`<select data-vma-student-group="${s.id}">${Array.from({length:vmaGroupCount},(_,i)=>`<option value="${i+1}" ${groupOf(s)===i+1?'selected':''}>${i+1}</option>`).join('')}</select>`]:[]),
            `<input type="text" inputmode="decimal" data-vma-input="${s.id}" value="${vmaValues[s.id]??''}">`
          ],
          total:vmaMode==="couleur"
            ? socleCouleurCelluleHtml(vmaColors[s.id],`data-vma-couleur="${s.id}"`)
            : `<span data-vma-out="${s.id}">—</span>`})),
        vmaMode==="couleur"?"Appréciation":"VMA")}</div>
      ${onRealClass() ? `<div class="tool-savebar evaluation-actionbar"><button id="vmaSaveBtn">💾 Enregistrer</button><button class="secondary" id="vmaNewBtn">＋ Nouvelle saisie</button><button class="secondary" id="vmaResumeBtn">↻ Retrouver</button><button class="secondary" id="vmaExportBtn">▦ Exporter</button></div><div class="tool-dangerbar"><button class="danger" id="vmaResetBtn">↺ Réinitialiser les résultats</button></div>` : ""}
      <div class="ok" id="vmaSaveMsg"></div></section>${saved}`;

  bindToolClose();
  bindToolRoster(()=>{vmaSessionId=null;vmaSessionRecord=null;vmaResultRecords={};vmaValues={};vmaGroupAssignments={};vmaGroupCount=1;vmaActiveGroup=0;drawVmaTest()});
  document.getElementById('toolClass').addEventListener('change',()=>{const begin=document.getElementById('vmaBegin');if(begin)begin.disabled=true});
  document.getElementById('vmaPeriod').onchange=e=>{epsTestPeriod=+e.target.value;drawVmaTest()};
  document.getElementById('vmaBegin')?.addEventListener('click',()=>{vmaStarted=true;drawVmaTest()});
  document.getElementById('vmaEditPreparation')?.addEventListener('click',()=>{vmaStarted=false;drawVmaTest()});
  toolPanel.querySelectorAll("[data-vma-proto]").forEach(b =>
    b.onclick = () => { vmaProtocol = b.dataset.vmaProto; drawVmaTest(); });

  const refresh = () => {
    let ready = 0;
    toolPanel.querySelectorAll("[data-vma-input]").forEach(input => {
      const v = toolNumber(input.value);
      const out = toolPanel.querySelector(`[data-vma-out="${input.dataset.vmaInput}"]`);
      if (v == null) { if (out) out.textContent = "—"; return; }
      const vma = EpsTests.computeVma(vmaProtocol, v);
      if (out) out.textContent = `VMA : ${EpsTests.fr(vma, 1)} km/h · VO₂max ${EpsTests.fr(vma * 3.5, 0)}`;
      ready++;
    });
    const btn = document.getElementById("vmaSaveBtn");
    if (btn) btn.disabled = false;
  };
  toolPanel.querySelectorAll("[data-vma-input]").forEach(i => i.oninput = () => {vmaValues[i.dataset.vmaInput]=i.value;refresh()});
  refresh();

  const saveBtn = document.getElementById("vmaSaveBtn");
  if (saveBtn) saveBtn.onclick = ()=>saveVmaResults(false);
  const newButton=document.getElementById('vmaNewBtn');if(newButton)newButton.onclick=async()=>{if(!(await EpsDialog.confirm('Commencer une nouvelle saisie ? Enregistrez auparavant les résultats à conserver.')))return;vmaSessionId=null;vmaSessionRecord=null;vmaResultRecords={};vmaValues={};vmaColors={};await drawVmaTest()};
  const resumeButton=document.getElementById('vmaResumeBtn');if(resumeButton)resumeButton.onclick=()=>{const history=toolPanel.querySelector('.evaluation-history');if(history){history.open=true;history.scrollIntoView({behavior:'smooth',block:'nearest'})}};
  const exportButton=document.getElementById('vmaExportBtn');if(exportButton)exportButton.onclick=()=>{const groups=globalThis.EpsCommonGroups?.read('vma'),groupName=id=>groups?.groups.find(g=>String(g.id)===String(groups.assignments[id]))?.name||'';EpsToolWorkflow.csv('vma-resultats.csv',[['Élève','Groupe','Protocole','Mesure','VMA km/h'],...toolStudents.map(student=>{const value=toolNumber(vmaValues[student.id]);return [studentLabel(student),groupName(student.id),vmaProtocol,vmaValues[student.id]??'',value==null?'':EpsTests.fr(EpsTests.computeVma(vmaProtocol,value),1)]})])};
  const count=document.getElementById('vmaGroupCount');if(count)count.onchange=()=>{vmaGroupCount=+count.value;vmaActiveGroup=0;drawVmaTest()};
  toolPanel.querySelectorAll('[data-vma-group]').forEach(b=>b.onclick=()=>{vmaActiveGroup=+b.dataset.vmaGroup;drawVmaTest()});
  toolPanel.querySelectorAll('[data-vma-student-group]').forEach(s=>s.onchange=()=>{vmaGroupAssignments[s.dataset.vmaStudentGroup]=+s.value;drawVmaTest()});
  // Pastille de couleur et remise a zero, comme dans les autres tests.
  toolPanel.querySelectorAll('[data-vma-couleur]').forEach(b=>b.onclick=()=>{const id=b.dataset.vmaCouleur;vmaColors[id]=socleCouleurSuivante(vmaColors[id]);drawVmaTest()});
  const modeSel=document.getElementById('vmaMode');if(modeSel)modeSel.onchange=e=>{vmaMode=e.target.value;vmaModeChoisi=true;drawVmaTest()};
  const raz=document.getElementById('vmaResetBtn');if(raz){raz.onclick=async()=>{if(!(await EpsDialog.confirm('Effacer les résultats ? Les groupes et les tests enregistrés sont conservés.')))return;const previous=structuredClone({id:vmaSessionId,record:vmaSessionRecord,records:vmaResultRecords,values:vmaValues,colors:vmaColors});vmaSessionId=null;vmaSessionRecord=null;vmaResultRecords={};vmaValues={};vmaColors={};await drawVmaTest();EpsToolWorkflow.offerUndo(async()=>{vmaSessionId=previous.id;vmaSessionRecord=previous.record;vmaResultRecords=previous.records;vmaValues=previous.values;vmaColors=previous.colors;await drawVmaTest()})}};
  toolPanel.querySelectorAll('[data-vma-session]').forEach(b=>b.onclick=()=>openVmaSession(b.dataset.vmaSession));toolPanel.querySelectorAll('[data-vma-delete]').forEach(b=>b.onclick=()=>deleteVmaSession(b.dataset.vmaDelete));
}

async function saveVmaResults(asNew=false) {
  const rows = [];
  toolStudents.forEach(student => {
    const v = toolNumber(vmaValues[student.id]);
    rows.push({ studentId: student.id, input: v, value:v==null?0:EpsTests.computeVma(vmaProtocol, v),draft:v==null });
  });

  const cls = toolClasses.find(c => c.id === toolClassId);
  const sessionId = asNew||!vmaSessionId?crypto.randomUUID():vmaSessionId;
  const unite = vmaProtocol.includes("Cooper") ? "Distance (m)" : "Palier";
  try {
    const now=new Date().toISOString(),sessionRow=asNew||!vmaSessionRecord?{
      id: sessionId, user_id: session.user_id, class_id: toolClassId,
      period_number: epsTestPeriod, test_name: "Test VMA · " + vmaProtocol, created_at: Date.now(),
      class_label: cls ? cls.name : "", updated_at: now, deleted: false
    }:{...vmaSessionRecord,test_name:"Test VMA · "+vmaProtocol,updated_at:now,deleted:false};await enregistrerLigne('eps_test_sessions',sessionRow);const kept=new Set();for(const r of rows){const old=!asNew?vmaResultRecords[r.studentId]:null,id=old?.id||crypto.randomUUID();kept.add(String(id));await enregistrerLigne('eps_test_results',{
      ...(old||{}),id, user_id: old?.user_id||session.user_id, session_id: sessionId,
      student_id: r.studentId, input_value: r.input??0, result_value: r.value,
      input_unit: `group:${vmaGroupAssignments[r.studentId]??0}|${unite}|workflow:${EpsCommonGroups.encode("vma")}|mode:${vmaMode}|couleur:${vmaColors[r.studentId]||""}`,
      result_unit:r.draft?"brouillon":"km/h VMA",
      updated_at: now, deleted: false
    })}if(!asNew)for(const old of Object.values(vmaResultRecords))if(!kept.has(String(old.id)))await enregistrerLigne('eps_test_results',{...old,deleted:true,updated_at:now});vmaSessionId=sessionId;vmaSessionRecord=sessionRow;await drawVmaTest();await openVmaSession(sessionId);document.getElementById("vmaSaveMsg").textContent = `${rows.length} résultat(s) enregistré(s)${rows.length?'':' · brouillon'}.`;
  } catch (e) {
    document.getElementById("vmaSaveMsg").textContent = "Échec de l'enregistrement : " + e.message;
  }
}
async function openVmaSession(id){const saved=vmaSessions.find(s=>String(s.id)===String(id));if(!saved)return;vmaProtocol=String(saved.test_name||'').split(' · ')[1]||'VAMEVAL';const rows=await lireTable('eps_test_results',`eps_test_results?session_id=eq.${id}&deleted=eq.false&select=*`,{ou:r=>String(r.session_id)===String(id)&&!r.deleted});vmaSessionId=saved.id;vmaSessionRecord=saved;vmaResultRecords={};vmaValues={};vmaGroupAssignments={};vmaGroupCount=1;rows.forEach(r=>{vmaResultRecords[r.student_id]=r;vmaValues[r.student_id]=String(r.result_unit||'').includes('brouillon')?'':String(r.input_value??'');const g=+String(r.input_unit||'').match(/^group:(\d+)/)?.[1]||1;vmaGroupAssignments[r.student_id]=g;vmaGroupCount=Math.max(vmaGroupCount,g)});vmaActiveGroup=0;await drawVmaTest()}
async function deleteVmaSession(id){if(!(await EpsDialog.confirm('Supprimer ce test VMA et ses résultats ?')))return;const saved=vmaSessions.find(s=>String(s.id)===String(id));if(saved)await enregistrerLigne('eps_test_sessions',{...saved,deleted:true,updated_at:new Date().toISOString()});if(String(vmaSessionId)===String(id)){vmaSessionId=null;vmaSessionRecord=null;vmaResultRecords={};vmaValues={}}await drawVmaTest()}

// ---- Savoir Nager (miroir de SwimCertificateScreen) ----
const swimValidations = {};

async function renderSwimCertificate(options = {}) {
  const owner = session?.user_id, panel = toolPanel, token = panel.__epsSearchOpenToken;
  const isCurrent = () => session?.user_id === owner && toolPanel === panel && panel.__epsSearchOpenToken === token && (!options.isCurrent || options.isCurrent());
  await loadToolClasses({ isCurrent });
  if (!isCurrent()) return false;
  await loadToolStudents(toolClassId, { isCurrent });
  if (!isCurrent()) return false;
  drawSwimCertificate();
}

function drawSwimCertificate() {
  const cible = onRealClass() ? toolStudents : [{ id: FREE_USE, first_name: "Participant", last_name: "libre" }];

  // Dix etapes, donc dix colonnes : c'est exactement le cas ou la colonne des noms doit rester
  // en vue pendant qu'on fait defiler le parcours.
  toolPanel.innerHTML = toolHeader("Savoir Nager", "Valider les 10 étapes du parcours en sécurité")
    + toolRosterHtml()
    + `<div class="fitness-web">${socleTableauHtml(
        EpsTests.SWIM_STEPS.map((label,i)=>({titre:`${i+1}`,aide:label})),
        cible.map(s=>{const done=swimValidations[s.id]||[],score=done.length;return {eleve:s,
          sousTitre:score===10?"Attestation validée":`${score}/10 étapes`,
          cellules:EpsTests.SWIM_STEPS.map((_,i)=>`<input type="checkbox" data-swim="${s.id}" data-step="${i}" ${done.includes(i)?"checked":""} style="width:auto">`),
          total:`<span style="color:${score===10?"#2E8B57":"#E67E22"}">${score}/10</span>`}}),
        "Parcours")}</div>`
    + `<div class="running-save-actions"><button class="secondary" id="swimPrintBtn">Attestation (impression / PDF)</button><button class="danger" id="swimResetBtn">↺ Réinitialiser toutes les données</button></div>`;

  bindToolClose();
  bindToolRoster(drawSwimCertificate);
  toolPanel.querySelectorAll("[data-swim]").forEach(box => box.onchange = () => {
    const id = box.dataset.swim, step = Number(box.dataset.step);
    const done = swimValidations[id] || [];
    swimValidations[id] = box.checked ? [...done, step] : done.filter(x => x !== step);
    drawSwimCertificate();
  });
  document.getElementById("swimPrintBtn").onclick = () => window.print();
  document.getElementById("swimResetBtn").onclick = async () => {
    if (!(await EpsDialog.confirm("Effacer toutes les étapes validées et répartir de zéro ?"))) return;
    Object.keys(swimValidations).forEach(k => delete swimValidations[k]);
    drawSwimCertificate();
  };
}

// ---- Aptitudes physiques 6e (miroir de Grade6AptitudesScreen) ----
const aptitudeValues = {};
// Outil de 6e : la couleur est le mode naturel ici, mais reste modifiable.
let aptitudeMode = "couleur", aptitudeColors = {}, aptitudeModeChoisi = false;

async function renderAptitudes() {
  await loadToolClasses();
  await loadToolStudents(toolClassId);
  drawAptitudes();
}

function drawAptitudes() {
  const cible = onRealClass() ? toolStudents : [{ id: FREE_USE, first_name: "Participant", last_name: "libre" }];

  // Tableau du socle : trois criteres en colonnes, les noms restent en vue.
  const champs = [["sprint","30 m","secondes"],["endurance","Palier","endurance"],["jump","Saut","cm"]];
  toolPanel.innerHTML = toolHeader("Aptitudes physiques 6e", "Sprint 30 m, endurance et saut sans élan")
    + toolRosterHtml()
    + `<div class="card" style="background:#FFF7E8"><div class="muted">Barèmes : sprint satisfaisant &lt; 6,00 s · endurance satisfaisante palier ≥ 4 · saut satisfaisant &gt; 140 cm</div></div>`
    + `<div class="field-tool-row">${socleSelecteurModeHtml(aptitudeMode,"aptitudeMode")}</div>`
    + `<div class="fitness-web aptitude-worksheet"><p class="aptitude-scroll-hint">Nom fixe · faites glisser les colonnes →</p>${socleTableauHtml(
        champs.map(([,titre,aide])=>({titre,aide})),
        cible.map(s=>{const v=aptitudeValues[s.id]||{};return {eleve:s,
          cellules:champs.map(([cle])=>`<input type="text" inputmode="decimal" data-apt="${s.id}" data-field="${cle}" value="${v[cle]||""}">`),
          total:aptitudeMode==="couleur"
            ? socleCouleurCelluleHtml(aptitudeColors[s.id],`data-apt-couleur="${s.id}"`)
            : `<span data-apt-out="${s.id}">—</span>`}}),
        aptitudeMode==="couleur"?"Appréciation":"Niveaux")}</div>`
    + `<div class="running-save-actions"><button class="danger" id="aptResetBtn">↺ Réinitialiser toutes les données</button></div>`;

  bindToolClose();
  bindToolRoster(drawAptitudes);
  document.getElementById("aptitudeMode").onchange=e=>{aptitudeMode=e.target.value;aptitudeModeChoisi=true;drawAptitudes()};
  document.getElementById("aptResetBtn").onclick=async ()=>{if(!(await EpsDialog.confirm("Effacer toutes les saisies et répartir de zéro ?")))return;Object.keys(aptitudeValues).forEach(k=>delete aptitudeValues[k]);aptitudeColors={};drawAptitudes()};
  toolPanel.querySelectorAll("[data-apt-couleur]").forEach(b=>b.onclick=()=>{const id=b.dataset.aptCouleur;aptitudeColors[id]=socleCouleurSuivante(aptitudeColors[id]);drawAptitudes()});

  const niveau = (champ, brut) => {
    const n = toolNumber(brut);
    return n == null ? "—" : EpsTests.APTITUDE_LEVELS[champ](n);
  };
  const refresh = () => {
    cible.forEach(s => {
      const v = aptitudeValues[s.id] || {};
      const out = toolPanel.querySelector(`[data-apt-out="${s.id}"]`);
      if (out) out.textContent = `${niveau("sprint", v.sprint)} · ${niveau("endurance", v.endurance)} · ${niveau("jump", v.jump)}`;
    });
  };
  toolPanel.querySelectorAll("[data-apt]").forEach(input => input.oninput = () => {
    const id = input.dataset.apt;
    aptitudeValues[id] = Object.assign({}, aptitudeValues[id], { [input.dataset.field]: input.value });
    refresh();
  });
  refresh();
}

// ---- Marqueur d'impacts (miroir de ImpactMarkerScreen) ----
// Le terrain est dessine sur canvas ; chaque clic pose un impact, et le mode suppression
// retire le point le plus proche.
let impactSport = "Badminton";
let impactPoints = [];
let impactDeleteMode = false;
// Les impacts se relevaient sans jamais dire de qui : l'outil n'avait aucun choix de classe.
// Chaque eleve a desormais son propre releve, qu'on retrouve en le choisissant dans la liste.
let impactEleveId = null, impactParEleve = {};

async function renderImpactMarker() {
  await loadToolClasses();
  await loadToolStudents(toolClassId);
  drawImpactMarker();
}

function drawImpactMarker() {
  // Le releve affiche est celui de l'eleve choisi ; sans classe, c'est un releve unique.
  if (onRealClass()) {
    if (!toolStudents.some(s => String(s.id) === String(impactEleveId))) impactEleveId = toolStudents[0]?.id || null;
    impactPoints = impactParEleve[impactEleveId] = impactParEleve[impactEleveId] || [];
  }
  toolPanel.innerHTML = toolHeader("Marqueur d'impacts", "Visualiser précisément les zones jouées")
    + toolRosterHtml()
    + (onRealClass() && toolStudents.length
      ? `<div class="field-tool-row"><label>Élève<select id="impactEleve">${toolStudents.map(s =>
          `<option value="${s.id}"${String(s.id) === String(impactEleveId) ? " selected" : ""}>${studentLabel(s)} · ${(impactParEleve[s.id]||[]).length} impact(s)</option>`).join("")}</select></label></div>`
      : "")
    + `<div class="toolActions">${["Badminton", "Tennis", "Tennis de table"].map(s =>
        `<button class="${s === impactSport ? "" : "secondary"}" data-impact-sport="${s}">${s}</button>`).join("")}</div>
      <canvas id="impactCanvas" width="640" height="360" style="width:100%; margin-top:12px; border-radius:12px; cursor:crosshair; background:#EAF6E4"></canvas>
      <div class="toolActions" style="margin-top:10px">
        <button class="${impactDeleteMode ? "" : "secondary"}" id="impactDelete">${impactDeleteMode ? "Fin suppression" : "Supprimer un point"}</button>
        <button class="secondary" id="impactUndo">Annuler</button>
        <button class="danger" id="impactClear">↺ Réinitialiser toutes les données</button>
      </div>
      <div class="muted" id="impactCount" style="margin-top:8px"></div>`;

  bindToolClose();
  bindToolRoster(() => { impactEleveId = null; drawImpactMarker(); });
  const choixEleve = document.getElementById("impactEleve");
  if (choixEleve) choixEleve.onchange = () => { impactEleveId = choixEleve.value; drawImpactMarker(); };
  const canvas = document.getElementById("impactCanvas");
  const ctx = canvas.getContext("2d");

  const draw = () => {
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#EAF6E4"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#428B55"; ctx.lineWidth = 5; ctx.strokeRect(0, 0, w, h);
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    if (impactSport !== "Badminton") {
      ctx.lineWidth = 2;
      [0.22, 0.78].forEach(x => { ctx.beginPath(); ctx.moveTo(w * x, 0); ctx.lineTo(w * x, h); ctx.stroke(); });
    }
    impactPoints.forEach(p => {
      ctx.fillStyle = "#FF7043"; ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 3; ctx.stroke();
    });
    document.getElementById("impactCount").textContent =
      `${impactPoints.length} impact(s) · touchez le terrain pour ajouter un point`;
  };

  canvas.onclick = e => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (canvas.width / r.width);
    const y = (e.clientY - r.top) * (canvas.height / r.height);
    if (impactDeleteMode) {
      let best = -1, bestDist = Infinity;
      impactPoints.forEach((p, i) => {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestDist) { bestDist = d; best = i; }
      });
      if (best >= 0 && bestDist < 45) impactPoints.splice(best, 1);
    } else {
      impactPoints.push({ x, y });
    }
    draw();
  };

  toolPanel.querySelectorAll("[data-impact-sport]").forEach(b =>
    b.onclick = () => { impactSport = b.dataset.impactSport; viderReleve(); drawImpactMarker(); });
  document.getElementById("impactDelete").onclick = () => { impactDeleteMode = !impactDeleteMode; drawImpactMarker(); };
  document.getElementById("impactUndo").onclick = () => { impactPoints.pop(); draw(); };
  document.getElementById("impactClear").onclick = async () => {
    if (!(await EpsDialog.confirm(onRealClass() ? "Effacer les impacts de cet élève ?" : "Effacer tous les impacts relevés ?"))) return;
    viderReleve(); drawImpactMarker();
  };
  function viderReleve() {
    impactPoints.length = 0;
    if (onRealClass() && impactEleveId) impactParEleve[impactEleveId] = impactPoints;
  }
  draw();
}

// ---- Vitesse, passages (miroir de SpeedTrackerScreen) ----
// Depart commun pour un groupe, un clic par eleve a son passage, puis la courbe des
// vitesses successives.
let speedGroups = {};
let speedGroupCount = 2;
let speedActiveGroup = 1;
let speedDistance = 30;
// Appreciation en couleur, comme dans les autres outils (d'office en 6e, modifiable).
let speedMode = "note", speedColors = {}, speedModeChoisi = false, speedModeClasse = null;
let speedRunning = false;
let speedStartedAt = 0;
let speedTimes = {};

async function renderSpeedTracker() {
  await loadToolClasses();
  await loadToolStudents(toolClassId);
  drawSpeedTracker();
}

function drawSpeedTracker() {
  const cible = onRealClass() ? toolStudents : [{ id: FREE_USE, first_name: "Participant", last_name: "libre" }];
  cible.forEach(s => { if (speedGroups[s.id] == null) speedGroups[s.id] = 1; });
  const groupe = cible.filter(s => !speedActiveGroup || speedGroups[s.id] === speedActiveGroup);

  const chips = [];
  for (let g = 1; g <= speedGroupCount; g++) {
    chips.push(`<button class="periodChip${g === speedActiveGroup ? " active" : ""}" data-speed-group="${g}">Groupe ${g}</button>`);
  }

  toolPanel.innerHTML = toolHeader("Vitesse – passages", "Départ commun, releve individuel et courbe d'évolution")
    + toolRosterHtml()
    + `<div class="row">
        <div><label>Distance (m)</label><input type="number" id="speedDistance" value="${speedDistance}" min="1"></div>
        <div><label>Nombre de groupes</label><input type="number" id="speedGroupCount" value="${speedGroupCount}" min="1"></div>
      </div>
      <div class="field-tool-row">${socleSelecteurModeHtml(speedMode,"speedMode")}</div>
      <label>Répartir les élèves</label>
      <div class="fitness-web">${socleTableauHtml(
        [{titre:"Groupe"},{titre:"Passages",aide:"Relevés"}],
        cible.map(s=>{const t=speedTimes[s.id]||[];return {eleve:s,
          sousTitre:`Groupe ${speedGroups[s.id]||1}`,
          cellules:[
            `<select data-speed-assign="${s.id}">${Array.from({length:speedGroupCount},(_,i)=>i+1).map(g=>`<option value="${g}"${speedGroups[s.id]===g?" selected":""}>G${g}</option>`).join("")}</select>`,
            t.length?t.map(x=>x.toFixed(2)+" s").join("<br>"):"—"
          ],
          total:speedMode==="couleur"
            ? socleCouleurCelluleHtml(speedColors[s.id],`data-speed-couleur="${s.id}"`)
            : (t.length?`${(Math.max(...t.map((time,i)=>time-(t[i-1]||0)).filter(d=>d>0).map(d=>speedDistance/d*3.6),0)).toFixed(1)} km/h`:"—")}}),
        speedMode==="couleur"?"Appréciation":"Vitesse max")}</div>
      <label>Groupe à chronométrer</label>
      <div class="periodBar" style="display:flex">${chips.join("")}</div>
      <button id="speedStartBtn" ${speedRunning ? "disabled" : ""}>Démarrer le groupe ${speedActiveGroup}</button>
      ${speedRunning ? `<div class="toolDisplay" id="speedClock">0.00 s</div>
        <div class="toolActions">${groupe.map(s => `<button data-speed-hit="${s.id}">${studentLabel(s)} · passage ${(speedTimes[s.id] || []).length + 1}</button>`).join("")}</div>
        <button class="secondary" id="speedStopBtn">Arrêter</button>` : ""}
      <div id="speedResults" style="margin-top:12px"></div>
      <div class="running-save-actions"><button class="danger" id="speedResetBtn">↺ Réinitialiser toutes les données</button></div>`;

  bindToolClose();
  bindToolRoster(drawSpeedTracker);

  document.getElementById("speedDistance").onchange = e => { speedDistance = Math.max(1, +e.target.value || 30); drawSpeedTracker(); };
  document.getElementById("speedGroupCount").onchange = e => {
    speedGroupCount = Math.max(1, +e.target.value || 1);
    if (speedActiveGroup > speedGroupCount) speedActiveGroup = speedGroupCount;
    drawSpeedTracker();
  };
  toolPanel.querySelectorAll("[data-speed-assign]").forEach(sel =>
    sel.onchange = () => { speedGroups[sel.dataset.speedAssign] = Number(sel.value); drawSpeedTracker(); });
  toolPanel.querySelectorAll("[data-speed-group]").forEach(b =>
    b.onclick = () => { if (!speedRunning) { speedActiveGroup = Number(b.dataset.speedGroup); drawSpeedTracker(); } });

  document.getElementById("speedStartBtn").onclick = () => {
    speedRunning = true; speedStartedAt = performance.now();
    drawSpeedTracker();
    const tick = () => {
      if (!speedRunning) return;
      const el = document.getElementById("speedClock");
      if (el) el.textContent = ((performance.now() - speedStartedAt) / 1000).toFixed(2) + " s";
      requestAnimationFrame(tick);
    };
    tick();
  };
  const stop = document.getElementById("speedStopBtn");
  if (stop) stop.onclick = () => { speedRunning = false; drawSpeedTracker(); };

  toolPanel.querySelectorAll("[data-speed-hit]").forEach(b => b.onclick = () => {
    const id = b.dataset.speedHit;
    const seconds = (performance.now() - speedStartedAt) / 1000;
    (speedTimes[id] = speedTimes[id] || []).push(seconds);
    drawSpeedTracker();
  });

  // Couleur d'office en 6e tant que rien n'a ete choisi a la main.
  if(!speedModeChoisi&&speedModeClasse!==toolClassId){speedMode=socleModeParDefaut(toolClassId);speedModeClasse=toolClassId}
  document.getElementById("speedMode").onchange=e=>{speedMode=e.target.value;speedModeChoisi=true;drawSpeedTracker()};
  toolPanel.querySelectorAll("[data-speed-couleur]").forEach(b=>b.onclick=()=>{const id=b.dataset.speedCouleur;speedColors[id]=socleCouleurSuivante(speedColors[id]);drawSpeedTracker()});
  document.getElementById("speedResetBtn").onclick=async ()=>{if(!(await EpsDialog.confirm("Effacer tous les passages et tous les groupes du travail en cours pour répartir de zéro ?")))return;speedTimes={};speedColors={};speedGroups={};speedGroupCount=1;speedActiveGroup=1;speedRunning=false;drawSpeedTracker()};

  drawSpeedResults(groupe);
}

function drawSpeedResults(groupe) {
  const host = document.getElementById("speedResults");
  const avecTemps = groupe.filter(s => (speedTimes[s.id] || []).length);
  if (!avecTemps.length) { host.innerHTML = ""; return; }

  host.innerHTML = `<h2 style="font-size:15px; margin:0 0 8px">Résultats du groupe</h2>`
    + avecTemps.map(s => {
        const temps = speedTimes[s.id];
        // Chaque passage part du depart commun : la duree du passage est l'ecart au
        // passage precedent, pas le temps absolu.
        const vitesses = temps.map((t, i) => {
          const duree = i === 0 ? t : t - temps[i - 1];
          return duree > 0 ? (speedDistance / duree) * 3.6 : 0;
        });
        return `<div class="card" style="padding:10px">
          <strong>${studentLabel(s)}</strong>
          <div class="muted">${vitesses.map((v, i) => `P${i + 1} : ${EpsTests.fr(v, 1)} km/h`).join(" · ")}</div>
          <canvas data-speed-chart="${s.id}" width="420" height="90" style="width:100%; margin-top:6px"></canvas>
        </div>`;
      }).join("")
    + `<button class="secondary" id="speedReset">Effacer les passages</button>`;

  document.getElementById("speedReset").onclick = () => { speedTimes = {}; drawSpeedTracker(); };

  avecTemps.forEach(s => {
    const canvas = host.querySelector(`[data-speed-chart="${s.id}"]`);
    const temps = speedTimes[s.id];
    const vitesses = temps.map((t, i) => {
      const duree = i === 0 ? t : t - temps[i - 1];
      return duree > 0 ? (speedDistance / duree) * 3.6 : 0;
    });
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height, pad = 8;
    ctx.clearRect(0, 0, w, h);
    const max = Math.max(...vitesses, 1);
    ctx.strokeStyle = "#087DCA"; ctx.lineWidth = 2; ctx.beginPath();
    vitesses.forEach((v, i) => {
      const x = pad + (vitesses.length === 1 ? (w - 2 * pad) / 2 : (i / (vitesses.length - 1)) * (w - 2 * pad));
      const y = h - pad - (v / max) * (h - 2 * pad);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.fillStyle = "#087DCA";
    vitesses.forEach((v, i) => {
      const x = pad + (vitesses.length === 1 ? (w - 2 * pad) / 2 : (i / (vitesses.length - 1)) * (w - 2 * pad));
      const y = h - pad - (v / max) * (h - 2 * pad);
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
    });
  });
}

// ---- Equipes ----
// L'outil vit dans teams-saved-web.js, charge apres ce fichier : c'est lui qui pose
// globalThis.renderTeamsTool. Une version existait aussi ici, mais elle etait ecrasee au
// chargement et n'a donc jamais rien affiche - elle est retiree plutot que laissee a tromper
// la prochaine lecture.
