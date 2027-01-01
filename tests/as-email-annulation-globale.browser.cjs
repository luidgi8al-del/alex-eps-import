/* E-mail AS › Annulation : date et créneaux annulés obligatoires, aucun crochet ne part, le serveur
   reçoit les créneaux annulés. Données fictives, l'envoi est intercepté : rien ne part. */
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f))}catch{res.statusCode=404;res.end()}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1280,390]){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await c.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
  await c.addInitScript(()=>{globalThis.__EPS_NATIVE_DIALOGS__=true});const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
  await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  await p.evaluate(async()=>{
    await demarrerModeHorsConnexion();
    unssSlots=[{id:'c1',activity_name:'Escalade',day_of_week:'mercredi',start_time:'13:00',end_time:'15:00'},{id:'c2',activity_name:'Badminton',day_of_week:'mercredi',start_time:'15:00',end_time:'17:00'},{id:'c3',activity_name:'Futsal',day_of_week:'jeudi',start_time:'12:00',end_time:'13:00'}];
    unssInscriptions=[{student_id:'s1',slot_id:'c1'},{student_id:'s1',slot_id:'c3'},{student_id:'s2',slot_id:'c2'},{student_id:'s3',slot_id:'c3'}];
    unssStudents=[{id:'s1',first_name:'Léa',last_name:'Démo',licensed:true,student_email:'lea@example.test',parent_email:'p1@example.test'},{id:'s2',first_name:'Tom',last_name:'Essai',licensed:true,student_email:'tom@example.test'},{id:'s3',first_name:'Zoé',last_name:'Fictive',licensed:true,student_email:'zoe@example.test'}];
    globalThis.envois=[];EpsEmailBackground.disponible=async()=>true;
    apiFetch=async(url,init)=>{envois.push(JSON.parse(init.body));return {ok:true,json:async()=>({ok:true,background:true,queued:1,total:1})};};
    ouvrirEmailGlobalLicencies(unssStudents);
  });
  await p.waitForSelector('#asEmailReason',{state:'attached'});
  const changer=(sel,val)=>p.evaluate(([s,v])=>{const el=document.querySelector(s);el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}));},[sel,val]);
  const cocher=sel=>p.evaluate(s=>{const el=document.querySelector(s);el.checked=true;el.dispatchEvent(new Event('change',{bubbles:true}));},sel);
  const resultat=()=>p.evaluate(()=>document.querySelector('#asEmailResult').textContent);
  const envoyer=()=>p.evaluate(()=>document.querySelector('#asEmailSend').click());

  await changer('#asEmailReason','cancelled');
  assert.equal(await p.evaluate(()=>document.querySelector('#asEmailCancelDateWrap').hidden),false,'la date de la séance annulée est demandée');
  assert.doesNotMatch(await p.inputValue('#asEmailMessage'),/\[activité\]|\[horaire\]/,'plus de [activité] ni [horaire] dans le modèle');
  await changer('#asEmailDestination','both');
  await cocher('[data-email-slot="c1"]');await cocher('[data-email-slot="c2"]');
  await cocher('#asEmailManualAll');
  await envoyer();
  assert.match(await resultat(),/date de la séance annulée/,'sans date, rien ne part');
  assert.equal(await p.evaluate(()=>envois.length),0);

  // On écrit une cause dans le message : changer la date la garde.
  await p.evaluate(()=>{const m=document.querySelector('#asEmailMessage');m.value=m.value.replace('Cordialement','Cause : compétition.\n\nCordialement');});
  await changer('#asEmailCancelDate','2027-01-06');
  const message=await p.inputValue('#asEmailMessage');
  assert.match(message,/mercredi 6 janvier 2027/);assert.match(message,/Cause : compétition\./,'le texte ajouté est gardé');
  assert.match(await p.inputValue('#asEmailSubject'),/mercredi 6 janvier 2027/);
  await envoyer();
  await p.waitForFunction(()=>envois.length===1);
  const corps=await p.evaluate(()=>envois[0]);
  assert.deepEqual([...corps.focusSlotIds].sort(),['c1','c2'],'le serveur reçoit les créneaux annulés');
  assert.deepEqual([...corps.selectedStudentIds].sort(),['s1','s2']);
  assert.doesNotMatch(corps.subject+corps.message,/\[[^\]]+\]/,'aucun crochet ne part');

  // Une autre raison avec un crochet oublié est bloquée aussi.
  await p.evaluate(()=>{document.querySelectorAll('#asSlotEmailOverlay').forEach(o=>o.remove());ouvrirEmailGlobalLicencies(unssStudents);});
  await p.waitForSelector('#asSlotEmailOverlay #asEmailReason',{state:'attached'});
  await p.evaluate(()=>{const o=document.querySelector('#asSlotEmailOverlay');o.querySelector('#asEmailReason').value='free';o.querySelector('#asEmailReason').dispatchEvent(new Event('change'));o.querySelector('#asEmailSubject').value='Information';o.querySelector('#asEmailDestination').value='both';o.querySelector('#asEmailDestination').dispatchEvent(new Event('change'));o.querySelector('#asEmailManualAll').checked=true;o.querySelector('#asEmailManualAll').dispatchEvent(new Event('change'));o.querySelector('#asEmailMessage').value='Bonjour,\n\n[Votre message]\n\nCordialement';o.querySelector('#asEmailSend').click();});
  const bloque=await resultat();
  assert.match(bloque,/Remplacez « \[Votre message\] »/,'un crochet oublié bloque l’envoi');
  assert.equal(await p.evaluate(()=>envois.length),1);
  assert.deepEqual(errors,[]);await c.close();console.log('PASS',width,'annulation depuis E-mail : date, créneaux, aucun crochet');
 }
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);server.closeAllConnections();server.close();process.exitCode=1});
