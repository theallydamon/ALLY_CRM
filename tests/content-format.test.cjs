const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const F=require('../functions/content-format.js');
const A=require('../content-insights.js');
const text='There is something strange about the way we organise a dinner.\n\nYou have a group of friends who all say they are free this weekend.\n\nThen you ask where they want to go, and suddenly everyone has a medical appointment.\n\nI have never seen so many doctors booked on one Saturday.\n\nThe funny thing is we all stay home and order food from the same restaurant.\n\n“I should have gone out,” you think.';
test('a single voice with quoted micro-lines is a monologue; a fictional character is not',()=>{
 assert.equal(F.classify({title:'Dinner',desc:text}),'Monologue');
 assert.equal(F.classify({title:'At the bar',desc:'FRIEND: Where are you going?\nGUY: Home.\nFRIEND: Already?'}),'Character Skit');
 assert.equal(F.classify({title:'POV: On a date',desc:'(Guy at a restaurant talking to someone off screen)\nI drive a very nice car.\n(CUT TO: another moment)\nLook at my watch.'}),'Character Skit');
 assert.equal(F.classify({title:'Unwritten idea',desc:''}),'');
 assert.equal(F.classify({title:'Not transcribed',desc:'[No auto-captions available for this video]'}),'');
 assert.equal(F.classify({title:'Format unknown',desc:'Here is an outline.'}),'');
 assert.equal(F.classify({title:'Monologue',desc:'(Creative format: Monologue.)\nBrief lines'}),'Monologue');
 assert.equal(F.classify({title:'Manual correction',desc:text,contentFormat:'Character Skit'}),'Character Skit');
});
test('one migration classifies all stages, changes only the new field, and is idempotent',()=>{
 const stages=['Ideas','To Film','To Edit','Ready to Post','Scheduled','Posted'];
 const items=stages.map((status,k)=>({id:String(k),status,title:'Dinner',desc:text,scheduledFor:'2026-12-30',publishingJobId:'job-'+k,metrics:{views:123}}));
 items.push({id:'manual',status:'Posted',title:'Dinner',desc:text,contentFormat:'Character Skit'});
 items.push({id:'ambiguous',status:'Ideas',title:'Idea',desc:''});
 const before={content:{items,lastPosted:'2026-12-20'},trialReels:{items:[{id:'trial',skitId:'1'}]},musicContent:{items:[{id:'music',desc:text}]}};
 const after=F.migrate(before);
 assert.notEqual(after,before);
 after.content.items.slice(0,6).forEach((i,k)=>assert.deepEqual(i,{...items[k],contentFormat:'Monologue'}));
 assert.strictEqual(after.content.items[6],items[6]);assert.strictEqual(after.content.items[7],items[7]);
 assert.strictEqual(after.trialReels,before.trialReels);assert.strictEqual(after.musicContent,before.musicContent);
 assert.strictEqual(F.migrate(after),after);
 assert.equal(F.filter('Monologue','Character Skit'),false);assert.equal(F.filter('','all'),true);assert.equal(F.label(''),'Needs review');
});
test('trial and repost metrics inherit canonical format by original ID; unknown links stay unknown',()=>{
 const scripts=new Map([['s',{id:'s',contentFormat:'Monologue'}]]);
 const original='https://www.instagram.com/reel/abc/';
 const trial={id:'t',originalMediaId:'123',originalUrl:original,trialUrl:'https://www.instagram.com/reel/trial/',status:'posted'};
 for(const item of [{...trial,skitId:'s'},trial]){
   const [r]=A.trialComparisons([item],[],[{id:'abc',skitId:'s',match:'Matched'}]);
   assert.equal(F.inherited(scripts,r.skitId),'Monologue');
 }
 const [unknown]=A.trialComparisons([trial],[],[{id:'abc',skitId:'s',match:'Uncertain'}]);
 assert.equal(F.inherited(scripts,unknown.skitId),'');
 assert.equal(F.inherited(scripts,'missing'),'');
 const g=A.groupPlatformSkits([{platform:'instagram',id:'o',skitId:'s',contentFormat:'Monologue',views:1},{platform:'instagram',id:'r',skitId:'s',contentFormat:'Monologue',views:1,isRepost:true}]);
 assert.equal(g[0].contentFormat,'Monologue');
});
test('format cohorts scope capture age and platform, dedupe snapshots, preserve measured zero and unknown',()=>{
 const r={platform:'instagram',id:'1',contentFormat:'Monologue',published:'2026-12-01',captured:'2026-12-06',views:100,shares:0,likes:8,avgWatch:6,duration:12,interactions:10,follows:null};
 const rows=[r,{...r,captured:'2026-12-07',shares:2},{...r,captured:'2026-12-23',shares:500},{...r,id:'2',contentFormat:'Character Skit',views:200,shares:null,likes:0,avgWatch:null,duration:null,interactions:null},{...r,id:'3',contentFormat:'',views:20},{...r,platform:'tiktok',id:'4',shares:999},{...r,id:'5',captured:null}];
 const {unknown,cohorts:[skit,mono]}=A.formatCohorts(rows,'instagram','3-7');
 assert.equal(unknown,1);assert.equal(skit.count,1);assert.equal(mono.count,1);
 assert.deepEqual(mono.metrics.shares,{count:1,median:20});
 assert.deepEqual(skit.metrics.shares,{count:0,median:null});
 assert.deepEqual(skit.metrics.likes,{count:1,median:0});
 assert.equal(mono.metrics.retention.median,50);
 assert.equal(mono.metrics.engagementPerView.median,10);
 assert.equal(mono.metrics.follows.median,null);
 assert.equal(A.inAgeWindow({published:'2026-12-01',captured:'2026-12-01'},'0-2'),true);
 assert.equal(A.inAgeWindow({published:'2026-12-01'},'0-2'),false);
});
test('format metadata is separate from Posted formulas and all existing production stage filters',()=>{
 const source=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(source,/endColumnIndex: tab === "Posted" \? 7 : 19/);
 assert.match(source,/startColumnIndex: 19, endColumnIndex: 20/);
 assert.match(source,/columnIndex: 19.*ContentFormat\.label/);
 assert.match(source,/contentFormat: window\.ContentFormat\.valid\(item\.contentFormat\)/);
 assert.match(source,/i\.status === col && \(pipelineKey!=="content"\|\|window\.ContentFormat\.filter/);
 assert.match(source,/ContentFormat\.migrate\(raw\.ally, scriptText\) !== raw\.ally/);
});
