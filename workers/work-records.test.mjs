import assert from 'node:assert/strict';
import { WORK_EMAIL, WORK_TOOLS, searchWork, getWork, applyWorkTask, callWorkRecord } from './work-records.mjs';
const fixture=()=>({
  mama:{tasks:[{id:'admin-1',title:'Review brief',description:'TASK\nReview\n\nFEEDBACK\nKeep this.',status:'To do',links:[{id:'link-1',url:'https://example.com/work',label:'Document'}]}],creators:[{id:'creator-1',name:'Fixture Creator',notes:'Meeting context',links:[{id:'l',label:'Strategy',url:'https://docs.google.com/presentation/d/fixture/edit'}],tasks:[{id:'creator-task',title:'Check goals',done:false,category:'meeting'}]}]},
  ally:{lifeAdmin:{items:[{id:'personal',title:'private medical appointment'}]},aiTasks:{projects:[{id:'ai-1',name:'ASK MAMA',tasks:[{id:'ai-task',title:'Test search'}]},{id:'private-ai',name:'Personal automation',tasks:[{id:'sensitive-task',title:'Private task'}]}]}},
});
export async function runTests(){
  let data=fixture();
  assert.equal(WORK_TOOLS.length,3);
  const all=searchWork(data,{});
  assert.equal(all.total,5);
  assert.equal(searchWork(data,{query:'private'}).total,0);
  assert.throws(()=>getWork(data,{kind:'aiProject',id:'private-ai'}),/does not exist/);
  const profile=getWork(data,{kind:'creator',id:'creator-1'});
  assert.equal(profile.record.links[0].label,'Strategy');
  assert.equal(profile.record.notes,'Meeting context');
  assert.equal(searchWork(data,{kind:'creatorTask',parentId:'creator-1'}).total,1);
  assert.equal(searchWork(data,{limit:1}).nextOffset,1);
  const create={destination:'creator',parentId:'creator-1',requestId:'create-1',fields:{title:'Send strategy',description:'TASK\nSend strategy',sourceKey:'email:abc',category:'meeting',paused:false,addLinks:[{url:'https://example.com/source',label:'Original'}]}};
  const saved=applyWorkTask(data,create,Date.UTC(2026,11,22,10));
  assert.equal(saved.result.created,true);
  assert.equal(saved.result.record.created,'2026-12-22');
  assert.equal(saved.result.record.category,'meeting');
  assert.equal(saved.workspace.ally,data.ally);
  assert.equal(saved.workspace.mama.tasks,data.mama.tasks);
  assert.equal(saved.result.record.links[0].url,'https://example.com/source');
  const dup=applyWorkTask(saved.workspace,{...create,requestId:'duplicate'});
  assert.equal(dup.result.duplicate,true);
  assert.equal(dup.result.id,saved.result.id);
  const cross=applyWorkTask(saved.workspace,{destination:'admin',requestId:'cross',fields:{title:'Different title',sourceKey:'email:abc'}});
  assert.equal(cross.result.duplicate,true);
  const original=getWork(data,{kind:'adminTask',id:'admin-1'});
  const upd=applyWorkTask(data,{destination:'admin',id:'admin-1',expectedVersion:original.version,requestId:'u',fields:{done:true,appendNote:'Follow-up complete.',addLinks:[{url:'https://example.com/work',label:'Duplicate link'}]}});
  assert.equal(upd.result.record.status,'Done');
  assert.equal(upd.result.record.done,true);
  assert.match(upd.result.record.description,/FEEDBACK\nKeep this/);
  assert.match(upd.result.record.description,/Follow-up complete/);
  assert.equal(upd.result.record.links.length,1);
  assert.throws(()=>applyWorkTask(upd.workspace,{destination:'admin',id:'admin-1',expectedVersion:original.version,requestId:'stale',fields:{title:'Bad'}}),/changed/);
  assert.throws(()=>applyWorkTask(data,{destination:'admin',id:'admin-1',expectedVersion:original.version,requestId:'erase',fields:{description:'erase'}}),/preserved/);
  assert.throws(()=>applyWorkTask(data,{destination:'ai',parentId:'private-ai',requestId:'deny',fields:{title:'Private',sourceKey:'deny'}}),/does not exist/);
  assert.throws(()=>applyWorkTask(data,{destination:'admin',requestId:'bad-date',fields:{title:'Bad',sourceKey:'bad',due:'2026-02-31'}}),/Invalid date/);
  assert.throws(()=>applyWorkTask(data,{destination:'admin',requestId:'bad-link',fields:{title:'Bad',sourceKey:'bad',addLinks:[{url:'http://example.com'}]}}),/HTTPS/);
  let operations={},writes=0;
  const workspace={read:async()=>({data,updateTime:'fixture'}),history:async()=>({operations,updateTime:'fixture'}),write:async(next,_v,history)=>{data=next;operations=history.operations;writes++;return true}};
  const actor={email:WORK_EMAIL},stamp=x=>x;
  await assert.rejects(callWorkRecord(workspace,'searchWorkRecords',{}, {email:'a.colleague@mama.co.za'},stamp),/restricted/);
  await assert.rejects(callWorkRecord(workspace,'searchCrmRecords',{},actor,stamp),/Unknown work tool/);
  const first=await callWorkRecord(workspace,'saveWorkTask',create,actor,stamp);
  const second=await callWorkRecord(workspace,'saveWorkTask',create,actor,stamp);
  assert.equal(writes,1);
  assert.equal(first.id,second.id);
  assert.equal(second.replayed,true);
  await assert.rejects(callWorkRecord(workspace,'saveWorkTask',{...create,fields:{...create.fields,title:'Different'}},actor,stamp),/previously used/);
  return 'All MAMA connector unit assertions passed';
}
