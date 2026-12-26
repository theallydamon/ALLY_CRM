/* Private publishing intake. No platform API keys or public media URLs. */
(function(root){
"use strict";
const EMAIL="theallydamon@gmail.com";
const DRIVE="https://www.googleapis.com/drive/v3";
const UPLOAD="https://www.googleapis.com/upload/drive/v3";
const SCOPE="https://www.googleapis.com/auth/drive.file";
const PREFIX="Ally Publishing Job ";
const platforms=["instagram","tiktok","youtube","facebook"];
const localDate=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Johannesburg",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
function validate(input, file, today=localDate()){
  const title=String(input.title||"").trim();
  let caption=String(input.caption||"").trim();
  // Accept pasted complete captions without appending a second title.
  const canonical=s=>String(s).trim().replace(/\s*\(rep\)\s*$/i,"").replace(/[:.!?]+$/,"").trim().toLowerCase();
  for(;;){
    const suffix=caption.match(/\n(?:[ \t]*-[ \t]*\r?\n){3,}([^\r\n]+)$/);
    if(!suffix||canonical(suffix[1])!==canonical(title))break;
    caption=caption.slice(0,suffix.index).trim();
  }
  const date=String(input.date||"");
  const kind=input.kind;
  if(!title||title.length>100||!caption||caption.length>1800)throw Error("Enter a title (100 characters max) and caption (1,800 characters max).");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<today)throw Error("Choose a future publishing date.");
  const d=new Date(date+"T12:00:00Z");
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)throw Error("Choose a valid date.");
  if(kind==="fresh"&&![1,4].includes(d.getUTCDay()))throw Error("Fresh skits go out on Mondays and Thursdays.");
  if(kind==="regular"&&d.getUTCDay()!==0)throw Error("Regular hit reposts go out on Sundays.");
  if(!["fresh","regular"].includes(kind))throw Error("Use the existing Trial Reel workflow for trials.");
  if(kind==="fresh"&&!String(input.skitId||"").trim())throw Error("Select the existing CRM script for this fresh skit.");
  const originalUrl=String(input.originalUrl||"").trim();
  if(kind==="regular"&&!/^https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]+\/?$/.test(originalUrl))throw Error("Enter the original Instagram Reel link for a repost.");
  if(!file||!(/\.mp4$/i.test(file.name))||!file.size)throw Error("Choose a nonempty MP4 master.");
  if(file.size>300000000)throw Error("This master exceeds Instagram’s 300 MB Buffer limit. Keep the original; do not downgrade automatically.");
  if(!input.confirmed)throw Error("Confirm you own or have rights to this video on all four platforms.");
  const fullCaption=caption+"\n-\n-\n-\n-\n-\n-\n"+title+(kind==="regular"?" (rep)":"");
  const dueAt=new Date(date+"T18:00:00+02:00").toISOString();
  if(Date.parse(dueAt)<=Date.now())throw Error("Choose a future publishing slot.");
  return {title,caption:fullCaption,date,kind,originalUrl:kind==="regular"?originalUrl:"",skitId:String(input.skitId||""),dueAt};
}
let sessionAuthorization=null, pendingAuthorization=null;
function sessionToken(){return sessionAuthorization&&Date.now()<sessionAuthorization.expiresAt?sessionAuthorization.token:null;}
function forgetAuthorization(){
  sessionAuthorization=null;
  if(pendingAuthorization)pendingAuthorization.finish(Error("Google authorization was cleared. Reconnect and try again."));
}
function authorize(clientId){
  const remembered=sessionToken();if(remembered)return Promise.resolve(remembered);
  if(pendingAuthorization)return pendingAuthorization.promise;
  if(!root.google?.accounts?.oauth2)return Promise.reject(Error("Google authorization is not loaded. Refresh and try again."));
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  const attempt={promise,timer:null,finish(error,response){
    if(pendingAuthorization!==attempt)return;
    clearTimeout(attempt.timer);pendingAuthorization=null;
    if(error){reject(error);return;}
    const seconds=Number(response.expires_in||0);
    if(!Number.isFinite(seconds)||seconds<=60){reject(Error("Google returned an expired or invalid authorization. Reconnect and try again."));return;}
    sessionAuthorization={token:response.access_token,expiresAt:Date.now()+(seconds-60)*1000};
    resolve(response.access_token);
  }};
  pendingAuthorization=attempt;
  attempt.timer=setTimeout(()=>attempt.finish(Error("Google authorization timed out. Close the sign-in window and try again.")),120000);
  try{
    const oauth=root.google.accounts.oauth2;
    const client=oauth.initTokenClient({client_id:clientId,scope:SCOPE,include_granted_scopes:false,login_hint:EMAIL,
      callback:r=>{try{if(r?.access_token&&oauth.hasGrantedAllScopes(r,SCOPE))attempt.finish(null,r);else attempt.finish(Error("Drive upload access was not granted."));}catch(e){attempt.finish(Error("Could not verify Google authorization. Reconnect and try again."));}},
      error_callback:()=>attempt.finish(Error("Google authorization was cancelled or blocked."))});
    client.requestAccessToken({prompt:""});
  }catch(e){attempt.finish(Error("Google authorization could not start. Refresh and try again."));}
  return promise;
}
async function api(token,url,options={}){
  const response=await fetch(url,{...options,headers:{Authorization:"Bearer "+token,...options.headers}});
  if(!response.ok){if(response.status===401)forgetAuthorization();throw Error("Google Drive request failed ("+response.status+"). Reconnect or check the intake before retrying.");}
  return response.json();
}
async function assertIdentity(token){
  const result=await api(token,DRIVE+"/about?fields=user(emailAddress)");
  if(result.user?.emailAddress?.toLowerCase()!==EMAIL){forgetAuthorization();throw Error("Connect the personal creator Google account, not the work account.");}
}
function secure(file){
  if(!file?.id||file.shared!==false||!file.owners?.some(o=>o.emailAddress?.toLowerCase()===EMAIL)||!Array.isArray(file.permissions)||file.permissions.length!==1||file.permissions[0].role!=="owner"||file.permissions[0].emailAddress?.toLowerCase()!==EMAIL)throw Error("Private ownership could not be verified. No publishing request will be created.");
  return file;
}
const fields="id,name,size,mimeType,sha256Checksum,shared,owners(emailAddress),permissions(role,type,emailAddress)";
async function find(token,query){
  let pageToken="",files=[]; do {const params={q:"trashed = false and "+query,fields:"nextPageToken,files("+fields+")",pageSize:"100"};if(pageToken)params.pageToken=pageToken; const result=await api(token,DRIVE+"/files?"+new URLSearchParams(params));files.push(...(result.files||[]));pageToken=result.nextPageToken||"";if(files.length>500)throw Error("Intake history exceeds the current safe read limit.");}while(pageToken);return files;
}
function literal(name){return "'"+String(name).replace(/\\/g,"\\\\").replace(/'/g,"\\'")+"'";}
async function list(token){
  await assertIdentity(token);
  const files=await find(token,"name contains "+literal(PREFIX));
  return Promise.all(files.filter(f=>f.name?.startsWith(PREFIX)&&f.mimeType==="application/json").map(async f=>{
    secure(f);
    const job=await api(token,DRIVE+"/files/"+encodeURIComponent(f.id)+"?alt=media");
    return {...job,manifestId:f.id};
  }));
}
async function upload(token,name,mime,blob){
  const boundary="ally_"+crypto.randomUUID().replace(/-/g,"");
  const body=new Blob(["--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",
    JSON.stringify({name,mimeType:mime}),"\r\n--"+boundary+"\r\nContent-Type: "+mime+"\r\n\r\n",blob,"\r\n--"+boundary+"--\r\n"],
    {type:"multipart/related; boundary="+boundary});
  const created=await api(token,UPLOAD+"/files?uploadType=multipart&fields="+encodeURIComponent(fields),{method:"POST",body,headers:{"Content-Type":body.type}});
  return secure(created);
}
// Common private master storage, with the same ownership and checksum verification.
async function storeMaster(token,file,sha256,onProgress){
  const name="Ally Publishing Master "+sha256+".mp4";
  onProgress("Uploading private master…");
  const matches=await find(token,"name = "+literal(name));
  if(matches.length>1)throw Error("Multiple matching masters found. Check Drive before retrying.");
  const master=matches.length?secure(matches[0]):await upload(token,name,"video/mp4",file);
  if(Number(master.size)!==file.size||master.sha256Checksum!==sha256)throw Error("Master checksum or size did not match. No publishing request created.");
  return master;
}
async function masterChecksum(file){
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");
}
// Trial intake will use this only once the owner-private publisher's registration
// contract has been confirmed. This does not write an Ally Publishing Job manifest.
async function storeTrialMaster(token,file,onProgress=()=>{}){
  if(!file||!(/\.mp4$/i.test(file.name))||!Number.isSafeInteger(file.size)||file.size<1||file.size>300000000||(file.type&&file.type!=="video/mp4"))throw Error("Choose a nonempty MP4 master up to 300 MB.");
  await assertIdentity(token);
  const sha256=await masterChecksum(file);
  const master=await storeMaster(token,file,sha256,onProgress);
  return {driveFileId:master.id,sourceSha256:sha256,bytes:file.size};
}
async function save(token,input,file,onProgress=()=>{}){
  const arrangement=validate(input,file);
  await assertIdentity(token);
  onProgress("Checking existing requests…");
  const existing=await list(token);
  if(existing.some(j=>j.date===arrangement.date&&j.status!=="cancelled"))throw Error("A publishing request already exists on this date. Check its status before retrying.");
  const sha256=await masterChecksum(file);
  if(existing.some(j=>j.sha256===sha256&&!(["cancelled","published"].includes(j.status))))throw Error("This exact video already has a publishing request. Check its status.");
  const master=await storeMaster(token,file,sha256,onProgress);
  const job={schema:1,id:"main-"+arrangement.date+"-"+sha256.slice(0,16),...arrangement,sha256,bytes:file.size,driveFileId:master.id,
    createdAt:new Date().toISOString(),status:"awaiting_review",platforms:Object.fromEntries(platforms.map(p=>[p,{status:p==="facebook"?"native_pending":"pending",postId:null}]))};
  onProgress("Saving publishing request…");
  const manifest=await upload(token,PREFIX+job.id+".json","application/json",new Blob([JSON.stringify(job)],{type:"application/json"}));
  return {...job,manifestId:manifest.id};
}
/* Owner-only change requests are separate from live manifests and never directly publish. */
const CHANGE_PREFIX="Ally Publishing Change ";
function nextProcessingTime(now=Date.now()){
  const local=new Date(now+2*3600000), first=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate());
  for(let i=0;i<8;i++){const day=new Date(first+i*86400000);if(![0,1,4].includes(day.getUTCDay()))continue;const run=+day+8*3600000;if(run>now+15*60000)return run;}
  throw Error("No processing window available.");
}
function jobBase(job){
  return {id:job.id,date:job.date,dueAt:job.dueAt,title:job.title,caption:job.caption,skitId:job.skitId,sha256:job.sha256,
    platformIds:Object.fromEntries(platforms.map(p=>[p,job.platforms?.[p]?.postId||null]))};
}
function makeChange(job,action,input={},allJobs=[],now=Date.now()){
  if(job.schema!==1||job.kind!=="fresh"||job.status!=="scheduled"||job.schedulingHold||!job.manifestId||!platforms.every(p=>job.platforms?.[p]?.status==="scheduled"&&job.platforms?.[p]?.postId&&Date.parse(job.platforms[p].dueAt)===Date.parse(job.dueAt)))throw Error("Only a fully confirmed, future fresh skit can be changed here.");
  const run=nextProcessingTime(now), cutoff=run+4*3600000;
  if(!Number.isFinite(Date.parse(job.dueAt))||Date.parse(job.dueAt)<cutoff)throw Error("Too close to publication for a queued change. Contact Ally's publishing assistant or update the platforms directly.");
  if(!["caption","reschedule","cancel"].includes(action))throw Error("Unsupported publishing change.");
  const desired={};
  if(action==="caption"){
    let body=String(input.caption||"").trim();
    const title=String(job.title||"").trim(),suffix="\n-\n-\n-\n-\n-\n-\n"+title;
    if(body.endsWith(suffix))body=body.slice(0,-suffix.length).trim();
    if(!body||body.length>1800)throw Error("Enter a caption (1,800 characters max).");
    desired.caption=body+suffix;
    if(desired.caption===job.caption)throw Error("The caption has not changed.");
  }
  if(action==="reschedule"){
    const date=String(input.date||""),d=new Date(date+"T12:00:00Z");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date||![1,4].includes(d.getUTCDay())||date===job.date)throw Error("Choose a different Monday or Thursday fresh slot.");
    if(allJobs.some(j=>j.id!==job.id&&j.date===date&&j.status!=="cancelled"))throw Error("That slot already has another publishing request.");
    desired.date=date;desired.dueAt=new Date(date+"T18:00:00+02:00").toISOString();
    if(Date.parse(desired.dueAt)<cutoff)throw Error("The new slot is too close to processing.");
  }
  return {schema:1,jobId:job.id,manifestId:job.manifestId,action,base:jobBase(job),desired,requestedAt:new Date(now).toISOString(),earliestProcessingAt:new Date(run).toISOString(),status:"requested"};
}
async function listChanges(token){
  await assertIdentity(token);
  const files=await find(token,"name contains "+literal(CHANGE_PREFIX));
  return Promise.all(files.filter(f=>f.name?.startsWith(CHANGE_PREFIX)&&f.mimeType==="application/json").map(async f=>{secure(f);return {...await api(token,DRIVE+"/files/"+encodeURIComponent(f.id)+"?alt=media"),changeFileId:f.id};}));
}
async function requestChange(token,job,action,input){
  if(input?.confirmed!==true)throw Error("Confirm the exact change before submitting.");
  await assertIdentity(token);
  const jobs=await list(token),current=jobs.find(j=>j.manifestId===job.manifestId);
  if(!current||JSON.stringify(jobBase(current))!==JSON.stringify(jobBase(job)))throw Error("The post has changed since your last refresh. Refresh and try again.");
  const active=await listChanges(token);
  if(active.some(r=>r.jobId===job.id&&!["applied","rejected"].includes(r.status)))throw Error("There is already an unresolved change request for this post.");
  const change={...makeChange(current,action,input,jobs),id:crypto.randomUUID(),ownerConfirmed:true};
  const file=await upload(token,CHANGE_PREFIX+change.jobId+" "+change.id+".json","application/json",new Blob([JSON.stringify(change)],{type:"application/json"}));
  return {...change,changeFileId:file.id};
}
root.AllyPublishingIntake={validate,authorize,assertIdentity,list,save,storeTrialMaster,sessionToken,forgetAuthorization,EMAIL,makeChange,nextProcessingTime,listChanges,requestChange};
})(typeof window!=="undefined"?window:globalThis);