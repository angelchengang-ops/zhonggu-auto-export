const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const html=fs.readFileSync("admin/inquiries.html","utf8");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
 for(const width of [390,1280])await checkNotificationHistory(browser,width);
 for(const [role,width] of [["sales",390],["sales",1280],["admin",390],["admin",1280]]){
  const page=await browser.newPage({viewport:{width,height:844}});
  const actor={id:role==="sales"?"fixture-sales":"admin_chen",name:"Fixture "+role,role};
  let saved=[], posts=[], failure=false;
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",async route=>{
   const request=route.request(), url=new URL(request.url()), path=url.pathname;
   const fulfill=(body,status=200)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(body)});
   if(url.origin!=="http://crm-fixture.invalid")return route.abort();
   if(path==="/admin/inquiries.html")return route.fulfill({contentType:"text/html; charset=utf-8",body:html});
   if(path==="/api/admin/me")return fulfill({user:actor});
   if(path==="/api/admin/sales-users")return fulfill({users:[{id:"fixture-sales",name:"Fixture sales",role:"sales",active:true}]});
   if(path==="/api/admin/whatsapp-clicks")return fulfill({clicks:[]});
   if(path==="/api/admin/inquiry-stats")return fulfill({stats:{},items:saved});
   if(path==="/api/admin/inquiries"&&request.method()==="POST"){
    const body=request.postDataJSON();posts.push(body);
    if(failure)return fulfill({success:false,message:"该客户已存在，请联系管理员处理。"},409);
    if(body.whatsapp==="1234567" && !body.confirmUnverifiedPhone)return fulfill({success:false,code:"PHONE_REVIEW_REQUIRED",message:"号码格式可能异常，请核对或仍然保存。"},422);
    const lead={...body,id:"MAN-fixture-"+posts.length,assignedTo:role==="sales"?actor.id:body.assignedTo,source:"manual",sourceType:"manual",sourceChannel:"sales_self_entry",status:"new",createdAt:"2026-12-11T00:00:00Z",replyChannel:"email",notes:[]};
    saved.push(lead);return fulfill({success:true,inquiry:lead});
   }
   if(path==="/api/admin/inquiries")return fulfill({inquiries:saved});
   if(path.startsWith("/api/admin/inquiries/"))return fulfill({inquiry:saved.find(i=>i.id===path.split("/").pop())});
   return fulfill({});
  });
  await page.goto("http://crm-fixture.invalid/admin/inquiries.html");
  await page.waitForFunction(()=>document.querySelector("#currentUser").textContent.includes("Fixture"));
  // Paging must keep the last submitted filters and still allow opening a row by ID.
  const pagerRequests=[];
  const pathPattern = /\/api\/admin\/inquiries\?/;
  await page.route(pathPattern, async route=>{
    const params=new URL(route.request().url()).searchParams;
    const current=Number(params.get("page"));
    pagerRequests.push({current, keyword:params.get("q")});
    const source=role==="sales"?"manual":"website_form";
    const item={id:"page-fixture-"+current, name:"Page fixture "+current, source,
      createdAt:"2026-12-11T00:00:00Z", assignedTo:actor.id, status:"new"};
    await route.fulfill({json:{items:[item], total:51, page:current}});
  });
  await page.locator('#filters [name="q"]').fill("applied");
  await page.locator('#filters button[type="submit"]').click();
  await page.getByText("Page fixture 1",{exact:true}).waitFor();
  await page.locator('#filters [name="q"]').fill("not submitted");
  await page.locator("#nextPage").click();
  await page.getByText("Page fixture 2",{exact:true}).waitFor();
  assert.deepEqual(pagerRequests.at(-1),{current:2,keyword:"applied"});
  assert.ok(await page.locator("#nextPage").isDisabled());
  await page.locator("#prevPage").click();
  await page.getByText("Page fixture 1",{exact:true}).waitFor();
  await page.unroute(pathPattern);
  await page.locator("#resetFilters").click();
  await page.locator("#manualBtn").click();
  const dialog=page.locator("#manualDialog");
  assert.ok(await dialog.isVisible());
  const rect=await dialog.boundingBox();
  assert.ok(rect.x>=0 && rect.x+rect.width<=width+1,"Dialog fits viewport");
  assert.equal(await page.locator("#manualAssigned").isDisabled(),role==="sales");
  if(role==="sales"){
    await page.locator("#saveManual").click();
    await page.locator("#manualFeedback").waitFor({state:"visible"});
    assert.equal(posts.length,0);
  }else await page.locator("#manualAssigned").selectOption("fixture-sales");
  const type=dialog.locator('[name="customerType"]'),company=dialog.locator('[name="companyName"]');
  assert.deepEqual(await type.locator("option").allTextContents(),["待确认","个人客户","汽车经销商","其他"]);
  assert.equal(await type.inputValue(),"待确认");
  await type.selectOption("个人客户");
  assert.equal(await company.isVisible(),false);
  await type.selectOption("汽车经销商");
  await company.fill("Test & Motors");
  await dialog.locator('[value="二手车"]').check();
  await dialog.locator('[value="新车（0公里二手车）"]').check();
  await dialog.locator('[value="撮合交易"]').check();
  await dialog.locator('[name="unitMinUSD"]').fill("6000");
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.locator("#manualForm input[name=name]").fill("Fixture customer");
  await page.locator("#manualForm input[name=email]").fill("fixture@example.invalid");
  await page.locator("#saveManual").click();
  await dialog.waitFor({state:"hidden"});
  assert.equal(posts.length,1);
  assert.equal(posts[0].customerType,"汽车经销商");
  assert.equal(posts[0].companyName,"Test & Motors");
  assert.equal(posts[0].vehicleNeeds,"新车（0公里二手车）、二手车");
  assert.equal(posts[0].tradeModes,"撮合交易");
  assert.equal(posts[0].unitMinUSD,"6000");
  assert.equal(posts[0].assignedTo,role==="sales"?undefined:"fixture-sales");
  await page.locator("#manualBtn").click();
  await page.locator("#manualForm input[name=email]").fill("duplicate@example.invalid");
  await page.locator("#manualForm input[name=whatsapp]").fill("1234567");
  await page.locator("#saveManual").click();
  await page.locator("#manualFeedback").waitFor({state:"visible"});
  assert.equal(await page.locator("#saveManual").textContent(),"仍然保存");
  await page.locator("#saveManual").click();
  await dialog.waitFor({state:"hidden"});
  assert.equal(posts.at(-1).confirmUnverifiedPhone,true);
  await page.locator("#manualBtn").click();
  await page.locator("#manualForm input[name=email]").fill("duplicate@example.invalid");
  failure=true;
  await page.locator("#saveManual").click();
  await page.locator("#manualFeedback").waitFor({state:"visible"});
  assert.ok((await page.locator("#manualFeedback").textContent()).includes("已存在"));
  assert.equal(await page.locator("#manualForm input[name=email]").inputValue(),"duplicate@example.invalid");
  assert.ok(await dialog.isVisible());
  assert.deepEqual(errors,[]);
  console.log("PASS "+role+" "+width+"px: role scope, dialog bounds, save, conflict, input retention (mock API)");
  await page.close();
  await checkReview(browser,actor,width);
  await checkTasks(browser,actor,width);
  if(role==="admin")await checkAssignment(browser,actor,width);
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
async function checkReview(browser,actor,width){
 const page=await browser.newPage({viewport:{width,height:844}});
 const errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(()=>{
   window.destinations=[];
   window.open=url=>{ window.destinations.push(url);return window.blocked ? null : {opener:null}; };
 });
 let lead={id:"QA-review",name:"Review demo",source:"website_form",sourceType:"website",
   status:"waiting",createdAt:"2026-12-10T10:00:00Z",assignedTo:"fixture-sales",
   rawWhatsapp:"+225 89 00 00 00",whatsappReview:"pending",whatsapp:"",replyChannel:"",profileVersion:"v1"};
 let stats=0, reviews=0, contacts=0, denied=false, release;
 let delay=new Promise(resolve=>{release=resolve;});
 const row=()=>({id:lead.id,name:lead.name,source:lead.source,assignedTo:lead.assignedTo,
   whatsappReview:lead.whatsappReview,status:lead.status,replyChannel:lead.replyChannel});
 const expected="https://wa.me/22589000000?text=fixture";
 await page.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url()),path=url.pathname;
   const respond=(json,status=200)=>route.fulfill({status,json});
   if(url.origin!=="http://crm-fixture.invalid")return route.abort();
   if(path==="/admin/inquiries.html")return route.fulfill({contentType:"text/html; charset=utf-8",body:html});
   if(path==="/api/admin/me")return respond({user:actor});
   if(path==="/api/admin/sales-users")return respond({users:[{id:"fixture-sales",role:"sales",active:true,name:"QA"}]});
   if(path==="/api/admin/whatsapp-clicks")return respond({clicks:[]});
   if(path==="/api/admin/inquiry-stats"){stats++;return respond({items:[row()],stats:{}});}
   if(path==="/api/admin/inquiries")return respond({items:[row()],page:1,total:1});
   if(path.endsWith("/QA-review"))return respond({inquiry:lead});
   if(path.endsWith("/QA-review/profile")){
     const body=req.postDataJSON();
     assert.deepEqual(body.changes,{customerType:"其他",companyName:"A & B 手动测试",energyTypes:"燃油、纯电",unitMaxUSD:"8000"});
     lead={...lead,...body.changes,profileVersion:"v1-company"};
     return respond({inquiry:lead,summary:row()});
   }
   if(path.endsWith("/whatsapp-review")){
     const body=req.postDataJSON();
     reviews++;
     if(body.version!==lead.profileVersion)return respond({message:"stale"},409);
     if(body.action==="verify"){
       if(body.confirmed!==true || body.number!==lead.rawWhatsapp)return respond({message:"invalid"},400);
       lead={...lead,whatsapp:"22589000000",whatsappReview:"manual_verified",profileVersion:"v2",replyChannel:"whatsapp"};
     }else if(body.action==="revoke"){
       lead={...lead,whatsapp:"",whatsappReview:"pending",profileVersion:"v3",replyChannel:""};
     }
     return respond({inquiry:lead,summary:row()});
   }
   if(path.endsWith("/contact-whatsapp")){
     contacts++;await delay;
     if(denied)return respond({message:"fixture denied"},403);
     return respond({inquiry:lead,summary:row(),url:expected});
   }
   return respond({});
 });
 try{
   page.setDefaultTimeout(6000);
   await page.goto("http://crm-fixture.invalid/admin/inquiries.html");
   const open=page.locator('#rows [data-action="contact"]');
   const review=page.locator('[data-detail-action="review-wa"]');
   await page.getByText("Review demo",{exact:true}).click();
   await review.waitFor();
   const edit=page.locator('[data-detail-action="edit-profile"]');
   await edit.click();
   const form=page.locator("#profileForm"),kind=form.locator('[name="customerType"]'),org=form.locator('[name="companyName"]');
   assert.equal(await kind.inputValue(),"待确认");
   assert.equal(await org.inputValue(),"");
   await kind.selectOption("其他");
   await org.fill("A & B 手动测试");
   await form.locator('[value="燃油"]').check();
   await form.locator('[value="纯电"]').check();
   await form.locator('[name="unitMaxUSD"]').fill("8000");
   assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await page.locator("#saveProfile").click();
   await page.locator("#profileDialog").waitFor({state:"hidden"});
   assert.match(await page.locator("#detailPanel").innerText(),/A & B 手动测试/);
   await edit.click();
   assert.equal(await kind.inputValue(),"其他");
   assert.equal(await org.inputValue(),"A & B 手动测试");
   assert.ok(await form.locator('[value="纯电"]').isChecked());
   assert.ok(await form.locator('[value="燃油"]').isChecked());
   assert.equal(await form.locator('[name="unitMaxUSD"]').inputValue(),"8000");
   await kind.selectOption("个人客户");
   assert.ok(await org.isVisible());
   await page.locator("#cancelProfile").click();
   console.log("PASS CRM customer types and company "+actor.role+" "+width+"px");
   assert.equal(await open.count(),0);
   assert.ok(!(await page.locator("#rows").innerText()).includes("无客户 WhatsApp"));
   await review.click();
   const dialog=page.locator("#reviewDialog");
   assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1));
   await page.locator("#cancelReview").click();
   assert.equal(reviews,0);
   await review.click();
   await page.locator("#saveReview").click();
   assert.equal(reviews,0);
   await page.locator("#reviewConfirmed").check();
   await page.locator("#saveReview").click();
   await open.waitFor();
   assert.equal(reviews,1);
   assert.equal(await open.innerText(),"联系客户");
   assert.match(await page.locator("#rows").innerText(),/人工已核实/);
   const initialStats=stats;
   await open.click();
   assert.ok(await open.isDisabled());
   assert.deepEqual(await page.evaluate(()=>window.destinations),[]);
   release();
   await page.waitForFunction(()=>window.destinations.length===1);
   assert.deepEqual(await page.evaluate(()=>window.destinations),[expected]);
   assert.equal(stats,initialStats);
   await page.evaluate(()=>{window.blocked=true;});
   await page.locator('[data-detail-action="contact"]').click();
   await page.locator("#contactFallback").waitFor();
   assert.equal(await page.locator("#directContact").getAttribute("href"),expected);
   await page.locator("#closeContact").click();
   denied=true;
   await open.click();
   await page.getByText(/fixture denied/).waitFor();
   assert.equal(contacts,3);
   assert.deepEqual(await page.evaluate(()=>window.destinations),[expected,expected]);
   assert.ok(await open.isEnabled());
   await review.click();
   await page.locator("#saveReview").click();
   await dialog.waitFor({state:"hidden"});
   assert.equal(reviews,2);
   assert.equal(await open.count(),0);
   assert.match(await page.locator("#rows").innerText(),/号码待核实/);
   assert.deepEqual(errors,[]);
   console.log("PASS review and contact "+actor.role+" "+width+"px: no blank window, delayed, blocked, denied and revoke");
 }finally{release();await page.close();}
}

