const test = require("node:test");
const assert = require("node:assert/strict");
const {mutateRows} = require("../netlify/lib/crm-postgres");
const {register} = require("../netlify/lib/crm-intake");
const fake = require("./helpers/crm-test-store");

test("Postgres re-reads the changed row and preserves simultaneous follow-ups", async () => {
  let row={id:"test",notes:[]}, version=0;
  async function send(req) {
    if(req.op==="snapshot")return {items:[structuredClone(row)],version};
    assert.deepEqual(req.scope,{kind:"ids",ids:["test"]});
    if(req.version!==version)return {modified:false};
    [row]=req.records;version++;
    return {modified:true};
  }
  await Promise.all(["a","b"].map(note=>mutateRows(items=>{
    items[0].notes.push(note);
    return {items,value:true};
  },{kind:"ids",ids:["test"]},send)));
  assert.deepEqual(row.notes.sort(),["a","b"]);
});
test("Netlify retains the original receipt when 50 accepted submissions race",async()=>{
  const store=fake();
  const source={submissionId:"fixture",email:"someone@example.invalid",name:"fixture",replyChannel:"email"};
  const results=await Promise.all(Array.from({length:50},(_,i)=>register(store,{...source,id:"id"+i})));
  assert.equal(results.filter(r=>!r.duplicate).length,1);
  assert.equal(new Set(results.map(r=>r.lead.id)).size,1);
  assert.equal((await store.list({prefix:"pg-intake/pending/"})).blobs.length,1);
});
