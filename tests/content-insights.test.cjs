const {test}=require('node:test');
const assert=require('node:assert/strict');
const A=require('../content-insights.js');
const header=['Platform','Platform post ID','Buffer post ID','Post URL','Published','Captured','Skit title','Skit ID','Title evidence','Caption / identifying clue','Repost','Content type','Views','Likes','Comments','Shares','Saves','Follows','Reach','Watch time (min)','Average watch time (sec)','Engagement rate (%)','Duration (sec)','Source'];
const base=['facebook','12345',null,'https://www.facebook.com/reel/67890/','2026-01-01','2026-12-20','Example','skit-1','Matched metadata',null,'Yes','Skit',1200,null,7,0,5,null,null,36,12,null,20,'Facebook CSV'];
const modify=(key,value)=>base.map((v,i)=>header[i]===key?value:v);
test('Facebook export post ID can differ from the reel ID; known zero and unavailable metrics stay distinct',()=>{
 const [r]=A.readCrossPlatformPosts([header,base]);assert.equal(r.id,'facebook:12345');assert.equal(r.url,base[3]);assert.equal(r.views,1200);assert.equal(r.shares,0);assert.equal(r.likes,null);assert.equal(r.follows,null);assert.equal(r.reach,null);assert.equal(r.saved,5);assert.equal(r.watchMinutes,36);assert.equal(r.avgWatch,12);assert.equal(r.isRepost,true);
});
test('Facebook comedy analytics excludes unlinked, unmatched, and non-comedy rows',()=>{
 assert.equal(A.readCrossPlatformPosts([header,modify('Content type','Unclassified'),modify('Content type','Non-skit'),modify('Content type','Branded / promotional'),modify('Skit ID','')]).length,0);
});
test('only allowed native reel URLs can be linked, and mismatched platform links are rejected',()=>{
 for(const url of ['javascript:alert(1)','https://www.facebook.com.evil.test/reel/123/','https://www.facebook.com/reel/123/?x=1','https://www.facebook.com/other/123','https://www.youtube.com/shorts/abcDef12345'])assert.equal(A.readCrossPlatformPosts([header,modify('Post URL',url)]).length,0);
 assert.equal(A.crossPlatformReelLink('https://www.facebook.com/reel/123/'),'https://www.facebook.com/reel/123/');
});
test('existing TikTok and YouTube validation remains strict',()=>{
 const t=[...base];t[0]='tiktok';t[1]='12345';t[3]='https://www.tiktok.com/@theallydamon/video/12345';
 const y=[...base];y[0]='youtube';y[1]='abcDef12345';y[3]='https://www.youtube.com/shorts/abcDef12345';
 assert.equal(A.readCrossPlatformPosts([header,t,y]).length,2);t[1]='333';y[1]='defAbc54321';assert.equal(A.readCrossPlatformPosts([header,t,y]).length,0);
});
test('combined skits use IDs, keep repost uploads, deduplicate snapshots and never merge unlinked titles',()=>{
 const a={platform:'instagram',id:'one',skitId:'s1', title:'Same',views:100,shares:5,captured:'2026-12-10'};
 const b={platform:'facebook',id:'two',skitId:'s1',title:'Other caption',views:200,shares:null};
 const c={...a,id:'three',views:50,shares:0,isRepost:true};
 const d={...a,id:'four',skitId:'',views:20}, e={...d,platform:'youtube'};
 const groups=A.groupPlatformSkits([a,b,c,d,e,{...a,views:120,captured:'2026-12-20'}]);
 assert.equal(groups.length,3);
 const linked=groups.find(row=>row.skitId==='s1');
 assert.equal(linked.uploads.length,3);assert.equal(linked.views,370);assert.equal(linked.shares,5);
 assert.equal(groups.filter(row=>row.unlinked).length,2);
 const stat=A.summarizeUploads(linked.uploads,'shares');
 assert.equal(stat.measured,2);assert.equal(stat.uploads,3);assert.equal(stat.paired,2);
 assert.equal(stat.rate,5*1000/170);
});
test('only paired measured values contribute to rates; zero is measured and missing stays null',()=>{
 const rows=[{views:100,shares:null},{views:100,shares:0},{views:null,shares:7},{views:0,shares:2}];
 const stat=A.summarizeUploads(rows,'shares');
 assert.deepEqual(stat,{total:9,measured:3,uploads:4,rate:0,paired:1});
 assert.equal(A.summarizeUploads([{shares:null}],'shares').total,null);
 assert.equal(A.summarizeUploads([{shares:0,views:0}],'shares').rate,null);
});
