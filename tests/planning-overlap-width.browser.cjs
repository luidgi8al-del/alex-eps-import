const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 for(const width of [1867,390]){
  const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await c.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
  const p=await c.newPage();await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
  const result=await p.evaluate(()=>{
   document.body.innerHTML='<div id="planningGrid"></div>';planningMode='eps';planningPeriod=0;planningCommunityLoading=false;planningCommunityError=null;
   const teachers=['Boutillien','Diouch','Eisenmann','Fourmond','Louit','Maizat','Regnier','Schmit','Thooris'];
   planningCommunitySlots=teachers.map((name,i)=>({id:'slot-'+i,day_of_week:'LUNDI',teacher_label:name,class_label:'4e'+(i+1),start_time:'08:00',duration_minutes:120}));
   planningCommunitySlots.push({...planningCommunitySlots.at(-1),id:'overlap',class_label:'4e10'});
   planningCommunityActivities=planningCommunitySlots.flatMap(s=>[1,2,3,4].map(n=>({slot_id:s.id,period_number:n,apsa_name:'Escalade'})));
   // No installation conflict in this synthetic fixture: exercise the layout only.
   computeCommunityConflicts=()=>new Set();renderPlanningEpsGrid();
   const blocks=[...document.querySelectorAll('.planningBlock')].map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width};});
   const layout=placementParEnseignant(planningCommunitySlots);
   return {blocks,total:layout.totalUnites,teachers:layout.profs.length,units:layout.largeurs,head:document.querySelector('.planningSubCell:not(.vide) > div').getBoundingClientRect().width};
  });
  assert.equal(result.blocks.length,10);assert.equal(result.teachers,9);assert.equal(result.total,10);assert.equal(result.units.at(-1),2);
  assert(result.blocks.every(b=>b.width>=40),JSON.stringify(result));
  const sorted=result.blocks.slice().sort((a,b)=>a.left-b.left);for(let i=1;i<sorted.length;i++)assert(sorted[i].left>=sorted[i-1].right-0.1);
  assert(result.blocks.at(-1).width>=result.blocks[0].width-0.1);
  await c.close();console.log(`Planning overlap: ${width}px OK`);
 }
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
