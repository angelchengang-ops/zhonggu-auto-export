const crypto = require("crypto");

const COOKIE_NAME = "zg_admin_session";
const MAX_AGE_SECONDS = 60 * 60 * 12;
const ADMIN_USER = Object.freeze({ username: "admin", role: "admin", name: "\u9648\u521a" });

const json = (statusCode, body, headers = {}) => ({
  statusCode,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers
  },
  body: JSON.stringify(body)
});

const getHeader = (headers = {}, name) => {
  const target = String(name).toLowerCase();
  const key = Object.keys(headers || {}).find((item) => item.toLowerCase() === target);
  return key ? headers[key] : "";
};

const parseCookies = (header = "") => Object.fromEntries(
  String(header || "").split(";").map((part) => {
    const index = part.indexOf("=");
    if (index < 0) return [part.trim(), ""];
    return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())];
  }).filter(([key]) => key)
);

const sign = (payload, secret) => crypto.createHmac("sha256", secret).update(payload).digest("base64url");

const safeEqual = (left, right) => {
  const leftBuffer = Buffer.from(String(left || ""));
  const rightBuffer = Buffer.from(String(right || ""));
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
};

const createSessionToken = (user) => {
  const secret = process.env.ZHONGGU_ADMIN_PASSWORD || "";
  const expiresAt = Date.now() + MAX_AGE_SECONDS * 1000;
  const identity = user ? `staff:${user.id}:${user.version || "initial"}` : "admin";
  const payload = `${identity}.${expiresAt}`;
  return `${payload}.${sign(payload, secret)}`;
};

const createSessionCookie = (user) => `${COOKIE_NAME}=${encodeURIComponent(createSessionToken(user))}; Path=/; Max-Age=${MAX_AGE_SECONDS}; HttpOnly; SameSite=Lax; Secure`;
const clearSessionCookie = () => `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure`;

const authExpiredResponse = () => json(401, {
  ok: false,
  success: false,
  code: "CRM_AUTH_EXPIRED",
  message: "CRM authentication expired or is missing",
  reauthenticationRequired: true,
  writeAllowed: false,
  sessionMaxAgeSeconds: MAX_AGE_SECONDS
});

const verifySessionToken = (token = "") => {
  const secret = process.env.ZHONGGU_ADMIN_PASSWORD || "";
  if (!secret) return false;
  const parts = String(token || "").split(".");
  if (parts.length !== 3 || parts[0] !== "admin") return false;
  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  return safeEqual(sign(payload, secret), parts[2]);
};


const getAdminUser = (event = {}) => {
  const cookies = parseCookies(getHeader(event.headers, "cookie"));
  if (verifySessionToken(cookies[COOKIE_NAME])) return ADMIN_USER;
  return null;
};

const requireAdmin = (event = {}) => {
  const user = getAdminUser(event);
  return user || authExpiredResponse();
};

async function currentUser(event) {
  const root = getAdminUser(event);
  if (root) return { ...root, id: "admin_chen" };
  const token = parseCookies(getHeader(event.headers, "cookie"))[COOKIE_NAME] || "";
  const parts = token.split(".");
  const secret = process.env.ZHONGGU_ADMIN_PASSWORD;
  if (!secret || parts.length !== 3 || !parts[0].startsWith("staff:") || !/^\d+$/.test(parts[1]) || Number(parts[1]) <= Date.now()) return null;
  if (!safeEqual(sign(parts[0] + "." + parts[1], secret), parts[2])) return null;
  const [, id, version] = parts[0].split(":");
  const { directory, snapshot, publicUser } = require("../lib/employees");
  const { users } = await snapshot(await directory(event));
  const employee = users.find(u => u.id === id && u.active && (u.version || "initial") === version);
  return employee ? publicUser(employee) : null;
}
async function requireEmployee(event) {
  return await currentUser(event) || authExpiredResponse();
}
async function requireStaffAdmin(event) {
  const user = await requireEmployee(event);
  if (user.statusCode || user.role === "admin") return user;
  return json(403, { success: false, error: "需要管理员权限" });
}
const handler = async (event) => {
  const user = await currentUser(event);
  if (!user) return authExpiredResponse();
  return json(200, { ok: true, success: true, user });
};

module.exports = {
  ADMIN_USER,
  MAX_AGE_SECONDS,
  authExpiredResponse,
  clearSessionCookie,
  createSessionCookie,
  getAdminUser,
  json,
  requireAdmin,
  requireEmployee,
  requireStaffAdmin,
  safeEqual,
  handler
};
