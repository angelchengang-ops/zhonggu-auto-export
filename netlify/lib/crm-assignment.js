const {createHash}=require("node:crypto");
const accounts=require("./employees");
const {readLeads}=require("../functions/crm-store");
const {openAssignmentStore,createOutbox}=require("./dingtalk-outbox");
const refFor=lead=>createHash("sha256").update(JSON.stringify(["assignment",lead.id,lead.assignmentVersion])).digest("hex");
async function staff(event,id){
  const {users}=await accounts.snapshot(await accounts.directory(event||{}));
  return users.find(u=>u.id===id && u.active);
}
function matches(lead,binding){
  return Boolean(lead && !lead.is_test && lead.assignedTo===binding.staff && lead.assignmentVersion===binding.version);
}
async function isCurrent(id,binding,event={}){
  const user=await staff(event,binding.staff);
  if(!user || user.dingUserId!==binding.recipient)return false;
  const {items}=await readLeads({syncForms:false,id});
  return matches(items.find(l=>l.id===id),binding);
}
function cardOrigin(event){
  const url=new URL(event.rawUrl||"https://zhongguauto.com");
  return /^deploy-preview-\d+--zhonggu-auto-export\.netlify\.app$/.test(url.hostname) ? "https://"+url.hostname : "https://zhongguauto.com";
}
async function notify(event,lead,{defer=false}={}){
  if(!lead.assignedTo || !lead.assignmentVersion)return null;
  const member=await staff(event,lead.assignedTo);
  if(!member?.dingUserId)return {state:"unbound"};
  const store=await openAssignmentStore(event);
  const binding={version:lead.assignmentVersion,staff:lead.assignedTo,recipientName:member.name||member.username,recipient:member.dingUserId,origin:cardOrigin(event)};
  const result=await createOutbox(store).enqueue(lead,binding,{defer});
  if(defer && result.created)return {ref:result.ref,state:"queued"};
  return status(store,defer ? result.ref : result);
}
async function status(store,ref){
  const job=await store.get("jobs/"+ref,{type:"json"});
  const reason=job?.reason==="authentication" ? (process.env.ZHONGGU_DINGTALK_INQUIRY_CREDENTIALS ? "钉钉应用认证暂未通过" : "当前部署未配置钉钉应用凭据") : job?.reason==="rejected" ? "钉钉拒绝了这次发送" : "";
  return {ref,state:job?.state || "missing",reason};
}
module.exports={cardOrigin,matches,isCurrent,notify,status,refFor};
