const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ctx={};vm.runInNewContext(fs.readFileSync(require.resolve('../publishing-intake.js'),'utf8'),ctx);
const A=ctx.AllyPublishingIntake;
const dueAt='2027-01-04T16:00:00.000Z', now=Date.parse('2026-12-28T12:00:00Z');
const platforms=Object.fromEntries(['instagram','tiktok','youtube','facebook'].map(p=>[p,{status:'scheduled',postId:p+'-id',dueAt}]));
const job={schema:1,id:'job-1',manifestId:'manifest-1',kind:'fresh',skitId:'skit-1',title:'Example',date:'2027-01-04',dueAt,status:'scheduled',platforms};
const item={id:'skit-1',title:'Example',status:'Ready to Post',scheduledFor:'2027-01-04',caption:'Keep',desc:'Script',links:[{url:'https://example.com'}],due:'2026-12-28'};
const seed=(i=item)=>({content:{items:[i],cadence:3,lastPosted:'2026-12-24'},trialReels:{items:[{id:'trial'}]}});
const apply=(data,jobs,time=now)=>A.reconcileFreshContent(data,jobs,time);
const get=result=>result.data.content.items[0];
const scheduled=()=>apply(seed(),[job]).data;
const change=(p,patch,jobPatch={})=>({...job,...jobPatch,platforms:{...platforms,[p]:{...platforms[p],...patch}}});
test('date alone or saved footage never qualifies as Scheduled',()=>{
  const data=seed();
  assert.equal(apply(data,[]).data,data);
  const pending={...job,status:'awaiting_review',platforms:Object.fromEntries(Object.keys(platforms).map(p=>[p,{status:'pending',postId:null}]))};
  const result=apply(data,[pending]);
  assert.equal(get(result).status,'Ready to Post');
  assert.match(result.warnings[item.id],/Awaiting publishing confirmation/);
});
test('all four confirmed platform IDs and due times are required',()=>{
  const data=seed(), frozen=JSON.stringify(data), manifest=JSON.stringify(job);
  const result=apply(data,[job]);
  assert.equal(get(result).status,'Scheduled');
  assert.equal(get(result).publishingJobId,job.id);
  const {status,publishingJobId,...rest}=get(result);
  assert.equal(JSON.stringify(rest),JSON.stringify(Object.fromEntries(Object.entries(item).filter(([k])=>k!=='status'))));
  assert.equal(result.data.trialReels,data.trialReels);
  assert.equal(JSON.stringify(data),frozen);
  assert.equal(JSON.stringify(job),manifest);
  assert.equal(apply(result.data,[job]).data,result.data);
  for(const patch of [{postId:null},{dueAt:'2027-01-05T16:00:00Z'},{status:'native_pending'}]){
    const partial=apply(data,[change('facebook',patch)]);
    assert.equal(get(partial).status,'Ready to Post');
    assert.match(partial.warnings[item.id],/3\/4/);
  }
  assert.equal(get(apply(data,[{...job,schedulingHold:true}])).status,'Ready to Post');
  assert.equal(get(apply(data,[{...job,status:'awaiting_review'}])).status,'Ready to Post');
});
test('publishing one platform cannot become Posted; all four verified can',()=>{
  const data=scheduled();
  const partial=change('instagram',{status:'published'},{status:'publishing'});
  const result=apply(data,[partial]);
  assert.equal(get(result).status,'Scheduled');assert.match(result.warnings[item.id],/1\/4 posted/);
  const publication={...job,status:'published',platforms:Object.fromEntries(Object.entries(platforms).map(([p,v])=>[p,{...v,status:'published'}]))};
  const complete=apply(data,[publication],Date.parse('2027-01-05'));
  assert.equal(get(complete).status,'Posted');assert.equal(get(complete).postedAt,job.date);
  assert.equal(complete.data.content.lastPosted,job.date);
  assert.equal(apply(complete.data,[publication]).data,complete.data);
  assert.notEqual(get(apply(data,[{...publication,platforms:{...publication.platforms,facebook:{status:'failed'}}}])).status,'Posted');
});
test('late partial publication or failure retains confirmed Scheduled with warning',()=>{
  const partial=change('facebook',{status:'failed'},{status:'partial'});
  const result=apply(scheduled(),[partial],Date.parse('2027-01-05'));
  assert.equal(get(result).status,'Scheduled');assert.ok(result.warnings[item.id]);
  assert.equal(get(apply(seed(),[partial],Date.parse('2027-01-05'))).status,'Ready to Post');
});
test('only full verified cancellation returns Scheduled to Ready to Post, preserving date and source',()=>{
  const data=scheduled();
  const cancelled={...job,status:'cancelled',platforms:Object.fromEntries(Object.entries(platforms).map(([p,v])=>[p,{...v,status:'cancelled'}]))};
  const result=apply(data,[cancelled]);
  assert.equal(get(result).status,'Ready to Post');assert.equal(get(result).scheduledFor,item.scheduledFor);
  assert.equal(get(result).publishingJobId,job.id);
  assert.equal(get(result).caption,item.caption);
  const partial=change('facebook',{status:'cancelled'},{status:'partial'});
  assert.equal(get(apply(data,[partial])).status,'Ready to Post');
  assert.match(apply(data,[partial]).warnings[item.id],/3\/4/);
  const replacement={...job,id:'job-2',manifestId:'manifest-2'};
  assert.equal(get(apply(result.data,[cancelled,replacement])).publishingJobId,'job-2');
});
test('unavailable, missing, duplicate or unrelated jobs never guess or change a confirmed record',()=>{
  const data=scheduled();
  for(const jobs of [null,[],[{...job,schema:2}],[{...job,kind:'regular'}],[{...job,kind:'instagram_trial'}],[job,{...job,id:'job-2',manifestId:'manifest-2'}]]){
    assert.equal(apply(data,jobs).data,data);
  }
  assert.match(apply(data,[]).warnings[item.id],/No matching/);
  assert.match(apply(data,[job,{...job,id:'job-2'}]).warnings[item.id],/Ambiguous/);
  assert.match(apply(seed(),[{...job,skitId:'unknown'}]).issues[0].reason,/No matching permanent/);
  const historical=seed({...item,status:'Posted',postedAt:'2026-12-01'});
  assert.equal(apply(historical,[]).data,historical);
  assert.equal(apply(historical,[]).issues.length,0);
  assert.match(apply(seed({...item,status:"Posted",publishingJobId:job.id}),[]).warnings[item.id],/No matching/);
});
test('date disagreement reports an issue and preserves existing calendar values',()=>{
  const data=seed({...item,scheduledFor:'2027-01-07'});
  const result=apply(data,[job]);
  assert.equal(get(result).status,'Scheduled');
  assert.equal(get(result).scheduledFor,'2027-01-07');
  assert.match(result.warnings[item.id],/Calendar date differs/);
});
test('real registry stage is ordered before Posted and manual Scheduled migration preserves confirmed IDs',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  assert.match(html,/CONTENT_STAGES = \[\.\.\.CONTENT_COLS, "Scheduled", "Posted"\]/);
  assert.match(html,/SKIT_TABS = CONTENT_STAGES/);
  assert.match(html,/i\.status === "Scheduled" && !i\.publishingJobId/);
  assert.match(html,/setData\(current=>A\.reconcileFreshContent\(current,rows,checkedAt,changes\)\.data\)/);
  assert.doesNotMatch(html,/reconcilePublishedFresh\(/);
});

test('an unresolved publishing change retains the confirmed scheduling stage and warns',()=>{
  const data=scheduled();
  const result=A.reconcileFreshContent(data,[job],now,[{jobId:job.id,status:'partial',requestedAt:'2026-12-28T13:00:00Z'}]);
  assert.equal(result.data,data);
  assert.match(result.warnings[item.id],/change awaiting verification/);
});
