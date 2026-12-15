const {test}=require("node:test");
const assert=require("node:assert/strict");
const pg=require("../netlify/lib/crm-postgres");
const crm=require("../netlify/functions/crm-store");
const profile=require("../netlify/lib/customer-profile");
const {assignmentPhone}=require("../netlify/lib/assignment-phone");
const {createHandler}=require("../netlify/functions/dingtalk-inbox");
const sales={id:"fixture-sales",name:"Test sales",role:"sales"};
const admin={id:"fixture-admin",name:"Test admin",role:"admin"};
const sample=()=>crm.normalizeLead({id:"QA-PROFILE",name:"Before",assignedTo:sales.id,
  source:"manual",sourceChannel:"sales_self_entry",country:"Spain",market:"Other",vehicle:"A",
  whatsappReview:"pending",rawWhatsapp:"+225 00000000",assignmentVersion:"one",
  note:"unchanged",message:"initial inquiry",status:"waiting"});

test("four CRM customer types, optional company, public input isolation and preservation",()=>{
  const forged={customerType:"汽车经销商",companyName:"Injected",source:"manual"};
  for(const kind of ["website","whatsapp_click"]){
    const publicLead=crm.normalizeLead(forged,{}, {kind});
    assert.equal(profile.detail(publicLead,sales).customerType,"待确认");
    assert.equal(publicLead.companyName,undefined);
  }
  for(const customerType of ["待确认","个人客户","汽车经销商","其他"]){
    const fields=profile.customerInfo({customerType,companyName:"  测试汽车 & Co  "});
    const lead=crm.normalizeLead({...sample(),...fields},{},{kind:"manual",manualActor:sales});
    const reread=crm.normalizeLead(lead);
    assert.equal(reread.customerType,customerType);
    assert.equal(reread.companyName,"测试汽车 & Co");
  }
  const original=sample();
  for(const changes of [{customerType:"贸易公司"},{customerType:"企业终端客户"},{customerType:""},
    {customerType:null},{companyName:42},{companyName:"a\nb"},{companyName:"x".repeat(181)}]){
    assert.throws(()=>profile.customerInfo(changes));
    assert.throws(()=>profile.edit(original,{version:profile.version(original),changes},sales,[]));
  }
  assert.deepEqual(profile.customerInfo({}),{customerType:"待确认",companyName:""});
});

test("profile validates edits, does not infer a pending number or change ownership",()=>{
  const current=sample();
  const edit=(changes,opts={})=>profile.edit(current,{changes,version:profile.version(current),...opts},sales,[]);
  for(const changes of [{name:""},{whatsapp:"555"},{whatsapp:""},{whatsappUsername:"@123456"},
    {country:"a\nb"},{email:"bad"},{quantity:"-2"},{quoteType:"other"},{whatsapp:"missing"},
    {source:"manual"},{assignedTo:"other"},{status:"won"},{message:"overwrite"},{raw:{}},{profileRecord:{}},
    {is_test:true},{name:"Before"}])assert.throws(()=>edit(changes));
  const updated=edit({country:"France",vehicle:"B",quoteType:"CIF",quantity:"3",destinationPort:"Test",language:"fr",market:"Europe"});
  assert.equal(updated.rawWhatsapp,current.rawWhatsapp);
  assert.equal(updated.whatsappReview,"pending");
  assert.equal(assignmentPhone(updated).needsReview,true);
  assert.equal(updated.status,"waiting");
  assert.equal(updated.assignedTo,sales.id);
  assert.equal(updated.assignmentVersion,"one");
  assert.equal(updated.interestedModel,"B");
  assert.equal(updated.fobOrCif,"CIF");
  const local=edit({whatsapp:"٢٠٢٥٥٥٠١٠٠"},{callingCode:"+1"});
  assert.equal(local.whatsapp,"12025550100");
  assert.equal(local.country,"Spain");
  assert.equal(local.market,"Other");
  assert.equal(edit({whatsapp:"００１２０２５５５０１０１"}).whatsapp,"12025550101");
  assert.equal(edit({whatsapp:"",email:"qa@example.invalid"}).replyChannel,"email");
  assert.equal(edit({whatsappUsername:"QA.user"}).whatsappUsername,"@QA.user");
  assert.equal(crm.normalizeLead({profileRecord:updated.profileRecord},{},{kind:"website"}).profileRecord,undefined);
});

