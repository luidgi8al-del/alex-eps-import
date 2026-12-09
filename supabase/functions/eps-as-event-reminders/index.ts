import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { Buffer } from "node:buffer";

const URL = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SMTP_USER = Deno.env.get("EPS_GMAIL_USER")!;
const SMTP_PASSWORD = Deno.env.get("EPS_GMAIL_APP_PASSWORD")!;
const ORIGIN = Deno.env.get("EPS_WEB_ORIGIN") || "";
const db = createClient(URL, KEY, { auth: { persistSession: false } });
const mailer = nodemailer.createTransport({host:"smtp.gmail.com",port:465,secure:true,auth:{user:SMTP_USER,pass:SMTP_PASSWORD.replace(/\s+/g,"")}});
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const esc=(v:unknown)=>String(v??"").replaceAll("\\","\\\\").replaceAll("(","\\(").replaceAll(")","\\)");
const clean=(v:unknown)=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\x7e]/g,"?");
const dateIso=(d:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
const targetDate=()=>{const d=new Date();d.setDate(d.getDate()+7);return dateIso(d)};
const parseDetails=(comment:unknown)=>{const p="EPS_AS_DETAILS:";const s=String(comment||"");if(!s.startsWith(p))return null;try{return JSON.parse(s.slice(p.length))||null}catch{return null}};
function pdf(lines:string[]){
  const body=["BT","/F1 10 Tf","50 790 Td",...lines.flatMap((line,i)=>[i?"0 -15 Td":"",`(${esc(clean(line)).slice(0,150)}) Tj`]),"ET"].join("\n");
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",`<< /Length ${body.length} >>\nstream\n${body}\nendstream`];
  let out="%PDF-1.4\n",offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(out.length);out+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`}const x=out.length;out+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;for(let i=1;i<offsets.length;i++)out+=`${String(offsets[i]).padStart(10,"0")} 00000 n \n`;out+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;return Buffer.from(out,"latin1");
}
const json=async(p:PromiseLike<any>)=>{const {data,error}=await p;if(error)throw error;return data};
function headers(origin:string|null){const h:Record<string,string>={"Content-Type":"application/json","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"content-type,x-eps-cron-secret","Vary":"Origin"};if(origin&&(!ORIGIN||origin===ORIGIN))h["Access-Control-Allow-Origin"]=origin;return h}
Deno.serve(async request=>{
  if(request.method==="OPTIONS")return new Response("",{status:204,headers:headers(request.headers.get("origin"))});
  const secret=Deno.env.get("EPS_EVENT_REMINDER_SECRET");if(!secret||request.headers.get("x-eps-cron-secret")!==secret)return new Response("Unauthorized",{status:401,headers:headers(request.headers.get("origin"))});
  try{
    const iso=targetDate(),start=new Date(`${iso}T00:00:00+01:00`).getTime(),end=start+86400000;
    const events=await json(db.from("institution_calendar_events").select("id,user_id,label,comment,start_date_epoch_millis,deleted").eq("kind","SORTIE").eq("deleted",false).gte("start_date_epoch_millis",start).lt("start_date_epoch_millis",end));
    let sent=0,skipped=0;
    for(const event of events||[]){
      const details=parseDetails(event.comment);const recipients=[...(details?.accompanyingTeacherEmails||[])].map(String).map(v=>v.trim().toLowerCase()).filter(v=>EMAIL.test(v));const ids=[...(details?.participantStudentIds||[])].map(String);
      if(!details||!recipients.length||!ids.length){skipped++;continue}
      const rows=await json(db.from("eps_saved_tool_works").select("id,payload").eq("type","as-admin-delivery").eq("user_id",event.user_id).eq("deleted",false));
      const receipts=(rows||[]).map((r:any)=>{try{return typeof r.payload==="string"?JSON.parse(r.payload):r.payload}catch{return null}}).filter((p:any)=>p?.eventId===String(event.id));
      const form=receipts.some((p:any)=>["form","both"].includes(p.kind));const participants=receipts.some((p:any)=>["participants","both"].includes(p.kind));const already=receipts.some((p:any)=>p.kind==="teacherReminder");
      if(!form||!participants||already){skipped++;continue}
      const students=await json(db.from("students").select("id,first_name,last_name,division,school_class_label,class_label").in("id",ids));
      const ordered=ids.map(id=>(students||[]).find((s:any)=>String(s.id)===id)).filter(Boolean);const label=String(event.label||"Sortie AS");
      const lines=["ASLVH — Liste des élèves participants",label,`Date : ${iso}`,"",...ordered.map((s:any)=>`${String(s.last_name||"").toUpperCase()} ${s.first_name||""} — ${s.division||s.school_class_label||s.class_label||"Classe non renseignée"}`)];
      const subject=`Rappel ASLVH — ${label} — ${iso}`;const message=`Bonjour,\n\nRappel : la sortie « ${label} » aura lieu le ${iso}. Vous êtes professeur accompagnant.\n\nLa liste des élèves concernés est jointe en PDF.\n\nCordialement,\nASLVH`;
      const pdfData=pdf(lines);await mailer.sendMail({from:`"ASLVH" <${SMTP_USER}>`,to:recipients.join(", "),subject,text:message,attachments:[{filename:`participants-${iso}.pdf`,content:pdfData,contentType:"application/pdf"}]});
      await json(db.from("eps_saved_tool_works").insert({id:`as-admin-delivery-${crypto.randomUUID()}`,user_id:event.user_id,type:"as-admin-delivery",title:"Rappel automatique ASLVH",class_id:null,period_number:1,payload:JSON.stringify({version:1,eventId:String(event.id),eventDate:iso,kind:"teacherReminder",source:"automatic",recipients,sentAt:new Date().toISOString()}),created_at:new Date().toISOString(),updated_at:new Date().toISOString(),deleted:false}));sent++;
    }
    return Response.json({ok:true,date:iso,sent,skipped},{headers:headers(request.headers.get("origin"))});
  }catch(error){return Response.json({error:String((error as Error)?.message||error)},{status:500,headers:headers(request.headers.get("origin"))})}
});
