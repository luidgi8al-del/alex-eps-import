const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1280,390,320]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await context.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  await p.evaluate(async()=>{
   await demarrerModeHorsConnexion();rafraichirApresSynchro=()=>{};
   const at=d=>new Date(d+'T12:00:00').getTime();
   globalThis.calendarTestRows=[{id:'as',label:'AS déjà saisie',kind:'SORTIE',start_date_epoch_millis:at('2027-02-04'),end_date_epoch_millis:at('2027-02-04'),comment:'Personnel',version:7},{id:'bac',label:'BAC EPS déjà saisi',kind:'BAC_EPS',start_date_epoch_millis:at('2027-05-13'),end_date_epoch_millis:at('2027-05-13'),comment:'Ne pas déplacer',version:5},{id:'parents',label:'Réunion parents-professeurs 2GT — orientation et fiche dialogue',kind:'AUTRE',start_date_epoch_millis:at('2027-01-05'),end_date_epoch_millis:at('2027-01-05')}];
   globalThis.calendarTestBefore=JSON.stringify(calendarTestRows);globalThis.calendarWrites=[];enregistrerLigne=async(...args)=>calendarWrites.push(args);supprimerLigne=async(...args)=>calendarWrites.push(args);
   const read=lireTable;lireTable=async(table,...args)=>table==='institution_calendar_events'?calendarTestRows:table==='eps_period_dates'?[{grade:'TERMINALE',number:1,end_date:'2027-02-05'}]:read(table,...args);
   document.querySelectorAll('[id^=tab-]').forEach(el=>el.style.display=el.id==='tab-programmation'?'block':'none');planningMode='calendrier';renderPlanningTab();await loadInstitutionCalendar();
  });
  assert.equal(await p.locator('[data-calendar-important]').count(),4);
  await p.click('[data-calendar-important=ETABLISSEMENT]');
  assert.match(await p.locator('.calendar-date-list').innerText(),/Réunion parents-professeurs 1ère et Terminale/);
  assert.match(await p.locator('.calendar-date-list').innerText(),/Nuit du Code/);
  assert.equal(await p.locator('.calendar-date-row').filter({hasText:'Réunion parents-professeurs 2GT'}).count(),1,'server event not duplicated');
  await p.click('[data-calendar-important=AS]');assert.match(await p.locator('.calendar-date-list').innerText(),/AS déjà saisie/);assert.match(await p.locator('.calendar-date-list').innerText(),/Cross LVH/);
  await p.click('[data-calendar-important=EPS]');assert.match(await p.locator('.calendar-date-list').innerText(),/BAC EPS déjà saisi/);assert.match(await p.locator('.calendar-date-list').innerText(),/04\/02\/2027/);
  const dayTitle=await p.locator('[data-cal-jour="2027-02-04"]').getAttribute('title');assert.match(dayTitle,/BAC EPS CCF1/);assert.match(dayTitle,/AS déjà saisie/);assert.match(dayTitle,/Stage escalade/);
  await p.evaluate(()=>ouvrirJourCalendrier('2027-01-07','lvh-2026-2027-jan07-parents-lycee'));
  assert.equal(await p.locator('#jourSaveBtn').count(),0);assert.equal(await p.locator('#jourDeleteBtn').count(),0);assert.match(await p.locator('#planningPanel').innerText(),/04\/12\/2026/);
  await p.click('#jourCancelBtn');
  assert.equal(await p.evaluate(()=>JSON.stringify(calendarTestRows)===calendarTestBefore),true);
  assert.deepEqual(await p.evaluate(()=>calendarWrites),[]);
  await p.click('[data-calendar-important=ETABLISSEMENT]');assert.equal(await p.locator('.calendar-date-list').evaluate(e=>e.scrollWidth-e.clientWidth),0);
  await p.evaluate(()=>loadInstitutionCalendar());assert.equal(await p.evaluate(()=>calendarEvents.filter(e=>e.label.includes('Réunion parents-professeurs 2GT')).length),1);
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log('PASS updated calendar 1280/390/320: missing source events in grid and reminders, saved AS/BAC plus calculated CCF unchanged, dedup/reload, source read-only, zero server writes');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
