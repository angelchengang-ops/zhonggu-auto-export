const {setTimeout:delay}=require("node:timers/promises");
// Strong read + compare-and-set on the same key. No external effects in transform.
async function mutateSnapshot({store,key,readMemory,writeMemory,transform,maxAttempts=16}){
  for(let attempt=0;attempt<maxAttempts;attempt++){
    let row, raw, memoryVersion;
    if(store){
      row=await store.getWithMetadata(key,{type:"json",consistency:"strong"});
      if(row && !row.etag) throw new Error("CRM storage version unavailable");
      raw=row ? row.data : [];
    }else{
      memoryVersion=JSON.stringify(readMemory());
      raw=JSON.parse(memoryVersion);
    }
    const result=await transform(raw);
    if(!result.items) return result.value;
    let modified;
    if(store){
      const saved=await store.setJSON(key,result.items,row?{onlyIfMatch:row.etag}:{onlyIfNew:true});
      if(typeof saved?.modified!=="boolean") throw new Error("CRM conditional write result unavailable");
      modified=saved.modified;
    }else{
      modified=JSON.stringify(readMemory())===memoryVersion;
      if(modified) writeMemory(result.items);
    }
    if(modified) return result.includeStorage?{...result.value,storage:store?"netlify-blobs":"memory"}:result.value;
    if(attempt+1<maxAttempts) await delay(Math.min(100,5*(attempt+1))+Math.floor(Math.random()*15));
  }
  throw Object.assign(new Error("客户资料正在被同时更新，请稍后重试，未覆盖其他记录。"),{statusCode:503});
}
module.exports={mutateSnapshot};