test("WhatsApp exception binds an explicit international destination to the original number and review",()=>{
  const original=sample();
  const input={action:"verify",version:profile.version(original),number:"+225 89 00 00 00",confirmed:true};
  const verify=(overrides={},actor=sales,others=[])=>profile.reviewWhatsapp(original,{...input,...overrides},actor,others);
  for(const number of ["89000000","123","+1 23","+9991234567","+225000@invalid","++22589000000","https://wa.me/abc","+1234567890123456"])
    assert.throws(()=>verify({number}));
  for(const bad of [{confirmed:false},{action:"skip"},{version:"stale"},{assignedTo:"other"},{actorId:"spoof"}])
    assert.throws(()=>verify(bad));
  assert.throws(()=>verify({}, {...sales,id:"other"}));
  assert.throws(()=>verify({}, {...sales,role:"supervisor"}));
  assert.throws(()=>verify({},sales,[{id:"elsewhere",whatsapp:"22589000000"}]));
  const saved=crm.normalizeLead(verify());
  assert.equal(saved.whatsapp,"22589000000");
  assert.equal(saved.rawWhatsapp, original.rawWhatsapp);
  assert.equal(saved.whatsappReview,"manual_verified");
  assert.equal(saved.profileRecord.verification.actorId,sales.id);
  assert.ok(saved.profileRecord.verification.at);
  assert.equal(assignmentPhone(saved).direct,"+22589000000");
  assert.equal(crm.normalizeLead({...saved,whatsapp:"12025550100"}).whatsappReview,"pending");
  assert.equal(crm.normalizeLead(saved,{},{kind:"website"}).whatsapp,"");
  assert.equal(crm.normalizeLead({...saved,profileRecord:null}).whatsapp,"");
  assert.equal(profile.detail(saved,sales).profileRecord,undefined);
  assert.equal(profile.detail(saved,admin).profileRecord.history[0].actorId,sales.id);
  const revised=crm.normalizeLead(profile.edit(saved,{version:profile.version(saved),changes:{name:"Revised"}},sales,[]));
  assert.equal(revised.whatsappReview,"manual_verified");
  const replaced=crm.normalizeLead(profile.edit(revised,{version:profile.version(revised),changes:{whatsapp:"+12025550199"}},sales,[]));
  assert.equal(replaced.whatsappReview,"format_valid");
  assert.equal(replaced.profileRecord.verification,undefined);
  assert.equal(replaced.profileRecord.original.whatsapp,original.rawWhatsapp);
});

