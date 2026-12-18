const test=require("node:test");
const assert=require("node:assert/strict");
const ai=require("../netlify/lib/vehicle-ai");
const {validateCopy,intake}=require("../netlify/lib/vehicle-intake");
const employees=require("../netlify/lib/employees");
const media=require("../netlify/lib/vehicle-media");
const sync=require("../netlify/lib/vehicle-sync");
const photo=require("../netlify/functions/vehicle-photo").handler;
const dual=require("../netlify/lib/vehicle-dual");
async function checkBackup(action,facts,env,send){
 const invoke=async(lane,f,copy)=>{
   assert.equal(lane,"backup");
   return copy?'{"approved":true,"issues":[]}':ai.fallback(env,f,null,send);
 };
 const run=ticket=>dual.run({},{action,confirmed:true,backup:true,facts,ticket},validateCopy,invoke);
 const first=await run();
 return first.ticket?run(first.ticket):first;
}
function bucket(){
 const map=new Map();
 let rev=0;return {map,getWithMetadata:async k=>map.has(k)?{data:map.get(k),etag:String(rev)}:null,get:async k=>map.get(k)??null,getMetadata:async k=>map.has(k)?{}:null,
  async set(k,v,{onlyIfNew}){assert(onlyIfNew);if(map.has(k))return {modified:false};map.set(k,v);return {modified:true}},
  async setJSON(k,v,o){if(o.onlyIfNew?map.has(k):o.onlyIfMatch!==String(rev))return {modified:false};rev++;map.set(k,v);return {modified:true}}};
}
const user="admin_chen",env={OPENAI_API_KEY:"isolated",NETLIFY_AI_GATEWAY_URL:"https://zhongguauto.com/.netlify/ai",OPENAI_BASE_URL:"https://zhongguauto.com/.netlify/ai/"};
function stub(t,object,key,f){const old=object[key];object[key]=f;t.after(()=>{object[key]=old})}
test("two stores, no partial success, corrupted primary, protected readback and delist",async t=>{
 const [a,b]=[bucket(),bucket()];
 const stores={[media.names[0]]:a,[media.names[1]]:b};
 stub(t,employees,"directory",async(_,n)=>stores[n]);
 const upload={action:"uploadPhoto",bytes:"UklGRvwAAABXRUJQVlA4IPAAAADwGACdASpAAUABPlUqlEejoqIhICgAcAqJaW7hd2Ee3AAAE9gHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ycKAAP7/wGn//52thiCpf//2LOWwLEAAAAAAAAAAAAAAAAA=",rights:true};
 await assert.rejects(intake({},upload,"sales"));
 const orig=b.set;
 b.set=async()=>{throw Error("offline")};
 await assert.rejects(intake({},upload,user),{status:507});
 b.set=orig;
 const {path}=await intake({},upload,user);
 assert.deepEqual(await intake({},upload,user),{path});
 const hash=media.mediaPath.exec(path)[1];
 assert.equal(a.map.size,1);assert.deepEqual(a.map,b.map);assert(await media.verify({},hash));
 const auth=require("../netlify/functions/admin-session");
 const req={httpMethod:"GET",queryStringParameters:{key:hash+".webp"}};
 let who={statusCode:401},items=[];
 stub(t,auth,"requireStaffAdmin",async()=>who);
 stub(t,sync,"enabled",()=>true);
 stub(t,sync,"cached",async()=>({items}));
 assert.equal((await photo(req)).statusCode,404);
 who={id:user,role:"admin"};
 assert.equal((await photo(req)).body,upload.bytes);
 who={statusCode:401};
 items=[{listed:true,content:{photos:[path]}}];
 a.map.set(hash,Buffer.from("bad"));
 assert.equal((await photo(req)).body,upload.bytes);
 a.map.clear();assert(!await media.verify({},hash));
 assert.equal((await photo(req)).body,upload.bytes);
 items[0].listed=false;
 assert.equal((await photo(req)).statusCode,404);
 b.map.set(hash,Buffer.from("bad"));assert.equal(await media.load({},hash),null);
});
test("sample runs once, then explicit generation accepts vehicle fields only",async t=>{
 const ledger=bucket();stub(t,employees,"directory",async(_,n)=>{assert.equal(n,"zhonggu-vehicle-ai-status-v1");return ledger});
 const facts={brand:"吉利银河",model:"星愿",year:"2026",trim:"410km 自在版",price:"11100",customer:"private",stock:"ready"};
 const result={brand:"Geely Galaxy",model:"Xingyuan",trim:"410km Zizai",title:"Geely Xingyuan 2026 410km Zizai",caption:"410km",description:"Battery electric Zizai",seo:"Specifications",specs:"Electric",es:"Eléctrico Zizai",fr:"Électrique Zizai",ar:"كهربائي Zizai",ru:"Электромобиль Zizai"};
 let calls=0;
 const send=async(url,o)=>{calls++;assert.equal(url,"https://zhongguauto.com/.netlify/ai/v1/chat/completions");
   assert.equal(JSON.parse(JSON.parse(o.body).messages[1].content).trim,"410km Zizai Edition");
   assert.equal(JSON.parse(o.body).response_format.json_schema.strict,true);assert.equal(o.redirect,"error");assert(!/private|11100|ready/.test(o.body));return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(result)}}]})};
 const run=(action,e=env)=>checkBackup(action,facts,e,send);
 assert.equal((await run("generate",{})).enabled,false);
 assert.equal((await run("generate")).state,"untested");
 await assert.rejects(intake({},{action:"testAI"},"sales"));
 assert.equal(calls,0);
 const res=await Promise.all([run("testAI"),run("testAI")]);
 assert(res.some(x=>x.enabled));assert.equal(calls,1);
 assert.equal((await run("testAI")).enabled,true);assert.equal(calls,1);
 assert.deepEqual((await run("generate")).copy,result);assert.equal(calls,2);
 const original=result.ar;
 for(const ar of ["جيلي جالاكسي Xingyuan 2026 نسخة 410 كم ذاتية القيادة تعمل بالكهرباء النقية.","سيارة كهربائية","Zizai ذَاتِيَّة القِيَادَة","Zizai القيادة الذاتية","Zizai بدون سائق"]){
   result.ar=ar;assert.equal((await run("generate")).state,"invalid");
 }
 result.ar=original;
 for(const [k,claim] of Object.entries({es:"conducción autónoma",fr:"conduite autonome",ru:"автопилот",description:"self-driving",ar:"القيادة التلقائية"})){
   const value=result[k];result[k]=value+" "+claim;
   assert.equal((await run("generate")).state,"invalid",k);result[k]=value;
 }
 result.fr="en stock";assert.equal((await run("generate")).state,"invalid");
 assert.throws(()=>ai.filterFacts({...facts,trim:"sales@example.org"}));
 assert.equal(ai.config({...env,OPENAI_BASE_URL:"https://gateway.netlify.com.example.org"}),null);
});
test("an unsuccessful sample leaves templates usable without automatic retries",async t=>{
 const ledger=bucket();stub(t,employees,"directory",async()=>ledger);
 let calls=0;
 const run=()=>checkBackup("testAI",{},env,async()=>{calls++;return new Response(null,{status:429})});
 assert.equal((await run()).state,"limited");assert.equal((await run()).state,"attempted");assert.equal(calls,1);
});

