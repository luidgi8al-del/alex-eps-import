/* Workflows communs : contexte explicite, groupes modifiables et sauvegardes reprises. */
(function () {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clone = v => structuredClone(v);
  let lastUndo=null;
  function offerUndo(restore, target=toolPanel) {
    document.getElementById('toolUndoNotice')?.remove();
    const account=session?.user_id,notice=document.createElement('div');notice.id='toolUndoNotice';notice.className='tool-undo-notice';notice.setAttribute('role','status');
    const classSelector='#toolClass,#wfClass,#modernClass,#fitnessClass,#swimObsClass,#gymObsClass,#twClass',classControl=target?.querySelector?.(classSelector),classValue=classControl?.value;let expected=null;
    try{expected=JSON.stringify(globalThis.EpsToolActionMenus?.documentData(target))}catch{}
    const anchor=target?.querySelector?.('.tool-savebar')||target,token=Symbol('undo');
    const valid=()=>session?.user_id===account&&target?.isConnected&&anchor?.isConnected&&target.querySelector?.(classSelector)?.value===classValue&&(!expected||JSON.stringify(globalThis.EpsToolActionMenus?.documentData(target))===expected);
    const restoreOnce=async()=>{if(lastUndo?.token!==token||!valid())throw Error('Le tableau ou le compte a changé. Vos nouvelles saisies sont conservées.');await restore();if(lastUndo?.token===token)lastUndo=null;globalThis.EpsToolSave?.dirty();notice.remove()};
    lastUndo={token,valid,restore:restoreOnce};
    const label=document.createElement('span');label.textContent='Modification effectuée';notice.append(label);
    const button=document.createElement('button');button.id='toolUndo';button.textContent='Annuler';notice.append(button);document.body.append(notice);
    const timer=setTimeout(()=>notice.remove(),12000);
    button.onclick=async()=>{button.disabled=true;clearTimeout(timer);try{await restoreOnce()}catch(e){label.textContent='Annulation non confirmée : '+e.message;button.disabled=false}};
  }
  const fr = v => Number(v).toLocaleString('fr-FR');
  const LEVELS = [['6A',5],['5C',4.5],['5B',4],['5A',3.5],['4C',3],['4B',2.5],['4A',2],['3C',1.5],['3B',1],['3A',0.5]];
  const PROGRESS = [['Voie réussie',5],['5e dégaine',4],['4e dégaine',3],['3e dégaine',2],['2e dégaine',1],['1re dégaine',0]];
  const CRITERIA = ['Placement précis des pieds','Bras tendus dans les phases adaptées','Poussée sur les jambes','Équilibre et placement du bassin','Lecture de la voie','Fluidité des déplacements'];
  function climbLevels(grade='SECONDE') {
    const shift={TROISIEME:0.5,QUATRIEME:1,CINQUIEME:1,SIXIEME:1.5}[grade];
    return LEVELS.map(([route,points])=>[route,Math.min(5,points+(typeof shift==='number'?shift:0))]);
  }
  function climbColor(score) {
    if(typeof score!=='number'||!Number.isFinite(score)||score<0||score>20)return null;
    return score>=16?{code:'vert-plus',label:'Vert +'}:score>=12?{code:'vert',label:'Vert'}:score>=8?{code:'orange',label:'Orange'}:{code:'rouge',label:'Rouge'};
  }
  function climbScore(v,grade='SECONDE') {
    if (!v || [v.progress,v.level,v.technique,v.belay].some(x => x === '' || x == null)) return null;
    const difficulty = climbLevels(grade).find(([l]) => l === v.level)?.[1];
    const p = Number(v.progress), t = Number(v.technique), b = Number(v.belay);
    if (difficulty == null || !PROGRESS.some(([,n])=>n===p) || ![t,b].every(n=>Number.isFinite(n)&&n>=0&&n<=5)) return null;
    return p+difficulty+t+b;
  }
  const periods = classId => {const c=toolClasses.find(c=>c.id===classId);return c?planningPeriodCount(c.grade):5};
  const className = id => toolClasses.find(c=>c.id===id)?.name || 'Usage libre';
  function csv(name,rows){EpsToolWorks.download(name,'\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(';')).join('\r\n'),'text/csv;charset=utf-8')}
  const initialFreeNames=new WeakMap();
  function stateFor(saved,defaults={}) {
    const state={groups:[],assignments:{},activeGroup:'',editGroups:false,inTest:!!saved,freeNames:'Participant libre',values:{},...clone(defaults),...clone(saved?.payload||{}),classId:saved?.classId||'',period:saved?.period||1,id:saved?.id||null,title:saved?.title||'',createdAt:saved?.createdAt||null};
    initialFreeNames.set(state,defaults.freeNames??'Participant libre');
    return state;
  }
  function hasClassWork(state) {
    const filled=value=>value!=null&&value!==false&&(typeof value==='object'?Object.values(value).some(filled):typeof value==='string'?value.trim()!=='':true);
    return !!(state.groups?.length||filled(state.assignments)||filled(state.values)||filled(state.scores)||(!state.classId&&state.freeNames!==(initialFreeNames.get(state)??'Participant libre')));
  }
  async function pupils(state) {
    if(state.classId){await loadToolStudents(state.classId);return [...toolStudents]}
    return state.freeNames.split('\n').map((n,i)=>({id:'free-'+i,first_name:n.trim(),last_name:''})).filter(s=>s.first_name);
  }
  function context(state) {return `<section class="field-tool-card wf-setup-context"><div class="field-tool-row"><label>Classe<select id="wfClass"><option value="">Usage libre (sans classe)</option>${toolClasses.map(c=>`<option value="${esc(c.id)}" ${c.id===state.classId?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><label>Période<select id="wfPeriod">${Array.from({length:periods(state.classId)},(_,i)=>`<option value="${i+1}" ${i+1===state.period?'selected':''}>P${i+1}</option>`).join('')}</select></label></div>${!state.classId?`<label>Participants libres (un nom par ligne)<textarea id="wfFree" rows="3">${esc(state.freeNames)}</textarea></label>`:''}</section>`;}
  function bindContext(state,draw,hasActiveWork=()=>false) {
    const select=document.getElementById('wfClass');select.onchange=async()=>{
      if(select.value===state.classId)return;
      if((hasClassWork(state)||hasActiveWork())&&!confirm('Changer de classe et commencer un nouveau travail ? Enregistrez auparavant les saisies à conserver.')){select.value=state.classId;return}
      toolPanel.inert=true;
      try{state.scores={};state.step=0;state.title='';state.classId=select.value;state.period=Math.min(state.period,periods(state.classId));state.id=null;state.createdAt=null;state.values={};state.groups=[];state.assignments={};state.activeGroup='';state.sessionId=null;state.resultIds={};state.inTest=false;await draw()}finally{toolPanel.inert=false}
    };
    document.getElementById('wfPeriod').onchange=e=>{state.period=+e.target.value};
    const free=document.getElementById('wfFree');if(free)free.onchange=()=>{state.freeNames=free.value;draw()};
  }
  function groupsHtml(state,students) {
    if(globalThis.EpsToolGroups)return EpsToolGroups.html(state,students);
    const library=state.inTest?'':globalThis.EpsClassGroups?.controls(state)||'';
    const defaultSize=Math.max(2,Math.min(10,+state.autoGroupSize||4));
    const selector=library+`<div class="field-tool-row"><label>Affichage<select id="wfGroup"><option value="">Sans groupe · ordre alphabétique</option>${state.groups.map(g=>`<option value="${esc(g.id)}" ${String(g.id)===String(state.activeGroup)?'selected':''}>${esc(g.name)}</option>`).join('')}</select></label>${state.groups.length?`<button id="wfEditGroups" class="secondary">✎ Modifier les groupes</button>`:''}</div>`;
    if(state.inTest)return `<section class="field-tool-card common-groups common-groups-ready">${selector}${state.groups.length?'':'<button id="wfEditGroups" class="secondary">✎ Créer / modifier les groupes</button>'}</section>`;
    if(state.groups.length&&!state.editGroups)return `<section class="field-tool-card common-groups common-groups-ready">${selector}<p class="muted">${state.groups.length} groupe(s) prêt(s). Les réglages sont repliés pendant l’utilisation.</p></section>`;
    return `<section class="field-tool-card common-groups common-groups-editing">${selector}<div class="common-group-presets"><span>Créer rapidement :</span>${[2,3,4].map(n=>`<button type="button" class="secondary" data-wf-group-preset="${n}">${n} groupes</button>`).join('')}</div><div class="common-group-auto"><label>Élèves par groupe<input id="wfAutoGroupSize" type="number" min="2" max="10" value="${defaultSize}"></label><button id="wfAutoGroups" class="secondary">Répartition automatique</button><button id="wfAddGroup" class="secondary">＋ Groupe libre</button></div><p class="muted">Pour ajouter, déplacer ou sortir un élève, choisissez son groupe dans la liste. « Non affecté » le sort de tous les groupes sans effacer ses résultats.</p><div data-wf-group-scroll>${state.groups.map(g=>`<div class="field-tool-row"><input aria-label="Nom du groupe" data-wf-group-name="${esc(g.id)}" value="${esc(g.name)}"><button class="danger" data-wf-group-delete="${esc(g.id)}">Supprimer ce groupe</button></div>`).join('')}${state.groups.length?`<div class="fitness-table-wrap"><table><thead><tr><th>Nom et prénom</th><th>Groupe</th></tr></thead><tbody>${students.map(s=>`<tr><td>${esc(studentLabel(s))}</td><td><select data-wf-assign="${esc(s.id)}"><option value="">Non affecté</option>${state.groups.map(g=>`<option value="${esc(g.id)}" ${String(state.assignments[s.id])===String(g.id)?'selected':''}>${esc(g.name)}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div><button id="wfFinishGroups">Revenir au test</button>`:'<p>Aucun groupe : tous les élèves restent affichés.</p>'}</div></section>`;
  }
  function bindGroups(state,draw) {
    if(globalThis.EpsToolGroups)return EpsToolGroups.bind(state,draw);
    globalThis.EpsClassGroups?.bind(state,toolStudents,draw);
    const redraw=async()=>{const pageY=scrollY,panelY=toolPanel.scrollTop,innerY=toolPanel.querySelector('[data-wf-group-scroll]')?.scrollTop||0;await draw();requestAnimationFrame(()=>{scrollTo(0,pageY);toolPanel.scrollTop=panelY;const inner=toolPanel.querySelector('[data-wf-group-scroll]');if(inner)inner.scrollTop=innerY})};
    document.getElementById('wfGroup').onchange=e=>{state.activeGroup=e.target.value;redraw()};
    document.getElementById('wfEditGroups')?.addEventListener('click',()=>{state.inTest=false;state.editGroups=true;redraw()});
    document.getElementById('wfFinishGroups')?.addEventListener('click',()=>{const used=new Set(Object.values(state.assignments).map(String));const empty=state.groups.find(g=>!used.has(String(g.id)));if(empty)return alert(`${empty.name} est vide. Ajoutez un élève ou supprimez ce groupe.`);state.editGroups=false;state.inTest=true;if(!state.activeGroup)state.activeGroup=state.groups[0]?.id||'';redraw()});
    if(document.getElementById('wfAddGroup'))document.getElementById('wfAddGroup').onclick=()=>{const name=prompt('Nom du groupe',`Groupe ${state.groups.length+1}`);if(!name?.trim())return;state.groups.push({id:crypto.randomUUID(),name:name.trim()});state.editGroups=true;redraw()};
    document.getElementById('wfAutoGroups')?.addEventListener('click',async()=>{const size=Math.max(2,Math.min(10,+document.getElementById('wfAutoGroupSize').value||4));if(state.groups.length&&!confirm('Remplacer les groupes actuels par une répartition automatique ? Les résultats sont conservés.'))return;const students=await pupils(state),previous=clone({groups:state.groups,assignments:state.assignments,activeGroup:state.activeGroup,autoGroupSize:state.autoGroupSize,editGroups:state.editGroups});state.autoGroupSize=size;const count=Math.max(1,Math.ceil(students.length/size));state.groups=Array.from({length:count},(_,i)=>({id:String(i+1),name:`Groupe ${i+1}`}));state.assignments={};students.forEach((student,index)=>state.assignments[student.id]=state.groups[Math.floor(index/size)]?.id||'');state.activeGroup=state.groups[0]?.id||'';state.editGroups=false;await redraw();offerUndo(async()=>{Object.assign(state,previous);await redraw()})});
    toolPanel.querySelectorAll('[data-wf-group-preset]').forEach(button=>button.onclick=async()=>{
      const count=+button.dataset.wfGroupPreset;
      if(state.groups.length&&!confirm(`Créer ${count} groupes ? Les affectations actuelles seront remplacées, mais les résultats seront conservés.`))return;
      const previous=clone({groups:state.groups,assignments:state.assignments,activeGroup:state.activeGroup,editGroups:state.editGroups});
      state.groups=Array.from({length:count},(_,i)=>({id:String(i+1),name:`Groupe ${i+1}`}));
      state.assignments={};state.activeGroup='';state.editGroups=true;
      await redraw();offerUndo(async()=>{Object.assign(state,previous);await redraw()});
    });
    toolPanel.querySelectorAll('[data-wf-group-name]').forEach(e=>e.onchange=()=>{state.groups.find(g=>g.id===e.dataset.wfGroupName).name=e.value.trim()||'Groupe';state.editGroups=true});
    toolPanel.querySelectorAll('[data-wf-group-delete]').forEach(e=>e.onclick=async()=>{if(!confirm('Supprimer ce groupe ? Les résultats des élèves seront conservés.'))return;const previous=clone({groups:state.groups,assignments:state.assignments,activeGroup:state.activeGroup});const id=e.dataset.wfGroupDelete;state.groups=state.groups.filter(g=>g.id!==id);Object.keys(state.assignments).forEach(k=>{if(state.assignments[k]===id)delete state.assignments[k]});if(state.activeGroup===id)state.activeGroup='';state.editGroups=true;await draw();offerUndo(async()=>{Object.assign(state,previous);await draw()})});
    toolPanel.querySelectorAll('[data-wf-assign]').forEach(e=>e.onchange=()=>{state.assignments[e.dataset.wfAssign]=e.value;state.editGroups=true});
  }
  const visible=(state,list)=>state.activeGroup?list.filter(s=>String(state.assignments[s.id])===String(state.activeGroup)):list;
  function actions(){return `<div class="tool-savebar"><button id="wfSave">💾 Enregistrer</button><button id="wfNew" class="secondary">＋ Nouvelle saisie</button><button id="wfResume" class="secondary">↻ Retrouver</button><button id="wfExport" class="secondary">▦ Exporter</button></div><div class="tool-dangerbar"><button id="wfReset" class="danger">↺ Réinitialiser les résultats</button></div><p id="wfStatus" role="status"></p>`}
  function bindActions(type,state,draw,exporter,reset,open) {
    const contextCard=toolPanel.querySelector('.wf-setup-context');
    const groupsCard=toolPanel.querySelector('.common-groups');
    const work=groupsCard?.nextElementSibling;
    if(contextCard)contextCard.hidden=!!state.inTest;
    if(!state.inTest){
      if(work)work.hidden=true;
      toolPanel.querySelectorAll('.tool-savebar,.tool-dangerbar').forEach(bar=>bar.hidden=true);
      const start=document.createElement('button');start.id='wfStart';start.textContent=state.groups.length?'Commencer le test':'Commencer sans groupe';
      (groupsCard||contextCard)?.after(start);
      start.onclick=async()=>{
        const used=new Set(Object.values(state.assignments).map(String));
        const empty=state.groups.find(group=>!used.has(String(group.id)));
        if(empty)return alert(`${empty.name} est vide. Ajoutez un élève ou supprimez ce groupe.`);
        state.inTest=true;state.editGroups=false;
        if(state.groups.length&&!state.activeGroup)state.activeGroup=state.groups[0].id;
        await draw();
      };
    }
    document.getElementById('wfSave').onclick=async()=>{
      const name=state.title||prompt('Nom du travail',type);if(!name)return;const button=document.getElementById('wfSave'),status=document.getElementById('wfStatus');button.disabled=true;
      try {const {id,title,classId,period,createdAt,...payload}=state;const w=await EpsToolWorks.save(type,name,{...clone(payload),id,createdAt},{classId:classId||null,period});state.id=w.id;state.title=w.title;state.createdAt=w.createdAt;status.textContent=`Enregistré · ${className(classId)} · P${period}.`;}catch(e){status.textContent='Enregistrement impossible : '+e.message}finally{button.disabled=false}
    };
    document.getElementById('wfResume').onclick=()=>EpsToolWorks.library(type,'Mes travaux',open);
    document.getElementById('wfExport').onclick=exporter;
    document.getElementById('wfNew').onclick=async()=>{if(!confirm('Commencer une nouvelle saisie ? Enregistrez auparavant le travail à conserver.'))return;state.id=null;state.createdAt=null;state.title='';state.values={};state.scores={};state.sessionId=null;state.resultIds={};reset?.();await draw()};
    document.getElementById('wfReset').textContent='↺ Réinitialiser les résultats';
    document.getElementById('wfReset').onclick=async()=>{if(!confirm('Effacer les résultats du travail en cours ? Les groupes et les travaux enregistrés sont conservés.'))return;const previous=clone(state),owner=session?.user_id;state.id=null;state.createdAt=null;state.title='';state.values={};reset?.();await draw();const expected=JSON.stringify(state);offerUndo(async()=>{if(session?.user_id!==owner||JSON.stringify(state)!==expected)throw Error('La saisie a changé depuis. Annulation interrompue.');Object.assign(state,previous);await draw()})};
  }
  async function renderClimbObservationWeb(saved) {
    await loadToolClasses();const state=stateFor(saved,{criteria:CRITERIA});
    async function draw(){const all=await pupils(state);toolPanel.innerHTML=toolHeader('🧗 Observation Escalade','Critères techniques · une ligne par élève')+context(state)+groupsHtml(state,all)+`<div class="fitness-web">${socleTableauHtml(state.criteria.map(t=>({titre:t})),visible(state,all).map(s=>({eleve:s,cellules:state.criteria.map((c,i)=>socleCouleurCelluleHtml(state.values[s.id]?.[i],`data-climb-observe="${esc(s.id)}" data-criterion="${i}"`)),total:null})),null)}</div><p class="muted">Vert + : atteint · Vert : presque atteint · Orange : en cours · Rouge : non atteint. Ces observations ne remplacent pas le contrôle de sécurité de l’enseignant.</p>${actions()}`;
      bindToolClose();bindContext(state,draw);bindGroups(state,draw);toolPanel.querySelectorAll('[data-climb-observe]').forEach(b=>b.onclick=()=>{const v=state.values[b.dataset.climbObserve]??={};v[b.dataset.criterion]=socleCouleurSuivante(v[b.dataset.criterion]);draw()});
      bindActions('climb-observation',state,draw,()=>csv('observation-escalade.csv',[['Élève',...state.criteria],...all.map(s=>[studentLabel(s),...state.criteria.map((_,i)=>state.values[s.id]?.[i]||'')])]),null,renderClimbObservationWeb);
      EpsToolActionMenus.register(document.getElementById('wfSave').closest('.tool-savebar'),{document:()=>({title:'Observation Escalade',context:className(state.classId),headers:['Élève',...state.criteria],rows:all.map(s=>[studentLabel(s),...state.criteria.map((_,i)=>state.values[s.id]?.[i]||'')])})});
    }await draw();
  }
  function selectOptions(items,value){return '<option value="">À évaluer</option>'+items.map(([label,n])=>`<option value="${esc(n)}" ${String(value)===String(n)?'selected':''}>${esc(label)}</option>`).join('')}
  async function renderClimbTestWeb(saved,variant) {
    const isKnot=(saved?.payload?.variant||variant)==='knot',scale=isKnot?5:20,testName=isKnot?'Nœud de huit /5':'Escalade /20';
    await loadToolClasses();const state=stateFor(saved,{sessionId:null,resultIds:{}});state.variant=isKnot?'knot':'climb';
    state.climbGrading=saved?.payload?.climbGrading||(saved?{version:1,grade:'SECONDE',legacy:true}:null);
    if(state.climbGrading&&state.climbGrading.version!==1)throw Error('Ce barème nécessite une version plus récente de l’application. Le travail est conservé.');
    if(!saved && onRealClass()){state.classId=toolClassId;state.period=epsTestPeriod}
    async function draw(){const all=await pupils(state);
      if(!state.sessionId&&!state.id)state.climbGrading={version:1,grade:toolClasses.find(c=>String(c.id)===String(state.classId))?.grade||'SECONDE'};
      const grade=state.climbGrading?.grade||'SECONDE',levels=climbLevels(grade),colorMode=(toolClasses.find(c=>String(c.id)===String(state.classId))?.grade||grade)==='SIXIEME',score=v=>isKnot?(v.knot==null||v.knot===''||!Number.isFinite(+v.knot)||+v.knot<0||+v.knot>5?null:+v.knot):climbScore(v,grade),ceiling=levels.filter(([,n])=>n===5).at(-1)[0];
      const resultHtml=v=>{const n=score(v),color=climbColor(n==null?null:n*20/scale);return n==null?'À compléter':colorMode?`<span class="climb-result-color climb-result-${color.code}" aria-label="${esc(color.label)}, calcul ${fr(n)} sur ${scale}">${esc(color.label)}</span>`:fr(n)+' /'+scale;};
      const colorFor=n=>climbColor(n==null?null:n*20/scale);
      const documentData=()=>({title:testName,context:className(state.classId)+(isKnot?'':' · '+ceiling+' = 5 points en difficulté'),headers:isKnot?['Élève','Note /5',...(colorMode?['Résultat couleur']:[])]:['Élève','Progression /5','Voie','Difficulté /5','Technique /5','Assurage /5','Total /20',...(colorMode?['Résultat couleur']:[])],rows:all.map(s=>{const v=state.values[s.id]||{},n=score(v);return[studentLabel(s),...(isKnot?[n]:[v.progress,v.level,levels.find(([l])=>l===v.level)?.[1],v.technique,v.belay,n]),...(colorMode?[colorFor(n)?.label||'']:[])];})});
      toolPanel.innerHTML=toolHeader(isKnot?'🪢 Nœud de huit /5':'🧗 Test Escalade /20',isKnot?'Évaluation de la réalisation du nœud · note attribuée par l’enseignant':'Progression /5 · difficulté /5 · technique /5 · assurage /5')+context(state)+groupsHtml(state,all)+`<section class="climb-test-work${isKnot?' climb-knot-work':''}"><p class="climb-grade-summary">${isKnot?'Évaluation du nœud de huit sur 5 points.':(state.climbGrading.legacy?'Ancien barème conservé · ':'')+'Difficulté : '+ceiling+' = 5 points ; les voies plus difficiles restent à 5 points.'}${colorMode?(isKnot?' Résultat final : Vert + dès 4 · Vert dès 3 · Orange dès 2 · Rouge en dessous de 2.':' Résultat final : Vert + dès 16 · Vert dès 12 · Orange dès 8 · Rouge en dessous de 8.'):''}</p><div class="fitness-web climb-worksheet">${socleTableauHtml(isKnot?[{titre:'Nœud de huit /5'}]:[{titre:'Progression /5'},{titre:'Difficulté /5'},{titre:'Technique de grimpe /5'},{titre:'Assurage /5'}],visible(state,all).map(s=>{const v=state.values[s.id]||{},attrs=`data-climb-student="${esc(s.id)}"`;return {eleve:s,cellules:isKnot?[`<input type="number" min="0" max="5" step="any" ${attrs} data-climb-field="knot" value="${esc(v.knot??'')}" aria-label="Note du nœud de huit sur 5 pour ${esc(studentLabel(s))}">`]:[`<select ${attrs} data-climb-field="progress">${selectOptions(PROGRESS.map(([l,n])=>[`${l} · ${fr(n)} pt`,n]),v.progress)}</select>`,`<select ${attrs} data-climb-field="level">${selectOptions(levels.map(([l,n])=>[`${l} · ${fr(n)} pt`,l]),v.level)}</select>`,...['technique','belay'].map(f=>`<input aria-label="${f==='technique'?'Technique':'Assurage'} de ${esc(studentLabel(s))}" type="number" min="0" max="5" step="any" ${attrs} data-climb-field="${f}" value="${esc(v[f]??'')}">`)],total:`<strong class="${score(v)==null?'muted':''}" data-climb-total="${esc(s.id)}">${resultHtml(v)}</strong>`}}),colorMode?'Résultat couleur':'Total /'+scale)}</div><p class="muted">${isKnot?'Saisissez une note de 0 à 5. Une case vide reste à compléter ; zéro est une note valide.':'Le total reste « À compléter » tant que les quatre critères ne sont pas renseignés. Le zéro à la première dégaine est une note valide. Technique et assurage : notes de 0 à 5 attribuées par l’enseignant.'}</p></section>${actions()}`;
      bindToolClose();bindContext(state,draw);bindGroups(state,draw);
      toolPanel.querySelectorAll('[data-climb-field]').forEach(input=>input.oninput=()=>{const v=state.values[input.dataset.climbStudent]??={};v[input.dataset.climbField]=input.value;input.setCustomValidity(input.type==='number'&&input.value!==''&&(+input.value<0||+input.value>5)?'La note doit être comprise entre 0 et 5.':'');globalThis.EpsToolSave?.dirty();const total=score(v),node=toolPanel.querySelector(`[data-climb-total="${input.dataset.climbStudent}"]`);node.innerHTML=resultHtml(v);node.classList.toggle("muted",total==null)});
      bindActions('climb-test',state,draw,()=>csv(isKnot?'noeud-de-huit.csv':'test-escalade.csv',[documentData().headers,...documentData().rows]),()=>{state.sessionId=null;state.resultIds={}},renderClimbTestWeb);
      // Un test de classe doit apparaître dans Tests EPS, et non seulement dans Divers.
      EpsPronoteTools.attach(document.getElementById('wfExport'),()=>({classId:state.classId,className:className(state.classId),title:testName+` · P${state.period}`,scale,bareme:scale,date:state.createdAt,rows:all.map(student=>({student,score:score(state.values[student.id]||{})}))}));
      EpsToolActionMenus.register(document.getElementById('wfSave').closest('.tool-savebar'),{final:state.classId?()=>openRunningFinal({classId:state.classId,period:state.period,testName,scale}):null,document:documentData});
      if(state.classId)document.getElementById('wfSave').onclick=async()=>{
        if(!toolPanel.querySelector('input:invalid')){const button=document.getElementById('wfSave'),msg=document.getElementById('wfStatus');button.disabled=true;try{
          const now=new Date().toISOString();state.sessionId??=crypto.randomUUID();state.createdAt??=Date.now();
          await enregistrerLigne('eps_test_sessions',{id:state.sessionId,user_id:session.user_id,class_id:state.classId,period_number:state.period,test_name:testName,class_label:className(state.classId),created_at:state.createdAt,updated_at:now,deleted:false});
          for(const s of all){const v=state.values[s.id]||{},total=score(v);state.resultIds[s.id]??=crypto.randomUUID();await enregistrerLigne('eps_test_results',{id:state.resultIds[s.id],user_id:session.user_id,session_id:state.sessionId,student_id:s.id,input_value:total??0,result_value:total??0,input_unit:'climb:'+JSON.stringify({version:1,variant:state.variant,climbGrading:state.climbGrading,color:colorMode?colorFor(total)?.code||null:null,value:v,groups:state.groups,assignments:state.assignments,activeGroup:state.activeGroup}),result_unit:total==null?'brouillon · À compléter':colorMode?'couleur · '+colorFor(total).label:'/'+scale,updated_at:now,deleted:false})}msg.textContent=`Enregistré dans Tests EPS · ${className(state.classId)} · P${state.period}.`;
        }catch(e){msg.textContent='Enregistrement impossible : '+e.message}finally{button.disabled=false}}else toolPanel.querySelector('input:invalid').reportValidity();
      };
      document.getElementById('wfResume').onclick=async()=>{
        try{const sessions=await lireTable('eps_test_sessions','eps_test_sessions?deleted=eq.false&select=*&order=created_at.desc',{ou:r=>!r.deleted&&r.test_name===testName});const rows=sessions.filter(r=>!r.deleted&&r.test_name===testName&&r.user_id===session.user_id);const panel=document.createElement('section');panel.className='field-tool-card';panel.innerHTML='<h3>Évaluations enregistrées</h3>'+rows.map(r=>`<button data-climb-open="${esc(r.id)}">${esc(r.class_label)} · P${r.period_number} · ${new Date(r.created_at).toLocaleDateString('fr-FR')}</button>`).join('')+'<button data-climb-free>Travaux en usage libre</button>';toolPanel.append(panel);panel.querySelectorAll('[data-climb-open]').forEach(b=>b.onclick=()=>openClimbTest(b.dataset.climbOpen));panel.querySelector('[data-climb-free]').onclick=()=>EpsToolWorks.library('climb-test','Tests libres',renderClimbTestWeb);panel.scrollIntoView({block:'nearest'});}catch(e){document.getElementById('wfStatus').textContent=e.message}
      };
    }await draw();
  }
  async function openClimbTest(id){const [r]=await lireTable('eps_test_sessions',`eps_test_sessions?id=eq.${id}&select=*`,{ou:r=>r.id===id});if(!r)throw Error('Test introuvable');const results=await lireTable('eps_test_results',`eps_test_results?session_id=eq.${id}&deleted=eq.false&select=*`,{ou:x=>x.session_id===id&&!x.deleted});const payload={values:{},sessionId:id,resultIds:{},variant:r.test_name==='Nœud de huit /5'?'knot':'climb'};for(const x of results){const v=JSON.parse(String(x.input_unit).replace(/^climb:/,''));payload.climbGrading??=v.climbGrading||{version:1,grade:'SECONDE',legacy:true};payload.values[x.student_id]=v.value;payload.groups=v.groups||[];payload.assignments=v.assignments||{};payload.activeGroup=v.activeGroup||'';payload.resultIds[x.student_id]=x.id}await renderClimbTestWeb({classId:r.class_id,period:r.period_number,createdAt:r.created_at,payload})}
  globalThis.EpsToolWorkflow={esc,csv,stateFor,pupils,context,bindContext,groupsHtml,bindGroups,visible,actions,bindActions,offerUndo,canUndo:()=>{try{return !!lastUndo?.valid()}catch{return false}},undoLast:()=>lastUndo?.restore(),climbScore,climbLevels,climbColor,LEVELS,PROGRESS};
  Object.assign(globalThis,{renderClimbObservationWeb,renderClimbTestWeb,openClimbTest});
})();
