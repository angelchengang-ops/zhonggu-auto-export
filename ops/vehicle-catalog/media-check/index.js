"use strict";
// Real storage preflight for the intake preview. Use only a fixed synthetic test fixture.
// These isolated buckets are never used by the public image handler.
module.exports.onPostBuild=async function(){
  if(process.env.CONTEXT!=="deploy-preview" || process.env.SITE_NAME!=="zhonggu-auto-export" ||
     process.env.REVIEW_ID!=="62")return;
  const {getStore}=await import("netlify-notification-blobs");
  const {persist,read}=require("../../../netlify/lib/vehicle-media");
  const img=Buffer.from("UklGRvwAAABXRUJQVlA4IPAAAADwGACdASpAAUABPlUqlEejoqIhICgAcAqJaW7hd2Ee3AAAE9gHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ycKAAP7/wGn//52thiCpf//2LOWwLEAAAAAAAAAAAAAAAAA=","base64");
  const stores=["primary","archive"].map(role=>getStore({name:"zhonggu-vehicle-verify-"+role+"-v1",consistency:"strong"}));
  const key=await persist(stores,img);
  if(await persist(stores,img)!==key)throw Error("duplicate key");
  for(const s of stores){
    if(!(await s.getMetadata(key))||!(await read(s,key))?.equals(img))throw Error("media preflight failed");
  }
  console.log("Vehicle media PASS: primary + archive, duplicate, integrity, metadata, byte readback");
};
