const test=require("node:test");
const assert=require("node:assert/strict");
const core=require("../netlify/lib/vehicle-business");
const catalog=require("../netlify/lib/vehicle-catalog");
const sync=require("../netlify/lib/vehicle-sync");
const raw=catalog.published.map(source=>({source,id:source.id,rev:0,draft:{}}));
const rows=core.unpack([0,[],raw]).rows;
const b=rows.find(r=>r.id==="used-bestune-b70-2022");
const step=(r,action,args={},prior)=>core.transition([r],{id:r.id,rev:r.rev,action,...args},"admin_chen",prior);
test("legacy price buckets, originals and independent vehicle history",()=>{
  assert.deepEqual([rows.length,rows.filter(r=>r.offer.amount&&r.offer.currency==="USD").length,
    rows.filter(r=>r.offer.currency==="RMB").length,rows.filter(r=>!r.offer.amount).length],[48,36,7,5]);
  rows.forEach(r=>core.content(r.live));
  assert.equal(core.project(b).label,"US$6,500");
  const draft=step(b,"edit",{content:{...b.live,caption:"New photo"}});
  const pending=step(draft,"submit");
  assert.equal(core.project(pending).content,null);
  assert.throws(()=>step(pending,"edit",{content:b.live}));
  const higher=step(pending,"price",{offer:{...b.offer,amount:6800}});
  assert.throws(()=>step(higher,"approve",{rev:pending.rev}),{status:409});
  const done=step(step(higher,"unlist"),"approve");
  assert.equal(done.offer.amount,6800);
  assert.equal(done.live.caption,"New photo");
  assert.equal(done.listed,false);
  assert.equal(core.project(done).offer.amount,null);
  const retry=step(step(done,"restore",{},b),"submit");
  assert.equal(step(retry,"approve").offer.amount,6800);
  assert.equal(step(done,"reprice",{},b).offer.amount,6500);
  assert.equal(b.offer.amount,6500);
  assert.equal(catalog.published.find(c=>c.id===b.id).guidePriceRmb,"105,900 RMB");
});
test("replenishment does not relist; price confirmation, expiry and conflicting versions",()=>{
  let r=step(b,"supply",{stock:"sold"});
  assert.throws(()=>step(r,"list"));
  r=step(r,"supply",{stock:"ready"});
  assert(!r.listed);
  assert(step(r,"list").listed);
  for(const amount of [0,1.5,-1,9000])assert.throws(()=>step(b,"price",{offer:{...b.offer,amount}}));
  const p=step(b,"price",{offer:{...b.offer,amount:9000,until:core.today()},confirmed:true});
  assert.equal(core.project(p,Date.now()+86400000).offer.amount,null);
  assert.throws(()=>step(b,"price",{rev:3,offer:b.offer}));
  assert.throws(()=>step(b,"edit",{content:{...b.live,cover:"https://example.org/image.jpg"}}));
});
test("new SKU is private until approved, reject, withdrawal, no blind duplicate",()=>{
  const payload={action:"create",id:"new-test-49",rev:0,offer:b.offer,content:{...b.live,model:"Test 49",title:"Test 49"}};
  const r=core.transition(rows,payload,"admin_chen");
  assert.throws(()=>core.transition(rows,{...payload,content:b.live},"admin_chen"));
  assert.throws(()=>step(r,"list"));
  assert.equal(core.project(r),null);
  const p=step(r,"submit");
  assert.equal(step(p,"reject",{reason:"Verify"}).note,"Verify");
  assert.equal(step(p,"withdraw").state,"draft");
  const live=step(p,"approve");
  const dir=core.unpack([1,[{id:r.id,rev:live.rev,doc:live}],raw]);
  assert.equal(dir.rows.length,49);
  assert.equal(core.project(live).path,"/vehicles/new-test-49.html");
  assert(!/actor|reason|admin_chen|draft/.test(JSON.stringify(sync.snapshot(dir))));
});
test("new inquiries compare the price observed, no NAS dependency; monotonic cache",async()=>{
  const at=Date.now(),dir={head:4,rows:[b],at};
  let data;
  const store={getWithMetadata:async()=>data&&{data,etag:"etag"},get:async()=>data,
    setJSON:async(k,v)=>{data=v;return {modified:true}}};
  await sync.sync(store,dir);
  await sync.sync(store,{...dir,head:3});
  assert.equal(data.head,4);
  assert.equal(sync.current(data,at+126000).items[0].offer.amount,null);
  const body={vehicleId:b.id,salePrice:"US$6,500"};
  assert.equal((await sync.quote(body,{},async()=>data)).body.vehicleQuote.amount,6500);
  assert((await sync.quote({...body,salePrice:"1"},{},async()=>data)).conflict);
  assert.equal((await sync.quote(body,{},async()=>{throw Error()})).body.salePrice,undefined);
  assert.equal((await sync.quote(body,{},async()=>sync.snapshot({...dir,rows:[step(b,"unlist")]}))).body,undefined);
  await assert.rejects(sync.manage({httpMethod:"GET"},{role:"admin",id:"other"}),{status:403});
});

