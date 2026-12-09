const test=require("node:test");
const assert=require("node:assert/strict");
const {matches,refFor}=require("../netlify/lib/crm-assignment");
const ding=require("../netlify/lib/dingtalk-inquiry");
test("assignment card reaches only the intended user and carries no contact details",async t=>{
 let payload;
 t.mock.method(global,"fetch",async(url,opts)=>{payload=JSON.parse(opts.body);return {ok:true,json:async()=>({errcode:0,task_id:42})}});
 const lead={id:"fixture",vehicle:"fixture",assignedTo:"a",assignmentVersion:"v1",email:"private@example.invalid"};
 assert.equal((await ding.notifyAssignment(lead,"test",refFor(lead),"staff-a","https://example.invalid")).taskId,42);
 assert.equal(payload.userid_list,"staff-a");assert.equal(payload.to_all_user,false);assert.ok(!JSON.stringify(payload).includes(lead.email));
 assert.ok(matches(lead,{staff:"a",version:"v1"}));assert.ok(!matches({...lead,assignedTo:"b"},{staff:"a",version:"v1"}));
 assert.notEqual(refFor(lead),refFor({...lead,assignmentVersion:"v2"}));
});
test("delivery receipt is checked for the assigned employee",async t=>{
 t.mock.method(global,"fetch",async()=>({ok:true,json:async()=>({errcode:0,send_result:{unread_user_id_list:["staff-a"]}})}));
 assert.equal(await ding.deliveryResult("test",42,"staff-a"),"delivered");
 assert.equal(await ding.deliveryResult("test",42,"staff-b"),"pending");
});
test("same card resolves for assigned staff only and is rejected after reassignment",async t=>{
 const crm=require("../netlify/functions/crm-store"), sessions=require("../netlify/functions/admin-session");
 const outbox=require("../netlify/lib/dingtalk-outbox"), logging=require("../netlify/lib/crm-audit");
 let staff={id:"sale-a",role:"sales",dingUserId:"ding-a"};
 const lead={id:"TEST",name:"fictional",assignedTo:"sale-a",assignmentVersion:"v1",email:"fixture@example.invalid"};
 t.mock.method(sessions,"requireEmployee",async()=>staff);
 t.mock.method(crm,"readLeads",async()=>({items:[lead]}));
 t.mock.method(outbox,"openAssignmentStore",async()=>({get:async()=>({staff:"sale-a",version:"v1",recipient:"ding-a",leadId:"TEST"})}));
 t.mock.method(logging,"audit",async()=>{});
 const handler=require("../netlify/functions/admin-assignment").handler;
 const req={httpMethod:"GET",rawUrl:"https://example.invalid/api/admin/assignment?ref="+refFor(lead)};
 let result=await handler(req);assert.equal(result.statusCode,200);assert.equal(JSON.parse(result.body).item.id,"TEST");
 lead.assignedTo="sale-b";lead.assignmentVersion="v2";
 result=await handler(req);assert.equal(result.statusCode,403);assert.ok(!result.body.includes(lead.email));
 staff={id:"sale-b",role:"sales",dingUserId:"ding-b"};assert.equal((await handler(req)).statusCode,403);
});
test("assignment phone preserves customer input and asks before using a regional number", () => {
  const { assignmentPhone } = require("../netlify/lib/assignment-phone");
  const raw = "0550 12 34 56";
  assert.deepEqual(assignmentPhone({country:"Algeria", rawWhatsapp:raw}), {
    raw, suggested:"+213550123456", callingCode:"213"
  });
  for (const value of ["+213550123456", "00213550123456", "213550123456"]) {
    assert.equal(assignmentPhone({country:"Algeria",whatsapp:value}).direct, "+213550123456");
  }
  assert.deepEqual(assignmentPhone({whatsapp:raw}), {raw});
  assert.equal(assignmentPhone({email:"customer@example.invalid"}), null);
});
