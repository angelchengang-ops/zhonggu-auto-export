const test=require("node:test");
const assert=require("node:assert/strict");
const {createOutbox}=require("../netlify/lib/dingtalk-outbox");
const assignment=require("../netlify/lib/crm-assignment");
const memory=require("./helpers/crm-test-store");
const crm=require("../netlify/functions/crm-store");
const pg=require("../netlify/lib/crm-postgres");
const employees=require("../netlify/lib/employees");
const follow=require("../netlify/lib/followup");

function storeFixture(){
  const store=memory();
  const write=store.setJSON;
  const deleted=new Set();
  store.delete=async key=>deleted.add(key);
  store.setJSON=async(key,...args)=>{
    const result=await write(key,...args);
    return {...result,etag:(await store.getWithMetadata(key)).etag};
  };
  store.list=async function*({prefix}){
    yield {blobs:[...store.keys].filter(k=>k.startsWith(prefix)&&!deleted.has(k)).map(key=>({key}))};
  };
  store.keys=new Set();
  const save=store.setJSON;
  store.setJSON=async(key,...args)=>{store.keys.add(key);return save(key,...args);};
  return store;
}

test("durable handoff, browser close, concurrent polls, receipt and superseded assignments",async t=>{
  let now=Date.now(),sent=0,tokens=0;
  const lead={id:"QA-A",assignmentVersion:"a",assignedTo:"sales-a"};
  const binding={staff:"sales-a",version:"a",recipient:"fixture"};
  const store=storeFixture();
  const transport={
    getAccessToken:async()=>{tokens++;return "fixture";},
    notifyAssignment:async()=>{sent++;return {taskId:1};},
    deliveryResult:async()=>"delivered"
  };
  t.mock.method(employees,"directory",async()=>store);
  t.mock.method(employees,"snapshot",async()=>({users:[{id:"sales-a",active:true,dingUserId:"fixture"}]}));
  const scopes=[];
  t.mock.method(pg,"mode",async()=>"postgres");
  t.mock.method(pg,"rpc",async request=>{
    if(request.op==="getMeta")return {};
    if(request.op==="marked")return [];
    if(request.op!=="snapshot")throw Error("unexpected write");
    scopes.push(request.scope);
    return {items:[lead]};
  });
  const worker=createOutbox(store,transport,()=>now);
  const queued=await assignment.notify({},lead,{defer:true});
  assert.equal(queued.state,"queued");
  now=Date.now();
  const key=queued.ref;
  assert.equal(key,assignment.refFor(lead));
  assert.equal((await store.get("assignments/"+key)).staff,lead.assignedTo);
  assert.ok(await store.get("pending/"+key));
  assert.equal(tokens,0);
  await Promise.all([worker.process(key),worker.process(key),worker.sweep()]);
  assert.equal(sent,1);
  assert.equal((await assignment.status(store,key)).state,"accepted");
  assert.deepEqual(scopes,[{kind:"ids",ids:[lead.id]}]);
  now+=65000;
  await worker.sweep();
  assert.equal((await assignment.status(store,key)).state,"delivered");
  assert.equal((await assignment.notify({},lead,{defer:true})).state,"delivered");
  assert.equal(sent,1);
  lead.assignmentVersion="b";
  const second=await worker.enqueue(lead,{...binding,version:"b"},{defer:true});
  lead.assignmentVersion="c";
  await worker.sweep();
  assert.equal((await assignment.status(store,second.ref)).state,"failed");
  assert.equal(sent,1);
  await worker.enqueue(lead,{...binding,version:"c"},{defer:true});
  await worker.sweep();
  assert.equal(sent,2);
});

test("task page and dashboard share one scoped snapshot; no hidden fields, test leads or foreign leads",async t=>{
  const now=Date.now();
  const make=(id,owner)=>follow.reset({id,assignedTo:owner,name:id,email:"qa@example.invalid",
    createdAt:new Date(now).toISOString(),source:"manual",status:"assigned",raw:{value:"private"}},now);
  const items=[make("own","a"),make("other","b"),{...make("test","a"),is_test:true}];
  let reads=0;
  t.mock.method(crm,"readLeads",async()=>{reads++;return {items};});
  const {pageOfInquiries}=require("../netlify/lib/inquiry-search");
  const query=new URLSearchParams("due=tasks&overview=1&leadType=all");
  const result=await pageOfInquiries({id:"a",role:"sales"},query,1,50);
  assert.equal(reads,1);
  assert.deepEqual(result.items.map(i=>i.id),["own"]);
  assert.deepEqual(result.overview.items.map(i=>i.id),["own"]);
  assert.deepEqual(result.overview.tasksByOwner,{});
  assert.doesNotMatch(JSON.stringify(result),/private|example.invalid|other/);
  const admin=await pageOfInquiries({role:"admin"},query,1,1);
  assert.equal(admin.total,2);
  assert.equal(admin.items.length,1);
  assert.deepEqual(Object.keys(admin.overview.tasksByOwner),["a","b"]);
  assert.equal(admin.overview.items.length,2);
  assert.equal(reads,2);
});
