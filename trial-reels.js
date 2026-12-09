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
    const skitId=text(raw.skitId,'linked script ID',200),script=scripts.find(s=>s.id===skitId);
    if(!script)throw Error('The linked script was not found in Content.');
    const originalMediaId=numericId(raw.originalMediaId,'original reel ID');
    const originalUrl=new URL(raw.originalUrl);
    if(originalUrl.protocol!=='https:'||!['www.instagram.com','instagram.com'].includes(originalUrl.hostname)||!/^\/reels?\/[\w-]+\/?$/.test(originalUrl.pathname)||originalUrl.username||originalUrl.password)throw Error('Use the original Instagram reel link.');
    if(typeof raw.caption!=='string'||raw.caption.length>2200)throw Error('Caption must be 2,200 characters or fewer.');
    const fileId=driveId(raw.sourceVideo?.fileId);
    const video={fileId,name:text(raw.sourceVideo?.name||'Video.mp4','video name',240)};
    for(const key of ['bytes','width','height','fps','durationSeconds','videoBitrate']){const n=raw.sourceVideo?.[key];if(n!==undefined&&n!==null){if(typeof n!=='number'||!Number.isFinite(n)||n<=0)throw Error('Invalid video details.');video[key]=n;}}
    for(const key of ['sha256','md5']){const value=raw.sourceVideo?.[key];if(value){if(!new RegExp('^[a-f0-9]{'+(key==='sha256'?64:32)+'}$').test(value))throw Error('Invalid video checksum.');video[key]=value;}}
    return {id:'trial-'+originalMediaId,skitId,title:script.title,originalMediaId,originalUrl:originalUrl.href,caption:raw.caption,sourceVideo:video,priorTrial:['no','yes','unknown'].includes(raw.priorTrial)?raw.priorTrial:'unknown',status:'available',plannedAt:null,trialMediaId:null,trialUrl:null,postedAt:null,originalMetrics:raw.originalMetrics?metrics(raw.originalMetrics):null,trialMetrics:null,createdAt:new Date().toISOString()};
  }
  function importLibrary(existing,raw,scripts){
    if(!Array.isArray(raw)||raw.length>100)throw Error('Import a library of up to 100 reels.');
    const next=[...existing];
    for(const entry of raw){const item=create(entry,scripts),index=next.findIndex(r=>r.originalMediaId===item.originalMediaId||r.skitId===item.skitId);
      if(index<0)next.push(item);else{const previous=next[index];if(previous.originalMediaId!==item.originalMediaId||previous.skitId!==item.skitId)throw Error('That script or original reel is already linked to another trial record.');
        // Reimport may refresh file/caption/baseline, never reset a trial or its schedule.
        next[index]={...previous,title:item.title,caption:item.caption,sourceVideo:item.sourceVideo,originalMetrics:item.originalMetrics||previous.originalMetrics};}
    }return next;
  }
  function eligibility(item){if(item.status==='posted'||item.trialMediaId)return 'This skit has already been trialled.';if(item.priorTrial!=='no')return item.priorTrial==='yes'?'This skit was already trialled.':'Confirm that this skit has never been trialled.';if(!item.sourceVideo?.fileId)return 'Add the video file first.';return null;}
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
  function followersPer1000(value){return value?.views>0&&Number.isFinite(value?.follows)?value.follows/value.views*1000:null;}
  function publishingCheck(item){const blocked=eligibility(item);return {ready:false,reason:blocked||'Automatic publishing is not connected. This date is a plan only.',mode:'MANUAL',automaticSharing:false};}
  return {create,driveId,metrics,importLibrary,eligibility,plan,localTime,posted,followersPer1000,publishingCheck,metricNames};
});
