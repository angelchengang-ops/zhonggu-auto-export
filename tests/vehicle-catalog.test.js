const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const catalog=require("../netlify/lib/vehicle-catalog");
const {requestReview}=require("../netlify/lib/vehicle-review");
const auth=require("../netlify/functions/admin-session");
const {handler}=require("../netlify/functions/admin-vehicles");
const cars=catalog.published;
const sample=()=>cars.map((source,i)=>({source,id:source.id,draft:{},rev:0}));
const draft={caption:"Example",visible:false,cover:cars[0].images[0]};
const id=cars[0].id;
test("catalog rows retain source and order; stale inventory fails closed",()=>{
  assert.deepEqual(catalog.checkedRows(sample()).map(r=>r.car),cars);
  assert.throws(()=>catalog.checkedRows(sample().reverse()),{status:409});
  const changed=sample();changed[0].source={...cars[0],price:"1"};
  assert.throws(()=>catalog.checkedRows(changed),{status:409});
});
test("only three listing fields cross the release boundary",()=>{
  for(const invalid of [{price:1},{cover:"images/private.png"},{visible:0},{caption:"<script>"}]){
    assert.throws(()=>catalog.project(cars,id,{...draft,...invalid}),{status:400});
  }
  const out=catalog.project(cars,id,draft);
  assert.deepEqual(out.slice(1),cars.slice(1));
  assert.deepEqual(out[0],{...cars[0],catalogCaption:"Example",catalogVisible:false,catalogCover:draft.cover});
});
test("vehicle backend is isolated, unavailable service does not break admin session",async t=>{
  const {requireStaffAdmin,gateway}=getRefs();
  function getRefs(){return {requireStaffAdmin:auth.requireStaffAdmin,gateway:catalog.gateway};}
  t.after(()=>{auth.requireStaffAdmin=requireStaffAdmin;catalog.gateway=gateway});
  let calls=0;
  catalog.gateway=async()=>{calls++;throw Error("not for display");};
  assert.equal((await handler({httpMethod:"GET"})).statusCode,401);
  auth.requireStaffAdmin=async()=>auth.json(403,{});
  assert.equal((await handler({httpMethod:"GET"})).statusCode,403);
  auth.requireStaffAdmin=async()=>({id:"ci",role:"admin"});
  assert.equal((await handler({httpMethod:"POST",headers:{}})).statusCode,403);
  assert.equal(calls,0);
  const r=await handler({httpMethod:"GET"});
  assert.equal(r.statusCode,503); assert.doesNotMatch(r.body,/not for display/);
  assert.equal(calls,1);
  assert.equal(auth.requireAdmin({}).statusCode,401);
  const config=fs.readFileSync("ops/vehicle-catalog/compose.yaml","utf8");
  assert.doesNotMatch(config,/crm|5432|external:|network_mode: host/i);
  assert.match(config,/listen_addresses=''/);
});
test("review sends single-car delta to review branch only, never merges",async t=>{
  const env={URL:"https://zhongguauto.com",VEHICLE_REVIEW_TOKEN:"fixture",VEHICLE_REVIEW_ENABLED:"yes"};
  const prev=Object.keys(env).map(k=>[k,process.env[k]]), fetch0=global.fetch;
  t.after(()=>{for(const [k,v] of prev){if(v===undefined)delete process.env[k];else process.env[k]=v;}global.fetch=fetch0;});
  Object.assign(process.env,env);
  const methods=[],sha="a".repeat(40);
  global.fetch=async(url,opts)=>{
    const body=opts.body && JSON.parse(opts.body);
    let data;
    if(opts.method!=="GET")methods.push(opts.method);
    if(url.includes("/git/ref/heads/")) data={object:{sha}};
    else if(url.includes("/pulls?")||url.includes("matching-refs")) data=[];
    else if(url.endsWith("/git/refs")){assert.match(body.ref,/^refs\/heads\/vehicle-review\//);data={};}
    else if(url.includes("cars.json?"))data={content:Buffer.from(JSON.stringify(cars)).toString("base64"),sha};
    else if(url.includes("vehicle-listings.json?"))data={content:Buffer.from(JSON.stringify(catalog.listings)).toString("base64"),sha};
    else if(url.endsWith("data/vehicle-listings.json")){
      assert.match(body.branch,/^vehicle-review\//);
      assert.deepEqual(JSON.parse(Buffer.from(body.content,"base64")),{...catalog.listings,[id]:draft});data={};
    }else if(url.endsWith("/pulls")){assert.equal(body.base,"main");data={number:56};}
    else assert.fail(url);
    return {ok:true,json:async()=>data};
  };
  assert.equal(await requestReview({id,rev:1,fields:draft,live:{}}),56);
  assert.deepEqual(methods,["POST","PUT","POST"]);
});

test("built public cards match the approved listing, in order, without changing the source",()=>{
  const {applyListings}=require("../scripts/lib/vehicle-listings");
  const actual=applyListings(cars,catalog.listings);
  const listed=actual.filter(c=>c.catalogVisible!==false);
  const fresh=listed.filter(c=>c.category==="new"),used=listed.filter(c=>c.category==="used");
  for (const [file,expected] of [["new-cars.html",fresh],["used-cars.html",used],["index.html",[...fresh,...used.slice(0,6)]]]){
    const html=fs.readFileSync(file,"utf8");
    const cards=[...html.matchAll(/<article class="vehicle-card static-vehicle-card" data-vehicle-id="([^"]+)">([\s\S]*?)<\/article>/g)];
    assert.deepEqual(cards.map(m=>m[1]),expected.map(c=>c.id),file);
    for(const [i,c] of expected.entries()){
      const image=c.catalogCover || c.mainImage || c.image || c.images?.[0];
      if(image)assert.ok(cards[i][2].includes('src="'+image+'"'),c.id);
    }
  }
  assert.deepEqual(JSON.parse(fs.readFileSync("cars.json","utf8")),cars);
});

test("only catalog reads retry transient failures, never stale versions, authentication failures or writes",async t=>{
  const env={VEHICLE_CATALOG_URL:"https://vehicle.invalid/vehicle-catalog/v1",VEHICLE_CATALOG_KEY:"a".repeat(64)};
  const prev=Object.keys(env).map(k=>[k,process.env[k]]), fetch0=global.fetch;
  t.after(()=>{for(const [k,v] of prev){if(v===undefined)delete process.env[k];else process.env[k]=v;}global.fetch=fetch0;});
  Object.assign(process.env,env);
  for (const [action,reason,attempts] of [["list",0,2],["list",503,2],["list",403,1],["list",409,1],["save",0,1],["save",503,1]]){
    let calls=0;
    global.fetch=async(url,opts)=>{
      assert.equal(opts.headers["Accept-Encoding"],"gzip");
      assert.match(opts.headers["X-Signature"],/^[a-f0-9]{64}$/);
      if(++calls===2) return Response.json({data:["ok"]});
      if(!reason)throw new DOMException("slow response","TimeoutError");
      return new Response(null,{status:reason});
    };
    const pending=catalog.gateway({action,actor:"fixture"});
    if(attempts===2) assert.deepEqual(await pending,["ok"]);
    else await assert.rejects(pending);
    assert.equal(calls,attempts);
  }
});
