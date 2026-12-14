const { summary } = require("../lib/crm-audit");
const { buildStats, readLeads } = require("./crm-store");
const { json, requireEmployee } = require("./admin-session");

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") return json(405, { ok: false, success: false, message: "Method not allowed" });
  const user = await requireEmployee(event);
  if (user.statusCode) return user;
  const result = await readLeads();
  const items = user.role === "admin" ? result.items : result.items.filter(item => !item.is_test && item.assignedTo === user.id);
  const formsImport = user.role === "admin" ? result.formsImport : undefined;
  const follow=require("../lib/followup");
  const now=Date.now(), start=follow.launch();
  const taskCounts=follow.counts(items,now,start);
  const byOwner=new Map();
  if(user.role==="admin")for(const l of items){
    if(!l.assignedTo || !follow.eligible(l))continue;
    if(!byOwner.has(l.assignedTo))byOwner.set(l.assignedTo,[]);
    byOwner.get(l.assignedTo).push(l);
  }
  const tasksByOwner=Object.fromEntries([...byOwner].map(([id,rows])=>[id,follow.counts(rows,now,start)]));
  return json(200, { ok: true, success: true, taskCounts,tasksByOwner,
    stats: {...buildStats(items),todayDue:taskCounts.today}, items: items.filter(item => !item.is_test).map(summary), formsImport });
};
