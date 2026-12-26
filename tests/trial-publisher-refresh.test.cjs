const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const source=html.slice(html.indexOf('function trialPublisherTime('),html.indexOf('const PERFORMANCE_METRICS'));
const helper=source.slice(0,source.indexOf('function useTrialPublisher('));
const {trialPublisherTime,trialSnapshotFresh}=new Function('const TRIAL_SNAPSHOT_MAX_AGE=90*60*1000;'+helper+'return {trialPublisherTime,trialSnapshotFresh};')();
const now=Date.parse('2027-01-01T10:00:00Z');
test('publisher freshness uses actual verification time, never iframe receipt time',()=>{
 assert.equal(trialPublisherTime({checkedAt:new Date(now-1000).toISOString()},now),now-1000);
 assert.equal(trialPublisherTime({checkedAt:now-1000},now),now-1000);
 assert.equal(trialSnapshotFresh({checkedAt:now-90*60000},now),true);
 assert.equal(trialSnapshotFresh({checkedAt:now-90*60000-1},now),false);
 for(const row of [null,{}, {checkedAt:'bad'}, {checkedAt:now+60001}])assert.equal(trialSnapshotFresh(row,now),false);
});
test('refresh requests use existing authenticated bridge and snapshot read, do not increase background polling',()=>{
 assert.match(source,/refreshRef\.current\(true\)/);
 assert.match(source,/interactive&&!trialSnapshotFresh\(snapshotRef\.current\)&&!openBridge\(\)/);
 assert.match(source,/window\.open\(TRIAL_PUBLISHER_ORIGIN\+"\/trials"/);
 assert.match(source,/setInterval\(refresh, 60000\)/);
 assert.equal((source.match(/setInterval\(/g)||[]).length,1);
 assert.match(source,/origin !== TRIAL_PUBLISHER_ORIGIN/);
 assert.match(source,/source !== frame\.current\?\.contentWindow && source !== popup\.current/);
 assert.match(source,/accept\(data\.data\)/);
 assert.doesNotMatch(source,/accept\(data\.data,\s*Date\.now\(/);
 assert.match(source,/if\(!trialSnapshotFresh\(snapshotRef\.current\)\|\|!snapshotRef\.current\.publishingGranted\|\|snapshotRef\.current\.publishingBlock\)return false/);
});
test('upload opens on-demand refresh and refresh button does not reset video or caption; held drafts are not shown as queued',()=>{
 const form=html.slice(html.indexOf('function TrialUploadIntake('),html.indexOf('function TrialReelsModule('));
 assert.match(html,/setTrialIntakeOpen\(entry\);publisherBridge\.refreshStatus\(\)/);
 assert.match(form,/onClick=\{\(\)=>refreshPublisher\(true\)\}/);
 assert.match(form,/Refresh Publisher Status/);
 assert.match(form,/disabled=\{busy\|\|!confirmed\|\|!file/);
 assert.match(form,/publisherFresh\?"Save Trial Reel request":"Save private held draft"/);
 assert.match(form,/disabled=\{busy\|\|!publisherFresh\} onClick=\{release\}/);
 assert.match(form,/request\.status==="held"\?"Held draft · not submitted"/);
 assert.match(html,/if\(entry\.trialIntakeHeld\)return \{colour:"incomplete",label:"Held draft · not submitted"\}/);
});
test('simulated runtime refresh rejects stale and untrusted bridge replies, then accepts verified publisher status',async()=>{
 const vm=require('node:vm');
 // The only JSX is the returned hidden iframe; replace it with null so the
 // actual hook logic can run in a deterministic dependency-free test.
 const hook=source.replace(/frame:<iframe hidden[\s\S]*?\/>\};/,'frame:null};');
 const events={},refs=[],states=[],calls=[];let cleanup;
 const popup={closed:false},frameWindow={};
 const realNow=Date.now();
 const stale={account:'theallydamon',jobs:[],publishingGranted:true,checkedAt:new Date(realNow-91*60000).toISOString()};
 const ctx={Date,AbortController,TRIAL_SNAPSHOT_MAX_AGE:90*60000,TRIAL_PUBLISHER_ORIGIN:'https://private.example',TRIAL_SNAPSHOT_URL:'https://sheets.example/snapshot',
  useRef:value=>{const r={current:value};refs.push(r);return r;},
  useState:value=>{const i=states.length;states.push(value);return [value,next=>{states[i]=typeof next==='function'?next(states[i]):next;}];},
  useEffect:fn=>{cleanup=fn();},setInterval:()=>1,clearInterval:()=>{},setTimeout:()=>2,clearTimeout:()=>{},
  document:{hidden:false,addEventListener(){},removeEventListener(){}},
  window:{addEventListener:(name,fn)=>events[name]=fn,removeEventListener(){},open:(url)=>{calls.push(url);return popup;}},
  fbAuth:{currentUser:{email:'theallydamon@gmail.com'}},googleTokenManager:{getToken:()=> 'token',subscribe:()=>()=>{}},
  observeTrialHealth:(v,t)=>calls.push(t),fetch:async()=>({ok:true,json:async()=>({values:[[JSON.stringify(stale)]]})})
 };
 vm.createContext(ctx);
 vm.runInContext(hook+';globalThis.hookResult=useTrialPublisher({onStatus:()=>{}});',ctx);
 refs[0].current={contentWindow:frameWindow};
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(states[0].checkedAt,Date.parse(stale.checkedAt));
 ctx.hookResult.refreshStatus(true);
 assert.ok(calls.includes('https://private.example/trials'));
 const send=(origin,source,data)=>events.message({origin,source,data:{type:'ally-trial-status',data}});
 send('https://evil.example',popup,{...stale,checkedAt:realNow});
 send('https://private.example',{}, {...stale,checkedAt:realNow});
 send('https://private.example',popup,{...stale,checkedAt:undefined});
 assert.equal(states[0].checkedAt,Date.parse(stale.checkedAt));
 assert.equal(states[3],true);
 send('https://private.example',popup,{...stale,checkedAt:realNow});
 assert.equal(states[0].checkedAt,realNow);
 assert.equal(states[3],false);
 assert.match(states[4],/Publisher status verified/);
 cleanup();
});
