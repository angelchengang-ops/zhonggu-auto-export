const test=require("node:test");
const assert=require("node:assert/strict");
const f=require("../netlify/lib/followup");
const reminders=require("../netlify/lib/followup-notices");
const sales={id:"fixture-a",role:"sales",active:true,name:"A",dingUserId:"ding-a"};
const other={...sales,id:"fixture-b",name:"B",dingUserId:"ding-b"};
const admin={id:"admin_chen",role:"admin",active:true,username:"admin",name:"Manager"};
const users=[sales,other,admin];
const at=(d,time="09:00")=>Date.parse("2026-12-"+d+"T"+time+":00+08:00");
const start=at(10);
const base={id:"QA-FU",assignedTo:sales.id,assignmentVersion:"v1",status:"assigned",notes:[],
  email:"fixture@example.invalid",source:"manual",name:"private-name"};
const initial=(t=at(11,"17:50"))=>f.reset(base,t);
const save=(l,code,t,extra={},actor=sales)=>f.complete(l,{result:code,version:f.version(l),note:"Customer update",...extra},actor,t);
const cardList=(items,t,staff=users)=>[...reminders.plan({items,users:staff},t,start).values()];

test("Friday night, weekends, 08:00 and 18:00 use the same Beijing work clock",()=>{
  const l=initial();
  for(const [d,time,age,stage] of [[11,"17:59",9,0],[11,"23:00",10,0],[12,"08:19",29,0],
      [12,"08:20",30,30],[12,"09:50",120,120],[12,"11:50",240,240],[12,"17:50",600,600]]){
    const t=f.task(l,at(d,time),start);
    assert.equal(t.age,age);assert.equal(t.stage,stage);assert.equal(t.due,at(12,"08:20"));
  }
  assert.equal(f.addWork(at(12,"23:00"),30),at(13,"08:30"));
  assert.equal(f.addWork(at(13,"08:00"),600),at(13,"18:00"));
  assert.equal(cardList([l],at(11,"23:00")).length,0);
});

test("history is derived, seven days without prior penalties, no test/click/terminal/unassigned tasks",()=>{
  const snapshot=JSON.stringify(base);
  assert.equal(f.task(base,start+7*f.DAY-1,start).bucket,"history");
  assert.equal(f.task(base,start+7*f.DAY,start).bucket,"overdue");
  assert.equal(JSON.stringify(base),snapshot);
  for(const patch of [{status:"lost"},{status:"closed"},{is_test:true},{sourceType:"whatsapp_click"},{assignedTo:""}]){
    const l={...initial(),...patch};
    assert.equal(f.task(l,at(20),start),null);
    assert.deepEqual(cardList([l],at(20)),[]);
  }
  const newer=initial(at(12,"14:00")), older=initial(at(11));
  assert.deepEqual(f.select([newer,older],"overdue",at(13)).map(l=>l.task.due),[at(11,"09:30"),at(12,"14:30")]);
  assert.equal(f.select([newer],"unknown",at(13)).length,0);
});

test("missing destination stays out of first-contact SLA until verified, email remains usable",()=>{
  const blocked={...base,email:"",whatsappReview:"pending"};
  const l=f.reset(blocked,start);
  assert.equal(f.task(l,at(12),start).bucket,"verify");
  assert.throws(()=>save(l,"quoted",at(12)));
  const fixed=f.contactChange(l,{...l,email:base.email},at(13));
  assert.equal(f.task(fixed,at(13),start).age,0);
  assert.equal(f.task(save(fixed,"invalid",at(13)),at(20),start).bucket,"verify");
  assert.equal(f.task(f.reset({...blocked,whatsappUsername:"demo"},start),start,start).bucket,"new");
});

