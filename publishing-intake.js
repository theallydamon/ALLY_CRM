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
  if(!file||!(/\.mp4$/i.test(file.name))||!file.size||file.size>100000000)throw Error("Choose a clean MP4 up to 100 MB.");
  if(!input.confirmed)throw Error("Confirm you own or have rights to this video on all four platforms.");
  const fullCaption=caption+"\n-\n-\n-\n-\n-\n-\n"+title+(kind==="regular"?" (rep)":"");
  const dueAt=new Date(date+"T18:00:00+02:00").toISOString();
  if(Date.parse(dueAt)<=Date.now())throw Error("Choose a future publishing slot.");
  return {title,caption:fullCaption,date,kind,originalUrl:kind==="regular"?originalUrl:"",skitId:String(input.skitId||""),dueAt};
}
let sessionAuthorization=null;
function sessionToken(){return sessionAuthorization&&Date.now()<sessionAuthorization.expiresAt?sessionAuthorization.token:null;}
function forgetAuthorization(){sessionAuthorization=null;}
function authorize(clientId){
  const remembered=sessionToken();if(remembered)return Promise.resolve(remembered);
  if(!root.google?.accounts?.oauth2)throw Error("Google authorization is not loaded. Refresh and try again.");
  return new Promise((resolve,reject)=>{
    const client=root.google.accounts.oauth2.initTokenClient({client_id:clientId,scope:SCOPE,include_granted_scopes:false,
      login_hint:EMAIL,callback:r=>{if(r?.access_token&&root.google.accounts.oauth2.hasGrantedAllScopes(r,SCOPE)){const seconds=Number(r.expires_in||0);sessionAuthorization={token:r.access_token,expiresAt:Date.now()+Math.max(0,seconds-60)*1000};resolve(r.access_token);}else reject(Error("Drive upload access was not granted."));},
      error_callback:()=>reject(Error("Google authorization was cancelled or blocked."))});
    client.requestAccessToken({prompt:""});
  });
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
async function save(token,input,file,onProgress=()=>{}){
  const arrangement=validate(input,file);
  await assertIdentity(token);
  onProgress("Checking existing requests…");
  const existing=await list(token);
  if(existing.some(j=>j.date===arrangement.date&&j.status!=="cancelled"))throw Error("A publishing request already exists on this date. Check its status before retrying.");
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");
  if(existing.some(j=>j.sha256===sha256&&!(["cancelled","published"].includes(j.status))))throw Error("This exact video already has a publishing request. Check its status.");
  const name="Ally Publishing Master "+sha256+".mp4";
  onProgress("Uploading private master…");
  const matches=await find(token,"name = "+literal(name));
  if(matches.length>1)throw Error("Multiple matching masters found. Check Drive before retrying.");
  const master=matches.length?secure(matches[0]):await upload(token,name,"video/mp4",file);
  if(Number(master.size)!==file.size||master.sha256Checksum!==sha256)throw Error("Master checksum or size did not match. No publishing request created.");
  const job={schema:1,id:"main-"+arrangement.date+"-"+sha256.slice(0,16),...arrangement,sha256,bytes:file.size,driveFileId:master.id,
    createdAt:new Date().toISOString(),status:"awaiting_review",platforms:Object.fromEntries(platforms.map(p=>[p,{status:p==="facebook"?"native_pending":"pending",postId:null}]))};
  onProgress("Saving publishing request…");
  const manifest=await upload(token,PREFIX+job.id+".json","application/json",new Blob([JSON.stringify(job)],{type:"application/json"}));
  return {...job,manifestId:manifest.id};
}
root.AllyPublishingIntake={validate,authorize,assertIdentity,list,save,sessionToken,forgetAuthorization,EMAIL};
})(typeof window!=="undefined"?window:globalThis);