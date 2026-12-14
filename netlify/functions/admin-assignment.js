const {requireEmployee,json}=require("./admin-session");
const {openStore,openAssignmentStore,createOutbox}=require("../lib/dingtalk-outbox");
const assignment=require("../lib/crm-assignment");
const {readLeads}=require("./crm-store");
const {audit}=require("../lib/crm-audit");
exports.handler=async event=>{
  if(!["GET","POST"].includes(event.httpMethod))return json(405,{});
  try{
    const user=await requireEmployee(event);
    if(user.statusCode)return user;
    const q=new URL(event.rawUrl||event.path,"https://localhost").searchParams;
    if(event.httpMethod==="POST" && !q.has("lead"))return json(405,{});
    if(q.has("lead")){
      if(user.role!=="admin")return json(403,{});
      const {items}=await readLeads({syncForms:false,id:q.get("lead")});
      const lead=items.find(l=>l.id===q.get("lead") && !l.is_test);
      if(!lead?.assignmentVersion || !lead.assignedTo)return json(200,{state:"none"});
      const store=await openAssignmentStore(event);
      const ref=assignment.refFor(lead);
      const binding=await store.get("assignments/"+ref,{type:"json"});
      // Only the initial preview used the shared queue. Claim its unsent item
      // before permitting an explicit retry in the isolated preview queue.
      if(!binding && event.httpMethod==="POST" && assignment.cardOrigin(event).includes("deploy-preview-31--")){
        const legacy=await openStore(event);
        const old=await legacy.getWithMetadata("jobs/"+ref,{type:"json",consistency:"strong"});
        if(old?.data?.assignment){
          if(old.data.state==="queued" && !old.data.taskId){
            const moved=await legacy.setJSON("jobs/"+ref,{...old.data,state:"failed",reason:"moved to preview queue"},{onlyIfMatch:old.etag});
            if(!moved.modified)return json(409,{error:"请刷新送达状态"});
          }else if(old.data.reason!=="moved to preview queue"){return json(200,await assignment.status(legacy,ref));}
        }
      }
      if(!binding && event.httpMethod==="POST") return json(200,await assignment.notify(event,lead));
      if(!binding) return json(200,{state:"missing"});
      if(event.httpMethod==="POST" && !(await store.get("jobs/"+ref,{type:"json"})))
        return json(200,await assignment.notify(event,lead));
      if(event.httpMethod==="GET" && q.has("peek"))return json(200,await assignment.status(store,ref));
      await createOutbox(store).process(ref);
      return json(200,await assignment.status(store,ref));
    }
    const ref=q.get("ref")||"";
    if(!/^[a-f0-9]{64}$/.test(ref))return json(400,{});
    const store=await openAssignmentStore(event);
    const binding=await store.get("assignments/"+ref,{type:"json"});
    if(!binding)return json(404,{});
    if(q.has("status")){
      if(user.role!=="admin")return json(403,{});
      await createOutbox(store).process(ref);
      return json(200,await assignment.status(store,ref));
    }
    if(user.id!==binding.staff || user.dingUserId!==binding.recipient)return json(403,{});
    const {items}=await readLeads({syncForms:false,id:binding.leadId});
    const lead=items.find(l=>l.id===binding.leadId);
    if(!assignment.matches(lead,binding)){
      await audit(event,user,"改派后打开旧卡片",binding.leadId);
      return json(403,{});
    }
    if(require("../lib/followup").contactPaused(lead))return json(409,{error:"CONTACT_PAUSED"});
    await audit(event,user,"从钉钉打开分配询盘",lead.id);
    const {id,country,vehicle,quantity,message,email,whatsapp,name}=lead;
    return json(200,{item:{id,country,vehicle,quantity,message,email,whatsapp,name}});
  }catch{return json(503,{})}
};