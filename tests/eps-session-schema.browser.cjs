const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let file=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(file));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await chromium.launch({channel:'chrome',headless:true});try{
  const context=await browser.newContext({serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await context.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
  const page=await context.newPage(); await page.addInitScript(()=>{globalThis.__EPS_NATIVE_DIALOGS__=true});page.on('dialog',dialog=>dialog.accept());await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.evaluate(()=>{
    window.schemaTestDb={eps_test_sessions:{},eps_test_results:{}};
    enregistrerLigne=async(table,row)=>{
      if(table==='eps_test_sessions'&&(!Number.isSafeInteger(row.created_at)||row.created_at<=0))throw Error('created_at doit être un bigint');
      if(table==='eps_test_results'&&!schemaTestDb.eps_test_sessions[row.session_id])throw Error('session_id introuvable');
      schemaTestDb[table][row.id]=structuredClone(row);
    };
    const original=lireTable;lireTable=async(table,url,options)=>{
      if(table==='eps_test_sessions'||table==='eps_test_results')return Object.values(schemaTestDb[table]).filter(options?.ou||(()=>true));
      return original(table,url,options);
    };
    showTab('outils');toolPanel=document.getElementById('toolPanel');toolPanel.style.display='block';
  });
  await page.evaluate(()=>renderClimbTestWeb(null,'knot'));
  await page.locator('#wfClass').selectOption('cl-3e6');
  await page.waitForFunction(()=>toolStudents.filter(student=>student.class_id==='cl-3e6').length===8);
  await page.locator('#wfStart').click();
  await page.waitForFunction(()=>document.querySelector('[data-climb-field="knot"]')||document.getElementById('wfStatus')?.textContent.includes('impossible'),null,{timeout:10000}).catch(async()=>{throw Error('La préparation du test ne s’est pas ouverte : '+(await page.locator('#toolPanel').innerText()).slice(0,600))});
  const inputs=page.locator('[data-climb-field="knot"]');await inputs.first().fill('0');
  await page.locator('#wfSave').click();await page.waitForFunction(()=>document.getElementById('wfStatus').textContent.startsWith('Enregistré'));
  const first=await page.evaluate(()=>({sessions:Object.values(schemaTestDb.eps_test_sessions),results:Object.values(schemaTestDb.eps_test_results)}));
  assert.equal(first.sessions.length,1);assert(Number.isSafeInteger(first.sessions[0].created_at));
  assert.equal(first.results.length,await page.locator('[data-climb-field="knot"]').count());
  assert(first.results.some(row=>row.result_value===0&&row.result_unit==='/5'));
  assert(first.results.some(row=>row.result_unit.startsWith('brouillon')));
  await page.evaluate(id=>openClimbTest(id),first.sessions[0].id);
  await page.locator('[data-climb-field="knot"]').first().fill('5');
  await page.locator('#wfSave').click();await page.waitForFunction(()=>document.getElementById('wfStatus').textContent.startsWith('Enregistré'));
  const second=await page.evaluate(()=>({sessions:Object.values(schemaTestDb.eps_test_sessions),results:Object.values(schemaTestDb.eps_test_results)}));
  assert.equal(second.sessions.length,1);assert(second.results.length>=first.results.length);
  assert.equal(new Set(second.results.map(row=>row.id)).size,second.results.length);
  assert(second.results.every(row=>row.session_id===second.sessions[0].id));
  assert.equal(second.sessions[0].created_at,first.sessions[0].created_at);
  assert(second.results.some(row=>row.result_value===5&&row.result_unit==='/5'));
  console.log('EPS session schema and results: OK');
  await context.close();
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(error=>{console.error(error);server.closeAllConnections();server.close();process.exitCode=1});
