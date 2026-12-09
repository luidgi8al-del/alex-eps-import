/* Native test adapters: only composition/start presentation changes; scoring and saved rows stay native. */
(()=>{
 const arrays=groups=>groups.map((members,i)=>({id:String(i+1),name:'Groupe '+(i+1)}));
 const assignments=groups=>Object.fromEntries(groups.flatMap((members,i)=>members.map(id=>[String(id),String(i+1)])));
 const members=state=>state.groups.map(g=>toolStudents.filter(s=>String(state.assignments[s.id])===String(g.id)).map(s=>String(s.id)));
 const runningPaint=paintRunningSeriesTest;
 paintRunningSeriesTest=function(test){
  runningPaint(test);if(!onRealClass()||runningPlein)return;
  const host=document.getElementById('epsTestBody'),tabs=host?.querySelector('#runningManageGroups')?.closest('.running-group-tabs');if(!tabs)return;
  const anchor=tabs.closest('.run-prep')||tabs,work=host.querySelector('.run-terrain,.running-grid-wrap');
  EpsToolGroups.adapt({key:'3x500',classId:toolClassId,period:epsTestPeriod,sessionId:runningSessionId,createdAt:runningCreatedAt,students:toolStudents,groups:arrays(runningGroups),assignments:assignments(runningGroups),activeGroup:runningActiveGroup<0?'':String(runningActiveGroup+1),started:epsTestStarted,anchor,work,start:document.getElementById('runBegin'),fixedNames:true,busy:runningDepart!=null,
   apply:state=>{runningGroups=members(state);runningActiveGroup=state.activeGroup?state.groups.findIndex(g=>String(g.id)===String(state.activeGroup)):-1;epsTestStarted=state.inTest;if(!runningSessionId)epsTestPeriod=state.period;},draw:()=>paintRunningSeriesTest(test)});
 };
 const stopPaint=paintStopCourseTest;
 paintStopCourseTest=function(test){
  stopPaint(test);if(!onRealClass()||stopGroupEditing!=null||stopPlein)return;
  const anchor=toolPanel.querySelector('.stop-group-actions');if(!anchor)return;
  const tabs=toolPanel.querySelector('.stop-group-tabs');tabs?.classList.add('tool-launch-native-hidden');
  const work=toolPanel.querySelector('.stop-pupils')?.parentElement;
  EpsToolGroups.adapt({key:'arrets',classId:toolClassId,period:epsTestPeriod,sessionId:stopSessionId,students:toolStudents,groups:Array.from({length:stopGroupCount},(_,i)=>({id:String(i+1),name:'Groupe '+(i+1)})),assignments:Object.fromEntries(toolStudents.filter(s=>stopGroupOf(s)).map(s=>[s.id,String(stopGroupOf(s))])),activeGroup:stopActiveGroup?String(stopActiveGroup):'',started:epsTestStarted,anchor,work,start:document.getElementById('epsBegin'),fixedNames:true,
   apply:state=>{const index=id=>state.groups.findIndex(g=>String(g.id)===String(id))+1;stopGroupCount=state.groups.length;stopGroupAssignments=Object.fromEntries(toolStudents.map(s=>[s.id,index(state.assignments[s.id])]));stopActiveGroup=index(state.activeGroup);epsTestStarted=state.inTest;if(!stopSessionId)epsTestPeriod=state.period;},draw:()=>paintStopCourseTest(test)});
 };
})();
