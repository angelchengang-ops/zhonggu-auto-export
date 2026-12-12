const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const html=fs.readFileSync("admin/inquiries.html","utf8");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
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
  await page.locator("#manualForm input[name=name]").fill("Fixture customer");
  await page.locator("#manualForm input[name=email]").fill("fixture@example.invalid");
  await page.locator("#saveManual").click();
  await dialog.waitFor({state:"hidden"});
  assert.equal(posts.length,1);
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
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});