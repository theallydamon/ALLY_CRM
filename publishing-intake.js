/* Private publishing intake. No platform API keys or public media URLs. */
(function(root){
"use strict";
const EMAIL="theallydamon@gmail.com";
const DRIVE="https://www.googleapis.com/drive/v3";
const UPLOAD="https://www.googleapis.com/upload/drive/v3";
const SCOPE="https://www.googleapis.com/auth/drive.file";
const PREFIX="Ally Publishing Job ";
const TRIAL_PREFIX="Ally Trial Reel Intake ";
const TRIAL_DRAFT_PREFIX="Ally Trial Reel Held Draft ";
const platforms=["instagram","tiktok","youtube","facebook"];
const localDate=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Johannesburg",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
// Instagram Posts uses the case-sensitive URL shortcode as Post ID, not the Graph media ID.
const captionSeparator="\n-\n-\n-\n-\n-\n-\n";
function originalPostId(url){
  try{
    const u=new URL(url);
    return u.protocol==="https:"&&["instagram.com","www.instagram.com"].includes(u.hostname)&&!u.username&&!u.password
      ? u.pathname.match(/^\/reel\/([A-Za-z0-9_-]{5,30})\/?$/)?.[1]||"" : "";
  }catch{return "";}
}
function indexOriginalCaptions(values){
  const [header=[],...rows]=values||[];
  const fields=["Platform","Post ID","Post URL","Caption clue"];
  if(!fields.every(field=>header.indexOf(field)>=0&&header.indexOf(field)===header.lastIndexOf(field)))throw Error("Instagram Posts caption columns are unavailable.");
  const [platform,id,url,caption]=fields.map(field=>header.indexOf(field));
  const index=new Map(),ambiguous=new Set();
  for(const row of rows){
    const key=row[id],body=row[caption];
    if(String(row[platform]||"").toLowerCase()!=="instagram"||typeof key!=="string"||originalPostId(row[url])!==key||typeof body!=="string"||!body.trim())continue;
    if(index.has(key)&&index.get(key)!==body)ambiguous.add(key);
    else index.set(key,body);
  }
  for(const key of ambiguous)index.delete(key);
  return index;
}
function originalCaptionDraft(index,url,title,kind){
  if(kind!=="regular"&&kind!=="trial")return "";
  const stored=index?.get(originalPostId(url));
  if(!stored)return "";
  // A registry row may already contain the full caption. Strip only its exact standard
  // footer for the main intake (which appends the current title and marker on save).
  const full=stored.match(/\r?\n(?:[ \t]*-[ \t]*\r?\n){6}[^\r\n]+[ \t]*(?:\r?\n)?$/);
  if(kind==="regular"){const body=full?stored.slice(0,full.index):stored;return body.trim()?body:"";}
  if(full)return stored;
  return title?stored.replace(/\r?\n+$/,"")+captionSeparator+title:"";
}
// Null means untouched. An explicitly cleared draft is also a manual edit.
function captionDraftValue(edited,suggestion){return edited===null?suggestion:edited;}
function captionLookupMessage(edited,suggestion,status){
  if(edited!==null)return "Your caption edits are retained. Review them if the original changes.";
  if(suggestion)return status==="unavailable"?"Original caption loaded from the last successful registry read.":"Original caption loaded from Instagram Posts.";
  if(status==="loading")return "Looking up the original caption…";
  if(status==="ready")return "No unambiguous caption found for this original Instagram post. Enter the caption manually.";
  return "Instagram Posts is unavailable. Enter the caption manually or reconnect the registry.";
}
function calendarSourcesPath(){
  const query=new URLSearchParams({valueRenderOption:"UNFORMATTED_VALUE"});
  query.append("ranges","'Cross-platform Posts'!A:K");
  query.append("ranges","'Instagram Posts'!A:E");
  return "values:batchGet?"+query.toString();
}
// Footage is a separate concern from platform scheduling. Never match a video by
// its title or date alone, and never revive a cancelled trial to recover its master.
const REPOST_FOOTAGE_PREFIX="Ally Repost Footage ";
function validDriveFileId(id){return typeof id==="string"&&/^[A-Za-z0-9_-]{10,200}$/.test(id);}
function repostIdentity(slot){
  const originalPostIdValue=originalPostId(slot?.url);
  return slot?.kind==="Regular repost"&&originalPostIdValue&&(!slot.code||slot.code===originalPostIdValue)
    ? {originalPostId:originalPostIdValue,date:String(slot.date||"")} : null;
}
function footageSource(driveFileId,sha256,bytes){
  return validDriveFileId(driveFileId)&&typeof sha256==="string"&&/^[a-f0-9]{64}$/.test(sha256)&&Number.isSafeInteger(bytes)&&bytes>0
    ? {driveFileId,sha256,bytes}:null;
}
function uniqueFootage(candidates){
  const unique=new Map(candidates.filter(Boolean).map(v=>[v.driveFileId+"|"+v.sha256+"|"+v.bytes,v]));
  return unique.size===1?{status:"found",source:[...unique.values()][0]}:unique.size>1?{status:"ambiguous",source:null}:{status:"missing",source:null};
}
function validRepostFootage(record,slot){
  const key=repostIdentity(slot);
  return key&&record?.schema===1&&record.kind==="repost_footage"&&record.originalPostId===key.originalPostId&&record.date===key.date
    ? footageSource(record.driveFileId,record.sha256,record.bytes):null;
}
function resolveRepostFootage(slot,{mainJobs=[],trialJobs=[],trialItems=[],trialRequests=[],reference=null}={}){
  const key=repostIdentity(slot);
  if(!key)return {status:"missing",source:null};
  const same=url=>originalPostId(url)===key.originalPostId;
  const mainSource=j=>footageSource(j.driveFileId,j.sha256,j.bytes);
  const matching=mainJobs.filter(j=>j.kind==="regular"&&same(j.originalUrl));
  // A manifest for the exact slot is authoritative, not another post on that date.
  const exact=matching.filter(j=>j.date===key.date&&j.status!=="cancelled"&&j.manifestId);
  const explicit=validRepostFootage(reference,slot);
  const specific=uniqueFootage([...exact.map(mainSource),explicit]);
  if(specific.status!=="missing")return specific;
  const canonical=(id,media)=>typeof media==="string"&&/^\d{5,30}$/.test(media)&&id==="trial-"+media;
  return uniqueFootage([
    ...matching.filter(j=>j.manifestId).map(mainSource),
    ...trialJobs.filter(j=>canonical(j.id,j.originalMediaId)&&same(j.originalUrl)).map(j=>footageSource(j.driveFileId,j.sourceSha256,j.bytes)),
    ...trialItems.filter(j=>canonical(j.publishingJobId,j.originalMediaId)&&same(j.originalUrl)).map(j=>footageSource(j.sourceVideo?.fileId,j.sourceVideo?.sha256,j.sourceVideo?.bytes)),
    ...trialRequests.filter(j=>j.status!=="held"&&j.manifestId&&canonical(j.job_id,j.original_media_id)&&same(j.original_url)).map(j=>footageSource(j.drive_file_id,j.source_sha256,j.bytes))
  ]);
}
function driveVideoId(value){
  if(validDriveFileId(value))return value;
  try{const u=new URL(value);return u.origin==="https://drive.google.com"&&!u.username&&!u.password
    ? u.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]{10,200})\/(?:view|preview)\/?$/)?.[1]||"":"";}catch{return "";}
}
function repostReferenceName(slot){
  const key=repostIdentity(slot);
  if(!key||!/^\d{4}-\d{2}-\d{2}$/.test(key.date))throw Error("Choose a valid Hit Repost calendar slot.");
  return REPOST_FOOTAGE_PREFIX+key.date+"-"+key.originalPostId+".json";
}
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
  // Monday/Thursday is the automatic cadence, not a restriction on owner-submitted fresh uploads.
  // The independent Trial Reel queue may share this date/time; main jobs still reserve one slot per date.
  if(kind==="regular"&&d.getUTCDay()!==6)throw Error("Regular hit reposts go out on Saturdays.");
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
let intakeEvidence={};
function intakeHealth(){return {...intakeEvidence,valid:!!sessionToken()};}
let persistentNeedsRefresh=false,persistentConnect=null;
function ownerSignedIn(){return root.firebase?.auth?.().currentUser?.email?.toLowerCase()===EMAIL;}
function temporaryToken(){return sessionAuthorization&&Date.now()<sessionAuthorization.expiresAt?sessionAuthorization.token:null;}
function sessionToken(){if(root.TaskFiles&&!ownerSignedIn())return null;return temporaryToken()||(!persistentNeedsRefresh&&ownerSignedIn()?root.TaskFiles?.token(EMAIL):null)||null;}
function invalidateToken(token){if(ownerSignedIn()&&root.TaskFiles?.token(EMAIL)===token){root.TaskFiles.invalidate(EMAIL,token);persistentNeedsRefresh=true;}if(temporaryToken()===token)forgetAuthorization();}
async function authorize(clientId){
  const remembered=sessionToken();if(remembered)return remembered;
  // Existing encrypted, account-bound Drive credential; no new scopes or stored browser refresh token.
  if(root.TaskFiles){
    if(!ownerSignedIn())throw Error("Sign in with the personal creator account.");
    if(persistentNeedsRefresh){await root.TaskFiles.restore(EMAIL,true);persistentNeedsRefresh=false;}
    try{return await root.TaskFiles.ensure(EMAIL);}catch{throw Error("Connect Drive below once, then retry. If persistent access is unavailable, use a temporary session.");}
  }
  return authorizeTemporary(clientId);
}
async function connect(clientId){
  if(!root.TaskFiles)return authorizeTemporary(clientId);
  if(!ownerSignedIn())throw Error("Sign in with the personal creator account.");
  if(persistentNeedsRefresh){await root.TaskFiles.restore(EMAIL,true);persistentNeedsRefresh=false;}
  if(sessionToken()||root.TaskFiles.connected(EMAIL)||root.TaskFiles.isRestoring(EMAIL))return authorize(clientId);
  if(persistentConnect)return persistentConnect;
  const promise=root.TaskFiles.connect(EMAIL,clientId).then(()=>authorize(clientId)).finally(()=>{if(persistentConnect===promise)persistentConnect=null;});
  persistentConnect=promise;return promise;
}
function forgetAuthorization(){
  sessionAuthorization=null;
  intakeEvidence={...intakeEvidence,disconnected:true};
  if(pendingAuthorization)pendingAuthorization.finish(Error("Google authorization was cleared. Reconnect and try again."));
}
function authorizeTemporary(clientId){
  const remembered=temporaryToken();if(remembered)return Promise.resolve(remembered);
  if(root.TaskFiles&&!ownerSignedIn())return Promise.reject(Error("Sign in with the personal creator account."));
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
  let response;try{response=await fetch(url,{...options,headers:{Authorization:"Bearer "+token,...options.headers}});}catch(e){intakeEvidence={...intakeEvidence,error:{status:0}};throw e;}
  if(!response.ok){intakeEvidence={...intakeEvidence,error:{status:response.status}};if(response.status===401)invalidateToken(token);throw Error("Google Drive request failed ("+response.status+"). Reconnect or check the intake before retrying.");}
  return response.json();
}
async function assertIdentity(token){
  const result=await api(token,DRIVE+"/about?fields=user(emailAddress)");
  if(result.user?.emailAddress?.toLowerCase()!==EMAIL){intakeEvidence={error:{status:403}};invalidateToken(token);forgetAuthorization();throw Error("Connect the personal creator Google account, not the work account.");}
  intakeEvidence={...intakeEvidence,authenticatedAt:Date.now(),error:null,disconnected:false};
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
  const rows=await Promise.all(files.filter(f=>f.name?.startsWith(PREFIX)&&f.mimeType==="application/json").map(async f=>{
    secure(f);
    const job=await api(token,DRIVE+"/files/"+encodeURIComponent(f.id)+"?alt=media");
    return {...job,manifestId:f.id};
  }));
  intakeEvidence={...intakeEvidence,last:Date.now(),error:null};return rows;
}
// Main publishing manifests are the source of truth; calendar dates are not evidence.
function freshJobState(job, now=Date.now()){
  const due=Date.parse(job.dueAt);
  const valid=job.schema===1&&!!job.id&&!!job.manifestId&&!!job.skitId;
  const rows=platforms.map(p=>job.platforms?.[p]||{});
  const posted=rows.filter(p=>["published","posted"].includes(p.status)&&p.postId).length;
  const queued=rows.filter(p=>p.status==="scheduled"&&p.postId&&Number.isFinite(due)&&Date.parse(p.dueAt)===due).length;
  const cancelled=valid&&job.status==="cancelled"&&rows.every(p=>p.status==="cancelled");
  if(!valid)return {state:"unverified",posted,queued,warning:"Publishing manifest identity unverified"};
  if(cancelled)return {state:"cancelled",posted,queued,warning:"Scheduling cancelled"};
  if(posted===platforms.length&&["published","posted"].includes(job.status))
    return {state:"posted",posted,queued,warning:""};
  if(!job.schedulingHold&&job.status!=="cancelled"&&posted+queued===platforms.length&&queued>0&&(posted>0||job.status==="scheduled"))
    return {state:"scheduled",posted,queued,warning:posted?"Publishing incomplete · "+posted+"/4 posted":now>=due+15*60000?"Past due · verify publication":""};
  const failure=["failed","missed"].includes(job.status)?(job.status==="failed"?"Failed · ":"Missed · "):"";
  return {state:"incomplete",posted,queued,warning:failure+(posted?"Publishing incomplete · "+posted+"/4 posted":queued?"Scheduling incomplete · "+queued+"/4 confirmed":"Awaiting publishing confirmation")+(job.schedulingHold?" · on hold":"")};
}
// Only exact permanent skit IDs qualify. Reposts and Instagram-only trials never advance the original.
function reconcileFreshContent(data,jobs,now=Date.now(),changes=[]){
  if(!data?.content||!Array.isArray(jobs))return {data,issues:[],warnings:{},matched:0};
  const items=data.content.items||[], byId=new Map(), issues=[], warnings=Object.create(null);
  const ids=new Map();
  for(const item of items)ids.set(item.id,(ids.get(item.id)||0)+1);
  for(const job of jobs){
    if(job?.kind!=="fresh")continue;
    if(!job.skitId||!ids.has(job.skitId)){issues.push({title:job.title||job.id,reason:"No matching permanent Content ID"});continue;}
    if(!byId.has(job.skitId))byId.set(job.skitId,[]);
    byId.get(job.skitId).push(job);
  }
  let matched=0, changed=false, lastPosted=data.content.lastPosted;
  const next=items.map(item=>{
    const warn=reason=>{warnings[item.id]=warnings[item.id]?warnings[item.id]+" · "+reason:reason;};
    const group=byId.get(item.id)||[];
    // An old, fully cancelled job does not conflict with a later replacement.
    const active=group.filter(j=>freshJobState(j,now).state!=="cancelled");
    if(ids.get(item.id)!==1||active.length>1){warn("Ambiguous publishing identity · review existing jobs");return item;}
    if(!group.length){
      // Historical Posted records predate manifests; flag missing evidence only for tracked jobs.
      if(item.status==="Scheduled"||item.publishingJobId)warn("No matching verified fresh manifest · status not changed");
      return item;
    }
    matched++;
    const job=active[0]||group.find(j=>j.id===item.publishingJobId)||group[0], evidence=freshJobState(job,now);
    if(evidence.warning)warn(evidence.warning);
    if(evidence.state==="unverified")return item;
    if(evidence.state!=="posted"&&hasUnresolvedChange(job,changes))warn("Publishing change awaiting verification");
    if(item.scheduledFor&&job.date&&String(item.scheduledFor).slice(0,10)!==job.date)
      warn("Calendar date differs from publishing job; dates preserved");
    let status=item.status, publishingJobId=item.publishingJobId, postedAt=item.postedAt;
    if(evidence.state==="posted"){
      status="Posted";publishingJobId=job.id;
      if(!postedAt&&/^\d{4}-\d{2}-\d{2}$/.test(job.date))postedAt=job.date;
      if(postedAt&&(!lastPosted||postedAt>lastPosted))lastPosted=postedAt;
    }else if(evidence.state==="scheduled"){
      // Never erase a previously verified publication on contradictory evidence.
      if(item.status==="Posted"&&item.publishingJobId){warn("Previously verified publication conflicts with current job · review");return item;}
      status="Scheduled";publishingJobId=job.id;
    }else if(evidence.state==="cancelled"){
      if(item.status==="Posted"){warn("Cancelled job conflicts with existing Posted history · review");return item;}
      if(["Scheduled","Ready to Post"].includes(item.status))status="Ready to Post";
    }else if(item.status==="Scheduled"||item.status==="Posted"||item.status==="Ready to Post"){
      if(item.status==="Posted"&&item.publishingJobId){warn("Previously verified publication conflicts with current job · review");return item;}
      // A previously confirmed schedule may be partly published or have a late
      // publication failure. Keep Scheduled, never claim Posted until 4/4.
      const publicationStarted=evidence.posted>0||Date.parse(job.dueAt)<=now;
      status=item.status==="Scheduled"&&item.publishingJobId===job.id&&publicationStarted?"Scheduled":"Ready to Post";
    }else warn("Publishing request linked to an unfinished stage · review");
    if(status===item.status&&publishingJobId===item.publishingJobId&&postedAt===item.postedAt)return item;
    changed=true;
    return {...item,status,...(publishingJobId?{publishingJobId}:{}),...(postedAt?{postedAt}:{})};
  });
  return {data:changed||lastPosted!==data.content.lastPosted?{...data,content:{...data.content,items:next,...(lastPosted!==undefined?{lastPosted}:{})}}:data,issues:[...issues,...items.filter(i=>warnings[i.id]).map(i=>({id:i.id,title:i.title,reason:warnings[i.id]}))],warnings,matched};
}
async function verifyRepostMaster(token,source){
  const id=driveVideoId(typeof source==="string"?source:source?.driveFileId);
  if(!id)throw Error("Enter the existing private Google Drive video link or file ID.");
  const file=secure(await api(token,DRIVE+"/files/"+encodeURIComponent(id)+"?fields="+encodeURIComponent(fields+",trashed")));
  const verified=footageSource(file.id,file.sha256Checksum,Number(file.size));
  if(file.id!==id||file.trashed!==false||file.mimeType!=="video/mp4"||!verified)throw Error("The existing file is not a verified private MP4.");
  if(typeof source!=="string"&&(!source||source.sha256!==verified.sha256||source.bytes!==verified.bytes))throw Error("The existing master checksum or size no longer matches. Review the video before linking.");
  return verified;
}
async function listRepostReference(token,slot){
  await assertIdentity(token);
  const name=repostReferenceName(slot),files=await find(token,"name = "+literal(name));
  if(!files.length)return null;
  if(files.length!==1)throw Error("Multiple private footage links exist for this slot. Review them before linking.");
  const file=secure(files[0]);
  if(file.name!==name||file.mimeType!=="application/json")throw Error("Unexpected private footage record.");
  const record=await api(token,DRIVE+"/files/"+encodeURIComponent(file.id)+"?alt=media");
  const source=validRepostFootage(record,slot);
  if(!source)throw Error("The private footage record does not match this original post and date.");
  await verifyRepostMaster(token,source);
  return record;
}
let linkingRepost=false;
async function linkRepostFootage(token,slot,source,confirmed){
  if(confirmed!==true)throw Error("Confirm that this is the exact existing video for this repost.");
  if(linkingRepost)throw Error("A private footage link is already being saved.");
  linkingRepost=true;
  const run=async()=>{
    const name=repostReferenceName(slot),identity=repostIdentity(slot);
    const existing=await listRepostReference(token,slot);
    const verified=await verifyRepostMaster(token,source);
    if(existing){
      if(existing.driveFileId===verified.driveFileId&&existing.sha256===verified.sha256&&existing.bytes===verified.bytes)return existing;
      throw Error("This repost already has a different verified video link. Review it instead of replacing it.");
    }
    const record={schema:1,kind:"repost_footage",...identity,...verified};
    await upload(token,name,"application/json",new Blob([JSON.stringify(record)],{type:"application/json"}));
    return record;
  };
  try{
    if(root.navigator?.locks?.request)return await root.navigator.locks.request("ally-repost-footage-"+repostReferenceName(slot),{ifAvailable:true},lock=>{if(!lock)throw Error("Another tab is linking this footage.");return run();});
    return await run();
  }finally{linkingRepost=false;}
}
async function upload(token,name,mime,blob,replaceId=null){
  const boundary="ally_"+crypto.randomUUID().replace(/-/g,"");
  const body=new Blob(["--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",
    JSON.stringify({name,mimeType:mime}),"\r\n--"+boundary+"\r\nContent-Type: "+mime+"\r\n\r\n",blob,"\r\n--"+boundary+"--\r\n"],
    {type:"multipart/related; boundary="+boundary});
  const created=await api(token,UPLOAD+"/files"+(replaceId?"/"+encodeURIComponent(replaceId):"")+"?uploadType=multipart&fields="+encodeURIComponent(fields),{method:replaceId?"PATCH":"POST",body,headers:{"Content-Type":body.type}});
  return secure(created);
}
// Large trial videos use Drive's resumable upload path; only the master upload
// changes transport. Manifest uploads and the existing four-platform path are unchanged.
async function uploadTrialVideo(token,name,file,onProgress){
  if(file.size<=5000000)return upload(token,name,"video/mp4",file);
  const start=await fetch(UPLOAD+"/files?uploadType=resumable&fields="+encodeURIComponent(fields),{
    method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","X-Upload-Content-Type":"video/mp4","X-Upload-Content-Length":String(file.size)},
    body:JSON.stringify({name,mimeType:"video/mp4"})});
  if(!start.ok){if(start.status===401)invalidateToken(token);throw Error("Private Drive upload could not start ("+start.status+").");}
  const session=new URL(start.headers.get("Location")||"");
  if(session.origin!=="https://www.googleapis.com"||!session.pathname.startsWith("/upload/drive/v3/files")||session.username||session.password)throw Error("Drive returned an invalid upload session.");
  const chunkSize=8*1024*1024;
  let offset=0,recoveries=0;
  const put=(range,body)=>fetch(session.href,{method:"PUT",headers:{Authorization:"Bearer "+token,"Content-Type":"video/mp4","Content-Range":range},body,redirect:"error"});
  while(offset<file.size){
    const end=Math.min(offset+chunkSize,file.size);
    let response;
    try{response=await put("bytes "+offset+"-"+(end-1)+"/"+file.size,file.slice(offset,end,"video/mp4"));}catch{}
    if(!response||response.status>=500){
      if(++recoveries>2)throw Error("Private video upload interrupted. Check Drive before retrying.");
      // Resume only from Drive's acknowledged byte offset, never guess or replay blindly.
      response=await put("bytes */"+file.size,new Blob([]));
    }
    if(response.ok)return secure(await response.json());
    if(response.status!==308){if(response.status===401)invalidateToken(token);throw Error("Private video upload stopped ("+response.status+"). Check Drive before retrying.");}
    const range=response.headers.get("Range"),match=range?.match(/^bytes=0-(\d+)$/);
    const next=match?Number(match[1])+1:0;
    if(!Number.isSafeInteger(next)||next<offset||next>end||next>=file.size)throw Error("Drive returned an unexpected upload offset. Check Drive before retrying.");
    if(next===offset&&++recoveries>2)throw Error("Drive did not acknowledge upload progress. Check Drive before retrying.");
    offset=next;onProgress("Uploading private master… "+Math.floor(offset/file.size*100)+"%");
  }
  throw Error("Private video upload could not be verified.");
}
// Common private master storage, with the same ownership and checksum verification.
async function storeMaster(token,file,sha256,onProgress,trial=false){
  const name="Ally Publishing Master "+sha256+".mp4";
  onProgress("Uploading private master…");
  const matches=await find(token,"name = "+literal(name));
  if(matches.length>1)throw Error("Multiple matching masters found. Check Drive before retrying.");
  const master=matches.length?secure(matches[0]):trial?await uploadTrialVideo(token,name,file,onProgress):await upload(token,name,"video/mp4",file);
  if(Number(master.size)!==file.size||master.sha256Checksum!==sha256)throw Error("Master checksum or size did not match. No publishing request created.");
  return master;
}
async function masterChecksum(file){
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");
}
// Trial master storage never writes a four-platform publishing manifest.
async function storeTrialMaster(token,file,onProgress=()=>{}){
  if(!file||!(/\.mp4$/i.test(file.name))||!Number.isSafeInteger(file.size)||file.size<1||file.size>300000000||(file.type&&file.type!=="video/mp4"))throw Error("Choose a nonempty MP4 master up to 300 MB.");
  await assertIdentity(token);
  const sha256=await masterChecksum(file);
  const master=await storeMaster(token,file,sha256,onProgress,true);
  return {driveFileId:master.id,sourceSha256:sha256,bytes:file.size};
}
async function save(token,input,file,onProgress=()=>{},reuseSource=null){
  if(reuseSource&&input.kind!=="regular")throw Error("Existing repost footage can only be reused for a Hit Repost.");
  const arrangement=validate(input,reuseSource?{name:"existing.mp4",size:reuseSource.bytes}:file);
  await assertIdentity(token);
  onProgress("Checking existing requests…");
  const existing=await list(token);
  if(arrangement.kind==="fresh"&&existing.some(j=>j.kind==="fresh"&&j.skitId===arrangement.skitId&&freshJobState(j).state!=="cancelled"))throw Error("This script already has a publishing request. Check its existing job before retrying.");
  if(existing.some(j=>j.date===arrangement.date&&j.status!=="cancelled"))throw Error("A publishing request already exists on this date. Check its status before retrying.");
  const sha256=reuseSource?reuseSource.sha256:await masterChecksum(file);
  if(existing.some(j=>j.sha256===sha256&&!(["cancelled","published"].includes(j.status))))throw Error("This exact video already has a publishing request. Check its status.");
  const master=reuseSource?await verifyRepostMaster(token,reuseSource):await storeMaster(token,file,sha256,onProgress);
  const job={schema:1,id:"main-"+arrangement.date+"-"+sha256.slice(0,16),...arrangement,sha256,bytes:reuseSource?reuseSource.bytes:file.size,driveFileId:reuseSource?master.driveFileId:master.id,
    createdAt:new Date().toISOString(),status:"awaiting_review",platforms:Object.fromEntries(platforms.map(p=>[p,{status:p==="facebook"?"native_pending":"pending",postId:null}]))};
  onProgress("Saving publishing request…");
  const manifest=await upload(token,PREFIX+job.id+".json","application/json",new Blob([JSON.stringify(job)],{type:"application/json"}));
  return {...job,manifestId:manifest.id};
}
// Private, owner-only Trial Reel manifests. This API cannot stage or publish to Meta.
function trialManifestName(id,held=false){return (held?TRIAL_DRAFT_PREFIX:TRIAL_PREFIX)+id+".json";}
function validTrialManifest(job,name){
  if(!job||job.schema!==1||job.kind!=="instagram_trial"||typeof job.original_media_id!=="string"||!/^\d{5,30}$/.test(job.original_media_id)||
    job.job_id!=="trial-"+job.original_media_id||name!==trialManifestName(job.job_id,job.status==="held")||!/^https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]{5,30}\/$/.test(job.original_url)||
    !/^[a-f0-9]{64}$/.test(job.source_sha256)||! /^[\w-]{10,200}$/.test(job.drive_file_id)||!Number.isSafeInteger(job.bytes)||job.bytes<1||job.bytes>300000000||
    typeof job.title!=="string"||!job.title.trim()||job.title.length>240||typeof job.caption!=="string"||!job.caption.trim()||job.caption.length>2200||
    (job.skit_id!==null&&(typeof job.skit_id!=="string"||!job.skit_id.trim()||job.skit_id.length>200))||!Number.isFinite(Date.parse(job.scheduled_at))||new Date(job.scheduled_at).toISOString()!==job.scheduled_at||
    !Number.isFinite(Date.parse(job.created_at))||job.prior_trial_confirmed!==true||job.graduation_strategy!=="MANUAL"||job.automatic_follower_sharing!==false||
    !["held","pending","processing","registered","queued","posted","rejected","uncertain","missed","failed","cancelled"].includes(job.status))
    throw Error("A private Trial Reel intake record is invalid. Review it before creating another request.");
  return job;
}
async function listTrials(token){
  await assertIdentity(token);
  const files=await find(token,"(name contains "+literal(TRIAL_PREFIX)+" or name contains "+literal(TRIAL_DRAFT_PREFIX)+")");
  const rows=await Promise.all(files.filter(f=>f.name?.startsWith(TRIAL_PREFIX)||f.name?.startsWith(TRIAL_DRAFT_PREFIX)).map(async f=>{
    secure(f);
    if(f.mimeType!=="application/json")throw Error("Unexpected Trial Reel intake file. Review Drive before retrying.");
    const job=validTrialManifest(await api(token,DRIVE+"/files/"+encodeURIComponent(f.id)+"?alt=media"),f.name);
    return {...job,manifestId:f.id};
  }));
  for(let i=0;i<rows.length;i++)if(root.TrialReels.requestConflict(rows[i],rows.slice(0,i)))throw Error("Conflicting Trial Reel intake requests found. Review Drive and the publisher before retrying.");
  intakeEvidence={...intakeEvidence,last:Date.now(),error:null};return rows;
}
let trialSaving=false;
async function saveTrial(token,input,file,getContext,onProgress=()=>{}){
  if(trialSaving)throw Error("A Trial Reel intake is already running.");
  trialSaving=true;
  const run=async()=>{
    const T=root.TrialReels;
    const prepare=()=>{
      const c=getContext();
      if(!c||!Array.isArray(c.items)||!Array.isArray(c.scripts))throw Error("The private calendar context is unavailable.");
      return T.prepareDirectUpload(c.slot,input,file,c.scripts,c.items,c.jobs||[]);
    };
    const arrangement=prepare();
    await assertIdentity(token);
    onProgress("Checking private Trial Reel requests…");
    const sha256=await masterChecksum(file);
    const initial={...arrangement,sourceSha256:sha256};
    const check=async(request)=>{
      const current=prepare();
      if(JSON.stringify(current)!==JSON.stringify(arrangement))throw Error("The calendar or script changed. Review the slot before retrying.");
      const existing=await listTrials(token);
      if(JSON.stringify(prepare())!==JSON.stringify(arrangement))throw Error("The calendar or script changed. Review the slot before retrying.");
      const c=getContext();
      if(T.requestConflict(request,[...c.items,...(c.jobs||[]),...existing]))throw Error("This original, video, script or slot already has a Trial Reel request. Review it before retrying.");
    };
    await check(initial);
    const master=await storeMaster(token,file,sha256,onProgress,true);
    if(master.mimeType!=="video/mp4")throw Error("Drive could not verify the private MP4 master.");
    await check({...initial,driveFileId:master.id});
    const finalContext=getContext(),held=!finalContext.publisherFresh||!Array.isArray(finalContext.jobs);
    const job={schema:1,kind:"instagram_trial",job_id:"trial-"+arrangement.originalMediaId,
      original_media_id:arrangement.originalMediaId,original_url:arrangement.originalUrl,
      source_sha256:sha256,title:arrangement.title,caption:arrangement.caption,scheduled_at:arrangement.scheduledAt,
      skit_id:arrangement.skitId,drive_file_id:master.id,prior_trial_confirmed:true,bytes:file.size,
      graduation_strategy:"MANUAL",automatic_follower_sharing:false,status:held?"held":"pending",created_at:new Date().toISOString()};
    const name=trialManifestName(job.job_id,held);validTrialManifest(job,name);
    // Recheck after uploading; a duplicate filename is not a safe idempotency primitive.
    onProgress(held?"Saving private held draft…":"Saving private Trial Reel request…");
    let manifest;
    try{manifest=await upload(token,name,"application/json",new Blob([JSON.stringify(job)],{type:"application/json"}));}
    catch(e){throw Error("Trial Reel request could not be confirmed. Refresh Drive and check the publisher before retrying; do not submit again blindly.");}
    return {...job,manifestId:manifest.id};
  };
  try{
    if(root.navigator?.locks?.request)return await root.navigator.locks.request("ally-trial-intake",{ifAvailable:true},lock=>{
      if(!lock)throw Error("A Trial Reel intake is already running in another tab.");return run();
    });
    return await run();
  }finally{trialSaving=false;}
}
// A held draft cannot be discovered by the existing publishing consumer. Release
// only after a fresh publisher check, a current eligible plan and duplicate checks.
async function releaseTrialDraft(token,draft,getContext){
  if(trialSaving)throw Error("A Trial Reel intake is already running.");
  trialSaving=true;
  const run=async()=>{
    const T=root.TrialReels;
    if(draft?.status!=="held"||!validDriveFileId(draft.manifestId))throw Error("Refresh the private held draft first.");
    await assertIdentity(token);
    const current=await listTrials(token),saved=current.find(j=>j.manifestId===draft.manifestId);
    if(!saved||saved.status!=="held"||saved.job_id!==draft.job_id||saved.source_sha256!==draft.source_sha256)throw Error("The held draft changed. Refresh before releasing it.");
    const check=()=>{
      const c=getContext();
      if(!c?.publisherFresh||!Array.isArray(c.jobs))throw Error("Refresh the private publisher status before releasing this draft.");
      const prepared=T.prepareDirectUpload(c.slot,{originalMediaId:saved.original_media_id,skitId:saved.skit_id,caption:saved.caption,confirmed:saved.prior_trial_confirmed},{name:"master.mp4",size:saved.bytes,type:"video/mp4"},c.scripts,c.items,c.jobs);
      if(prepared.originalUrl!==saved.original_url||prepared.scheduledAt!==saved.scheduled_at||prepared.title!==saved.title)throw Error("The calendar or script changed. Review the held draft.");
      const conflict={...prepared,sourceSha256:saved.source_sha256,driveFileId:saved.drive_file_id};
      if(T.requestConflict(conflict,[...c.items,...c.jobs,...current.filter(j=>j.manifestId!==saved.manifestId)]))throw Error("An existing Trial Reel conflicts with this draft. Do not release it.");
    };
    check();
    const master=secure(await api(token,DRIVE+"/files/"+encodeURIComponent(saved.drive_file_id)+"?fields="+encodeURIComponent(fields+",trashed")));
    if(master.id!==saved.drive_file_id||master.trashed!==false||master.mimeType!=="video/mp4"||master.sha256Checksum!==saved.source_sha256||Number(master.size)!==saved.bytes)throw Error("The retained private MP4 could not be verified.");
    // Re-read the private manifests after metadata verification and before changing
    // the same file's name and content. No second request or MP4 is uploaded.
    const latest=await listTrials(token);
    const target=latest.find(j=>j.manifestId===saved.manifestId);
    if(!target||JSON.stringify(target)!==JSON.stringify(saved)||T.requestConflict(saved,latest.filter(j=>j.manifestId!==saved.manifestId)))throw Error("The held draft or another request changed. Refresh first.");
    check();
    const {manifestId,...record}=saved;
    const job={...record,status:"pending"},name=trialManifestName(job.job_id);
    validTrialManifest(job,name);
    try{
      const updated=await upload(token,name,"application/json",new Blob([JSON.stringify(job)],{type:"application/json"}),manifestId);
      if(updated.id!==manifestId)throw Error("Unexpected manifest ID.");
    }catch{throw Error("Release could not be confirmed. Refresh private requests before retrying; do not create another request.");}
    return {...job,manifestId};
  };
  try{
    if(root.navigator?.locks?.request)return await root.navigator.locks.request("ally-trial-intake",{ifAvailable:true},lock=>{if(!lock)throw Error("A Trial Reel intake is already running in another tab.");return run();});
    return await run();
  }finally{trialSaving=false;}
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
function changeSupported(job,action){
  return job?.kind==="fresh"||job?.kind==="regular"&&job.changeCapabilities?.schema===1&&Array.isArray(job.changeCapabilities.actions)&&job.changeCapabilities.actions.includes(action);
}
function canChange(job,action,now=Date.now()){
  if(!["caption","reschedule","cancel"].includes(action)||!changeSupported(job,action))throw Error("This publishing workflow has not verified support for that change.");
  if(job.schema!==1||job.status!=="scheduled"||job.schedulingHold||!job.manifestId||!platforms.every(p=>job.platforms?.[p]?.status==="scheduled"&&job.platforms?.[p]?.postId&&Date.parse(job.platforms[p].dueAt)===Date.parse(job.dueAt)))throw Error("Only fully confirmed future posts can be changed here.");
  const run=nextProcessingTime(now),cutoff=run+4*3600000;
  if(!Number.isFinite(Date.parse(job.dueAt))||Date.parse(job.dueAt)<cutoff)throw Error("Too close to publication for a queued change. Contact Ally's publishing assistant or update the platforms directly.");
  return {run,cutoff};
}
function makeChange(job,action,input={},allJobs=[],now=Date.now()){
  const {run,cutoff}=canChange(job,action,now);
  const desired={};
  if(action==="caption"){
    let body=String(input.caption||"").trim();
    const title=String(job.title||"").trim(),suffix="\n-\n-\n-\n-\n-\n-\n"+title+(job.kind==="regular"?" (rep)":"");
    if(body.endsWith(suffix))body=body.slice(0,-suffix.length).trim();
    if(!body||body.length>1800)throw Error("Enter a caption (1,800 characters max).");
    desired.caption=body+suffix;
    if(desired.caption===job.caption)throw Error("The caption has not changed.");
  }
  if(action==="reschedule"){
    const date=String(input.date||""),d=new Date(date+"T12:00:00Z");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date||!(job.kind==="regular"?[6]:[1,4]).includes(d.getUTCDay())||date===job.date)throw Error(job.kind==="regular"?"Choose a different Saturday repost slot.":"Choose a different Monday or Thursday fresh slot.");
    if(allJobs.some(j=>j.id!==job.id&&j.date===date&&j.status!=="cancelled"))throw Error("That slot already has another publishing request.");
    desired.date=date;desired.dueAt=new Date(date+"T18:00:00+02:00").toISOString();
    if(Date.parse(desired.dueAt)<cutoff)throw Error("The new slot is too close to processing.");
  }
  return {schema:1,jobId:job.id,manifestId:job.manifestId,action,base:jobBase(job),desired,requestedAt:new Date(now).toISOString(),earliestProcessingAt:new Date(run).toISOString(),status:"requested"};
}
function changeOutcome(change,job){
  const status=String(change?.status||"unknown");
  if(status!=="applied")return {status,confirmed:false,label:status==="requested"?"Pending processing":status==="processing"?"Processing":status==="rejected"?"Rejected": ["blocked","uncertain","failed","partial"].includes(status)?"Needs review":status.replaceAll("_"," ")};
  const same=job&&job.id===change.jobId&&job.manifestId===change.manifestId&&job.sha256===change.base?.sha256&&job.skitId===change.base?.skitId&&platforms.every(p=>job.platforms?.[p]?.postId===change.base?.platformIds?.[p]&&!!job.platforms?.[p]?.postId);
  const scheduled=same&&job.status==="scheduled"&&platforms.every(p=>job.platforms[p].status==="scheduled"&&Date.parse(job.platforms[p].dueAt)===Date.parse(job.dueAt));
  const match=change.action==="cancel"?same&&job.status==="cancelled"&&platforms.every(p=>job.platforms[p].status==="cancelled"):
    change.action==="caption"?scheduled&&job.caption===change.desired?.caption&&job.date===change.base?.date&&Date.parse(job.dueAt)===Date.parse(change.base?.dueAt):
    change.action==="reschedule"?scheduled&&job.date===change.desired?.date&&Date.parse(job.dueAt)===Date.parse(change.desired?.dueAt)&&job.caption===change.base?.caption:false;
  return {status,confirmed:!!match,label:match?"Confirmed on all four platforms":"Applied reported · verification incomplete"};
}
function hasUnresolvedChange(job,changes){const rows=changes.filter(r=>r.jobId===job.id).sort((a,b)=>String(b.requestedAt).localeCompare(String(a.requestedAt)));if(rows.some(r=>!["applied","rejected"].includes(r.status)))return true;const latest=rows.find(r=>r.status==="applied");return !!latest&&!changeOutcome(latest,job).confirmed;}
function jobsForSlot(jobs,changes,date){
  return date?jobs.filter(j=>j.date===date||changes.some(c=>c.jobId===j.id&&c.base?.date===date)):jobs;
}
async function listChanges(token){
  await assertIdentity(token);
  const files=await find(token,"name contains "+literal(CHANGE_PREFIX));
  return Promise.all(files.filter(f=>f.name?.startsWith(CHANGE_PREFIX)&&f.mimeType==="application/json").map(async f=>{secure(f);return {...await api(token,DRIVE+"/files/"+encodeURIComponent(f.id)+"?alt=media"),changeFileId:f.id};}));
}
let changeSaving=false;
async function requestChange(token,job,action,input){
  if(input?.confirmed!==true)throw Error("Confirm the exact change before submitting.");
  if(changeSaving)throw Error("Another publishing change is being saved.");
  changeSaving=true;
  const run=async()=>{
    await assertIdentity(token);
    const jobs=await list(token),current=jobs.find(j=>j.manifestId===job.manifestId);
    if(!current||JSON.stringify(jobBase(current))!==JSON.stringify(jobBase(job)))throw Error("The post has changed since your last refresh. Refresh and try again.");
    const active=await listChanges(token);
    if(hasUnresolvedChange(current,active))throw Error("There is already an unresolved change request for this post.");
    const change={...makeChange(current,action,input,jobs),id:crypto.randomUUID(),ownerConfirmed:true};
    if(change.desired.date&&active.some(r=>r.jobId!==job.id&&!["applied","rejected"].includes(r.status)&&r.desired?.date===change.desired.date))throw Error("Another change request reserves the intended slot.");
    let file;try{file=await upload(token,CHANGE_PREFIX+change.jobId+" "+change.id+".json","application/json",new Blob([JSON.stringify(change)],{type:"application/json"}));}
    catch{throw Error("Change request not confirmed. Refresh Drive and inspect the existing request before retrying.");}
    return {...change,changeFileId:file.id};
  };
  try{if(root.navigator?.locks?.request)return await root.navigator.locks.request("ally-main-change",{ifAvailable:true},lock=>{if(!lock)throw Error("Another publishing change is being saved in another tab.");return run();});return await run();}finally{changeSaving=false;}
}
root.AllyPublishingIntake={freshJobState,reconcileFreshContent,repostIdentity,resolveRepostFootage,validRepostFootage,driveVideoId,validDriveFileId,listRepostReference,linkRepostFootage,repostReferenceName,originalPostId,indexOriginalCaptions,originalCaptionDraft,captionDraftValue,captionLookupMessage,calendarSourcesPath,validate,authorize,connect,authorizeTemporary,assertIdentity,list,save,storeTrialMaster,listTrials,saveTrial,releaseTrialDraft,trialManifestName,sessionToken,forgetAuthorization,intakeHealth,EMAIL,makeChange,canChange,changeSupported,changeOutcome,hasUnresolvedChange,jobsForSlot,nextProcessingTime,listChanges,requestChange};
})(typeof window!=="undefined"?window:globalThis);