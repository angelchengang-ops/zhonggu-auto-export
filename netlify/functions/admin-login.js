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

  try {
    const body = parseBody(event);
    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    if (username === "admin" && safeEqual(password, configuredPassword)) {
      return json(200, { ok: true, success: true, user: ADMIN_USER }, { "Set-Cookie": createSessionCookie() });
    }

    if (username && username.toLowerCase() !== "admin" && password && password.length <= 256) {
      const { authenticate, directory, publicUser } = require("../lib/employees");
      let user;
      try { user = await authenticate(await directory(event), username, password); }
      catch { return json(503, { success: false, message: "员工账号服务暂时不可用" }); }
      if (user) return json(200, { ok: true, success: true, user: publicUser(user) }, { "Set-Cookie": createSessionCookie(user) });
    }
    return json(401, { ok: false, success: false, message: "\u7528\u6237\u540d\u6216\u5bc6\u7801\u9519\u8bef" });
  } catch {
    return json(401, { ok: false, success: false, message: "\u7528\u6237\u540d\u6216\u5bc6\u7801\u9519\u8bef" });
  }
};