// Both sides of the PostgreSQL integration check use the same invented records.
const fs = require("node:fs");
const crm = require("../netlify/functions/crm-store");
const {projectBatch} = require("../netlify/lib/inquiry-search");
const {summary} = require("../netlify/lib/crm-audit");
const recovery = require("../scripts/lib/approved-test-recovery");
const target = recovery.TARGETS[1];
const registry = {batch:recovery.BATCH, entries:{[target.id]:{testId:target.testId}}};
const date = crm.shanghaiStartOfDay();
const records = [
  {id:"a", customer_name:"Alpha_%", market_country:"Russia", sales_id:"S1", car_type:"Coolray", source:"website", email:"a@fixture.invalid"},
  {id:"b", name:"Бета", source:"manual", assignedTo:"S2", status:"pending", email:"b@fixture.invalid"},
  {id:"c", name:"Marked", source:"website", assignedTo:"S1", note:"private note"},
  {id:"d", name:"Fixture", isTest:true, testId:"T1", testType:"fixture"},
  {id:"e", source:"whatsapp_click", eventType:"click"},
  {id:"f", name:"أحمد", source_entry:"car_sourcing", assignedTo:"S1", rawWhatsapp:"+1234567", whatsappReview:"pending", email:"f@fixture.invalid"},
  {id:target.id, name:"[AUTO TEST] Daily Inquiry Check", country:"Automation Test", whatsapp:"00000000", vehicle:"[AUTO TEST]", createdAt:target.day+"T12:00:00Z"}
].map((row,i)=>({createdAt:new Date(+date+(i-2)*3600000).toISOString(), ...row}));
const actor = {id:"admin_chen",role:"admin"};
const staff = {id:"S1",role:"sales"};
const marks = new Set(["c"]);
const items = records.map(row=>crm.classifyLead(recovery.applyIsolation(crm.normalizeLead(row),registry), marks.has(row.id)))
  .sort((a,b)=> Date.parse(b.createdAt)-Date.parse(a.createdAt));
const cases = [];
for (const user of [actor,staff]) {
  for (const query of ["leadType=all","leadType=website","leadType=manual","leadType=whatsapp","source=website","source=manual","source=invalid","status=pending","market=Russia","assignedTo=S2","replyChannel=email","entry=car_sourcing","q=ALPHA_%25","q=бета","q=أحمد","q=missing","is_test=true","is_test=true&testId=T1","range=today","range=yesterday","range=last7","range=month"]) {
    const params = new URLSearchParams(query);
    const customersOnly = params.get("leadType")==="all";
    const visible = user.role==="admin" ? items : items.filter(row=>!row.is_test && row.assignedTo===user.id);
    const matches = crm.filterLeads(visible,params).filter(row=>!customersOnly || crm.sourceTypeOf(row)!=="whatsapp_click");
    const size=2;
    for(const page of [1,2,90]){
      const current=Math.min(page,Math.max(1, Math.ceil(matches.length/size)));
      cases.push({request:{page,size,actor:user,filters:crm.inquiryFilters(params,customersOnly)},
        expected:{total:matches.length,page:current,items:matches.slice((current-1)*size,current*size).map(summary)}});
    }
  }
}
if (process.argv[2] === "project") process.stdout.write(JSON.stringify(projectBatch(JSON.parse(fs.readFileSync(0,"utf8")))));
else process.stdout.write(JSON.stringify({records,registry,marks:[...marks],cases}));
