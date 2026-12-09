const { ADMIN_USER, createSessionCookie, json, safeEqual } = require("./admin-session");

const parseBody = (event) => {
  const raw = event.body || "";
  const contentType = event.headers?.["content-type"] || event.headers?.["Content-Type"] || "";
  if (!raw) return {};
  if (contentType.includes("application/json") || raw.trim().startsWith("{") || raw.trim().startsWith("[")) return JSON.parse(raw);
  const params = new URLSearchParams(raw);
  return Object.fromEntries(params.entries());
};

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return json(405, { ok: false, success: false, message: "Method not allowed" });
  }

  const configuredPassword = process.env.ZHONGGU_ADMIN_PASSWORD;
  if (!configuredPassword) {
    return json(500, { ok: false, success: false, message: "ZHONGGU_ADMIN_PASSWORD is not configured" });
  }

  let body;
  try { body = parseBody(event); } catch { return json(400, {success:false,message:"请求格式错误"}); }
  const username = String(body?.username || "").trim().slice(0, 64);
  const password = String(body?.password || "");
  const security = require("../lib/crm-audit");
  const { directory, authenticate, publicUser } = require("../lib/employees");
  try {
    const store = await security.auditStore(event);
    const source = security.client(event);
    const keys = security.loginKeys(username,source.ip);
    const until = await security.blockedUntil(store, keys);
    if (until > Date.now()) {
      return json(429,{success:false,message:"尝试过于频繁，请稍后再试"}, {"Retry-After":String(Math.ceil((until-Date.now())/1000))});
    }
    let employee;
    const root = username === "admin" && safeEqual(password,configuredPassword);
    if (!root && username && username.toLowerCase() !== "admin" && password && password.length <= 256) {
      employee = await authenticate(await directory(event),username,password);
    }
    if (!root && !employee) {
      await security.failure(store,keys,Date.now());
      await security.record(store,{username}, "登录失败","",source);
      return json(401,{success:false,message:"用户名或密码错误"});
    }
    const user = root ? {...ADMIN_USER,id:"admin_chen"} : publicUser(employee);
    const newIp = await security.success(store,keys,username,source.ip);
    await security.record(store,user,"登录成功","",{...source,newIp});
    return json(200,{ok:true,success:true,user},{"Set-Cookie":createSessionCookie(employee)});
  } catch {
    return json(503,{success:false,message:"登录服务暂时不可用，请稍后再试"});
  }
};
