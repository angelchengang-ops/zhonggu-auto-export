const test=require("node:test");
const assert=require("node:assert/strict");
const {mutateSnapshot}=require("../netlify/lib/crm-conditional-write");
const fake=require("./helpers/crm-test-store");
test("conditional writes preserve concurrent additions and retry duplicate checks",async()=>{
 const store=fake();
 const add=(id,email)=>mutateSnapshot({store,key:"leads.json",maxAttempts:80,transform:async items=>{
   if(items.some(i=>i.email===email))return {value:"duplicate"};
   return {items:[...items,{id,email}],value:"saved"};
 }});
 const jobs=Array.from({length:20},(_,i)=>add("L"+i,"fixture"+i+"@example.invalid"));
 jobs.push(add("D1","duplicate@example.invalid"),add("D2","duplicate@example.invalid"));
 const results=await Promise.all(jobs);
 assert.equal(results.filter(v=>v==="saved").length,21);
 assert.equal(results.filter(v=>v==="duplicate").length,1);
 assert.equal((await store.get("leads.json")).length,21);
});
test("conflict exhaustion and unknown response never fall back to unconditional writes",async()=>{
 let writes=0;
 const store={getWithMetadata:async()=>({etag:"v1",data:[]}),setJSON:async(key,value,condition)=>{assert.deepEqual(condition,{onlyIfMatch:"v1"});writes++;return {modified:false};}};
 await assert.rejects(mutateSnapshot({store,key:"leads.json",maxAttempts:2,transform:async()=>({items:[1],value:true})}),e=>e.statusCode===503);
 assert.equal(writes,2);
});
test("CRM concurrent creation, manual dedup and note updates use shared writer",async()=>{
 const crm=require("../netlify/functions/crm-store");
 const mem=globalThis.__ZHONGGU_CRM_MEMORY__;
 const old=mem.leads;
 mem.leads=[];
 try{
   const a={id:"fixture-a",role:"sales",name:"Fixture A"}, b={id:"fixture-b",role:"sales",name:"Fixture B"};
   const make=(actor,email)=>crm.createLead({email,assignedTo:actor.id,source:"manual"},{},{kind:"manual",manualActor:actor});
   const [one,two]=await Promise.all([make(a,"same@example.invalid"),make(b,"SAME@example.invalid")]);
   assert.equal([one,two].filter(v=>v.contactConflict).length,1);
   assert.equal((await crm.readLeads()).items.length,1);
   const lead=(one.lead||two.lead);
   const owner=lead.assignedTo===a.id?a:b;
   await Promise.all([crm.updateLead(lead.id,{note:"first"},owner),crm.updateLead(lead.id,{note:"second"},owner),crm.createLead({email:"website@example.invalid",name:"Website fixture"})]);
   const items=(await crm.readLeads()).items;
   assert.equal(items.length,2);
   assert.deepEqual(items.find(i=>i.id===lead.id).notes.map(n=>n.text).sort(),["first","second"]);
 }finally{mem.leads=old;}
});

test("50 simultaneous requests never lose acknowledged records; conflicts can be retried",async()=>{
 const store=fake();
 const add=id=>mutateSnapshot({store,key:"leads.json",transform:async items=>{
   if(items.some(i=>i.id===id))return {value:"saved"};
   return {items:[...items,{id}],value:"saved"};
 }});
 const ids=Array.from({length:50},(_,i)=>"load-"+i);
 const first=await Promise.allSettled(ids.map(add));
 const stored=await store.get("leads.json");
 assert.equal(stored.length,first.filter(v=>v.status==="fulfilled").length);
 for(let i=0;i<ids.length;i++){
   if(first[i].status==="fulfilled")assert.ok(stored.some(v=>v.id===ids[i]));
   else {assert.equal(first[i].reason.statusCode,503);await add(ids[i]);}
 }
 const final=await store.get("leads.json");
 assert.equal(final.length,50);
 assert.equal(new Set(final.map(i=>i.id)).size,50);
});
