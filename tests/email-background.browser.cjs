// Envoi en arriere-plan : la campagne est deposee en une fois, la fenetre de suivi apparait,
// annonce la fin avec une croix, propose la reprise apres un refus Gmail, et l'ancien envoi par
// lots reste utilise tant que le serveur n'est pas pret. Aucun vrai e-mail.
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');fs.mkdirSync(path.join(root,'output/email-background'),{recursive:true});
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
for(const width of [1280,390]){
 const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
 await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await c.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
 await c.addInitScript(()=>{globalThis.__EPS_NATIVE_DIALOGS__=true});const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
 await p.evaluate(async()=>{
  await demarrerModeHorsConnexion();rafraichirApresSynchro=()=>{};assurerInscriptions=async()=>{};
  unssStudents=[{id:'p1',last_name:'TEST',first_name:'Élise',licensed:true,student_email:'a@example.org'},{id:'p2',last_name:'DEUX',first_name:'Tom',licensed:true,student_email:'b@example.org'}];
  unssSlots=[{id:'s1',activity_name:'Escalade',responsible_teacher:'Prof Test'}];unssInscriptions=[{student_id:'p1',slot_id:'s1'},{student_id:'p2',slot_id:'s1'}];
  globalThis.requetes=[];globalThis.patchs=[];globalThis.pret=true;
  globalThis.jobs=[];
  const previous=fetch;
  window.fetch=async(url,options={})=>{
   const u=String(url);
   if(u.includes('/functions/v1/eps-as-slot-email')){const body=JSON.parse(options.body);requetes.push(body);
    if(body.mode==='attachment_capabilities')return new Response(JSON.stringify({multipleAttachments:true,officeFormats:true,background:pret}));
    if(body.mode==='resume_background'){jobs=jobs.map(j=>j.campaign_id===body.campaignId?{...j,status:'queued',error_message:null}:j);return new Response(JSON.stringify({ok:true,resumed:true}));}
    if(body.background){jobs=[{campaign_id:body.requestId,status:'running',total:2,error_message:null,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),eps_email_campaigns:{subject:body.subject,sent_count:1,failed_count:0,missing_count:0}}];return new Response(JSON.stringify({ok:true,queued:true,campaignId:body.requestId,total:2,missing:[]}));}
    return new Response(JSON.stringify({sent:2,total:2,failed:0,hasMore:false}));}
   if(u.includes('/rest/v1/eps_email_jobs')){
    if((options.method||'GET')==='PATCH'){patchs.push({url:u,body:JSON.parse(options.body)});const id=decodeURIComponent(u.split('campaign_id=eq.')[1]);jobs=jobs.filter(j=>j.campaign_id!==id);return new Response(null,{status:204});}
    return new Response(JSON.stringify(jobs));}
   return previous(url,options);};
  await ouvrirEmailGlobalLicencies(unssStudents);
 });
 // 1. Envoi global : une seule demande, en arriere-plan, sans lots.
 await p.selectOption('#asEmailReason','free');await p.fill('#asEmailSubject','Sortie escalade');await p.click('#asEmailToRecipients');await p.selectOption('#asEmailDestination','students');await p.check('#asEmailManualAll');await p.click('#asEmailToMessage');await p.fill('#asEmailMessage','Bonjour');
 await p.click('#asEmailSend');
 await p.waitForFunction(()=>document.getElementById('asEmailResult').textContent.includes('Envoi lancé'));
 const envoi=await p.evaluate(()=>requetes.filter(r=>r.mode==='global_confirmations'));
 assert.equal(envoi.length,1,'une seule demande');assert.equal(envoi[0].background,true);assert.equal(envoi[0].batchOffset,undefined);
 assert.match(await p.locator('#asEmailResult').textContent(),/2 e-mail\(s\) partent en arrière-plan.*quitter le site/s);
 const carte=p.locator('#epsEmailJobs .eps-email-job');
 await p.locator('#asSlotEmailOverlay').screenshot({path:path.join(root,`output/email-background/lance-${width}.png`)});
 // La fenetre d'envoi se ferme (bouton Terminer) : la carte de suivi est dessous.
 await p.click('#asEmailSend');assert.equal(await p.locator('#asSlotEmailOverlay').count(),0);
 await carte.waitFor();assert.match(await carte.textContent(),/Envoi des e-mails en cours…«\s*Sortie escalade\s*»1 \/ 2/);
 // La croix pendant l'envoi cache l'avancement sans rien enregistrer sur le compte.
 await carte.locator('.fermer').click();assert.equal(await carte.count(),0);assert.equal(await p.evaluate(()=>patchs.length),0);
 // 2. Fin : la fenetre "E-mails envoyes" revient, la croix la ferme pour de bon.
 await p.evaluate(()=>{jobs[0]={...jobs[0],status:'done',finished_at:new Date().toISOString(),eps_email_campaigns:{...jobs[0].eps_email_campaigns,sent_count:2,missing_count:1}};return EpsEmailBackground.actualiser();});
 await carte.waitFor();await p.waitForTimeout(400);assert.match(await carte.textContent(),/✓ E-mails envoyés.*2 \/ 2 envoyés.*1 élève sans adresse/s);
 await p.screenshot({path:path.join(root,`output/email-background/fini-${width}.png`)});
 await carte.locator('.fermer').click();await p.waitForFunction(()=>patchs.length===1);
 assert.ok(await p.evaluate(()=>!!patchs[0].body.acknowledged_at));assert.equal(await carte.count(),0);
 // 3. Refus Gmail : "Envoi interrompu" et reprise.
 await p.evaluate(()=>{jobs=[{campaign_id:'c-pause',status:'paused',total:40,error_message:'TEST Élise : 454 Too many login attempts',created_at:new Date().toISOString(),updated_at:new Date().toISOString(),eps_email_campaigns:{subject:'Rappel',sent_count:12,failed_count:1,missing_count:0}}];return EpsEmailBackground.actualiser();});
 await carte.waitFor();await p.waitForTimeout(400);assert.match(await carte.textContent(),/⚠ Envoi interrompu.*12 \/ 40 envoyés.*454/s);
 if(width<600){const nav=await p.locator('#mobileBottomNav').boundingBox(),box=await carte.boundingBox();if(nav)assert.ok(box.y+box.height<=nav.y+1,'la carte reste au-dessus de la barre du bas');}
 await p.screenshot({path:path.join(root,`output/email-background/pause-${width}.png`)});
 await carte.locator('.reprendre').click();await p.waitForFunction(()=>requetes.some(r=>r.mode==='resume_background'&&r.campaignId==='c-pause'));
 await p.waitForFunction(()=>document.querySelector('#epsEmailJobs .eps-email-job')?.textContent.includes('en cours'));
 // 4. Creneau : meme chemin en arriere-plan.
 await p.evaluate(async()=>{jobs=[];document.getElementById('asSlotEmailOverlay')?.remove();await ouvrirEmailCreneau(unssSlots[0]);});
 await p.locator('#asEmailRecipients summary').click();await p.check('input[name=asEmailAudience][value=students]');await p.selectOption('#asEmailTemplate','free');await p.fill('#asEmailSubject','Créneau');await p.fill('#asEmailMessage','Bonjour');
 await p.click('#asEmailSend');await p.waitForFunction(()=>requetes.some(r=>r.slotId==='s1'));
 assert.equal(await p.evaluate(()=>requetes.find(r=>r.slotId==='s1').background),true);
 await p.waitForFunction(()=>document.getElementById('asEmailResult').textContent.includes('Envoi lancé'));
 // 5. Serveur pas encore pret (SQL non lance) : l'envoi par lots d'avant.
 await p.evaluate(async()=>{pret=false;requetes=[];jobs=[];document.getElementById('asSlotEmailOverlay')?.remove();await ouvrirEmailGlobalLicencies(unssStudents);});
 await p.selectOption('#asEmailReason','free');await p.fill('#asEmailSubject','Ancien');await p.click('#asEmailToRecipients');await p.selectOption('#asEmailDestination','students');await p.check('#asEmailManualAll');await p.click('#asEmailToMessage');await p.fill('#asEmailMessage','Bonjour');
 await p.click('#asEmailSend');await p.waitForFunction(()=>requetes.some(r=>r.mode==='global_confirmations'));
 const ancien=await p.evaluate(()=>requetes.find(r=>r.mode==='global_confirmations'));assert.equal(ancien.background,undefined);assert.equal(ancien.batchOffset,0);
 await p.waitForFunction(()=>document.getElementById('asEmailResult').textContent.includes('envoyé(s) sur 2'));
 assert.deepEqual(errors,[]);await c.close();
}
console.log('email-background: depot unique, suivi, fin avec croix, reprise apres refus, creneau et repli sur l envoi par lots OK');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
