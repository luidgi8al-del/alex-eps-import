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
  await p.evaluate(()=>{const previous=lireTable;lireTable=async(name,...args)=>name==='eps_saved_tool_works'?adminWrites.filter(r=>r[0]===name).map(r=>r[1]):previous(name,...args);});
  assert.equal(await p.locator('[data-admin-declare]').count(),0);
  await p.check('[data-admin-sent=form]');await p.waitForFunction(()=>document.querySelector('[data-admin-sent=form]')?.checked&&!document.querySelector('[data-admin-sent=form]')?.disabled);
  assert.equal(await p.evaluate(()=>adminWrites.filter(r=>r[0]==='eps_saved_tool_works').length),1);assert.equal(await p.evaluate(()=>adminSends.length+adminDrafts.length),0);
  await p.check('[data-admin-sent=participants]');await p.waitForFunction(()=>!document.querySelector('[data-admin-sent=participants]').disabled);assert.equal(await p.locator('[data-admin-sent=participants]').isChecked(),true);
  await p.uncheck('[data-admin-sent=form]');await p.waitForFunction(()=>!document.querySelector('[data-admin-sent=form]').disabled);assert.equal(await p.locator('[data-admin-sent=form]').isChecked(),false);assert.equal(await p.locator('[data-admin-sent=participants]').isChecked(),true);
  await p.evaluate(async()=>{await AsAdministrationTracking.load(true);document.querySelector('.as-admin-fields').refreshAdministrationStatus();});assert.equal(await p.locator('[data-admin-sent=form]').isChecked(),false);assert.equal(await p.locator('[data-admin-sent=participants]').isChecked(),true);
  assert.deepEqual(errors,[]);await context.close();console.log('PASS',width,'manual check/uncheck, independent persisted statuses, no emails');
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
