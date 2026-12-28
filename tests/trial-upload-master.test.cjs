const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash,webcrypto}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const source=readFileSync(require.resolve('../publishing-intake.js'),'utf8');
const file=new File(['test bytes'],'master.mp4',{type:'video/mp4'});
const checksum=createHash('sha256').update('test bytes').digest('hex');
function setup({owner=true,existing=[],created={}}={}){
  let api,requests=[];
  const metadata={id:'private_master_id',size:String(file.size),sha256Checksum:checksum,shared:false,owners:[{emailAddress:'theallydamon@gmail.com'}],permissions:[{emailAddress:'theallydamon@gmail.com',role:'owner',type:'user'}]};
  const fetch=async(url,opts)=>{
    requests.push({url,opts});
    const u=new URL(url);
    let response;
    if(u.pathname.endsWith('/about'))response={user:{emailAddress:owner?'theallydamon@gmail.com':'work@example.com'}};
    else if(opts?.method==='POST')response={...metadata,...created};
    else response={files:existing.map(overrides=>({...metadata,...overrides}))};
    return {ok:true,json:async()=>response};
  };
  const context={crypto:webcrypto,fetch,Blob,URLSearchParams,URL,Uint8Array};
  vm.runInNewContext(source,context);api=context.AllyPublishingIntake;
  return {api,requests};
}
test('trial master stores private video only, using the existing owner and SHA-256 checks',async()=>{
  const {api,requests}=setup();
  const master=await api.storeTrialMaster('fake-token',file);
  assert.equal(master.driveFileId,'private_master_id');
  assert.equal(master.sourceSha256,checksum);
  assert.equal(master.bytes,file.size);
  const uploads=requests.filter(r=>r.opts?.method==='POST');
  assert.equal(uploads.length,1);
  const body=await uploads[0].opts.body.text();
  assert.match(body,/Ally Publishing Master/);
  assert.doesNotMatch(body,/Ally Publishing Job/);
  assert.match(body,/test bytes/);
});
test('trial master reuses an identical private master and rejects ambiguous or unsafe files',async()=>{
  let s=setup({existing:[{}]});
  await s.api.storeTrialMaster('fake-token',file);
  assert.equal(s.requests.filter(r=>r.opts?.method==='POST').length,0);
  for(const config of [{existing:[{},{}]},{existing:[{shared:true}]},{created:{sha256Checksum:'wrong'}},{owner:false}]){
    s=setup(config);
    await assert.rejects(()=>s.api.storeTrialMaster('fake-token',file));
  }
});
test('oversized, empty and wrong-type files fail before any Drive access',async()=>{
  const {api,requests}=setup();
  for(const bad of [{name:'master.mp4',size:300000001},{name:'master.mp4',size:0},{name:'master.mov',size:100}])await assert.rejects(()=>api.storeTrialMaster('fake-token',bad),/MP4/);
  assert.equal(requests.length,0);
});
test('existing fresh intake still writes the four-platform main job only when explicitly requested',async()=>{
  const {api,requests}=setup();
  const job=await api.save('fake-token',{title:'Example',caption:'Caption',date:'2030-01-07',kind:'fresh',skitId:'script-one',confirmed:true},file);
  assert.equal(job.kind,'fresh');
  assert.equal(job.status,'awaiting_review');
  assert.deepEqual(Object.keys(job.platforms),['instagram','tiktok','youtube','facebook']);
  const uploads=requests.filter(r=>r.opts?.method==='POST');
  assert.equal(uploads.length,2);
  assert.match(await uploads[1].opts.body.text(),/Ally Publishing Job main-/);
  await assert.rejects(()=>api.save('fake-token',{title:'Trial',caption:'Caption',date:'2030-01-07',kind:'trial',confirmed:true},file),/existing Trial Reel workflow/);
});

