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