test("profile API retries on conflicts, protects history and returns current contact for CRM and DingTalk",async t=>{
  const session=require("../netlify/functions/admin-session");
  const audit=require("../netlify/lib/crm-audit");
  const events=[];
  let actor=sales, conflict=false;
  const rows=[sample(),crm.normalizeLead({id:"QA-other",assignedTo:"elsewhere",email:"other@example.invalid"}),
    crm.normalizeLead({id:"QA-web",source:"website",assignedTo:sales.id,email:"old@example.invalid"}),
    {...sample(),id:"QA-click",source:"whatsapp_click",sourceType:"whatsapp_click"},
    {...sample(),id:"QA-marked"},{...sample(),id:"QA-test",is_test:true}];
  const send=async req=>{
    if(req.op==="getMeta")return {};
    if(req.op==="marked")return ["QA-marked"];
    if(req.op==="snapshot")return {version:"1",items:structuredClone(rows.filter(l=>req.scope.kind==="all" || req.scope.ids.includes(l.id)))};
    assert.equal(req.op,"commit");
    assert.equal(req.records.length,1);
    if(conflict){conflict=false;rows[0].assignedTo="elsewhere";return {modified:false};}
    const result=req.records[0];
    const index=rows.findIndex(row=>row.id===result.id);
    if(index===-1)rows.push(structuredClone(result));
    else rows[index]=structuredClone(result);
    return {modified:true};
  };
  const mutate=pg.mutateRows;
  t.mock.method(pg,"mode",async()=>"postgres");
  t.mock.method(pg,"rpc",send);
  t.mock.method(pg,"mutateRows",(fn,scope)=>mutate(fn,scope,send));
  t.mock.method(audit,"audit",async(e,u,kind,id,data)=>events.push({kind,id,data}));
  // Exercise the real handler regardless of module load order, with a local session stub.
  const path=require.resolve("../netlify/functions/admin-inquiries");
  const previous=require.cache[path];
  delete require.cache[path];
  t.after(()=>{delete require.cache[path];if(previous)require.cache[path]=previous;});
  t.mock.method(session,"requireEmployee",async()=>actor);
  const {handler}=require(path);
  async function call(id,action="",data){
    const res=await handler({httpMethod:data?"POST":"GET",path:"/api/admin/inquiries/"+id+action,
      headers:{"content-type":"application/json"},body:JSON.stringify(data)});
    return {status:res.statusCode,...JSON.parse(res.body)};
  }
  t.mock.method(require("../netlify/lib/dingtalk-outbox"),"queueInquiry",async()=>{});
  const manual={name:"Demo",customerType:"汽车经销商",companyName:"  Company X  ",email:"dealer@example.invalid"};
  assert.equal((await call("","",{...manual,customerType:"贸易公司"})).status,400);
  const created=await call("","",manual);
  assert.equal(created.status,200);
  const stored=(await call(created.inquiry.id)).inquiry;
  assert.equal(stored.companyName,"Company X");
  assert.equal(stored.customerType,manual.customerType);
  assert.equal(stored.assignedTo,sales.id);
  const revised=await call(stored.id,"/profile",{version:stored.profileVersion,changes:{companyName:"Company Y"}});
  assert.equal(revised.inquiry.assignedAt,stored.assignedAt);
  assert.equal(revised.inquiry.task.due,stored.task.due);
  assert.equal(revised.inquiry.customerType,stored.customerType);
  const legacy=(await call("QA-web")).inquiry;
  assert.equal(legacy.customerType,"待确认");
  assert.equal(rows[2].customerType,undefined);
  const modify=(version,changes)=>call("QA-web","/profile",{version,changes});
  const classified=await modify(legacy.profileVersion,{customerType:"汽车经销商",companyName:"  Test & Motors  "});
  assert.equal(classified.status,200);
  assert.equal(classified.inquiry.companyName,"Test & Motors");
  assert.equal(classified.inquiry.profileRecord,undefined);
  assert.equal((await modify(legacy.profileVersion,{companyName:"Stale"})).status,409);
  assert.equal((await call("QA-web")).inquiry.customerType,"汽车经销商");
  assert.deepEqual(rows[2].profileRecord.history[0].changes.customerType,["待确认","汽车经销商"]);
  assert.equal(rows[2].profileRecord.history[0].actorId,sales.id);
  assert.equal(JSON.stringify(events).includes("Test & Motors"),false);
  const cleared=await modify(classified.inquiry.profileVersion,{companyName:"",customerType:"待确认"});
  assert.equal(cleared.inquiry.companyName,"");
  assert.equal(cleared.inquiry.customerType,"待确认");
  assert.equal((await call("QA-web")).inquiry.companyName,"");
  assert.equal((await call("QA-other","/profile",{changes:{customerType:"其他"}})).status,404);
  const id=rows[0].id;
  const get=async()=> (await call(id)).inquiry;
  const initial=(await get()).profileVersion;
  const review=(body,target=id)=>call(target,"/whatsapp-review",body);
  const confirm={action:"verify",number:"+225 89 00 00 00",confirmed:true,version:initial};
  assert.equal((await call(id,"/contact-whatsapp",{})).status,400);
  assert.equal((await review(confirm,"QA-other")).status,404);
  assert.equal((await review(confirm,"QA-marked")).status,403);
  assert.equal((await review(confirm,"QA-click")).status,403);
  assert.equal((await review({...confirm,confirmed:false})).status,400);
  assert.equal((await review({...confirm,assignedTo:"other"})).status,400);
  const verified=await review(confirm);
  assert.equal(verified.status,200);
  assert.equal(verified.summary.whatsappReview,"manual_verified");
  assert.equal(verified.summary.replyChannel,"whatsapp");
  assert.equal(verified.summary.whatsapp,undefined);
  assert.equal(verified.inquiry.status,"waiting");
  assert.equal(verified.inquiry.assignedTo,sales.id);
  assert.equal((await review(confirm)).status,409);
  const fresh=await get();
  assert.equal(fresh.whatsapp,"22589000000");
  assert.equal(fresh.rawWhatsapp,sample().rawWhatsapp);
  assert.ok((await call(id,"/contact-whatsapp",{})).url.startsWith("https://wa.me/22589000000?"));
  assert.equal((await call(id,"/note",{note:"unchanged"})).inquiry.whatsappReview,"manual_verified");
  actor=admin;
  const reviewed=await get();
  assert.equal(reviewed.profileRecord.history[0].actorId,sales.id);
  const undone=await review({action:"revoke",version:reviewed.profileVersion});
  assert.equal(undone.inquiry.whatsappReview,"pending");
  assert.equal(undone.inquiry.whatsapp,"");
  assert.equal(undone.inquiry.profileRecord.history[1].actorId,admin.id);
  assert.equal((await call(id,"/contact-whatsapp",{})).status,400);
  assert.ok(!JSON.stringify(events).includes("22589000000"));
  actor=sales;
  const version=(await get()).profileVersion;
  const save=(changes,v=version,target=id)=>call(target,"/profile",{version:v,changes});
  assert.equal((await save({name:"X"},version,"QA-other")).status,404);
  assert.equal((await save({name:"X"},version,"QA-click")).status,403);
  assert.equal((await save({name:"X"},version,"QA-marked")).status,403);
  assert.equal((await save({assignedTo:"other"})).status,400);
  const duplicate=await save({email:"OTHER@example.invalid"});
  assert.equal(duplicate.status,409);
  assert.ok(!JSON.stringify(duplicate).includes("QA-other"));
  const first=await save({whatsapp:"+1 202 555 0100",name:"After"});
  assert.equal(first.status,200);
  assert.equal(first.inquiry.whatsapp,"12025550100");
  assert.equal(first.inquiry.raw,undefined);
  assert.equal(first.inquiry.profileRecord,undefined);
  assert.equal(first.summary.whatsappReview,"format_valid");
  assert.equal(first.summary.replyChannel,"whatsapp");
  assert.ok(!JSON.stringify(first.summary).includes("12025550100"));
  assert.equal((await save({country:"conflict"})).status,409);
  assert.equal((await get()).profileRecord,undefined);
  const contact=await call(id,"/contact-whatsapp",{});
  assert.match(contact.url,/wa\.me\/12025550100/);
  assert.ok(!contact.inquiry.profileRecord);
  const web=await call("QA-web");
  const changed=await save({whatsappUsername:"@QA.user"},web.inquiry.profileVersion,"QA-web");
  assert.equal(changed.inquiry.replyChannel,"whatsapp");
  assert.equal(changed.inquiry.source,"website_form");
  assert.equal((await call("QA-web","/contact-whatsapp",{})).url,"https://wa.me/QA.user");
  const note=await call(id,"/note",{note:"a later note"});
  assert.equal(note.inquiry.profileRecord,undefined);
  actor=admin;
  assert.equal((await save({name:"X"},version,"QA-test")).status,403);
  const second=await save({vehicle:"Revised"},(await get()).profileVersion);
  assert.equal(second.status,200);
  const saved=await get();
  assert.equal(saved.profileRecord.history.length,4);
  assert.equal(saved.profileRecord.original.whatsapp,sample().rawWhatsapp);
  assert.equal(saved.profileRecord.original.name,"Before");
  assert.deepEqual(saved.profileRecord.history[2].changes.name,["Before","After"]);
  assert.equal(saved.profileRecord.history[3].actorId,admin.id);
  assert.equal(saved.raw.name,"Before");
  assert.equal(saved.message,"initial inquiry");
  assert.equal(saved.note,"a later note");
  assert.ok(!JSON.stringify(events).includes("12025550100"));
  const ding=createHandler(async()=>true,async()=>({get:async()=>({state:"delivered",archive:{lead:{id,name:"Before",whatsappReview:"pending"}}})}),crm.readLeads);
  const result=await ding({httpMethod:"POST",body:JSON.stringify({code:"fixture",ref:"a".repeat(64)})});
  const card=JSON.parse(result.body).item;
  assert.equal(card.name,"After");
  assert.equal(card.phone.direct,"+12025550100");
  assert.equal(card.profileRecord,undefined);
  actor=sales;
  conflict=true;
  assert.equal((await save({name:"Obsolete"},saved.profileVersion)).status,404);
  assert.equal(rows[0].name,"After");
  assert.equal((await call(id)).status,404);
});

