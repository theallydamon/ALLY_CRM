const test = require("node:test");
const assert = require("node:assert/strict");
require("../relationship-crm.js");
const api=globalThis.AllyRelationshipCRM;
test("paid history and outbound prospects stay separate",()=>{
  const a=api.draft("warm",{company:"Example agency",status:"Agency – past paid work"});
  const b=api.draft("outbound",{company:"Example prospect",status:"Qualified"});
  assert.equal(api.filterRows([a,b],"warm","",false).length,1);
  assert.equal(api.filterRows([a,b],"outbound","",false).length,1);
});
test("import is additive and deduplicates contacts",()=>{
  const a=api.draft("warm",{company:"Example",contact:"Contact",email:"Test@example.com"});
  const raw={...a,id:"other-id",email:"test@example.com"};
  const newRow=api.draft("outbound",{company:"Other",contact:"Other",email:"other@example.com"});
  const result=api.applyImport([a],[raw,newRow]);
  assert.equal(result.added.length,1);assert.equal(result.skipped.length,1);
  assert.equal(result.rows[0],a);
});
test("touch history derives last contact without making up a date",()=>{
  const r=api.cleanRecord(api.draft("warm",{company:"Example",touches:[{date:"2026-10-01",summary:"Meeting",type:"Meeting"},{date:"2026-12-01",summary:"Email",type:"Email"},{date:"2026-12-20",summary:"Internal note",type:"Note"}]}));
  assert.equal(r.lastTouch,"2026-12-01");
  assert.equal(api.cleanRecord(api.draft("warm",{company:"No touch"})).lastTouch,"");
});
test("invalid import and unsafe links are rejected",()=>{
  assert.throws(()=>api.applyImport([], [{kind:"unknown",company:"Example"}]));
  assert.throws(()=>api.cleanRecord(api.draft("warm",{company:"Example",sourceUrl:"javascript:alert(1)"})));
  assert.equal(api.isPaid({brand:"Example",commercial:{paymentStatus:"paid"}}),true);
  assert.equal(api.isPaid({brand:"SYSTEM TEST - payment",commercial:{paymentStatus:"paid"}}),false);
});