test("no reply cadence, reset, explicit date and all default results",()=>{
  let l=initial(),now=at(12);
  for(const delay of [1,3,7,15,30,30]){
    l=save(l,"silent",now);
    assert.equal(Date.parse(l.followup.nextAt),now+delay*f.DAY);
    now+=delay*f.DAY;
  }
  const replied=save(l,"replied",now);
  assert.equal(save(replied,"silent",now).followup.streak,1);
  for(const [key,days] of Object.entries({replied:1,quoted:2,waiting:3,paused:7,long:30})){
    assert.equal(Date.parse(save(initial(),key,at(12)).followup.nextAt),at(12)+days*f.DAY);
  }
  const chosen=save(initial(),"quoted",at(12),{date:"2026-12-21"});
  assert.equal(f.task(chosen,at(20)).bucket,"tomorrow");
  assert.equal(f.task(chosen,at(21,"17:55")).bucket,"today");
  assert.equal(f.task(chosen,at(22)).days,1);
  for(const date of ["2026-12-12","2027-02-29","bad"])assert.throws(()=>save(initial(),"quoted",at(12),{date}));
});

test("result and explanation are mandatory, ownership, stale write and loss recovery are enforced",()=>{
  const l=initial();
  for(const patch of [{version:"old"},{result:""},{result:"constructor"},{note:"  "},{note:{}},{note:"a".repeat(2001)}])
    assert.throws(()=>save(l,"silent",at(12),patch));
  assert.throws(()=>save(l,"won",at(12),{},other));
  assert.throws(()=>save(l,"lost",at(12)));
  assert.throws(()=>save(l,"lost",at(12),{reason:"预算不符"}));
  const request=save(l,"lost",at(12),{reason:f.reasons[0]});
  assert.equal(request.notes[0].reason,f.reasons[0]);
  assert.equal(f.task(request,at(13)).bucket,"review");
  assert.equal(f.counts([request]).valid,1);
  assert.throws(()=>save(request,"approve",at(13)));
  assert.throws(()=>save(request,"replied",at(13)));
  const rejected=save(request,"reject",at(13),{},admin);
  assert.equal(f.task(rejected,at(14)).bucket,"today");
  const lost=save(request,"approve",at(12),{},admin);
  assert.equal(lost.notes[1].reason,f.reasons[0]);
  assert.equal(f.counts([lost]).invalid,1);
  assert.equal(f.task(lost,at(13)),null);
  assert.throws(()=>save(lost,"restore",at(13)));
  assert.equal(f.task(save(lost,"restore",at(13),{},admin),at(13)).age,0);
  assert.throws(()=>save(lost,"restore",at(13),{version:f.version(l)},admin));
});

test("DingTalk daily summaries, escalation and persistent overdue tasks",()=>{
  const l=save(initial(),"replied",at(12));
  const cards=(day,h)=>cardList([l],at(day,h));
  assert.equal(cards(12,"16:00").length,0);
  assert.equal(cards(13,"09:00").length,1);
  assert.match(cards(13,"16:00")[0].title,/未完成/);
  assert.equal(cards(14,"09:00").length,1);
  assert.match(cards(14,"09:00")[0].lines.join(""),/已逾期 1/);
  for(const [d,days] of [[16,3],[20,7]]){
    const special=cards(d,"09:00").filter(c=>c.link===l.id);
    assert.equal(special.length,2);
    assert.ok(special.every(c=>c.title.includes(String(days))));
    assert.ok(!JSON.stringify(special).includes(l.email));
  }
  const first=initial(at(13,"08:00"));
  assert.equal(cardList([first],at(13,"08:30")).length,1);
  assert.equal(cardList([first],at(13,"12:00")).filter(c=>c.link===l.id).length,2);
  assert.equal(cardList([first],at(13,"18:00")).length,2);
  assert.match(cards(13,"17:30").find(c=>c.title.includes("日报")).lines[0],/今日待办 1/);
  assert.equal(cardList([l],at(13),[other,admin]).length,0);
});

