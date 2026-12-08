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
  await p.click('[data-admin-declare]');await p.waitForSelector('#asAdministrationOverlay');
  assert.equal(await p.locator('.as-admin-manual').getAttribute('open')!==null,true);
  await p.selectOption('[data-admin-manual-kind]','form');await p.fill('[data-admin-manual-date]','2026-12-01');await p.click('[data-admin-mark]');
  await p.waitForFunction(()=>document.querySelector('[data-admin-result]').textContent.includes('Envoi déclaré'));
  assert.equal(await p.evaluate(()=>adminSends.length),0);assert.equal(await p.evaluate(()=>adminDrafts.length),0);
  assert.match(await p.locator('[data-admin-date-status]').textContent(),/Formulaire : déclaré envoyé le 01\/12\/2026/);
  assert.match(await p.locator('[data-admin-date-status]').textContent(),/Liste des participants : à envoyer/);
  assert.equal(await p.evaluate(()=>adminWrites.filter(r=>r[0]==='eps_saved_tool_works').length),1);
  await p.locator('#asAdministrationOverlay [data-admin-close]').first().click();assert.equal(await p.locator('[data-admin-declare]').isVisible(),true);
  assert.deepEqual(errors,[]);await context.close();console.log('PASS',width,'direct external-send declaration, saved receipt, refreshed parent status, no email');
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
