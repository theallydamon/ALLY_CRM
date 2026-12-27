const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const T=require('../trial-reels.js');
const sandbox={URL,URLSearchParams};
vm.runInNewContext(fs.readFileSync(require.resolve('../publishing-intake.js'),'utf8'),sandbox);
const A=sandbox.AllyPublishingIntake;
const header=['Platform','Post ID','Post URL','Cover / video title','Caption clue'];
const url=id=>'https://www.instagram.com/reel/'+id+'/';
const row=(id,body,link=url(id),platform='Instagram')=>[platform,id,link,'Cover',body];
const sep='\n-\n-\n-\n-\n-\n-\n';
const body='First line 🥳\n\nSecond line #hashtag';
const title='Original skit title';
const video={name:'video.mp4',size:500,type:'video/mp4'};

test('lookup matches exact verified Instagram shortcode, not title, case, Graph ID or unrelated URLs',()=>{
 const index=A.indexOriginalCaptions([header,row('Exact123',body),row('exact123','different'),row('WrongURL','wrong',url('Other123')),row('NotIG123','wrong',url('NotIG123'),'TikTok'),row('Empty123','   '),row(18000000000000001,'wrong')]);
 assert.equal(index.size,2);
 assert.equal(A.originalCaptionDraft(index,url('Exact123'),title,'regular'),body);
 assert.equal(A.originalCaptionDraft(index,url('exact123'),title,'regular'),'different');
 for(const link of [url('WrongURL'),url('NotIG123'),url('Empty123'),url('18000000000000001'),'https://evil.example/reel/Exact123/','https://instagram.com.evil.example/reel/Exact123/','https://user@instagram.com/reel/Exact123/',''])assert.equal(A.originalCaptionDraft(index,link,title,'regular'),'');
 assert.throws(()=>A.indexOriginalCaptions([['Post ID','Caption clue']]),/columns/);
});
test('identical duplicated source rows are safe, conflicting captions never auto-populate',()=>{
 const index=A.indexOriginalCaptions([header,row('Same123',body),row('Same123',body),row('Conflict123','a'),row('Conflict123','b'),row('Conflict123','a')]);
 assert.equal(index.get('Same123'),body);
 assert.equal(index.has('Conflict123'),false);
});
test('trial caption is prefilled with six separators and title; saved trial draft preserves it exactly',()=>{
 const index=A.indexOriginalCaptions([header,row('Exact123',body)]);
 const caption=A.originalCaptionDraft(index,url('Exact123'),title,'trial');
 assert.equal(caption,body+sep+title);
 const slot={date:'2030-01-06',time:'18:30',kind:'Trial Reel',title,status:'Planned – awaiting owner high-quality video',code:'Exact123',url:url('Exact123'),originalMediaId:'18082754069115373'};
 const input={originalMediaId:slot.originalMediaId,caption,confirmed:true};
 const draft=T.prepareDirectUpload(slot,input,video,[],[],[],Date.parse('2030-01-01T00:00:00Z'));
 assert.equal(draft.caption,caption);
 assert.equal(draft.scheduledAt,'2030-01-06T16:30:00.000Z');
});
test('hit repost prefill retains body and existing validator adds the title and exactly one (rep) footer',()=>{
 for(const stored of [body,body+sep+'Old title',body+sep+'Old title (rep)',(body+sep+'Old title (rep)').replaceAll('\n','\r\n')]){
   const index=A.indexOriginalCaptions([header,row('Exact123',stored)]);
   const caption=A.originalCaptionDraft(index,url('Exact123'),title,'regular');
   assert.equal(caption.replaceAll('\r\n','\n'),body);
   const job=A.validate({title,caption,date:'2030-01-05',kind:'regular',originalUrl:url('Exact123'),confirmed:true},video,'2030-01-01');
   assert.equal(job.caption.replaceAll('\r\n','\n'),body+sep+title+' (rep)');
   assert.equal(job.kind,'regular');
   assert.throws(()=>A.validate({title,caption,date:'2030-01-06',kind:'regular',originalUrl:url('Exact123'),confirmed:true},video,'2030-01-01'),/Saturdays/);
 }
});
test('a full stored trial caption is preserved without adding another footer',()=>{
 const stored=body+sep+title+' (rep)';
 const index=A.indexOriginalCaptions([header,row('Exact123',stored)]);
 assert.equal(A.originalCaptionDraft(index,url('Exact123'),title,'trial'),stored);
});
test('manual edits, including intentionally cleared drafts, win over later data or a changed original',()=>{
 for(const edited of ['My new caption','']){
   assert.equal(A.captionDraftValue(edited,body),edited);
   assert.equal(A.captionDraftValue(edited,'Late refresh'),edited);
   assert.equal(A.captionDraftValue(edited,''),edited);
 }
 assert.equal(A.captionDraftValue(null,body),body);
 assert.match(A.captionLookupMessage(null,'','loading'),/Looking up/);
 assert.match(A.captionLookupMessage(null,'','ready'),/manually/);
 assert.match(A.captionLookupMessage(null,'','unavailable'),/unavailable/);
 assert.match(A.captionLookupMessage(null,body,'unavailable'),/last successful/);
});
test('fresh upload remains manual with its original six-line footer and no repost marker',()=>{
 const index=A.indexOriginalCaptions([header,row('Exact123',body)]);
 assert.equal(A.originalCaptionDraft(index,url('Exact123'),title,'fresh'),'');
 const job=A.validate({title,caption:'My fresh caption',date:'2030-01-07',kind:'fresh',skitId:'script-1',confirmed:true},video,'2030-01-01');
 assert.equal(job.caption,'My fresh caption'+sep+title);
 assert.equal(job.originalUrl,'');
});
test('calendar reuses a single batch for the existing cross-platform read and caption index; both forms use it',()=>{
 const path=A.calendarSourcesPath();
 const params=new URLSearchParams(path.split('?')[1]);
 assert.equal(path.split('?')[0],'values:batchGet');
 assert.deepEqual(params.getAll('ranges'),["'Cross-platform Posts'!A:K","'Instagram Posts'!A:E"]);
 assert.equal(params.get('valueRenderOption'),'UNFORMATTED_VALUE');
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 const calendar=html.slice(html.indexOf('function TrialReelsModule('),html.indexOf('function TrialReelsModule(')+18000);
 assert.equal((calendar.match(/registry\.sheetFetch\(/g)||[]).length,2);
 assert.match(calendar,/registry\.sheetFetch\(A\.calendarSourcesPath\(\)\)/);
 assert.match(calendar,/setTikTokSources\(calendarTikTokSources\(sources\.valueRanges\?\.\[0\]\?\.values\)\)/);
 assert.match(calendar,/A\.indexOriginalCaptions\(sources\.valueRanges\?\.\[1\]\?\.values\)/);
 assert.match(html,/<TrialUploadIntake originalCaptions=\{originalCaptions\}/);
 assert.match(html,/<PublishingIntake originalCaptions=\{originalCaptions\}/);
 assert.match(html,/A\.captionDraftValue\(editedCaption,originalSuggestion\)/);
 assert.match(html,/A\.captionDraftValue\(repostCaption,originalSuggestion\):freshCaption/);
 assert.match(html,/name="originalUrl" type="url" value=\{originalUrl\} onChange=\{e=>setOriginalUrl\(e\.target\.value\)\}/);
});
