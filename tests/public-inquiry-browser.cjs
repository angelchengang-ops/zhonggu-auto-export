const {chromium}=require("playwright");
const {verifyFormLanguages}=require("./inquiry-locale-scenarios.cjs");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."), origin="http://localhost:8765";
const excluded=new Set(["node_modules","admin","ops","docs","tests","tmp","data","media-inbox","media-processed","media-trash"]);
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{if(e.name.startsWith(".")||excluded.has(e.name))return [];const p=path.join(dir,e.name);return e.isDirectory()?walk(p):e.isFile()&&p.endsWith(".html")?[p]:[];});}
const pages=walk(root).filter(p=>/<form[^>]+class=["'][^"']*\binquiry-form\b/.test(fs.readFileSync(p,"utf8"))).map(p=>path.relative(root,p).split(path.sep).join("/"));
const { guides, links, fileFor, routes } = require("../scripts/install-buyer-guides");
const guidePages = new Set([...Object.keys(guides), ...Object.keys(links)].map(key => fileFor(routes[key])));
for (const file of guidePages) assert.ok(pages.includes(file), file);
const mime={".html":"text/html; charset=utf-8",".js":"application/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json; charset=utf-8"};
(async()=>{
 let live;
 if(process.env.MOCK_CATALOG_VIEW==="1"){
   const core=require("../netlify/lib/vehicle-business");
   const {published}=require("../netlify/lib/vehicle-catalog");
   const {rows}=core.unpack([0,[],published.map(source=>({id:source.id,source,draft:{},rev:0}))]);
   const {view}=await import("../netlify/vehicle/view.mjs");
   const site=(await import("../netlify/vehicle/shell.mjs")).default;
   const b=rows.find(r=>r.id==="used-bestune-b70-2022");
   b.offer.amount=6800;b.priced=true;
   const items=rows.map(r=>core.project(r));
   items.push(core.project({...b,id:"fixture-49",edited:true,customPage:true,live:{...b.live,model:"Test",title:"Test 49"}}));
   live=view(site,{items});
   pages.push("vehicles/fixture-49.html");
   console.log("Public forms with isolated dynamic vehicle responses and a 49th listing");
 }
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 let checked=0;const failures=[];
 try{
  for(const width of [390,1280]){
   const queue=[...pages];
   await Promise.all(Array.from({length:6},async()=>{
    const context=await browser.newContext({viewport:{width,height:844}});
    const page=await context.newPage();
    await context.route("**/*",async route=>{
     const req=route.request(), url=new URL(req.url());
     if(url.origin!==origin)return route.abort();
     if(url.pathname.startsWith("/api/"))return route.fulfill({status:200,contentType:"application/json",body:"{}"});
     if(["image","font","media"].includes(req.resourceType()))return route.abort();
     if(live&&url.pathname==="/cars.json")return route.fulfill({json:live.cars(require("../cars.json"))});
     if(live&&url.pathname==="/vehicles/fixture-49.html")return route.fulfill({contentType:mime[".html"],body:live.html("",url.pathname)});
     const file=path.resolve(root,"."+decodeURIComponent(url.pathname));
     if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:""});
     if(live&&file.endsWith(".html"))return route.fulfill({contentType:mime[".html"],body:live.html(fs.readFileSync(file,"utf8"),url.pathname)});
     return route.fulfill({contentType:mime[path.extname(file)]||"application/octet-stream",body:fs.readFileSync(file)});
    });
    while(queue.length){
     const name=queue.shift();
     try{
      await page.goto(origin+"/"+name,{waitUntil:"domcontentloaded",timeout:15000});
      await page.waitForFunction(()=>document.querySelectorAll("form.inquiry-form").length>0&&Array.from(document.querySelectorAll("form.inquiry-form")).every(f=>f.dataset.channelsReady==="true"&&f.dataset.submitBound==="true"),null,{timeout:5000});
      if (guidePages.has(name)) {
        const guide = page.locator("#buyer-guide");
        assert.equal(await guide.count(), 1);
        assert.ok(await guide.isVisible());
        assert.ok(await guide.evaluate(section => {
          const visible = [section, ...section.querySelectorAll("a, h2, p")];
          return visible.every(el => {
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.left >= -1 && rect.right <= window.innerWidth + 1;
          }) && !section.querySelector("form") && section.querySelectorAll("a").length >= 2;
        }), "Buyer guide must fit the viewport and preserve the separate inquiry form");
      }
      const problems=await page.evaluate(()=>{
       const errors=[];
       for(const f of document.querySelectorAll("form.inquiry-form")){
        const e=f.elements, channel=e.namedItem("replyChannel"),phone=e.namedItem("phone_number"),code=e.namedItem("calling_code"),user=e.namedItem("whatsappUsername"),email=e.namedItem("email");
        if(!channel||!phone||!code||!user||!email||!window.ZhongguPhone?.review){errors.push("missing contact fields/shared validator");continue;}
        const choose=v=>{channel.value=v;channel.dispatchEvent(new Event("change",{bubbles:true}));};
        const input=(el,v)=>{el.value=v;el.dispatchEvent(new Event("input",{bubbles:true}));};
        choose("whatsapp");code.value="";code.dispatchEvent(new Event("change",{bubbles:true}));
        input(phone,"+225 00001234");
        if(code.required||phone.disabled||!phone.checkValidity()||window.ZhongguPhone.review(phone.value,code.value).status!=="pending")errors.push("old/abnormal phone not confirmable");
        input(phone,"123");if(phone.checkValidity())errors.push("short phone accepted");
        input(phone,"abc");if(phone.checkValidity())errors.push("letters accepted as phone");
        input(phone,"+34 612345678");if(!phone.checkValidity())errors.push("valid foreign phone rejected");
        choose("whatsapp_username");input(user,"@FixturePublicUser");
        if(!phone.disabled||!code.disabled||!email.disabled||!user.required||!user.checkValidity())errors.push("username-only channel invalid");
        choose("email");input(email,"fixture@example.invalid");
        if(!user.disabled||!phone.disabled||!email.required||!email.checkValidity())errors.push("email-only channel invalid");
       }
       return errors;
      });
      assert.deepEqual(problems,[]);
      if (["geely-coolray-manual-super-power-edition.html", "bestune-yueyi-03-2026-445km-zhixuan-edition.html", "bestune-yueyi-03-2026-565km-xinxiang-edition.html"].includes(name)) {
        await verifyFormLanguages(page, origin + "/" + name);
      }
      checked++;
     }catch(e){failures.push({name,width,error:e.message.slice(0,350)});}
    }
    await context.close();
   }));
  }
 }finally{await browser.close();}
 console.log(JSON.stringify({pages:pages.length,widths:[390,1280],checked,failures},null,2));
 assert.equal(failures.length,0);
})().catch(e=>{console.error(e);process.exitCode=1;});
