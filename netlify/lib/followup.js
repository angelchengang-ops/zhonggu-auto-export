const {createHash,randomUUID}=require("node:crypto");
const MIN=60000, DAY=1440*MIN;
const milestones=[30,120,240,600];
const dayStart=t=>Math.floor((t+480*MIN)/DAY)*DAY-480*MIN;
const minute=t=>(t-dayStart(t))/MIN;
const date=t=>new Date(t+480*MIN).toISOString().slice(0,10);
const iso=t=>new Date(t).toISOString();
const results={
  silent:["已发送消息，客户未回复","contacted",1],
  replied:["客户已回复，沟通中","contacted",1],
  quoted:["已报价","quoted",2],
  waiting:["等待客户确认","waiting",3],
  paused:["客户暂缓采购","waiting",7],
  long:["长期意向客户","waiting",30],
  invalid:["联系方式无效，待核实","waiting"],
  won:["登记一笔成交","won",30],
  maintain:["老客户回访","contacted",30],
  lost:["申请无效","waiting"]
};
const duplicateReason="重复客户";
const reasons=["无 WhatsApp 且无其他联系方式","电话错误且邮箱无效","虚假询盘或垃圾广告","明确永久拒绝联系",duplicateReason];
const stopped=l=>["lost","closed"].includes(l.status);
const contactPaused=l=>stopped(l)||Boolean(l.followup?.review);
const merged=l=>Boolean(l.followup?.duplicateOf);
const purchased=l=>l.status==="won" || Boolean(l.followup?.deals?.length || l.followup?.events?.some(e=>e.kind==="won"));
function deals(l){
  if(l.followup?.deals?.length)return [...l.followup.deals];
  const previous=(l.followup?.events||[]).filter(e=>e.kind==="won").map(e=>({at:e.at,units:null}));
  if(!previous.length && l.status==="won")previous.push({at:l.lastFollowUpAt||null,units:null});
  return previous;
}
function dormant(l,now){
  const f=l.followup;
  return f?.streak>=5 && now>=Date.parse(f.silentSince)+60*DAY && !stopped(l) && !f.review;
}
function priority(l){
  return l.customerType==="汽车经销商" && Boolean(l.followup?.priority);
}
function options(l,user){
  if(l.followup?.review)return user.role==="admin"?
    {approve:["确认无效","lost"],reject:["驳回申请，恢复跟进","waiting",1]}:{};
  const choices={...results};
  if(!purchased(l))delete choices.maintain;
  if(user.role==="admin")choices.lost=["确认无效","lost"];
  return choices;
}
const eligible=l=>!l.is_test && ![l.source,l.sourceType,l.status].some(x=>["whatsapp","whatsapp_lead","whatsapp_click"].includes(x));
const reachable=l=>Boolean(l.whatsapp && l.whatsappReview!=="pending" ||
  l.whatsappUsername || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(l.email||""));
function launch(){
  const value=process.env.CRM_FOLLOWUP_START_AT||"";
  return /(?:Z|[+-]\d\d:\d\d)$/.test(value)?Date.parse(value):NaN;
}

