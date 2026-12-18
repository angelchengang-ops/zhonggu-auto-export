const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const fs=require("node:fs");
const catalog=require("../netlify/lib/vehicle-catalog");
const {manage}=require("../netlify/lib/vehicle-sync");
const user={id:"admin_chen",role:"admin"};
const raw=catalog.published.map(source=>({id:source.id,source,rev:0,draft:{}}));
const edit="used-bestune-b70-2022";
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:900}});
   page.setDefaultTimeout(5500);
   const log=[];
   page.on("pageerror",e=>log.push(e.message));
   page.on("dialog",d=>d.accept());
   let head=0;
   const docs=new Map(),events=[];
   global.fetch=async()=>new Response(null,{headers:{"content-type":"image/jpeg"}});
   const photos=new Map(),archive=new Map();
   require("../netlify/lib/employees").directory=async(_event,name)=>{
     const storage={"zhonggu-vehicle-media-v1":photos,"zhonggu-vehicle-media-backup-v1":archive}[name];
     if(storage)return {
       set:async(key,bytes)=>storage.set(key,bytes),get:async key=>storage.get(key),getMetadata:async key=>storage.has(key)?{etag:key}:null
     };
     throw Error("offline test cache")
   };
   catalog.gateway=async input=>{
     if(input.action==="recognize")return {spec:"75137",title:"星愿 2026款 410km 自在版",photos:["https://x.autoimg.cn/www/common/images/logo_slogan_new_2x.png"],
       facts:{brand:"吉利银河",model:"星愿",year:"2026",trim:"410km 自在版",energy:"纯电动"}};
     if(input.action==="generate")return {enabled:false};
     if(input.action==="directory")return [head,Array.from(docs.values()),raw];
     if(input.action==="timeline")return events.filter(e=>e.doc.id===input.id&&e.rev<input.before).reverse();
     assert.equal(input.action,"commit"); assert.equal(input.head,head);
     const {id,doc,actor,event}=input;
     assert.equal(docs.get(id)?.rev||0,input.rev);
     docs.set(id,{id,rev:doc.rev,doc});events.push({rev:doc.rev,actor,event,doc});
     return {head:++head,rev:doc.rev};
   };
   let scenario="",stages=[];
   await page.route("**/*",async route=>{
     const req=route.request(),path=new URL(req.url()).pathname;
     if(path==="/.netlify/functions/vehicle-copy"){
       assert.equal(req.method(),"POST");
       assert.equal(req.headers()["x-vehicle-admin"],"1");
       assert(["testAI","generate"].includes(req.postDataJSON().action));
       const b=req.postDataJSON();assert.equal(b.confirmed,true);
       if(!scenario)return route.fulfill({json:{enabled:false,state:"unconfigured"}});
       stages.push(b.ticket||"draft");
       const models=["Gemini","DeepSeek"];
       if(!b.ticket)return route.fulfill({json:{enabled:false,state:"review",ticket:"sealed",models}});
       assert.deepEqual(Object.keys(b).sort(),["action","confirmed","ticket"]);
       return route.fulfill({json:scenario==="reject"?{enabled:false,state:"rejected",issues:["阿语配置错误"]}:
         {enabled:true,state:"reviewed",models,copy:{title:"Geely Xingyuan 2026 410km Zizai",ar:"Zizai سيارة كهربائية"}}});
     }
     if(path==="/api/admin/vehicles"){
       try{
         const result=await manage({httpMethod:req.method(),body:req.postData()},user);
         return route.fulfill({json:result});
       }catch(e){log.push(e.stack);return route.fulfill({status:500,json:{error:"mock failure"}})}
     }
     if(["/admin/vehicles.html","/admin/vehicle-console.mjs","/admin/vehicle-intake.mjs"].includes(path))
       return route.fulfill({body:fs.readFileSync(path.slice(1)),contentType:path.endsWith("html")?"text/html; charset=utf-8":"text/javascript; charset=utf-8"});
     return route.abort();
   });
   const button=(act)=>page.locator('#box [data-act="'+act+'"]').click();
   const open=(id,act)=>page.locator('article[data-id="'+id+'"] [data-act="'+act+'"]').click();
   const closed=async()=>{await page.waitForFunction(()=>!document.getElementById("box").open);assert.deepEqual(log,[])};
   const fits=()=>page.evaluate(()=>[document.documentElement,...document.querySelectorAll("dialog[open]")].every(n=>n.scrollWidth<=n.clientWidth+1));
   try{
     await page.goto("https://vehicle.invalid/admin/vehicles.html");
     await page.waitForFunction(()=>document.querySelectorAll("article").length===48);
     assert(await fits());
     await page.selectOption("#kind","used");assert.equal(await page.locator("article").count(),11);
     await open(edit,"price");assert(await fits());
     await page.fill("#f-amount","6800");await button("price");await closed();
     assert.equal(docs.get(edit).doc.offer.amount,6800);
     await open(edit,"unlist");await button("unlist");await closed();
     await open(edit,"edit");assert(await fits());await page.fill('[name="caption"]',"New caption");
     await button("edit");await closed();
     await open(edit,"review");await button("mobile");await button("submit");await closed();
     await page.click("#pending");await open(edit,"review");
     await page.selectOption("#lang","ar");
     await page.frameLocator("#frame").locator("h1").waitFor();
     await button("approve");await closed();
     assert.equal(docs.get(edit).doc.listed,false);
     await page.click("#all");await open(edit,"list");await button("list");await closed();
     await open(edit,"history");await page.locator('#inside button[data-version="0"][data-act="reprice"]').click();await closed();
     assert.equal(docs.get(edit).doc.offer.amount,6500);
     await page.click("#new");
     for(const [name,value] of Object.entries({id:"test-49",model:"Test",brand:"Fixture",title:"Fixture Test",cover:raw[0].source.images[0],description:"Example description"}))
       await page.fill('#inside [name="'+name+'"]',value);
     await button("create");await closed();
     assert.equal(await page.locator("article").count(),49);
     await open("test-49","review");await button("submit");await closed();
     await open("test-49","review");await button("approve");await closed();
     assert.equal(docs.get("test-49").doc.listed,true);
     await page.click("#smart");
     await page.getByText("AI 服务检查",{exact:true}).click();
     await page.click("#checkAI");
     await page.locator("#aiResult").getByText(/未配置车辆 AI/).waitFor();
     await page.fill("#originSpec","https://car.autohome.com.cn/config/spec/75137.html");
     await page.click("#recognize");
     await page.locator("#writeCopy").waitFor();
     await page.getByText(/未找到可用的候选车图/).waitFor();
     assert.equal(await page.locator("#candidates button").count(),0);
     assert(await fits());
     assert.equal(await page.inputValue("#f-id"),"autohome-75137");
     assert.equal(await page.inputValue("#f-mode"),"ask");
     await page.click("#writeCopy");
     await page.getByText(/未配置车辆 AI/).waitFor();
     const oldTitle=await page.inputValue("#f-title");
     scenario="reject";await page.click("#writeCopy");
     await page.getByText(/阿语配置错误/).waitFor();
     assert.equal(await page.inputValue("#f-title"),oldTitle);
     scenario="approved";await page.click("#writeCopy");
     await page.getByText(/DeepSeek 复核通过/).waitFor();
     assert.match(await page.inputValue("#f-title"),/Zizai/);
     assert.equal(await page.inputValue("#f-mode"),"ask");
     assert.equal(docs.has("autohome-75137"),false);
     assert.deepEqual(stages,["draft","sealed","draft","sealed"]);
     assert(await fits());
     await page.check("#rights");
     const photo=await page.evaluate(()=>{
       const canvas=document.createElement("canvas");canvas.width=800;canvas.height=600;
       const ctx=canvas.getContext("2d");ctx.fillStyle="#395570";ctx.fillRect(0,0,800,600);
       return canvas.toDataURL().split(",")[1];
     });
     const file={name:"isolated.png",mimeType:"image/png",buffer:Buffer.from(photo,"base64")};
     await page.setInputFiles("#uploads",[file,file]);
     await page.getByText(/已整理 1 张/).waitFor();
     await page.waitForFunction(()=>!document.getElementById("inside").disabled);
     assert.equal(photos.size,1);assert.deepEqual(archive,photos);
     assert.match(await page.inputValue("#f-cover"),/^images\/vehicle-media\/[0-9a-f]{64}\.webp$/);
     await button("create");await closed();
     assert.equal(docs.get("autohome-75137").doc.live,null);
     await open("autohome-75137","review");await button("submit");await closed();
     await open("autohome-75137","review");await page.selectOption("#lang","fr");
     await page.frameLocator("#frame").getByText(/Consultez la fiche/).waitFor();
     await button("approve");await closed();
     assert(docs.get("autohome-75137").doc.listed);
     console.log("Verified isolated smart intake",width);
     console.log("Verified owner console, preview, history and 49th listing",width);
   }catch(e){console.error(log,await page.locator("body").innerText().then(t=>t.slice(-360)));throw e}
   await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
