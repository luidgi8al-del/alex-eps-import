/* Préparation locale du formulaire et envoi explicite depuis le Gmail professionnel vérifié. */
(function () {
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const defs=[['responsible','Enseignant responsable'],['phone','Téléphone portable du responsable'],['contact','Contact sur place : nom et téléphone'],['objectives','Objectifs du déplacement'],['expenses','Dépenses à prévoir']];
  function mount(panel,{details,getSnapshot}) {
    const saved=details.administration||{},section=document.createElement('section');section.className='as-date-form-card as-admin-fields';
    section.innerHTML=`<h3>📄 Formulaire pour l’administration</h3><p>Ces informations complètent le formulaire de sortie.</p><div class="as-form-grid">${defs.map(([key,label])=>`<label>${label}${['objectives','expenses'].includes(key)?`<textarea data-admin-field="${key}" rows="3">${esc(saved[key]||'')}</textarea>`:`<input data-admin-field="${key}" value="${esc(saved[key]||(key==='responsible'?(details.accompanyingTeacher||'').split('\n')[0]:''))}" ${key==='phone'?'type="tel"':''}>`}</label>`).join('')}</div><label class="as-travel-toggle"><input type="checkbox" data-admin-field="busRequired" ${saved.busRequired??/\bbus\b|autocar/i.test(details.transportMethod||'')?'checked':''}><span>Bus nécessaire — l’intendance sera ajoutée aux destinataires</span></label><button type="button" class="secondary" data-admin-create>Créer le formulaire pour l’administration</button>`;
    panel.querySelector('.as-date-actions').before(section);
    const fillSelectedTeachers=(replace=false)=>{
      const names=[...new Set([...panel.querySelectorAll('[data-date-teacher]:checked')].map(input=>String(input.dataset.name||'').trim()).filter(Boolean))].join(' ; ');
      for(const key of ['responsible','contact']){
        const input=section.querySelector(`[data-admin-field="${key}"]`);
        if(replace||!String(saved[key]||'').trim())input.value=names;
      }
    };
    // A new selection updates the two names; unrelated edits keep manual corrections intact.
    panel.addEventListener('change',event=>{if(event.target.matches('[data-date-teacher]'))fillSelectedTeachers(true);});
    fillSelectedTeachers();
    const status=document.createElement('div');status.dataset.adminDateStatus='';section.querySelector('h3').after(status);
    let marking=false;const owner=session?.user_id;
    section.refreshAdministrationStatus=()=>{if(!section.isConnected||marking)return;try{const s=getSnapshot();status.innerHTML=AsAdministrationTracking.describe({...s,details:{...s.details,administration:collect(panel)}},{editable:true});}catch{status.textContent='Renseignez la date et l’intitulé pour suivre les envois.';}};
    status.addEventListener('change',async event=>{
      const input=event.target;if(!input.matches('[data-admin-sent]')||marking)return;
      const kind=input.dataset.adminSent,checked=input.checked,error=panel.querySelector('#asDateError');error.textContent='';marking=true;status.querySelectorAll('input').forEach(el=>el.disabled=true);
      try{const track=AsAdministrationTracking,s=getSnapshot(),snapshot={...s,details:{...s.details,administration:collect(panel)}};
        if(session?.user_id!==owner)throw Error('Le compte a changé. Rouvrez la fiche.');
        if(!await track.load(true))throw Error('Le suivi des envois est indisponible. Réessayez.');
        if(checked&&kind==='participants'&&(!snapshot.participants?.length||snapshot.missingParticipants))throw Error('Sélectionnez les participants avant de déclarer leur liste envoyée.');
        if(snapshot.saveBeforeSend)snapshot.eventId=await snapshot.saveBeforeSend();
        await track.save(track.receipt(snapshot,kind,{source:'manual',sent:checked}),undefined,owner);
      }catch(e){error.textContent=e.message;}finally{marking=false;section.refreshAdministrationStatus();}
    });
    panel.addEventListener('change',section.refreshAdministrationStatus);
    AsAdministrationTracking.load(true).then(section.refreshAdministrationStatus);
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
  function open(snapshot,{manual=false,onSaved=()=>{}}={}){
    const docs=AsAdministrationDocuments,track=AsAdministrationTracking,actor=session?.user_id;let m=docs.model(snapshot,'form');
    document.getElementById('asAdministrationOverlay')?.remove();
    const overlay=document.createElement('div');overlay.id='asAdministrationOverlay';overlay.className='ui-modal-overlay open';
    overlay.innerHTML=`<section class="ui-modal as-admin-dialog" role="dialog" aria-modal="true" aria-labelledby="asAdminTitle"><header class="ui-modal-head"><div><h2 id="asAdminTitle">Formulaire administration</h2><small>${esc(m.label)} — ${esc(m.dateLabel)}</small></div><button type="button" class="ui-modal-close" data-admin-close aria-label="Fermer">×</button></header><main class="ui-modal-body"><div data-admin-tracking role="status"></div><label>Que souhaitez-vous préparer ?<select data-admin-content><option value="form">Formulaire administratif seul</option><option value="participants">Liste des participants seule</option><option value="both">Formulaire et liste des participants</option></select></label><p data-admin-content-summary></p><details class="as-admin-preview"><summary>Vérifier les informations du formulaire</summary><dl>${Object.entries(m.values).map(([key,value])=>`<dt>${esc(({location:'Lieu et contact',departure:'Départ',return:'Retour',responsible:'Responsable',phone:'Téléphone',context:'Cadre',objectives:'Objectifs',classes:'Classes',teachers:'Accompagnateurs',expenses:'Dépenses et transport'})[key])}</dt><dd>${esc(value)}</dd>`).join('')}</dl><p>La validation du chef d’établissement et de la DAAF reste vierge.</p></details><div class="as-admin-downloads"><button type="button" data-admin-download="docx">Télécharger Word (.docx)</button><button type="button" class="secondary" data-admin-download="pdf">Télécharger PDF</button></div><section class="as-admin-mail"><h3>Envoyer avec mon adresse professionnelle</h3><p data-admin-sender></p><button type="button" class="secondary" data-admin-connect>Connecter / changer mon compte professionnel</button><label>Destinataires automatiques<textarea data-admin-recipients rows="3" readonly></textarea></label><label>Ajouter des destinataires<input data-admin-extra type="text" placeholder="adresse@exemple.org ; autre@exemple.org" autocomplete="off"></label><label>Format du document joint<select data-admin-format><option value="pdf">PDF</option><option value="docx">Word (.docx)</option></select></label><label>Objet<input data-admin-subject maxlength="180" value="${esc('Demande de sortie ASLVH — '+m.label+' — '+m.date)}"></label><label>Message<textarea data-admin-message rows="5">${esc('Bonjour,\n\nVeuillez trouver ci-joint le formulaire de demande de sortie ASLVH pour « '+m.label+' », le '+m.dateLabel+' La liste des participants sera transmise ultérieurement.\n\nCordialement,\n'+(m.values.responsible==='À compléter'?'':m.values.responsible))}</textarea></label><label class="as-admin-confirm"><input type="checkbox" data-admin-confirm><span>J’ai vérifié le formulaire, le compte d’envoi et les destinataires affichés.</span></label><p data-admin-all-recipients></p><button type="button" data-admin-send disabled>Envoyer le document</button><button type="button" class="secondary" data-admin-gmail hidden>Vérifier dans Gmail</button></section><details class="as-admin-manual"><summary>Déjà envoyé depuis une autre messagerie ?</summary><label>Document envoyé<select data-admin-manual-kind><option value="form">Formulaire administratif</option><option value="participants">Liste des participants</option></select></label><label>Date de cet envoi<input type="date" data-admin-manual-date></label><button type="button" class="secondary" data-admin-mark>Marquer comme déjà envoyé</button></details><p data-admin-result role="status" aria-live="polite"></p><button type="button" class="secondary" data-admin-save-receipt hidden>Réessayer la sauvegarde du suivi</button><p class="muted">La fiche est enregistrée avant l’envoi. Télécharger un document ne le marque pas comme envoyé.</p></main><footer class="ui-modal-footer"><button type="button" class="secondary" data-admin-close>Fermer</button></footer></section>`;
    document.body.append(overlay);
    const q=s=>overlay.querySelector(s),parent=document.getElementById('unssOverlay')||document.getElementById('unssPanel')?.closest('.searchOverlay');
    const previousFocus=document.activeElement,parentWasInert=parent?.inert;
    if(parent)parent.inert=true;
    let busy=false,sent=false,uncertain=false,draftId='',expectedSender='',displayedSenderEmail='',pendingReceipt=null;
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
      q('[data-admin-send]').disabled=busy||sent||uncertain||!!pendingReceipt||!current()||!valid||!state.connected||!q('[data-admin-confirm]').checked;
      q('[data-admin-content]').disabled=busy||uncertain||!!pendingReceipt;
    }
    const lock=value=>{busy=value;overlay.querySelectorAll('button,input,select,textarea').forEach(e=>e.disabled=value);if(!value)q('[data-admin-recipients]').readOnly=true;update();};
    const kind=()=>q('[data-admin-content]').value;
    const niceDate=value=>new Date(value).toLocaleDateString('fr-FR');
    function showTracking(){
      if(!current())return;
      const state=track.status(snapshot);
      q('[data-admin-tracking]').innerHTML=track.describe(snapshot);
      q('[data-admin-save-receipt]').hidden=!pendingReceipt;
      return state;
    }
    function chooseContent(){
      sent=false;draftId='';q('[data-admin-confirm]').checked=false;
      q('[data-admin-send]').textContent='Envoyer le document';
      m=docs.model(snapshot,'form');
      const labels={form:'Le formulaire peut être envoyé sans participants. La liste sera envoyée séparément.',participants:`${snapshot.participants?.length||0} participant(s). Seule la liste nominative sera jointe.`,both:`Le formulaire et la liste de ${snapshot.participants?.length||0} participant(s) seront joints.`};
      q('[data-admin-content-summary]').textContent=labels[kind()];
      q('.as-admin-preview').hidden=kind()==='participants';
      try{const preview=docs.model(snapshot,kind());[...q('.as-admin-preview').querySelectorAll('dd')].forEach((el,i)=>el.textContent=Object.values(preview.values)[i]);}catch{}
      q('[data-admin-subject]').value=(kind()==='participants'?'Participants — sortie ASLVH — ':'Demande de sortie ASLVH — ')+m.label+' — '+m.date;
      const phrase=kind()==='form'?'le formulaire de demande de sortie':kind()==='participants'?'la liste des élèves participants':'le formulaire de demande de sortie et la liste des élèves participants';
      const note=kind()==='form'?(snapshot.participants?.length&&!snapshot.missingParticipants?'Voir la liste des participants, transmise séparément.':'La liste des participants sera transmise ultérieurement.'):'';
      q('[data-admin-message]').value='Bonjour,\n\nVeuillez trouver ci-joint '+phrase+' pour « '+m.label+' », le '+m.dateLabel+'.'+(note?'\n\n'+note:'')+'\n\nCordialement,\n'+(m.values.responsible==='À compléter'?'':m.values.responsible);
      update();
    }
    q('[data-admin-content]').onchange=()=>{if(uncertain||pendingReceipt){result.textContent='Vérifiez d’abord le dernier envoi ou sauvegardez son suivi.';return;}chooseContent();};
    const getBlob=format=>{m=docs.model(snapshot,kind());if(kind()!=='form'&&!m.participants.length)throw Error('Sélectionnez les participants dans la fiche avant de créer leur liste.');return docs[format](m);};
    async function prepareTracking(){
      if(!await track.load(true))throw Error('Le suivi des envois est indisponible. Réessayez avant d’envoyer pour éviter un doublon.');
      if(snapshot.saveBeforeSend)snapshot.eventId=await snapshot.saveBeforeSend();
      if(!snapshot.eventId)throw Error('Enregistrez d’abord la date AS.');
      if(!current())throw Error('Le compte EPS a changé. Aucun nouvel envoi n’a été lancé.');
    }
    async function sendTeacherReminderIfComplete(){
      const state=track.status(snapshot);
      if(!state.form||!state.participants||state.teacherReminder)return {sent:false,reason:'not-ready'};
      const emails=[...(snapshot.details?.accompanyingTeacherEmails||[])].map(v=>String(v).trim().toLowerCase()).filter(v=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v));
      if(!emails.length)return {sent:false,reason:'no-email'};
      const gmail=typeof gmailDraftState==='function'?gmailDraftState():{connected:false,email:''};
      if(!gmail.connected)return {sent:false,reason:'gmail-offline'};
      const model=docs.model(snapshot,'participants'),blob=await docs.pdf(model),content=await base64(blob);
      if(blob.size>3*1024*1024)throw Error('La liste PDF dépasse 3 Mo ; le rappel des professeurs n’a pas été envoyé.');
      const subject='Rappel — '+model.label+' — '+model.dateLabel;
      const message='Bonjour,\n\nRappel : la sortie « '+model.label+' » aura lieu le '+model.dateLabel+'. Vous êtes indiqué(e) comme professeur accompagnant.\n\nLa liste des élèves concernés est jointe à ce message.\n\nCordialement,\n'+(model.values.responsible==='À compléter'?'':model.values.responsible);
      const draft=await createGmailDraft({to:emails.join(', '),subject,message,expectedSenderEmail:gmail.email,attachment:{name:docs.filename(model,'pdf'),type:blob.type,content}});
      const response=await sendGmailDraft(draft.id,{expectedSenderEmail:gmail.email});
      await track.save(track.receipt(snapshot,'teacherReminder',{source:'automatic',sender:gmail.email,recipients:emails,messageId:response?.id||''} ),undefined,actor);
      return {sent:true,emails};
    }
    async function persistReceipt(){
      await track.save(pendingReceipt.payload,pendingReceipt.id,actor);pendingReceipt=null;showTracking();onSaved();
      try{const reminder=await sendTeacherReminderIfComplete();if(reminder.sent)result.textContent='Envoi enregistré. Le rappel et la liste PDF ont été envoyés aux professeurs accompagnants.';else if(reminder.reason==='no-email')result.textContent='Envoi enregistré. Les professeurs sont sélectionnés, mais leur adresse mail n’est pas disponible.';else if(reminder.reason==='gmail-offline')result.textContent='Envoi enregistré. Connectez Gmail professionnel pour envoyer automatiquement le rappel aux professeurs.';return reminder;}catch(e){result.textContent='Envoi enregistré, mais le rappel des professeurs n’a pas pu être envoyé : '+e.message;return {sent:false,reason:'error',error:e};}
    }
    q('[data-admin-save-receipt]').onclick=async()=>{if(busy||!pendingReceipt||!current())return;lock(true);try{const reminder=await persistReceipt();if(reminder.reason==='not-ready')result.textContent='Suivi sauvegardé. Le mail de rappel sera proposé après validation des deux envois.';else if(reminder.reason==='gmail-offline'||reminder.reason==='no-email'){} }catch(e){result.textContent=e.message;}finally{lock(false);}};
    q('[data-admin-manual-date]').value=track.day(new Date());
    q('[data-admin-mark]').onclick=async()=>{
      if(busy||pendingReceipt||uncertain||!current())return;
      const date=q('[data-admin-manual-date]').value,selection=q('[data-admin-manual-kind]').value;
      if(!date||date>track.day(new Date())){result.textContent='Choisissez une date d’envoi passée ou aujourd’hui.';return;}
      if(selection==='participants'&&(!snapshot.participants?.length||snapshot.missingParticipants)){result.textContent='Vérifiez les participants de cette liste avant de déclarer son envoi.';return;}
      lock(true);try{await prepareTracking();pendingReceipt={id:'as-admin-delivery-'+crypto.randomUUID(),payload:track.receipt(snapshot,selection,{source:'manual',sentAt:new Date(date+'T12:00:00').toISOString()})};await persistReceipt();result.textContent='Envoi déclaré. Aucun mail n’a été envoyé par cette action.';}catch(e){result.textContent=e.message;showTracking();}finally{lock(false);}
    };
    overlay.querySelectorAll('[data-admin-download]').forEach(b=>b.onclick=async()=>{
      if(busy||!current())return;lock(true);result.textContent='Création du document…';try{const blob=await getBlob(b.dataset.adminDownload);if(current()){download(blob,docs.filename(m,b.dataset.adminDownload));result.textContent='Document téléchargé.';}}catch(e){if(current())result.textContent=e.message;}finally{lock(false);}
    });
    q('[data-admin-connect]').onclick=async()=>{if(busy||!current())return;lock(true);q('[data-admin-confirm]').checked=false;try{await connectGmailProfessional();if(current())result.textContent='Compte connecté. Vérifiez son adresse avant l’envoi.';}catch(e){if(current())result.textContent=e.message;}finally{lock(false);}};
    for(const el of overlay.querySelectorAll('[data-admin-extra],[data-admin-format],[data-admin-subject],[data-admin-message]'))el.addEventListener('input',()=>{q('[data-admin-confirm]').checked=false;draftId='';update();});
    q('[data-admin-confirm]').onchange=update;
    q('[data-admin-gmail]').onclick=()=>openConnectedGmailDrafts();
    q('[data-admin-send]').onclick=async()=>{
      if(busy||sent||uncertain||pendingReceipt||!current())return;
      const state=gmailDraftState();if(!state.connected){result.textContent='Reconnectez votre compte professionnel, puis vérifiez à nouveau l’adresse.';q('[data-admin-confirm]').checked=false;update();return;}
      if(state.email!==displayedSenderEmail){result.textContent='Le compte Gmail a changé. Vérifiez la nouvelle adresse avant l’envoi.';q('[data-admin-confirm]').checked=false;update();return;}
      if(!q('[data-admin-confirm]').checked)return;
      try{m=docs.model(snapshot,kind());}catch(e){result.textContent=e.message;return;}
      if(kind()!=='form'&&!m.participants.length){result.textContent='Sélectionnez les participants dans la fiche avant d’envoyer leur liste.';return;}
      if(kind()!=='participants'&&Object.values(m.values).some(v=>/à compléter/i.test(v))){result.textContent='Complétez les informations manquantes du formulaire avant l’envoi. Pour les dépenses, indiquez « Néant » si rien n’est prévu.';return;}
      if(!navigator.onLine){result.textContent='L’envoi nécessite Internet. Vous pouvez télécharger le document sans l’envoyer.';return;}
      let to;try{to=addresses();}catch(e){result.textContent=e.message;return;}
      const subject=q('[data-admin-subject]').value.trim(),message=q('[data-admin-message]').value.trim();
      if(!subject||!message){result.textContent='Complétez l’objet et le message avant l’envoi.';return;}
      const format=q('[data-admin-format]').value;expectedSender=state.email;
      lock(true);result.textContent='Préparation du document joint…';
      let sendStarted=false;
      try{
        await prepareTracking();
        const prior=track.status(snapshot),already=kind()==='both'?prior.form&&prior.participants:prior[kind()];
        if(already&&!confirm('Ce document a déjà été envoyé le '+niceDate(already.sentAt)+'. Voulez-vous le renvoyer ?')){result.textContent='Nouvel envoi annulé.';return;}
        const blob=await getBlob(format),content=await base64(blob);
        if(!current())throw Error('Le compte EPS a changé. Aucun nouvel envoi n’a été lancé.');
        if(blob.size>3*1024*1024)throw Error('Le document dépasse 3 Mo. Téléchargez-le et envoyez-le depuis votre messagerie.');
        if(!draftId){const draft=await createGmailDraft({to:to.join(', '),subject,message,expectedSenderEmail:expectedSender,attachment:{name:docs.filename(m,format),type:blob.type,content}});draftId=draft.id;}
        if(!current())throw Error('Le compte EPS a changé. Le document reste en brouillon dans Gmail.');
        result.textContent='Envoi depuis '+expectedSender+'…';sendStarted=true;
        const response=await sendGmailDraft(draftId,{expectedSenderEmail:expectedSender});sent=true;sendStarted=false;
        pendingReceipt={id:'as-admin-delivery-'+crypto.randomUUID(),payload:track.receipt(snapshot,kind(),{source:'gmail',sender:expectedSender,recipients:to,messageId:response?.id||''})};
        try{await persistReceipt();}catch(e){if(current()){result.textContent='Document envoyé, mais son suivi n’a pas été sauvegardé. Réessayez uniquement la sauvegarde du suivi. '+e.message;showTracking();}return;}
        if(current()&&!/rappel et la liste PDF/.test(result.textContent)){result.textContent='Document envoyé depuis '+expectedSender+' à '+to.join(', ')+'.';q('[data-admin-send]').textContent='Document envoyé';}
      }catch(e){if(sendStarted)uncertain=true;if(current()){result.textContent=uncertain?'Envoi non confirmé. Vérifiez les messages envoyés dans Gmail avant de recommencer. '+e.message:e.message;q('[data-admin-gmail]').hidden=false;}}
      finally{lock(false);}
    };
    if(snapshot.participants?.length&&!snapshot.missingParticipants)q('[data-admin-content]').value='both';
    chooseContent();showTracking();track.load(true).then(showTracking);
    if(manual){const box=q('.as-admin-manual');box.open=true;q('[data-admin-tracking]').after(box);box.after(result);result.after(q('[data-admin-save-receipt]'));q('[data-admin-manual-kind]').focus();}else q('[data-admin-close]').focus({preventScroll:true});
  }
  globalThis.AsAdministration={mount,collect,open};
  document.addEventListener('eps:as-admin-delivery',()=>{
    document.querySelectorAll('.as-admin-fields').forEach(section=>section.refreshAdministrationStatus?.());
    if(typeof unssMode!=='undefined'&&unssMode==='dates'&&document.getElementById('unssList'))renderUnssDatesTab();
    if(typeof loadHomeModuleSummaries==='function')loadHomeModuleSummaries();
  });
})();

