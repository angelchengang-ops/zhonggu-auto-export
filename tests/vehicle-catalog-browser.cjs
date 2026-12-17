const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {published,checkedRows}=require("../netlify/lib/vehicle-catalog");
const html=fs.readFileSync("admin/vehicles.html","utf8");
(async()=>{
  require("node:child_process").execFileSync(process.execPath,["tests/vehicle-catalog-v2-browser.cjs"],{stdio:"inherit"});
  require("node:child_process").execFileSync(process.execPath,["tests/public-inquiry-browser.cjs"],{stdio:"inherit",env:{...process.env,MOCK_CATALOG_VIEW:"1"}});
  const browser=await chromium.launch({headless:true});
  try {
    for(const width of [390,1280]){
      const page=await browser.newPage({viewport:{width,height:844}});
      const rows=checkedRows(published.map(source=>({source,id:source.id,rev:0,draft:{}})));
      let offline=false, saved=0, slow=width===390;
      const errors=[];page.on("pageerror",e=>errors.push(e.message));
      await page.route("**/*",async route=>{
        const req=route.request(), path=new URL(req.url()).pathname;
        if(path==="/admin/vehicles.html")return route.fulfill({body:html,contentType:"text/html"});
        if(path==="/api/admin/vehicles"){
          if(offline)return route.fulfill({status:503,json:{error:"车辆服务不可用"}});
          if(req.method()==="GET" && slow){
            slow=false;
            await new Promise(resolve=>setTimeout(resolve,12500));
          }
          if(req.method()==="GET")return route.fulfill({json:{rows,reviewEnabled:false}});
          const {id,rev,action,draft}=req.postDataJSON();
          assert.equal(action,"save");assert.equal(rev,0);
          const row=rows.find(r=>r.id===id);
          row.fields=draft;row.rev++;saved++;
          return route.fulfill({json:{id,rev:row.rev}});
        }
        return route.abort();
      });
      await page.goto("https://vehicle.invalid/admin/vehicles.html");
      if(width===390){
        await page.getByText("正在从车辆库读取最新数据",{exact:false}).waitFor({timeout:9000});
        assert(await page.isDisabled("#refresh"));
      }
      await page.waitForFunction(()=>document.querySelectorAll("article").length===48);
      assert(await page.isEnabled("#refresh"));
      assert.equal(await page.locator("#notice").innerText(),"");
      const fits=()=>page.evaluate(()=>[document.documentElement,...document.querySelectorAll("dialog[open]")].every(n=>n.scrollWidth<=n.clientWidth+1));
      assert(await fits());
      await page.selectOption("#kind","used");assert.equal(await page.locator("article").count(),11);
      await page.selectOption("#kind","new");assert.equal(await page.locator("article").count(),37);
      await page.fill("#query",published[0].id);
      await page.click("article button");
      assert(await fits());assert(await page.isHidden("#review"));
      await page.fill("#caption","Isolated preview");
      await page.selectOption("#cover",{index:1});
      await page.uncheck("#visible");
      await page.click("#save");
      await page.getByText("草稿已保存",{exact:false}).waitFor();
      assert.equal(saved,1);assert.equal(rows[0].fields.visible,false);
      await page.click("article button");
      assert.equal(await page.inputValue("#caption"),"Isolated preview");
      await page.click("#close");
      offline=true;await page.click("#refresh");await page.getByText("车辆服务不可用").waitFor();
      assert.equal(await page.locator("article").count(),0);
      assert.deepEqual(errors,[]);
      await page.close();console.log("Vehicle admin verified at "+width+"px");
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
