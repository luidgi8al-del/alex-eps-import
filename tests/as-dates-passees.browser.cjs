/* Dates AS : une date passée n'affiche plus « À remplir » ni d'état administratif ; une date à venir, si. Données fictives. */
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f))}catch{res.statusCode=404;res.end()}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1280,390]){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await c.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
  const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  const cartes=await p.evaluate(()=>{
    const jour=n=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+n);return d.getTime();};
    const ev=(id,label,n)=>({id,label,start_date_epoch_millis:jour(n),end_date_epoch_millis:jour(n),kind:'SORTIE',comment:'EPS_AS_DETAILS:{}',deleted:false,user_id:session.user_id});
    unssDateEvents=[ev('passee','Cross passé',-10),ev('avenir','Bloc à venir',20)];unssStudents=[];
    const wrap=document.getElementById('unssList');wrap.hidden=false;renderUnssDatesTab();
    const lire=id=>{const b=wrap.querySelector(`[data-as-date="${id}"]`);return {texte:b.textContent,passee:!!b.closest('.as-dates-past')};};
    return {passee:lire('passee'),avenir:lire('avenir')};
  });
  assert.equal(cartes.passee.passee,true,'la date passée est rangée dans « Dates passées »');
  assert.doesNotMatch(cartes.passee.texte,/À remplir/,'une date passée n’affiche plus « À remplir »');
  assert.doesNotMatch(cartes.passee.texte,/à envoyer|à compléter/i,'ni d’état administratif');
  assert.match(cartes.avenir.texte,/À remplir/,'une date à venir incomplète reste « À remplir »');
  assert.deepEqual(errors,[]);await c.close();console.log('PASS',width,'dates passées sans « À remplir »');
 }
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);server.closeAllConnections();server.close();process.exitCode=1});
