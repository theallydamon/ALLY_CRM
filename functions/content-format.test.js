const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('./crm-records');
const seed={ally:{content:{items:[]},musicContent:{items:[]}},mama:{tasks:[]}};
const create=(fields,ws=seed)=>R.saveRecord(ws,{board:'content',fields:{title:'Fixture',sourceKey:'approved-oca-fixture',...fields}},Date.UTC(2026,11,29),'new-item');
test('assistant intake persists validated format, returns it through lookup and exact filtering',()=>{
 const {workspace,result}=create({contentFormat:'Monologue',description:'An approved observational script.'});
 assert.equal(result.record.contentFormat,'Monologue');
 const moved=R.saveRecord(workspace,{board:'content',id:'new-item',expectedVersion:result.version,fields:{status:'To Film'}});
 assert.equal(moved.result.record.contentFormat,'Monologue');
 assert.equal(moved.result.record.desc,result.record.desc);
 assert.equal(R.searchRecords(moved.workspace,{board:'content',contentFormat:'Monologue'}).results[0].contentFormat,'Monologue');
 assert.equal(R.searchRecords(moved.workspace,{contentFormat:'Character Skit'}).total,0);
 assert.throws(()=>create({contentFormat:'Not a format'}),/Invalid contentFormat/);
 assert.throws(()=>R.searchRecords(moved.workspace,{board:'musicContent',contentFormat:'Monologue'}),/only supported/);
});
test('format may be corrected on Scheduled and Posted without reopening the job or permitting status changes',()=>{
 for(const status of ['Scheduled','Posted']){
  const item={id:'existing',title:'Fixture',desc:'Original script',status,publishingJobId:'job',scheduledFor:'2026-12-29'};
  const ws={...seed,ally:{...seed.ally,content:{items:[item]}}};
  const out=R.saveRecord(ws,{board:'content',id:item.id,expectedVersion:R.version(item),fields:{contentFormat:'Monologue'}});
  assert.equal(out.result.record.status,status);assert.equal(out.result.record.publishingJobId,'job');assert.equal(out.result.record.desc,'Original script');
  assert.throws(()=>R.saveRecord(ws,{board:'content',id:item.id,expectedVersion:R.version(item),fields:{status:'Ideas'}}),/verified publishing jobs/);
 }
});
test('plain assistant dialogue scripts infer character format; unknown draft remains unclassified',()=>{
 assert.equal(create({description:'A: Hey.\nB: Hello.\nA: Goodbye.'}).result.record.contentFormat,'Character Skit');
 assert.equal(create({description:'One idea to develop later'}).result.record.contentFormat,undefined);
});
