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

test('a manually added fresh skit and the verified Trial Reel can occupy the same date and time without replacing each other',()=>{
  const day='2026-12-29';
  const trial=[day,'18:00','Trial Reel','POV: You Came Hungry to the Braai','Queued – verified','DTe2PgJiEDc','https://www.instagram.com/reel/DTe2PgJiEDc/','','','','Instagram'];
  const plan=parseContentPlan([header,trial]);
  const frozen=JSON.stringify(plan);
  const {mergeContentPlan}=new Function(
    extract('function isPublishingScript(', '/* Private video preview metadata only;')+
    'return {mergeContentPlan};'
  )();
  const script={id:'otligvu',title:'Car Guard Monologue',status:'Ready to Post',scheduledFor:day};
  const entries=mergeContentPlan(plan,[script],[],[],'2026-12','',new Map());
  assert.equal(entries.length,2);
  assert.deepEqual(entries[0],plan[0]);
  assert.equal(entries[1].title,'Car Guard Monologue');
  assert.equal(entries[1].kind,'Fresh skit');
  assert.equal(entries[1].time,'18:00');
  assert.equal(entries[1].ready,false);
  assert.equal(JSON.stringify(plan),frozen);
  const fresh=[day,'18:00','Fresh skit','Car Guard Monologue','Reserved – needs finished video'];
  assert.equal(parseContentPlan([header,trial,fresh]).length,2);
});

test('a fresh manifest contributes its actual calendar slot without replacing a CRM plan date or Trial slot',()=>{
  const {mergeContentPlan}=new Function(extract('function isPublishingScript(', '/* Private video preview metadata only;')+'return {mergeContentPlan};')();
  const script={id:'skit-1',title:'New skit',status:'Scheduled',scheduledFor:'2027-01-07'};
  const job={id:'job-1',skitId:script.id,kind:'fresh',date:'2027-01-04',dueAt:'2027-01-04T16:00:00Z',status:'scheduled'};
  const input=JSON.stringify({script,job});
  const entries=mergeContentPlan([], [script], [], [], '2027-01','',new Map(),[job]);
  assert.equal(entries.length,2);
  assert.equal(entries.find(e=>e.date===job.date).time,'18:00');
  assert.equal(entries.find(e=>e.date===job.date).scriptId,script.id);
  assert.equal(entries.find(e=>e.date===script.scheduledFor).ready,false);
  assert.equal(JSON.stringify({script,job}),input);
});