function memoryQueue(){
  const data=new Map();
  return {
    data,
    async getWithMetadata(k){return structuredClone(data.get(k));},
    async setJSON(k,value,condition){
      const last=data.get(k);
      if((last && condition.onlyIfNew)||(condition.onlyIfMatch && last?.etag!==condition.onlyIfMatch))return {modified:false};
      const etag=String(Number(last?.etag||0)+1);
      data.set(k,{etag,data:structuredClone(value)});
      return {modified:true,etag};
    },
    async delete(k){data.delete(k);},
    async *list({prefix}){yield {blobs:[...data.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))};}
  };
}
test("notification queue handles concurrent ticks, receipts, rejected retry and manager escalation",async()=>{
  const store=memoryQueue(), sent=[], receipts=[];
  let tick=at(12,"08:30"),reject=true;
  const data={items:[initial(at(12,"08:00"))],users};
  const send={getAccessToken:async()=>"fixture",notifyReminder:async card=>{
    sent.push(card);return reject?{rejected:true}:{taskId:sent.length};
  },deliveryResult:async(_,id,target)=>{receipts.push(target);return "delivered";}};
  const run=()=>reminders.dispatch({},start,()=>tick,async()=>data,send,store);
  await Promise.all([run(),run()]);
  assert.equal(sent.length,1);
  reject=false;tick+=5*f.MIN;await run();await run();
  assert.equal(sent.length,2);
  tick+=5*f.MIN;await run();
  assert.deepEqual(receipts,["ding-a"]);
  tick=at(12,"12:00");await run();await run();
  assert.equal(sent.filter(c=>c.link===base.id).length,4);
  assert.equal([...store.data.values()].some(v=>JSON.stringify(v).includes("private-name")),false);
});
test("queued notices recheck assignment, identity and completion before sending",async()=>{
  for(const scenario of ["change","done","disabled","rebind"]){
    const store=memoryQueue(),tick=at(12,"08:30");
    let reads=0,sent=0;
    const l=initial(at(12,"08:00"));
    const read=async()=>{
      if(!reads++)return {items:[l],users};
      if(scenario==="change")return {items:[{...l,assignedTo:other.id}],users};
      if(scenario==="done")return {items:[save(l,"quoted",tick)],users};
      return {items:[l],users:[admin,{...sales,...(scenario==="disabled"?{active:false}:{dingUserId:"different"})}]};
    };
    const send={getAccessToken:async()=>"fixture",notifyReminder:async()=>{sent++;return {taskId:1};}};
    await reminders.dispatch({},start,()=>tick,read,send,store);
    assert.equal(sent,0);
  }
});
test("real storage functions preserve history, reset only changed assignments and protect concurrent edits",async t=>{
  const crm=require("../netlify/functions/crm-store"),pg=require("../netlify/lib/crm-postgres");
  let rows=[],rev=0;
  const send=async q=>{
    if(q.op==="marked")return [];
    if(q.op==="getMeta")return {};
    if(q.op==="snapshot")return {items:structuredClone(rows),version:rev};
    if(q.op==="commit"){
      if(q.version!==rev)return {modified:false};
      rev++;rows=structuredClone(q.records);return {modified:true};
    }
    throw Error(q.op);
  };
  const mutate=pg.mutateRows;
  t.mock.method(pg,"mode",async()=>"postgres");
  t.mock.method(pg,"rpc",send);
  t.mock.method(pg,"mutateRows",(fn,scope)=>mutate(fn,scope,send));
  const id="QA-FU-ROW";
  const l=(await crm.createLead({...base,id,followup:{events:[],streak:99}},{},{kind:"manual"})).lead;
  assert.equal(l.followup.streak,undefined);
  const before=l.followup.assignedAt;
  const same=await crm.updateLead(id,{assignedTo:sales.id},admin);
  assert.equal(same.assignmentVersion,l.assignmentVersion);
  assert.equal(same.followup.assignedAt,before);
  const note=await crm.updateLead(id,{note:"memo only"},sales);
  assert.equal(note.lastFollowUpAt,undefined);
  assert.equal(f.task(note).first,true);
  const payload={version:f.version(note),note:"First quote",result:"quoted"};
  const writes=await Promise.allSettled([crm.recordFollowup(id,payload,sales),crm.recordFollowup(id,payload,sales)]);
  assert.equal(writes.filter(w=>w.status==="fulfilled").length,1);
  assert.equal(writes.find(w=>w.status==="rejected").reason.statusCode,409);
  const moved=await crm.updateLead(id,{assignedTo:other.id},admin);
  assert.notEqual(moved.assignmentVersion,note.assignmentVersion);
  assert.equal(f.task(moved).first,true);
  assert.equal(moved.notes.length,2);
  assert.ok(moved.lastFollowUpAt);
  assert.equal(await crm.recordFollowup(id,payload,sales),null);
  assert.equal(moved.followup.events.length,3);
});

