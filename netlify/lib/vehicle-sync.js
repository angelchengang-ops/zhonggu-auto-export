"use strict";
const catalog=require("./vehicle-catalog");
const {unpack,project,check,transition,today}=require("./vehicle-business");
const productionBuild=require("../vehicle/production.cjs");
function production(context=process.env.CONTEXT,compiled=productionBuild){
  return context ? context==="production" : compiled===true;
}
const enabled=()=>process.env.VEHICLE_V2==="yes"&&production();
// Warm only the public read model while the static site and legacy admin remain live.
const canRefresh=()=>enabled()||(process.env.VEHICLE_V2==="warm"&&production());
const key="public-v2";
const open=event=>require("./employees").directory(event,"zhonggu-public-vehicles-v2");
async function read(actor){
  const at=Date.now();
  return {...unpack(await catalog.gateway({action:"directory",actor})),at};
}
function snapshot({head,rows,at}){
  return {head,at,items:rows.filter(r=>r.live).map(r=>project(r,at))};
}
function current(data,now=Date.now()){
  if(!data||!Array.isArray(data.items)||!Number.isSafeInteger(data.at))return null;
  const stale=now-data.at>125000||data.at>now+10000;
  return {...data,stale,items:data.items.map(r=>stale||r.offer.until&&r.offer.until<today(now)?
    {...r,label:"Price on request",offer:{...r.offer,mode:"ask",amount:null}}:r)};
}
async function sync(store,dir){
  const data=snapshot(dir);
  for(let i=0;i<3;i++){
    const record=await store.getWithMetadata(key,{type:"json"});
    if(record&&(record.data.head>data.head||record.data.head===data.head&&record.data.at>=data.at))return record.data;
    const result=await store.setJSON(key,data,record?{onlyIfMatch:record.etag}:{onlyIfNew:true});
    if(result.modified){
      const saved=await store.get(key,{type:"json"});
      if(saved?.head>=data.head)return saved;
    }
  }
  throw Error("Refresh pending");
}
async function cached(event){
  const store=await open(event);
  return current(await store.get(key,{type:"json"}));
}
async function refresh(event){
  if(!canRefresh())return;
  const saved=await sync(await open(event),await read("refresh"));
  console.info("Vehicle cache verified",saved.head,saved.items.length);
}
async function verifyImages(images,event){
  const {mediaPath,verify}=require("./vehicle-media");
  for(let i=0;i<images.length;i+=5)await Promise.all(images.slice(i,i+5).map(async path=>{
    const match=mediaPath.exec(path);
    if(match){check(await verify(event,match[1]),424);return}
    const url=new URL("/"+path,"https://zhongguauto.com");
    check(url.origin==="https://zhongguauto.com"&&url.pathname.startsWith("/images/"));
    const response=await fetch(url,{method:"HEAD",redirect:"error",signal:AbortSignal.timeout(3500)});
    check(response.ok&&/^image\//i.test(response.headers.get("content-type")||""),424);
  }));
}
async function manage(event,user){
  const actor=user.id;
  check(actor==="admin_chen"&&user.role==="admin",403);
  let b={};
  if(event.httpMethod==="POST"){
    check(!event.isBase64Encoded&&event.body&&Buffer.byteLength(event.body)<1450000);
    try{b=JSON.parse(event.body)}catch{check(false)}
    check(b&&typeof b.action==="string");
    if(b.action!=="uploadPhoto")check(Buffer.byteLength(event.body)<60000);
    check(!["testAI","generate"].includes(b.action),403);
    if(["recognize","photo","uploadPhoto"].includes(b.action))
      return require("./vehicle-intake").intake(event,b,actor);
  }
  const timeline=(before)=>catalog.gateway({action:"timeline",actor,id:b.id,before});
  if(b.action==="timeline"){
    check(Number.isSafeInteger(b.before)&&b.before>0);
    const entries=await timeline(b.before);
    if(entries.length<30&&catalog.published.some(c=>c.id===b.id)){
      const base=unpack([0,[],catalog.published.map(source=>({id:source.id,source,draft:{},rev:0}))]);
      entries.push({rev:0,actor:"初始目录",doc:base.rows.find(r=>r.id===b.id)});
    }
    return {entries};
  }
  const dir=await read(actor);
  if(b.action==="preview"){
    const r=dir.rows.find(r=>r.id===b.id);
    check(r&&r.rev===b.rev&&r.draft,409);
    const lang=["ar","es","fr","ru"].includes(b.lang)?b.lang:"en";
    const {preview}=await import("../vehicle/view.mjs");
    const {default:site}=await import("../vehicle/shell.mjs");
    return {html:preview(project({...r,live:r.draft,edited:true,listed:true}),site.shell,lang)};
  }
  if(b.action && b.action!=="sync"){
    const version=["restore","reprice"].includes(b.action);
    if(version)check(Number.isSafeInteger(b.version)&&b.version>=0);
    const previous=version&&b.version===0?unpack([0,[],catalog.published.map(source=>({id:source.id,source,draft:{},rev:0}))]).rows.find(r=>r.id===b.id):version?(await timeline(b.version+1)).find(v=>v.rev===b.version)?.doc:null;
    if(version)check(previous,409);
    const doc=transition(dir.rows,b,actor,previous);
    if(b.action==="approve")await verifyImages(doc.live.photos,event);
    const result=await catalog.gateway({action:"commit",head:dir.head,id:b.id,actor,rev:b.rev,
      event:b.action,reason:b.reason||"",doc});
    check(result?.rev===doc.rev&&result.head>dir.head,503);
    dir.head=result.head;
    const idx=dir.rows.findIndex(r=>r.id===doc.id);
    dir.rows[idx<0?dir.rows.length:idx]=doc;
  }
  let status="pending";
  try{
    const data=b.action?current(await sync(await open(event),dir)):await cached(event);
    if(data?.head===dir.head&&!data.stale)status="cached";
    if(data?.head>dir.head)status="reload";
  }catch{status="failed"}
  return {v2:true,head:dir.head,status,rows:dir.rows};
}
// Only current public vehicle information crosses into a new lead. Never touch old leads.
async function quote(body,event,load=cached){
  const id=body.vehicleId||body.vehicle_id;
  const clean={...body};
  for(const key of ["salePrice","sale_price","vehicleQuote","vehicleQuoteStatus"])delete clean[key];
  if(!id)return {body:clean};
  let timer,feed;
  try{
    feed=await Promise.race([load(event),new Promise(resolve=>{timer=setTimeout(resolve,1300)})]);
  }catch{}finally{clearTimeout(timer)}
  const item=feed?.items.find(r=>r.id===id);
  if(item&&!item.listed)return {conflict:"This vehicle is unavailable. Please choose another model."};
  if(!item||feed.stale)return {body:{...clean,vehicleQuoteStatus:"confirm"}};

  const seen=String(body.salePrice||body.sale_price||"").trim();
  if(seen&&seen!==item.label)return {conflict:"The offer has changed. Refresh the page to confirm the latest price."};
  return {body:{...clean,salePrice:item.label,vehicleQuote:{...item.offer,head:feed.head,id},vehicleQuoteStatus:"current"}};
}
module.exports={production,enabled,canRefresh,current,refresh,cached,snapshot,sync,manage,quote};
