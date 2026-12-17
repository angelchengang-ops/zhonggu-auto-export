const {createHash}=require("node:crypto");
const follow=require("./followup");
const {dayStart,minute,date,task,eligible,counts}=follow;
const employees=require("./employees");
const ding=require("./dingtalk-inquiry");
const {createOutbox}=require("./dingtalk-outbox");
const keyOf=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const label=s=>String(s||"").replace(/[^\p{L}\p{N} ._-]/gu,"").slice(0,30);
const titleFor={30:"已满30分钟",120:"已满2个工作小时",240:"已满4个工作小时",600:"已满10个工作小时，请考虑改派"};
const root="admin_chen";
function recipient(user){
  if(!user?.active)return "";
  if(user.id===root)return user.username==="admin" && user.role==="admin" &&
    (!user.dingUserId||user.dingUserId===ding.recipient)?ding.recipient:"";
  return user.dingUserId===ding.recipient?"":user.dingUserId||"";
}
// Attribute actions to the employee who performed them. Reassignment moves only open work.
function groupDay(items,now){
  const groups=new Map();
  function group(id){
    if(!groups.has(id))groups.set(id,{rows:[],assigned:new Set(),completed:new Set(),lost:new Set(),quoted:new Set(),won:new Set()});
    return groups.get(id);
  }
  for(const l of items){
    if(!eligible(l)||follow.merged(l))continue;
    group(l.assignedTo||"").rows.push(l);
    for(const e of l.followup?.events||[]){
      const at=Date.parse(e.at);
      if(!(at>=dayStart(now)&&at<=now))continue;
      if(e.kind==="assign"&&e.owner)group(e.owner).assigned.add(l.id);
      if(e.kind==="lost")group(e.owner||"").lost.add(l.id);
      if(e.actor && Object.hasOwn(follow.results,e.kind) && !["invalid","lost"].includes(e.kind)){
        group(e.actor).completed.add(l.id);
        if(["quoted","won"].includes(e.kind))group(e.actor)[e.kind].add(l.id);
      }
    }
  }
  return groups;
}
function reportBlock(name,s,group,showHistory){
  const history=showHistory?" · 历史待梳理 "+s.history:"";
  return [
    "**"+name+"**　总数 "+s.total+" · 有效 "+s.valid+" · 无效 "+s.invalid,
    "已成交客户 "+s.customersWon+" · 沉睡 "+s.dormant+" · 待核实 "+s.verify+" · 无效待审 "+s.review,
    "今日新分配 "+group.assigned.size+"，已跟进 "+group.completed.size+"，报价 "+group.quoted.size+
      "，成交 "+group.won.size+"，新增无效 "+group.lost.size,
    "待首联 "+s.firstPending+"（首联超时 "+s.firstLate+"） · 今日待办 "+s.today+
      " · 其他逾期 "+s.repeatLate+" · 其中老客待维护 "+s.maintenance+history
  ].join("  \n");
}
function plan({items,users},now,start){
  const jobs=new Map(), min=minute(now);
  if(!(now>=start)||min<480||min>=1085)return jobs;
  const staff=new Map(users.filter(u=>u.active).map(u=>[u.id,u]));
  const owner=staff.get(root);
  const byOwner=groupDay(items,now);
  const stamp=date(now);
  function enqueue(user,identity,title,lines,id="crm_tasks_due"){
    const target=recipient(user);
    if(!target)return;
    const key=keyOf([identity,user.id,target]);
    const link=/^[\w-]{1,128}$/.test(id)?id:"crm_tasks_due";
    jobs.set(key,{target,title,lines,link,recipientName:user.name||user.username});
  }
  const report=[];
  for(const [id,group] of byOwner){
    const {rows}=group;
    const user=staff.get(id);
    const name=label(user?.name)||(id?"停用或未知负责人":"未分配");
    const s=counts(rows,now,start);
    s.assigned=group.assigned.size;
    s.completed=group.completed.size;
    s.lost=group.lost.size;
    s.remaining=s.overdue+s.new+s.today;
    const history=now<start+7*follow.DAY;
    if(s.total+s.completed+s.assigned+s.lost){
      const warning=id && !recipient(user)?"（钉钉未绑定或停用）":"";
      report.push(reportBlock(name+warning,s,group,history));
    }
    const summary=["待首联 "+s.firstPending+"（首联超时 "+s.firstLate+"） · 今日待跟进 "+s.today,
      "其他已逾期 "+s.repeatLate+" · 待核实 "+s.verify+" · 老客待维护 "+s.maintenance,
      (history?"历史待梳理 "+s.history+" · ":"")+"今日已跟进 "+s.completed];
    if(min>=540 && min<600 && s.remaining+s.verify+s.history)
      enqueue(user,["am",stamp],stamp+" 今日跟进清单",summary);
    // Each slot has a stable daily identity. The next ticks can catch up after a failed run.
    if(s.remaining+s.verify+s.history){
      const progress="今日已跟进 "+s.completed+" · 今日新分配 "+s.assigned;
      const todo="剩余跟进 "+s.remaining+"（待首联 "+s.firstPending+" · 今日待跟进 "+s.today+" · 其他逾期 "+s.repeatLate+"）";
      const extra="待核实 "+s.verify+(history?" · 历史待梳理 "+s.history:"");
      const priority="首联超时 "+s.firstLate+" · 其他逾期 "+s.repeatLate+"，请优先处理。";
      if(min>=790 && min<850)
        enqueue(user,["midday",stamp],stamp+" 午后跟进进度",[progress,todo,extra]);
      if(min>=960 && min<1020)
        enqueue(user,["pm",stamp],stamp+" 未完成任务",[
          ...(s.firstLate+s.repeatLate?[priority]:[]),todo,extra,progress]);
    }
    for(const l of rows){
      const t=task(l,now,start);
      if(!t||t.bucket!=="overdue")continue;
      const stage=t.first?t.stage:t.days>=7?7:t.days>=3?3:0;
      if(!stage || (!t.first && (min<540 || min>=1080)))continue;
      const title=t.first?"首次联系提醒":"客户跟进已逾期 "+stage+" 天";
      const key=[l.id,l.assignmentVersion,t.first?"first":"repeat",t.due,stage,l.followup?.events.length||0];
      const lines=["负责人 "+name,"询盘 "+label(l.id),t.first?titleFor[stage]:"请核对上次跟进结果，及时联系客户。"];
      enqueue(user,key,title,lines,l.id);
      if(!t.first||stage>=240)enqueue(owner,key,title,lines,l.id);
    }
  }
  if(min>=1050 && min<1080){
    const company={assigned:new Set(),completed:new Set(),lost:new Set(),quoted:new Set(),won:new Set()};
    for(const group of byOwner.values()){
      for(const key of Object.keys(company))for(const id of group[key])company[key].add(id);
    }
    report.push(reportBlock("全公司（含未分配）",counts(items,now,start),company,now<start+7*follow.DAY));
    for(let i=0;i<report.length;i+=4)
      enqueue(owner,["report",stamp,i],stamp+" 销售跟进日报"+(report.length>4?" · "+(i/4+1):""),report.slice(i,i+4));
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
  // claiming, including on retries. Only actual send attempts are indexed for the admin log.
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
    // Prioritize timed digests. Rotate individual reminders so old terminal jobs
    // cannot keep later assignments from being considered in a slow invocation.
    const digest=[],individual=[];
    for(const [key,card] of jobs)(card.link==="crm_tasks_due"?digest:individual).push(key);
    const offset=Math.floor(tick/300000)%Math.max(1,individual.length);
    const keys=digest.concat(individual.slice(offset),individual.slice(0,offset));
    for(let i=0;i<keys.length;i+=8){
      if(i && now()-tick>7000)break;
      const writes=await Promise.all(keys.slice(i,i+8).map(key=>outbox.enqueueReminder(key)));
      created+=writes.filter(Boolean).length;
    }
  }
  const result=await outbox.sweep();
  return {...result,created};
}
module.exports={dispatch,plan,groupDay};
