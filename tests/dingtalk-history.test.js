const test=require("node:test");
const assert=require("node:assert/strict");
const history=require("../netlify/lib/dingtalk-history");
const ding=require("../netlify/lib/dingtalk-inquiry");
const {createOutbox}=require("../netlify/lib/dingtalk-outbox");
const time=Date.parse("2026-12-17T13:10:00+08:00");
const key="a".repeat(64);
const card={title:"午后跟进进度",target:"fake-binding",lines:["工作量","剩余任务"],link:"crm_tasks_due",recipientName:"测试员工"};
function memory(){
  const store=require("./helpers/crm-test-store")();
  const put=store.setJSON;
  store.setJSON=async(k,v,c)=>{
    const result=await put(k,v,c);
    return {...result,etag:(await store.getWithMetadata(k)).etag};
  };
  store.delete=async()=>{};
  return store;
}
test("actual card snapshot and separate receipt time, without credentials, binding or deep link",async t=>{
  const store=memory(),empty=memory();
  const open=async(_,name)=>name.includes("followup")?store:empty;
  const read=async()=> (await history.read({},"2026-12-17","",open)).entries;
  let clock=time,requests=[];
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    requests.push(JSON.parse(init.body).msg.action_card);
    return {ok:true,json:async()=>({errcode:0,task_id:1})};
  });
  const transport={getAccessToken:async()=>"FAKE-TOKEN",notifyReminder:ding.notifyReminder,
    deliveryResult:async()=>"delivered"};
  const box=createOutbox(store,transport,()=>clock,async()=>card);
  await box.enqueueReminder(key);
  await Promise.all([box.process(key),box.process(key)]);
  assert.equal(requests.length,1);
  let [row]=await read();
  assert.equal(row.body,requests[0].markdown);
  assert.equal(row.button,requests[0].single_title);
  assert.equal(row.state,"accepted");
  assert.equal(row.recipient,card.recipientName);
  assert.equal(row.time,time);
  assert.doesNotMatch(JSON.stringify(row),/FAKE-TOKEN|fake-binding|https:|taskId/);
  clock+=300000;
  await box.process(key);
  [row]=await read();
  assert.equal(row.state,"delivered");
  assert.equal(row.finishedAt,clock);
  assert.equal(row.time,time);
  assert.equal(requests.length,1);
});
test("recording failure is safe to retry, ambiguous transport failure is not",async t=>{
  const store=memory();
  let calls=0;
  t.mock.method(globalThis,"fetch",async()=>{calls++;throw Error("unknown")});
  const put=store.setJSON;
  store.setJSON=async(k,...args)=>{
    if(k.startsWith("send-history/"))throw Error("unavailable");
    return put(k,...args);
  };
  let clock=time;
  const box=createOutbox(store,{getAccessToken:async()=>"test",notifyReminder:ding.notifyReminder},()=>clock,async()=>card);
  await box.enqueueReminder(key);
  await box.process(key);
  assert.equal(calls,0);
  assert.equal((await store.get("jobs/"+key)).state,"queued");
  store.setJSON=put;clock+=300000;
  await box.process(key);
  clock+=3600000;
  await box.process(key);
  assert.equal(calls,1);
  assert.equal((await store.get("jobs/"+key)).state,"uncertain");
});
test("inquiry and assignment archive what DingTalk receives, without persisting action URLs",async t=>{
  const sent=[],snapshots=[];
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    sent.push(JSON.parse(init.body).msg.action_card);
    return {ok:true,json:async()=>({errcode:0,task_id:123})};
  });
  const lead={id:"QA-D",email:"mock@example.invalid",message:"hello",vehicle:"Demo"};
  const log=async c=>snapshots.push(c.markdown);
  await ding.notifyInquiry(lead,"fixture",key,log);
  await ding.notifyAssignment(lead,"fixture",key,"test","https://example.invalid",log);
  assert.deepEqual(snapshots,sent.map(c=>c.markdown));
  assert.equal(snapshots.length,2);
});
test("Beijing day, paging, failed retry and missing receipt isolation",async()=>{
  const store=memory(),empty=memory(),open=async(_,name)=>name.includes("followup")?store:empty;
  const when=Date.parse("2026-12-16T16:00:00Z");
  for(let i=0;i<21;i++){
    const id=i.toString(16).padStart(64,"0");
    await history.record(store,id,1,when+i,{title:"QA",markdown:"Card"},"Staff","demo");
    if(i)await store.setJSON("jobs/"+id,{state:"delivered",attempts:i===20?2:1,finishedAt:time});
  }
  const page=await history.read({},"2026-12-17","",open);
  assert.equal(page.entries.length,20);
  assert.equal(page.entries[0].state,"failed");
  assert.equal(page.entries[1].state,"delivered");
  const last=await history.read({},"2026-12-17",page.after,open);
  assert.equal(last.entries.length,1);
  assert.equal(last.entries[0].state,"uncertain");
  assert.equal(last.after,null);
  assert.equal((await history.read({},"2026-12-16","",open)).entries.length,0);
});
test("notification history stays admin-only, including direct URL and preview requests",async t=>{
  const session=require("../netlify/functions/admin-session");
  const path=require.resolve("../netlify/functions/admin-audit");
  const old=require.cache[path],context=process.env.CONTEXT;
  t.after(()=>{if(old)require.cache[path]=old;else delete require.cache[path];
    if(context===undefined)delete process.env.CONTEXT;else process.env.CONTEXT=context});
  delete require.cache[path];
  let role="sales",calls=0;
  t.mock.method(session,"requireEmployee",async()=>({role}));
  t.mock.method(history,"read",async()=>{calls++;return {entries:[]}});
  const {handler}=require(path);
  const run=(extra="")=>handler({httpMethod:"GET",rawUrl:"https://example.invalid/api/admin/audit?notifications=1&date=2026-12-17"+extra});
  process.env.CONTEXT="production";
  assert.equal((await run()).statusCode,403);
  role="supervisor";assert.equal((await run()).statusCode,403);
  role="admin";process.env.CONTEXT="deploy-preview";
  assert.equal((await run()).statusCode,403);
  process.env.CONTEXT="production";
  assert.equal((await run("&after=bad")).statusCode,400);
  assert.equal(calls,0);
  const res=await run();
  assert.equal(res.statusCode,200);
  assert.equal(res.headers["Cache-Control"],"no-store");
  assert.equal(calls,1);
});