const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 const c=await browser.newContext({serviceWorkers:'block'});await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 const page=await c.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/offline.html`);
 const result=await page.evaluate(async()=>{
  const {normalizeRecordShape}=await import('./pwa/sync/record-shape.js');
  const db=await import('./pwa/storage/database.js'),records=await import('./pwa/storage/records.js'),conflicts=await import('./pwa/sync/conflicts.js'),resolve=await import('./pwa/sync/resolve.js'),queue=await import('./pwa/sync/outbox.js'),edits=await import('./pwa/sync/local-edits.js');
  const {createSupabaseAdapter}=await import('./pwa/sync/supabase-adapter.js');
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const alias={id:'alias',activity:'Musculation',installation:'Gymnase'};
  const normalized=normalizeRecordShape('period_activities',alias);
  check(normalized.apsa_name==='Musculation'&&normalized.installation_name==='Gymnase','map historical alias-only data');
  check(alias.activity==='Musculation','do not mutate preserved input');
  check(normalizeRecordShape('equipment',alias)===alias,'other entities untouched');
  check(normalizeRecordShape('period_activities',{activity:'old',apsa_name:'new',installation:'old',installation_name:null}).apsa_name==='new','canonical value wins');
  check(normalizeRecordShape('period_activities',{installation:'old',installation_name:null}).installation_name===null,'explicit null preserved');
  db.utiliserCompte('planning-shape-fixture');
  for(let i=0;i<6;i++){
   const base={id:'period-'+i,user_id:'planning-shape-fixture',slot_id:'slot',period_number:i+1,apsa_name:'Danse',installation_name:null,version:2};
   const local={...base,activity:'Musculation',installation:'Gymnase',apsa_name:'Musculation',installation_name:'Gymnase',updated_at:'2026-12-07T15:34:37.449Z'};
   await records.saveLocalRecord({entity:'period_activities',id:base.id,version:2,data:local});
   await conflicts.storeRejection({operation:{entity:'period_activities',id:base.id,recordKey:'period_activities:'+base.id,opId:'refused-'+i,baseVersion:2,baseData:base,data:local,changedFields:['activity','installation','apsa_name','installation_name','updated_at'],authorId:'planning-shape-fixture',createdAt:local.updated_at},serverRecord:{version:2,data:base},reason:"Could not find the 'activity' column"});
  }
  check((await conflicts.listConflicts()).length===6,'six refused edits preserved before retry');
  const retried=await resolve.retryAllRejections();check(retried.relances===6,'retry all six');
  const pending=await queue.pendingOperations();check(pending.length===6,'six canonical operations queued');
  for(const operation of pending){
   check(!('activity'in operation.data)&&!('installation'in operation.data),'aliases removed on retry');
   check(!operation.changedFields.includes('activity')&&!operation.changedFields.includes('installation'),'canonical changed fields');
   check(operation.baseVersion===2,'optimistic concurrency retained');
   check((await records.readLocalRecord('period_activities',operation.id)).data.apsa_name==='Musculation','local work preserved');
  }
  const preserved=await conflicts.listResolvedConflicts();check(preserved.length===6&&preserved.every(r=>r.localData.activity==='Musculation'),'original refusals retained for recovery');
  const requests=[];
  window.fetch=async(url,options)=>{const data=JSON.parse(options.body);requests.push({url:String(url),data});check(!('activity'in data)&&!('installation'in data),'Supabase rejects aliases');return new Response(JSON.stringify([{...data,version:3}]),{status:200});};
  const adapter=createSupabaseAdapter({url:'https://example.test',anonKey:'fixture',session:()=>({user_id:'planning-shape-fixture',access_token:'fixture'})});
  for(const operation of pending){const sent=await adapter.pushOperation(operation);check(sent.status==='ok','canonical retry accepted: '+sent.status);}
  // Old pending operations also receive the transport correction, without losing their version.
  await adapter.pushOperation({...pending[0],data:{...pending[0].data,activity:'stale alias',installation:'stale alias'}});
  check(requests.every(r=>r.data.version===2&&r.data.apsa_name==='Musculation'&&r.data.installation_name==='Gymnase'),'same notes, identity and concurrency version sent');
  await edits.saveOfflineEdit({entity:'period_activities',id:'new-edit',authorId:'planning-shape-fixture',data:{id:'new-edit',slot_id:'slot',period_number:1,user_id:'planning-shape-fixture',activity:'Volley',installation:'Terrain'}});
  const saved=await records.readLocalRecord('period_activities','new-edit');check(saved.data.apsa_name==='Volley'&&!('activity'in saved.data),'future local edits canonical');
  return {retried:retried.relances,requests:requests.length,archive:preserved.length};
 });
 assert.deepEqual(result,{retried:6,requests:7,archive:6});await c.close();
 // Actual Planning editor must never submit its UI-only fields in the first place.
 const ui=await browser.newContext({serviceWorkers:'block'});await ui.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await ui.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
 const p=await ui.newPage();await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
 await p.evaluate(async()=>{await demarrerModeHorsConnexion();rafraichirApresSynchro=()=>{};planningClasses=[{id:'class',name:'3e1',grade:'TROISIEME'}];planningMode='global';planningSlots=[];const old=lireTable;lireTable=async(table,...args)=>table==='period_activities'?[{id:'period',slot_id:'slot',period_number:1,apsa_name:'Musculation',installation_name:'Gymnase'}]:old(table,...args);globalThis.planningWrites=[];enregistrerLigne=async(...args)=>planningWrites.push(args);rechargerPlanningApresEcriture=async()=>{};document.querySelectorAll('[id^=tab-]').forEach(el=>el.style.display=el.id==='tab-programmation'?'block':'none');await openPlanningEditSlotPanel({id:'slot',class_id:'class',day_of_week:'LUNDI',duration_minutes:60});});
 await p.click('#planningSaveBtn');const writes=await p.evaluate(()=>planningWrites);const activity=writes.find(w=>w[0]==='period_activities')[1];assert.equal(activity.apsa_name,'Musculation');assert.equal(activity.installation_name,'Gymnase');assert.equal('activity'in activity,false);assert.equal('installation'in activity,false);await ui.close();
 console.log('PASS Planning: editor canonical fields, six historical refusals retried with values/version/archive preserved, old queued payloads corrected, other entities unchanged; no real server writes');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
