const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1280,390,320]){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await c.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
  const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  await p.evaluate(async()=>{
    await demarrerModeHorsConnexion();
    rafraichirApresSynchro=()=>{};
    globalThis.annualTestData={
      classes:[{id:'term',name:'Terminale Jeudi',grade:'TERMINALE',user_id:'prof-test'},{id:'second',name:'2nde1',grade:'SECONDE',user_id:'prof-test'},{id:'deleted',name:'Classe supprimée',grade:'SECONDE',user_id:'prof-test',deleted:true}],
      class_schedule_slots:[{id:'t1',class_id:'term',user_id:'prof-test',day_of_week:'JEUDI',start_time:'10:00',duration_minutes:60,class_label:'Terminale Jeudi'},{id:'t2',class_id:'term',user_id:'prof-test',day_of_week:'LUNDI',start_time:'14:00',duration_minutes:60},{id:'s1',class_id:'second',user_id:'prof-test',day_of_week:'MARDI',start_time:'08:00',duration_minutes:60},{id:'orphan',class_id:'deleted',user_id:'prof-test'},{id:'foreign',class_id:'term',class_label:'Terminale Jeudi',user_id:'colleague',teacher_label:'Collègue',day_of_week:'LUNDI',start_time:'09:00'}],
      period_activities:[{id:'a1',slot_id:'t1',user_id:'prof-test',period_number:1,apsa_name:'3 × 500 m'},{id:'a2',slot_id:'t2',user_id:'prof-test',period_number:1,apsa_name:'Natation'},{id:'a3',slot_id:'t1',user_id:'prof-test',period_number:2,apsa_name:'Escalade'},{id:'a4',slot_id:'t1',user_id:'prof-test',period_number:3,apsa_name:'Volley'},{id:'a5',slot_id:'s1',user_id:'prof-test',period_number:4,apsa_name:'Badminton'},{id:'gone',slot_id:'t1',user_id:'prof-test',period_number:2,apsa_name:'Activité supprimée',deleted:true},{id:'orphan-a',slot_id:'orphan',user_id:'prof-test',period_number:1,apsa_name:'Orpheline'},{id:'foreign-a',slot_id:'foreign',user_id:'colleague',period_number:1,apsa_name:'Basket du collègue'}],
      annual_plan_blocks:[{id:'old',class_id:'term',class_label:'Terminale Jeudi',user_id:'prof-test',apsa_name:'Ancienne saisie',start_date_epoch_millis:1,end_date_epoch_millis:2,session_count:8}]
    };
    globalThis.annualTestWrites=[];
    enregistrerLigne=async(...args)=>{annualTestWrites.push(args);throw Error('No writes expected');};
    supprimerLigne=async(...args)=>{annualTestWrites.push(args);throw Error('No deletes expected');};
    modeHorsConnexion={lire:async(table,options={})=>({rows:(annualTestData[table]||[]).filter(r=>!r.deleted&&(!options.ou||options.ou(r)))})};
    const originalLire=lireTable;
    lireTable=async(table,...args)=>table==='annual_plan_blocks'?annualTestData[table]:table==='eps_period_dates'?[]:originalLire(table,...args);
    document.querySelectorAll('[id^=tab-]').forEach(el=>el.style.display=el.id==='tab-programmation'?'block':'none');
    annualView='mine';planningMode='annuelle';renderPlanningTab();
  });
  await p.waitForSelector('[data-annual-class=term]');
  const term=p.locator('[data-annual-class=term]'),second=p.locator('[data-annual-class=second]');
  assert.equal(await term.locator('[data-annual-period]').count(),3);assert.equal(await term.locator('[data-annual-period="4"]').count(),0);
  assert.equal(await second.locator('[data-annual-period]').count(),4);
  assert.match(await term.locator('[data-annual-period="1"]').innerText(),/3 × 500 m/);assert.match(await term.locator('[data-annual-period="1"]').innerText(),/Natation/);
  assert.equal(await p.locator('#annualAddBtn').count(),0);assert.equal(await p.locator('#annualStart').count(),0);
  assert.doesNotMatch(await p.locator('.annual-class-list').innerText(),/Activité supprimée|Orpheline|Basket du collègue/);
  assert.equal(await p.locator('.annual-legacy').isVisible(),true);assert.equal(await p.locator('.annual-legacy').getAttribute('open'),null);
  await p.locator('.annual-legacy summary').click();assert.match(await p.locator('.annual-legacy').innerText(),/Ancienne saisie/);
  await p.selectOption('#annualClass','prof-test:term');assert.equal(await p.locator('.annual-class').count(),1);
  await p.evaluate(()=>{annualTestData.period_activities.find(a=>a.id==='a3').apsa_name='Escalade actualisée';renderPlanningTab();});
  await p.waitForFunction(()=>document.querySelector('.annual-class-list')?.textContent.includes('Escalade actualisée'));
  assert.equal(await p.locator('#annualClass').inputValue(),'prof-test:term');
  await p.selectOption('#annualClass','');
  const overflow=await p.locator('.annual-planning').evaluate(e=>e.scrollWidth-e.clientWidth);assert.equal(overflow,0);
  await p.screenshot({path:path.join(root,`output/annual-planning-${width}.png`),fullPage:true});
  await p.click('#annualPlanningEdit');assert.equal(await p.evaluate(()=>planningMode),'global');assert.equal(await p.evaluate(()=>planningPeriod),0);
  await p.evaluate(()=>showPlanningTab('annuelle'));await p.waitForSelector('.annual-class');
  await p.click('[data-annualview=eps]');await p.waitForFunction(()=>document.querySelectorAll('[data-annual-class=term]').length===2);
  assert.match(await p.locator('.annual-class-list').innerText(),/Basket du collègue/);assert.equal(await p.locator('[data-annual-class=term]').count(),2,'separate teachers even with same class ID');
  const colleague=p.locator('[data-annual-class=term]').filter({hasText:'Basket du collègue'});assert.equal(await colleague.locator('[data-annual-period]').count(),1,'do not invent colleague period count');
  await p.click('[data-annualview=mine]');await p.waitForFunction(()=>document.querySelectorAll('[data-annual-class=term]').length===1);
  await c.setOffline(true);await p.evaluate(()=>loadAnnualPlan());assert.match(await term.innerText(),/Escalade actualisée/);assert.equal(await p.evaluate(()=>navigator.onLine),false);
  await p.evaluate(async()=>{
    const read=modeHorsConnexion.lire;modeHorsConnexion.lire=async()=>{throw Error('Lecture locale indisponible');};
    await loadAnnualPlan();modeHorsConnexion.lire=read;
  });
  assert.match(await p.locator('[role=alert]').innerText(),/Lecture locale indisponible/);
  assert.equal(await p.locator('.annual-class').count(),0,'no false empty or stale plan on failure');
  await p.click('#annualPlanningRetry');await p.waitForSelector('[data-annual-class=term]');
  assert.match(await term.innerText(),/Escalade actualisée/);
  assert.deepEqual(await p.evaluate(()=>annualTestWrites),[]);assert.deepEqual(errors,[]);
  await c.close();console.log(`PASS annual planning ${width}px: live Planning source, 3/4 periods, multiple slots, refresh, team isolation, legacy read-only, local offline reads, zero writes`);
 }
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
