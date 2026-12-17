"use strict";
const crypto=require("node:crypto");
const {check}=require("./vehicle-business");
const catalog=require("./vehicle-catalog");
const mediaPath=/^images\/vehicle-media\/([a-f0-9]{64})\.webp$/;
const media=event=>require("./employees").directory(event,"zhonggu-vehicle-media-v1");
function specFrom(url){
  const m=typeof url==="string"&&url.length<=600&&url.match(/^https:\/\/(?:www|car|m|car\.m)\.autohome\.com\.cn\/(?:config\/)?spec\/([1-9]\d{2,7})(?:\.html|\/)?(?:[?#]\S*)?$/i);
  check(m);return m[1];
}
const clean=x=>typeof x==="string"?x.replace(/[<>\x00-\x1f]/g," ").trim().slice(0,80):"";
function prepare(facts,spec){
  const f=Object.fromEntries(Object.entries(facts).map(([k,v])=>[k,clean(v)]));
  const year=/^(?:19|20)\d\d$/.test(f.year)?f.year:"";
  const labels={energy:"Energy",engine:"Engine",range:"Range",transmission:"Transmission",
    power:"Power",dimensions:"Dimensions",seats:"Seats",battery:"Battery",body:"Body"};
  const words={"吉利银河":"Geely Galaxy","吉利汽车":"Geely","吉利":"Geely","一汽奔腾":"Bestune","小马":"Xiaoma",
    "星愿":"Xingyuan","比亚迪":"BYD","奇瑞":"Chery","纯电动":"Battery electric","汽油":"Gasoline","自动":"Automatic"};
  const en=k=>words[f[k]]||f[k]||"";
  const brand=en("brand"),model=en("model"),trim=en("trim").replace(/自在版/g,"Zizai Edition");
  const title=[brand,model,year,trim].filter(Boolean).join(" ").slice(0,190);
  const specs=Object.entries(labels).filter(([k])=>f[k]).map(([k,v])=>v+": "+en(k)).join("\n");
  const text=title?title+". ":"";
  return {id:"autohome-"+spec,category:"new",brand,model,year,trim,title,caption:[year,trim].filter(Boolean).join(" "),
    description:text+"Check the specifications and request an export quotation for your destination.",
    seo:text+"Vehicle specifications and export enquiries from China.",specs,
    fr:text+"Consultez la fiche technique et demandez un devis pour votre destination.",
    es:text+"Consulta las especificaciones y solicita una cotización para tu destino.",
    ar:text+"اطلب المواصفات وعرض تصدير إلى وجهتك.",ru:text+"Уточните характеристики и запросите предложение для вашей страны.",
    photos:[],cover:""};
}
function validateCopy(obj){
  check(obj&&typeof obj==="object"&&!Array.isArray(obj),423);
  const out={};
  for(const k of ["brand","model","trim","title","caption","description","specs","seo","fr","ar","es","ru"]){
    const v=obj[k];
    if(v===undefined)continue;
    check(typeof v==="string"&&v.length<=({specs:5000,description:2000,fr:2000,ar:2000,es:2000,ru:2000,seo:500}[k]||200)
      &&!/[<>\x00-\x09\x0b-\x1f]|https?:|ready[- ]stock|in stock|USD|CNY|RMB|[¥￥$]|现车|万元|en stock|в наличии|متوفر في المخزون/i.test(v),423);
    if(v.trim())out[k]=v.trim();
  }
  return out;
}
async function savePhoto(event,b){
  check(b.rights===true&&typeof b.bytes==="string"&&b.bytes.length<=1400000);
  const bytes=Buffer.from(b.bytes,"base64");
  check(bytes.length>=30&&bytes.length<=1048576&&bytes.toString("ascii",0,4)==="RIFF"&&
    bytes.readUInt32LE(4)===bytes.length-8&&bytes.toString("ascii",8,12)==="WEBP");
  // Canvas can include VP8X + ICCP before the VP8 keyframe. Reject animations,
  // extra payloads and inconsistent container sizes before any blob write.
  let pos=12;
  if(bytes.toString("ascii",12,16)==="VP8X"){
    check(bytes.readUInt32LE(16)===10&&!(bytes[20]&~32));
    pos=30;
    if(bytes[20]===32){
      check(bytes.length>=38&&bytes.toString("ascii",pos,pos+4)==="ICCP");
      const n=bytes.readUInt32LE(pos+4);
      pos+=8+n+n%2;
    }
  }
  check(pos+18<=bytes.length&&bytes.toString("ascii",pos,pos+4)==="VP8 ");
  const size=bytes.readUInt32LE(pos+4);
  check(pos+8+size+size%2===bytes.length&&bytes.toString("hex",pos+11,pos+14)==="9d012a");
  const w=bytes.readUInt16LE(pos+14)&16383,h=bytes.readUInt16LE(pos+16)&16383;
  if(pos!==12)check(bytes.readUIntLE(24,3)+1===w&&bytes.readUIntLE(27,3)+1===h);
  check(Math.min(w,h)>=300&&Math.max(w,h)<=1920);
  const hash=crypto.createHash("sha256").update(bytes).digest("hex");
  const store=await media(event);
  await store.set(hash,new Uint8Array(bytes),{onlyIfNew:true});
  return {path:"images/vehicle-media/"+hash+".webp"};
}
// A configuration page can contain only the site logo and navigation icons.
function candidate(url){
  return typeof url==="string"&&url.length<400&&!url.includes("..")&&
    /^https:\/\/(?:[a-z0-9-]+\.)+autoimg\.cn\/[\w./-]+\.(?:jpe?g|png|webp)$/i.test(url)&&
    !/^https:\/\/(?:x|z)\.autoimg\.cn\//i.test(url)&&
    !/(?:\/|[_.-])(?:logo|icons?|avatar|qrcode|placeholder|slogan|sprite|default)(?:[_.\/-]|$)/i.test(url);
}
async function intake(event,b,actor){
  check(actor==="admin_chen",403);
  if(b.action==="uploadPhoto")return savePhoto(event,b);
  if(b.action==="photo"){
    check(b.rights===true&&candidate(b.url));
    return catalog.gateway({action:"photo",actor,url:b.url});
  }
  if(b.action==="generate"){
    check(b.facts&&typeof b.facts==="object"&&!Array.isArray(b.facts));
    const ret=await catalog.gateway({action:"generate",actor,facts:b.facts});
    return ret.enabled?{enabled:true,copy:validateCopy(ret.copy)}:{enabled:false};
  }
  const spec=specFrom(b.url);
  const extra=b.extra||"";
  check(typeof extra==="string"&&extra.length<=8000);
  const source=await catalog.gateway({action:"recognize",actor,url:b.url,extra});
  check(source?.spec===spec&&Array.isArray(source.photos),503);
  return {...source,photos:source.photos.filter(candidate),draft:prepare(source.facts,spec)};
}
module.exports={intake,mediaPath,media,prepare,specFrom,validateCopy};
