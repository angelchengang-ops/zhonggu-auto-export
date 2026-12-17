const {canRefresh,cached}=require("../lib/vehicle-sync");
exports.handler=async event=>{
  const headers={"Content-Type":"application/json","Cache-Control":"no-store","X-Robots-Tag":"noindex"};
  if(!canRefresh()||event.httpMethod!=="GET")return {statusCode:404,headers,body:"{}"};
  try{
    const data=await cached(event);
    if(data)return {statusCode:200,headers,body:JSON.stringify(data)};
  }catch{}
  return {statusCode:503,headers,body:"{}"};
};
