const crypto = require("node:crypto");
const { promisify } = require("node:util");
const derive = promisify(crypto.scrypt);
const key = "employees-v1";
const defaults = [
  { id: "admin_chen", username: "admin", name: "Chen Gang", role: "admin", active: true, whatsapp: "", markets: ["All"] },
  { id: "sales_zheng", username: "zheng", name: "Zheng Guozhi", role: "sales", active: true, whatsapp: "", markets: ["Africa", "Used Cars"] }
];
function fail(statusCode, message) { throw Object.assign(new Error(message), { statusCode }); }
function publicUser({ id, username, name, role, active, whatsapp, markets, dingUserId }) {
  return { id, username, name, role, active, whatsapp, markets, dingUserId };
}
async function directory(event, name = "zhonggu-staff") {
  const { connectLambda, getStore } = await import("netlify-notification-blobs");
  if (event.blobs) connectLambda(event);
  const options = { name, consistency: "strong" };
  if (process.env.NETLIFY_SITE_ID && process.env.NETLIFY_AUTH_TOKEN) {
    options.siteID = process.env.NETLIFY_SITE_ID;
    options.token = process.env.NETLIFY_AUTH_TOKEN;
  }
  return getStore(options);
}
async function snapshot(store) {
  const record = await store.getWithMetadata(key, { type: "json", consistency: "strong" });
  return { users: record ? record.data : defaults, etag: record?.etag };
}
async function change(store, id, input, onSaved) {
  const { users, etag } = await snapshot(store);
  const previous = id ? users.find(u => u.id === id) : null;
  if (id && !previous) fail(404, "找不到该员工");
  const text = (v, max) => {
    if (typeof v !== "string" || v.length > max) fail(400, "字段格式或长度不正确");
    return v.trim();
  };
  const username = previous?.username ?? text(input.username, 64).toLowerCase();
  if (!previous && !/^[a-z0-9][a-z0-9._-]{1,63}$/.test(username)) fail(400, "用户名需为 2–64 位字母、数字、点、下划线或短横线");
  if (!previous && users.some(u => u.username.toLowerCase() === username)) fail(409, "用户名已存在");
  if (previous && input.username !== undefined && input.username !== username) fail(400, "用户名不能修改");
  const user = { ...previous, id: previous?.id || crypto.randomUUID(), username,
    name: text(input.name ?? previous?.name, 100), role: input.role ?? previous?.role ?? "sales",
    dingUserId: text(input.dingUserId ?? previous?.dingUserId ?? "", 128),
    whatsapp: text(input.whatsapp ?? previous?.whatsapp ?? "", 60),
    active: input.active ?? previous?.active ?? true, markets: input.markets ?? previous?.markets ?? [] };
  if (!user.name || !["sales","supervisor","admin"].includes(user.role) || typeof user.active !== "boolean" || !Array.isArray(user.markets) || user.markets.length > 50) fail(400, "请检查姓名、角色、市场和启用状态");
  if (user.dingUserId && (!/^[a-zA-Z0-9._-]+$/.test(user.dingUserId) || users.some(u=>u.id!==id && u.dingUserId===user.dingUserId) || (user.dingUserId==="manager2141" && username!=="admin"))) fail(400,"钉钉员工 UserID 格式错误或已经绑定");
  user.markets = [...new Set(user.markets.map(v => text(v, 100)).filter(Boolean))];
  if (username === "admin" && (!user.active || user.role !== "admin" || input.password)) fail(400, "主管理员的登录凭据、角色和启用状态由系统维护");
  if (!previous || input.password) {
    if (typeof input.password !== "string" || input.password.length < 10 || input.password.length > 256) fail(400, "密码长度须为 10–256 位");
    user.salt = crypto.randomBytes(16).toString("hex");
    user.hash = (await derive(input.password, user.salt, 64)).toString("hex");
  }
  if (!previous || input.password || previous.role !== user.role || previous.active !== user.active || (previous.dingUserId || "") !== user.dingUserId) user.version = crypto.randomUUID();
  const updated = previous ? users.map(u => u.id === id ? user : u) : [...users, user];
  const result = await store.setJSON(key, updated, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
  if (!result.modified) fail(409, "员工列表已被更新，请刷新后重试");
  if (onSaved) await onSaved(previous,publicUser(user));
  return publicUser(user);
}
async function authenticate(store, username, password) {
  const { users } = await snapshot(store);
  const user = users.find(u => u.username === username.toLowerCase());
  if (!user?.active || !user.hash || password.length > 256) return null;
  const supplied = await derive(password, user.salt, 64);
  return crypto.timingSafeEqual(supplied, Buffer.from(user.hash, "hex")) ? user : null;
}
module.exports = { directory, snapshot, change, publicUser, authenticate };
