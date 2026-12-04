(function(){
  'use strict';
  const M=()=>EpsTeamSportModel,W=()=>EpsToolWorkflow,esc=v=>W().esc(v),format=v=>v==null?'À compléter':Number(v).toLocaleString('fr-FR',{maximumFractionDigits:2});
  async function renderTeamSportEvaluationWeb(saved,sport='volley'){
    const owner=session?.user_id,host=toolPanel;let anchor=host.firstElementChild,generation=0,saving=false;
    const alive=()=>session?.user_id===owner&&toolPanel===host&&host.isConnected&&host.firstElementChild===anchor;
    sport=saved?.payload?.sport||sport;const spec=M().sports[sport];if(!spec)throw Error('Sport inconnu.');
    if(saved?.compatibilityError)throw Error(saved.compatibilityError);
    if(saved&&(saved.type!==spec.type||!Array.isArray(saved.payload?.criteria)))throw Error('Cette grille enregistrée est incomplète ou utilise un autre format. Elle reste conservée.');
    if((saved?.payload?.gridVersion||1)>1)throw Error('Cette grille nécessite une mise à jour. Le travail reste conservé.');
    await loadToolClasses();if(!alive())return;
    const state=W().stateFor(saved,{sport,gridVersion:1,criteria:M().defaults(sport)});M().validate(state.criteria);
    if(!state.values||Array.isArray(state.values)||typeof state.values!=='object')throw Error('Les notes enregistrées sont illisibles. Le travail reste conservé.');
    if(!saved&&onRealClass()){state.classId=toolClassId;state.period=epsTestPeriod;}
    let all=[];
    const className=()=>toolClasses.find(c=>String(c.id)===String(state.classId))?.name||'Usage libre';
    const score=s=>M().total(state.criteria,state.values[s.id]||{});
    const converted=()=>Math.abs(state.criteria.reduce((sum,c)=>sum+c.max,0)-20)>1e-8;
    const documentData=()=>({title:state.title||spec.label+' · Évaluation',context:className(),headers:['Élève','Groupe',...state.criteria.map(c=>`${c.name} /${format(c.max)}`),`Total /${format(score({id:''}).max)}`,...(converted()?['Note /20']:[])],rows:all.map(s=>{const total=score(s);return[studentLabel(s),state.groups.find(g=>String(g.id)===String(state.assignments[s.id]))?.name||'',...state.criteria.map(c=>state.values[s.id]?.[c.id]??''),total.raw??'',...(converted()?[total.note20??'']:[])];})});
    function editor(criterion){
      if(!alive()||saving)return;
      const dlg=document.createElement('dialog');dlg.className='tool-action-dialog sport-criterion-dialog';
      dlg.innerHTML=`<form><h3>${criterion?'Modifier le critère':'Ajouter un critère'}</h3><label>Nom du critère<input name="label" maxlength="80" required value="${esc(criterion?.name||'')}"></label><label>Nombre de points<input name="points" type="number" inputmode="decimal" min="0.01" max="1000" step="any" required value="${criterion?.max??5}"></label><p role="alert"></p><div class="sport-dialog-actions"><button type="button" class="secondary" data-cancel>Annuler</button><button type="submit">Enregistrer le critère</button></div></form>`;
      document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.querySelector('[data-cancel]').onclick=()=>dlg.close();
      dlg.querySelector('form').onsubmit=async event=>{event.preventDefault();if(!alive())return dlg.close();
        try{const name=dlg.querySelector('[name=label]').value.trim(),max=M().number(dlg.querySelector('[name=points]').value);
          if(criterion)state.criteria=M().changeCriterion(state.criteria,state.values,criterion.id,name,max);
          else{const next=[...state.criteria,{id:crypto.randomUUID(),name,max}];M().validate(next);state.criteria=next;}
          globalThis.EpsToolSave?.dirty();dlg.close();await draw();
        }catch(e){dlg.querySelector('[role=alert]').textContent=e.message;}
      };
      dlg.showModal();dlg.querySelector('input').focus();
    }
    function bindLongPress(button,criterion){
      let timer=null,x=0,y=0,held=false;const clear=()=>{clearTimeout(timer);timer=null;};
      button.onpointerdown=e=>{if(e.button!==0)return;held=false;x=e.clientX;y=e.clientY;clear();timer=setTimeout(()=>{held=true;editor(criterion)},600);};
      button.onpointermove=e=>{if(Math.abs(e.clientX-x)+Math.abs(e.clientY-y)>12)clear();};
      button.onpointerup=button.onpointercancel=button.onpointerleave=clear;
      button.oncontextmenu=e=>{e.preventDefault();clear();editor(criterion);};
      button.onclick=e=>{if(held){held=false;return;}if(e.detail===0)editor(criterion);};
    }
    function refresh(){
      host.querySelectorAll('[data-sport-row]').forEach(row=>{const s=all.find(s=>String(s.id)===row.dataset.sportRow);if(!s)return;const result=score(s);row.querySelector('[data-total]').textContent=format(result.raw);const note=row.querySelector('[data-note20]');if(note)note.textContent=format(result.note20);});
    }
    async function draw(){
      const request=++generation;all=await W().pupils(state);if(!alive()||request!==generation)return;
      state.title||=spec.label+' · Évaluation';const list=W().visible(state,all),max=state.criteria.reduce((sum,c)=>sum+c.max,0),convert=converted();
      host.innerHTML=toolHeader(spec.icon+' '+spec.label+' · Évaluation','Critères personnalisables · notes sur 20')+W().context(state)+W().groupsHtml(state,all)+`<section class="sport-evaluation-work"><div class="sport-evaluation-options"><p>Appui prolongé sur un critère pour modifier son nom et son barème. Sur ordinateur : Entrée ou clic droit.</p><button type="button" class="secondary" id="sportAddCriterion">＋ Ajouter une colonne</button></div><div class="sport-evaluation-scroll"><table class="sport-evaluation-table"><thead><tr><th scope="col">Nom et prénom</th>${state.criteria.map(c=>`<th scope="col"><button type="button" class="secondary" data-sport-criterion="${esc(c.id)}" aria-label="Modifier ${esc(c.name)}, barème ${c.max} points"><span>${esc(c.name)}</span><small>sur ${format(c.max)}</small></button></th>`).join('')}<th scope="col">Total /${format(max)}</th>${convert?'<th scope="col">Note /20</th>':''}</tr></thead><tbody>${list.map(s=>`<tr data-sport-row="${esc(s.id)}"><th scope="row">${esc(studentLabel(s))}</th>${state.criteria.map(c=>`<td><input type="number" inputmode="decimal" min="0" max="${c.max}" step="any" data-sport-score="${esc(c.id)}" data-sport-student="${esc(s.id)}" aria-label="${esc(c.name)} de ${esc(studentLabel(s))}, sur ${c.max}" value="${esc(state.values[s.id]?.[c.id]??'')}"></td>`).join('')}<td><strong data-total>${format(score(s).raw)}</strong></td>${convert?`<td><strong data-note20>${format(score(s).note20)}</strong></td>`:''}</tr>`).join('')}</tbody></table></div>${!list.length?'<p>Aucun élève dans cet affichage.</p>':''}<p class="muted">Le total apparaît lorsque tous les critères sont renseignés.${convert?' La note sur 20 est calculée automatiquement : total ÷ barème × 20.':''}</p></section>`+W().actions();
      anchor=host.firstElementChild;bindToolClose();W().bindContext(state,draw);W().bindGroups(state,draw);
      host.querySelector('#sportAddCriterion').onclick=()=>editor(null);
      host.querySelectorAll('[data-sport-criterion]').forEach(b=>bindLongPress(b,state.criteria.find(c=>c.id===b.dataset.sportCriterion)));
      host.querySelectorAll('[data-sport-score]').forEach(input=>{input.oninput=()=>{if(!alive())return;const value=state.values[input.dataset.sportStudent]??={};value[input.dataset.sportScore]=input.value;const n=M().number(input.value),max=state.criteria.find(c=>c.id===input.dataset.sportScore).max;input.setCustomValidity(n!==null&&(!Number.isFinite(n)||n<0||n>max)?`La note doit être comprise entre 0 et ${max}.`:'');globalThis.EpsToolSave?.dirty();refresh();};});
      const open=w=>renderTeamSportEvaluationWeb(w,sport);
      W().bindActions(spec.type,state,draw,()=>W().csv(sport+'-evaluation.csv',[documentData().headers,...documentData().rows]),null,open);
      EpsPronoteTools.attach(host.querySelector('#wfExport'),()=>({classId:state.classId,className:className(),title:state.title,bareme:20,scale:20,rows:all.map(s=>({student:s,score:score(s).note20,scale:20}))}));
      EpsToolActionMenus.register(host.querySelector('.tool-savebar'),{document:documentData});
      host.querySelector('#wfSave').onclick=async()=>{
        if(saving||!alive())return;
        const status=host.querySelector('#wfStatus'),invalid=Object.values(state.values).some(v=>M().total(state.criteria,v).invalid);
        if(invalid){status.textContent='Enregistrement impossible : une note dépasse son barème ou est négative. Corrigez les notes, y compris dans les autres groupes.';host.querySelector('input:invalid')?.reportValidity();return;}
        saving=true;host.inert=true;status.textContent='Enregistrement…';
        try{const {id,title,classId,period,createdAt,...payload}=state;const work=await EpsToolWorks.save(spec.type,title,{...structuredClone(payload),id,createdAt},{classId:classId||null,period});if(!alive())return;state.id=work.id;state.title=work.title;state.createdAt=work.createdAt;status.textContent=classId?`Enregistré · ${className()}. Retrouvez cette évaluation dans les tests de la classe.`:'Enregistré · Usage libre. Retrouvez ce tableau avec « Retrouver ».';}
        catch(e){if(alive())status.textContent='Enregistrement impossible : '+e.message;}finally{saving=false;host.inert=false;}
      };
      globalThis.EpsCompactTools?.attach();
    }
    await draw();
  }
  globalThis.renderTeamSportEvaluationWeb=renderTeamSportEvaluationWeb;
})();
