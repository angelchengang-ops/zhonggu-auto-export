// Netlify injects the model gateway into the Request/Response runtime only
// on this site. Keep catalog writes and the CRM out of this handler.
import auth from "./admin-session.js";
import sync from "../lib/vehicle-sync.js";
import intakeModule from "../lib/vehicle-intake.js";
import ai from "../lib/vehicle-ai.js";
import compiled from "../vehicle/production.cjs";
const reply=(status,value)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
export default async function vehicleCopy(req){
  // Temporary preview, never call a provider or show actual values.
  if(compiled===false&&req.method==="GET"){
    const e=process.env;
    let o,g;
    try{o=new URL(e.OPENAI_BASE_URL)}catch{}
    try{g=new URL(e.NETLIFY_AI_GATEWAY_URL)}catch{}
    const pathClass=u=>u?.pathname.split("/").map(s=>["",".netlify","ai","ai-gateway","gateway","openai","providers","provider","v1","api","proxy","models","openai-compatible","ai_gateway","v2"].includes(s)?s:"*").join("/");
    const productionShape=o&&g&&!!ai.config({OPENAI_API_KEY:"mock",OPENAI_BASE_URL:"https://zhongguauto.com"+o.pathname,NETLIFY_AI_GATEWAY_URL:"https://zhongguauto.com"+g.pathname});
    return reply(200,{productionShape,baseClass:pathClass(o),gatewayClass:pathClass(g),own:o?.origin===new URL(req.url).origin,reserved:o?.pathname?.startsWith("/.netlify/"),
      openai:/\/openai\/?$/.test(o?.pathname||""),matchesGateway:!!g&&o?.pathname===g.pathname.replace(/\/$/,"")+"/openai",
      standard:!!o&&/^\/\.netlify\/(?:ai|ai-gateway)\/openai\/?$/.test(o.pathname),
      valid:!!ai.config(e),platform:!!e.NETLIFY_AI_GATEWAY_KEY,provider:!!e.OPENAI_API_KEY,
      global:!!globalThis.Netlify?.env?.get?.("OPENAI_BASE_URL"),globalKey:!!globalThis.Netlify?.env?.get?.("OPENAI_API_KEY"),
      same:!!o&&o.origin===g?.origin,secure:o?.protocol==="https:",base:!!o,approved:/\.netlify\.(app|com)$/i.test(o?.hostname||""),
      auth:!!o?.username||!!o?.password,query:!!o?.search,port:!!o?.port,hash:!!o?.hash,
      canonical:!!o&&/\/v1\/?$/.test(o.pathname),gateway:!!g,gwRoot:g?.pathname==="/",gwV1:!!g&&/\/v1\/?$/.test(g.pathname)});
  }
  if(!sync.enabled())return reply(404,{error:"本环境未开放 AI"});
  if(req.method!=="POST")return reply(405,{error:"仅支持 POST"});
  if(req.headers.get("origin")!=="https://zhongguauto.com"||
    req.headers.get("x-vehicle-admin")!=="1"||
    !/^application\/json(?:;|$)/i.test(req.headers.get("content-type")||""))
    return reply(403,{error:"来源不正确"});
  const event={headers:{cookie:req.headers.get("cookie")||""}};
  try{
    const user=await auth.requireStaffAdmin(event);
    if(user.statusCode===401)return reply(401,{error:"请重新登录"});
    if(user.statusCode||user.id!=="admin_chen"||user.role!=="admin")return reply(403,{error:"仅限管理员"});
    const raw=await req.text();
    if(Buffer.byteLength(raw)>8192)return reply(400,{error:"参数过长"});
    let body;
    try{body=JSON.parse(raw)}catch{}
    if(!["testAI","generate"].includes(body?.action))return reply(400,{error:"操作不受支持"});
    return reply(200,await intakeModule.intake(event,body,user.id));
  }catch(e){
    if([400,423].includes(e.status))return reply(400,{error:"请核对车型、年款、配置，移除报价或联系方式。"});
    return reply(503,{error:"AI 暂时不可用，保留当前草稿。"});
  }
}
