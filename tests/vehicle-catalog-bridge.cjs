// CI-only function -> private test gateway -> real isolated PostgreSQL.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const auth = require("../netlify/functions/admin-session");
auth.requireStaffAdmin = async () => ({id:"ci_operator",role:"admin"});
const {handler} = require("../netlify/functions/admin-vehicles");
const catalog = require("../netlify/lib/vehicle-catalog");
assert.equal(process.env.VEHICLE_PORT, "18759");
process.env.VEHICLE_CATALOG_KEY = fs.readFileSync(0,"utf8").trim();
process.env.VEHICLE_CATALOG_URL = "https://vehicle.invalid/vehicle-catalog/v1";
const real = global.fetch;
global.fetch=(url,opts)=>{
  assert.equal(String(url),process.env.VEHICLE_CATALOG_URL);
  return real("http://127.0.0.1:18759/vehicle-catalog/v1",opts);
};
const headers = {origin:"https://zhongguauto.com","content-type":"application/json","x-vehicle-admin":"1"};
async function call(body, expected=200){
  const r=await handler({headers,httpMethod:body?"POST":"GET",body:JSON.stringify(body)});
  assert.equal(r.statusCode,expected);
  return JSON.parse(r.body);
}
(async()=>{
  const {rows}=await call();
  assert.equal(rows.length,48);
  assert.equal(rows.filter(r=>r.car.category==="new").length,37);
  assert.equal(rows.filter(r=>r.car.category==="used").length,11);
  const used=rows.find(r=>r.car.category==="used");
  const payload={id:used.id,action:"save",rev:0,draft:{caption:"Preview only",cover:"",visible:false}};
  await call(payload);
  await call(payload,409);
  const read=(await call()).rows.find(r=>r.id===used.id);
  assert.deepEqual(read.fields,payload.draft);
  const preview=catalog.project(catalog.published,used.id,read.fields);
  assert.equal(preview.find(c=>c.id===used.id).catalogVisible,false);
  assert.equal(read.car.price,used.car.price);
  console.log("Signed admin bridge verified with 37 new and 11 used vehicles");

  // Use the same signed gateway and disposable DB. The older fixture above has
  // no live record, so it must never enter the public read model.
  const {manage,snapshot}=require("../netlify/lib/vehicle-sync");
  const owner={id:"admin_chen",role:"admin"};
  require("../netlify/lib/employees").directory=async()=>{throw Error("No remote media or caches in CI")};
  const request=b=>manage({httpMethod:"POST",body:JSON.stringify(b)},owner);
  const source={action:"recognize",url:"https://car.autohome.com.cn/config/spec/75137.html",
    extra:"星愿 2026款 410km 自在版\n品牌：吉利银河\n能源类型：纯电动"};
  const {draft,spec}=await request(source);
  const id=draft.id;
  assert.equal(id,"autohome-75137");assert.equal(draft.brand,"Geely Galaxy");
  assert.equal(draft.year,"2026");assert.equal(draft.model,"Xingyuan");
  const stock="unknown",offer={mode:"ask",currency:"USD",amount:null,min:null,until:""};
  const create={action:"create",id,rev:0,sourceSpec:spec,offer,stock,content:{...draft,cover:used.images[0]}};
  const privateDraft=await request(create);
  assert.equal(snapshot(privateDraft).items.length,48);
  await assert.rejects(request(create),e=>e.status===409);
  const submitted=await request({action:"submit",id,rev:1});
  assert.equal(snapshot(submitted).items.length,48);
  for(const lang of ["en","fr","es","ru","ar"]){
    const {html}=await request({action:"preview",id,rev:2,lang});
    assert(html.includes(draft[lang]||draft.description));
    assert(!html.includes("<form"));
  }
  const signed=global.fetch;
  global.fetch=(url,opts)=>String(url)===new URL("/"+used.images[0],"https://zhongguauto.com").href&&opts.method==="HEAD"
      ? Promise.resolve(new Response(null,{headers:{"content-type":"image/jpeg"}})) : signed(url,opts);
  const approved=await request({action:"approve",id,rev:2});
  const listed=snapshot(approved).items.find(r=>r.id===id);
  assert(listed.listed&&listed.offer.amount===null&&listed.stock==="unknown");
  const history=await request({action:"timeline",id,before:9999});
  assert.deepEqual(history.entries.map(e=>e.event),["approve","submit","create"]);
  assert.equal((await request({action:"unlist",id,rev:3})).rows.find(r=>r.id===id).listed,false);
  console.log("SQL verified: signed intake, draft isolation, duplicate rejection, five previews, approval, timeline and unlisting");
})().catch(e=>{console.error(e);process.exitCode=1;});
