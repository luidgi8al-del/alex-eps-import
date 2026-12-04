/* Grilles personnalisables : identifiants de critères stables, total natif et conversion /20. */
(function(root){
  const sports={volley:{label:'Volley-ball',icon:'🏐',type:'volley-evaluation',columns:[['service','Service',5],['passe','Passe',5],['collectif','Collectif',10]]},basket:{label:'Basket-ball',icon:'🏀',type:'basket-evaluation',columns:[['dribble','Dribble',5],['passe','Passe',5],['shoot','Shoot',5],['collectif','Collectif',5]]}};
  const number=v=>v==null||String(v).trim()===''?null:Number(String(v).replace(',','.'));
  const defaults=sport=>{if(!sports[sport])throw Error('Sport inconnu.');return sports[sport].columns.map(([id,name,max])=>({id,name,max}));};
  function validate(criteria){
    if(!Array.isArray(criteria)||!criteria.length||criteria.length>24)throw Error('La grille doit contenir entre 1 et 24 critères.');
    const ids=new Set();
    for(const c of criteria){if(!c||typeof c.id!=='string'||!c.id||ids.has(c.id)||typeof c.name!=='string'||!c.name.trim()||c.name.length>80||!Number.isFinite(c.max)||c.max<=0||c.max>1000)throw Error('Critère invalide : indiquez un nom et un barème positif.');ids.add(c.id);}
    return criteria;
  }
  function total(criteria,values={}){
    validate(criteria);const max=criteria.reduce((s,c)=>s+c.max,0),notes=criteria.map(c=>number(values[c.id]));
    const invalid=notes.some((n,i)=>n!==null&&(!Number.isFinite(n)||n<0||n>criteria[i].max));
    const complete=!invalid&&notes.every(n=>n!==null),raw=complete?Number(notes.reduce((s,n)=>s+n,0).toFixed(8)):null;
    return{max,raw,note20:raw===null?null:Number((raw/max*20).toFixed(2)),complete,invalid};
  }
  function changeCriterion(criteria,values,id,name,max){
    const next=criteria.map(c=>c.id===id?{...c,name:String(name).trim(),max:number(max)}:{...c});validate(next);
    if(!criteria.some(c=>c.id===id))throw Error('Critère introuvable.');
    if(Object.values(values||{}).some(v=>{const n=number(v?.[id]);return n!==null&&(!Number.isFinite(n)||n<0||n>number(max));}))throw Error('Une note déjà saisie dépasse ce nouveau barème. Corrigez-la avant de réduire le nombre de points. Les notes sont conservées.');
    return next;
  }
  root.EpsTeamSportModel={sports,defaults,validate,number,total,changeCriterion};
  if(typeof module==='object'&&module.exports)module.exports=root.EpsTeamSportModel;
})(globalThis);
