// Envoi des e-mails d'absence AS (18/12/2026) : file des e-mails AS appel par appel, envoi direct
// espace, arret au premier refus de Gmail, ancien relais refuse. Base et Gmail simules : aucun
// e-mail reel. Lancer : node --experimental-strip-types tests/as-absence-email-file.test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const ici = path.dirname(url.fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(ici, '..', 'supabase', 'functions', 'eps-as-absence-email', 'index.ts'), 'utf8')
  .replace(/^import \{ createClient \}.*$/m, 'const createClient = globalThis.__client;')
  .replace(/^import nodemailer.*$/m, 'const nodemailer = globalThis.__mailer;');
const copie = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'abs-')), 'fonction.mts');
fs.writeFileSync(copie, code);
const fn = url.pathToFileURL(copie).href;
function scenario(nom, setup) { return { nom, setup }; }
let db, envois, refuserA, fetches;
const clone = o => JSON.parse(JSON.stringify(o));
class Q {
  constructor(t){ this.t=t; this.f=[]; this.op='select'; }
  select(){ if(this.op==='select') this.op='select'; return this; }
  eq(k,v){ this.f.push(r=>r[k]===v); return this; }
  in(k,v){ this.f.push(r=>v.includes(r[k])); return this; }
  order(){ return this; } limit(){ return this; }
  insert(rows){ this.op='insert'; this.rows=Array.isArray(rows)?rows:[rows]; return this; }
  update(v){ this.op='update'; this.val=v; return this; }
  delete(){ this.op='delete'; return this; }
  maybeSingle(){ return this.exec().then(r=>({data:(r.data||[])[0]||null,error:r.error})); }
  then(res,rej){ return this.exec().then(res,rej); }
  async exec(){
    const T = db[this.t]; if(!T) return {data:null,error:{message:`table ${this.t} absente`}};
    if (db.__erreurs?.[this.t+':'+this.op]) return {data:null,error:{message:db.__erreurs[this.t+':'+this.op]}};
    const sel = T.filter(r=>this.f.every(f=>f(r)));
    if(this.op==='select') return {data:clone(sel),error:null};
    if(this.op==='insert'){ T.push(...clone(this.rows).map(r=>this.t==='eps_email_outbox'?{status:'queued',...r}:this.t==='eps_email_jobs'?{acknowledged_at:null,...r}:r)); return {data:null,error:null}; }
    if(this.op==='update'){ sel.forEach(r=>Object.assign(r,this.val)); return {data:null,error:null}; }
    if(this.op==='delete'){ db[this.t]=T.filter(r=>!sel.includes(r)); if(this.t==='eps_email_campaigns'){ const ids=sel.map(r=>r.id); db.eps_email_jobs=db.eps_email_jobs.filter(j=>!ids.includes(j.campaign_id)); db.eps_email_outbox=db.eps_email_outbox.filter(o=>!ids.includes(o.campaign_id)); } return {data:null,error:null}; }
  }
}
globalThis.__client = () => ({ from:t=>new Q(t), auth:{ getUser: async tok => tok==='ok' ? {data:{user:{id:'u1',email:'prof@lvh.org'}},error:null} : {data:{user:null},error:{}} } });
globalThis.__mailer = { createTransport: () => ({ sendMail: async m => { if (refuserA && envois.length+1===refuserA) { refuserA=null; throw new Error('550 Gmail refuse'); } envois.push({to:m.to, t:Date.now(), html:m.html}); } }) };
globalThis.fetch = async (url, o) => { fetches.push(url); return new Response('{}'); };
globalThis.Deno = { env:{ get:k=>({SUPABASE_URL:'https://x',SUPABASE_SERVICE_ROLE_KEY:'s',SUPABASE_ANON_KEY:'a',EPS_GMAIL_USER:'as@lvh.org',EPS_GMAIL_APP_PASSWORD:'p'})[k] }, serve:h=>{globalThis.__h=h;} };
await import(fn);
const base = () => ({
  profiles:[{id:'u1',institution_id:'I1'}],
  unss_attendance:[1,2,3].map(i=>({id:'a'+i,present:i===3,session_id:'S1',student_id:'e'+i,user_id:'u1'})),
  unss_sessions:[{id:'S1',group_id:'g',slot_id:'sl',date_epoch_millis:Date.UTC(2026,11,18,12)}],
  unss_students:[1,2,3].map(i=>({id:'e'+i,last_name:'Nom'+i,first_name:'jean-paul'})),
  unss_slots:[{id:'sl',activity_name:'Escalade',start_time:'13:30',responsible_teacher:'Eisenmann'}],
  unss_absence_email_queue:[1,2,3].map(i=>({id:'q'+i,attendance_id:'a'+i,user_id:'u1',session_id:'S1',student_id:'e'+i,recipient:`p${i}@x.fr`,status:'pending',attempts:0,created_at:i})),
  eps_email_campaigns:[], eps_email_jobs:[], eps_email_outbox:[]
});
const appel = async (body, tok='ok') => { const r = await __h(new Request('https://x',{method:'POST',headers:{authorization:'Bearer '+tok},body:JSON.stringify(body)})); return [r.status, await r.json()]; };
const ok = (c,m) => { if(!c) { console.log('ECHEC: '+m); process.exitCode=1; } else console.log('ok   '+m); };

