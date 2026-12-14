/* Justificatif de dispense : photo ou fichier (image, PDF) depuis l'ordinateur ou le téléphone. Faux serveur, rien n'est écrit. */
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f))}catch{res.statusCode=404;res.end()}});
const PDF=Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
// PNG 1x1 rouge.
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==','base64');
async function choisirEleve(p,n){
  // La copie hors connexion peut finir après l'ouverture de Santé : on recharge jusqu'à voir les élèves.
  for(let essai=0;essai<20&&await p.locator('[data-inf-eleve]').count()<3;essai++){await p.evaluate(async()=>{await globalThis.rafraichirSanteApresSynchro?.();const c=document.getElementById('infClasse');if(c){c.value='cl-3e6';c.dispatchEvent(new Event('change'));}});await p.waitForTimeout(500);}
  await p.evaluate(n=>document.querySelectorAll('[data-inf-eleve]')[n].click(),n);await p.waitForSelector('#infForm');
}
async function ouvrir(browser,width,marques){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await c.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
  await c.addInitScript({content:`window.__fauxServeur.DONNEES.eps_schema_marks.push(${marques.map(n=>JSON.stringify({name:n})).join(',')});window.__photosEnvoyees=[];const f=window.fetch;window.fetch=(u,o)=>{if(/health_dispensation_photos/.test(String(u))&&o&&o.method==='POST')__photosEnvoyees.push(JSON.parse(o.body).photo_data);return f(u,o);};`});
  const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(15000);
  await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  await p.evaluate(async()=>{await demarrerModeHorsConnexion();rafraichirApresSynchro=()=>{};});
  await p.evaluate(()=>showTab('health'));await p.locator('[data-sante-action="nouvelle-dispense"]').first().click();
  await choisirEleve(p,0);
  return {c,p,errors};
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1280,390]){
  // Avec sante_9 : deux boutons, le PDF est gardé tel quel et envoyé.
  let {c,p,errors}=await ouvrir(browser,width,['sante_5','sante_6','sante_9']);
  assert.equal(await p.locator('#infPhoto').getAttribute('capture'),'environment','le premier bouton ouvre l’appareil photo');
  assert.equal(await p.locator('#infFichier').getAttribute('capture'),null,'le second ouvre les fichiers, sans forcer l’appareil photo');
  assert.match(await p.locator('#infFichier').getAttribute('accept'),/application\/pdf/);
  assert(await p.locator('label:has(#infFichier)').isVisible(),'« Choisir un fichier » est visible');
  await p.locator('#infFichier').setInputFiles({name:'certificat.pdf',mimeType:'application/pdf',buffer:PDF});
  await p.waitForSelector('.infirmerie-pdf');assert.match(await p.locator('.infirmerie-pdf').textContent(),/certificat\.pdf/);
  await p.locator('#infValider').click();await p.waitForFunction(()=>__photosEnvoyees.length>0);
  const envoye=await p.evaluate(()=>__photosEnvoyees.at(-1));assert.match(await p.locator('#healthModeBody').textContent(),/Justificatif PDF joint/);
  assert(envoye.startsWith('data:application/pdf;base64,JVBER'),'le PDF part tel quel');
  // Une image choisie dans les fichiers devient un JPEG compact.
  await p.locator('#infNouvelle').click();await choisirEleve(p,1);
  await p.locator('#infFichier').setInputFiles({name:'scan.png',mimeType:'image/png',buffer:PNG});
  await p.waitForSelector('.infirmerie-photo img');assert.match(await p.locator('.infirmerie-photo img').getAttribute('src'),/^data:image\/jpeg;base64,/);
  // Un format non pris en charge est refusé avec un message clair.
  await p.locator('#infFichier').setInputFiles({name:'note.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:Buffer.from('PK')});
  assert.match(await p.locator('#infErreur').textContent(),/Format non pris en charge/);
  assert.deepEqual(errors,[]);await c.close();

  // Sans sante_9 : les images passent, le PDF est refusé en expliquant pourquoi.
  ({c,p,errors}=await ouvrir(browser,width,['sante_5','sante_6']));
  assert.doesNotMatch(await p.locator('#infFichier').getAttribute('accept'),/pdf/);
  await p.locator('#infFichier').setInputFiles({name:'certificat.pdf',mimeType:'application/pdf',buffer:PDF});
  assert.match(await p.locator('#infErreur').textContent(),/schema_sante_9/);
  assert.deepEqual(errors,[]);await c.close();
  console.log('PASS',width,'justificatif : photo, image ou PDF depuis les fichiers ; PDF refusé tant que sante_9 manque');
 }
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);server.closeAllConnections();server.close();process.exitCode=1});