// UTC+8 year-round. Clamp off-hours to a flat section of the working clock.
function clock(t){
  return dayStart(t)/DAY*600+Math.max(0,Math.min(600,minute(t)-480));
}
function elapsed(t,now){return Math.max(0,Math.floor(clock(now)-clock(t)+1e-7));}
function addWork(t,minutes){
  let start=dayStart(t);
  const used=Math.max(0,Math.min(600,minute(t)-480));
  const total=used+minutes;
  const days=Math.ceil(total/600)-1;
  return Math.round(start+days*DAY+(480+total-days*600)*MIN);
}
function version(l){
  return createHash("sha256").update(JSON.stringify([l.id,l.assignedTo,l.assignmentVersion,l.updatedAt,
    l.status,l.followup?.events.length,l.profileRecord?.history.length,l.notes?.length])).digest("hex");
}
function reset(l,now,kind="assign"){
  const at=iso(now);
  const f={deals:deals(l),priority:priority(l),review:l.followup?.review,duplicateOf:l.followup?.duplicateOf,
    assignedAt:kind==="resolved"?l.followup?.assignedAt||null:at,startedAt:reachable(l)?at:null,events:[...(l.followup?.events||[]),
    {kind,at,owner:l.assignedTo,version:l.assignmentVersion}]};
  if(purchased(l)){
    f.startedAt=null;
    f.nextAt=l.followup?.nextAt||iso(now+(priority(l)?14:30)*DAY);
  }
  return {...l,followup:f};
}
function contactChange(before,after,now){
  if(!eligible(after)||!after.assignedTo||stopped(after))return after;
  const changed=["whatsapp","whatsappUsername","email","whatsappReview"].some(k=>before[k]!==after[k]);
  if(!changed)return after;
  if(reachable(after) && (!reachable(before)||before.followup?.invalid))
    return reset(after,now,"resolved");
  if(!reachable(after) && before.followup)return {...after,followup:{...before.followup,startedAt:null}};
  return after;
}
function task(l,now=Date.now(),start=launch()){
  if(!l.assignedTo||!eligible(l)||stopped(l))return null;
  const f=l.followup;
  if(!f && Number.isFinite(start) && now<start)return null;
  if(f?.review)return {bucket:"review",due:null};
  if(l.status==="won" && !f?.nextAt){
    if(!reachable(l))return {bucket:"verify",due:null};
    const last=Date.parse(deals(l).at(-1)?.at);
    const anchor=Number.isFinite(last)?last:start;
    if(!Number.isFinite(anchor))return {bucket:"verify",due:null};
    return scheduled(anchor+(priority(l)?14:30)*DAY,now,false);
  }
  const legacy=!f && Number.isFinite(start)?start+7*DAY:null;
  if(!f && (!legacy || now<legacy))return {bucket:"history",due:legacy};
  if(!reachable(l)||f?.invalid)return {bucket:"verify",due:null};
  if(f?.startedAt && !f.nextAt){
    const t=Date.parse(f.startedAt), age=elapsed(t,now);
    return {bucket:age>=30?"overdue":"new",first:true,due:addWork(t,30),age,
      stage:milestones.filter(m=>m<=age).at(-1)||0};
  }
  let due=f?.nextAt?Date.parse(f.nextAt):legacy;
  if(dormant(l,now) && !f.customDate){
    due=Date.parse(f.events.at(-1)?.at)+90*DAY;
  }
  return scheduled(due,now,!f);
}
function scheduled(due,now,legacy){
  if(!Number.isFinite(due))return {bucket:"verify",due:null};
  const days=Math.floor((dayStart(now)-dayStart(due))/DAY);
  // The entire agreed calendar day belongs to today's list.
  return {bucket:days>0 || (legacy && now>=due)?"overdue":days===0?"today":days===-1?"tomorrow":"later",
    due,days,legacy};
}
const groups=["overdue","new","today","tomorrow","verify","history","review"];
// Task buckets are exclusive. Portfolio indicators can overlap.
function indicators(l,now,start){
  const t=task(l,now,start);
  const invalid=l.status==="lost";
  const bought=purchased(l);
  const due=t?.bucket==="today"||t?.bucket==="overdue";
  return {t,flags:{total:true,valid:!invalid,invalid,customersWon:bought,
    dormant:dormant(l,now),priority:priority(l),firstPending:!!t?.first,
    firstLate:!!t?.first&&t.bucket==="overdue",maintenance:bought&&due,
    repeatLate:t?.bucket==="overdue"&&!t.first}};
}
function portfolio(items){
  return items.filter(l=>eligible(l)&&!merged(l));
}
function select(items,key,now=Date.now()){
  if(!key)return items;
  const start=launch();
  const rows=[];
  for(const l of portfolio(items)){
    const {t,flags}=indicators(l,now,start);
    const match=key==="tasks"?groups.includes(t?.bucket)&&t.bucket!=="tomorrow":
      groups.includes(key)?t?.bucket===key:flags[key]===true;
    if(match)rows.push({...l,task:t});
  }
  return rows.sort((a,b)=>(a.task?.due??Infinity)-(b.task?.due??Infinity)||a.id.localeCompare(b.id));
}
function counts(items,now=Date.now(),start=launch()){
  const result=Object.fromEntries([...groups,"total","valid","invalid","customersWon","dormant","priority",
    "firstPending","firstLate","maintenance","repeatLate"].map(k=>[k,0]));
  for(const l of portfolio(items)){
    const {t,flags}=indicators(l,now,start);
    if(groups.includes(t?.bucket))result[t.bucket]++;
    for(const [key,on] of Object.entries(flags))if(on)result[key]++;
  }
  return result;
}
function fail(message,statusCode=400){throw Object.assign(new Error(message),{statusCode});}
function complete(l,input,user,now=Date.now()){
  if(!eligible(l)||!["admin","sales"].includes(user.role)||
     (user.role!=="admin" && (!user.id||user.id!==l.assignedTo)))fail("无权跟进该客户。",403);
  if(input?.version!==version(l))fail("客户已更新或改派，请刷新后核对。",409);
  const code=input.result;
  const text=typeof input.note==="string"?input.note.trim():"";
  if(!text||text.length>2000)fail("请填写跟进说明，最多 2000 字。");
  const at=iso(now);
  const admin=user.role==="admin";
  const previous=l.followup||{};
  const purchases=deals(l);
  const keyDealer=l.customerType==="汽车经销商" && (input.priority===undefined?priority(l):input.priority===true);
  let result, nextAt=null, streak=0, reason="", review=null, duplicateOf=null;
  let silentSince=null;
  if(stopped(l)){
    if(code!=="restore"||!admin)fail("仅管理员可以恢复已结束的客户。",403);
    result=["恢复跟进",l.assignedTo?"assigned":"new"];
  }else{
    const choices=options(l,user);
    if(typeof code!=="string"||!Object.hasOwn(choices,code))fail("请选择可用的跟进结果。");
    result=choices[code];
    if(code==="lost"||code==="approve"){
      reason=code==="approve"?previous.review.reason:input.reason;
      if(!reasons.includes(reason))fail("请选择无效原因。");
      if(!admin)review={reason,at,actor:user.id};
      if(admin && reason===duplicateReason){
        duplicateOf=String(input.duplicateOf||"").trim();
        if(!duplicateOf||duplicateOf===l.id)fail("请填写另一条主记录的询盘编号。");
        result=["已合并至主客户","closed"];
      }
    }
    if(code==="won"){
      if(!Number.isSafeInteger(input.units)||input.units<1||input.units>1000000)fail("请填写本次实际成交台数。");
      const order=typeof input.order==="string"?input.order.trim().toUpperCase():"";
      if(!order||order.length>80)fail("请填写订单编号。");
      if(purchases.some(d=>d.order===order))fail("本客户已登记此订单，请勿重复提交。",409);
      purchases.push({order,units:input.units,at});
    }
    if(result[2]){
      if(!l.assignedTo&&code!=="reject")fail("请先分配负责人。");
      if(!reachable(l)&&code!=="reject")fail("请先核实联系方式，或选择联系方式无效。");
      streak=code==="silent"?(previous.streak||0)+1:0;
      if(streak){
        const first=previous.streak?previous.events.slice(-previous.streak)[0]:null;
        silentSince=previous.silentSince||(first?.kind==="silent"?first.at:at);
      }
      let days=streak?[1,3,7,15,30][Math.min(streak-1,4)]:result[2];
      if(keyDealer)days=Math.min(days,14);
      if(streak>=5 && now>=Date.parse(silentSince)+60*DAY)days=90;
      let due=now+days*DAY;
      if(input.date){
        if(typeof input.date!=="string"||!/^\d{4}-\d\d-\d\d$/.test(input.date))fail("下次跟进日期无效。");
        due=Date.parse(input.date+"T09:00:00+08:00");
        if(!Number.isFinite(due)||date(due)!==input.date||input.date<=date(now))fail("下次跟进请选择明天或之后的日期。");
      }
      nextAt=iso(due);
    }else if(input.date)fail("该结果不需要下次跟进日期。");
  }
  const note={id:randomUUID(),createdAt:at,authorName:user.name||user.username||user.id,
    authorId:user.id,text,result:code,label:result[0],reason,nextAt};
  if(code==="won")Object.assign(note,{units:input.units,order:purchases.at(-1).order});
  const kind=review?"requestInvalid":duplicateOf?"merge":result[1]==="lost"?"lost":code;
  const event={kind,at,owner:l.assignedTo,actor:user.id,noteId:note.id,version:l.assignmentVersion};
  const events=[...(previous.events||[]),event];
  const followup={assignedAt:previous.assignedAt||null,nextAt,invalid:code==="invalid",streak,silentSince,
    customDate:!!input.date,events,deals:purchases,priority:keyDealer,review,duplicateOf};
  if(code==="restore"){
    if(purchases.length)followup.nextAt=iso(now+(keyDealer?14:30)*DAY);
    else followup.startedAt=reachable(l)?at:null;
  }
  return {...l,status:result[1],updatedAt:at,notes:[...(l.notes||[]),note],note:text,followup,
    lastFollowUpAt:["restore","reject","approve"].includes(code)?l.lastFollowUpAt:at};
}
function describe(l,now=Date.now()){
  const sales=deals(l), t=task(l,now);
  const known=sales.filter(d=>Number.isInteger(d.units));
  return {followupVersion:version(l),task:t,followupStreak:l.followup?.streak||0,
    reviewReason:l.followup?.review?.reason,duplicateOf:l.followup?.duplicateOf,priority:priority(l),
    dormant:dormant(l,now),silentSince:l.followup?.silentSince,
    dealCount:sales.length,dealUnits:known.reduce((sum,d)=>sum+d.units,0),unknownUnits:sales.length-known.length,
    lastDealAt:sales.at(-1)?.at,nextFollowUpAt:t?.days!==undefined?iso(t.due):null,assignedAt:l.followup?.assignedAt||null};
}
module.exports={reachable,MIN,DAY,dayStart,minute,date,elapsed,addWork,results,reasons,launch,eligible,stopped,
  reset,contactChange,version,complete,task,counts,select,describe,options,merged,duplicateReason,portfolio,contactPaused};
