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