const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const T=require('../trial-reels.js');
const source=fs.readFileSync(require.resolve('../publishing-intake.js'),'utf8');
const now=Date.parse('2026-12-26T08:00:00Z'), dueAt='2027-01-04T16:00:00.000Z';
const platforms=Object.fromEntries(['instagram','tiktok','youtube','facebook'].map(p=>[p,{status:'scheduled',postId:p+'-id',dueAt}]));
const fresh={schema:1,id:'job1',manifestId:'manifest1',kind:'fresh',status:'scheduled',date:'2027-01-04',dueAt,title:'Title',caption:'Old',sha256:'hash',skitId:'skit1',platforms};
function setup(extra={}){const c={...extra};vm.runInNewContext(source,c);return c.AllyPublishingIntake;}
test('existing persistent Drive session is reused and 401 triggers one explicit renewal without replay',async()=>{
 let token='old',force=0,requests=0;
 const api=setup({firebase:{auth:()=>({currentUser:{email:'theallydamon@gmail.com'}})},TaskFiles:{token:()=>token,connected:()=>true,isRestoring:()=>false,ensure:async()=>token,invalidate:()=>{token=null;},restore:async(email,f)=>{assert.equal(f,true);force++;token='renewed';}},fetch:async()=>{requests++;return {ok:false,status:401};}});
 assert.equal(await api.authorize('id'),'old');
 await assert.rejects(api.assertIdentity('old'),/401/);
 assert.equal(requests,1);assert.equal(api.sessionToken(),null);
 assert.equal(await api.authorize('id'),'renewed');assert.equal(force,1);assert.equal(requests,1);
});
test('non-owner cannot reuse or initiate persistent authorization',async()=>{
 const api=setup({firebase:{auth:()=>({currentUser:{email:'different@example.com'}})},TaskFiles:{token:()=> 'never expose',ensure(){throw Error('must not call');}}});
 assert.equal(api.sessionToken(),null);await assert.rejects(api.authorize('id'),/personal creator/);
 await assert.rejects(api.connect('id'),/personal creator/);
});
test('fresh change remains compatible, regular change requires explicit consumer support and Saturday slot',()=>{
 const api=setup(), regular={...fresh,kind:'regular',date:'2027-01-02',dueAt:'2027-01-02T16:00:00Z',platforms:Object.fromEntries(Object.entries(platforms).map(([p,v])=>[p,{...v,dueAt:'2027-01-02T16:00:00Z'}]))};
 assert.throws(()=>api.makeChange(regular,'cancel',{},[],now),/not verified/);
 regular.changeCapabilities={schema:1,actions:['caption','reschedule']};
 assert.match(api.makeChange(regular,'caption',{caption:'New'},[],now).desired.caption,/Title \(rep\)$/);
 assert.throws(()=>api.makeChange(regular,'reschedule',{date:'2027-01-04'},[],now),/Saturday/);
 assert.equal(api.makeChange(regular,'reschedule',{date:'2027-01-09'},[],now).desired.dueAt,'2027-01-09T16:00:00.000Z');
 assert.throws(()=>api.makeChange(regular,'cancel',{},[],now),/not verified/);
 assert.equal(api.makeChange(fresh,'cancel',{},[],now).status,'requested');
});
test('applied requires exact requested state and original platform IDs; previous requests may be superseded',()=>{
 const api=setup(), a={...api.makeChange(fresh,'caption',{caption:'New'},[],now),status:'applied'};
 assert.equal(api.changeOutcome(a,fresh).confirmed,false);
 const updated={...fresh,caption:a.desired.caption};assert.equal(api.changeOutcome(a,updated).confirmed,true);
 assert.equal(api.changeOutcome(a,{...updated,platforms:{...platforms,instagram:{...platforms.instagram,postId:'replacement'}}}).confirmed,false);
 const b={...api.makeChange(updated,'reschedule',{date:'2027-01-07'},[],now+1000),status:'applied'};
 const rescheduled={...updated,date:b.desired.date,dueAt:b.desired.dueAt,platforms:Object.fromEntries(Object.entries(platforms).map(([p,v])=>[p,{...v,dueAt:b.desired.dueAt}]))};
 assert.equal(api.hasUnresolvedChange(rescheduled,[a,b]),false);
 assert.equal(api.hasUnresolvedChange(rescheduled,[a,b,{...b,status:'partial'}]),true);
 assert.equal(api.jobsForSlot([rescheduled],[a,b],fresh.date).length,1);
});
test('Trial commands require owner confirmation, exact canonical job identity and recent verified snapshot',()=>{
 const job={id:'trial-12345',originalMediaId:'12345',sourceSha256:'sha',status:'scheduled',scheduledAt:dueAt,caption:'Old'};
 const item={status:'scheduled',serverState:'scheduled',publishingJobId:job.id,originalMediaId:job.originalMediaId,sourceVideo:{sha256:'sha',fileId:'private-file'},plannedAt:dueAt,priorTrial:'no'};
 const snap={checkedAt:now,publishingGranted:true,jobs:[job]};
 assert.throws(()=>T.trialChange(item,snap,'cancel',{},now),/Confirm/);
 assert.throws(()=>T.trialChange(item,{...snap,checkedAt:now-300001},'cancel',{confirmed:true},now),/Refresh/);
 assert.throws(()=>T.trialChange(item,snap,'caption',{confirmed:true,caption:'New'},now),/not verified/);
 const change=T.trialChange(item,snap,'reschedule',{confirmed:true,local:'2027-01-05T18:00'},now);
 assert.equal(change.desired.caption,'Old');assert.equal(change.desired.scheduled_at,'2027-01-05T16:00:00.000Z');
 assert.equal(T.trialChangeConfirmed(change,{...snap,checkedAt:now+1}),false);
 assert.equal(T.trialChangeConfirmed(change,{...snap,checkedAt:now+1,jobs:[{...job,scheduledAt:change.desired.scheduled_at}]}),true);
 const cancel=T.trialChange(item,snap,'cancel',{confirmed:true},now);
 assert.equal(T.trialChangeConfirmed(cancel,{...snap,checkedAt:now+1,jobs:[{...job,status:'cancelled'}]}),true);
 const caption=T.trialChange(item,{...snap,changeCapabilities:{schema:1,actions:['caption']}},'caption',{confirmed:true,caption:'New'},now);
 assert.equal(T.trialChangeConfirmed(caption,{...snap,checkedAt:now+1,jobs:[{...job,caption:'New'}]}),true);
 assert.equal(T.applyServerStatus([item],[{...job,caption:'New'}])[0].caption,'New');
});
