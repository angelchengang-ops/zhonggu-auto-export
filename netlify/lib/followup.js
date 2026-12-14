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
  invalid:["联系方式无效","waiting"],
  won:["已成交","won"], lost:["已失效","lost"], closed:["已关闭","closed"]
};
const reasons=["无采购需求","预算不符","已向其他供应商采购","无法联系","重复或无效询盘","其他"];
const stopped=l=>["won","lost","closed"].includes(l.status);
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
  const f={assignedAt:kind==="resolved"?l.followup?.assignedAt||null:at,startedAt:reachable(l)?at:null,events:[...(l.followup?.events||[]),
    {kind,at,owner:l.assignedTo,version:l.assignmentVersion}]};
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
  const legacy=!f && Number.isFinite(start)?start+7*DAY:null;
  if(!f && (!legacy || now<legacy))return {bucket:"history",due:legacy};
  if(!reachable(l)||f?.invalid)return {bucket:"verify",due:null};
  if(f?.startedAt && !f.nextAt){
    const t=Date.parse(f.startedAt), age=elapsed(t,now);
    return {bucket:age>=30?"overdue":"new",first:true,due:addWork(t,30),age,
      stage:milestones.filter(m=>m<=age).at(-1)||0};
  }
  const due=f?.nextAt?Date.parse(f.nextAt):legacy;
  if(!Number.isFinite(due))return {bucket:"verify",due:null};
  const days=Math.floor((dayStart(now)-dayStart(due))/DAY);
  // The entire agreed calendar day belongs to today's list.
  return {bucket:days>0 || (!f && now>=due)?"overdue":days===0?"today":days===-1?"tomorrow":"later",
    due,days,legacy:!f};
}
const groups=["overdue","new","today","tomorrow","verify","history"];
function matches(t,key){
  return Boolean(t && (key==="tasks"?groups.includes(t.bucket)&&t.bucket!=="tomorrow":
    groups.includes(key) && t.bucket===key));
}
function select(items,key,now=Date.now()){
  if(!key)return items;
  const start=launch();
  return items.map(l=>({l,t:task(l,now,start)})).filter(x=>matches(x.t,key))
    .sort((a,b)=>(a.t.due??Infinity)-(b.t.due??Infinity)||a.l.id.localeCompare(b.l.id))
    .map(({l,t})=>({...l,task:t}));
}
function counts(items,now=Date.now(),start=launch()){
  const result=Object.fromEntries(groups.map(k=>[k,0]));
  for(const l of items){
    const t=task(l,now,start);
    if(t && groups.includes(t.bucket))result[t.bucket]++;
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
  let result, nextAt=null, streak=0, reason="";
  if(stopped(l)){
    if(code!=="restore"||user.role!=="admin")fail("仅管理员可以恢复已结束的客户。",403);
    result=["恢复跟进",l.assignedTo?"assigned":"new"];
  }else{
    if(typeof code!=="string"||!Object.hasOwn(results,code))fail("请选择跟进结果。");
    result=results[code];
    if(code==="lost"){
      if(!reasons.includes(input.reason))fail("请选择失效原因。");
      reason=input.reason;
    }
    if(result[2]){
      if(!l.assignedTo)fail("请先分配负责人。");
      if(!reachable(l))fail("请先核实联系方式，或选择联系方式无效。");
      streak=code==="silent"?(l.followup?.streak||0)+1:0;
      const days=streak?[1,3,7,15,30][Math.min(streak-1,4)]:result[2];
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
  const event={kind:code,at,owner:l.assignedTo,actor:user.id,noteId:note.id,version:l.assignmentVersion};
  const events=[...(l.followup?.events||[]),event];
  const followup=code==="restore"?{assignedAt:l.followup?.assignedAt||null,startedAt:reachable(l)?at:null,events}:
    {assignedAt:l.followup?.assignedAt||null,nextAt,invalid:code==="invalid",streak,events};
  return {...l,status:result[1],updatedAt:at,notes:[...l.notes,note],note:text,followup,
    lastFollowUpAt:code==="restore"?l.lastFollowUpAt:at};
}
function describe(l,now=Date.now()){
  return {followupVersion:version(l),task:task(l,now),followupStreak:l.followup?.streak||0,
    nextFollowUpAt:l.followup?.nextAt||null,assignedAt:l.followup?.assignedAt||null};
}
module.exports={MIN,DAY,dayStart,minute,date,elapsed,addWork,results,reasons,launch,eligible,stopped,
  reset,contactChange,version,complete,task,counts,select,describe};
