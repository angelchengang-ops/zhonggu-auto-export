"use strict";
const {createHash}=require("node:crypto");
const names=["zhonggu-vehicle-media-v1","zhonggu-vehicle-media-backup-v1"];
const mediaPath=/^images\/vehicle-media\/([a-f0-9]{64})\.webp$/;
const digest=data=>createHash("sha256").update(data).digest("hex");
const open=(event,index)=>require("./employees").directory(event,names[index]);
async function read(store,key) {
  const raw=await store.get(key,{type:"arrayBuffer"});
  if(!raw)return null;
  const bytes=Buffer.from(raw);
  return bytes.length<=1048576&&digest(bytes)===key?bytes:null;
}
async function persist(stores,bytes) {
  const key=digest(bytes);
  // The archive is immutable. Repeating a partial upload fills only missing keys.
  await Promise.all(stores.map(async store=>{
    await store.set(key,new Uint8Array(bytes),{onlyIfNew:true});
    if(!await read(store,key))throw Error("vehicle media integrity");
  }));
  return key;
}
async function save(event,bytes) {
  try{return await persist(await Promise.all(names.map((_,i)=>open(event,i))),bytes)}
  catch{throw Object.assign(Error("vehicle media unavailable"),{status:507})}
}
async function load(event,key) {
  for(const i of [0,1]){
    try{
      const data=await read(await open(event,i),key);
      if(data)return data;
    }catch{}
  }
  return null;
}
async function verify(event,key) {
  const stores=await Promise.all(names.map((_,i)=>open(event,i)));
  return (await Promise.all(stores.map(s=>s.getMetadata(key)))).every(Boolean);
}
module.exports={mediaPath,save,load,verify,persist,read,names};
