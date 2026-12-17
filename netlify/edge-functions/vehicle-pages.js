import site from "../vehicle/shell.mjs";
import {view} from "../vehicle/view.mjs";

export const config={path:"/*",excludedPath:["/api/*","/admin/*","/crm/*","/.netlify/*","/assets/*","/images/*","/videos/*","/netlify/*","/ops/*","/data/*"]};
export default async function vehicles(request,context){
  const url=new URL(request.url), path=url.pathname;
  if(Netlify.env.get("VEHICLE_V2")!=="yes"||url.hostname!=="zhongguauto.com"||
    !["GET","HEAD"].includes(request.method)||
    (!/\.html$|\/$|\/[^.]+$/.test(path)&&!["/cars.json","/sitemap-pages-current.xml"].includes(path)))return context.next();
  const dynamic=/^\/vehicles\/[a-z0-9-]+\.html$/.test(path);
  const pending=dynamic?null:context.next();
  const feed=await fetch(new URL("/.netlify/functions/vehicle-feed",url.origin),{
    redirect:"error",signal:AbortSignal.timeout(3500)
  }).then(res=>res.ok?res.json():null).catch(()=>null);
  const catalog=view(site,feed);
  const response=await pending;
  if(response&&!response.ok)return response;
  const headers=new Headers(response?.headers);
  for(const k of ["content-encoding","content-length","etag","last-modified","netlify-cdn-cache-control","cdn-cache-control"])headers.delete(k);
  headers.set("Cache-Control","no-store");
  headers.set("X-Vehicle-Revision",String(feed?.head??"unavailable"));
  let output;
  if(dynamic){
    if(!catalog.byPath.has(path))return new Response(feed?"Not found":"Catalog temporarily unavailable",{status:feed?404:503,headers});
    headers.set("Content-Type","text/html; charset=utf-8");
    output=catalog.html("",path,(["ar","es","fr","ru"].includes(url.searchParams.get("lang"))?url.searchParams.get("lang"):""));
  }else if(request.method==="HEAD")output=null;
  else if(path==="/cars.json")output=JSON.stringify(catalog.cars(await response.json()));
  else if(path==="/sitemap-pages-current.xml")output=catalog.sitemap(await response.text());
  else if(/\btext\/html/.test(headers.get("content-type")||"")){
    output=catalog.html(await response.text(),path,(["ar","es","fr","ru"].includes(url.searchParams.get("lang"))?url.searchParams.get("lang"):"")||"en");
  }else return response;
  if(output&&headers.get("content-type")?.includes("text/html")){
    const fingerprint=[feed?.head??-1,feed?.stale?1:0,Math.floor((Date.now()+28800000)/86400000)].join("-");
    output=output.replace("</head>",'<meta name="vehicle-version" content="'+fingerprint+'"></head>');
  }
  return new Response(request.method==="HEAD"?null:output,{headers});
}
