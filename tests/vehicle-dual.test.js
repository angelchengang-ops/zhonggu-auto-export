const test=require("node:test");
const assert=require("node:assert/strict");
const {run}=require("../netlify/lib/vehicle-dual");
const {validateCopy}=require("../netlify/lib/vehicle-intake");
const ai=require("../netlify/lib/vehicle-ai");
const employees=require("../netlify/lib/employees");
const facts={...ai.sample,contact:"secret",offer:9500,port:"secret",stock:"ready",url:"secret"};
const copy={brand:"Geely Galaxy",model:"Xingyuan",trim:"410km Zizai",title:"Geely Xingyuan 2026 410km Zizai",caption:"410km",description:"Battery electric Zizai",seo:"Specifications",specs:"Electric",es:"Eléctrico Zizai",fr:"Électrique Zizai",ar:"كهربائي Zizai",ru:"Электромобиль Zizai"};
const ok='{"approved":true,"issues":[]}';
function setup(t){
 let record=null,counter=0;const calls=[];
 const store={getWithMetadata:async()=>structuredClone(record),
   setJSON:async(k,v,opt)=>{
     if(opt.onlyIfNew?!!record:opt.onlyIfMatch!==record?.etag)return {modified:false};
     record={data:structuredClone(v),etag:String(++counter)};return {modified:true};
   }};
 t.mock.method(employees,"directory",async()=>store);
 const config={calls,offline:false,reply:ok,copy};
 const call=async(lane,f,c)=>{
   assert.deepEqual(f,ai.sample);
   calls.push(lane+(c?"/check":"/write"));
   if(lane==="office"&&config.offline)throw Error("offline");
   if(c)assert.deepEqual(c,copy);
   return c?config.reply:JSON.stringify(config.copy);
 };
 const step=(action,b={})=>run({},{action,confirmed:true,facts,...b},validateCopy,call);
 const testLane=async backup=>{
   const r=await step("testAI",{backup});
   assert.equal(r.state,"review");assert(!r.copy);
   const res=await step("testAI",{ticket:r.ticket});
   assert.equal(res.state,"ready");assert(!res.copy);
 };
 return Object.assign(config,{step,testLane,get:()=>record.data});
}
test("two independent steps, one use, no unreviewed result, cannot change facts on review",async t=>{
 const a=setup(t);
 await assert.rejects(a.step("generate",{confirmed:false}),{status:423});
 assert.equal((await a.step("generate")).state,"untested");
 await a.testLane(false);
 const r=await a.step("generate",{backup:true});
 assert.equal(r.state,"review");assert(!r.copy);
 assert.equal((await a.step("testAI",{ticket:r.ticket})).state,"expired");
 const review=()=>a.step("generate",{ticket:r.ticket,copy:{title:"tamper"},facts:{price:1},approved:true});
 const res=await Promise.all([review(),review()]);
 assert.equal(res.filter(v=>v.enabled).length,1);
 assert.deepEqual(res.find(v=>v.enabled).copy,copy);
 assert.equal((await review()).state,"expired");
 assert.deepEqual(Object.keys(a.get()),["ready"]);
 assert.deepEqual(a.calls,["office/write","office/check","office/write","office/check"]);
});
test("fallback only after both tests, never on an explicit veto or unsafe text",async t=>{
 const a=setup(t);
 await a.testLane(false);a.offline=true;
 assert.equal((await a.step("generate")).state,"unavailable");
 await a.testLane(true);
 const first=await a.step("generate");
 assert.equal(first.state,"fallback");
 const next=await a.step("generate",{ticket:first.ticket});
 assert.equal(next.state,"review");
 const last=await a.step("generate",{ticket:next.ticket});
 assert.equal(last.state,"reviewed");assert.deepEqual(last.models,["GPT-5.4 mini","Gemini 3.8 Flash"]);
 a.offline=false;
 for(const v of ['{"approved":false,"issues":["阿语译错"]}','{"approved":"true","issues":[]}',"broken",'{"approved":true,"issues":["wrong"]}']){
   a.reply=v;
   const r=await a.step("generate");
   const res=await a.step("generate",{ticket:r.ticket});
   assert.equal(res.state,v.includes("译错")?"rejected":"invalid");
   assert(!res.copy&&!res.ticket);
 }
 for(const caption of ["510 km","410 kWh","In stock","Zizai Autopilot"]){
   a.copy={...copy,caption};assert.equal((await a.step("generate")).state,"invalid");
 }
 assert.equal(a.calls.filter(s=>s.startsWith("backup")).length,4);
});
test("Netlify Gemini reviewer is pinned and receives public facts plus the candidate only",async()=>{
 const url="https://zhongguauto.com/.netlify/ai";
 const env={GOOGLE_GEMINI_BASE_URL:url,GEMINI_API_KEY:"isolated",NETLIFY_AI_GATEWAY_URL:url};
 let calls=0;
 const send=async(u,o)=>{
   calls++;assert.equal(u,url+"/v1beta/models/gemini-3.8-flash:generateContent");
   assert.equal(o.headers["x-goog-api-key"],"isolated");assert.equal(o.redirect,"error");
   const config=JSON.parse(o.body).generationConfig;
   assert.deepEqual(config.responseSchema.required,["approved","issues"]);assert.equal(config.thinkingConfig.thinkingLevel,"LOW");
   assert(!/secret|9500/.test(o.body));assert(o.body.includes("candidate"));
   return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:ok}]}}]});
 };
 assert.equal(await ai.fallback(env,ai.filterFacts(facts),copy,send),ok);
 await assert.rejects(ai.fallback({...env,GOOGLE_GEMINI_BASE_URL:url+".example"},facts,copy,send));
 assert.equal(calls,1);
 for(const trim of ["客户张三","FOB 9500","9500美元","13900001234","车架号123","me@example.org"])
   assert.throws(()=>ai.filterFacts({...facts,trim}));
});