test("staff procurement ranges, exact multi-select filters, history and public isolation",async t=>{
  const prefs={vehicleNeeds:"新车（0公里二手车）",tradeModes:"常规交易、撮合交易",energyTypes:"燃油、混动",unitMinUSD:"6000",unitMaxUSD:"8000"};
  const orig={...sample(),budget:"old total",sourceEntry:"car_sourcing"};
  const form=profile.customerInfo(prefs);
  const manual=crm.normalizeLead({...orig,...form},{},{kind:"manual",manualActor:sales});
  for(const key in prefs){
    assert.equal(crm.normalizeLead(manual)[key],prefs[key]);
    assert.equal(crm.normalizeLead({...orig,...prefs},{},{kind:"website"})[key],undefined);
  }
  const follow=require("../netlify/lib/followup");
  const lead=follow.reset({...orig,email:"fixture@example.invalid"},Date.now());
  const edit=(l,changes,user=sales)=>profile.edit(l,{version:profile.version(l),changes},user,[]);
  const updated=crm.normalizeLead(edit(lead,prefs));
  assert.deepEqual(updated.followup,lead.followup);
  assert.equal(updated.budget,"old total");
  assert.equal(updated.sourceEntry,orig.sourceEntry);
  assert.deepEqual(updated.profileRecord.history[0].changes.unitMinUSD,["","6000"]);
  assert.equal(profile.detail(updated,sales).profileRecord,undefined);
  assert.throws(()=>edit(updated,{unitMinUSD:"8001"}));
  assert.throws(()=>edit(updated,{tradeModes:""}, {...sales,id:"other"}));
  for(const fields of [{unitMaxUSD:"-1"},{unitMinUSD:15},{energyTypes:"其他"},{tradeModes:"常规交易、常规交易"},{vehicleNeeds:"待确认、二手车"}]){
    assert.throws(()=>profile.customerInfo(fields));
    assert.throws(()=>edit(updated,fields));
  }
  const cleared=crm.normalizeLead(edit(updated,{tradeModes:"",unitMinUSD:""},admin));
  assert.equal(cleared.tradeModes,undefined);
  assert.equal(cleared.unitMaxUSD,"8000");
  const match=(params,rows=[updated])=>crm.filterLeads(rows,new URLSearchParams(params)).length;
  assert.equal(match({vehicleNeeds:"二手车"}),0);
  assert.equal(match({tradeModes:"撮合交易",energyTypes:"混动",unitMinUSD:"8000"}),1);
  assert.equal(match({unitMinUSD:"8001"}),0);
  assert.equal(match({unitMaxUSD:"5999"}),0);
  assert.equal(match({unitMaxUSD:"5000"},[cleared]),1);
  assert.equal(match({unitMinUSD:"1000"},[orig]),0);
  assert.equal(match({tradeModes:"待确认"},[updated,orig,cleared]),2);
  const search=require("../netlify/lib/inquiry-search");
  t.mock.method(pg,"mode",async()=>"postgres");
  t.mock.method(pg,"rpc",async()=>{throw Error("cannot use summary index")});
  t.mock.method(crm,"readLeads",async()=>({items:[orig,{...updated,assignedTo:"other"},updated,{...updated,id:"QA-2"}]}));
  const page=await search.pageOfInquiries(sales,new URLSearchParams({energyTypes:"燃油"}),2,1);
  assert.equal(page.total,2);
  assert.equal(page.items[0].id,"QA-2");
});
