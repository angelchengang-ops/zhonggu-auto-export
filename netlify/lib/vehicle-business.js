"use strict";
const catalog = require("./vehicle-catalog");
const {fail} = catalog;
const word = x => String(x?.en || (typeof x==="object" ? "" : x ?? "")).trim();
const today = (now=Date.now()) => new Date(now+28800000).toISOString().slice(0,10);
const dict = a=>a && typeof a==="object" && !Array.isArray(a);
function check(ok,status=400){ if(!ok) fail(status); }
function field(x,n=160){
  check(typeof x==="string" && x.length<=n && !/[<>\x00-\x09\x0b-\x1f]/.test(x));
  return x.trim();
}
function initial(row){
  const c=row.car, raw=word(c.salePriceDisplay||c.fobPriceDisplay||c.fobNanShaUsd||c.price);
  const amount=/^[\d, $.USDRMB]+$/.test(raw)?Number(raw.replace(/[^\d]/g,"")):0;
  const cover=row.live.cover||row.images[0]||"";
  const live={category:c.category,brand:word(c.brand),model:word(c.model),year:word(c.year||c.modelYear),
    trim:word(c.trimEn||c.configuration||c.trim),title:word(c.title||c.model),
    caption:row.live.caption||word(c.cardSubtitle),cover,photos:row.images,description:word(c.descriptionEn||c.description),
    specs:word(c.detailSpecs)||["engine","transmission","fuel","mileage","availableColor","location"].filter(k=>word(c[k])).map(k=>k+": "+word(c[k])).join("\n"),
    seo:word(c.metaDescription),fr:word(c.description?.fr),ar:word(c.description?.ar),
    es:word(c.description?.es),ru:word(c.description?.ru)};
  // Legacy descriptions can contain a hardcoded price, including in translations.
  // Keep commercial terms out of editable copy and fetch them only from the offer.
  for(const key of ["description","seo","caption","fr","ar","es","ru","specs"]){
    if(raw)live[key]=live[key].replaceAll(raw,"the current listed price")
      .replace(/(?:US\$|USD|RMB|CNY|\$)\s*\d[\d,]{3,}|\d[\d,]{3,}\s*(?:USD|RMB|CNY)/gi,"the current listed price");
  }
  const draft=row.rev?{...live,cover:row.fields.cover||cover,caption:row.fields.caption}:null;
  return {id:c.id,rev:0,live,draft,state:draft?"draft":"clean",stock:"unknown",listed:row.live.visible,
    offer:{amount:amount||null,currency:/RMB/.test(raw)?"RMB":"USD",mode:!amount?"ask":c.salePriceDisplay||!c.fobPriceDisplay?"sale":"fob",
      port:c.fobNanShaUsd?"Nansha":"",min:null,until:""},original:raw,
    ...(draft?{note:"原列表草稿已保留，原隐藏选项未自动执行"}:{})};
}
function unpack(data){
  check(Array.isArray(data)&&data.length===3,503);
  const [head,editions,baseline]=data;
  check(Number.isSafeInteger(head)&&head>=0&&Array.isArray(editions),503);
  const base=catalog.checkedRows(baseline).map(initial);
  const rows=new Map(base.map(r=>[r.id,r]));
  for(const {id,rev,doc} of editions){
    check(doc?.id===id&&rev===doc.rev&&rev>0,409);
    rows.set(id,doc);
  }
  return {head,rows:[...rows.values()]};
}
function content(input){
  check(dict(input));
  const out={};
  for(const k of ["brand","model","category","year","trim","title","caption","cover","description","specs","seo","fr","ru","ar","es"]){
    out[k]=field(input[k]??"", k==="specs"?5000:k==="cover"?400:k==="seo"?500:
      ["description","fr","ru","ar","es"].includes(k)?2000:200);
  }
  check(["new","used"].includes(out.category)&&out.title&&out.brand&&out.model&&(!out.year||/^(19|20)\d\d$/.test(out.year)));
  for(const key of ["title","caption","description","specs","seo","fr","ar","es","ru"]){
    check(!/(?:US\$|USD|RMB|CNY|\$)\s*\d[\d,]{3,}|\d[\d,]{3,}\s*(?:USD|RMB|CNY)/i.test(out[key]),423);
  }
  check(Array.isArray(input.photos)&&input.photos.length<=30);
  out.photos=[...new Set([out.cover,...input.photos].filter(Boolean).map(p=>{
    check(typeof p==="string" && /^images\/[\w./ -]+\.(png|jpe?g|avif|webp)$/i.test(p)&&!p.includes("..")&&p.length<=400);
    return p;
  }))];
  return out;
}
function price(input,old,confirmed){
  check(dict(input));
  const {mode,currency,amount,min,until}=input;
  check(["fob","sale","ask"].includes(mode)&&["USD","RMB"].includes(currency));
  check(mode==="ask"?amount===null:Number.isSafeInteger(amount)&&amount>0&&amount<=99999999);
  check(min===null||Number.isSafeInteger(min)&&min>=1&&min<=99999);
  check(until===""||typeof until==="string"&&/^\d{4}-\d\d-\d\d$/.test(until)&&until>=today()&&
    Number.isFinite(Date.parse(until))&&new Date(until).toISOString().startsWith(until));
  if(old?.amount && amount && (old.currency!==currency||Math.abs(amount-old.amount)*5>old.amount))check(confirmed===true,422);
  return {mode,currency,amount,min,until,port:mode==="fob"?field(input.port||"",80):""};
}
const identity=c=>[c.category,c.brand,c.model,c.year,c.trim].join("|").toLowerCase().normalize("NFKC").replace(/[\s._-]/g,"");
function transition(rows,b,actor,previous){
  const {action,id,rev}=b;
  check(typeof id==="string"&&/^[a-z0-9][a-z0-9-]{1,119}$/.test(id));
  const found=rows.find(r=>r.id===id);
  check(action==="create"?!found&&rev===0:found&&found.rev===rev,409);
  const r=found?structuredClone(found):{id,rev:0,listed:false,live:null,stock:"unknown",original:""};
  const reason=field(b.reason||"",240);
  switch(action){
    case "price": case "reprice":
      r.offer=price(action==="price"?b.offer:previous?.offer,r.offer,b.confirmed);
      r.priced=true;
      break;
    case "supply":
      check(["ready","order","sold","paused","unknown"].includes(b.stock));
      r.stock=b.stock;
      if(["sold","paused"].includes(r.stock)) r.listed=false;
      break;
    case "list": case "unlist":
      check(r.live&&r.listed!==(action==="list"),409);
      if(action==="list") check(!["sold","paused"].includes(r.stock)&&(!r.offer.until||today()<=r.offer.until),409);
      r.listed=action==="list"; break;
    case "restore": case "edit": case "create":{
      check(r.state!=="pending",409);
      if(action==="create"){
        r.offer=price(b.offer);
        if(b.stock!==undefined){
          check(["unknown","ready","order"].includes(b.stock));
          r.stock=b.stock;
        }
        if(b.sourceSpec){
          check(typeof b.sourceSpec==="string"&&/^[1-9]\d{2,7}$/.test(b.sourceSpec)&&id==="autohome-"+b.sourceSpec);
          check(!rows.some(x=>x.sourceSpec===b.sourceSpec),409);
          r.sourceSpec=b.sourceSpec;
        }
      }
      const c=content(action==="restore"?previous?.live:b.content);
      check(!r.live||r.live.category===c.category);
      check((r.live&&identity(r.live)===identity(c))||!rows.some(other=>other.id!==id&&[other.live,other.draft].some(d=>d&&identity(d)===identity(c))),409);
      r.draft=c; r.state="draft"; r.note="";break;
    }
    case "submit":
      check(r.state==="draft"&&r.draft?.cover&&r.draft.description&&r.draft.title,409);
      if(r.sourceSpec){
        check(r.draft.category==="new"&&r.draft.year&&r.draft.trim&&r.draft.specs&&r.draft.seo,409);
        check(!/[\u3400-\u9fff]/u.test([r.draft.title,r.draft.brand,r.draft.model,r.draft.trim,r.draft.description,r.draft.caption,r.draft.specs,r.draft.seo].join(" ")),423);
      }
      r.state="pending";break;
    case "withdraw":case "reject":
      check(r.state==="pending"&&(action==="withdraw"||reason),409);
      r.state=action==="reject"?"returned":"draft"; r.note=reason;break;
    case "approve":
      check(r.state==="pending"&&r.draft,409);
      if(!r.live){check(!r.offer.until||r.offer.until>=today(),409);r.listed=!["paused","sold"].includes(r.stock);}
      // A cover/caption approval must preserve the extended legacy specification page.
      r.customPage=!!r.customPage||!r.live||Object.keys(r.draft).some(k=>
        !["cover","photos","caption"].includes(k)&&r.live[k]!==r.draft[k])||
        r.draft.photos.slice().sort().join("|")!==r.live.photos.slice().sort().join("|");
      r.live=r.draft; r.draft=null;r.state="clean";r.edited=true; r.note="";
      break;
    default:fail(400);
  }
  return {...r,rev:rev+1,actor,updated:new Date().toISOString()};
}
const pathFor=id=>{
  const c=catalog.published.find(c=>c.id===id);
  return c?"/"+(c.canonicalPath||c.urlPath||(c.slug||id)+".html").replace(/^\/+/,""):"/vehicles/"+id+".html";
};
function project(r,now=Date.now()){
  if(!r.live)return null;
  const {id,listed,stock}=r;
  const offer={...r.offer};
  if(!listed||offer.until&&offer.until<today(now)){offer.amount=null;offer.mode="ask";}
  const label=offer.amount?(r.priced||!r.original?(offer.currency==="USD"?"US$":"RMB ")+offer.amount.toLocaleString("en-US"):r.original):"Price on request";
  const c=r.live;
  return {id,path:pathFor(id),listed,stock,offer,label,category:c.category,title:c.title,
    customPage:!!r.customPage,content:r.edited?content(c):null};
}
module.exports={initial,transition,unpack,project,price,content,today,pathFor,check};
