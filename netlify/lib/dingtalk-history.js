const employees = require("./employees");
const { day } = require("./crm-audit");

// Immutable snapshot per outbound request. The existing outbox is the sole source of receipt state.
// Separate stores preserve the same delivery/preview boundaries as the sending queues.
const sources = ["zhonggu-crm-followup-notices","zhonggu-assignment-notices","zhonggu-dingtalk-outbox"];
const prefix = date => "send-history/"+date+"/";
const keyPattern = /^(\d{13})-([a-f0-9]{64})-(\d+)$/;
async function record(store,key,attempt,time,card,recipient,kind) {
  const name = prefix(day(time))+(9999999999999-time)+"-"+key+"-"+attempt;
  const written = await store.setJSON(name,{
    time,recipient,kind,title:card.title,body:card.markdown,button:card.single_title
  },{onlyIfNew:true});
  if (!written.modified) throw Error("Notification snapshot not committed");
}

function receipt(job,attempt) {
  if (!job || job.attempts<attempt) return {state:"uncertain"};
  // Retries are limited to explicit rejections or confirmed failures.
  if (job.attempts>attempt || job.state==="queued") return {state:"failed"};
  if (job.state==="sending") return {state:"sending"};
  if (job.state==="accepted") return {state:"accepted"};
  if (job.state==="delivered" || job.state==="failed" || job.state==="uncertain")
    return {state:job.state,finishedAt:job.finishedAt};
  return {state:"uncertain"};
}

async function read(event,date,after="",open=employees.directory) {
  const start=prefix(date);
  const groups=await Promise.all(sources.map(async (name,index)=>{
    const store=await open(event,name);
    const {blobs}=await store.list({prefix:start});
    return blobs.map(({key})=>{
      const suffix=key.slice(start.length);
      const match=keyPattern.exec(suffix);
      if(!match) throw Error("Invalid notification index");
      return {store,key,ref:match[2],attempt:Number(match[3]),cursor:suffix+"-"+index};
    });
  }));
  const keys=groups.flat().filter(k=>k.cursor>after).sort((a,b)=>a.cursor<b.cursor?-1:1);
  const page=keys.slice(0,20);
  const entries=await Promise.all(page.map(async ({store,key,ref,attempt})=>{
    const [row,job]=await Promise.all([store.get(key,{type:"json"}),store.get("jobs/"+ref,{type:"json"})]);
    if(!row) throw Error("Missing notification snapshot");
    const {time,recipient,kind,title,body,button}=row;
    return {time,recipient,kind,title,body,button,attempt,...receipt(job,attempt)};
  }));
  return {entries,after:keys.length>page.length?page.at(-1).cursor:null};
}
module.exports={record,read};