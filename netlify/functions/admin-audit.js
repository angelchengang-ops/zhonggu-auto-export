const { requireEmployee, json } = require("./admin-session");
const { auditStore, day } = require("../lib/crm-audit");
const work = new Set(["新增询盘","修改询盘","打开邮件草稿","打开 WhatsApp"]);
const visible = (user, entry) => user.role === "admin" || (work.has(entry.kind) && (user.role === "supervisor" || entry.actor.id === user.id)) || (user.role === "sales" && entry.actor.id === user.id && entry.kind === "查看询盘");
function awaitingFollowUp(item) {
  if (!item.assignedTo || item.is_test || item.sourceType === "whatsapp_click") return false;
  if (item.followup) return Boolean(require("../lib/followup").task(item)?.first);
  if (["quoted","waiting","won","closed","lost"].includes(item.status)) return false;
  const notes = item.notes || [];
  const channel = n => /^(Opened WhatsApp contact from CRM\.|Opened email reply draft from CRM; sending is not confirmed\.)$/.test(n.text);
  return !notes.some(n=>!channel(n)) && (item.status !== "contacted" || notes.some(channel));
}
exports.handler = async event => {
  if(event.httpMethod !== "GET") return json(405,{success:false});
  try {
    const user=await requireEmployee(event);
    if(user.statusCode) return user;
    const q=new URL(event.rawUrl || event.path,"https://localhost").searchParams;
    if(q.has("pending")) {
      const {readLeads}=require("./crm-store");
      const {items}=await readLeads({syncForms:false});
      const pending=items.filter(l=>awaitingFollowUp(l) && (user.role!=="sales" || l.assignedTo===user.id));
      return json(200,{pending:pending.map(l=>({id:l.id, assigned:l.assignedName, vehicle:l.vehicle,created:l.createdAt}))});
    }
    const date=q.get("date") || day(Date.now());
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return json(400,{error:"日期格式错误"});
    if(q.has("notifications")) {
      if(user.role!=="admin" || (process.env.CONTEXT && process.env.CONTEXT!=="production"))
        return json(403,{error:"仅正式站管理员可查"});
      const after=q.get("after")||"";
      if(after && !/^\d{13}-[a-f0-9]{64}-\d+-[0-2]$/.test(after))return json(400,{error:"无效分页"});
      return json(200,await require("../lib/dingtalk-history").read(event,date,after));
    }
    const store=await auditStore(event);
    if(q.has("alerts")) {
      if(user.role!=="admin")return json(403,{});
      const {blobs}=await store.list({prefix:"alerts/"+date+"/"});
      return json(200,{newIps:blobs.length});
    }
    const {blobs}=await store.list({prefix:"events/"+date+"/"});
    const keys=blobs.map(b=>b.key).sort().filter(k=>k>(q.get("after")||""));
    const entries=await Promise.all(keys.slice(0,64).map(k=>store.get(k,{type:"json"})));
    return json(200,{entries:entries.filter(e=>e && visible(user,e)),after:keys.length>64?keys[63]:null});
  } catch { return json(503,{error:"日志服务暂时不可用"}); }
};
exports.visible=visible;
exports.awaitingFollowUp=awaitingFollowUp;
