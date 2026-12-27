const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const T=require('../trial-reels.js');
const now=Date.parse('2026-12-27T05:00:00Z');
const fixtures=[
 {title:'South African gym girls',code:'DOEC02qCI8R',date:'2027-01-08',time:'15:00',state:'missed',old:'2026-12-22T16:00:00Z',due:'2027-01-08T13:00:00.000Z'},
 {title:'If Uni Degrees Were People',code:'DPOyhBRiORJ',date:'2027-02-10',time:'18:00',state:'cancelled',old:'2026-12-23T16:00:00Z',due:'2027-02-10T16:00:00.000Z'}
];
const sha='a'.repeat(64),file='private_retained_mp4';
function fixture(f){
 const slot={...f,kind:'Trial Reel',status:'Footage retained – publisher restoration pending',url:'https://www.instagram.com/reel/'+f.code+'/'};
 const job={id:'trial-18000000000000001',originalMediaId:'18000000000000001',originalUrl:slot.url,sourceSha256:sha,driveFileId:file,bytes:500,caption:'Original\n-\n-\n-\n-\n-\n-\n'+f.title,status:f.state,scheduledAt:f.old,skitId:'script'};
 job.restoreEvidence={schema:1,outcome:'never_published',jobId:job.id,sourceSha256:sha,status:job.status,revision:'revision-1',checkedAt:new Date(now-1000).toISOString()};
 const snapshot={checkedAt:now,publishingGranted:true,changeCapabilities:{schema:1,actions:['restore']},jobs:[job]};
 const item={id:job.id,publishingJobId:job.id,originalMediaId:job.originalMediaId,originalUrl:slot.url,sourceVideo:{fileId:file,sha256:sha},priorTrial:'no',status:'available',serverState:f.state,plannedAt:f.old};
 return {slot,job,snapshot,item};
}
for(const f of fixtures)test(f.title+' restores the exact existing job and requested SAST slot, not a new publication',()=>{
 const {slot,job,snapshot,item}=fixture(f),before=JSON.stringify({job,item});
 const change=T.restoreTrial(slot,snapshot,[item],[],true,now);
 assert.equal(change.command,'restore');assert.equal(change.desired.job_id,job.id);assert.equal(change.desired.scheduled_at,f.due);assert.equal(change.desired.caption,job.caption);
 assert.equal(change.desired.expected_status,f.state);assert.equal(change.desired.drive_file_id,file);assert.equal(change.desired.expected_revision,'revision-1');assert.equal(JSON.stringify({job,item}),before);
 assert.equal(T.trialChangeConfirmed(change,snapshot),false);
 assert.equal(T.trialChangeConfirmed(change,{...snapshot,checkedAt:now+1,jobs:[{...job,status:'scheduled',scheduledAt:f.due}]}),true);
 assert.equal(T.trialChangeConfirmed(change,{...snapshot,checkedAt:now+1,jobs:[{...job,status:'scheduled',scheduledAt:f.due,driveFileId:'wrong_private_file'}]}),false);
 assert.match(T.eligibility(item),/restoration/);
});
test('restoration fails closed without fresh, explicit no-publication evidence, current capability, identity or no conflicts',()=>{
 const {slot,job,snapshot,item}=fixture(fixtures[0]);
 const run=(snap=snapshot,records=[item],requests=[],s=slot,confirm=true)=>T.restoreTrial(s,snap,records,requests,confirm,now);
 for(const j of [{...job,restoreEvidence:null},{...job,restoreEvidence:{...job.restoreEvidence,outcome:'uncertain'}},{...job,trialMediaId:'12345'},{...job,postedAt:job.scheduledAt},{...job,status:'failed'},{...job,restoreEvidence:{...job.restoreEvidence,checkedAt:new Date(now-300001).toISOString()}}])assert.throws(()=>run({...snapshot,jobs:[j]}));
 assert.throws(()=>run({...snapshot,checkedAt:now-300001}),/Refresh/);
 assert.throws(()=>run({...snapshot,changeCapabilities:null}),/support/);
 assert.throws(()=>run(snapshot,[{...item,status:'posted'}]),/history/);
 assert.throws(()=>run({...snapshot,jobs:[job,{id:'other',scheduledAt:fixtures[0].due}]}),/conflicts/);
 assert.throws(()=>run(snapshot,[item],[{job_id:job.id,source_sha256:sha,drive_file_id:file,status:'pending'}]),/conflicts/);
 assert.throws(()=>run(snapshot,[item],[],slot,false),/Confirm/);
 assert.throws(()=>run(snapshot,[item],[],{...slot,planUnverified:true}),/verified/);
});
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const x=html.slice(html.indexOf('function mainPlanState('),html.indexOf('function calendarPlanColour('));
const {mainIntakeCalendar,calendarPlanState,trialCalendarState}=new Function(x+'return {mainIntakeCalendar,calendarPlanState,trialCalendarState}')();
test('calendar distinguishes retained footage, partial, verified all four, missed and unavailable footage',()=>{
 const entry={date:'2027-01-10',time:'18:00',kind:'Regular repost',url:'https://www.instagram.com/reel/DN5y7rOiOWp/',status:'Planned'};
 const dueAt='2027-01-10T16:00:00.000Z';
 const job={kind:'regular',status:'awaiting_review',date:entry.date,originalUrl:entry.url,manifestId:'manifest',driveFileId:file,dueAt,platforms:{}};
 assert.equal(calendarPlanState(entry,now).label,'Footage not provided');
 const state=(j,fresh=true)=>mainIntakeCalendar(entry,[j],fresh,now);
 assert.deepEqual(state(job),{colour:'incomplete',label:'Footage received · awaiting scheduling'});
 const p={status:'scheduled',postId:'platform-id',dueAt};
 assert.equal(state({...job,platforms:{instagram:p,tiktok:p}}).label,'Partially scheduled · 2/4');
 const scheduled={...job,status:'scheduled',platforms:{instagram:p,tiktok:p,youtube:p,facebook:p}};
 assert.equal(state(scheduled).colour,'ready');
 assert.notEqual(state(scheduled,false).colour,'ready');
 assert.notEqual(state({...scheduled,platforms:{...scheduled.platforms,facebook:{...p,postId:null}}}).colour,'ready');
 assert.equal(state({...job,status:'failed'}).colour,'missed');
 assert.equal(state({...job,originalUrl:'https://www.instagram.com/reel/Different/'}),null);
 assert.equal(calendarPlanState({...entry,status:'All four platforms queued – verified'},now).colour,'ready');
 assert.equal(calendarPlanState({...entry,status:'Missed – no publication'},now).colour,'missed');
 assert.equal(calendarPlanState({...fixtures[0],kind:'Trial Reel',status:'Footage retained – publisher restoration pending'},now).label,'Footage received · awaiting scheduling');
 assert.notEqual(trialCalendarState({status:'scheduled',sourceVideo:{fileId:file},plannedAt:dueAt},now).colour,'ready');
 assert.equal(trialCalendarState({status:'scheduled',serverState:'scheduled',plannedAt:dueAt},now).colour,'ready');
});
function pickerMock({id=file,selectedId=id,accessible=false,wrongChecksum=false}={}){
 const source={driveFileId:id,sha256:sha,bytes:500};const writes=[];let picked=0;
 const meta={id,shared:false,owners:[{emailAddress:'theallydamon@gmail.com'}],permissions:[{role:'owner',emailAddress:'theallydamon@gmail.com'}],mimeType:'video/mp4',sha256Checksum:wrongChecksum?'b'.repeat(64):sha,size:'500',trashed:false};
 class View{setMimeTypes(){return this}setIncludeFolders(){return this}setSelectFolderEnabled(){return this}}
 class Builder{addView(){return this}setOAuthToken(){return this}setDeveloperKey(){return this}setAppId(){return this}setOrigin(){return this}setTitle(){return this}setCallback(fn){this.fn=fn;return this}build(){return {setVisible:()=>{picked++;accessible=true;this.fn({action:'picked',docs:[{id:selectedId}]})}}}}
 const c={URL,URLSearchParams,Blob,crypto:webcrypto,gapi:{},location:{origin:'https://example.test'},google:{picker:{DocsView:View,ViewId:{DOCS:'docs'},PickerBuilder:Builder,Action:{PICKED:'picked',CANCEL:'cancel'}}},fetch:async(url,opts={})=>{
  if(opts.method==='POST')writes.push(url);
  const path=new URL(url).pathname;
  const isFile=path.endsWith('/'+id);
  const status=isFile&&!accessible?404:200;
  return {status,ok:status===200,json:async()=>path.endsWith('/about')?{user:{emailAddress:'theallydamon@gmail.com'}}:isFile?meta:{files:[]}};
 }};
 vm.runInNewContext(fs.readFileSync(require.resolve('../publishing-intake.js'),'utf8'),c);
 return {a:c.AllyPublishingIntake,source,writes,picked:()=>picked};
}
test('Drive 404 explains scoped access and Picker reauthorizes the exact file without any upload or permission mutation',async()=>{
 const m=pickerMock();
 await assert.rejects(m.a.save('token',{kind:'regular',title:'Test',date:'2030-01-06',caption:'Caption',originalUrl:'https://www.instagram.com/reel/Example/',confirmed:true},null,()=>{},m.source),/404.*Allow access/);
 assert.equal(m.writes.length,0);
 assert.equal((await m.a.authorizeRetainedMaster('token',m.source,{appId:'123',apiKey:'public'})).driveFileId,file);
 assert.equal(m.picked(),1);assert.equal(m.writes.length,0);
 for(const opts of [{selectedId:'wrong_private_file'},{wrongChecksum:true}]){
   const bad=pickerMock(opts);await assert.rejects(bad.a.authorizeRetainedMaster('token',bad.source,{appId:'123',apiKey:'public'}));assert.equal(bad.writes.length,0);
 }
});