test("daily work remains credited to the performer after the lead moves",()=>{
  const submitted=save(initial(at(12)), "quoted",at(12,"11:00"));
  const moved=f.reset({...submitted,assignedTo:other.id,assignmentVersion:"v2"},at(12,"12:00"));
  const day=reminders.groupDay([moved],at(12,"17:30"));
  assert.equal(day.get(sales.id).completed.size,1);
  assert.equal(day.get(sales.id).rows.length,0);
  assert.equal(day.get(other.id).completed.size,0);
  assert.equal(day.get(other.id).rows.length,1);
  assert.equal(day.get(other.id).assigned.size,1);
  assert.equal(require("../netlify/functions/admin-audit").awaitingFollowUp(moved),true);
  const report=cardList([moved],at(12,"17:30")).find(c=>c.title.includes("日报"));
  assert.match(report.lines.join(" "),/首联超时 1/);
});

test("late checklist repeats next morning, no duplicate escalation or PM nag after completion",async()=>{
  let l=save(initial(),"quoted",at(12));
  const store=memoryQueue(),sent=[];
  const send={getAccessToken:async()=>"fixture",notifyReminder:async card=>{sent.push(card);return {taskId:sent.length};},
    deliveryResult:async()=>"delivered"};
  const run=t=>reminders.dispatch({},start,()=>t,async()=>({items:[l],users}),send,store);
  await run(at(17));await run(at(17,"09:05"));await run(at(17,"16:00"));
  await run(at(18));await run(at(18,"09:05"));
  assert.equal(sent.filter(c=>c.title.includes("逾期 3")).length,2);
  assert.equal(sent.filter(c=>c.title.includes("今日跟进清单")).length,2);
  assert.equal(sent.filter(c=>c.title.includes("未完成")).length,1);
  l=save(l,"replied",at(18,"13:00"));
  await run(at(18,"16:00"));
  assert.equal(sent.filter(c=>c.title.includes("未完成")).length,1);
  await run(at(18,"17:30"));
  assert.equal(sent.filter(c=>c.title.includes("日报")).length,1);
});

test("mock transport targets only the bound employee and links to authenticated task view",async t=>{
  let payload;
  t.mock.method(global,"fetch",async(_,options)=>{
    payload=JSON.parse(options.body);return {ok:true,json:async()=>({errcode:0,task_id:42})};
  });
  const l=save(initial(),"replied",at(12));
  const card=cardList([l],at(13))[0];
  const {notifyReminder}=require("../netlify/lib/dingtalk-inquiry");
  assert.equal((await notifyReminder(card,"fixture")).taskId,42);
  assert.equal(payload.userid_list,sales.dingUserId);
  assert.equal(payload.to_all_user,false);
  assert.match(payload.msg.action_card.single_url,/assigned\.html\?inquiry=crm_tasks_due$/);
  for(const k of [base.email,base.name,"Customer update"])assert.ok(!JSON.stringify(payload).includes(k));
});

test("a failed recheck retries, an ambiguous network result never triggers a second send",async()=>{
  const store=memoryQueue(),data={items:[initial(at(12,"08:00"))],users};
  let reads=0,sends=0;
  const read=async()=>{if(++reads===2)throw Error("read failed");return data;};
  const send={getAccessToken:async()=>"fixture",notifyReminder:async()=>{sends++;throw Error("receipt unavailable");}};
  const run=t=>reminders.dispatch({},start,()=>t,read,send,store);
  await run(at(12,"08:30"));assert.equal(sends,0);
  await run(at(12,"08:35"));assert.equal(sends,1);
  await run(at(12,"08:55"));assert.equal(sends,1);
  assert.equal([...store.data.values()][0].data.state,"uncertain");
});

