/* Trial records reference existing scripts. They never change the production pipeline.
   Planning is deliberately separate from publishing; this module cannot send to Meta. */
(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.TrialReels=api;})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const metricNames=['views','reach','shares','saved','total_interactions','follows','likes','comments'];
  function text(value,label,max=500){if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Check '+label+'.');return value.trim();}
  function numericId(value,label){const id=text(value,label,40);if(!/^\d{5,30}$/.test(id))throw Error('Use the numeric '+label+'.');return id;}
  function driveId(value){let id=value;if(typeof value==='string'&&value.startsWith('https://')){const u=new URL(value);if(u.hostname!=='drive.google.com')throw Error('Use a Google Drive video link.');id=u.pathname.match(/^\/file\/d\/([\w-]+)\/(?:view|preview)$/)?.[1];}if(typeof id!=='string'||! /^[\w-]{10,200}$/.test(id))throw Error('Use a Google Drive video link or file ID.');return id;}
  function metrics(raw){if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Number.isFinite(Date.parse(raw.asOf)))throw Error('Results need a valid measurement time.');const out={asOf:new Date(raw.asOf).toISOString()};for(const name of metricNames){const n=raw[name];if(n===undefined||n===null||n===''){out[name]=null;continue;}if(typeof n!=='number'||!Number.isSafeInteger(n)||n<0)throw Error('Results must be nonnegative whole numbers.');out[name]=n;}return out;}
  function create(raw,scripts){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Choose a reel record.');
    const skitId=raw.skitId?text(raw.skitId,'linked script ID',200):null,script=skitId?scripts.find(s=>s.id===skitId):null;
    if(skitId&&!script)throw Error('The linked script was not found in Content.');
    const title=script?.title||text(raw.title,'video title',240);
    const originalPublishedAt=raw.originalPublishedAt?new Date(raw.originalPublishedAt).toISOString():null;
    const selectionReason=typeof raw.selectionReason==='string'?raw.selectionReason.slice(0,1000):'Oldest-first queue';
    const publishingJobId=raw.publishingJobId==='trial-'+raw.originalMediaId?raw.publishingJobId:null;
    const originalMediaId=numericId(raw.originalMediaId,'original reel ID');
    const originalUrl=new URL(raw.originalUrl);
    if(originalUrl.protocol!=='https:'||!['www.instagram.com','instagram.com'].includes(originalUrl.hostname)||!/^\/reels?\/[\w-]+\/?$/.test(originalUrl.pathname)||originalUrl.username||originalUrl.password)throw Error('Use the original Instagram reel link.');
    if(typeof raw.caption!=='string'||raw.caption.length>2200)throw Error('Caption must be 2,200 characters or fewer.');
    const fileId=driveId(raw.sourceVideo?.fileId);
    const video={fileId,name:text(raw.sourceVideo?.name||'Video.mp4','video name',240)};
    for(const key of ['bytes','width','height','fps','durationSeconds','videoBitrate']){const n=raw.sourceVideo?.[key];if(n!==undefined&&n!==null){if(typeof n!=='number'||!Number.isFinite(n)||n<=0)throw Error('Invalid video details.');video[key]=n;}}
    for(const key of ['sha256','md5']){const value=raw.sourceVideo?.[key];if(value){if(!new RegExp('^[a-f0-9]{'+(key==='sha256'?64:32)+'}$').test(value))throw Error('Invalid video checksum.');video[key]=value;}}
    return {id:'trial-'+originalMediaId,skitId,title,originalPublishedAt,selectionReason,publishingJobId,originalMediaId,originalUrl:originalUrl.href,caption:raw.caption,sourceVideo:video,priorTrial:['no','yes','unknown'].includes(raw.priorTrial)?raw.priorTrial:'unknown',status:'available',plannedAt:null,trialMediaId:null,trialUrl:null,postedAt:null,originalMetrics:raw.originalMetrics?metrics(raw.originalMetrics):null,trialMetrics:null,createdAt:new Date().toISOString()};
  }
  function importLibrary(existing,raw,scripts){
    if(!Array.isArray(raw)||raw.length>100)throw Error('Import a library of up to 100 reels.');
    const next=[...existing];
    for(const entry of raw){const item=create(entry,scripts),index=next.findIndex(r=>r.originalMediaId===item.originalMediaId||(item.skitId&&r.skitId===item.skitId));
      if(index<0)next.push(item);else{const previous=next[index];if(previous.originalMediaId!==item.originalMediaId||(previous.skitId&&item.skitId&&previous.skitId!==item.skitId))throw Error('That script or original reel is already linked to another trial record.');
        // Reimport may refresh file/caption/baseline, never reset a trial or its schedule.
        next[index]={...previous,title:item.title,skitId:item.skitId||previous.skitId,originalPublishedAt:item.originalPublishedAt||previous.originalPublishedAt||null,selectionReason:item.selectionReason,publishingJobId:item.publishingJobId||previous.publishingJobId||null,caption:item.caption,sourceVideo:item.sourceVideo,originalMetrics:item.originalMetrics||previous.originalMetrics};}
    }return next;
  }
  function eligibility(item){if(['missed','cancelled','failed'].includes(item.serverState)&&item.publishingJobId)return 'Use the verified publisher restoration workflow; do not create or queue another job.';if(item.serverState==='uncertain')return 'The publishing outcome needs review before this video can be scheduled again.';if(item.status==='scheduled'||['creating','uploading','processing','checking','publishing','verifying'].includes(item.serverState))return 'This video is queued for automatic publishing. Cancel its job before changing the plan.';if(item.status==='posted'||item.trialMediaId)return 'This skit has already been trialled.';if(item.priorTrial!=='no')return item.priorTrial==='yes'?'This skit was already trialled.':'Confirm that this skit has never been trialled.';if(!item.sourceVideo?.fileId)return 'Add the video file first.';return null;}
  function plan(item,local,now=Date.now()){
    const blocked=eligibility(item);if(blocked)throw Error(blocked);
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local))throw Error('Choose a date and time in South Africa.');
    const utc=new Date(local+':00+02:00');if(!Number.isFinite(utc.getTime())||localTime(utc.toISOString())!==local||utc.getTime()<=now)throw Error('Choose a valid future date and time.');
    return {...item,plannedAt:utc.toISOString(),status:'planned'};
  }
  function localTime(iso){return iso?new Date(new Date(iso).getTime()+7200000).toISOString().slice(0,16):'';}
  function posted(item,id,url,at,items){
    const blocked=eligibility(item);if(blocked)throw Error(blocked);
    const mediaId=numericId(id,'new trial reel ID');if(mediaId===item.originalMediaId||items.some(r=>r.id!==item.id&&r.trialMediaId===mediaId))throw Error('Use a new trial reel ID that is not already linked.');
    const parsed=new URL(url);if(parsed.protocol!=='https:'||!['www.instagram.com','instagram.com'].includes(parsed.hostname)||!/^\/reels?\/[\w-]+\/?$/.test(parsed.pathname)||parsed.username||parsed.password)throw Error('Use the new trial Instagram link.');
    if(!Number.isFinite(Date.parse(at))||Date.parse(at)>Date.now())throw Error('Use the actual posting time.');
    return {...item,status:'posted',trialMediaId:mediaId,trialUrl:parsed.href,postedAt:new Date(at).toISOString()};
  }
  // Direct intake is preparation only; the authoritative publisher registers and queues.
  function isDirectUploadSlot(slot,now=Date.now()){
    if(slot?.kind!=='Trial Reel'||slot.planUnverified||!/^planned(?:$|\s+[–-]\s+awaiting owner high-quality video$)/i.test(String(slot.status||'').trim()))return false;
    const local=String(slot.date||'')+'T'+String(slot.time||'');
    const when=new Date(local+':00+02:00');
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)&&Number.isFinite(+when)&&localTime(when.toISOString())===local&&+when>now;
  }
  function originalKey(url){
    try{const u=new URL(url);return u.protocol==='https:'&&['instagram.com','www.instagram.com'].includes(u.hostname)&&!u.username&&!u.password?u.pathname.match(/^\/reels?\/([A-Za-z0-9_-]{5,30})\/?$/)?.[1]||null:null;}catch{return null;}
  }
  function requestConflict(request,rows){
    const original=originalKey(request.originalUrl||request.original_url);
    const id=request.originalMediaId||request.original_media_id;
    const script=request.skitId||request.skit_id;
    const sha=request.sourceSha256||request.source_sha256;
    const drive=request.driveFileId||request.drive_file_id;
    const scheduled=Date.parse(request.scheduledAt||request.scheduled_at);
    return rows.some(row=>
      (id&&(row.originalMediaId||row.original_media_id)===id)||
      (original&&originalKey(row.originalUrl||row.original_url)===original)||
      (script&&(row.skitId||row.skit_id)===script)||
      (sha&&(row.sourceSha256||row.source_sha256||row.sourceVideo?.sha256)===sha)||
      (drive&&(row.driveFileId||row.drive_file_id||row.sourceVideo?.fileId)===drive)||
      (Number.isFinite(scheduled)&&Date.parse(row.scheduledAt||row.scheduled_at||row.plannedAt)===scheduled));
  }
  function prepareDirectUpload(slot,input,file,scripts,items,jobs,now=Date.now()){
    if(!isDirectUploadSlot(slot,now))throw Error('Choose a verified, future, unqueued Trial Reel slot awaiting a video.');
    const code=String(slot.code||'');
    if(!/^[A-Za-z0-9_-]{5,30}$/.test(code)||slot.url!=='https://www.instagram.com/reel/'+code+'/')throw Error('This slot has no verified original Instagram link.');
    // Instagram shortcodes aren't Graph media IDs. Require an explicit numeric ID.
    const originalMediaId=numericId(input?.originalMediaId,'original Instagram Graph media ID');
    if(slot.originalMediaId&&slot.originalMediaId!==originalMediaId)throw Error('The original media ID does not match the calendar plan.');
    const skit=input?.skitId?scripts.find(s=>s.id===input.skitId&&s.status==='Posted'):null;
    if(input?.skitId&&!skit)throw Error('Select the existing posted skit.');
    if(skit)text(skit.id,'linked script ID',200);
    const title=text(skit?.title||slot.title,'video title',240);
    if(typeof input.caption!=='string'||!input.caption.trim()||input.caption.length>2200)throw Error('Enter an Instagram caption of up to 2,200 characters.');
    if(!file||!(/\.mp4$/i.test(file.name))||!Number.isSafeInteger(file.size)||file.size<1||file.size>300000000||(file.type&&file.type!=='video/mp4'))throw Error('Choose a nonempty MP4 master up to 300 MB.');
    if(input.confirmed!==true)throw Error('Confirm the original identity, rights and that it has never been trialled.');
    const prepared={originalMediaId,skitId:skit?.id||null,title,originalUrl:slot.url,caption:input.caption,scheduledAt:new Date(slot.date+'T'+slot.time+':00+02:00').toISOString(),bytes:file.size};
    if(requestConflict(prepared,[...items,...jobs]))throw Error('An existing trial record or publisher job needs review. Do not create a duplicate.');
    return prepared;
  }
  function requestForSlot(slot,requests){
    if(slot?.kind!=='Trial Reel'||!originalKey(slot.url))return null;
    const when=Date.parse(slot.date+'T'+slot.time+':00+02:00');
    return requests.find(r=>originalKey(r.original_url)===originalKey(slot.url)&&Date.parse(r.scheduled_at)===when)||null;
  }
  function confirmedRequest(request,jobs){
    return jobs.find(j=>j.id===request.job_id&&j.originalMediaId===request.original_media_id&&j.sourceSha256===request.source_sha256&&originalKey(j.originalUrl)===originalKey(request.original_url)&&
      (j.status==='posted'||(Date.parse(j.scheduledAt)===Date.parse(request.scheduled_at)&&['scheduled','creating','uploading','processing','checking','publishing','verifying'].includes(j.status))))||null;
  }
  function followersPer1000(value){return value?.views>0&&Number.isFinite(value?.follows)?value.follows/value.views*1000:null;}
  function publishingCheck(item){const blocked=eligibility(item);return {ready:item.serverState==='scheduled',reason:blocked||'This video is not queued for automatic publishing.',mode:'MANUAL',automaticSharing:false};}
  // Restoration is an explicit change to the original canonical job, not another intake.
  // The private publisher must advertise support and attest that publication did not occur.
  function restorationSlot(slot){
    return slot?.kind==='Trial Reel'&&!slot.planUnverified&&/^Footage retained [–-] publisher restoration pending$/i.test(String(slot.status||'').trim())&&!!originalKey(slot.url);
  }
  function restoreTrial(slot,snapshot,items=[],requests=[],confirmed=false,now=Date.now()){
    if(!restorationSlot(slot))throw Error('Choose a verified retained-footage restoration slot.');
    if(!snapshot||!Array.isArray(snapshot.jobs)||!Number.isFinite(snapshot.checkedAt)||snapshot.checkedAt>now||now-snapshot.checkedAt>300000||!snapshot.publishingGranted||snapshot.publishingBlock)throw Error('Refresh the authenticated publisher status first.');
    if(snapshot.changeCapabilities?.schema!==1||!snapshot.changeCapabilities.actions?.includes('restore'))throw Error('The private publisher has not verified restoration support. Open the publisher for review.');
    const matches=snapshot.jobs.filter(j=>originalKey(j.originalUrl)===originalKey(slot.url));
    if(matches.length!==1)throw Error('The original must match exactly one publisher job.');
    const job=matches[0],e=job.restoreEvidence;
    if(!/^[0-9]{5,30}$/.test(job.originalMediaId||'')||job.id!=='trial-'+job.originalMediaId||(slot.originalMediaId&&slot.originalMediaId!==job.originalMediaId)||!['missed','cancelled'].includes(job.status)||job.trialMediaId||job.trialUrl||job.postedAt||job.priorTrial==='yes'||!Number.isFinite(Date.parse(job.scheduledAt))||typeof job.caption!=='string'||!job.caption.trim()||job.caption.length>2200||! /^[a-f0-9]{64}$/.test(job.sourceSha256||'')||! /^[\w-]{10,200}$/.test(job.driveFileId||'')||!Number.isSafeInteger(job.bytes)||job.bytes<1||job.bytes>300000000)throw Error('The original job is not an eligible retained, unpublished trial.');
    if(e?.schema!==1||e.outcome!=='never_published'||e.jobId!==job.id||e.sourceSha256!==job.sourceSha256||e.status!==job.status||typeof e.revision!=='string'||!e.revision||!Number.isFinite(Date.parse(e.checkedAt))||Date.parse(e.checkedAt)>snapshot.checkedAt||now-Date.parse(e.checkedAt)>300000)throw Error('Publisher must verify no previous publication and resolve any outstanding attempts first.');
    const matchingItems=items.filter(i=>i.id===job.id||i.publishingJobId===job.id);
    if(matchingItems.length>1||matchingItems.some(i=>i.status==='posted'||i.trialMediaId||i.trialUrl||i.postedAt||i.priorTrial==='yes'||i.sourceVideo?.sha256&&i.sourceVideo.sha256!==job.sourceSha256||i.sourceVideo?.fileId&&i.sourceVideo.fileId!==job.driveFileId))throw Error('Existing trial history conflicts with restoration.');
    const local=slot.date+'T'+slot.time,when=new Date(local+':00+02:00');
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)||!Number.isFinite(+when)||localTime(when.toISOString())!==local||+when<=now+1800000)throw Error('Select a valid future SAST slot at least 30 minutes away.');
    const desired={job_id:job.id,scheduled_at:when.toISOString(),caption:job.caption};
    const conflict={originalMediaId:job.originalMediaId,originalUrl:job.originalUrl,skitId:job.skitId,sourceSha256:job.sourceSha256,driveFileId:job.driveFileId,scheduledAt:desired.scheduled_at};
    const ownRequest=r=>r.job_id===job.id&&r.source_sha256===job.sourceSha256&&r.drive_file_id===job.driveFileId&&['missed','cancelled','rejected'].includes(r.status);
    if(requestConflict(conflict,[...snapshot.jobs.filter(j=>j!==job),...items.filter(i=>!matchingItems.includes(i)),...requests.filter(r=>!ownRequest(r))]))throw Error('Another trial or intake conflicts with this restoration. Review it before retrying.');
    if(confirmed!==true)throw Error('Confirm restoration of the existing unpublished trial.');
    return {action:'restore',command:'restore',desired:{...desired,expected_status:job.status,expected_scheduled_at:job.scheduledAt,expected_revision:e.revision,source_sha256:job.sourceSha256,drive_file_id:job.driveFileId},sourceSha256:job.sourceSha256,requestedAt:now};
  }
  function trialChange(item,snapshot,action,input={},now=Date.now()){
    if(!snapshot||now-snapshot.checkedAt>300000||!snapshot.publishingGranted||snapshot.publishingBlock)throw Error('Refresh the authenticated publisher status first.');
    const job=snapshot.jobs.find(j=>j.id===item.publishingJobId&&j.id==='trial-'+item.originalMediaId&&j.originalMediaId===item.originalMediaId&&j.sourceSha256===item.sourceVideo?.sha256);
    if(!job||job.status!=='scheduled'||Date.parse(job.scheduledAt)<=now+1800000||Date.parse(job.scheduledAt)!==Date.parse(item.plannedAt)||typeof job.caption!=='string')throw Error('Only a verified, future scheduled trial can be changed here (at least 30 minutes before publishing).');
    if(!['caption','reschedule','cancel'].includes(action))throw Error('Unsupported trial change.');
    if(action==='caption'&&!(snapshot.changeCapabilities?.schema===1&&snapshot.changeCapabilities.actions?.includes('caption')))throw Error('Trial caption editing is not verified by the publisher.');
    if(input.confirmed!==true)throw Error('Confirm the change first.');
    const desired={job_id:job.id,scheduled_at:job.scheduledAt,caption:job.caption};
    if(action==='caption'){desired.caption=String(input.caption||'').trim();if(!desired.caption||desired.caption.length>2200||desired.caption===job.caption)throw Error('Enter a changed caption of up to 2,200 characters.');}
    if(action==='reschedule'){desired.scheduled_at=plan({...item,status:'available',serverState:null},input.local,now).plannedAt;if(Date.parse(desired.scheduled_at)<=now+1800000||Date.parse(desired.scheduled_at)===Date.parse(job.scheduledAt)||snapshot.jobs.some(j=>j.id!==job.id&&j.status==='scheduled'&&Date.parse(j.scheduledAt)===Date.parse(desired.scheduled_at)))throw Error('Choose a different, available future publishing time.');}
    return {action,command:action==='cancel'?'cancel':'queue',desired,sourceSha256:job.sourceSha256,requestedAt:now};
  }
  function trialChangeConfirmed(change,snapshot){
    if(!change||!snapshot||snapshot.checkedAt<change.requestedAt)return false;
    const job=snapshot.jobs.find(j=>j.id===change.desired.job_id&&j.sourceSha256===change.sourceSha256);
    return !!job&&(change.action==='cancel'?job.status==='cancelled':job.status==='scheduled'&&Date.parse(job.scheduledAt)===Date.parse(change.desired.scheduled_at)&&job.caption===change.desired.caption&&(change.action!=='restore'||job.driveFileId===change.desired.drive_file_id));
  }
  function applyServerStatus(items,jobs){return items.map(item=>{const job=jobs.find(j=>j.originalMediaId===item.originalMediaId&&j.sourceSha256===item.sourceVideo?.sha256&&j.id==='trial-'+item.originalMediaId);if(!job)return item;const queued=['scheduled','creating','uploading','processing','checking','publishing','verifying'].includes(job.status);return {...item,publishingJobId:job.id,serverState:job.status,publishError:job.error||null,originalPublishedAt:job.originalPublishedAt||item.originalPublishedAt||null,...(job.originalMetrics?{originalMetrics:metrics(job.originalMetrics)}:{}),...(job.trialMetrics?{trialMetrics:metrics(job.trialMetrics)}:{}),...(queued?{status:'scheduled',plannedAt:job.scheduledAt,...(typeof job.caption==='string'?{caption:job.caption}:{})}:{}),...(job.status==='posted'?{status:'posted',trialMediaId:job.trialMediaId,trialUrl:job.trialUrl,postedAt:job.postedAt}:{}),...(['cancelled','missed','failed','uncertain'].includes(job.status)&&item.status!=='posted'?{status:'available',...(Number.isFinite(Date.parse(job.scheduledAt))?{plannedAt:job.scheduledAt}:{})}:{})};});}
  function oldestFirst(items){return [...items].sort((a,b)=>(Date.parse(a.originalPublishedAt)||Infinity)-(Date.parse(b.originalPublishedAt)||Infinity));}
  return {create,driveId,metrics,importLibrary,eligibility,plan,localTime,posted,isDirectUploadSlot,prepareDirectUpload,requestConflict,requestForSlot,confirmedRequest,followersPer1000,publishingCheck,restorationSlot,restoreTrial,trialChange,trialChangeConfirmed,applyServerStatus,oldestFirst,metricNames};
});
