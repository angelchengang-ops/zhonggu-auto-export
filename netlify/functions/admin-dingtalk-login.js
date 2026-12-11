const crypto = require("node:crypto");
const { json, createSessionCookie, safeEqual } = require("./admin-session");
const ding = require("../lib/dingtalk-inquiry");
const employees = require("../lib/employees");
const security = require("../lib/crm-audit");

const origin = "https://zhongguauto.com";
const stateCookie = "__Host-zg_ding_state";
const cookieOptions = "; Path=/; Secure; HttpOnly; SameSite=Lax";
const validInquiry = id => typeof id === "string" && /^[\w-]{1,128}$/.test(id);

function boundEmployee(users, member) {
  if (!member) return null;
  const matches = users.filter(user => {
    if (user.id === "admin_chen" && user.username === "admin") {
      return member === ding.recipient && (!user.dingUserId || user.dingUserId === member);
    }
    return user.dingUserId === member;
  });
  return matches.length === 1 && matches[0].active ? matches[0] : null;
}

exports.handler = async event => {
  const error = (status, message) => json(status, { ok:false, message });
  if (!process.env.ZHONGGU_ADMIN_PASSWORD) return error(503, "CRM 登录暂时不可用。");
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k,v]) => [k.toLowerCase(),v]));
  if (event.httpMethod === "GET") {
    const id = event.queryStringParameters?.inquiry;
    if (!validInquiry(id)) return error(400, "询盘链接无效。");
    const state = "crm-" + crypto.randomBytes(24).toString("hex");
    const target = new URL("https://login.dingtalk.com/oauth2/auth");
    target.search = new URLSearchParams({client_id:"dingvztg14glyl3pbnxw",response_type:"code",scope:"openid",
      redirect_uri:origin + "/admin/assigned.html",state,prompt:"consent"});
    return {statusCode:302, headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer",
      Location:target.href,"Set-Cookie":stateCookie+"="+state+":"+id+"; Max-Age=300"+cookieOptions},body:""};
  }
  if (event.httpMethod !== "POST") return error(405, "请求方式无效。");
  if (headers.origin !== origin || headers["content-type"]?.split(";")[0] !== "application/json") return error(403, "请从中谷官网重新打开询盘。");
  let input;
  try { input = event.body?.length <= 2048 && JSON.parse(event.body); } catch {}
  if (!input || typeof input.code !== "string" || !/^[!-~]{1,512}$/.test(input.code)) return error(400, "钉钉授权已取消或无效。");
  let id = input.inquiry;
  if (input.mode === "web") {
    const cookie = (headers.cookie || "").split(/;\s*/).find(value => value.startsWith(stateCookie+"="));
    const [state, savedId] = (cookie || "").slice(stateCookie.length+1).split(":");
    if (!/^crm-[a-f0-9]{48}$/.test(input.state || "") || !safeEqual(state,input.state)) return error(403, "钉钉授权已过期，请重新打开原卡片。");
    id = savedId;
  } else if (input.mode !== "native") return error(400, "授权方式无效。");
  if (!validInquiry(id)) return error(400, "询盘链接无效。");
  try {
    const member = input.mode === "web" ? await ding.identifyWebMember(input.code) : await ding.identifyMember(input.code);
    if (!member) return error(401, "钉钉未能验证身份。");
    const {users} = await employees.snapshot(await employees.directory(event));
    const user = boundEmployee(users,member);
    if (!user) return error(403, "该钉钉账号尚未绑定可用的 CRM 员工账号，请联系管理员。");
    const store = await security.auditStore(event);
    const source = security.client(event);
    if (await security.blockedUntil(store,security.loginKeys(user.username,source.ip)) > Date.now()) return error(429, "账号暂时锁定，请稍后再试。");
    await security.record(store,user,"钉钉登录成功",id,source);
    const response = json(200,{ok:true,inquiry:id});
    response.multiValueHeaders = {"Set-Cookie":[createSessionCookie(user)]};
    if (input.mode === "web") response.multiValueHeaders["Set-Cookie"].push(stateCookie+"=; Max-Age=0"+cookieOptions);
    return response;
  } catch {
    return error(503, "暂时无法核实钉钉身份，请稍后重试。");
  }
};
