const {test}=require('node:test');
const assert=require('node:assert/strict');
const T=require('../trial-reels.js');
const scripts=[{id:'script-one',title:'Example script',status:'Posted',desc:'Preserve this script.'}];
const raw={skitId:'script-one',originalMediaId:'18082754069115373',originalUrl:'https://www.instagram.com/reel/Example/',caption:'Original caption',priorTrial:'no',sourceVideo:{fileId:'example_drive_file',name:'Video.mp4',bytes:100},originalMetrics:{asOf:'2026-12-09T18:00:00Z',views:1000,follows:null}};
test('imports a separate trial linked to the existing script, idempotently',()=>{
 const before=JSON.stringify(scripts),items=T.importLibrary([], [raw],scripts);
 assert.equal(items[0].skitId,'script-one');assert.equal(items[0].status,'available');
 assert.equal(JSON.stringify(scripts),before);assert.equal(T.importLibrary(items,[raw],scripts).length,1);
 assert.throws(()=>T.importLibrary(items,[{...raw,originalMediaId:'17932234683136181'}],scripts),/already linked/);
 assert.throws(()=>T.create({...raw,skitId:'missing'},scripts),/not found/);
});
test('preserves plans, posted history, and results on source refresh',()=>{
 const item={...T.create(raw,scripts),status:'posted',trialMediaId:'18000000000000001',postedAt:'2026-12-09T18:00:00Z',trialMetrics:{views:250}};
 const refreshed=T.importLibrary([item],[raw],scripts)[0];
 assert.equal(refreshed.status,'posted');assert.equal(refreshed.trialMediaId,item.trialMediaId);assert.deepEqual(refreshed.trialMetrics,item.trialMetrics);
});
test('plans precise SAST time and blocks invalid, past or duplicate trials',()=>{
 const item=T.create(raw,scripts),now=Date.parse('2026-12-09T18:00:00Z');
 const planned=T.plan(item,'2026-12-10T18:30',now);
 assert.equal(planned.plannedAt,'2026-12-10T16:30:00.000Z');assert.equal(T.localTime(planned.plannedAt),'2026-12-10T18:30');assert.equal(planned.status,'planned');
 for(const local of ['2026-12-09T10:00','2026-02-30T12:00','2026-12-10T25:00','not-a-date'])assert.throws(()=>T.plan(item,local,now));
 for(const changes of [{priorTrial:'unknown'},{priorTrial:'yes'},{status:'posted'},{trialMediaId:'18000000000000001'}])assert.throws(()=>T.plan({...item,...changes},'2026-12-10T18:30',now));
 assert.deepEqual(T.publishingCheck(planned),{ready:false,reason:'This video is not queued for automatic publishing.',mode:'MANUAL',automaticSharing:false});
});
test('recording a posted trial requires a new unique reel and real posting time',()=>{
 const item=T.create(raw,scripts),url='https://www.instagram.com/reel/NewTrial/';
 assert.throws(()=>T.posted(item,item.originalMediaId,url,'2026-12-01T12:00:00Z',[]),/new trial reel ID/);
 const posted=T.posted(item,'18000000000000001',url,'2026-12-01T12:00:00Z',[]);
 assert.equal(posted.status,'posted');assert.throws(()=>T.plan(posted,'2030-01-01T12:00'),/already been trialled/);
 assert.throws(()=>T.posted(item,'18000000000000001',url,'2030-01-01T12:00:00Z',[]),/actual posting time/);
});
test('unknown metrics remain unknown and follower conversion handles zero honestly',()=>{
 assert.equal(T.followersPer1000({views:1000,follows:null}),null);
 assert.equal(T.followersPer1000({views:0,follows:1}),null);
 assert.equal(T.followersPer1000({views:1000,follows:0}),0);
 assert.equal(T.followersPer1000({views:2500,follows:10}),4);
 assert.throws(()=>T.metrics({asOf:'2026-12-09',views:-1}));
 assert.equal(T.metrics({asOf:'2026-12-09',views:0}).reach,null);
});
test('video and original links cannot target arbitrary hosts or execute content',()=>{
 for(const fileId of ['javascript:alert(1)','https://evil.test/file/d/valid_file_id/view','https://drive.google.com.evil.test/file/d/valid_file_id/view'])assert.throws(()=>T.create({...raw,sourceVideo:{fileId}},scripts));
 for(const originalUrl of ['javascript:alert(1)','https://evil.test/reel/a/','https://instagram.com@evil.test/reel/a/'])assert.throws(()=>T.create({...raw,originalUrl},scripts));
});
test('unmatched scripts remain explicit and do not collapse unrelated videos',()=>{
 const one={...raw,skitId:null,title:'Unmatched original',originalPublishedAt:'2025-08-19T15:36:43Z'};
 const two={...one,originalMediaId:'18050185757261013',sourceVideo:{fileId:'different_drive_file'}};
 const list=T.importLibrary([],[two,one],scripts);assert.equal(list.length,2);assert.equal(list[0].skitId,null);
 assert.equal(T.oldestFirst(list)[0].originalPublishedAt,'2025-08-19T15:36:43.000Z');
});
test('server results only update the matching video identity and lock queued trials',()=>{
 const item=T.create({...raw,sourceVideo:{...raw.sourceVideo,sha256:'a'.repeat(64)}},scripts);
 const job={id:item.id,originalMediaId:item.originalMediaId,sourceSha256:'a'.repeat(64),status:'scheduled',scheduledAt:'2026-12-10T15:30:00Z'};
 const updated=T.applyServerStatus([item],[job])[0];assert.equal(updated.status,'scheduled');assert.match(T.eligibility(updated),/queued/);
 assert.deepEqual(T.applyServerStatus([item],[{...job,sourceSha256:'b'.repeat(64)}]),[item]);
 const posted=T.applyServerStatus([updated],[{...job,status:'posted',trialMediaId:'18000000000000001',trialUrl:'https://www.instagram.com/reel/example/',postedAt:'2026-12-10T15:30:00Z'}])[0];assert.equal(posted.status,'posted');assert.equal(posted.trialMediaId,'18000000000000001');
});
