const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
for(const width of (process.env.LAUNCH_WIDTHS||"1280,390").split(",").map(Number)){
 const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await c.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
 const cases=['multi-chrono','condition-fitness','swim-observation','gym-observation','vma','aptitudes','swim','speed','climb-test','climb-knot','climb-observation','volley-evaluation','basket-evaluation','observer','rotations','acrosport','eps:SPRINT_30','eps:TROIS_500','eps:ARRET_COURSE'];
 for(const id of cases.filter(id=>!process.env.LAUNCH_CASES||process.env.LAUNCH_CASES.split(",").includes(id))){
  await c.addInitScript(()=>{globalThis.__EPS_NATIVE_DIALOGS__=true});const p=await c.newPage(),errors=[];p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  await p.evaluate(async id=>{await demarrerModeHorsConnexion();rafraichirApresSynchro=()=>{};history.back=()=>{};showTab('outils');await new Promise(r=>setTimeout(r,1000));resetToolsWorkspace();if(id.startsWith('eps:')){epsOpenTest=id.slice(4);await openTool('tests');}else await openTool(id);},id);
  await p.locator('.modern-tool-hero select').selectOption('cl-3e6');await p.waitForSelector('.tool-launch-start');
  const start=p.locator('.tool-launch-start');assert.equal(await start.innerText(),'Commencer sans groupe',id);assert.equal(await p.locator('.tool-launch-work:visible').count(),0,id+' premature work');
  await start.click();await p.waitForSelector('.tool-launch-work:visible');
  // Results entered before modifying the composition must survive every transition.
  let retained=null;
  if(id==='condition-fitness'){retained='[data-fit-id="el-0"][data-fit-field="pushups"]';await p.locator(retained).fill('12');await p.locator(retained).dispatchEvent('change');}
  if(id==='eps:TROIS_500')await p.evaluate(()=>{runningValues[toolStudents[0].id]=[120,121,122];});
  if(id==='multi-chrono'){await p.locator('[data-multi-toggle]').first().click();assert(await p.locator('[data-tool-create-group]').isDisabled());await p.locator('[data-multi-toggle]').first().click();}
  await p.locator('[data-tool-create-group]').click();await p.locator('[data-tool-group-member]').nth(0).check();await p.locator('[data-tool-group-member]').nth(1).check();await p.locator('[data-group-save]').click();
  await p.waitForFunction(()=>document.querySelector('.tool-launch-start')?.textContent==='Commencer avec les groupes');assert.equal(await p.locator('.tool-launch-work:visible').count(),0,id+' group preparation');await start.click();await p.waitForSelector('.tool-launch-work:visible');
  assert.equal(await p.locator('.common-group-tabs [data-tool-group]').count(),1,id+' group created');
  const rows=await p.locator('.tool-launch-work tbody tr:visible').count();if(rows)assert.equal(rows,2,id+' selected roster');assert(await p.locator('#wfClassGroups').count()<=1,id+' duplicate group library');
  await p.locator('.common-group-commands [data-tool-group=""]').click();await p.waitForFunction(()=>document.querySelector('.tool-launch-start')?.textContent==='Commencer sans groupe');assert.equal(await p.locator('.tool-launch-work:visible').count(),0);await start.click();await p.waitForSelector('.tool-launch-work:visible');
  if(retained)assert.equal(await p.locator(retained).inputValue(),'12');if(id==='eps:TROIS_500')assert.deepEqual(await p.evaluate(()=>runningValues[toolStudents[0].id]),[120,121,122]);
  if(id==='eps:ARRET_COURSE'){await p.evaluate(()=>stopCourseCounts['el-0']=3);await p.locator('[data-tool-create-group]').click();await p.locator('[data-tool-group-member="el-2"]').check();await p.locator('[data-group-save]').click();await p.locator('.common-group-tabs [data-tool-group]').first().click();await p.locator('#wfEditGroups').click();await p.locator('[data-group-delete]').click();await start.click();assert.equal(await p.evaluate(()=>stopGroupAssignments['el-2']),1);assert.equal(await p.evaluate(()=>stopCourseCounts['el-0']),3);}
  if(width===390&&['condition-fitness','eps:TROIS_500'].includes(id)){fs.mkdirSync(path.join(root,'output/common-launch'),{recursive:true});await p.screenshot({path:path.join(root,'output/common-launch',id.replace(':','-')+'.png')});}
  if(id==='multi-chrono'){await p.locator('.common-group-commands [data-tool-group=""]').click();await p.locator('#wfClassGroups').click();await p.getByRole('dialog').getByRole('button',{name:'Équipes rugby',exact:true}).click();assert.equal(await p.locator('dialog').count(),0);assert.equal(await start.innerText(),'Commencer avec les groupes');await start.click();await p.waitForSelector('.tool-launch-work:visible');}
  assert(await p.evaluate(w=>document.documentElement.scrollWidth<=w+2,width),id+' overflow');assert.deepEqual(errors,[],id);console.log('PASS common launch',width,id);await p.close();
 }
 await c.close();
}
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);server.closeAllConnections();server.close();process.exitCode=1;});
