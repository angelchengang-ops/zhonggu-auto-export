// Extract the current versioned form and assets after the regular site build.
const fs=require("node:fs");
const html=fs.readFileSync("used-bestune-b70-2022.html","utf8");
const extract=regex=>{const match=html.match(regex);if(!match)throw Error("Vehicle shell markup changed");return match[0]};
const shell={
  assets:'<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+extract(/<script[^>]*src="[^"]*phone-input.js[^"]*"[^>]*><\/script>/)+
    (html.match(/<script[^>]*src="[^"]*(?:tracking-config|lead-tracking)\.js[^"]*"[^>]*><\/script>/g)||[]).join("")+extract(/<link rel="stylesheet"[^>]*>/)+extract(/<script defer src="https:\/\/cloud\.umami\.is[^>]+><\/script>/),
  header:extract(/<header[\s\S]*?<\/header>/),
  form:extract(/<section id="contact"[\s\S]*?<\/section>/)
    .replace(/<div class="contact-intro">[\s\S]*?<\/div>/,'<div class="contact-intro"><h2>Request a quotation</h2></div>')
    .replace(/<textarea([^>]*)>[\s\S]*?<\/textarea>/,'<textarea$1></textarea>')
    .replace(/(<input [^>]*name="(?:vehicle_id|vehicle_name|model_year|page_url|source_url|lead_source|source|sale_price|inventory_type|model)"[^>]*value=")[^"]*"/g,'$1"')
    .replace(/\sdata-stock-[\w-]+="[^"]*"/g,"")
    .replaceAll("used_car_detail","vehicle_detail"),
  footer:extract(/<footer[\s\S]*$/).replace(/<a\b[^>]*data-whatsapp-bubble[^>]*>/g,tag=>
    tag.replace(/ data-vehicle="[^"]*"/g,"").replace(/href="([^"?]+)\?[^"]*"/,(_,base)=>'href="'+base+'"'))
};
for(const [key,text] of Object.entries(shell)){
  const hit=text.match(/.{0,55}(?:6,500|bestune-b70|Used 2022).{0,35}/i);
  if(hit)throw Error("Unresolved public example in "+key+": "+hit[0]);
}
const base=require("../cars.json").map(c=>({id:c.id,path:"/"+(c.canonicalPath||c.urlPath||(c.slug||c.id)+".html").replace(/^\/+/,""),
  title:c.title?.en||c.model,category:c.category,raw:c.salePriceDisplay||c.fobPriceDisplay||c.fobNanShaUsd||c.price}));
fs.mkdirSync("netlify/vehicle",{recursive:true});
fs.writeFileSync("netlify/vehicle/shell.mjs","export default "+JSON.stringify({base,shell})+";\n");

// CONTEXT is build metadata. Do not require the runtime to inject it.
const production=process.env.CONTEXT==="production";
fs.writeFileSync("netlify/vehicle/production.cjs","module.exports="+production+";\n");
console.log("Vehicle production build:",production);
