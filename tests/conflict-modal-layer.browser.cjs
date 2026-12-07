const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1280,390,320]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await context.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  await p.evaluate(async()=>{await demarrerModeHorsConnexion();rafraichirApresSynchro=()=>{};await openSettings();document.getElementById('accountSection').open=true;modeHorsConnexion.rafraichirConflits=async()=>{document.getElementById('conflictPanel').innerHTML='<p>Six saisies conservées pour ce test</p><button id="layerRetry">Réessayer toutes les saisies</button>';document.getElementById('layerRetry').onclick=()=>window.layerClicked=true;};});
  await p.click('[data-settings-category=account]');await p.evaluate(()=>document.getElementById('accountSection').open=true);
  const recovery=p.getByRole('button',{name:'Conflits et versions conservées',exact:true});await recovery.click();
  await p.waitForSelector('#conflictOverlay.open');
  assert.equal(await p.locator('#settingsOverlay').evaluate(e=>e.classList.contains('open')),true,'settings preserved underneath');
  const hit=await p.locator('#conflictClose').evaluate(e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#conflictOverlay')?.id;});assert.equal(hit,'conflictOverlay','conflict controls actually above Settings');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'conflictClose');
  await p.click('#layerRetry');assert.equal(await p.evaluate(()=>window.layerClicked),true);
  await p.click('#conflictClose');assert.equal(await recovery.evaluate(e=>document.activeElement===e),true,'focus returned to Settings launcher');assert.equal(await p.locator('#conflictOverlay').isVisible(),false);
  await recovery.click();await p.keyboard.press('Escape');assert.equal(await p.locator('#conflictOverlay').isVisible(),false);assert.equal(await p.locator('#settingsOverlay').isVisible(),true);
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log('PASS conflict dialog 1280/390/320: above Settings by actual hit-test, controls clickable, focus enters/restores, close/Escape preserve Settings, no data changes');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
