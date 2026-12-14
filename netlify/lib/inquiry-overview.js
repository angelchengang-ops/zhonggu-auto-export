const {summary} = require("./crm-audit");
const {buildStats} = require("../functions/crm-store");
const follow = require("./followup");

// Call only with rows already scoped to the authenticated user.
function overview(user, items) {
  const now=Date.now(), start=follow.launch();
  const taskCounts=follow.counts(items,now,start);
  const byOwner=new Map();
  if(user.role==="admin")for(const l of items){
    if(!l.assignedTo || !follow.eligible(l))continue;
    if(!byOwner.has(l.assignedTo))byOwner.set(l.assignedTo,[]);
    byOwner.get(l.assignedTo).push(l);
  }
  const tasksByOwner=Object.fromEntries([...byOwner].map(([id,rows])=>[id,follow.counts(rows,now,start)]));
  return { taskCounts, tasksByOwner,
    stats: {...buildStats(items),todayDue:taskCounts.today},
    items: items.filter(item => !item.is_test).map(summary) };
}
module.exports={overview};