async function checkTasks(browser,actor,width){
 const page=await browser.newPage({viewport:{width,height:844}});
 const assert=require("node:assert/strict");
 const f=require("../netlify/lib/followup");
 const errors=[];
 page.on("pageerror",err=>errors.push(err.message));
 let lead=f.reset({id:"QA-followup",name:"Task fixture",assignedTo:"fixture-sales",country:"Fixture",
   source:"manual",sourceType:"manual",email:"qa@example.invalid",status:"assigned",notes:[],
   replyChannel:"email",createdAt:new Date().toISOString()},Date.now()-2*f.DAY);
 let writes=0,filtered=false,deny=true,drop=true,firstId,refreshFailures=0,refreshCheck=false;
 await page.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url()),path=url.pathname;
   const respond=(json,status=200)=>route.fulfill({status,json});
   if(url.origin!=="http://crm-fixture.invalid")return route.abort();
   if(path==="/admin/inquiries.html")return route.fulfill({contentType:"text/html; charset=utf-8",body:html});
   if(path==="/api/admin/me")return respond({user:actor});
   if(path==="/api/admin/sales-users")return respond({users:[{id:"fixture-sales",role:"sales",name:"QA"}]});
   if(path==="/api/admin/whatsapp-clicks")return respond({clicks:[]});
   const counts=f.counts([lead]);
   if(path==="/api/admin/inquiry-stats")return respond({items:[lead],stats:{},taskCounts:counts,tasksByOwner:{"fixture-sales":counts}});
   if(path==="/api/admin/inquiries"){
     const key=url.searchParams.get("due");
     if(key==="overdue")filtered=true;
     if(refreshCheck && !refreshFailures++)return respond({code:"CRM_UNAVAILABLE"},503);
     return respond({items:f.select([lead],key),page:1});
   }
   if(path.endsWith("/QA-followup"))return respond({inquiry:{...lead,...f.describe(lead),followupResults:f.results,lostReasons:f.reasons}});
   if(path.endsWith("/follow-up")){
     writes++;
     const attempt=req.postDataJSON();
     if(deny){firstId=attempt.requestId;deny=false;return respond({message:"fixture retry"},503);}
     assert.equal(attempt.requestId,firstId);
     assert.match(firstId,/^[0-9a-f-]{36}$/);
     if(!drop)return respond({inquiry:{...lead,...f.describe(lead)},summary:lead,replayed:true});
     try{
       lead=f.complete(lead,req.postDataJSON(),actor);
       if(drop){drop=false;return route.abort("connectionreset");}
       return respond({inquiry:{...lead,...f.describe(lead),followupResults:f.results,lostReasons:f.reasons},summary:lead});
     }catch(e){return respond({message:e.message},400);}
   }
   return route.abort();
 });
 try{
   page.setDefaultTimeout(6000);
   await page.goto("http://crm-fixture.invalid/admin/inquiries.html?due=tasks");
   const overdue=page.locator('#taskCounts [data-bucket="overdue"]');
   await overdue.waitFor();
   assert.match(await overdue.innerText(),/1/);
   await overdue.click();
   await page.locator('#rows .task-line').waitFor();
   await page.waitForFunction(()=>document.querySelector('#taskCounts [data-bucket=overdue]').getAttribute('aria-pressed')==="true");
   await page.locator('#rows [data-id="QA-followup"] td').nth(1).click();
   await page.locator('[data-detail-action="follow"]').click();
   assert.ok(filtered);
   const dialog=page.locator("#followDialog");
   assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1));
   await page.locator("#saveFollow").click();
   assert.equal(writes,0);
   await page.locator("#followResult").selectOption("won");
   assert.ok(await page.locator("#dealUnits").isVisible());
   assert.ok(await page.locator("#dealOrder").isVisible());
   await page.locator("#saveFollow").click();
   assert.equal(writes,0);
   await page.locator("#followResult").selectOption("lost");
   assert.ok(!await page.locator("#dealUnits").isVisible());
   await page.locator("#followNote").fill("budget feedback");
   await page.locator("#saveFollow").click();
   assert.equal(writes,0);
   await page.locator("#followResult").selectOption("silent");
   assert.match(await page.locator("#nextHint").innerText(),/1 天/);
   await page.locator("#followResult").selectOption("quoted");
   assert.match(await page.locator("#nextHint").innerText(),/2 天/);
   await page.locator("#saveFollow").click();
   await page.getByText("fixture retry",{exact:true}).waitFor();
   assert.equal(await page.locator("#followNote").inputValue(),"budget feedback");
   await page.locator("#saveFollow").click();
   await dialog.waitFor({state:"hidden"});
   await page.waitForFunction(()=>document.querySelector('#taskCounts [data-bucket=overdue] strong').textContent==="0");
   await page.locator("#rows tr").waitFor({state:"detached"});
   assert.equal(writes,3); // rejected, saved with lost response, same-ID confirmation
   assert.equal(lead.notes.length,1);
   refreshCheck=true;
   await page.locator("#refresh").click();
   await page.waitForFunction(()=>!document.getElementById("refresh").disabled);
   assert.equal(refreshFailures,2);
   assert.equal(await page.locator("#refresh").innerText(),"刷新");
   assert.equal(lead.status,"quoted");
   assert.deepEqual(errors,[]);
   console.log("PASS follow-up "+actor.role+" "+width+"px: filters, required inputs, save retry, updated task counts");
 }finally{await page.close();}
}


