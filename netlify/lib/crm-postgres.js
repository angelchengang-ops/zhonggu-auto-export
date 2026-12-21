const {createHmac} = require("node:crypto");
const {isDeepStrictEqual} = require("node:util");
const {setTimeout: delay} = require("node:timers/promises");

async function mode() {
  let value = process.env.CRM_STORAGE_MODE || "blobs";
  if (value === "controlled") {
    const store = await require("../functions/crm-store").getBlobStore();
    if (!store) throw new Error("CRM cutover state unavailable");
    const state = await store.get("pg-cutover/state", {type:"json", consistency:"strong"});
    if (!state) throw new Error("Initialize CRM cutover state before enabling the release");
    value = state.mode;
  }
  if (!["blobs", "drain", "postgres"].includes(value)) throw new Error("Unknown CRM storage mode");
  return value;
}

// Reuse one authenticated origin connection. Rotate resolved addresses after a
// connect failure, never the hostname, SNI, certificate policy or credentials.
const https = require("node:https");
const dns = require("node:dns");
const zlib = require("node:zlib");
const pool = new https.Agent({keepAlive:true, maxSockets:8, maxFreeSockets:3, timeout:15000});
const transient = new Set(["EAI_AGAIN","ENOTFOUND","ECONNRESET","ETIMEDOUT","ECONNREFUSED",
  "EPIPE","EHOSTUNREACH","ENETUNREACH","EINCOMPLETE","ECONNECTTIMEOUT","ERR_STREAM_PREMATURE_CLOSE"]);
function selectAddress(attempt) {
  return (name,opts,callback)=>dns.lookup(name,{...opts,all:true},(err,rows)=>{
    if(err)return callback(err);
    if(!rows.length)return callback(Object.assign(new Error("DNS"),{code:"ENOTFOUND"}));
    const index=attempt%rows.length;
    if(opts.all)return callback(null,rows.slice(index).concat(rows.slice(0,index)));
    callback(null,rows[index].address,rows[index].family);
  });
}

function post(url,body,headers,attempt,budget){
  return new Promise((resolve,reject)=>{
    const req=https.request(url,{method:"POST",agent:pool,lookup:selectAddress(attempt),
      headers:{...headers,"Content-Length":Buffer.byteLength(body),"Accept-Encoding":"gzip"}});
    const stop=code=>req.destroy(Object.assign(new Error(code),{code}));
    const dial=setTimeout(()=>stop("ECONNECTTIMEOUT"),[2700,3500,4500][attempt]);
    const total=setTimeout(()=>stop("ETIMEDOUT"),budget);
    function clear(){clearTimeout(dial);clearTimeout(total);}
    req.once("socket",s=>{
      if(s.connecting)s.once("secureConnect",()=>clearTimeout(dial));
      else clearTimeout(dial);
    });
    req.once("error",err=>{clear();reject(err);});
    req.once("response",res=>{
      const buffer=[];
      res.on("data",chunk=>buffer.push(chunk));
      res.once("error",err=>{clear();reject(err);});
      res.once("end",()=>{
        clear();
        if(res.statusCode!==200)return resolve({status:res.statusCode});
        try{
          const bytes=Buffer.concat(buffer);
          const raw=res.headers["content-encoding"]==="gzip"?zlib.gunzipSync(bytes):bytes;
          resolve({status:200,data:JSON.parse(raw.toString("utf8"))});
        }catch{reject(Object.assign(new Error("Incomplete CRM reply"),{code:"EINCOMPLETE"}));}
      });
    });
    req.end(body);
  });
}

async function rpc(request, transport=post) {
  const url = new URL(process.env.CRM_STORAGE_URL);
  const secret = process.env.CRM_STORAGE_KEY || "";
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/crm-storage/v1" || url.search || url.hash || secret.length < 32) {
    throw new Error("CRM storage connection is not configured");
  }
  const body = JSON.stringify(request);
  const retryable=["snapshot","marked","getMeta","searchPage"].includes(request.op) ||
    (request.op==="appendFollowup" && !!request.note?.requestId);
  const deadline=Date.now()+(retryable?17800:12000);
  for(let attempt=0;;attempt++){
    const stamp=String(Math.floor(Date.now()/1000));
    const sig=createHmac("sha256",secret).update(stamp+".").update(body).digest("hex");
    const start=Date.now();
    try{
      const response=await transport(url,body,{"Content-Type":"application/json","X-CRM-Time":stamp,
        "X-CRM-Signature":sig},attempt,Math.max(1,Math.min(12000,deadline-start)));
      if(response.status===200)return response.data;
      throw Object.assign(new Error("CRM gateway"),{gatewayStatus:response.status});
    }catch(err){
      const status=err.gatewayStatus;
      if(status===409)throw Object.assign(new Error("客户已更新或改派，请刷新后核对。"),{statusCode:409,gatewayStatus:409});
      const canRetry=retryable && attempt<2 && deadline-Date.now()>1600 &&
        (transient.has(err.code)||[408,502,503,504].includes(status));
      console.warn("[crm-storage]",request.op,attempt+1,status||String(err.code||"unknown").replace(/[^A-Z0-9_]/g,"").slice(0,42),
        Date.now()-start,canRetry?"retry":"stop");
      if(!canRetry)throw Object.assign(new Error("CRM 连接暂时不稳定，请稍后重试。"),
        {statusCode:503,gatewayStatus:status,code:"CRM_UNAVAILABLE"});
      await delay(100*(attempt+1)+Math.floor(Math.random()*120));
    }
  }
}

async function mutateRows(transform, scope, send = rpc) {
  for (let attempt=0; attempt<16; attempt++) {
    const {items, version} = await send({op:"snapshot", scope});
    const before = new Map(items.map(item=>[item.id, structuredClone(item)]));
    const result = await transform(items);
    if (!result.items) return result.value;
    const records = result.items.filter(item=>!isDeepStrictEqual(before.get(item.id), item));
    if (!records.length || (await send({op:"commit", scope, version, records})).modified) {
      return result.includeStorage ? {...result.value, storage:"postgres"} : result.value;
    }
    await delay(Math.min(100, (attempt+1)*6) + Math.floor(Math.random()*10));
  }
  throw Object.assign(new Error("客户资料正在更新，请重试。"), {statusCode:503});
}

module.exports = {mode, rpc, mutateRows};