const TrialReels=require('../trial-reels.js');
const plan={id:'plan-Example-2030-01-06',title:'Example',kind:'Trial Reel',status:'Planned – awaiting owner high-quality video',date:'2030-01-06',time:'18:30',code:'Example',url:'https://www.instagram.com/reel/Example/',originalMediaId:'18082754069115373'};
const input={originalMediaId:plan.originalMediaId,skitId:'skit-1',caption:'Caption exactly as edited.',confirmed:true};
const contextFor=(overrides={})=>({slot:plan,scripts:[{id:'skit-1',title:'Example',status:'Posted'}],items:[],jobs:[],publisherFresh:true,...overrides});
function mockDrive({owner=true,existing=[],failManifest=false,shareMaster=false,interruptChunk=false,onUpload}={}){
  const requests=[],files=[...existing],parts=[];
  let nextId=0,received=0,sessionMeta=null,interrupted=false;
  const privateFields={shared:false,owners:[{emailAddress:'theallydamon@gmail.com'}],permissions:[{role:'owner',type:'user',emailAddress:'theallydamon@gmail.com'}]};
  const response=(value,status=200,headers={})=>({ok:status>=200&&status<300,status,headers:new Headers(headers),json:async()=>value});
  const commit=(meta,blob)=>{
    const id='drive_file_id_'+(++nextId),entry={...privateFields,...meta,id,size:String(blob.length),sha256Checksum:createHash('sha256').update(blob).digest('hex'),...(shareMaster&&meta.mimeType==='video/mp4'?{shared:true}:{})};
    files.push({...entry,content:meta.mimeType==='application/json'?JSON.parse(blob.toString()):null});onUpload?.(entry);return entry;
  };
  const fetch=async(url,opts={})=>{
    requests.push({url,opts});
    const u=new URL(url);
    if(u.pathname.endsWith('/about'))return response({user:{emailAddress:owner?'theallydamon@gmail.com':'work@example.com'}});
    if(opts.method==='POST'&&u.searchParams.get('uploadType')==='resumable'){
      sessionMeta=JSON.parse(opts.body);return response({},200,{Location:'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=test'});
    }
    if(opts.method==='PUT'){
      assert.equal(u.searchParams.get('upload_id'),'test');
      const range=opts.headers['Content-Range'];
      if(range.startsWith('bytes */'))return response(null,308,received?{Range:'bytes=0-'+(received-1)}:{});
      const m=range.match(/^bytes (\d+)-(\d+)\/(\d+)$/);assert.ok(m);
      const [start,end,total]=m.slice(1).map(Number);assert.equal(start,received);
      const bytes=Buffer.from(await opts.body.arrayBuffer());assert.equal(bytes.length,end-start+1);
      parts.push(bytes);received=end+1;
      if(interruptChunk&&!interrupted&&received<total){interrupted=true;throw Error('Simulated lost acknowledgement');}
      if(received<total)return response(null,308,{Range:'bytes=0-'+(received-1)});
      return response(commit(sessionMeta,Buffer.concat(parts)));
    }
    if(opts.method==='POST'||opts.method==='PATCH'){
      const boundary=opts.headers['Content-Type'].split('boundary=')[1];
      const b=Buffer.from(await opts.body.arrayBuffer());
      const separator=Buffer.from('\r\n\r\n'),first=b.indexOf(separator),middle=b.indexOf(Buffer.from('\r\n--'+boundary+'\r\n'),first+4),second=b.indexOf(separator,middle),end=b.lastIndexOf(Buffer.from('\r\n--'+boundary+'--'));
      const meta=JSON.parse(b.subarray(first+4,middle).toString()),payload=b.subarray(second+4,end);
      let entry;
      if(opts.method==='PATCH'){
        const id=u.pathname.split('/').pop(),prior=files.find(f=>f.id===id);
        if(!prior)return response({},404);
        Object.assign(prior,meta,{content:JSON.parse(payload.toString())});entry=prior;
      }else entry=commit(meta,payload);
      if(failManifest&&meta.mimeType==='application/json')throw Error('Simulated ambiguous manifest response');
      return response(entry);
    }
    if(u.searchParams.get('alt')==='media'){
      const id=u.pathname.split('/').pop(),found=files.find(f=>f.id===id);return found?response(found.content):response({},404);
    }
    const query=u.searchParams.get('q')||'';
    if(u.pathname.match(/\/files\/[^/]+$/)){
      const found=files.find(f=>f.id===u.pathname.split('/').pop());
      return found?response({...found,trashed:false}):response({},404);
    }
    const matches=[...query.matchAll(/name (contains|=) '([^']+)'/g)];
    const found=files.filter(f=>matches.some(match=>match[1]==='='?f.name===match[2]:f.name.includes(match[2])));
    return response({files:found.map(({content,...f})=>f)});
  };
  const sandbox={crypto:webcrypto,fetch,Blob,URLSearchParams,URL,Uint8Array,TrialReels,Headers};
  vm.runInNewContext(source,sandbox);
  return {api:sandbox.AllyPublishingIntake,requests,files};
}
test('direct save writes exact private pending manifest and preserves original bytes without touching publisher',async()=>{
  const d=mockDrive(),job=await d.api.saveTrial('fake-token',input,file,()=>contextFor());
  assert.equal(job.job_id,'trial-'+plan.originalMediaId);
  assert.equal(job.status,'pending');
  assert.equal(job.scheduled_at,'2030-01-06T16:30:00.000Z');
  assert.equal(job.source_sha256,checksum);
  assert.equal(job.bytes,file.size);
  assert.equal(job.caption,input.caption);
  assert.equal(job.graduation_strategy,'MANUAL');
  assert.equal(job.automatic_follower_sharing,false);
  assert.equal(job.prior_trial_confirmed,true);
  assert.equal(job.skit_id,input.skitId);
  assert.equal(job.original_url,plan.url);
  assert.equal(d.files.length,2);
  assert.equal(d.files[0].name,'Ally Publishing Master '+checksum+'.mp4');
  assert.equal(d.files[1].name,'Ally Trial Reel Intake '+job.job_id+'.json');
  assert.equal(d.files[1].content.drive_file_id,d.files[0].id);
  assert.equal(d.files[1].content.manifestId,undefined);
  assert.equal(d.files[1].content.platforms,undefined);
  assert.ok(d.requests.every(r=>new URL(r.url).hostname==='www.googleapis.com'));
  const listed=await d.api.listTrials('fake-token');
  assert.equal(listed.length,1);assert.equal(listed[0].manifestId,d.files[1].id);
  assert.equal((await d.api.list('fake-token')).length,0);
});
test('saved and live duplicate original, script, source or slot requests never create another manifest',async()=>{
  const d=mockDrive();
  await d.api.saveTrial('fake-token',input,file,()=>contextFor());
  for(const args of [
    [input,file,contextFor()],
    [{...input,originalMediaId:'18082754069115374'},file,contextFor({slot:{...plan,originalMediaId:'18082754069115374',url:'https://www.instagram.com/reel/Different/',code:'Different',date:'2030-01-07'}})],
    [input,file,contextFor({jobs:[{sourceSha256:checksum}]})]
  ])await assert.rejects(()=>d.api.saveTrial('fake-token',args[0],args[1],()=>args[2]),/already|duplicate/i);
  assert.equal(d.files.length,2);
});
test('never saves a request for a non-owner, shared master, or changed slot',async()=>{
  for(const options of [{owner:false},{shareMaster:true}]){
    const d=mockDrive(options);await assert.rejects(()=>d.api.saveTrial('fake-token',input,file,()=>contextFor()));
    assert.equal(d.files.filter(f=>f.mimeType==='application/json').length,0);
  }
  let changed=false;const changedDrive=mockDrive({onUpload:()=>{changed=true;}});
  await assert.rejects(()=>changedDrive.api.saveTrial('fake-token',input,file,()=>contextFor(changed?{slot:{...plan,status:'Queued – verified'}}:{})),/unqueued/);
  assert.equal(changedDrive.files.filter(f=>f.mimeType==='application/json').length,0);
});
test('ambiguous manifest save is not retried; subsequent refresh finds the saved request',async()=>{
  const d=mockDrive({failManifest:true});
  await assert.rejects(()=>d.api.saveTrial('fake-token',input,file,()=>contextFor()),/could not be confirmed/);
  assert.equal(d.files.filter(f=>f.mimeType==='application/json').length,1);
  assert.equal((await d.api.listTrials('fake-token')).length,1);
  await assert.rejects(()=>d.api.saveTrial('fake-token',input,file,()=>contextFor()),/already/);
  assert.equal(d.files.filter(f=>f.mimeType==='application/json').length,1);
});
test('large master uses acknowledged resumable chunks, including an interrupted response',async()=>{
  const d=mockDrive({interruptChunk:true});
  const bytes=Buffer.alloc(17*1024*1024+19,23),big=new File([bytes],'large.mp4',{type:'video/mp4'});
  const job=await d.api.saveTrial('fake-token',input,big,()=>contextFor());
  assert.equal(job.bytes,bytes.length);
  assert.equal(job.source_sha256,createHash('sha256').update(bytes).digest('hex'));
  assert.ok(d.requests.some(r=>r.opts?.headers?.['X-Upload-Content-Length']===String(bytes.length)));
  assert.equal(d.requests.filter(r=>r.opts.method==='PUT').length,4);
  assert.equal(d.files.filter(f=>f.mimeType==='application/json').length,1);
});
test('conflicting Drive manifests prevent any new request',async()=>{
  const d=mockDrive(),job=await d.api.saveTrial('fake-token',input,file,()=>contextFor());
  const manifest=d.files.find(f=>f.id===job.manifestId);d.files.push({...manifest,id:'duplicate_file_id'});
  await assert.rejects(()=>d.api.listTrials('fake-token'),/Conflicting/);
  await assert.rejects(()=>d.api.saveTrial('fake-token',input,file,()=>contextFor()),/Conflicting/);
});