async function checkAssignment(browser,actor,width){
 const page=await browser.newPage({viewport:{width,height:844}});
 page.setDefaultTimeout(6000);
 const errors=[];
 page.on("pageerror",err=>errors.push(err.message));
 page.on("dialog",dialog=>dialog.accept());
 const staff=["a","b"].map(id=>({id,role:"sales",name:"Owner "+id,active:true}));
 const lead={id:"QA-1",name:"Client A",assignedTo:"a",assignmentVersion:"v1",source:"manual",
   sourceType:"manual",email:"qa@example.invalid",status:"assigned",notes:[],createdAt:new Date().toISOString()};
 const second={...lead,id:"QA-2",name:"Client B",assignedTo:"",assignmentVersion:""};
 const overview={taskCounts:{},tasksByOwner:{},items:[lead,second],stats:{}};
 const deferred=()=>{let release;const ready=new Promise(resolve=>{release=resolve});return {ready,release}};
 const peek=deferred(),save=deferred(),send=deferred(),start=deferred(),sent=deferred();
 let posts=0,sends=0,stats=0;
 await page.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url()),path=url.pathname;
   const respond=json=>route.fulfill({status:200,json});
   if(url.origin!=="http://crm-fixture.invalid")return route.abort();
   if(path==="/admin/inquiries.html")return route.fulfill({contentType:"text/html; charset=utf-8",body:html});
   if(path==="/api/admin/me")return respond({user:actor});
   if(path==="/api/admin/sales-users")return respond({users:staff});
   if(path==="/api/admin/whatsapp-clicks")return respond({clicks:[]});
   if(path==="/api/admin/inquiry-stats"){stats++;return respond(overview);}
   if(path==="/api/admin/inquiries")return respond({items:[lead,second],page:1,overview});
   if(path.endsWith("/QA-1"))return respond({inquiry:lead});
   if(path.endsWith("/QA-2"))return respond({inquiry:second});
   if(path.endsWith("/QA-1/assign")){
     posts++;
     const input=req.postDataJSON();
     if(!input.backgroundNotification || input.assignedTo!=="b")return route.abort();
     await save.ready;
     lead.assignedTo="b";lead.assignmentVersion="v2";
     return respond({inquiry:lead,summary:lead,notification:{ref:"b".repeat(64),state:"queued"}});
   }
   if(path==="/api/admin/assignment"){
     if(url.searchParams.has("peek")){
       start.release();await peek.ready;
       return respond({state:"delivered",ref:"a".repeat(64)});
     }
     if(url.searchParams.get("ref")!=="b".repeat(64))return route.abort();
     sends++;sent.release();await send.ready;
     return respond({state:"accepted",ref:"b".repeat(64)});
   }
   return route.abort();
 });
 const bounded=async gate=>Promise.race([gate.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error("background request not started")),5000))]);
 try{
   await page.goto("http://crm-fixture.invalid/admin/inquiries.html?due=tasks");
   await page.locator('#rows [data-id="QA-1"] td').nth(1).click();
   await bounded(start);
   await page.locator('[data-detail-action="assign"]').click();
   await page.locator("#assignSelect").selectOption("b");
   await page.locator("#confirmAssign").click();
   assert.ok(await page.locator("#confirmAssign").isDisabled());
   await page.locator("#confirmAssign").evaluate(el=>el.click());
   save.release();
   await page.locator("#assignDialog").waitFor({state:"hidden"});
   await bounded(sent);
   const delivery=page.locator("#assignmentDelivery");
   assert.match(await delivery.innerText(),/已排队/);
   assert.match(await page.locator("#detailPanel").innerText(),/Owner b/);
   assert.ok(await delivery.evaluate(el=>el.closest("aside") && el.scrollWidth<=el.clientWidth+1));
   peek.release();
   send.release();
   await delivery.filter({hasText:/已受理/}).waitFor();
   await page.locator('#rows [data-id="QA-2"] td').nth(1).click();
   await page.locator("#detailPanel h2").filter({hasText:"Client B"}).waitFor();
   assert.equal(await delivery.count(),0);
   assert.deepEqual([posts,sends,stats],[1,1,0]);
   assert.deepEqual(errors,[]);
   console.log("PASS non-blocking reassignment, single dispatch, stale receipt isolation, shared task snapshot "+width+"px");
 }finally{peek.release();save.release();send.release();await page.close();}
}

