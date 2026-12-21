const test=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const follow=require("../netlify/lib/followup");
const save=require("../netlify/lib/crm-followup-save");
const pg=require("../netlify/lib/crm-postgres");
const crm=require("../netlify/functions/crm-store");
const audit=require("../netlify/lib/crm-audit");
const actor={id:"s1",role:"sales",name:"QA"};
function isolate(t){
  for(const [key,value] of Object.entries({CRM_STORAGE_KEY:"x".repeat(40),CRM_STORAGE_URL:"https://storage.invalid/crm-storage/v1"})){
    const old=process.env[key];process.env[key]=value;
    t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
  }
  t.mock.method(pg,"mode",async()=>"postgres");
}
test("safe reads and deduplicated follow-ups retry, legacy writes and conflicts do not",async t=>{
  isolate(t);
  t.mock.method(console,"warn",()=>{});
  for(const op of ["snapshot","appendFollowup","commit","mark"]){
    let n=0;
    const result=pg.rpc({op,note:{requestId:"fixture"}},async()=>{
      if(++n===1)throw Object.assign(new Error("unreachable"),{code:"ECONNECTTIMEOUT"});
      return {status:200,data:"ok"};
    });
    if(["commit","mark"].includes(op)){await assert.rejects(result,{statusCode:503});assert.equal(n,1);}
    else{assert.equal(await result,"ok");assert.equal(n,2);}
  }
  let n=0;
  await assert.rejects(pg.rpc({op:"snapshot"},async()=>{n++;return {status:409};}),{statusCode:409});
  assert.equal(n,1);
});

test("one bundled read, one version-guarded follow-up, lost reply, stale owner and task flags",async t=>{
  isolate(t);
  const now=Date.now();
  let row=follow.reset({id:"qa",status:"assigned",assignedTo:actor.id,notes:[{text:"old note"}],
    email:"qa@example.invalid",updatedAt:new Date(now).toISOString(),source:"manual"},now);
  let ops=[],version=1,marked=[];
  const snapshot=()=>({version:String(version),items:[structuredClone(row)],registry:{},marked,followupProtocol:1});
  t.mock.method(pg,"rpc",async q=>{
    ops.push(q.op);
    if(q.op==="snapshot"){assert.ok(q.includeFlags);return snapshot();}
    assert.equal(q.op,"appendFollowup");
    if(save.replay(row,q.note,actor))return {...snapshot(),replayed:true};
    if(q.version!==String(version))throw Object.assign(new Error("stale"),{statusCode:409});
    row={...row,...q.patch,notes:row.notes.concat(q.note)};version++;
    return {...snapshot(),replayed:false};
  });
  const one=(await crm.readLeads({id:"qa"})).items[0];
  assert.deepEqual(ops,["snapshot"]);
  const context=save.context(one,actor);
  const request={requestId:crypto.randomUUID(),version:follow.version(one),context,result:"silent",note:"waiting"};
  assert.ok(context);
  assert.equal(save.unpack(context,"other",actor),undefined);
  assert.equal(save.unpack(context,"qa",{...actor,id:"other"}),undefined);
  assert.equal(save.unpack("xxxx"+context.slice(4),"qa",actor),undefined);
  const fresh=await crm.recordFollowup("qa",request,actor);
  assert.deepEqual(ops,["snapshot","appendFollowup"]);
  assert.equal(fresh.after.notes[0].text,"old note");
  const replay=await crm.recordFollowup("qa",request,actor);
  assert.equal(replay.replayed,true);
  assert.equal(row.notes.length,2);
  assert.equal(row.followup.streak,1);
  await assert.rejects(crm.recordFollowup("qa",{...request,note:"changed"},actor),{statusCode:409});
  await assert.rejects(crm.recordFollowup("qa",{...request,requestId:crypto.randomUUID()},actor),{statusCode:409});
  const followAgain=await crm.recordFollowup("qa",{...request,requestId:crypto.randomUUID(),
    version:follow.version(fresh.after),context:save.context(fresh.after,actor)},actor);
  assert.equal(followAgain.after.followup.streak,2);
  marked=["qa"];
  const isolated=(await crm.readLeads({id:"qa"})).items[0];
  assert.equal(isolated.is_test,true);
  assert.equal(save.context(isolated,actor),undefined);
});
test("acknowledgement loss retains one audit key",async()=>{
  const keys=new Set();
  const store={async setJSON(k,v,options){assert.ok(options.onlyIfNew);keys.add(k);}};
  const receipt={requestId:crypto.randomUUID(),createdAt:new Date().toISOString()};
  for(let i=0;i<3;i++)await audit.record(store,actor,"修改询盘","test",{},receipt);
  assert.equal(keys.size,1);
});