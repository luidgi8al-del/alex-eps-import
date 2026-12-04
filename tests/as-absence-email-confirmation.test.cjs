const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'..','aslvh.js'),'utf8');
const code=source.slice(source.indexOf('async function verifierAppelAvantEmails('),source.indexOf('let fermerMenuActionsAppelActif'));
function fixture(){
 const local=[{id:'a1',student_id:'s1',session_id:'call',user_id:'prof',present:true},{id:'a2',student_id:'s2',session_id:'call',user_id:'prof',present:false}];
 const state={local,remote:local.map(r=>({...r,present:false})),queue:[{attendance_id:'a1'},{attendance_id:'a2'}],syncs:0,posts:0,sent:[],reads:0};
 const context={structuredClone,navigator:{onLine:true},session:{user_id:'prof'},SUPABASE_URL:'https://example.test',unssPresences:local,tableSuivie:()=>true,
  modeHorsConnexion:{lire:async()=>({rows:structuredClone(state.local)}),synchroniser:async()=>{if(++state.syncs===2)state.remote=structuredClone(state.local);return true}},
  apiFetchAll:async url=>{state.reads++;if(state.failRead)return{ok:false,rows:[]};if(url.includes('unss_sessions?'))return{ok:true,rows:[{id:'call',user_id:'prof'}]};if(url.includes('unss_absence_email_queue?'))return{ok:true,rows:structuredClone(state.queue)};return{ok:true,rows:structuredClone(state.remote)}},
  apiFetch:async(url,options)=>{assert.match(url,/functions\/v1\/eps-as-absence-email$/);assert.equal(JSON.parse(options.body).sessionId,'call');state.posts++;state.sent=state.queue.filter(q=>state.remote.some(a=>a.id===q.attendance_id&&!a.present)).map(q=>q.attendance_id);return{ok:true,json:async()=>({sent:state.sent.length,failed:0})}}
 };
 vm.createContext(context);vm.runInContext(code,context);const button={disabled:false,remove(){this.removed=true}},result={textContent:''};
 return{state,context,button,result,send:()=>context.envoyerEmailsParentsAbsents('call',button,result)};
}
(async()=>{
 let f=fixture();assert.equal(await f.send(),true);assert.equal(f.state.syncs,2);assert.equal(f.state.posts,1);assert.deepEqual(f.state.sent,['a2']);assert.equal(f.button.removed,true);
 f=fixture();f.context.modeHorsConnexion.synchroniser=async()=>false;assert.equal(await f.send(),false);assert.equal(f.state.posts,0);assert.match(f.result.textContent,/pas encore confirmées/);assert.equal(f.button.disabled,false);assert.equal(f.state.local[0].present,true);
 // A failed attempt can be retried after the correction finally reaches the server.
 f.state.remote=structuredClone(f.state.local);assert.equal(await f.send(),true);assert.deepEqual(f.state.sent,['a2']);
 f=fixture();f.context.navigator.onLine=false;assert.equal(await f.send(),false);assert.equal(f.state.posts,0);assert.equal(f.state.syncs,0);
 f=fixture();f.state.failRead=true;assert.equal(await f.send(),false);assert.equal(f.state.posts,0);assert.match(f.result.textContent,/Impossible de confirmer/);
 f=fixture();f.state.queue.push({attendance_id:'old-deleted-attendance'});assert.equal(await f.send(),false);assert.equal(f.state.posts,0);
 f=fixture();f.state.local.push({...f.state.local[0],id:'duplicate'});assert.equal(await f.send(),false);assert.equal(f.state.posts,0);
 f=fixture();f.context.modeHorsConnexion.synchroniser=async()=>{f.context.session.user_id='other';return true};assert.equal(await f.send(),false);assert.equal(f.state.posts,0);assert.match(f.result.textContent,/compte a changé/);
 f=fixture();const read=f.context.apiFetchAll;f.context.apiFetchAll=async url=>{const r=await read(url);if(++f.state.afterRead===3)f.state.local[0].present=false;return r};f.state.afterRead=0;assert.equal(await f.send(),false);assert.equal(f.state.posts,0);assert.match(f.result.textContent,/modifié pendant/);
 f=fixture();f.context.modeHorsConnexion=null;f.state.remote=structuredClone(f.state.local);assert.equal(await f.send(),true);assert.deepEqual(f.state.sent,['a2']);
 // Two clicks while confirmation is running must never start two send requests.
 f=fixture();let release;const held=new Promise(r=>release=r);const sync=f.context.modeHorsConnexion.synchroniser;f.context.modeHorsConnexion.synchroniser=async()=>{await held;return sync()};const first=f.send();assert.equal(await f.send(),false);release();assert.equal(await first,true);assert.equal(f.state.posts,1);
 console.log('PASS AS email confirmation: corrected present excluded, in-flight sync awaited, stale server/offline/read failure/orphan queue/duplicate/account switch/new edit blocked, retry and double-click; no real emails');
})().catch(e=>{console.error(e);process.exitCode=1});
