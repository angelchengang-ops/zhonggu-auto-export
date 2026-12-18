"use strict";
// Fixed synthetic fixture only. Deploy previews use the platform's deploy-scoped store.
// Check both live stores during the initial production cutover using existing site credentials.
module.exports.onPostBuild=async function(){
  const env=process.env;
  if(env.SITE_NAME!=="zhonggu-auto-export")return;
  const preview=env.CONTEXT==="deploy-preview"&&env.REVIEW_ID==="62";
  const release=env.CONTEXT==="production"&&env.VEHICLE_V2==="yes"&&
    require("node:child_process").execFileSync("git",["rev-list","--parents","-n","1","HEAD"],{encoding:"utf8"}).trim().split(" ")[1]==="c27ea68c20f4a0a6ee856698a066f9d7c4ab5405";
  if(!preview&&!release)return;
  const {getDeployStore,getStore}=await import("netlify-notification-blobs");
  const {persist,read,names}=require("../../../netlify/lib/vehicle-media");
  const img=Buffer.from("UklGRvwAAABXRUJQVlA4IPAAAADwGACdASpAAUABPlUqlEejoqIhICgAcAqJaW7hd2Ee3AAAE9gHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ycKAAP7/wGn//52thiCpf//2LOWwLEAAAAAAAAAAAAAAAAA=","base64");
  const scope=(store,dir)=>({
    set:(key,data,opts)=>store.set(dir+"/"+key,data,opts),
    get:(key,opts)=>store.get(dir+"/"+key,opts),
    getMetadata:key=>store.getMetadata(dir+"/"+key)
  });
  let stores;
  if(preview){
    const tmp=getDeployStore({consistency:"strong"});
    stores=["primary","archive"].map(role=>scope(tmp,role));
  }else{
    if(!env.SITE_ID||env.NETLIFY_SITE_ID!==env.SITE_ID||!env.NETLIFY_AUTH_TOKEN)throw Error("Vehicle store preflight requires this site");
    stores=names.map(name=>scope(getStore({name,siteID:env.SITE_ID,token:env.NETLIFY_AUTH_TOKEN,consistency:"strong"}),"checks"));
  }
  const key=await persist(stores,img);
  if(await persist(stores,img)!==key)throw Error("duplicate key");
  for(const s of stores){
    if(!(await s.getMetadata(key))||!(await read(s,key))?.equals(img))throw Error("media preflight failed");
  }
  console.log("Vehicle media PASS: primary + archive, duplicate, integrity, metadata, byte readback");
};