test("vehicle copy runtime rejects previews, guests, other roles, wrong origins and catalog writes",async t=>{
 const handle=(await import("../netlify/functions/vehicle-copy.mjs")).default;
 const auth=require("../netlify/functions/admin-session");
 let enabled=false,who={statusCode:401};
 stub(t,sync,"enabled",()=>enabled);
 stub(t,auth,"requireStaffAdmin",async ev=>{assert.equal(ev.headers.cookie,"mock");return who});
 const mod=require("../netlify/lib/vehicle-intake");let calls=0;
 stub(t,mod,"intake",async(e,b,u)=>{assert.equal(u,user);calls++;return {enabled:true}});
 const request=(action,origin="https://zhongguauto.com")=>handle(new Request("https://zhongguauto.com/.netlify/functions/vehicle-copy",{
   method:"POST",headers:{"Content-Type":"application/json",Origin:origin,"X-Vehicle-Admin":"1",cookie:"mock"},body:JSON.stringify({action})}));
 assert.equal((await request("testAI")).status,404);enabled=true;
 assert.equal((await request("testAI")).status,401);
 who={id:"sales",role:"sales"};assert.equal((await request("testAI")).status,403);
 who={id:user,role:"admin"};
 assert.equal((await request("generate","https://example.org")).status,403);
 assert.equal((await request("approve")).status,400);
 await assert.rejects(sync.manage({httpMethod:"POST",body:'{"action":"generate"}'},who),{status:403});
 assert.equal(calls,0);
 for(const a of ["testAI","generate"]){
   const res=await request(a);
   assert.equal(res.status,200);assert.equal(res.headers.get("Cache-Control"),"private, no-store");
   assert.equal((await res.json()).enabled,true);
 }
 assert.equal(calls,2);
});

test("only the official origin and platform-managed AI path can receive the gateway token",()=>{
 const target=new URL(env.OPENAI_BASE_URL);
 const wrong=[
   "https://other.netlify.app","https://www.zhongguauto.com","https://zhongguauto.com.example.org",
   "https://user@zhongguauto.com","http://zhongguauto.com","https://zhongguauto.com:8001"
 ];
 for(const h of wrong){
   assert.equal(ai.config({...env,OPENAI_BASE_URL:h+target.pathname,
     NETLIFY_AI_GATEWAY_URL:h+new URL(env.NETLIFY_AI_GATEWAY_URL).pathname}),null);
 }
 for(const x of ["?query","#fragment","/../../functions/vehicle-copy","/other","/%2ftest"]){
   assert.equal(ai.config({...env,OPENAI_BASE_URL:env.OPENAI_BASE_URL+x}),null);
 }
 for(const x of ["","https://other.netlify.app/.netlify/ai","https://zhongguauto.com/.netlify/functions"]){
   assert.equal(ai.config({...env,NETLIFY_AI_GATEWAY_URL:x}),null);
 }
});

test("a trim cannot promise self-driving in sample or production copy",async t=>{
 let calls=0;
 const ledger=bucket();stub(t,employees,"directory",async()=>ledger);
 const result={brand:"Geely Galaxy",model:"Xingyuan",trim:"410km Zizai",title:"2026 Geely Xingyuan 410km Zizai",caption:"410km",description:"Zizai EV",seo:"Specifications",specs:"Electric",es:"Eléctrico Zizai",fr:"Électrique Zizai",ar:"Zizai ذاتية القيادة",ru:"Электромобиль Zizai"};
 const run=()=>checkBackup("testAI",{},env,async()=>{calls++;return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(result)}}]})});
 assert.equal((await run()).state,"invalid");
 assert.equal((await run()).state,"attempted");
 assert.equal(calls,1);
});
