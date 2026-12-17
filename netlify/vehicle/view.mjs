const esc=s=>String(s??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const ask="Price on request";
const stock={ready:"Ready stock",order:"Available to order",unknown:"Contact for availability",sold:"Sold out",paused:"Temporarily unavailable"};
const label=r=>r.offer.mode==="fob"?"FOB Price":r.offer.mode==="sale"?"Sale Price":"Price";
const abs="https://zhongguauto.com";
const json=x=>JSON.stringify(x).replaceAll("<","\\u003c");
const number=s=>String(s).replace(/[^\d]/g,"");
const currency=s=>/RMB|CNY|¥/i.test(s)?"RMB":"USD";
const money=/(?:US\$|USD|CNY|RMB|\$|¥)\s*(?:3X,XXX|\d{1,3}(?:,\d{3})+|\d{4,8})\b|\b(?:\d{1,3}(?:,\d{3})+|\d{4,8})\s*(?:USD|RMB|CNY)\b/gi;
const badge=r=>[stock[r.stock],r.offer.mode==="fob"?r.offer.port:"",r.offer.min?"Minimum order "+r.offer.min:"",r.offer.until&&r.offer.amount?"Valid through "+r.offer.until+" (China)":""] .filter(Boolean).join(" · ");
function schema(r){
  const product={"@context":"https://schema.org","@type":"Product",name:r.title,url:abs+r.path};
  if(r.content)product.image=r.content.photos.map(p=>abs+"/"+p);
  if(r.listed&&r.offer.amount)product.offers={"@type":"Offer",url:abs+r.path,price:r.offer.amount,
    priceCurrency:r.offer.currency==="RMB"?"CNY":"USD",...(r.offer.until?{priceValidUntil:r.offer.until}:{}),
    ...(r.stock==="ready"||r.stock==="order"?{availability:"https://schema.org/"+(r.stock==="ready"?"InStock":"PreOrder")}:{})};
  return '<script type="application/ld+json">'+json(product)+'</script>';
}
function page(r,shell,lang="en"){
  const c=r.content;
  lang=["en","fr","es","ar","ru"].includes(lang)?lang:"en";
  const name=esc(r.title), price=esc(r.label), url=abs+r.path;
  const summary=r.listed?esc(c.seo||c[lang]||c.description):"This vehicle is currently unavailable.";
  const footer=shell.footer.replace(/<a\b[^>]*data-whatsapp-bubble[^>]*>/g,tag=>!r.listed?"":tag.replace(/href="([^"]+)"/,(_,base)=>
    'data-vehicle="'+name+'" href="'+base+'?text='+encodeURIComponent("Please confirm the current quotation and availability for "+r.title+"\n"+url)+'"'));
  const head=shell.assets.replace('<html lang="en">','<html lang="'+lang+'"'+(lang==="ar"?' dir="rtl"':'')+'>')+'<title>'+name+' | Zhonggu Auto</title><link rel="canonical" href="'+url+'">'+
    '<meta name="description" content="'+summary+'"><meta property="og:title" content="'+name+'"><meta property="og:description" content="'+summary+'">'+
    (c?'<meta property="og:image" content="'+abs+'/'+esc(c.cover)+'">':'')+schema(r)+'</head>';
  const start=head+'<body class="vehicle-detail-page seo-page" data-vehicle-id="'+r.id+'" data-vehicle-name="'+name+
    '" data-vehicle-year="'+esc(c?.year)+'" data-vehicle-url="'+url+'" data-vehicle-price="'+(r.listed?price:"")+'">'+
    shell.header+'<main style="padding:8rem 0 3rem"><section class="container"><h1>'+name+'</h1>';
  if(!r.listed)return start+'<p>'+summary+'</p><a class="btn btn-primary" href="/'+r.category+'-cars.html">View similar vehicles</a></section></main>'+shell.footer.replace(/<a\b[^>]*data-whatsapp-bubble[^>]*>[\s\S]*?<\/a>/g,"");
  const fields={vehicle_id:r.id,model:r.title,vehicle_name:r.title,model_year:c.year,inventory_type:r.stock,
    sale_price:r.label,page_url:url,source_url:url,lead_source:r.category+"_car_detail",source:r.category+"_car_detail"};
  const form=shell.form.replace(/(<input [^>]*name="([^"]+)"[^>]*value=")"/g,(all,p,k)=>Object.hasOwn(fields,k)?p+esc(fields[k])+'"':all)
    .replaceAll("vehicle_detail",r.category+"_car_detail");
  return start+'<p>'+esc(c.caption)+'</p><div class="detail-grid"><div data-vehicle-gallery><img style="width:100%;max-height:480px;object-fit:contain" data-gallery-main src="/'+esc(c.cover)+'" alt="'+name+'">'+
    c.photos.map(p=>'<button type="button" data-gallery-src="/'+esc(p)+'" data-gallery-alt="'+name+'"><img width="72" loading="lazy" src="/'+esc(p)+'" alt="'+name+'"></button>').join("")+
    '</div><article class="detail-card"><h2>'+label(r)+' · '+price+'</h2><p>'+esc(badge(r))+'</p><p>'+esc([c.brand,c.model,c.year,c.trim].filter(Boolean).join(" · "))+'</p>'+
    '<p data-vehicle-copy="'+esc(json({en:c.description,ar:c.ar,fr:c.fr,ru:c.ru,es:c.es}))+'">'+esc(c[lang]||c.description)+'</p><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(c.specs)+'</p>'+
    '<a class="btn btn-primary" href="#contact">Request a quote</a></article></div></section>'+form+'</main>'+footer;
}
export function preview(r,shell,lang){
  return page(r,shell,lang).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<form\b/g,"<fieldset disabled").replaceAll("</form>","</fieldset>");
}
export function view({base,shell},feed){
  const available=feed&&Array.isArray(feed.items);
  const items=available?feed.items:base.map(({raw,...r})=>({...r,listed:false,stock:"paused",label:ask,offer:{mode:"ask",amount:null}}));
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
      if(r.stock!=="unknown")Object.assign(row,{inventoryStatusDisplay:stock[r.stock],inventoryStatusLabel:stock[r.stock],inventoryBadge:stock[r.stock],inventoryStatus:r.stock,supplyMode:stock[r.stock],filterTags:[]});
      if(r.path.startsWith('/vehicles/'))row.isUsed=r.category==="used";
      return {...row,id:r.id,category:r.category,type:r.category==="new"?"New Car":"Used Car",canonicalPath:r.path,
        catalogVisible:true,price:r.label,priceLabel:label(r),salePriceDisplay:r.label,salePriceDisplayZh:r.label,
        salePriceUsd:r.offer.currency==="USD"?r.offer.amount:null,priceCurrency:r.offer.currency,
        fobPriceDisplay:r.label,fobNanShaUsd:r.offer.mode==="fob"?r.label:null,publicOffer:r.offer,inventoryStatusLabel:badge(r)};
    });
  }
  function html(source,path,lang){
    const detail=byPath.get(path)||byId.get(source.match(/<body[^>]*data-vehicle-id="([^"]+)"/)?.[1]);
    if(detail&&(!detail.listed||detail.customPage||detail.path.startsWith('/vehicles/')))return page(detail,shell,lang);
    // Protect per-SKU cards before handling unscoped references on landing pages.
    const cards=[];
    let result=source.replace(/<article\b[^>]*>[\s\S]*?<\/article>/gi,block=>{
      const id=block.match(/data-vehicle-id="([^"]+)"/)?.[1];
      const r=byId.get(id)||byPath.get(block.match(/href="(\/[^"]+)"/)?.[1]);
      if(!r||!/(?:vehicle-card|car-card|related-|recommend)/i.test(block))return block;
      if(!r.listed)return "";
      let card=revise(block,r.id).replace(/(<div class="price"><small>).*?(<\/small><strong>).*?<\/strong>/,
        (_,a,b)=>a+label(r)+b+esc(r.label)+"</strong>");
      if(r.content)card=card.replace(/(<img [^>]*src=")[^"]+"/,(_,p)=>p+"/"+esc(r.content.cover)+'"')
        .replace(/(<h3><a [^>]+>).*?<\/a>/,(_,p)=>p+esc(r.title)+"</a>")
        .replace(/<p class="vehicle-subtitle">.*?<\/p>/,()=>'<p class="vehicle-subtitle">'+esc(r.content.caption)+'</p>');
      if(r.stock!=="unknown")card=card.replace(/<p class="vehicle-meta">.*?<\/p>/,()=>'<p class="vehicle-meta">'+esc(badge(r))+'</p>').replace(/<div class="vehicle-tags">.*?<\/div>/,"");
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
          }
          return Array.isArray(v)?v.filter(Boolean):v;
        });
        return obj?'<script type="application/ld+json">'+json(obj)+'</script>':"";
      }catch{return ""}
    });
    result=result.replace(/<a\b[^>]*href="(\/[^"]+)"[^>]*>[\s\S]*?<\/a>/gi,(a,path)=>byPath.get(path)?.listed===false?"":a);
    if(detail){
      if(detail.content){
        result=result.replace(/(<img\b[^>]*data-gallery-main[^>]*src=")[^"]+"/gi,(_,p)=>p+"/"+esc(detail.content.cover)+'"')
          .replace(/(<meta\b[^>]*(?:og:image|twitter:image)[^>]*content=")[^"]+"/gi,(_,p)=>p+abs+"/"+esc(detail.content.cover)+'"');
      }
      if(detail.stock!=="unknown"){
        result=result.replace(/(<small>Inventory Status<\/small><strong>).*?<\/strong>/gi,(_,p)=>p+esc(stock[detail.stock])+"</strong>");
        if(detail.stock==="order")result=result.replace(/Ready Stock|In Stock|Batch inventory available/gi,stock.order);
      }
      result=result.replace(/(data-vehicle-price="|name="sale_price" value="|data-price=")[^"]*"/g,(_,p)=>p+esc(detail.label)+'"')
        .replace("</head>",schema(detail)+"</head>")
        .replace(/<\/h1>/i,()=>'</h1><p class="vehicle-offer"><strong>'+label(detail)+' · '+esc(detail.label)+'</strong> · '+esc(badge(detail))+'</p>');
    }
    // Discovery and non-JS fallback for new records. The existing grid renderer
    // replaces these, in the same order, after /cars.json becomes available.
    const category=path==="/used-cars.html"?"used":path==="/new-cars.html"?"new":null;
    if(category){
      const extra=items.filter(r=>r.listed&&r.category===category&&r.path.startsWith("/vehicles/")).map(r=>
        '<article class="vehicle-card static-vehicle-card" data-vehicle-id="'+r.id+'"><a class="vehicle-image" href="'+r.path+'"><img src="/'+esc(r.content.cover)+'" alt="'+esc(r.title)+'"></a><div class="vehicle-body"><h3><a href="'+r.path+'">'+esc(r.title)+'</a></h3><p>'+esc(r.content.caption)+'</p><strong>'+esc(r.label)+'</strong></div></article>').join("");
      result=result.replace(/(<div class="vehicle-grid[^>]*>)/,(_,p)=>p+extra);
    }
    return result.replace(/<!--v2-card-(\d+)-->/g,(_,n)=>cards[n]||"");
  }
  function sitemap(xml){
    return xml.replace("</urlset>",items.filter(r=>r.listed&&r.path.startsWith("/vehicles/")).map(r=>"<url><loc>"+abs+r.path+"</loc></url>").join("")+"</urlset>");
  }
  return {html,cars,sitemap,byPath};
}
