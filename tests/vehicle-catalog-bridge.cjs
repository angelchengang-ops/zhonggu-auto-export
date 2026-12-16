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
})().catch(e=>{console.error(e);process.exitCode=1;});
