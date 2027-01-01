/* « Enregistrer » une date AS demande si la fiche est complète. Compte fictif, rien n'est écrit. */
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f))}catch{res.statusCode=404;res.end()}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1280,390]){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await c.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
  await c.addInitScript(()=>{globalThis.__EPS_NATIVE_DIALOGS__=true});const p=await c.newPage(),errors=[],questions=[];p.on('pageerror',e=>errors.push(e.message));let reponse=true;
  // Les autres confirmations (professeur, conflit) sont acceptées ; celle de la fiche reçoit la réponse du test.
  p.on('dialog',d=>{if(/fiche de cette date est-elle complète/.test(d.message())){questions.push(d.message());return reponse?d.accept():d.dismiss();}d.accept();});
  await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  await p.evaluate(async()=>{await demarrerModeHorsConnexion();rafraichirApresSynchro=()=>{};assurerInscriptions=async()=>{};loadTeamContext=async()=>({members:[{id:'teacher-a',name:'Mme Démonstration'}]});unssStudents=[];unssSlots=[];globalThis.ecritures=[];enregistrerLigne=async(t,r)=>ecritures.push({table:t,row:structuredClone(r)});loadUnssDates=async()=>{};loadInstitutionCalendar=async()=>{};renderUnssDatesTab=()=>{};await openUnssDatePanel(null);});
  const derniere=()=>p.evaluate(()=>ecritures.filter(w=>w.table==='institution_calendar_events').at(-1)?.row);
  const detailsDe=row=>JSON.parse(row.comment.replace(/^EPS_AS_DETAILS:/,''));
  await p.locator('#asDateLabel').fill('Sortie de démonstration');await p.locator('#asDateValue').fill('2027-01-14');await p.locator('#asDateLocation').fill('Gymnase');

  // « Il manque des choses » : la fiche est enregistrée, l'alerte reste.
  reponse=false;await p.locator('#asDateSave').click();await p.waitForFunction(()=>ecritures.some(w=>w.table==='institution_calendar_events'));
  let row=await derniere();assert.equal(questions.length,1,'la question est posée à l’enregistrement');assert.equal(detailsDe(row).ficheValidee,false);
  const alerte=r=>p.evaluate(r=>{session.user_id=r.user_id;return AsAdministrationTracking.reminders([r],new Date('2027-01-10T12:00:00')).length;},r);
  assert.equal(await alerte(row),1,'« Il manque des choses » garde l’alerte');

  // « Tout est bon » : l'alerte disparaît, la carte n'est plus « à remplir ».
  reponse=true;await p.evaluate(r=>openUnssDatePanel(r),row);await p.locator('#asDateSave').click();await p.waitForFunction(n=>ecritures.filter(w=>w.table==='institution_calendar_events').length>n,1);
  row=await derniere();assert.equal(questions.length,2);assert.equal(detailsDe(row).ficheValidee,true);assert.equal(await alerte(row),0,'« Tout est bon » retire l’alerte');
  assert.equal(await p.evaluate(r=>dateAsAdministrationComplete(r),row),true,'la carte n’est plus « à remplir »');

  assert.equal(questions.length,2);assert.deepEqual(errors,[]);await c.close();console.log('PASS',width,'Enregistrer demande « tout est bon » ; la réponse garde ou retire l’alerte');
 }
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);server.closeAllConnections();server.close();process.exitCode=1});
