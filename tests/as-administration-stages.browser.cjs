const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1280,390,320]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',acceptDownloads:true});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await context.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  await p.evaluate(async()=>{
   await demarrerModeHorsConnexion();rafraichirApresSynchro=()=>{};globalThis.loadHomeSummariesFixture=loadHomeModuleSummaries;loadHomeModuleSummaries=async()=>{};
   const original=lireTable;globalThis.receipts=[];globalThis.failReceipt=true;globalThis.sends=[];globalThis.drafts=[];
   lireTable=async(table,...args)=>table==='eps_saved_tool_works'?receipts:original(table,...args);
   enregistrerLigne=async(table,row)=>{if(table==='eps_saved_tool_works'){if(failReceipt)throw Error('Sauvegarde momentanément indisponible');receipts=receipts.filter(r=>r.id!==row.id).concat(row);}};
   gmailDraftState=()=>({connected:true,email:'prof-demo@example.org'});createGmailDraft=async d=>{drafts.push(d);return{id:'draft-'+drafts.length};};sendGmailDraft=async()=>{sends.push(1);return{id:'message-'+sends.length};};
   globalThis.stageSnapshot={eventId:'stages',date:'2027-01-20',label:'Rencontre de test',participants:[],details:{participantStudentIds:[],exactLocation:'Gymnase',accompanyingTeacher:'Professeur Test',meetingTime:'08:00',endTime:'18:00',administration:{phone:'0600000000',responsible:'Professeur Test',objectives:'Rencontre sportive',expenses:'Néant'}}};AsAdministration.open(stageSnapshot);
  });
  assert.equal(await p.locator('[data-admin-content]').inputValue(),'form');assert.match(await p.locator('[data-admin-message]').inputValue(),/transmise ultérieurement/);
  for(const format of ['docx','pdf']){const wait=p.waitForEvent('download');await p.click(`[data-admin-download=${format}]`);const d=await wait;assert.equal(d.suggestedFilename(),`formulaire-administration-2027-01-20.${format}`);if(width===1280)await d.saveAs(path.join(root,`output/as-admin-template/form-only.${format}`));}
  assert.equal(await p.evaluate(()=>receipts.length),0,'download must not count as sent');
  await p.check('[data-admin-confirm]');await p.click('[data-admin-send]');await p.waitForFunction(()=>document.querySelector('[data-admin-result]').textContent.includes('suivi n’a pas été sauvegardé'));
  assert.equal(await p.evaluate(()=>sends.length),1);assert.equal(await p.locator('[data-admin-send]').isDisabled(),true);assert.equal(await p.locator('[data-admin-content]').isDisabled(),true);
  await p.evaluate(()=>failReceipt=false);await p.click('[data-admin-save-receipt]');await p.waitForFunction(()=>receipts.length===1);assert.equal(await p.evaluate(()=>sends.length),1);
  assert.match(await p.locator('[data-admin-tracking]').innerText(),/Formulaire : envoyé/);assert.match(await p.locator('[data-admin-tracking]').innerText(),/Liste des participants : à envoyer/);
  await p.selectOption('[data-admin-content]','participants');await p.click('[data-admin-download=pdf]');await p.waitForFunction(()=>document.querySelector('[data-admin-result]').textContent.includes('Sélectionnez les participants'));
  await p.locator('#asAdministrationOverlay [data-admin-close]').first().click();
  await p.evaluate(()=>{stageSnapshot.participants=[{id:'p1',last_name:'DUPONT',first_name:'Élise',division:'2nde1'}];stageSnapshot.details.participantStudentIds=['p1'];AsAdministration.open(stageSnapshot);});
  await p.waitForFunction(()=>document.querySelector('[data-admin-tracking]').textContent.includes('Formulaire : envoyé'));assert.equal(await p.locator('[data-admin-content]').inputValue(),'both');assert.doesNotMatch(await p.locator('[data-admin-message]').inputValue(),/ultérieurement/);assert.match(await p.locator('.as-admin-preview').textContent(),/Voir liste des participants/);await p.selectOption('[data-admin-content]','participants');
  for(const format of ['docx','pdf']){const wait=p.waitForEvent('download');await p.click(`[data-admin-download=${format}]`);const d=await wait;assert.equal(d.suggestedFilename(),`participants-administration-2027-01-20.${format}`);if(width===1280)await d.saveAs(path.join(root,`output/as-admin-template/list-only.${format}`));}
  await p.check('[data-admin-confirm]');await p.click('[data-admin-send]');await p.waitForFunction(()=>receipts.length===2);assert.equal(await p.evaluate(()=>sends.length),2);assert.match(await p.locator('[data-admin-tracking]').innerText(),/Liste des participants : envoyé/);assert.match(await p.evaluate(()=>drafts[1].subject),/^Participants/);
  assert.equal(await p.locator('#asAdministrationOverlay main').evaluate(e=>e.scrollWidth-e.clientWidth),0);
  if(width===390)await p.screenshot({path:path.join(root,'output/as-admin-template/stages-mobile.png')});
  await p.locator('#asAdministrationOverlay [data-admin-close]').first().click();
  await p.evaluate(()=>AsAdministration.open({...stageSnapshot,eventId:'manual-stage'}));await p.locator('.as-admin-manual summary').click();await p.click('[data-admin-mark]');await p.waitForFunction(()=>receipts.length===3);assert.equal(await p.evaluate(()=>sends.length),2);assert.match(await p.locator('[data-admin-tracking]').innerText(),/déclaré envoyé/);
  const restored=await p.evaluate(async()=>{await AsAdministrationTracking.load(true);return !!AsAdministrationTracking.status({...stageSnapshot,eventId:'manual-stage'}).form;});assert.equal(restored,true);
  await p.locator('#asAdministrationOverlay [data-admin-close]').first().click();
  const reminders=await p.evaluate(async()=>{
   const date=new Date();date.setDate(date.getDate()+9);date.setHours(12,0,0,0);
   const event={id:'reminder-event',user_id:session.user_id,label:'Compétition à préparer',kind:'SORTIE',start_date_epoch_millis:+date,comment:ecrireDetailsDateAs({participantStudentIds:[],accompanyingTeacher:'Professeur Test'})};
   const original=lireTable;lireTable=async(table,...args)=>table==='institution_calendar_events'?[event]:original(table,...args);
   await loadHomeSummariesFixture();unssDateEvents=[event];renderUnssDatesTab();
   return{count:document.querySelectorAll('.as-admin-reminders button').length,title:document.getElementById('homeAsSummary').textContent,mobile:document.querySelector('#mobileHome [data-mobile-tab=unss] small')?.textContent};
  });assert.equal(reminders.count,2);assert.match(reminders.title,/Formulaire administratif à envoyer/);assert.match(reminders.mobile,/Formulaire à envoyer/);
  await p.evaluate(()=>{showTab=()=>{};initUnssTab=async()=>{};showUnssTab=async mode=>{globalThis.reminderDestination=mode;};document.querySelector('#mobileHome [data-mobile-tab=unss]').click();});await p.waitForFunction(()=>globalThis.reminderDestination==='dates');
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log('PASS 1280/390/320: form without pupils, separate list later, no false sent status on download, receipt retry without duplicate email, persisted manual declaration, no overflow; Gmail mocked');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
