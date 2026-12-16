// Change the isolated checkout only. Never run on the developer's site directory.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {execFileSync}=require("node:child_process");
const {published}=require("../netlify/lib/vehicle-catalog");
const {chromium}=require("playwright");
assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
assert.equal(process.env.GITHUB_ACTIONS,"true");
const root=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP,"vehicle-render-"));
const archive=path.join(root,"source.tar");
execFileSync("git",["archive","-o",archive,"HEAD"]);
execFileSync("tar",["-xf",archive,"-C",root]);
fs.symlinkSync(path.resolve("node_modules"),path.join(root,"node_modules"),"dir");
const [first,second]=published;
const used=published.find(c=>c.category==="used");
const text="Isolated catalog preview";
const cover=first.images[2];
const overlay={[first.id]:{caption:text,visible:true,cover}};
for (const v of [second,used])overlay[v.id]={caption:"",visible:false,cover:""};
fs.writeFileSync(path.join(root,"data/vehicle-listings.json"),JSON.stringify(overlay,null,2)+"\n");
execFileSync("npm",["run","build"],{cwd:root,stdio:"inherit"});
execFileSync("npm",["test"],{cwd:root,stdio:"inherit"});
execFileSync("npm",["run","check:site"],{cwd:root,stdio:"inherit"});
for (const c of [first,second,used]) {
  const file=path.join(root,c.outputPath||c.id+".html");
  assert(fs.existsSync(file)); assert(!fs.readFileSync(file,"utf8").includes(text));
}
(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    for(const js of [false,true]){
      const page=await browser.newPage({javaScriptEnabled:js});
      await page.route("**/*",route=>{
        const url=new URL(route.request().url());
        const file=path.resolve(root,"."+decodeURIComponent(url.pathname));
        if(url.hostname!=="site.invalid" || !file.startsWith(root+path.sep) ||
           !fs.existsSync(file) || !fs.statSync(file).isFile())return route.abort();
        return route.fulfill({path:file});
      });
      for (const file of ["new-cars.html","used-cars.html","index.html"]) {
        const waiting=js?page.waitForResponse(r=>new URL(r.url()).pathname==="/cars.json"):null;
        await page.goto("https://site.invalid/"+file);
        if(waiting)await waiting;
        if(file!=="used-cars.html"){
          await page.getByText(text,{exact:true}).first().waitFor({state:"attached"});
          const visible=page.locator("article").filter({hasText:text}).first();
          assert((await visible.locator("img").first().getAttribute("src")).endsWith(cover));
          assert((await visible.innerText()).includes(first.fobPriceDisplay));
        }
        for(const hidden of [second,used]){
          assert.equal(await page.locator('article.vehicle-card a[href*="'+hidden.id+'"]').count(),0);
        }
      }
      await page.close();
    }
    console.log("Verified public preview with and without JavaScript. Details and prices retained.");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