test('stale or missing publisher snapshot saves a held private draft, never a discoverable pending intake',async()=>{
  for(const overrides of [{publisherFresh:false},{publisherFresh:false,jobs:undefined}]){
    const d=mockDrive(),job=await d.api.saveTrial('fake-token',input,file,()=>contextFor(overrides));
    assert.equal(job.status,'held');
    assert.equal(d.files.length,2);
    assert.match(d.files[1].name,/^Ally Trial Reel Held Draft /);
    assert.ok(!d.files.some(f=>f.name.startsWith('Ally Trial Reel Intake ')));
    assert.equal((await d.api.listTrials('fake-token'))[0].status,'held');
    await assert.rejects(()=>d.api.saveTrial('fake-token',input,file,()=>contextFor(overrides)),/already/);
    await assert.rejects(()=>d.api.releaseTrialDraft('fake-token',job,()=>contextFor(overrides)),/Refresh/);
    assert.equal(d.files.length,2);
  }
});
test('a stale snapshot still blocks known duplicate originals and hashes; an expired snapshot during upload yields only a held draft',async()=>{
  const d=mockDrive();
  await assert.rejects(()=>d.api.saveTrial('fake-token',input,file,()=>contextFor({publisherFresh:false,jobs:[{originalMediaId:input.originalMediaId}]})),/duplicate/);
  await assert.rejects(()=>d.api.saveTrial('fake-token',input,file,()=>contextFor({publisherFresh:false,jobs:[{sourceSha256:checksum}]})),/already/);
  assert.equal(d.files.length,0);
  let fresh=true;const changed=mockDrive({onUpload:f=>{if(f.mimeType==='video/mp4')fresh=false;}});
  const job=await changed.api.saveTrial('fake-token',input,file,()=>contextFor({publisherFresh:fresh}));
  assert.equal(job.status,'held');
});
test('release rechecks fresh publisher, slot, duplicate identity and original MP4, then converts the same private draft to pending without reupload',async()=>{
  const d=mockDrive(),draft=await d.api.saveTrial('fake-token',input,file,()=>contextFor({publisherFresh:false}));
  await assert.rejects(()=>d.api.releaseTrialDraft('fake-token',draft,()=>contextFor({jobs:[{originalMediaId:input.originalMediaId}]})),/duplicate/);
  await assert.rejects(()=>d.api.releaseTrialDraft('fake-token',draft,()=>contextFor({slot:{...plan,status:'Queued – verified'}})),/unqueued/);
  const released=await d.api.releaseTrialDraft('fake-token',draft,()=>contextFor());
  assert.equal(released.status,'pending');assert.equal(released.manifestId,draft.manifestId);
  assert.equal(released.drive_file_id,draft.drive_file_id);assert.equal(released.caption,draft.caption);
  assert.equal(d.files.length,2);assert.match(d.files[1].name,/^Ally Trial Reel Intake /);
  assert.equal(d.requests.filter(r=>r.opts.method==='PATCH').length,1);
  assert.equal(d.requests.filter(r=>r.opts.method==='POST').length,2);
  await assert.rejects(()=>d.api.releaseTrialDraft('fake-token',draft,()=>contextFor()),/changed/);
});

