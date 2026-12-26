const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const extract=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end));
const {parseContentPlan,calendarPlanState}=new Function(
  extract('function mainPlanState(', 'function trialCalendarState(')+
  extract('function calendarPlanState(', 'function calendarPlanColour(')+
  extract('function parseContentPlan(', 'function isPublishingScript(')+
  'return {parseContentPlan,calendarPlanState};'
)();
const row=['2030-01-06','18:30','Trial Reel','Example','Planned – awaiting owner high-quality video','Example','https://www.instagram.com/reel/Example/','','','','Instagram'];
const header=['Date (SAST)','Time (SAST)','Format','Skit title','Plan status','Original post ID','Original Instagram URL','Original published','Original views','Scheduling reason','Platforms'];
const now=Date.parse('2030-01-01T00:00:00Z');
test('existing Content Plan rows remain valid and optional plain-text Graph IDs are only read from the exact header',()=>{
  assert.equal(parseContentPlan([header,row])[0].originalMediaId,null);
  assert.equal(parseContentPlan([[...header,'Original Instagram Graph media ID'],[...row,'18082754069115373']])[0].originalMediaId,'18082754069115373');
  assert.equal(parseContentPlan([[...header,'Other column'],[...row,'18082754069115373']])[0].originalMediaId,null);
  assert.equal(parseContentPlan([[...header,'Original Instagram Graph media ID'],[...row,18082754069115373]])[0].originalMediaId,null);
  const fresh=[...row];fresh[2]='Fresh skit';fresh[4]='Scheduled – verified all four';
  const parsed=parseContentPlan([header,fresh])[0];
  assert.equal(parsed.ready,true);assert.equal(calendarPlanState(parsed,now).label,'Queued · 4/4');
});
test('a saved intake remains pending, never queued, unless confirmed by the existing publisher',()=>{
  const slot=parseContentPlan([header,row])[0];
  assert.equal(calendarPlanState(slot,now).colour,'needs-upload');
  assert.deepEqual(calendarPlanState({...slot,trialIntakePending:true},now),{colour:'incomplete',label:'Pending publisher confirmation'});
  assert.equal(calendarPlanState({...slot,status:'Queued – verified',trialIntakePending:true},now).colour,'incomplete');
  assert.equal(calendarPlanState({...slot,status:'Queued – verified'},now).colour,'ready');
  assert.equal(calendarPlanState({...slot,status:'Published – verified'},now).colour,'posted');
});
