const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {webcrypto}=require('node:crypto');
const vm=require('node:vm');
const code=readFileSync(require.resolve('../publishing-intake.js'),'utf8');
const setup=extra=>{const context={URL,URLSearchParams,Blob,crypto:webcrypto,...extra};vm.runInNewContext(code,context);return context.AllyPublishingIntake;};
const A=setup();
// Real calendar identity; file metadata is synthetic because the retained MP4 is
// owner-private. The cancellation is intentional and must not prevent recovery.
const slot={id:'plan-DN5y7rOiOWp-2027-01-10',date:'2027-01-10',time:'18:00',kind:'Regular repost',title:'All South African Men',status:'All four platforms queued – verified',code:'DN5y7rOiOWp',url:'https://www.instagram.com/reel/DN5y7rOiOWp/'};
const master={driveFileId:'private_retained_master_123',sha256:'a'.repeat(64),bytes:12345678};
const trial={id:'trial-18000000000000001',originalMediaId:'18000000000000001',originalUrl:slot.url,driveFileId:master.driveFileId,sourceSha256:master.sha256,bytes:master.bytes,status:'cancelled'};
const item={publishingJobId:trial.id,originalMediaId:trial.originalMediaId,originalUrl:trial.originalUrl,sourceVideo:{fileId:master.driveFileId,sha256:master.sha256,bytes:master.bytes},status:'available'};
const reference={schema:1,kind:'repost_footage',originalPostId:slot.code,date:slot.date,...master};
const plain=v=>JSON.parse(JSON.stringify(v));
test('10 January All South African Men external repost recovers the cancelled trial master without a main publishing job',()=>{
 const before=JSON.stringify({slot,trial,item});
 const result=A.resolveRepostFootage(slot,{trialJobs:[trial],trialItems:[item]});
 assert.deepEqual(plain(result),{status:'found',source:master});
 assert.equal(JSON.stringify({slot,trial,item}),before);
 assert.equal(trial.status,'cancelled');
 assert.equal(slot.status,'All four platforms queued – verified');
 // Existing CRM source record survives a new session even before the publisher syncs.
 assert.deepEqual(plain(A.resolveRepostFootage(slot,{trialItems:JSON.parse(JSON.stringify([item]))})).source,master);
});
test('exact slot manifest or owner-verified explicit reference overrides other historical masters; mismatched IDs never match',()=>{
 const wrong={...trial,originalUrl:'https://www.instagram.com/reel/Wrong123/',title:slot.title};
 const competing={...trial,driveFileId:'different_private_master_1',sourceSha256:'b'.repeat(64)};
 assert.equal(A.resolveRepostFootage(slot,{trialJobs:[wrong]}).status,'missing');
 assert.equal(A.resolveRepostFootage(slot,{trialJobs:[trial,competing]}).status,'ambiguous');
 assert.equal(A.resolveRepostFootage({...slot,code:'Wrong123'},{trialJobs:[trial]}).status,'missing');
 assert.equal(A.resolveRepostFootage({...slot,kind:'Fresh skit'},{trialJobs:[trial]}).status,'missing');
 assert.deepEqual(plain(A.resolveRepostFootage(slot,{trialJobs:[competing],reference})).source,master);
 assert.equal(A.resolveRepostFootage({...slot,date:'2027-01-17'},{reference}).status,'missing');
 const job={kind:'regular',originalUrl:slot.url,date:slot.date,status:'scheduled',manifestId:'private_manifest_123',...master};
 assert.deepEqual(plain(A.resolveRepostFootage(slot,{mainJobs:[job],trialJobs:[competing]})).source,master);
 assert.equal(A.resolveRepostFootage(slot,{mainJobs:[{...job,originalUrl:wrong.originalUrl}]}).status,'missing');
 assert.equal(A.resolveRepostFootage(slot,{mainJobs:[{...job,driveFileId:competing.driveFileId,sha256:competing.sourceSha256}],reference}).status,'ambiguous');
});
test('private intake requests and historical main manifests can recover already persisted footage',()=>{
 const request={manifestId:'private_trial_manifest_123',job_id:trial.id,original_media_id:trial.originalMediaId,original_url:slot.url,drive_file_id:master.driveFileId,source_sha256:master.sha256,bytes:master.bytes};
 assert.deepEqual(plain(A.resolveRepostFootage(slot,{trialRequests:[request]})).source,master);
 assert.deepEqual(plain(A.resolveRepostFootage(slot,{mainJobs:[{kind:'regular',originalUrl:slot.url,date:'2026-12-20',status:'published',manifestId:'private_manifest_123',...master}]})).source,master);
 assert.equal(A.resolveRepostFootage(slot,{trialItems:[{...item,publishingJobId:null}]}).status,'missing');
});
function mockDrive({shared=false,owner=true,sha256=master.sha256,trashed=false}={}){
 const writes=[],requests=[],records=[];
 const ownership={shared:false,owners:[{emailAddress:'theallydamon@gmail.com'}],permissions:[{role:'owner',type:'user',emailAddress:'theallydamon@gmail.com'}]};
 const file={...ownership,id:master.driveFileId,mimeType:'video/mp4',size:String(master.bytes),sha256Checksum:sha256,shared,trashed};
 const result=(json,status=200)=>({ok:status===200,status,json:async()=>json});
 const fetch=async(url,options={})=>{
   const u=new URL(url);requests.push({url,method:options.method||'GET'});
   if(u.pathname.endsWith('/about'))return result({user:{emailAddress:owner?'theallydamon@gmail.com':'work@example.com'}});
   if(options.method==='POST'){
     const body=await options.body.text();
     const name=JSON.parse(body.match(/Content-Type: application\/json; charset=UTF-8\r\n\r\n([^\r\n]*)/)[1]).name;
     const data=JSON.parse(body.match(/Content-Type: application\/json\r\n\r\n([^\r\n]*)/)[1]);
     const meta={...ownership,id:'private_reference_'+(writes.length+1),name,mimeType:'application/json'};
     records.push({meta,data});writes.push({name,data});return result(meta);
   }
   if(u.pathname.endsWith('/files')){
     const q=u.searchParams.get('q');
     return result({files:records.filter(r=>q.includes(r.meta.name)||q.includes("'Ally Publishing Job '")&&r.meta.name.startsWith('Ally Publishing Job ')).map(r=>r.meta)});
   }
   const id=u.pathname.split('/').pop();
   if(id===master.driveFileId)return result(file);
   const record=records.find(r=>r.meta.id===id);
   return record?result(record.data):result({},404);
 };
 return {api:setup({fetch}),requests,writes,records,fetch};
}
test('persisting an existing private MP4 writes only a separate metadata record and reopens across sessions',async()=>{
 const d=mockDrive();
 assert.equal(await d.api.listRepostReference('token',slot),null);
 const r=await d.api.linkRepostFootage('token',slot,master,true);
 assert.deepEqual(plain(r),reference);
 assert.equal(d.writes.length,1);
 assert.match(d.writes[0].name,/^Ally Repost Footage 2027-01-10-DN5y7rOiOWp\.json$/);
 const nextSession=setup({fetch:d.fetch});
 assert.deepEqual(plain(await nextSession.listRepostReference('token',slot)),reference);
 assert.deepEqual(plain(await nextSession.linkRepostFootage('token',slot,master,true)),reference);
 assert.equal(d.writes.length,1);
 assert.ok(d.requests.every(r=>r.method==='GET'||r.method==='POST'));
 assert.ok(d.requests.every(r=>!r.url.includes('/permissions')));
});
test('private ownership, exact checksum, confirmation and nontrashed file are required before linking',async()=>{
 for(const settings of [{shared:true},{owner:false},{sha256:'b'.repeat(64)},{trashed:true}]){
   const d=mockDrive(settings);
   await assert.rejects(()=>d.api.linkRepostFootage('token',slot,master,true));
   assert.equal(d.writes.length,0);
 }
 const d=mockDrive();
 await assert.rejects(()=>d.api.linkRepostFootage('token',slot,master,false),/Confirm/);
 assert.equal(d.writes.length,0);
 assert.equal(A.driveVideoId('https://evil.example/file/d/'+master.driveFileId+'/view'),'');
 assert.equal(A.driveVideoId('https://drive.google.com/file/d/'+master.driveFileId+'/view'),master.driveFileId);
});
test('a new planned repost can explicitly reuse verified footage with no video upload; fresh upload cannot reuse it',async()=>{
 const d=mockDrive();
 const input={title:slot.title,caption:'Caption',date:'2030-01-06',kind:'regular',originalUrl:slot.url,confirmed:true};
 const job=await d.api.save('token',input,null,()=>{},master);
 assert.equal(job.driveFileId,master.driveFileId);
 assert.equal(job.sha256,master.sha256);
 assert.equal(job.status,'awaiting_review');
 assert.equal(d.writes.length,1);
 assert.match(d.writes[0].name,/^Ally Publishing Job /);
 await assert.rejects(()=>d.api.save('token',{...input,kind:'fresh'},null,()=>{},master),/only be reused/);
 assert.equal(d.writes.length,1);
});
test('calendar dialog receives durable trial sources, renders a private Drive embed and does not require re-upload for retained footage',()=>{
 const html=readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/<PublishingIntake originalCaptions=\{originalCaptions\} trialItems=\{items\} trialJobs=\{snapshot\?\.jobs\|\|\[\]\} trialRequests=\{trialRequests\}/);
 assert.match(html,/src=\{url\+"\/preview"\}/);
 assert.match(html,/Open \/ Download Video/);
 assert.match(html,/Existing high-quality MP4 linked\. No upload needed\./);
 assert.match(html,/A\.linkRepostFootage\(A\.sessionToken\(\),initial,footageSource,true\)/);
 assert.match(html,/kind==="regular"\?footageSource:null/);
 assert.match(html,/originalUrl:j\.originalUrl,sha256:j\.sha256,bytes:j\.bytes/);
});


test('planned hit repost can override retained footage and submit a new MP4 without Drive access to the old file',()=>{
 const html=readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/const footageSource=preferNewUpload\?null:retainedSource/);
 assert.match(html,/Upload my own MP4 instead/);
 assert.match(html,/onClick=\{chooseNewUpload\}/);
 assert.match(html,/if\(kind==="regular"&&file\)setPreferNewUpload\(true\)/);
 assert.match(html,/kind==="regular"\?footageSource:null/);
 assert.match(html,/required disabled=\{busy\|\|\(kind==="regular"&&!preferNewUpload&&referenceStatus==="loading"\)\}/);
 assert.match(html,/!preferNewUpload&&linkError/);
 assert.match(html,/viewOnly\?/);
});