test("task pagination and statistics use the same scoped records and keep notes private",async t=>{
  const crm=require("../netlify/functions/crm-store");
  const pg=require("../netlify/lib/crm-postgres");
  const l=initial(Date.now()-2*f.DAY);
  const items=[l,{...l,id:"QA-older",followup:initial(Date.now()-4*f.DAY).followup},
    {...l,id:"QA-hidden",assignedTo:other.id},{...l,id:"QA-test",is_test:true},{...l,id:"QA-click",sourceType:"whatsapp_click"}];
  t.mock.method(pg,"mode",async()=>"postgres");
  t.mock.method(crm,"readLeads",async()=>({items}));
  const {pageOfInquiries}=require("../netlify/lib/inquiry-search");
  const query=new URLSearchParams({due:"overdue",leadType:"all"});
  const first=await pageOfInquiries(sales,query,1,1);
  assert.equal(first.total,2);assert.equal(first.items[0].id,"QA-older");
  assert.equal((await pageOfInquiries(sales,query,2,1)).items[0].id,l.id);
  assert.ok(!JSON.stringify(first).includes(l.email));
  const session=require("../netlify/functions/admin-session");
  let actor=sales;
  t.mock.method(session,"requireEmployee",async()=>actor);
  const path=require.resolve("../netlify/functions/admin-stats");
  const previous=require.cache[path];delete require.cache[path];
  t.after(()=>{delete require.cache[path];if(previous)require.cache[path]=previous;});
  const read=async()=>JSON.parse((await require(path).handler({httpMethod:"GET"})).body);
  const stats=await read();assert.equal(stats.taskCounts.overdue,first.total);
  assert.deepEqual(stats.tasksByOwner,{});
  actor=admin;
  const all=await read();
  assert.equal(all.taskCounts.overdue,3);assert.equal(all.tasksByOwner[other.id].overdue,1);
  query.set("assignedTo",other.id);
  assert.equal((await pageOfInquiries(admin,query,1,10)).total,1);
});

test("repeat purchases survive new requests, assignments, maintenance and older rows",()=>{
  const old={...base,status:"won",lastFollowUpAt:new Date(start).toISOString()};
  assert.equal(f.task(old,start,start).due,start+30*f.DAY);
  assert.equal(f.describe(old).unknownUnits,1);
  assert.throws(()=>save(initial(),"won",start,{units:0,order:"A"}));
  const won=save(initial(),"won",at(12),{units:3,order:"A"});
  assert.equal(f.task(won,at(12)).due,at(12)+30*f.DAY);
  assert.throws(()=>save(won,"won",at(13),{units:3,order:" a "}));
  const next=save(won,"quoted",at(13));
  const due=f.counts([next],at(15));
  assert.equal(due.maintenance,1);
  assert.equal(due.customersWon,1);
  assert.equal(due.valid,1);
  const repeat=save(next,"won",at(14),{units:5,order:"B"});
  const moved=f.reset({...repeat,assignedTo:other.id},at(15));
  assert.equal(f.describe(moved).dealCount,2);
  assert.equal(f.describe(moved).dealUnits,8);
  assert.equal(f.task(moved,at(15)).first,undefined);
  assert.equal(f.describe(won).dealCount,1);
  const dealer=save({...repeat,customerType:"汽车经销商"},"maintain",at(15),{priority:true});
  assert.equal(f.task(dealer,at(15)).due,at(15)+14*f.DAY);
});

test("five unanswered attempts and 60 days trigger 90 day maintenance without invalidation",()=>{
  let lead=initial();
  for(const d of [0,1,4,11,26])lead=save(lead,"silent",start+d*f.DAY);
  assert.equal(f.counts([lead],start+59*f.DAY).dormant,0);
  const now=start+60*f.DAY;
  assert.equal(f.counts([lead],now).dormant,1);
  assert.equal(f.counts([lead],now).valid,1);
  assert.equal(f.task(lead,now).due,start+116*f.DAY);
  assert.equal(f.task(save(lead,"silent",now),now).due,now+90*f.DAY);
  assert.equal(f.counts([save(lead,"replied",now)],now).dormant,0);
});

