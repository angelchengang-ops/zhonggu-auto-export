const {requireEmployee,json}=require("./admin-session");
const {openStore,createOutbox}=require("../lib/dingtalk-outbox");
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
      const {items}=await readLeads({syncForms:false});
      const lead=items.find(l=>l.id===q.get("lead") && !l.is_test);
      if(!lead?.assignmentVersion || !lead.assignedTo)return json(200,{state:"none"});
      const store=await openStore(event);
      const ref=assignment.refFor(lead);
      const binding=await store.get("assignments/"+ref,{type:"json"});
      if(!binding && event.httpMethod==="POST") return json(200,await assignment.notify(event,lead));
      if(!binding) return json(200,{state:"missing"});
      await createOutbox(store).process(ref);
      return json(200,await assignment.status(store,ref));
    }
    const ref=q.get("ref")||"";
    if(!/^[a-f0-9]{64}$/.test(ref))return json(400,{});
    const store=await openStore(event);
    const binding=await store.get("assignments/"+ref,{type:"json"});
    if(!binding)return json(404,{});
    if(q.has("status")){
      if(user.role!=="admin")return json(403,{});
      await createOutbox(store).process(ref);
      return json(200,await assignment.status(store,ref));
    }
    if(user.id!==binding.staff || user.dingUserId!==binding.recipient)return json(403,{});
    const {items}=await readLeads({syncForms:false});
    const lead=items.find(l=>l.id===binding.leadId);
    if(!assignment.matches(lead,binding)){
      await audit(event,user,"改派后打开旧卡片",binding.leadId);
      return json(403,{});
    }
    await audit(event,user,"从钉钉打开分配询盘",lead.id);
    const {id,country,vehicle,quantity,message,email,whatsapp,name}=lead;
    return json(200,{item:{id,country,vehicle,quantity,message,email,whatsapp,name}});
  }catch{return json(503,{})}
};