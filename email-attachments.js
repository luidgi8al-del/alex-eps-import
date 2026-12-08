/* Attachments stay in memory until the user explicitly prepares or sends the email. */
(()=>{
 // Formats acceptes : PDF, images, et documents Office / LibreOffice sans macros. Le type se
 // deduit de l'extension : Windows annonce parfois un .odt ou un .docx sans type, ou avec un
 // type generique. Le serveur (eps-as-slot-email) applique la meme liste et verifie le contenu.
 const MAX_BYTES=3*1024*1024,MAX_FILES=10,FORMATS={
  pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt:'application/vnd.oasis.opendocument.text',ods:'application/vnd.oasis.opendocument.spreadsheet',
  odp:'application/vnd.oasis.opendocument.presentation'};
 const TYPES=[...new Set(Object.values(FORMATS))],ACCEPT=[...Object.keys(FORMATS).map(e=>'.'+e),...TYPES].join(',');
 const GENERIQUES=['','application/octet-stream','application/zip','application/x-zip-compressed'];
 function typeOf(file){const ext=String(file?.name||'').toLowerCase().match(/\.([a-z0-9]{1,5})$/)?.[1]||'',annonce=String(file?.type||'').toLowerCase();
  // Sans extension, le type annonce suffit s'il est accepte ; une extension inconnue est refusee.
  if(!ext)return TYPES.includes(annonce)?annonce:null;const type=FORMATS[ext];if(!type)return null;return annonce===type||GENERIQUES.includes(annonce)||(type==='image/jpeg'&&annonce==='image/jpg')?type:null;}
 function validate(files){if(files.length>MAX_FILES)throw Error('Vous pouvez joindre jusqu’à 10 fichiers.');let bytes=0;for(const file of files){if(!typeOf(file))throw Error('« '+file.name+' » : formats acceptés PDF, PNG, JPEG, Word (.docx), Excel (.xlsx), PowerPoint (.pptx) ou LibreOffice (.odt, .ods, .odp).');if(!file.size)throw Error('« '+file.name+' » est vide.');bytes+=file.size;}if(bytes>MAX_BYTES)throw Error('Les pièces jointes ne doivent pas dépasser 3 Mo au total.');}
 function mount(overlay,{onChange=()=>{}}={}){
  const input=overlay.querySelector('#asEmailAttachment');if(!input)return null;
  input.multiple=true;input.accept=ACCEPT;let files=[],locked=false;
  const section=document.createElement('div');section.className='email-attachments';section.innerHTML='<ul class="email-attachment-list" aria-label="Fichiers joints"></ul><p class="email-attachment-status" role="status" aria-live="polite"></p>';
  input.closest('label').after(section);const list=section.querySelector('ul'),status=section.querySelector('p'),identity=file=>[file.name,file.size,file.lastModified].join(':');
  function render(){list.replaceChildren();files.forEach((file,index)=>{const li=document.createElement('li'),label=document.createElement('span'),name=document.createElement('b'),size=document.createElement('small'),remove=document.createElement('button');name.textContent=file.name;size.textContent=(file.size/1024).toLocaleString('fr-FR',{maximumFractionDigits:0})+' Ko';label.append(name,size);remove.type='button';remove.className='secondary email-attachment-remove';remove.textContent='×';remove.setAttribute('aria-label','Supprimer '+file.name);remove.disabled=locked;remove.onclick=()=>{if(locked)return;files.splice(index,1);render();onChange();};li.append(label,remove);list.append(li);});status.textContent=files.length?`${files.length} fichier(s) joint(s) · ${(files.reduce((n,f)=>n+f.size,0)/1024/1024).toLocaleString('fr-FR',{maximumFractionDigits:2})} Mo / 3 Mo`:'Aucun fichier joint.';status.classList.remove('error');}
  input.addEventListener('change',()=>{if(locked){input.value='';return;}try{const next=[...files],known=new Set(next.map(identity));for(const file of input.files){if(!known.has(identity(file))){next.push(file);known.add(identity(file));}}validate(next);files=next;render();onChange();}catch(e){status.textContent=e.message;status.classList.add('error');}finally{input.value='';}});
  async function read(){const snapshot=[...files];validate(snapshot);return Promise.all(snapshot.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('Impossible de lire « '+file.name+' ».'));reader.onload=()=>resolve({name:file.name,type:typeOf(file),content:String(reader.result||'').split(',')[1]||''});reader.readAsDataURL(file);})));
  }
  async function forServer(){const attachments=await read();const office=attachments.some(a=>!['application/pdf','image/png','image/jpeg'].includes(a.type));if(attachments.length<2&&!office)return{attachment:attachments[0]||null};
   let response;try{response=await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-slot-email`,{method:'POST',body:JSON.stringify({mode:'attachment_capabilities'})});}catch{throw Error('Impossible de vérifier le service d’envoi des pièces jointes. Aucun e-mail de ce lot n’a été envoyé. Réessayez avec une connexion ou utilisez Gmail professionnel.');}let capabilities={};try{capabilities=await response.json();}catch{}
   if(office&&(!response.ok||capabilities.officeFormats!==true))throw Error('L’envoi de fichiers Word, Excel, PowerPoint ou LibreOffice avec le compte AS nécessite la mise à jour du service d’envoi. Joignez un PDF, utilisez Gmail professionnel ou réessayez après cette mise à jour. Aucun e-mail de ce lot n’a été envoyé.');
   if(attachments.length<2)return{attachment:attachments[0]};
   if(!response.ok||capabilities.multipleAttachments!==true)throw Error('L’envoi de plusieurs pièces jointes avec le compte AS nécessite la mise à jour du service d’envoi. Utilisez Gmail professionnel ou réessayez après cette mise à jour. Aucun e-mail de ce lot n’a été envoyé.');
   return{attachments};
  }
  render();return{read,forServer,names:()=>files.map(f=>f.name).join('; '),lock:value=>{locked=value;input.disabled=value;list.querySelectorAll('button').forEach(button=>button.disabled=value);},count:()=>files.length};
 }
 globalThis.EpsEmailAttachments={mount,validate,typeOf,ACCEPT,MAX_BYTES,MAX_FILES};
})();

