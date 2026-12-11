const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const {createRequire} = require("node:module");
const storePath = require.resolve("../netlify/functions/crm-store");
const sandbox = {module:{exports:{}}, require:createRequire(storePath), process:{env:{}}, URL, URLSearchParams, structuredClone};
vm.runInNewContext(fs.readFileSync(storePath,"utf8"),sandbox);
const crm = sandbox.module.exports;

test("marking and restoring preserves the original inquiry and isolates it from business views", async () => {
  const seed = {id:"INQ-fixture", name:"Fixture", createdAt:"2026-07-09T00:00:00Z", updatedAt:"2026-07-09T00:00:00Z", status:"quoted", assignedTo:"staff-fixture", notes:[], vehicle:"Fixture model"};
  sandbox.__ZHONGGU_CRM_MEMORY__.leads = [seed, {id:"AUTO-fixture", is_test:true, test_id:"AUTO-fixture"}];
  const before = (await crm.readLeads()).items.find(i => i.id === seed.id);
  await crm.setManualTest(seed.id,true);
  await crm.setManualTest(seed.id,true);
  const {items} = await crm.readLeads();
  assert.equal(crm.filterLeads(items,new URLSearchParams()).length,0);
  assert.equal(crm.filterLeads(items,new URLSearchParams("is_test=true")).length,2);
  assert.equal(crm.buildStats(items).synthetic.total,2);
  assert.equal(items.find(i=>i.id===seed.id).assignedTo,"");
  await assert.rejects(crm.updateLead(seed.id,{status:"won"}),{statusCode:403});
  await assert.rejects(crm.setManualTest("AUTO-fixture",false),{statusCode:409});
  await crm.setManualTest(seed.id,false);
  assert.deepEqual((await crm.readLeads()).items.find(i=>i.id===seed.id),before);
});
test("only the primary login may mark and restore", async () => {
  const session=require("../netlify/functions/admin-session");
  const path=require.resolve("../netlify/functions/admin-inquiries");
  let root=false;
  const source=fs.readFileSync(path,"utf8");
  const exports={};
  vm.runInNewContext(source,{exports,URL,URLSearchParams,require(name){
    if(name==="./admin-session")return {...session,requireEmployee:async()=>({role:"admin"}),getAdminUser:()=>root?{}:null};
    if(name==="./crm-store")return crm;
    if(name.includes("crm-audit"))return {audit:async()=>{}};
    if(name.includes("crm-assignment"))return {};
    if(name==="../lib/whatsapp-username-url")return createRequire(path)(name);
    throw Error(name);
  }});
  for(const enabled of [true,false]){
    const event={httpMethod:"POST",path:"/api/admin/inquiries/INQ-fixture/test-classification",body:JSON.stringify({enabled})};
    root=false;
    assert.equal((await exports.handler(event)).statusCode,403);
    root=true;
    assert.equal((await exports.handler(event)).statusCode,200);
  }
});

test("quick assignment does not replace a previously assigned employee", async () => {
  const lead = {id:"INQ-assigned-fixture", assignedTo:"sales_zheng", status:"assigned"};
  sandbox.__ZHONGGU_CRM_MEMORY__.leads = [lead];
  await assert.rejects(crm.updateLead(lead.id, {
    assignedTo:"admin_chen", onlyIfUnassigned:true
  }, {role:"admin"}), {statusCode:409});
  assert.equal((await crm.readLeads()).items.find(item => item.id === lead.id).assignedTo, "sales_zheng");
});
