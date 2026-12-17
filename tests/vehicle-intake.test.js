const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const core=require("../netlify/lib/vehicle-business");
const catalog=require("../netlify/lib/vehicle-catalog");
const sync=require("../netlify/lib/vehicle-sync");
const {intake,prepare,specFrom,validateCopy}=require("../netlify/lib/vehicle-intake");
const rows=core.unpack([0,[],catalog.published.map(source=>({source,id:source.id,rev:0,draft:{}}))]).rows;
const actor="admin_chen";
const url="https://car.autohome.com.cn/config/spec/75137.html";
const facts={brand:"吉利银河",model:"星愿",trim:"410km 自在版",year:"2026",energy:"纯电动"};
const id="geely-coolray-full-option";
test("availability is independent of price, markup, URLs and old status",async()=>{
  const {view}=await import("../netlify/vehicle/view.mjs");
  const site=(await import("../netlify/vehicle/shell.mjs")).default;
  const seed=rows.find(x=>x.id===id);
  const priced=core.transition(rows,{id,rev:0,action:"price",offer:{...seed.offer,amount:9500}},actor);
  const detail="/"+id+".html",topic="/geely-coolray-ready-stock-nansha-port.html";
  const read=p=>fs.readFileSync(p.slice(1),"utf8");
  const source=read(detail);
  const make=(stock,stale=false)=>{
    const item=core.transition([priced],{id,rev:1,action:"supply",stock},actor);
    return view(site,{...sync.snapshot({head:2,at:Date.now(),rows:rows.map(x=>x.id===id?item:x)}),stale});
  };
  const unknown=make("unknown");
  for(const path of [detail,topic,"/index.html","/new-cars.html","/export-cars-from-china-to-ghana.html"]){
    const html=unknown.html(read(path),path,"en");
    assert(/(?<!\d)9,500(?!\d)/.test(html),path);
    // The preview also moves a used Toyota at 199,800 RMB onto the home page.
    assert(!/(?<!\d)9[, .]?800(?!\d)/.test(html),path);
    if(read(path).includes("199,800 RMB"))assert(html.includes("199,800 RMB"));
    const visible=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<[^>]+>/gi," ");
    assert(!/\bready[- ]stock\b|in stock\b|ample stock/i.test(visible),path);
  }
  const market=unknown.html('<article class="seo-card"><img src="/example.webp"><p>Electric SUV in stock from Qingdao</p><strong>US$9,800</strong><a href="'+detail+'">Details</a></article>',"/market.html","en");
  assert(market.includes("Contact for availability")&&market.includes("9,500")&&!market.includes("in stock"));
  const rendered=unknown.html(source,detail,"en");
  assert(rendered.includes(topic));
  assert(rendered.includes("Contact for availability"));
  assert(!/schema.org\/InStock/.test(rendered));
  const car=unknown.cars(catalog.published).find(c=>c.id===id);
  assert(!/in stock|ready[- ]stock/i.test([car.descriptionEn,car.metaDescription,car.inventoryBadge,car.inventoryStatusDisplay].join(" ")));
  assert.equal(car.publicOffer.amount,9500);
  assert.equal(car.inventoryStatusLabel.fr,"Disponibilité à confirmer · Nansha");
  assert.equal(car.inventoryBadge.en,"Contact for availability · Nansha");
  assert(make("ready").html(source,detail,"en").includes("schema.org/InStock"));
  assert(make("order").html(source,detail,"fr").includes("Sur commande"));
  assert(!make("ready",true).html(source,detail,"en").includes("schema.org/InStock"));
  for(const stock of ["sold","paused"]){
    assert(!make(stock).cars(catalog.published).some(c=>c.id===id));
    assert(!make(stock).html(source,detail,"en").includes("9,500"));
  }
});
test("recognition has no write or automatic commercial terms",async t=>{
  assert.equal(specFrom(url),"75137");
  assert.equal(specFrom("https://www.autohome.com.cn/spec/73960/"),"73960");
  assert.throws(()=>specFrom(url.replace(".cn/",".cn.other/")));
  assert.throws(()=>validateCopy({title:"<img>"}));
  assert.throws(()=>validateCopy({title:"ready stock"}));
  assert.deepEqual(validateCopy({title:"English",price:3,stock:"ready",id:"bad"}),{title:"English"});
  const prev=catalog.gateway;
  t.after(()=>{catalog.gateway=prev});
  catalog.gateway=async b=>{assert.equal(b.action,"recognize");return {spec:"75137",facts,photos:[]}};
  await assert.rejects(intake({},{action:"recognize",url},"sales"));
  await assert.rejects(intake({},{action:"photo",url,rights:false},actor));
  await assert.rejects(intake({},{action:"uploadPhoto",bytes:"invalid",rights:true},actor));
  const {draft}=await intake({},{action:"recognize",url},actor);
  assert.equal(draft.offer,undefined);assert.equal(draft.cover,"");
  const offer={mode:"ask",amount:null,currency:"USD",until:"",min:null};
  const b={action:"create",id:draft.id,rev:0,sourceSpec:"75137",offer,content:{...draft,cover:rows[0].live.cover}};
  const item=core.transition(rows,b,actor);
  assert.equal(core.project(item),null);
  assert.throws(()=>core.transition([...rows,item],b,actor));
  assert.throws(()=>core.transition(rows,{...b,stock:"sold"},actor));
  assert.throws(()=>core.transition(rows,{...b,id:"other"},actor));
  const step=(r,action)=>core.transition([r],{action,id:r.id,rev:r.rev},actor);
  const pending=step(item,"submit");
  assert.equal(core.project(pending),null);
  const published=core.project(step(pending,"approve"));
  assert.equal(published.offer.amount,null);assert.equal(published.stock,"unknown");
  assert(!("sourceSpec" in published));
  for(const k of ["fr","ru","ar","es","seo"])assert(published.content[k]);
  assert.equal(prepare({},"75137").brand,"");
});

test("exclude site graphics from both candidates and direct image requests",async t=>{
  const previous=catalog.gateway;
  t.after(()=>{catalog.gateway=previous});
  const vehicle="https://car.autoimg.cn/album/vehicle.jpg";
  const graphics=["https://x.autoimg.cn/www/common/images/logo_slogan_new_2x.png",
    "https://z.autoimg.cn/fe/sidebar-pc/images/icon_questionnaire.png",
    "https://z.autoimg.cn/zixun/www/site/common/images/inquire-entry-img.png",
    "https://car.autoimg.cn/icons/logo.png","https://car.autoimg.cn/../test.jpg",
    "https://car.autoimg.cn.invalid/car.jpg"];
  let reads=0;
  catalog.gateway=async b=>{
    if(b.action==="recognize")return {spec:"75137",facts,photos:[...graphics,vehicle]};
    reads++;return {bytes:"stub"};
  };
  assert.deepEqual((await intake({},{action:"recognize",url},actor)).photos,[vehicle]);
  for(const url of graphics)await assert.rejects(intake({},{action:"photo",rights:true,url},actor));
  assert.equal(reads,0);
  await intake({},{action:"photo",url:vehicle,rights:true},actor);
  assert.equal(reads,1);
});