test('owner-approved Tuesday fresh intake retains 18:00 and uses only the main queue',async()=>{
  const existingTrial={id:'old_trial_manifest',name:'Ally Trial Reel Intake trial-18070285304139150.json',mimeType:'application/json',content:{job_id:'trial-18070285304139150',scheduled_at:'2030-01-08T16:00:00.000Z',caption:'Existing caption',status:'queued'}};
  const before=JSON.stringify(existingTrial);
  const {api,requests,files}=mockDrive({existing:[existingTrial]});
  const job=await api.save('fake-token',{title:'Car Guard Monologue',caption:'Example caption',date:'2030-01-08',kind:'fresh',skitId:'otligvu',confirmed:true},file);
  assert.equal(job.date,'2030-01-08');
  assert.equal(job.dueAt,'2030-01-08T16:00:00.000Z');
  assert.equal(job.kind,'fresh');
  assert.equal(job.status,'awaiting_review');
  assert.deepEqual(Object.keys(job.platforms),['instagram','tiktok','youtube','facebook']);
  const writes=requests.filter(r=>r.opts?.method==='POST');
  assert.equal(writes.length,2);
  assert.match(await writes[1].opts.body.text(),/Ally Publishing Job main-/);
  assert.doesNotMatch(await writes[1].opts.body.text(),/Ally Trial Reel Intake/);
  assert.equal(JSON.stringify(files.find(f=>f.id===existingTrial.id)),before);
  await assert.rejects(()=>api.save('fake-token',{title:'Another main post',caption:'Example caption',date:'2030-01-08',kind:'fresh',skitId:'another',confirmed:true},file),/already exists on this date/);
  await assert.rejects(()=>api.save('fake-token',{title:'Car Guard Monologue',caption:'Example caption',date:'2030-01-08',kind:'fresh',skitId:'otligvu',confirmed:false},file),/Confirm/);
});
