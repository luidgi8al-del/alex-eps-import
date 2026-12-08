const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':f.endsWith('.pdf')?'application/pdf':f.endsWith('.docx')?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1280,390,320]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',acceptDownloads:true});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await context.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  await p.evaluate(async()=>{
   await demarrerModeHorsConnexion();rafraichirApresSynchro=()=>{};assurerInscriptions=async()=>{};loadTeamContext=async()=>({members:[{id:'teacher',name:'Professeur Démonstration'}]});unssStudents=[{id:'p1',last_name:'DUPONT',first_name:'Élise',division:'2nde1',licensed:true},{id:'p2',last_name:'MARTIN',first_name:'Adam',division:'3e2',licensed:true}];unssSlots=[];globalThis.adminWrites=[];enregistrerLigne=async(...args)=>adminWrites.push(args);loadUnssDates=async()=>{};loadInstitutionCalendar=async()=>{};renderUnssDatesTab=()=>{};
   globalThis.adminAccount={connected:true,email:'prof-demo@citescolairehugorenoir.org'};gmailDraftState=()=>adminAccount;connectGmailProfessional=async()=>adminAccount;
   globalThis.adminDrafts=[];globalThis.adminSends=[];createGmailDraft=async d=>{adminDrafts.push(d);return {id:'draft-fixture'};};sendGmailDraft=async(id,guard)=>{adminSends.push({id,guard});return {id:'message-fixture'};};
   await openUnssDatePanel({id:'date-fixture',label:'Rencontre escalade',kind:'SORTIE',start_date_epoch_millis:new Date('2026-12-18T12:00:00').getTime(),comment:ecrireDetailsDateAs({activity:'Escalade',participantStudentIds:['p1','p2'],accompanyingTeacher:'Professeur Démonstration',accompanyingTeacherIds:['teacher'],exactLocation:'Gymnase du lycée',travelRequired:false,meetingTime:'08:00',endTime:'18:00'})});
  });
  await p.fill('[data-admin-field=phone]','0600000000');await p.fill('[data-admin-field=contact]','Accueil du gymnase — 0500000000');await p.fill('[data-admin-field=objectives]','Rencontre sportive et coopération entre élèves.');await p.fill('[data-admin-field=expenses]','Néant');
  await p.click('[data-admin-create]');await p.waitForSelector('#asAdministrationOverlay');assert.doesNotMatch(await p.locator('[data-admin-recipients]').inputValue(),/intendance/);await p.locator('#asAdministrationOverlay [data-admin-close]').first().click();
  await p.check('[data-admin-field=busRequired]');assert.equal(await p.locator('#asDateTravel').isChecked(),true);await p.fill('#asDateDeparture','08:00');await p.fill('#asDateReturn','18:00');
  await p.click('[data-admin-create]');await p.selectOption('[data-admin-content]','both');
  assert.equal((await p.locator('[data-admin-recipients]').inputValue()).split('\n').length,3);assert.match(await p.locator('[data-admin-recipients]').inputValue(),/sec-intendance/);
  if(width===390)await p.screenshot({path:path.join(root,'output/as-admin-template/formulaire-mobile.png')});
  for(const format of ['docx','pdf']){
   const downloadPromise=p.waitForEvent('download');await p.click(`[data-admin-download=${format}]`);const download=await downloadPromise;
   if(width===1280)await download.saveAs(path.join(root,`output/as-admin-template/generated.${format}`));
   assert.equal(download.suggestedFilename(),`sortie-administration-2026-12-18.${format}`);
  }
  await p.fill('[data-admin-extra]','autre@citescolairehugorenoir.org ; prov-adjoint@citescolairehugorenoir.org');assert.equal(await p.locator('[data-admin-send]').isDisabled(),true);
  if(width===320)await p.selectOption('[data-admin-format]','docx');
  await p.check('[data-admin-confirm]');
  if(width===1280){await p.evaluate(()=>adminAccount.email='autre-compte@example.org');await p.click('[data-admin-send]');assert.equal(await p.evaluate(()=>adminDrafts.length),0);assert.equal(await p.locator('[data-admin-confirm]').isChecked(),false);await p.evaluate(()=>adminAccount.email='prof-demo@citescolairehugorenoir.org');await p.click('[data-admin-connect]');await p.check('[data-admin-confirm]');}
  // Scroll into view first; modal content can be longer than the viewport.
  await p.locator('[data-admin-send]').scrollIntoViewIfNeeded();
  assert.equal(await p.locator('#asAdministrationOverlay main').evaluate(e=>e.scrollWidth-e.clientWidth),0);
  await p.click('[data-admin-send]');await p.waitForFunction(()=>adminSends.length===1);
  const sent=await p.evaluate(()=>({drafts:adminDrafts,sends:adminSends}));assert.equal(sent.drafts.length,1);assert.equal(sent.drafts[0].to.split(', ').length,4);assert.equal(sent.drafts[0].attachment.type,width===320?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'application/pdf');assert.equal(sent.sends[0].guard.expectedSenderEmail,'prof-demo@citescolairehugorenoir.org');assert.equal(await p.locator('[data-admin-send]').isDisabled(),true);
  await p.locator('#asAdministrationOverlay [data-admin-close]').first().click();
  assert.equal(await p.locator('[data-admin-sent=form]').isChecked(),true);assert.equal(await p.locator('[data-admin-sent=participants]').isChecked(),true);
  await p.click('#asDateSave');await p.waitForFunction(()=>adminWrites.filter(r=>r[0]==='institution_calendar_events').length===2);const saved=await p.evaluate(()=>lireDetailsDateAs(adminWrites.filter(r=>r[0]==='institution_calendar_events').at(-1)[1].comment));assert.equal(saved.administration.busRequired,true);assert.equal(saved.administration.phone,'0600000000');assert.deepEqual(saved.participantStudentIds,['p1','p2']);assert.equal(await p.evaluate(()=>adminWrites.filter(r=>r[0]==='eps_saved_tool_works').length),1);
  if(width===1280){
   const stress=await p.evaluate(async()=>{const snapshot={date:'2026-12-18',label:'Sortie de test avec un grand groupe',details:{exactLocation:'Gymnase',accompanyingTeacher:'Professeur Démonstration',meetingTime:'08:00',endTime:'18:00',administration:{responsible:'Professeur Démonstration',phone:'0600000000',objectives:'Coopération et autonomie. '.repeat(45),expenses:'Néant'}},participants:Array.from({length:70},(_,i)=>({last_name:'ÉLÈVE '+String(i+1).padStart(3,'0'),first_name:'Prénom '+(i+1),division:'2nde1'}))};const m=AsAdministrationDocuments.model(snapshot),output={};for(const format of ['docx','pdf']){const bytes=new Uint8Array(await (await AsAdministrationDocuments[format](m)).arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));output[format]=btoa(binary);}return output;});
   for(const format of ['docx','pdf'])fs.writeFileSync(path.join(root,`output/as-admin-template/stress.${format}`),Buffer.from(stress[format],'base64'));
   await p.evaluate(()=>{sendGmailDraft=async()=>{adminSends.push({uncertain:true});throw Error('Réponse réseau perdue');};AsAdministration.open({eventId:'uncertain-test',date:'2026-12-18',label:'Sortie test',participants:[{last_name:'Test',first_name:'Test',division:'2nde1'}],details:{exactLocation:'Gymnase',accompanyingTeacher:'Professeur Démonstration',meetingTime:'08:00',endTime:'18:00',administration:{phone:'0600000000',responsible:'Professeur Démonstration',objectives:'Coopération',expenses:'Néant'}}});});
   await p.check('[data-admin-confirm]');await p.click('[data-admin-send]');await p.waitForFunction(()=>document.querySelector('[data-admin-result]').textContent.includes('Envoi non confirmé'));
   assert.equal(await p.locator('[data-admin-send]').isDisabled(),true);assert.equal(await p.locator('[data-admin-gmail]').isVisible(),true);const n=await p.evaluate(()=>adminSends.length);await p.evaluate(()=>document.querySelector('[data-admin-send]').onclick());assert.equal(await p.evaluate(()=>adminSends.length),n);
  }
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log('PASS AS administration desktop/mobile: live date fields, persisted additions, bus/recipients, DOCX/PDF download, participant annex, explicit professional send with attachment, no double send; no real emails');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
