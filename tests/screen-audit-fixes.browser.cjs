// Corrections de l'audit des ecrans du 12/12/2026 (voir CHARTE-ECRANS.md).
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1280,390]){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await c.addInitScript({content:'const realSetItem=Storage.prototype.setItem;'+fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')+';Storage.prototype.setItem=realSetItem;'});
  await c.addInitScript(()=>{globalThis.__EPS_NATIVE_DIALOGS__=true});const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(15000);await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  await p.evaluate(async()=>{await demarrerModeHorsConnexion();rafraichirApresSynchro=()=>{};document.querySelectorAll('[id^=tab-]').forEach(el=>el.style.display=el.id==='tab-classes'?'block':'none');document.getElementById('subtab-classes').style.display='block';const cls=[{...__fauxServeur.DONNEES.classes[0],id:'cl-3e6',name:'3e6',grade:'TROISIEME'}];planningClassLabel=r=>r.name;await loadImports({rows:cls,skipAutoOpen:true});toggleClasseAccordeon(true);});
  await p.locator('[data-class-choice="cl-3e6"]').click();await p.waitForSelector('.ec-classe-compacte');

  // B1 : Cours du cycle n'a plus qu'un retour, qui ramene a la classe (avant : "Fermer" -> page blanche).
  await p.locator('#classDashboardPanel button',{hasText:'Cours du cycle'}).click();
  await p.waitForFunction(()=>/Cours du cycle/.test(document.querySelector('#classDashboardPanel .ec-bandeau-titre h2')?.textContent||''));
  assert.equal(await p.locator('#classDashboardPanel #closeDashboardBtn').count(),0,'Fermer a disparu');
  assert.equal(await p.locator('#classDashboardPanel .dashActions').count(),0,'le menu Actions en double a disparu');
  assert.equal(await p.locator('#classDashboardPanel [data-ec-retour]').count(),1,'un seul retour');
  await p.locator('#classDashboardPanel [data-ec-retour]').click();await p.waitForSelector('.ec-classe-compacte');
  assert(await p.locator('#classDashboardPanel').isVisible(),'la classe reste affichee');

  // N3 : revenir sur l'onglet CLASSE (ou le retoucher) rouvre le tableau de la classe.
  for(const parcours of ['autre onglet','meme onglet']){
   await p.locator('.ec-cards-tile[data-vue="eleves"]').click();await p.waitForFunction(()=>vueClasse==='eleves');
   if(parcours==='autre onglet')await p.evaluate(()=>{showTab('home');showTab('classes');});
   else await p.evaluate(()=>{currentWebTab='classes';document.querySelector('#tabbar .tabbtn[data-tab="classes"]').click();});
   await p.waitForSelector('.ec-classe-compacte');assert.equal(await p.evaluate(()=>vueClasse),'bord',`CLASSE (${parcours}) ramene au tableau`);
  }
  // Un raccourci de l'accueil qui vise un ecran precis garde la main.
  await p.locator('.ec-cards-tile[data-vue="eleves"]').click();await p.waitForFunction(()=>vueClasse==='eleves');
  await p.evaluate(()=>{showTab('home');globalThis.vueClasseAccueilDemandee='evaluations';showTab('classes');});
  assert.notEqual(await p.evaluate(()=>vueClasse),'bord','le raccourci Evaluations n\'est pas ecrase');
  await p.evaluate(()=>{globalThis.vueClasseAccueilDemandee=null;retourMenuClasse();});await p.waitForSelector('.ec-classe-compacte');

  // A6 : supprimer un cours demande confirmation et quitte la ligne de "Ouvrir".
  await p.evaluate(async()=>{document.querySelectorAll('[id^=tab-]').forEach(el=>el.style.display=el.id==='tab-cours'?'block':'none');selectedCoursPeriod=1;document.getElementById('coursTab-cours').style.display='block';await loadCycles();});
  await p.waitForSelector('#cyclesList [data-action="delete"]');
  const pied=await p.evaluate(()=>{const b=document.querySelector('#cyclesList [data-action="delete"]'),o=document.querySelector('#cyclesList [data-action="open"]');return {dansPied:!!b.closest('.cycle-carte-pied'),sous:b.getBoundingClientRect().top>=o.getBoundingClientRect().bottom}});
  assert(pied.dansPied&&pied.sous,'Supprimer est dans le pied de la carte, sous Ouvrir');
  await p.evaluate(()=>{globalThis.__supprimes=[];deleteCycle=id=>__supprimes.push(id);});
  p.once('dialog',d=>d.dismiss());await p.locator('#cyclesList [data-action="delete"]').first().click();
  assert.deepEqual(await p.evaluate(()=>__supprimes),[],'refuser la confirmation ne supprime rien');
  p.once('dialog',d=>{assert.match(d.message(),/Supprimer le cours/);d.accept();});await p.locator('#cyclesList [data-action="delete"]').first().click();
  assert.equal(await p.evaluate(()=>__supprimes.length),1,'accepter supprime le cours');

  // A1, A3, A7, A8 : agencement.
  const css=await p.evaluate(()=>{const h=document.getElementById('planningEpsHint');h.style.display='flex';document.getElementById('tab-programmation').style.display='block';const r={wrap:getComputedStyle(h).flexWrap,texte:h.firstElementChild.getBoundingClientRect().width};const bar=document.querySelector('.periodBar');r.barre=getComputedStyle(bar).overflowY;const del=document.createElement('button');del.id='unssDeleteSelectionBtn';del.disabled=true;document.body.append(del);r.supprVide=getComputedStyle(del).display;del.remove();return r});
  assert.equal(css.wrap,'wrap');assert(css.texte>=Math.min(250,width-60),`la legende du planning a de la place (${css.texte}px)`);
  assert.equal(css.barre,'hidden','une seule barre de defilement sur les periodes');
  assert.equal(css.supprVide,'none','Supprimer la selection (0) est masque');

  // A2 : case du planning trop petite -> ligne courte, periode en cours en gras ; assez grande -> lignes completes.
  const cases=await p.evaluate(()=>{const ancien=planningRowsForSlot;planningRowsForSlot=()=>[1,2,3,4].map(n=>({period_number:n,apsa_name:['Rugby','Aquathlon','Badminton','Escalade'][n-1]}));
   const hote=document.createElement('div');hote.className='planningWrap';hote.style.cssText='position:relative;width:120px';
   hote.innerHTML=[24,200].map(h=>`<div class="planningBlock" style="position:relative;height:${h}px">${planningGlobalActivityLines('x',2)}</div>`).join('');document.body.append(hote);ajusterCasesPlanning(hote);
   const [petite,grande]=[...hote.children];const vu=b=>[...b.querySelectorAll('.ap')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.textContent);
   const r={petite:vu(petite),grande:vu(grande),gras:petite.querySelector('.planningPeriodesCompactes b')?.textContent,defile:getComputedStyle(petite).overflowY};hote.remove();planningRowsForSlot=ancien;return r;});
  assert.deepEqual(cases.petite,['Rug · Aqu · Bad · Esc'],'petite case : ligne courte');assert.equal(cases.gras,'Aqu','periode en cours en gras');assert.equal(cases.defile,'hidden','plus de defilement dans la case');
  assert.equal(cases.grande.length,4,'grande case : les quatre lignes completes');

  // A4 / A5 / N6 : titres de page, pastilles communes, doublons renommes.
  const harmonie=await p.evaluate(async()=>{const r={};document.getElementById('tab-programmation').style.display='block';
   showPlanningTab('global');r.planning=document.querySelector('#planningSubtabs + .page-titre')?.textContent;r.periode=planningPeriod;
   showPlanningTab('annuelle');r.planningMasque=document.querySelector('#planningSubtabs + .page-titre').hidden;
   afficherTitrePage('unssSubtabs','Créneaux AS');r.as=document.querySelector('#unssSubtabs + .page-titre')?.textContent;
   r.onglets=[...document.querySelectorAll('[data-planningtab="installations"],[data-equiptab="installations"]')].map(b=>b.textContent.trim());
   document.getElementById('tab-emails').style.display='block';const em=getComputedStyle(document.querySelector('#emailHubNav button'));r.emailPastille=em.borderRadius;r.emailLargeur=document.querySelector('#emailHubNav button').getBoundingClientRect().width;
   return r;});
  assert.equal(harmonie.planning,'Mon planning');assert.equal(harmonie.planningMasque,true,'pas de titre en double sur Programmation');assert.equal(harmonie.as,'Créneaux AS');
  assert(harmonie.periode>=0&&harmonie.periode<=5,'le planning s\'ouvre sur la periode du jour');
  assert.deepEqual(harmonie.onglets,['Occupation des installations','Signalements']);
  assert.equal(harmonie.emailPastille,'999px','E-mails en pastilles');assert(harmonie.emailLargeur<width/2,'pastille E-mails, pas une colonne');
  assert.deepEqual(errors,[]);await c.close();
 }
 console.log('PASS audit ecrans 1280/390 : Cours du cycle sans page blanche ni doublons, retour CLASSE au tableau, suppression de cours confirmee et ecartee, legende du planning lisible, barre des periodes simple, cases du planning sans defilement, titres de page, pastilles E-mails, onglets renommes, selection vide masquee');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
