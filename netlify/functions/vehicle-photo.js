"use strict";
const {media}=require("../lib/vehicle-intake");
const sync=require("../lib/vehicle-sync");
exports.handler=async event=>{
  const miss={statusCode:404,headers:{"Cache-Control":"private, no-store"},body:""};
  try{
    const hash=event.queryStringParameters?.key;
    if(!sync.enabled()||!["GET","HEAD"].includes(event.httpMethod)||!/^[a-f0-9]{64}\.webp$/.test(hash))return miss;
    const path="images/vehicle-media/"+hash;
    const feed=await sync.cached(event);
    const published=feed?.items.some(r=>r.listed&&r.content?.photos?.includes(path));
    if(!published){
      const user=await require("./admin-session").requireStaffAdmin(event);
      if(user.id!=="admin_chen"||user.role!=="admin")return miss;
    }
    const data=await (await media(event)).get(hash.slice(0,64),{type:"arrayBuffer"});
    if(!data)return miss;
    return {statusCode:200,headers:{"Content-Type":"image/webp","X-Content-Type-Options":"nosniff",
      "Cache-Control":published?"public, max-age=300":"private, no-store"},
      isBase64Encoded:true,body:event.httpMethod==="HEAD"?"":Buffer.from(data).toString("base64")};
  }catch{return miss}
};