test("portfolio and manager report include overdue first contacts, exclude merged records, and deduplicate daily activity",()=>{
  const now=at(12,"17:30");
  const rows=Array.from({length:6},(_,i)=>({...initial(at(12)),id:"QA-"+i}));
  const checked=save(save(initial(),"quoted",at(12)),"quoted",at(12,"13:00"));
  const invalid=save({...initial(),id:"bad"},"lost",at(12),{reason:f.reasons[1]},admin);
  const merged=save({...initial(),id:"dup"},"lost",at(12),{reason:f.duplicateReason,duplicateOf:base.id},admin);
  const list=[...rows,checked,invalid,merged,{...base,id:"test",is_test:true},{...base,id:"click",source:"whatsapp_click"}];
  const metrics=f.counts(list,now,start);
  assert.equal(metrics.total,8);
  assert.equal(metrics.valid,7);
  assert.equal(metrics.invalid,1);
  assert.equal(metrics.firstPending,6);
  assert.equal(metrics.firstLate,6);
  assert.equal(metrics.repeatLate,0);
  for(const key of ["total","valid","invalid","firstPending","firstLate","repeatLate"])
    assert.equal(f.select(list,key,now).length,metrics[key]);
  const report=cardList(list,now).find(c=>c.title.includes("日报"));
  assert.match(report.lines[0],/总数 8 · 有效 7 · 无效 1/);
  assert.match(report.lines[0],/待首联 6（首联超时 6）/);
  assert.match(report.lines[0],/已跟进 1，报价 1/);
  assert.match(report.lines.at(-1),/全公司/);
  assert.doesNotMatch(JSON.stringify(report),/private-name|fixture@example/);
});

test("Beijing 13:10 and 16:00 checklists have independent daily deduplication and recheck remaining tasks",async()=>{
  const store=memoryQueue(),cards=[];
  const lead=initial(at(12,"13:04"));
  const data={items:[lead],users};
  const send={getAccessToken:async()=>"fake",notifyReminder:async card=>{cards.push(card);return {taskId:cards.length}},
    deliveryResult:async()=>"delivered"};
  const run=t=>reminders.dispatch({},start,()=>at(12,t),async()=>data,send,store);
  await run("13:09");
  assert.equal(cards.length,0);
  await Promise.all([run("13:10"),run("13:10")]);
  await run("13:15");
  assert.equal(cards.length,1);
  assert.match(cards[0].title,/午后跟进进度/);
  assert.equal(cards[0].target,sales.dingUserId);
  assert.match(cards[0].lines.join(" "),/剩余跟进 1（待首联 1/);
  const digests=(time,items=[lead])=>cardList(items,at(12,time)).filter(c=>c.link==="crm_tasks_due");
  assert.equal(digests("14:10").length,0);
  assert.equal(digests("15:59").length,0);
  await run("16:00");await run("16:05");
  const pm=cards.filter(c=>c.title.includes("未完成"));
  assert.equal(pm.length,1);
  assert.match(pm[0].lines[0],/首联超时 1/);
  assert.equal(digests("17:00").length,0);
  const done=save(lead,"replied",at(12,"13:07"));
  for(const time of ["13:10","16:00"]){
    assert.equal(digests(time,[done]).length,0);
    assert.equal(digests(time,[{...lead,is_test:true}]).length,0);
    assert.equal(digests(time,[{...lead,assignedTo:""}]).length,0);
    assert.equal(digests(time,[{...lead,assignedTo:other.id}])[0].target,other.dingUserId);
  }
  const history=digests("13:10",[base])[0];
  assert.match(history.lines.join(" "),/历史待梳理 1/);
  assert.equal(digests("17:30",[done])[0].target,require("../netlify/lib/dingtalk-inquiry").recipient);
});
