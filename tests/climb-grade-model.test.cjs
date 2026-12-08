const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert/strict');
const ctx={structuredClone};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../tools-workflows.js'),'utf8'),ctx);const W=ctx.EpsToolWorkflow;
for(const [grade,ceiling,shift] of [['TERMINALE','6A',0],['PREMIERE','6A',0],['SECONDE','6A',0],['TROISIEME','5C',.5],['QUATRIEME','5B',1],['CINQUIEME','5B',1],['SIXIEME','5A',1.5]]){
 const levels=W.climbLevels(grade);assert.equal(levels.filter(([,n])=>n===5).at(-1)[0],ceiling);
 for(const [route,old] of W.LEVELS){const n=levels.find(([r])=>r===route)[1];assert.equal(n,Math.min(5,old+shift));assert.equal(W.climbScore({progress:5,level:route,technique:5,belay:5},grade),15+n);}
}
for(const [n,label] of [[0,'Rouge'],[7.999,'Rouge'],[8,'Orange'],[11.999,'Orange'],[12,'Vert'],[15.999,'Vert'],[16,'Vert +'],[20,'Vert +']])assert.equal(W.climbColor(n).label,label);
for(const n of [null,undefined,NaN,-1,21,'16'])assert.equal(W.climbColor(n),null);
assert.equal(W.climbScore({progress:0,level:'3A',technique:0,belay:0}),.5);assert.equal(W.climbScore({progress:'',level:'5A',technique:5,belay:5},'SIXIEME'),null);assert.equal(W.climbScore({progress:5,level:'5A',technique:6,belay:5},'SIXIEME'),null);
console.log('PASS seven grade scales, 70 route values, capped difficulty, unchanged lycée, zero/incomplete and exact color boundaries');