test("Arabic digits are compared by value before independent review; bad values and unsupported features remain blocked",()=>{
 const parse=ar=>ai.validated(ai.filterFacts(facts),JSON.stringify({...copy,ar}),validateCopy);
 assert.equal(parse("Zizai سيارة كهربائية ٢٠٢٦ ۴۱۰ km").ar,"Zizai سيارة كهربائية 2026 410 km");
 for(const bad of ["Zizai سيارة ٥١٠ km","Zizai سيارة ٤١٠ kWh","Zizai سيارة ذاتية القيادة ٤١٠ km","Zizai سيارة ١٣٩٠٠٠٠١٢٣٤","سيارة ٤١٠ km"])
   assert.throws(()=>parse(bad),{status:423});
});
test("diagnostics identify the step and never include raw output",async t=>{
 const a=setup(t);await a.testLane(false);
 a.copy={...copy,ar:"سيارة Zizai 510 km private"};
 const draft=await a.step("generate");
 assert.match(draft.issues[0],/Gemini.*生成阶段.*阿语.*单位/);
 assert(!JSON.stringify(draft).includes("private"));
 a.copy=copy;a.reply="private invalid text";
 const r=await a.step("generate");
 const checked=await a.step("generate",{ticket:r.ticket});
 assert.match(checked.issues[0],/DeepSeek.*复核阶段.*JSON/);
 assert(!JSON.stringify(checked).includes("private"));
 assert(!checked.copy&&!checked.ticket);
});

test("OpenAI requires native scripts in both language fields and the server still checks the result",async()=>{
 const url="https://zhongguauto.com/.netlify/ai";
 const env={OPENAI_API_KEY:"mock",OPENAI_BASE_URL:url,NETLIFY_AI_GATEWAY_URL:url};
 const f=ai.filterFacts(facts);
 const languages={ru:"Автомобиль Geely Galaxy Xingyuan 410km Zizai 2026 года имеет запас хода 410 km.",
   ar:"سيارة Geely Galaxy Xingyuan 410km Zizai موديل 2026 كهربائية بالكامل."};
 const data=await ai.fallback(env,f,null,async(u,opts)=>{
   const body=JSON.parse(opts.body);
   const {properties}=body.response_format.json_schema.schema;
   for(const [key,value] of Object.entries(languages)){
     const re=new RegExp(properties[key].pattern,"u");
     assert.match(value,re);assert.doesNotMatch(copy.title,re);
     assert.match(properties[key].description,key==="ru"?/кириллицей/:/العربية/);
   }
   return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({...copy,...languages})}}]});
 });
 assert.deepEqual(ai.validated(f,data,validateCopy),{...copy,...languages});
 for(const [field,reason] of [["ru",/俄语介绍/],["ar",/阿语介绍/]]){
   assert.throws(()=>ai.validated(f,JSON.stringify({...copy,[field]:copy.title}),validateCopy),reason);
 }
});

test("backup writer consumes exact glossary entries and excludes untranslated source text from every field",async()=>{
 const url="https://zhongguauto.com/.netlify/ai";
 const env={OPENAI_API_KEY:"mock",OPENAI_BASE_URL:url,NETLIFY_AI_GATEWAY_URL:url};
 const f=ai.filterFacts({...facts,body:"两厢车",transmission:"自动"});
 const result={...copy,ru:"Автомобиль Geely Galaxy Xingyuan 410km Zizai 2026 года с запасом хода 410 km.",
   ar:"سيارة Geely Galaxy Xingyuan 410km Zizai موديل 2026 كهربائية."};
 await ai.fallback(env,f,null,async(u,opts)=>{
   const body=JSON.parse(opts.body);
   const input=JSON.parse(body.messages[1].content);
   assert.deepEqual(input,{brand:"Geely Galaxy",model:"Xingyuan",year:"2026",trim:"410km Zizai Edition",energy:"Battery electric",range:"410 km",transmission:"Automatic",body:"两厢车"});
   assert.doesNotMatch(body.messages[0].content,/吉利银河|星愿/);
   const props=body.response_format.json_schema.schema.properties;
   for(const [k,property] of Object.entries(props)){
     const matches=v=>property.enum?property.enum.includes(v):new RegExp(property.pattern,"u").test(v);
     assert(matches(result[k]),k);assert(!matches(result[k]+"原文"),k);
     if(["title","trim","fr","es","ar","ru","description"].includes(k))assert(!matches(result[k].replace("Zizai","")),k);
   }
   return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(result)}}]});
 });
 assert.equal(ai.requestFor(f,result).input.facts.model,"星愿");
 assert.equal(ai.requestFor(f,result).input.facts.energy,"纯电动");
 assert.throws(()=>ai.validated(f,JSON.stringify({...result,specs:"Energy: 纯电动"}),validateCopy),/规格含有未翻译的中文/);
});
