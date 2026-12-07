const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{let p=path.join(root,decodeURIComponent(req.url.split('?')[0]));try{if(fs.statSync(p).isDirectory())p=path.join(p,'index.html');res.setHeader('Content-Type',p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.json')||p.endsWith('.webmanifest')?'application/json':p.endsWith('.svg')?'image/svg+xml':'text/html');res.end(fs.readFileSync(p))}catch{res.statusCode=404;res.end()}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;const browser=await chromium.launch({channel:'chrome',headless:true});try{
 const context=await browser.newContext({serviceWorkers:'allow'});let page=await context.newPage();await page.goto(`${origin}/offline.html`);
 const prepared=await page.evaluate(async()=>{await navigator.serviceWorker.register('/service-worker.js');const registration=await navigator.serviceWorker.ready;return new Promise((resolve,reject)=>{const channel=new MessageChannel();const timer=setTimeout(()=>reject(Error('Préparation trop longue')),60000);channel.port1.onmessage=e=>{if(e.data.error){clearTimeout(timer);reject(Error(e.data.error))}if(e.data.done){clearTimeout(timer);resolve(e.data)}};registration.active.postMessage({type:'PREPARE_OFFLINE'},[channel.port2])})});
 assert(prepared.done);await context.setOffline(true);await page.close();page=await context.newPage();
 await page.goto(`${origin}/index.html`,{waitUntil:'domcontentloaded'});
 const result=await page.evaluate(async()=>{
  const registration=await navigator.serviceWorker.ready;
  const ready=await new Promise(resolve=>{const c=new MessageChannel();c.port1.onmessage=e=>resolve(e.data);registration.active.postMessage({type:'CHECK_OFFLINE'},[c.port2])});
  const db=await import('./pwa/storage/database.js');db.utiliserCompte('offline-computer-test');
  const {saveLocalRecord,readLocalRecord}=await import('./pwa/storage/records.js');
  await saveLocalRecord({entity:'evaluation_scores',id:'offline-score',version:0,data:{id:'offline-score',points:7}});
  return {ready,online:navigator.onLine,points:(await readLocalRecord('evaluation_scores','offline-score')).data.points,interface:typeof showTab};
 });assert.equal(result.online,false);assert.equal(result.ready.ready,true);assert.equal(result.points,7);assert.equal(result.interface,'function');
 await page.reload({waitUntil:'domcontentloaded'});
 assert.equal(await page.evaluate(async()=>{const d=await import('./pwa/storage/database.js');d.utiliserCompte('offline-computer-test');return (await(await import('./pwa/storage/records.js')).readLocalRecord('evaluation_scores','offline-score')).data.points}),7);
 // The new mobile shell and its device preference must also load from the actual PWA cache.
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(async()=>{session={user_id:'offline-computer-test',email:'offline@example.test',access_token:'test'};localStorage.setItem('eps:installation-manager-role:offline-computer-test','false');localStorage.setItem(`eps:offline-schema-3:${SUPABASE_URL}:${session.user_id}`,'3');localStorage.setItem('alex_eps_session',JSON.stringify(session));await showMainView();EpsMobileDisplay.setMode('mobile');});
 await page.waitForSelector('body.mobile-simple #mobileHome:not([hidden])');
 assert.equal(await page.locator('#mobileHome .mobile-home-link').count(),4);
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForSelector('body.mobile-simple #mobileHome:not([hidden])');assert.equal(await page.evaluate(()=>EpsMobileDisplay.getMode()),'mobile');
 assert.equal(await page.evaluate(()=>navigator.onLine),false);
 assert.equal(await page.evaluate(()=>typeof openRunningBilan),'function');
 assert.equal(await page.evaluate(()=>typeof EpsAssessmentStatus.changeDate),'function');
  assert.equal(await page.evaluate(()=>typeof EpsLvhCalendar.merge),'function');
  assert.equal(await page.evaluate(()=>EpsLvhCalendar.events.some(e=>e.id==='lvh-2026-2027-may21-code')),true);
  const administrativeDocuments=await page.evaluate(async()=>{
    const model=AsAdministrationDocuments.model({date:'2026-12-18',label:'Sortie hors connexion',details:{},participants:[{last_name:'Test',first_name:'Élève',division:'3e1'}]});
    const word=await AsAdministrationDocuments.docx(model),pdf=await AsAdministrationDocuments.pdf(model);
    return {word:word.size,pdf:pdf.size,offline:!navigator.onLine};
  });
  assert(administrativeDocuments.offline&&administrativeDocuments.word>1000&&administrativeDocuments.pdf>1000);
 const savedOffline=await page.evaluate(async()=>{
  await demarrerModeHorsConnexion();
  const source={id:'past-evaluation',user_id:session.user_id,cycle_id:'offline-cycle',type:'PONCTUELLE',label:'Séance passée',date_epoch_millis:Date.now()};
  await EpsAssessmentStatus.changeDate('evaluation',source,'2026-09-01');
  await EpsAssessmentStatus.set('offline-class',1,'evaluation',source,true);
  const administration={eventId:'offline-administration',date:'2027-01-20',label:'Sortie hors connexion',details:{participantStudentIds:[]}};
  await AsAdministrationTracking.load(true);
  await AsAdministrationTracking.save(AsAdministrationTracking.receipt(administration,'form',{source:'manual'}),'offline-admin-receipt');
  const records=await import('./pwa/storage/records.js'),pending=await import('./pwa/sync/outbox.js');
  return{date:EpsAssessmentStatus.day((await records.readLocalRecord('evaluations',source.id)).data.date_epoch_millis),finished:EpsAssessmentStatus.completed('offline-class','evaluation',source.id,false),queued:await pending.countPendingOperations()};
 });
 assert.equal(savedOffline.date,'2026-09-01');assert.equal(savedOffline.finished,true);assert(savedOffline.queued>=2);
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForSelector('body.mobile-simple #mobileHome:not([hidden])');
 assert.equal(await page.evaluate(async()=>{await demarrerModeHorsConnexion();await EpsAssessmentStatus.load('offline-class');return EpsAssessmentStatus.completed('offline-class','evaluation','past-evaluation',false)}),true);
 assert.equal(await page.evaluate(async()=>{await AsAdministrationTracking.load(true);return !!AsAdministrationTracking.status({eventId:'offline-administration',date:'2027-01-20',label:'Sortie hors connexion',details:{participantStudentIds:[]}}).form;}),true);
 assert.equal(await page.evaluate(()=>RunningBilan.calculate([{id:'offline',date:1,status:'complete',score:6,perf:3,reg:3,average:200,gap:5,signature:'0:run'}]).score),10);
 await context.setOffline(false);assert.equal(await page.evaluate(async()=> (await fetch('/manifest.webmanifest')).ok),true);
 console.log('PASS actual desktop PWA service worker: all assets prepared, close/reopen and reload with network disabled, local score survives, network returns');
 await context.close();
}finally{await browser.close();server.close()}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
