const {test}=require('node:test');
const assert=require('node:assert/strict');
const H=require('../connection-health.js');
const now=Date.parse('2030-01-01T12:00:00Z'),min=60000;
test('database never treats stale cache, save in progress or offline state as operational',()=>{
 assert.equal(H.db({state:'synced',last:now-20*min},now).state,'unverified');
 assert.equal(H.db({state:'synced',last:now-min},now).state,'operational');
 assert.equal(H.db({state:'saving',last:now},now).state,'authenticated');
 assert.equal(H.db({state:'retry',last:now},now).state,'degraded');
});
test('calendar requires actual recent API success and matching live authentication',()=>{
 const base={valid:true,identity:true,last:now-min};
 assert.equal(H.calendar(base,now).state,'operational');
 for(const [patch,state] of [[{identity:false},'authenticated'],[{last:now-31*min},'authenticated'],[{valid:false},'degraded'],[{mismatch:true},'degraded'],[{revoked:true},'disconnected'],[{error:{status:429}},'degraded']])assert.equal(H.calendar({...base,...patch},now).state,state);
 assert.match(H.calendar({...base,error:{status:429}},now).detail,/Quota/);
});
test('registry reports a failed backup even if another Sheets read succeeded',()=>{
 const base={state:'synced',valid:true,lastRead:now,lastSync:now-min};
 assert.equal(H.registry(base,now).state,'operational');
 assert.equal(H.registry({...base,state:'error',syncError:true},now).state,'degraded');
 assert.equal(H.registry({...base,state:'syncing'},now).state,'authenticated');
 assert.equal(H.registry({...base,lastRead:now-31*min},now).state,'authenticated');
});
test('Drive stored grant and refreshed token are not proof of a file operation',()=>{
 assert.equal(H.drive({connected:true,valid:false},now).state,'configured');
 assert.equal(H.drive({connected:true,valid:true},now).state,'authenticated');
 assert.equal(H.drive({connected:true,valid:true,last:now},now).state,'operational');
 assert.equal(H.drive({connected:true,valid:true,last:now,error:{status:403}},now).state,'degraded');
 assert.equal(H.drive({checked:true,connected:false},now).state,'disconnected');
});
test('brand configured and disabled or stale runs are not green',()=>{
 const base={checked:now,status:{connected:true,settings:{scan:true},lastRun:now-min,lastScheduledRun:now-min}};
 assert.equal(H.brand(base,now).state,'operational');
 assert.equal(H.brand({...base,status:{...base.status,lastRun:null}},now).state,'configured');
 assert.equal(H.brand({...base,status:{...base.status,lastError:'failure'}},now).state,'degraded');
 assert.equal(H.brand({...base,status:{...base.status,lastScheduledRun:now-181*min}},now).state,'degraded');
 assert.equal(H.brand({...base,checked:now-6*min},now).state,'unverified');
});
test('Trial publisher grant, blocked permission and stale snapshots cannot be mistaken for publishing success',()=>{
 const base={checkedAt:now,granted:true};
 assert.equal(H.trial(base,now).state,'authenticated');
 assert.equal(H.trial({...base,lastPosted:now-min},now).state,'operational');
 assert.equal(H.trial({...base,block:true,lastPosted:now},now).state,'degraded');
 assert.equal(H.trial({...base,granted:false},now).state,'degraded');
 assert.equal(H.trial({...base,checkedAt:now-91*min},now).state,'unverified');
 assert.equal(H.trial({...base,checkedAt:now+2*min},now).state,'unverified');
});
test('unknown services can never yield all-operational summary; account-scoped evidence and checks stay bounded',()=>{
 H.reset();H.observe('owner@example.test','calendar',{last:now});
 assert.equal(H.get('other@example.test','calendar').last,undefined);
 assert.equal(H.startCheck('owner@example.test','trial',now),true);
 assert.equal(H.startCheck('owner@example.test','trial',now+min),false);
 assert.equal(H.startCheck('owner@example.test','trial',now+5*min),true);
 assert.equal(H.summary([H.row('operational','ok'),H.row('unverified','unknown')]).tone,'unknown');
 assert.equal(H.summary([H.row('operational','ok'),H.row('degraded','failed')]).tone,'attention');
 H.reset();
});
