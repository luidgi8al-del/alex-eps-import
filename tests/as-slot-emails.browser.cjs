const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(f));}catch{res.statusCode=404;res.end();}});
function entries(bytes){let pos=0,out={};while(bytes.readUInt32LE(pos)===0x04034b50){const size=bytes.readUInt32LE(pos+18),nameLength=bytes.readUInt16LE(pos+26),extra=bytes.readUInt16LE(pos+28),start=pos+30+nameLength+extra;out[bytes.subarray(pos+30,pos+30+nameLength).toString()]=bytes.subarray(start,start+size).toString();pos=start+size;}return out;}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});try{
 const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:true});
 await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await c.addInitScript({content:fs.readFileSync(path.join(root,'tests/faux-serveur.js'),'utf8')});
 const p=await c.newPage(); await p.addInitScript(()=>{globalThis.__EPS_NATIVE_DIALOGS__=true});await p.goto(`http://127.0.0.1:${server.address().port}`);await p.waitForFunction(()=>typeof epsPageFullyReady!=='undefined'&&epsPageFullyReady);
 await p.evaluate(async()=>{
  unssStudents=[{id:'a',last_name:'École',first_name:'Léa',student_email:'lea@example.org',parent_email:'p1@example.org; p2@example.org',parent1_email:'p1@example.org'},{id:'b',last_name:'Arnaud',first_name:'=1+1',parent_email:''},{id:'c',last_name:'AUTRE-CRENEAU',student_email:'outside@example.org'},{id:'d',last_name:'INSCRIPTION-SUPPRIMEE'},{id:'e',last_name:'ELEVE-SUPPRIME',deleted:true}];
  unssInscriptions=[{slot_id:'slot',student_id:'a'},{slot_id:'slot',student_id:'a'},{slot_id:'slot',student_id:'b'},{slot_id:'other',student_id:'c'},{slot_id:'slot',student_id:'d',deleted:true},{slot_id:'slot',student_id:'e'}];unssSeances=[];
  await ouvrirFicheCreneau({id:'slot',activity_name:'Escalade',day_of_week:'LUNDI',start_time:'12:00'});
 });
 await p.locator('#unssPanel .ui-actions summary').click();
 const pending=p.waitForEvent('download');await p.locator('#asExtractEmails').click();const download=await pending;
 assert.match(download.suggestedFilename(),/\.xlsx$/);const file=entries(fs.readFileSync(await download.path()));const sheet=file['xl/worksheets/sheet1.xml'];
 assert(sheet);assert.match(sheet,/Nom/);assert.match(sheet,/Prénom/);assert.match(sheet,/E-mail élève/);assert.match(sheet,/E-mail parent\(s\)/);
 assert.match(sheet,/p1@example.org ; p2@example.org/);assert.match(sheet,/lea@example.org/);assert.doesNotMatch(sheet,/AUTRE-CRENEAU|INSCRIPTION-SUPPRIMEE|ELEVE-SUPPRIME|outside@example.org/);
 assert.equal((sheet.match(/<row /g)||[]).length,5);assert.doesNotMatch(sheet,/<f>/);assert.match(sheet,/=1\+1/);assert.match(sheet,/<c r="C4" t="inlineStr"><is><t xml:space="preserve"><\/t>/);
 assert(sheet.indexOf('Arnaud')<sheet.indexOf('École'));
 await p.evaluate(()=>{unssInscriptions=[];});const dialog=p.waitForEvent('dialog');const click=p.locator('#asExtractEmails').click();const message=await dialog;assert.match(message.message(),/Aucun élève inscrit/);await message.dismiss();await click;
 console.log('AS slot email Excel: action, exact roster, parent addresses, blank cells and text safety OK');await c.close();
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