async function checkNotificationHistory(browser,width){
 const page=await browser.newPage({viewport:{width,height:850}});
 const errors=[];
 let role="admin",requests=0;
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
   const url=new URL(route.request().url());
   if(url.origin!=="http://crm-fixture.invalid")return route.abort();
   if(url.pathname==="/admin/audit.html")return route.fulfill({contentType:"text/html",body:fs.readFileSync("admin/audit.html","utf8")});
   const json=body=>route.fulfill({contentType:"application/json",body:JSON.stringify(body)});
   if(url.pathname==="/api/admin/me")return json({user:{role}});
   if(url.searchParams.has("notifications")){
     requests++;
     return json({entries:[{time:1797484200000,recipient:"Sales A",state:"delivered",kind:"跟进通知",attempt:1,
       finishedAt:1797484500000,title:"午后跟进进度",button:"查看待办客户",body:"<img src=x> "+("XYZ".repeat(90))}]});
   }
   return json({pending:[],entries:[]});
 });
 try{
   await page.goto("http://crm-fixture.invalid/admin/audit.html");
   await page.locator("#dingLog > summary").click();
   await page.locator("#dingEntries summary").click();
   assert.equal(await page.locator("#dingEntries img").count(),0);
   assert.match(await page.locator("#dingEntries pre").innerText(),/<img src=x>/);
   assert.match(await page.locator("#dingEntries").innerText(),/送达确认/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.fill("#dingName","Sales B");
   await page.click("#dingForm button");
   await page.locator("#dingMessage").filter({hasText:"没有符合条件"}).waitFor();
   await page.fill("#dingName","Sales A");
   await page.selectOption("#dingState","delivered");
   await page.click("#dingForm button");
   await page.locator("#dingEntries summary").waitFor();
   role="sales";
   await page.reload({waitUntil:"networkidle"});
   assert.equal(await page.locator("#dingLog").isVisible(),false);
   assert.equal(requests,3);
   assert.deepEqual(errors,[]);
   console.log("PASS admin DingTalk log, filters, escaped content, sales isolation "+width+"px");
 }finally{await page.close()}
}