test("public response and admin preview use reviewed data only, including markup, schema and WhatsApp",async()=>{
  const {view,preview}=await import("../netlify/vehicle/view.mjs");
  const site=(await import("../netlify/vehicle/shell.mjs")).default;
  const read=path=>require("node:fs").readFileSync(path,"utf8");
  const detail=read(b.id+".html"), price=step(b,"price",{offer:{...b.offer,amount:6800}});
  const build=r=>view(site,sync.snapshot({rows:rows.map(x=>x.id===b.id?r:x),head:1,at:Date.now()}));
  const listing=build(price);
  for(const name of ["index.html","used-cars.html",b.id+".html"]){
    const html=listing.html(read(name),"/"+name);
    assert.match(html,/6,800/);
    assert.doesNotMatch(html,/6,500/);
    for(const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))JSON.parse(match[1]);
  }
  assert.equal(listing.cars(catalog.published).find(c=>c.id===b.id).salePriceUsd,6800);
  const hidden=build(step(price,"unlist"));
  assert(!hidden.cars(catalog.published).some(c=>c.id===b.id));
  assert(!hidden.html(read("used-cars.html"),"/used-cars.html").includes('data-vehicle-id="'+b.id+'"'));
  const stopped=hidden.html(detail,core.pathFor(b.id));
  assert.match(stopped,/currently unavailable/);
  assert.doesNotMatch(stopped,/6,500|6,800|<form|data-whatsapp-bubble/);
  const fresh=core.transition(rows,{action:"create",id:"fixture-49",rev:0,
    offer:price.offer,content:{...b.live,brand:"Example",title:"A & B",model:"Custom",description:"Public text",seo:"Fixture",ar:"سيارة"}},"admin_chen");
  const approved=step(step(fresh,"submit"),"approve");
  const latest=view(site,sync.snapshot({rows:[...rows,approved],head:5,at:Date.now()}));
  const page=latest.html("","/vehicles/fixture-49.html","ar");
  assert.match(page,/سيارة/);assert.match(page,/A &amp; B/);
  assert.match(page,/name="vehicle_id" value="fixture-49"/);
  assert.match(page,/name="sale_price" value="US\$6,800"/);
  assert.match(page,/name="calling_code"/);
  assert.doesNotMatch(page,/bestune-b70-2022\.html|6,500|data-stock-model="Used 2022|admin_chen/);
  if(page.includes("data-whatsapp-bubble"))assert.match(page,/fixture-49\.html/);
  assert.match(latest.sitemap("<urlset></urlset>"),/vehicles\/fixture-49.html/);
  assert.match(latest.html(read("used-cars.html"),"/used-cars.html"),/fixture-49/);
  assert.doesNotMatch(preview(core.project(approved),site.shell,"ar"),/<script|<form/);
  assert.doesNotMatch(view(site,null).html(detail,core.pathFor(b.id)),/6,500|<form/);
});
