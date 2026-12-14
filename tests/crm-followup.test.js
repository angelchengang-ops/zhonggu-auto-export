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
  for(const patch of [{status:"lost"},{status:"won"},{status:"closed"},{is_test:true},{sourceType:"whatsapp_click"},{assignedTo:""}]){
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
  const lost=save(l,"lost",at(12),{reason:"预算不符"});
  assert.equal(lost.notes[0].reason,"预算不符");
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
