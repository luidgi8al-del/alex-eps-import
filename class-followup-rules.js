/* Règles du suivi : les traitements conservent les observations auxquelles ils se rapportent. */
(function(){
  const observations=rows=>rows.filter(r=>!r.deleted&&r.type!=='traitement'&&Array.isArray(r.motifs));
  function handled(rows,studentId,motif){return new Set(rows.filter(r=>!r.deleted&&r.type==='traitement'&&String(r.studentId)===String(studentId)&&r.motif===motif).flatMap(r=>r.observationIds||[]).map(String));}
  function remaining(rows,studentId,motif){const done=handled(rows,studentId,motif);return observations(rows).filter(r=>String(r.studentId)===String(studentId)&&r.motifs.includes(motif)&&!done.has(String(r.id)));}
  function alerts(rows,sessionDates=[]){
    const obs=observations(rows),dates=[...new Set([...sessionDates,...obs.map(r=>r.date)].filter(Boolean))].sort(),pairs=new Map();
    obs.forEach(r=>r.motifs.filter(m=>m!=='REGLES').forEach(m=>pairs.set(JSON.stringify([String(r.studentId),m]),[String(r.studentId),m])));
    const result=[];
    for(const [studentId,motif] of pairs.values()){
      const current=remaining(rows,studentId,motif),byDate=new Map();current.forEach(r=>{const group=byDate.get(r.date)||[];group.push(r);byDate.set(r.date,group)});
      const flagged=new Set();let run=[];
      for(const date of dates){if(byDate.has(date)){run.push(...byDate.get(date));if(run.length>=2&&new Set(run.map(r=>r.date)).size>=2)run.forEach(r=>flagged.add(String(r.id)));}else run=[];}
      if(flagged.size)result.push({studentId,motif,observationIds:current.map(r=>String(r.id)),flaggedIds:[...flagged],dates:[...new Set(current.filter(r=>flagged.has(String(r.id))).map(r=>r.date))].sort()});
    }
    return result;
  }
  function healthRun(rows,studentId,date){
    const day=value=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value)))return NaN;const stamp=Date.parse(value+'T00:00:00Z');return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value?stamp/86400000:NaN;};
    const center=day(date);if(!Number.isFinite(center))throw Error('Date de séance invalide.');
    const days=new Set(observations(rows).filter(r=>String(r.studentId)===String(studentId)&&r.motifs.includes('REGLES')).map(r=>day(r.date)).filter(Number.isFinite));days.add(center);
    let first=center,last=center;while(days.has(first-1))first--;while(days.has(last+1))last++;
    return {count:last-first+1,start:new Date(first*86400000).toISOString().slice(0,10),end:new Date(last*86400000).toISOString().slice(0,10)};
  }
  globalThis.EpsClassFollowupRules={observations,handled,remaining,alerts,healthRun};
})();
