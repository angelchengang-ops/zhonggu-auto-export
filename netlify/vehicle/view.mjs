const esc=s=>String(s??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const ask="Price on request";
const stock={ready:"Ready stock",order:"Available to order",unknown:"Contact for availability",sold:"Sold out",paused:"Temporarily unavailable"};
const label=r=>r.offer.mode==="fob"?"FOB Price":r.offer.mode==="sale"?"Sale Price":"Price";
const abs="https://zhongguauto.com";
const json=x=>JSON.stringify(x).replaceAll("<","\\u003c");
const number=s=>String(s).replace(/[^\d]/g,"");
const currency=s=>/RMB|CNY|¥/i.test(s)?"RMB":"USD";
const money=/(?:US\$|USD|CNY|RMB|\$|¥)\s*(?:3X,XXX|\d{1,3}(?:,\d{3})+|\d{4,8})\b|\b(?:\d{1,3}(?:,\d{3})+|\d{4,8})\s*(?:USD|RMB|CNY)\b/gi;
const badge=(r,lang)=>[statusText(r,lang),r.offer.mode==="fob"?r.offer.port:"",r.offer.min?"Minimum order "+r.offer.min:"",r.offer.until&&r.offer.amount?"Valid through "+r.offer.until+" (China)":""] .filter(Boolean).join(" · ");
// Status belongs to the catalogue. Historical photos, links and canonical URLs
// retain their original identifiers even after availability changes.
const nansha="/geely-coolray-ready-stock-nansha-port.html";
const statusText=(r,lang="en")=>{
  const i=["unknown","ready","order","sold","paused"].indexOf(r.stock);
  return ({
    fr:["Disponibilité à confirmer","En stock","Sur commande","Épuisé","Indisponible temporairement"],
    ar:["يرجى تأكيد التوفر","متوفر في المخزون","متاح للطلب","نفد المخزون","غير متاح مؤقتًا"],
    ru:["Уточните наличие","В наличии","Под заказ","Распродано","Временно недоступно"],
    es:["Consultar disponibilidad","En stock","Bajo pedido","Agotado","No disponible temporalmente"],
    fa:["استعلام موجودی","موجود","قابل سفارش","تمام شده","موقتاً ناموجود"]
  })[lang]?.[i]||stock[r.stock]||stock.unknown;
};
const statusMap=(r,full=true)=>Object.fromEntries(["en","fr","ar","es","ru","fa"].map(lang=>[lang,full?badge(r,lang):statusText(r,lang)]));
const statusSpan=(r,lang,full=true)=>'<span data-vehicle-copy="'+esc(json(statusMap(r,full)))+'">'+esc(full?badge(r,lang):statusText(r,lang))+'</span>';
function neutral(s){
  return s.replace(/, LFP battery and ample stock/gi,", and an LFP battery")
    .replace(/\bOnly one unit (?:is )?available\b/gi,"Confirm quantity")
    .replace(/\bOnly one unit (?:is )?left\b/gi,"Confirm quantity")
    .replace(/\bVehicle Already Located in Horgos, China\b/gi,"Horgos, China")
    .replace(/\b(?:in stock|ready[- ]stock) from\b/gi,"from")
    .replace(/\b(?:ready[- ]stock|ample stock) (?:vehicles?|units?)\b/gi,"vehicles")
    .replace(/\b(?:stock location|current stock location)\b/gi,"Location")
    .replace(/\b(?:ready[- ]stock|in stock) with\b/gi,"with")
    .replace(/\b(?:in stock|ready[- ]stock) in Horgos\b/gi,"Horgos")
    .replace(/\bReady Stock Information\b/gi,"Vehicle Information")
    .replace(/\bis (?:now )?(?:available in |in )ready[- ]stock\b/gi,"is listed")
    .replace(/is available as brand-new inventory/gi,"is listed as a new vehicle")
    .replace(/\bActual ready-stock\b/gi,"Recorded footage of")
    .replace(/\b(?:in stock(?: \/ ample stock)?|ready[- ]stock|ample stock|batch inventory available|only one unit available|batch stock|available to order|sold out|temporarily unavailable)\b/gi,"availability")
    .replace(/(\w) availability at (Nansha|Horgos)/g,"$1 at $2")
    .replace(/\ben stock\b/gi,"disponibilité").replace(/متوفر في المخزون/g,"حالة التوفر")
    .replace(/\b(?:disponible inmediatamente|listo para entrega)\b/gi,"disponibilidad")
    .replace(/в наличии/gi,"наличие по запросу");
}
function copy(s,r){
  if(!s||/^(?:https?:|\/|images\/|videos\/|#)/i.test(s))return s;
  if(r&&/^(?:ready[- ]stock|in stock|batch inventory available|available|available to order|sold out|temporarily unavailable|contact for availability|only one unit available)$/i.test(s.trim()))return statusText(r);
  return neutral(s);
}
function availabilityFields(value,r){
  if(typeof value==="string")return copy(value,r);
  if(Array.isArray(value))return value.map(x=>availabilityFields(x,r));
  if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,
    /^(?:id|url|href|src|slug|image|images|photos|cover|path|canonicalPath|detailUrl|outputPath|@id|contentUrl|thumbnailUrl)$/i.test(k)?v:availabilityFields(v,r)]));
  return value;
}
function availabilityMarkup(html,r,lang){
  const status=r?statusSpan(r,lang,false):"";
  // Only edit human-readable strings. Never rewrite arbitrary scripts or link paths.
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<!--[\s\S]*?-->|<[^>]+>|[^<]+/gi,part=>{
    if(/^<script\b/i.test(part)){
      if(!/^<script[^>]*application\/ld\+json/i.test(part))return part;
      return part.replace(/^(<script[^>]*>)([\s\S]*?)<\/script>$/i,(_,start,src)=>{
        try{return start+json(availabilityFields(JSON.parse(src),r))+"</script>"}catch{return part}
      });
    }
    if(part.startsWith("<")){
      if(/^<style|^<!--/i.test(part))return part;
      if(r&&/name="inventory_type"/i.test(part))return part.replace(/value="[^"]*"/,'value="'+r.stock+'"');
      return part.replace(/(\s(?:content|alt|title|aria-label|data-gallery-alt|data-message)=")([^"]*)"/gi,(_,k,v)=>k+copy(v,r)+'"');
    }
    if(!r){
      if(/Review current ready stock,|used-car batches and ready stock by/i.test(part))
        return part.replace(/ready stock/i,"vehicle availability");
      // Keep educational articles about ready stock intact.
      if(!/(?:Coolray|Binyue|Nansha|Horgos|Xiaoma|Yueyi|X1|B70|Full Option|Bestune)/i.test(part))return part;
      return neutral(part);
    }
    return copy(part,r);
  }).replace(/(<small>(?:Inventory status|Availability)<\/small>\s*<strong>)[^<]*(<\/strong>)/gi,
    (a,p,q)=>r?p+status+q:a);
}
// These two catalogue illustrations show a different model. Keep the page
// visible, but only mark up the vehicle once its own photo has been approved.
function productPhoto(id,src){
  if(typeof src!=="string"||!/^images\/[^?#\\]+?\.(?:jpe?g|png|webp|avif)$/i.test(src)||src.includes(".."))return "";
  if(id.startsWith("livan-x3-pro-")&&src==="images/new-cars/generic-new-car-bg-02.png")return "";
  if(id==="gac-trumpchi-international-version-tw8-06"&&src==="images/new-cars/gac-gs4-max-01.png")return "";
  return new URL("/"+src,abs).href;
}
function schema(r,base,lang="en"){
  const o=r.offer;
  if(!r.listed||["sold","paused"].includes(r.stock)||!["fob","sale"].includes(o?.mode)||
    !Number.isSafeInteger(o.amount)||o.amount<=0||!["USD","RMB"].includes(o.currency))return "";
  // Never combine a newer reviewed vehicle with a previous version's gallery.
  const c=r.content||base;
  if(!c)return "";
  const image=[...new Set([c.cover,...(c.photos||[])].map(p=>productPhoto(r.id,p)).filter(Boolean))];
  if(!image.length)return "";
  const name=copy(r.title,r);
  const text=copy(c[lang]||c.description||c.seo||"",r);
  // A legacy description may include yesterday's quotation. Keep the number
  // exclusively in the live Offer, even after a price or currency change.
  const description=text&&!text.match(money)?text:name+" · "+statusText(r,lang);
  const url=abs+r.path;
  const product={"@context":"https://schema.org","@type":"Product",name,url,image,description,
    ...(c.brand?{brand:{"@type":"Brand",name:c.brand}}:{}),
    ...(base?.sku?{sku:base.sku}:{})};
  const offer={"@type":"Offer",url,price:o.amount,priceCurrency:o.currency==="RMB"?"CNY":"USD",
    itemCondition:"https://schema.org/"+(r.category==="used"?"UsedCondition":"NewCondition")};
  if(o.until)offer.priceValidUntil=o.until;
  if(r.stock==="ready")offer.availability="https://schema.org/InStock";
  if(r.stock==="order")offer.availability="https://schema.org/PreOrder";
  product.offers=offer;
  return '<script type="application/ld+json">'+json(product)+'</script>';
}
function page(r,shell,lang="en",baseline){
  const c=availabilityFields(r.content,r);
  lang=["en","fr","es","ar","ru"].includes(lang)?lang:"en";
  const name=esc(copy(r.title,r)), price=esc(r.label), url=abs+r.path;
  const summary=r.listed?esc((c.seo||c[lang]||c.description)+" · "+statusText(r,lang)):"This vehicle is currently unavailable.";
  const footer=shell.footer.replace(/<a\b[^>]*data-whatsapp-bubble[^>]*>/g,tag=>!r.listed?"":tag.replace(/href="([^"]+)"/,(_,base)=>
    'data-vehicle="'+name+'" href="'+base+'?text='+encodeURIComponent("Please confirm the current quotation and availability for "+r.title+"\n"+url)+'"'));
  const head=shell.assets.replace('<html lang="en">','<html lang="'+lang+'"'+(lang==="ar"?' dir="rtl"':'')+'>')+'<title>'+name+' | Zhonggu Auto</title><link rel="canonical" href="'+url+'">'+
    '<meta name="description" content="'+summary+'"><meta property="og:title" content="'+name+'"><meta property="og:description" content="'+summary+'">'+
    (c?'<meta property="og:image" content="'+abs+'/'+esc(c.cover)+'">':'')+schema(r,baseline,lang)+'</head>';
  const start=head+'<body class="vehicle-detail-page seo-page" data-vehicle-id="'+r.id+'" data-vehicle-name="'+name+
    '" data-vehicle-year="'+esc(c?.year)+'" data-vehicle-url="'+url+'" data-vehicle-price="'+(r.listed?price:"")+'">'+
    shell.header+'<main style="padding:8rem 0 3rem"><section class="container"><h1>'+name+'</h1>';
  if(!r.listed)return start+(["sold","paused"].includes(r.stock)?'<p>'+statusSpan(r,lang,false)+'</p>':'')+'<p>'+summary+'</p><a class="btn btn-primary" href="/'+r.category+'-cars.html">View similar vehicles</a></section></main>'+shell.footer.replace(/<a\b[^>]*data-whatsapp-bubble[^>]*>[\s\S]*?<\/a>/g,"");
  const fields={vehicle_id:r.id,model:r.title,vehicle_name:r.title,model_year:c.year,inventory_type:r.stock,
    sale_price:r.label,page_url:url,source_url:url,lead_source:r.category+"_car_detail",source:r.category+"_car_detail"};
  const form=shell.form.replace(/(<input [^>]*name="([^"]+)"[^>]*value=")"/g,(all,p,k)=>Object.hasOwn(fields,k)?p+esc(fields[k])+'"':all)
    .replaceAll("vehicle_detail",r.category+"_car_detail");
  return start+'<p>'+esc(c.caption)+'</p><div class="detail-grid"><div data-vehicle-gallery><img style="width:100%;max-height:480px;object-fit:contain" data-gallery-main src="/'+esc(c.cover)+'" alt="'+name+'">'+
    c.photos.map(p=>'<button type="button" data-gallery-src="/'+esc(p)+'" data-gallery-alt="'+name+'"><img width="72" loading="lazy" src="/'+esc(p)+'" alt="'+name+'"></button>').join("")+
    '</div><article class="detail-card"><h2>'+label(r)+' · '+price+'</h2><p>'+statusSpan(r,lang)+'</p><p>'+esc([c.brand,c.model,c.year,c.trim].filter(Boolean).join(" · "))+'</p>'+
    '<p data-vehicle-copy="'+esc(json({en:c.description,ar:c.ar,fr:c.fr,ru:c.ru,es:c.es}))+'">'+esc(c[lang]||c.description)+'</p><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(c.specs)+'</p>'+
    '<a class="btn btn-primary" href="#contact">Request a quote</a></article></div></section>'+form+'</main>'+footer;
}
export function preview(r,shell,lang){
  return page(r,shell,lang).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<form\b/g,"<fieldset disabled").replaceAll("</form>","</fieldset>");
}
export function view({base,shell},feed){
  const available=feed&&Array.isArray(feed.items);
  const items=available?feed.items.map(r=>feed.stale?{...r,stock:"unknown",label:ask,offer:{...r.offer,mode:"ask",amount:null}}:r):base.map(({raw,...r})=>({...r,listed:false,stock:"paused",label:ask,offer:{mode:"ask",amount:null}}));
  const baseline=new Map(base.map(r=>[r.id,r]));
  const byId=new Map(items.map(r=>[r.id,r]));
  const byPath=new Map(items.map(r=>[r.path,r]));
  const byMoney=new Map();
  for(const b of base){
    const key=currency(b.raw)+number(b.raw);
    if(!byMoney.has(key))byMoney.set(key,[]);
    byMoney.get(key).push(b);
  }
  function revise(text,id){
    return text.replace(money,token=>{
      const matches=byMoney.get(currency(token)+number(token));
      if(!matches)return token;
      const same=matches.find(b=>b.id===id);
      const choices=(same?[same]:matches).map(b=>byId.get(b.id));
      const values=new Set(choices.map(r=>r?.listed?r.label:ask));
      return values.size===1?[...values][0]:ask;
    });
  }
  function cars(source){
    const map=new Map(source.map(c=>[c.id,c]));
    return items.filter(r=>r.listed).map(r=>{
      const raw=map.get(r.id)||{},c=r.content;
      const row=JSON.parse(revise(JSON.stringify(raw),r.id));
      for(const k of ["guidePriceRmb","guidePriceDisplay","guidePrice"])if(k in raw)row[k]=raw[k];
      if(c)Object.assign(row,{brand:c.brand,model:c.model,year:c.year,trimEn:c.trim,configuration:c.trim,
        title:{en:c.title},cardTitle:c.title,catalogCaption:c.caption,description:{en:c.description,ar:c.ar,es:c.es,ru:c.ru,fr:c.fr},
        image:c.cover,mainImage:c.cover,images:c.photos,catalogCover:c.cover,cardSubtitle:c.caption,detailSpecs:c.specs,metaDescription:c.seo});
      Object.assign(row,availabilityFields(row,r),{inventoryStatusDisplay:stock[r.stock],
        inventoryBadge:statusMap(r),inventoryStatus:r.stock,supplyMode:stock[r.stock],availabilityNote:badge(r),sold:false});
      if("inventoryType" in row&&/stock|available/i.test(row.inventoryType))row.inventoryType=r.stock;
      if(r.path.startsWith('/vehicles/'))row.isUsed=r.category==="used";
      return {...row,id:r.id,category:r.category,type:r.category==="new"?"New Car":"Used Car",canonicalPath:r.path,
        catalogVisible:true,price:r.label,priceLabel:label(r),salePriceDisplay:r.label,salePriceDisplayZh:r.label,
        salePriceUsd:r.offer.currency==="USD"?r.offer.amount:null,priceCurrency:r.offer.currency,
        fobPriceDisplay:r.label,fobNanShaUsd:r.offer.mode==="fob"?r.label:null,publicOffer:r.offer,inventoryStatusLabel:statusMap(r)};
    });
  }
  function html(source,path,lang){
    const detail=byPath.get(path)||byId.get(source.match(/<body[^>]*data-vehicle-id="([^"]+)"/)?.[1]);
    if(detail&&(!detail.listed||detail.customPage||detail.path.startsWith('/vehicles/')))return page(detail,shell,lang,baseline.get(detail.id));
    // Protect per-SKU cards before handling unscoped references on landing pages.
    const cards=[];
    let result=source.replace(/<article\b[^>]*>[\s\S]*?<\/article>/gi,block=>{
      const id=block.match(/data-vehicle-id="([^"]+)"/)?.[1];
      const r=byId.get(id)||byPath.get(block.match(/href="(\/[^"]+)"/)?.[1]);
      const offerCard=/<article[^>]*class="[^"]*seo-card/i.test(block)&&/<img\b/i.test(block)&&/<strong>/i.test(block);
      if(!r||(!offerCard&&!/(?:vehicle-card|car-card|related-|recommend)/i.test(block)))return block;
      if(!r.listed)return "";
      let card=revise(block,r.id).replace(/(<div class="price"><small>).*?(<\/small><strong>).*?<\/strong>/,
        (_,a,b)=>a+label(r)+b+esc(r.label)+"</strong>");
      if(r.content)card=card.replace(/(<img [^>]*src=")[^"]+"/,(_,p)=>p+"/"+esc(r.content.cover)+'"')
        .replace(/(<h3><a [^>]+>).*?<\/a>/,(_,p)=>p+esc(r.title)+"</a>")
        .replace(/<p class="vehicle-subtitle">.*?<\/p>/,()=>'<p class="vehicle-subtitle">'+esc(r.content.caption)+'</p>');
      card=card.replace(/<div class="vehicle-tags">.*?<\/div>/,"");
      card=availabilityMarkup(card,r,lang).replace(/<p class="vehicle-meta">.*?<\/p>/,()=>'<p class="vehicle-meta">'+statusSpan(r,lang)+'</p>');
      if(offerCard)card=card.replace("</article>",()=>'<p class="vehicle-offer">'+statusSpan(r,lang,false)+'</p></article>');
      return "<!--v2-card-"+(cards.push(card)-1)+"-->";
    });
    result=revise(result,detail?.id);
    result=result.replace(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi,(whole,src)=>{
      try{
        const obj=JSON.parse(src,(k,v)=>{
          if(!v||typeof v!=="object")return v;
          const r=byPath.get(String(v.url||v.item||"").replace(abs,""));
          if(r&&!r.listed)return undefined;
          if(v["@type"]==="Product"||v["@type"]==="Offer"){
            if(detail||v["@type"]==="Offer")return undefined;
            delete v.offers;
            if(!v.review&&!v.aggregateRating)return undefined;
          }
          return Array.isArray(v)?v.filter(Boolean):v;
        });
        return obj?'<script type="application/ld+json">'+json(obj)+'</script>':"";
      }catch{return ""}
    });
    result=result.replace(/<a\b[^>]*href="(\/[^"]+)"[^>]*>[\s\S]*?<\/a>/gi,(a,path)=>byPath.get(path)?.listed===false?"":a);
    const specific=detail||(path===nansha&&byId.get("geely-coolray-full-option"));
    result=availabilityMarkup(result,specific||null,lang);
    // Keep search titles stable across stock changes. The live status remains
    // next to the price, in the listing and in the page description.
    if(specific&&specific.listed){
      result=result.replace(/(<meta\s+(?:name|property)="(?:description|og:description|twitter:description)"\s+content=")([^"]*)"/gi,
        (_,k,v)=>k+v+" · "+esc(statusText(specific,lang))+'"');
    }
    if(path===nansha&&specific){
      result=result.replace(/<\/h1>/i,()=>'</h1><p class="vehicle-offer">'+statusSpan(specific,lang,false)+'</p>');
    }
    if(detail){
      if(detail.content){
        result=result.replace(/(<img\b[^>]*data-gallery-main[^>]*src=")[^"]+"/gi,(_,p)=>p+"/"+esc(detail.content.cover)+'"')
          .replace(/(<meta\b[^>]*(?:og:image|twitter:image)[^>]*content=")[^"]+"/gi,(_,p)=>p+abs+"/"+esc(detail.content.cover)+'"');
      }

      result=result.replace(/(data-vehicle-price="|name="sale_price" value="|data-price=")[^"]*"/g,(_,p)=>p+esc(detail.label)+'"')
        .replace("</head>",schema(detail,baseline.get(detail.id),lang)+"</head>")
        .replace(/<\/h1>/i,()=>'</h1><p class="vehicle-offer"><strong>'+label(detail)+' · '+esc(detail.label)+'</strong> · '+statusSpan(detail,lang)+'</p>');
    }
    // Discovery and non-JS fallback for new records. The existing grid renderer
    // replaces these, in the same order, after /cars.json becomes available.
    const category=path==="/used-cars.html"?"used":path==="/new-cars.html"?"new":null;
    if(category){
      const extra=items.filter(r=>r.listed&&r.category===category&&r.path.startsWith("/vehicles/")).map(r=>
        '<article class="vehicle-card static-vehicle-card" data-vehicle-id="'+r.id+'"><a class="vehicle-image" href="'+r.path+'"><img src="/'+esc(r.content.cover)+'" alt="'+esc(r.title)+'"></a><div class="vehicle-body"><h3><a href="'+r.path+'">'+esc(r.title)+'</a></h3><p>'+esc(copy(r.content.caption,r))+'</p><p>'+statusSpan(r,lang)+'</p><strong>'+esc(r.label)+'</strong></div></article>').join("");
      result=result.replace(/(<div class="vehicle-grid[^>]*>)/,(_,p)=>p+extra);
    }
    return result.replace(/<!--v2-card-(\d+)-->/g,(_,n)=>cards[n]||"");
  }
  function sitemap(xml){
    return xml.replace("</urlset>",items.filter(r=>r.listed&&r.path.startsWith("/vehicles/")).map(r=>"<url><loc>"+abs+r.path+"</loc></url>").join("")+"</urlset>");
  }
  return {html,cars,sitemap,byPath};
}
