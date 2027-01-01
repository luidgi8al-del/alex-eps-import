const test=require('node:test'),assert=require('node:assert/strict');
const {yearReport,studentAttendance,schoolYearStart,yearLabel}=require('../as-bilan.js');
const d=(y,m,j)=>new Date(y,m-1,j).getTime();
const today=new Date(2027,0,15);
function data(){return{
  students:[{id:'1',last_name:'Arnaud',first_name:'Léa',licensed:true,sex:'F',category:'MINIME'},
    {id:'2',last_name:'Blanc',first_name:'Noé',licensed:true,sex:'M',category:'CADET'},
    {id:'3',last_name:'Colin',first_name:'Sam',licensed:true,category:'JUNIOR'},
    {id:'4',last_name:'Dupont',first_name:'Ex',licensed:false,sex:'M'},{id:'5',last_name:'Gone',licensed:true,deleted:true}],
  slots:[{id:'s1',activity_name:'Volley',day_of_week:'LUNDI',start_time:'12:00:00',end_time:'13:00:00'},{id:'s2',activity_name:'Escalade',day_of_week:'MERCREDI'}],
  memberships:[{student_id:'1',slot_id:'s1'},{student_id:'2',slot_id:'s1'},{student_id:'4',slot_id:'s1'},{student_id:'3',slot_id:'s2'},{student_id:'2',slot_id:'s2',deleted:true}],
  sessions:[{id:'a',slot_id:'s1',date_epoch_millis:d(2026,9,14)},{id:'b',slot_id:'s1',date_epoch_millis:d(2026,9,21)},
    {id:'old',slot_id:'s1',date_epoch_millis:d(2026,5,10)},{id:'c',slot_id:'s2',date_epoch_millis:d(2026,10,7)}],
  attendance:[{session_id:'a',student_id:'1',present:true},{session_id:'a',student_id:'2',present:false},
    {session_id:'b',student_id:'1',present:true},{session_id:'b',student_id:'2',present:true},
    {session_id:'old',student_id:'1',present:false},{session_id:'c',student_id:'3',present:false}],
  outings:[{label:'Cross district',date:d(2026,11,20),participants:12},{label:'Finale',date:d(2027,3,10),participants:8},{label:'Ancienne',date:d(2026,6,1),participants:3}]
};}
test('school year starts on 1 August',()=>{
  assert.equal(schoolYearStart(today),d(2026,8,1));assert.equal(schoolYearStart(new Date(2026,8,3)),d(2026,8,1));
  assert.equal(schoolYearStart(new Date(2026,6,30)),d(2025,8,1));assert.equal(yearLabel(today),'2026-2027');
});
test('year report: slots, gendered categories, outings, previous year excluded',()=>{
  const r=yearReport(data(),today);
  assert.equal(r.title,"ASLVH · Bilan de l'année 2026-2027");
  const volley=r.rows.find(x=>x[0]==='Créneau'&&x[1].startsWith('Volley'));
  assert.deepEqual(volley,['Créneau','Volley · Lundi · 12:00-13:00','2 appel(s)','2','75 %']);
  const esc=r.rows.find(x=>x[1].startsWith('Escalade'));assert.deepEqual(esc.slice(2),['1 appel(s)','1','0 %']);
  assert(r.rows.some(x=>x[1]==='Minime Fille'&&x[3]==='1'));assert(r.rows.some(x=>x[1]==='Cadet'&&x[3]==='1'));assert(r.rows.some(x=>x[1]==='Junior(e)'));
  assert.deepEqual(r.rows.find(x=>x[1]==='Total').slice(3),['3','']);
  assert.deepEqual(r.rows.filter(x=>x[0]==='Sortie AS').map(x=>x[2]),['20/11/2026 · réalisée','10/03/2027 · à venir']);
  assert.equal(r.summary.appels,3);assert.equal(r.summary.tauxPresence,'60 %');assert.equal(r.summary.sortiesRealisees,1);
});
test('student attendance: every slot, newest first, this year only',()=>{
  const r=studentAttendance(data(),data().students[0],today);
  assert.deepEqual(r.rows,[['21/09/2026','Volley · Lundi · 12:00-13:00','Présent(e)'],['14/09/2026','Volley · Lundi · 12:00-13:00','Présent(e)']]);
  assert.equal(r.summary.taux,'100 %');assert.match(r.title,/ARNAUD Léa/);
  assert.equal(studentAttendance(data(),{id:'9',last_name:'X'},today).rows.length,0);
});
