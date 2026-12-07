/* Préparation locale du formulaire et envoi explicite depuis le Gmail professionnel vérifié. */
(function () {
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const defs=[['responsible','Enseignant responsable'],['phone','Téléphone portable du responsable'],['contact','Contact sur place : nom et téléphone'],['objectives','Objectifs du déplacement'],['expenses','Dépenses à prévoir']];
  function mount(panel,{details,getSnapshot}) {
    const saved=details.administration||{},section=document.createElement('section');section.className='as-date-form-card as-admin-fields';
    section.innerHTML=`<h3>📄 Formulaire pour l’administration</h3><p>Ces informations complètent le formulaire de sortie.</p><div class="as-form-grid">${defs.map(([key,label])=>`<label>${label}${['objectives','expenses'].includes(key)?`<textarea data-admin-field="${key}" rows="3">${esc(saved[key]||'')}</textarea>`:`<input data-admin-field="${key}" value="${esc(saved[key]||(key==='responsible'?(details.accompanyingTeacher||'').split('\n')[0]:''))}" ${key==='phone'?'type="tel"':''}>`}</label>`).join('')}</div><label class="as-travel-toggle"><input type="checkbox" data-admin-field="busRequired" ${saved.busRequired??/\bbus\b|autocar/i.test(details.transportMethod||'')?'checked':''}><span>Bus nécessaire — l’intendance sera ajoutée aux destinataires</span></label><button type="button" class="secondary" data-admin-create>Créer le formulaire pour l’administration</button>`;
    panel.querySelector('.as-date-actions').before(section);
    const bus=section.querySelector('[data-admin-field=busRequired]'),travel=panel.querySelector('#asDateTravel');
    bus.addEventListener('change',()=>{if(bus.checked&&!travel.checked){travel.checked=true;travel.dispatchEvent(new Event('change'));}if(bus.checked&&!panel.querySelector('#asDateTransport').value)panel.querySelector('#asDateTransport').value='Bus';});
    travel.addEventListener('change',()=>{if(!travel.checked)bus.checked=false;});
    section.querySelector('[data-admin-create]').onclick=()=>{
      const error=panel.querySelector('#asDateError');error.textContent='';
      try{open({...getSnapshot(),details:{...getSnapshot().details,administration:collect(panel)}});}catch(e){error.textContent=e.message;}
    };
  }
  function collect(panel){const result={};panel.querySelectorAll('[data-admin-field]').forEach(input=>result[input.dataset.adminField]=input.type==='checkbox'?input.checked:input.value.trim());return result;}
  function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
  async function base64(blob){const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary);}
  function open(snapshot){
    const docs=AsAdministrationDocuments,m=docs.model(snapshot),actor=session?.user_id;
    document.getElementById('asAdministrationOverlay')?.remove();
    const overlay=document.createElement('div');overlay.id='asAdministrationOverlay';overlay.className='ui-modal-overlay open';
    overlay.innerHTML=`<section class="ui-modal as-admin-dialog" role="dialog" aria-modal="true" aria-labelledby="asAdminTitle"><header class="ui-modal-head"><div><h2 id="asAdminTitle">Formulaire administration</h2><small>${esc(m.label)} — ${esc(m.dateLabel)}</small></div><button type="button" class="ui-modal-close" data-admin-close aria-label="Fermer">×</button></header><main class="ui-modal-body"><p>${m.participants.length} élève(s) en annexe. Le document reprend les informations actuellement saisies dans la fiche.</p><details class="as-admin-preview"><summary>Vérifier les informations du formulaire</summary><dl>${Object.entries(m.values).map(([key,value])=>`<dt>${esc(({location:'Lieu et contact',departure:'Départ',return:'Retour',responsible:'Responsable',phone:'Téléphone',context:'Cadre',objectives:'Objectifs',classes:'Classes',teachers:'Accompagnateurs',expenses:'Dépenses et transport'})[key])}</dt><dd>${esc(value)}</dd>`).join('')}</dl><p>La validation du chef d’établissement et de la DAAF reste vierge.</p></details><div class="as-admin-downloads"><button type="button" data-admin-download="docx">Télécharger Word (.docx)</button><button type="button" class="secondary" data-admin-download="pdf">Télécharger PDF</button></div><section class="as-admin-mail"><h3>Envoyer avec mon adresse professionnelle</h3><p data-admin-sender></p><button type="button" class="secondary" data-admin-connect>Connecter / changer mon compte professionnel</button><label>Destinataires automatiques<textarea data-admin-recipients rows="3" readonly></textarea></label><label>Ajouter des destinataires<input data-admin-extra type="text" placeholder="adresse@exemple.org ; autre@exemple.org" autocomplete="off"></label><label>Document joint<select data-admin-format><option value="pdf">Formulaire PDF avec les participants</option><option value="docx">Formulaire Word avec les participants</option></select></label><label>Objet<input data-admin-subject maxlength="180" value="${esc('Demande de sortie ASLVH — '+m.label+' — '+m.date)}"></label><label>Message<textarea data-admin-message rows="5">${esc('Bonjour,\n\nVeuillez trouver ci-joint le formulaire de demande de sortie ASLVH pour « '+m.label+' », le '+m.dateLabel+', avec la liste des élèves participants.\n\nCordialement,\n'+(m.values.responsible==='À compléter'?'':m.values.responsible))}</textarea></label><label class="as-admin-confirm"><input type="checkbox" data-admin-confirm><span>J’ai vérifié le formulaire, le compte d’envoi et les destinataires affichés.</span></label><p data-admin-all-recipients></p><button type="button" data-admin-send disabled>Envoyer le document</button><button type="button" class="secondary" data-admin-gmail hidden>Vérifier dans Gmail</button></section><p data-admin-result role="status" aria-live="polite"></p><p class="muted">Pour retrouver aussi ces compléments dans la fiche, utilisez « Enregistrer la fiche » après fermeture de cette fenêtre.</p></main><footer class="ui-modal-footer"><button type="button" class="secondary" data-admin-close>Fermer</button></footer></section>`;
    document.body.append(overlay);
    const q=s=>overlay.querySelector(s),parent=document.getElementById('unssOverlay')||document.getElementById('unssPanel')?.closest('.searchOverlay');
    const previousFocus=document.activeElement,parentWasInert=parent?.inert;
    if(parent)parent.inert=true;
    let busy=false,sent=false,uncertain=false,draftId='',expectedSender='',displayedSenderEmail='';
    const current=()=>session?.user_id===actor&&overlay.isConnected;
    const result=q('[data-admin-result]');
    const close=()=>{if(busy)return;overlay.remove();if(parent?.isConnected)parent.inert=!!parentWasInert;if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});};
    overlay.querySelectorAll('[data-admin-close]').forEach(b=>b.onclick=close);overlay.addEventListener('click',e=>{if(e.target===overlay)close();});overlay.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close();}});
    const addresses=()=>docs.recipients(m.busRequired,q('[data-admin-extra]').value);
    function update(){
      const state=typeof gmailDraftState==='function'?gmailDraftState():{connected:false,email:''};
      if(displayedSenderEmail&&displayedSenderEmail!==state.email)q('[data-admin-confirm]').checked=false;
      displayedSenderEmail=state.connected?state.email:'';
      q('[data-admin-sender]').textContent=state.connected?'Compte d’envoi : '+state.email:'Connectez votre compte Google professionnel pour envoyer le document.';
      q('[data-admin-recipients]').value=docs.recipients(m.busRequired,'').join('\n');
      q('[data-admin-recipients]').style.height='auto';
      q('[data-admin-recipients]').style.height=q('[data-admin-recipients]').scrollHeight+'px';
      let valid=true;try{q('[data-admin-all-recipients]').textContent='Envoi à : '+addresses().join(', ');}catch(e){q('[data-admin-all-recipients]').textContent=e.message;valid=false;}
      q('[data-admin-send]').disabled=busy||sent||uncertain||!current()||!valid||!state.connected||!q('[data-admin-confirm]').checked;
    }
    const lock=value=>{busy=value;overlay.querySelectorAll('button,input,select,textarea').forEach(e=>e.disabled=value);if(!value)q('[data-admin-recipients]').readOnly=true;update();};
    const getBlob=format=>docs[format](m);
    overlay.querySelectorAll('[data-admin-download]').forEach(b=>b.onclick=async()=>{
      if(busy||!current())return;lock(true);result.textContent='Création du document…';try{const blob=await getBlob(b.dataset.adminDownload);if(current()){download(blob,docs.filename(m,b.dataset.adminDownload));result.textContent='Document téléchargé.';}}catch(e){if(current())result.textContent=e.message;}finally{lock(false);}
    });
    q('[data-admin-connect]').onclick=async()=>{if(busy||!current())return;lock(true);q('[data-admin-confirm]').checked=false;try{await connectGmailProfessional();if(current())result.textContent='Compte connecté. Vérifiez son adresse avant l’envoi.';}catch(e){if(current())result.textContent=e.message;}finally{lock(false);}};
    for(const el of overlay.querySelectorAll('[data-admin-extra],[data-admin-format],[data-admin-subject],[data-admin-message]'))el.addEventListener('input',()=>{q('[data-admin-confirm]').checked=false;draftId='';update();});
    q('[data-admin-confirm]').onchange=update;
    q('[data-admin-gmail]').onclick=()=>openConnectedGmailDrafts();
    q('[data-admin-send]').onclick=async()=>{
      if(busy||sent||uncertain||!current())return;
      const state=gmailDraftState();if(!state.connected){result.textContent='Reconnectez votre compte professionnel, puis vérifiez à nouveau l’adresse.';q('[data-admin-confirm]').checked=false;update();return;}
      if(state.email!==displayedSenderEmail){result.textContent='Le compte Gmail a changé. Vérifiez la nouvelle adresse avant l’envoi.';q('[data-admin-confirm]').checked=false;update();return;}
      if(!q('[data-admin-confirm]').checked)return;
      if(!m.participants.length||Object.values(m.values).some(v=>/à compléter/i.test(v))){result.textContent='Complétez les informations manquantes de la fiche et sélectionnez les participants avant l’envoi. Pour les dépenses, indiquez « Néant » si rien n’est prévu. Vous pouvez télécharger une version à compléter.';return;}
      if(!navigator.onLine){result.textContent='L’envoi nécessite Internet. Vous pouvez télécharger le document sans l’envoyer.';return;}
      let to;try{to=addresses();}catch(e){result.textContent=e.message;return;}
      const subject=q('[data-admin-subject]').value.trim(),message=q('[data-admin-message]').value.trim();
      if(!subject||!message){result.textContent='Complétez l’objet et le message avant l’envoi.';return;}
      const format=q('[data-admin-format]').value;expectedSender=state.email;
      lock(true);result.textContent='Préparation du document joint…';
      let sendStarted=false;
      try{
        const blob=await getBlob(format),content=await base64(blob);
        if(!current())throw Error('Le compte EPS a changé. Aucun nouvel envoi n’a été lancé.');
        if(blob.size>3*1024*1024)throw Error('Le document dépasse 3 Mo. Téléchargez-le et envoyez-le depuis votre messagerie.');
        if(!draftId){const draft=await createGmailDraft({to:to.join(', '),subject,message,expectedSenderEmail:expectedSender,attachment:{name:docs.filename(m,format),type:blob.type,content}});draftId=draft.id;}
        if(!current())throw Error('Le compte EPS a changé. Le document reste en brouillon dans Gmail.');
        result.textContent='Envoi depuis '+expectedSender+'…';sendStarted=true;
        await sendGmailDraft(draftId,{expectedSenderEmail:expectedSender});sent=true;
        if(current()){result.textContent='Document envoyé depuis '+expectedSender+' à '+to.join(', ')+'.';q('[data-admin-send]').textContent='Document envoyé';}
      }catch(e){if(sendStarted)uncertain=true;if(current()){result.textContent=uncertain?'Envoi non confirmé. Vérifiez les messages envoyés dans Gmail avant de recommencer. '+e.message:e.message;q('[data-admin-gmail]').hidden=false;}}
      finally{lock(false);}
    };
    update();q('[data-admin-close]').focus({preventScroll:true});
  }
  globalThis.AsAdministration={mount,collect,open};
})();
