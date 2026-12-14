const {createHash}=require("node:crypto");
const follow=require("./followup");
const {dayStart,minute,date,task,eligible,counts,MIN}=follow;
const employees=require("./employees");
const ding=require("./dingtalk-inquiry");
const {createOutbox}=require("./dingtalk-outbox");
const keyOf=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const label=s=>String(s||"").replace(/[^\p{L}\p{N} ._-]/gu,"").slice(0,30);
const titleFor={30:"已满30分钟",120:"已满2个工作小时",240:"已满4个工作小时",600:"已满10个工作小时，请考虑改派"};
const root="admin_chen";
function recipient(user){
  if(!user?.active)return "";
  if(user.id===root && user.username==="admin" && user.role==="admin")return ding.recipient;
  return user.dingUserId||"";
}
function daily(rows,now,start){
  const totals=counts(rows,now,start);
  let completed=0,assigned=0,lost=0;
  for(const l of rows){
    const events=(l.followup?.events||[]).filter(e=>Date.parse(e.at)>=dayStart(now)&&Date.parse(e.at)<=now);
    if(events.some(e=>e.kind==="assign"&&e.owner))assigned++;
    if(events.some(e=>e.kind==="lost"))lost++;
    if(events.some(e=>Object.hasOwn(follow.results,e.kind)))completed++;
  }
  return {...totals,completed,assigned,lost,remaining:totals.overdue+totals.new+totals.today};
}
function plan({items,users},now,start){
  const jobs=new Map(), min=minute(now);
  if(!(now>=start)||min<480||min>=1085)return jobs;
  const staff=new Map(users.filter(u=>u.active).map(u=>[u.id,u]));
  const owner=staff.get(root);
  const byOwner=new Map();
  for(const l of items){
    if(!eligible(l))continue;
    if(l.assignedTo || l.followup?.events?.length){
      const who=l.assignedTo||"";
      if(!byOwner.has(who))byOwner.set(who,[]);
      byOwner.get(who).push(l);
    }
  }
  const stamp=date(now);
  function enqueue(user,identity,title,lines,id="crm_tasks_due"){
    const target=recipient(user);
    if(!target)return;
    const key=keyOf([identity,user.id,target]);
    const link=/^[\w-]{1,128}$/.test(id)?id:"crm_tasks_due";
    jobs.set(key,{target,title,lines,link});
  }
  const report=[];
  for(const [id,rows] of byOwner){
    const user=staff.get(id);
    const name=label(user?.name)||(id?"停用或未知负责人":"未分配");
    const s=daily(rows,now,start);
    if(s.remaining+s.verify+s.history+s.completed+s.assigned+s.lost){
      const warning=id && !recipient(user)?"（钉钉未绑定或停用）":"";
      report.push(name+warning+" · 新分配 "+s.assigned+"，已跟进 "+s.completed+"，待首联 "+s.new+
        "，今日待办 "+s.today+"，逾期 "+s.overdue+"，待核实 "+s.verify+"，历史 "+s.history+"，失效 "+s.lost);
    }
    if(!id)continue;
    const summary=["新客户待联系 "+s.new+" · 今日待跟进 "+s.today,"已逾期 "+s.overdue+" · 待核实 "+s.verify,
      "历史待梳理 "+s.history+" · 今日已跟进 "+s.completed];
    if(min>=540 && min<960 && s.remaining+s.verify+s.history)
      enqueue(user,["am",stamp],stamp+" 今日跟进清单",summary);
    if(min>=960 && min<1080 && s.remaining+s.verify+s.history)
      enqueue(user,["pm",stamp],stamp+" 未完成任务",summary);
    for(const l of rows){
      const t=task(l,now,start);
      if(!t||t.bucket!=="overdue")continue;
      const stage=t.first?t.stage:t.days>=7?7:t.days>=3?3:0;
      if(!stage || (!t.first && min<540))continue;
      const title=t.first?"首次联系提醒":"客户跟进已逾期 "+stage+" 天";
      const key=[l.id,l.assignmentVersion,t.first?"first":"repeat",t.due,stage,l.followup?.events.length||0];
      const lines=["负责人 "+name,"询盘 "+label(l.id),t.first?titleFor[stage]:"请核对上次跟进结果，及时联系客户。"];
      enqueue(user,key,title,lines,l.id);
      if(!t.first||stage>=240)enqueue(owner,key,title,lines,l.id);
    }
  }
  if(min>=1050 && min<1080){
    if(!report.length)report.push("今日暂无跟进动态或待办。");
    for(let i=0;i<report.length;i+=8)
      enqueue(owner,["report",stamp,i],stamp+" 销售跟进日报"+(report.length>8?" · "+(i/8+1):""),report.slice(i,i+8));
  }
  return jobs;
}

async function snapshot(event){
  const [{items},{users}]=await Promise.all([require("../functions/crm-store").readLeads({syncForms:false}),
    employees.directory(event).then(employees.snapshot)]);
  return {items,users};
}
async function dispatch(event,start,now=Date.now,read=snapshot,transport=ding,storage){
  const store=storage||await employees.directory(event,"zhonggu-crm-followup-notices");
  const tick=now();
  let checking;
  // Revalidate membership, current assignment, task version and deadline after
  // claiming, including on retries. The queue stores no customer/card contents.
  const resolve=async key=>{
    if(!checking)checking=read(event).then(data=>plan(data,now(),start))
      .finally(()=>{checking=null;});
    return (await checking).get(key);
  };
  const outbox=createOutbox(store,transport,now,resolve);
  const min=minute(tick);
  let created=0;
  if(min>=480 && min<1085){
    const jobs=plan(await read(event),tick,start);
    for(const key of jobs.keys()){
      if(now()-tick>7000)break;
      if(await outbox.enqueueReminder(key))created++;
    }
  }
  const result=await outbox.sweep();
  return {...result,created};
}
module.exports={dispatch,plan,daily};
