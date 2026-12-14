/* Journal privé des envois : même stockage synchronisé que les autres métadonnées EPS. */
(function(){
  const TYPE='as-admin-delivery',stores=new Map();
  const account=()=>typeof session!=='undefined'?session?.user_id:null;
  const entry=()=>{const id=account();if(!stores.has(id))stores.set(id,{loaded:false,rows:[],pending:null,error:''});return stores.get(id);};
  const day=value=>{const d=new Date(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value+'T12:00:00':Number(value)||value);return Number.isNaN(+d)?'':`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
  const hash=value=>{let h=14695981039346656037n;for(const c of JSON.stringify(value)){h^=BigInt(c.charCodeAt(0));h=BigInt.asUintN(64,h*1099511628211n);}return h.toString(16);};
  function snapshot(event,students=[]){const details=typeof lireDetailsDateAs==='function'?lireDetailsDateAs(event.comment):{};const ids=(details.participantStudentIds||[]).map(String);return{eventId:event.id,date:day(event.start_date_epoch_millis),label:event.label||'Sortie AS',details,participants:students.filter(s=>ids.includes(String(s.id))),missingParticipants:ids.some(id=>!students.some(s=>String(s.id)===id))};}
  function signatures(s){const d=s.details||{},values={...AsAdministrationDocuments.model(s,'form').values};
    // Canonical values preserve receipts saved before the display wording changed.
    // The separately tracked roster must not invalidate a form already sent without pupils.
    values.location=[d.exactLocation,d.administration?.contact].filter(Boolean).join('\n')||'À compléter';
    values.classes='La liste des participants sera transmise ultérieurement.';
    return{form:hash(values),participants:hash([s.date,[...(d.participantStudentIds||s.participants?.map(p=>p.id)||[])].map(String).sort()])};}
  async function load(refresh=false){const owner=account(),store=entry();if(!owner)return false;if(store.pending)return store.pending;if(store.loaded&&!refresh)return true;
    store.pending=(async()=>{try{const rows=await lireTable('eps_saved_tool_works',`eps_saved_tool_works?type=eq.${TYPE}&user_id=eq.${encodeURIComponent(owner)}&deleted=eq.false&select=*`,{ou:r=>r.user_id===owner&&r.type===TYPE&&!r.deleted});if(account()!==owner)return false;
      store.rows=[];for(const row of rows.filter(r=>r.user_id===owner&&r.type===TYPE&&!r.deleted)){try{const p=typeof row.payload==='string'?JSON.parse(row.payload):row.payload;if(p?.version===1&&p.eventId&&['form','participants','both','teacherReminder','teacherReminderSeen'].includes(p.kind)&&['gmail','manual','automatic'].includes(p.source))store.rows.push({...p,deliveryId:row.id});}catch{}}
      store.loaded=true;store.error='';return true;
    }catch{store.loaded=false;store.error='Le suivi des envois ne peut pas être chargé pour le moment.';return false;}finally{store.pending=null;}})();return store.pending;
  }
  function status(s){const store=entry();if(!store.loaded)return{known:false,error:store.error,form:null,participants:null};const sig=signatures(s),rows=store.rows.filter(r=>r.eventId===s.eventId&&r.eventDate===s.date).reverse().sort((a,b)=>String(b.sentAt).localeCompare(String(a.sentAt)));
    // Une case cochée à la main par le professeur fait foi : elle ne se décoche plus quand la fiche change.
    const latest=kind=>{const row=rows.find(r=>kind==='teacherReminder'?r.kind===kind:[kind,'both'].includes(r.kind)&&(r.source==='manual'||(kind==='form'?r.formSignature===sig.form:r.participantSignature===sig.participants)));return row?.sent===false?null:row||null;};
    return{known:true,form:latest('form'),participants:latest('participants'),teacherReminder:latest('teacherReminder'),history:store.rows.filter(r=>r.eventId===s.eventId&&r.kind!=='teacherReminderSeen').sort((a,b)=>String(b.sentAt).localeCompare(String(a.sentAt)))};
  }
  function receipt(s,kind,extra={}){if(!s.eventId)throw Error('Enregistrez la date AS avant de conserver son suivi.');const sig=signatures(s);return{version:1,eventId:String(s.eventId),eventDate:s.date,kind,formSignature:sig.form,participantSignature:sig.participants,sentAt:new Date().toISOString(),...extra};}
  async function save(payload,id='as-admin-delivery-'+crypto.randomUUID(),expectedOwner=account()){
    const owner=account();if(!owner||owner!==expectedOwner)throw Error('Le compte a changé. Revenez au compte de cet envoi pour conserver son suivi.');const now=new Date().toISOString();
    await enregistrerLigne('eps_saved_tool_works',{id,user_id:owner,type:TYPE,title:'Suivi administratif AS',class_id:null,period_number:1,payload:JSON.stringify(payload),created_at:now,updated_at:now,deleted:false});
    if(account()!==owner)throw Error('Le compte a changé pendant la sauvegarde du suivi.');const store=entry();store.rows=store.rows.filter(r=>r.deliveryId!==id);store.rows.push({...payload,deliveryId:id});store.loaded=true;if(globalThis.document)document.dispatchEvent(new CustomEvent('eps:as-admin-delivery'));return id;
  }
  function isModerator(){const id=account();try{return !!id&&localStorage.getItem(`eps:installation-manager-role:${id}`)==='true';}catch{return false;}}
  function relevant(event){const d=typeof lireDetailsDateAs==='function'?lireDetailsDateAs(event.comment):{};return event.user_id===account()||(d.accompanyingTeacherIds||[]).map(String).includes(String(account()));}
  function canManage(event){return !!account()&&(isModerator()||relevant(event));}
  function describe(s,{editable=false}={}){
    const state=status(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    if(!state.known)return '<p class="as-admin-status">'+esc(state.error||'Chargement du suivi de vos envois…')+'</p>';
    const line=(kind,label)=>{const row=state[kind],text=row?'envoyé le '+esc(new Date(row.sentAt).toLocaleDateString('fr-FR')):'à envoyer';return editable?`<label class="as-admin-check ${row?'sent':'waiting'}"><input type="checkbox" data-admin-sent="${kind}" ${row?'checked':''}><span>${label} envoyé${kind==='participants'?'e':''}<small>${text}</small></span></label>`:`<p class="as-admin-status ${row?'sent':'waiting'}">${row?'✓':'○'} ${label} : ${row?`${row.source==='manual'?'déclaré envoyé':'envoyé'} le ${esc(new Date(row.sentAt).toLocaleDateString('fr-FR'))}`:'à envoyer'}</p>`;};
    const reminder=state.teacherReminder?`<p class="as-admin-status sent">✓ Rappel envoyé aux professeurs accompagnants le ${esc(new Date(state.teacherReminder.sentAt).toLocaleDateString('fr-FR'))}</p>`:'';
    const history=state.history?.length&&!state.form&&!state.participants?'<p class="muted">Un envoi antérieur est conservé ; les informations de la sortie ont changé depuis.</p>':'';
    return '<div class="as-admin-statuses"><b>Vos envois à l’administration</b>'+line('form','Formulaire')+line('participants','Liste des participants')+reminder+history+'</div>';
  }
  // Une seule alerte par sortie. Formulaire à J-15, liste à J-10 ; à J-7, tout ce qui manque
  // encore rend la sortie urgente : le serveur n'envoie le rappel aux professeurs que pour
  // une fiche complète (formulaire et liste transmis, élèves et professeur renseignés).
  function missing(s,state,days){
    const d=s.details||{},send=[],complete=[];
    if(!state.form&&days<=15)send.push('formulaire');
    if(!state.participants&&days<=10)send.push('liste des participants');
    if(days<=7){
      if(!(d.participantStudentIds||[]).length)complete.push('élèves participants');
      if(!String(d.accompanyingTeacher||'').trim()&&!(d.accompanyingTeacherIds||[]).length)complete.push('professeur accompagnant');
      if(typeof dateAsComplete==='function'&&!dateAsComplete(d))complete.push('informations de la fiche');
    }
    return{send,complete};
  }
  function reminderLabel({send,complete}){
    const join=list=>list.length>1?list.slice(0,-1).join(', ')+' et '+list[list.length-1]:list[0]||'';
    const parts=[];
    if(send.length){const t=join(send);parts.push(t.charAt(0).toUpperCase()+t.slice(1)+' à envoyer');}
    if(complete.length)parts.push((parts.length?'à compléter : ':'À compléter : ')+complete.join(', '));
    return parts.join(' · ');
  }
  function reminders(events,today=new Date()){
    const current=day(today),ordinal=s=>Date.parse(s+'T00:00:00Z')/86400000,result=[];
    for(const event of events.filter(e=>!e.deleted&&relevant(e))){const s=snapshot(event),days=ordinal(s.date)-ordinal(current);if(!Number.isFinite(days)||days<0)continue;const state=status(s);if(!state.known)continue;
      // « Tout est bon » confirmé à l'enregistrement de la fiche : plus d'alerte pour cette date.
      if(s.details?.ficheValidee===true)continue;
      const parts=missing(s,state,days);if(!parts.send.length&&!parts.complete.length)continue;
      // Le créateur et chaque accompagnateur sélectionné doivent voir l'alerte centrale.
      const urgent=days<=7;
      result.push({event,kind:'event',days,urgent,missing:[...parts.send,...parts.complete],deadline:day(new Date(Date.parse(s.date+'T12:00:00')-(urgent?7:parts.send.includes('formulaire')?15:10)*86400000)),label:reminderLabel(parts)});
    }return result.sort((a,b)=>a.days-b.days);
  }
  // Rappels partis du serveur, à annoncer une fois à l'ouverture (comme « E-mails envoyés »).
  // La croix enregistre un reçu « teacherReminderSeen » sur le compte : la fenêtre ne revient
  // ni sur ce navigateur ni dans l'application. Au-delà de 14 jours, on ne l'annonce plus.
  function sentReminders(events=[],now=new Date()){const store=entry();if(!store.loaded)return[];
    const seen=new Set(store.rows.filter(r=>r.kind==='teacherReminderSeen').map(r=>String(r.reminderId)));
    return store.rows.filter(r=>r.kind==='teacherReminder'&&r.source==='automatic'&&r.sent!==false&&!seen.has(String(r.deliveryId))&&+now-Date.parse(r.sentAt)<=14*86400000)
      .map(r=>{const event=events.find(e=>String(e.id)===String(r.eventId));return{deliveryId:r.deliveryId,eventId:String(r.eventId),eventDate:r.eventDate,label:event?.label||r.label||'Sortie AS',recipients:Array.isArray(r.recipients)?r.recipients:[],sentAt:r.sentAt};})
      .sort((a,b)=>String(a.sentAt).localeCompare(String(b.sentAt)));
  }
  function acknowledgeReminder(r){return save({version:1,eventId:String(r.eventId),eventDate:r.eventDate,kind:'teacherReminderSeen',source:'manual',reminderId:String(r.deliveryId),sentAt:new Date().toISOString()});}
  globalThis.AsAdministrationTracking={load,status,receipt,save,snapshot,reminders,reminderLabel,relevant,canManage,day,TYPE,describe,sentReminders,acknowledgeReminder};
})();