// 1. Arriere-plan
db=base(); envois=[]; fetches=[]; refuserA=null;
let [st,b] = await appel({sessionId:'S1',background:true});
ok(st===202 && b.queued && b.total===2 && b.cancelled===1, 'arriere-plan : 2 absents en file, present annule');
ok(envois.length===0, 'arriere-plan : rien envoye directement');
ok(db.eps_email_jobs.length===1 && db.eps_email_jobs[0].mode==='absence' && db.eps_email_jobs[0].total===2, 'arriere-plan : une campagne "absence" de 2');
ok(db.eps_email_outbox.every(o=>o.message_html.includes('<strong>NOM1 Jean-Paul')||o.message_html.includes('<strong>NOM2 Jean-Paul')) && db.eps_email_outbox.every(o=>o.absence_queue_id), 'arriere-plan : message HTML et lien vers la file d absence');
ok(db.unss_absence_email_queue.filter(q=>q.status==='sending').length===2 && db.unss_absence_email_queue.find(q=>q.id==='q3').status==='cancelled', 'arriere-plan : lignes en "sending", present en "cancelled"');
ok(fetches.some(u=>u.includes('eps-as-slot-email')), 'arriere-plan : file des e-mails AS reveillee');
ok(db.eps_email_campaigns[0].subject.includes('Escalade') && db.eps_email_campaigns[0].subject.includes('2026'), 'arriere-plan : objet de la fenetre = activite + date');
// 1b. Double clic : rien de plus
[st,b] = await appel({sessionId:'S1',background:true});
ok(!b.queued && db.eps_email_jobs.length===1, 'double clic : pas de seconde campagne pendant l envoi');
// 1c. Campagne interrompue puis fermee sans reprise : relancable
db.eps_email_jobs[0].status='paused'; db.eps_email_jobs[0].acknowledged_at='2026-12-18';
[st,b] = await appel({sessionId:'S1',background:true});
ok(b.queued && b.total===2 && db.eps_email_jobs.length===2, 'campagne interrompue et fermee : relancable');

// 2. File indisponible (colonne absente) -> envoi direct espace
db=base(); envois=[]; fetches=[]; refuserA=null; db.__erreurs={'eps_email_outbox:insert':'column "message_html" does not exist'};
[st,b] = await appel({sessionId:'S1',background:true});
ok(st===200 && b.sent===2 && db.eps_email_campaigns.length===0 && db.eps_email_jobs.length===0, 'file indisponible : campagne retiree, envoi direct de 2');
ok(envois.length===2 && envois[1].t-envois[0].t>=490, 'envoi direct : une demi-seconde entre deux messages');
ok(envois[0].html.includes('<strong>'), 'envoi direct : message HTML inchange');

// 3. Refus Gmail en direct : arret, reste en file
db=base(); db.unss_attendance[2].present=false; envois=[]; fetches=[]; refuserA=2;
[st,b] = await appel({sessionId:'S1'});
ok(b.sent===1 && b.failed===1 && b.stopped===true, 'refus Gmail : arret apres le 1er envoye');
ok(db.unss_absence_email_queue.find(q=>q.id==='q3').status==='pending', 'refus Gmail : le 3e reste en attente, rien perdu');

// 4. Ancien relais et securite
db=base(); [st,b] = await appel({mode:'worker'}); ok(st===410, 'ancien relais : refuse (410)');
[st,b] = await appel({sessionId:'S1'}, 'mauvais'); ok(st===401, 'jeton invalide : refuse');
// 5. Autre appel non touche
db=base(); db.unss_absence_email_queue.push({id:'qX',attendance_id:'a1',user_id:'u1',session_id:'S0',student_id:'e1',recipient:'old@x.fr',status:'pending',attempts:0,created_at:0});
envois=[]; [st,b] = await appel({sessionId:'S1',background:true});
ok(db.unss_absence_email_queue.find(q=>q.id==='qX').status==='pending' && !db.eps_email_outbox.some(o=>o.recipient_email==='old@x.fr'), 'les absences d un autre appel (ex. septembre) ne partent pas');
