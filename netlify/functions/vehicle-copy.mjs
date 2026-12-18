// Netlify injects the model gateway into the Request/Response runtime only
// on this site. Keep catalog writes and the CRM out of this handler.
import auth from "./admin-session.js";
import sync from "../lib/vehicle-sync.js";
import intakeModule from "../lib/vehicle-intake.js";
const reply=(status,value)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
export default async function vehicleCopy(req){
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
