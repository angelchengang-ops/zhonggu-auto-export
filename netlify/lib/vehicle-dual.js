"use strict";
// One admin, one expiring slot, one paid invocation per transition. The browser
// never provides a candidate, provider, model, review verdict or a prompt.
const {randomUUID}=require("node:crypto");
const ai=require("./vehicle-ai");
const {gateway}=require("./vehicle-catalog");
const {check}=require("./vehicle-business");
const statusKey="dual-v2/active";
const lanes={office:["Gemini 3.8 Flash","DeepSeek Flash"],backup:["GPT-5.4 mini","Gemini 3.8 Flash"]};
const ttl=300000;
const stop=(state,extra={})=>({enabled:false,state,...extra});
async function invoke(lane,facts,copy){
  if(lane==="backup")return ai.fallback(process.env,facts,copy);
  const request=ai.requestFor(facts,copy);
  const result=await gateway({action:"copyModel",actor:"admin_chen",nonce:randomUUID(),issued:Date.now(),step:copy?"review":"draft",...request});
  if(result?.status==="offline")throw Error("offline");
  check(result?.provider===(copy?"deepseek":"gemini")&&typeof result.content==="string",423);
  return result.content;
}
async function run(event,b,validate,call=invoke){
  const test=b.action==="testAI";
  check((test||b.action==="generate")&&b.confirmed===true,423);
  const initial=b.ticket===undefined;
  const facts=initial?(test?ai.sample:ai.filterFacts(b.facts)):null;
  try{
    const store=await require("./employees").directory(event,"zhonggu-vehicle-ai-status-v1");
    const read=()=>store.getWithMetadata(statusKey,{type:"json",consistency:"strong"});
    const swap=async(prev,data)=>{
      const r=await store.setJSON(statusKey,data,prev?{onlyIfMatch:prev.etag}:{onlyIfNew:true});
      if(!r?.modified)throw Object.assign(Error("busy"),{state:"attempted"});
    };
    const last=await read(),old=last?.data,ready=old?.ready||{};
    const now=Date.now();
    let job;
    if(initial){
      const lane=test?(b.backup===true?"backup":"office"):ready.office?"office":"backup";
      if(test&&ready[lane])return {enabled:true,state:"ready",models:lanes[lane]};
      if(!test&&!ready[lane])return stop("untested");
      if(old?.expires>now&&(old.busy||old.ticket))return stop("attempted");
      if(test&&old?.failed===lane&&old.expires>now)return stop("attempted");
      job={lane,facts,test,ready,expires:now+ttl};
    }else{
      if(!old?.ticket||old.ticket!==b.ticket||old.test!==test||old.expires<=now||old.busy)return stop("expired");
      job={...old};delete job.ticket;
    }
    const lock=randomUUID();
    await swap(last,{ready,busy:lock,expires:now+ttl});
    const finish=async(data,response)=>{
      const current=await read();
      if(current?.data?.busy!==lock)return stop("expired");
      await swap(current,data);
      return response;
    };
    const pending=(next,state)=>{
      const ticket=randomUUID();
      return finish({...next,ticket},{enabled:false,state,ticket,models:lanes[next.lane]});
    };
    const {lane,copy}=job;
    const invalid=error=>stop("invalid",{issues:[lanes[lane][copy?1:0]+(copy?" 复核阶段":" 生成阶段")+"，"+ai.issue(error)]});
    let raw;
    try{raw=await call(lane,job.facts,copy)}
    catch(e){
      // Never route around a rejection, malformed output or local guard.
      if(!test&&lane==="office"&&ready.backup&&e.status!==423)
        return pending({...job,lane:"backup",copy:undefined},"fallback");
      return finish({ready,failed:test?lane:null,expires:now+ttl},e.status===423?invalid(e):stop(e.state||"unavailable"));
    }
    const models=lanes[lane];
    try{
      if(!copy){
        const draft=ai.validated(job.facts,raw,validate);
        if(test)check(/410/.test(draft.title)&&/geely/i.test(draft.brand)&&/xingyuan/i.test(draft.model),423);
        return pending({...job,copy:draft},"review");
      }
      const verdict=ai.verdict(raw);
      if(!verdict.approved)return finish({ready,failed:test?lane:null,expires:now+ttl},
        stop("rejected",{issues:verdict.issues,models}));
      if(test)return finish({ready:{...ready,[lane]:now}},
        {enabled:true,state:"ready",models,sampleTitle:copy.title,sampleText:[copy.description,copy.fr,copy.es,copy.ru,copy.ar]});
      return finish({ready},{enabled:true,state:"reviewed",copy,models});
    }catch(e){
      return finish({ready,failed:test?lane:null,expires:now+ttl},invalid(e));
    }
  }catch(e){return stop(e.state||"unavailable")}
}
module.exports={run,invoke};
