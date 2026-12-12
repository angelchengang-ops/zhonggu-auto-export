const {createHmac} = require("node:crypto");
const {isDeepStrictEqual} = require("node:util");
const {setTimeout: delay} = require("node:timers/promises");

async function mode() {
  let value = process.env.CRM_STORAGE_MODE || "blobs";
  if (value === "controlled") {
    const store = await require("../functions/crm-store").getBlobStore();
    if (!store) throw new Error("CRM cutover state unavailable");
    const state = await store.get("pg-cutover/state", {type:"json", consistency:"strong"});
    if (!state) throw new Error("Initialize CRM cutover state before enabling the release");
    value = state.mode;
  }
  if (!["blobs", "drain", "postgres"].includes(value)) throw new Error("Unknown CRM storage mode");
  return value;
}

async function rpc(request) {
  const url = new URL(process.env.CRM_STORAGE_URL);
  const secret = process.env.CRM_STORAGE_KEY || "";
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/crm-storage/v1" || url.search || url.hash || secret.length < 32) {
    throw new Error("CRM storage connection is not configured");
  }
  const body = JSON.stringify(request);
  const stamp = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", secret).update(stamp + ".").update(body).digest("hex");
  const response = await fetch(url, {method:"POST", redirect:"error", signal:AbortSignal.timeout(12000),
    headers:{"Content-Type":"application/json", "X-CRM-Time":stamp, "X-CRM-Signature":sig}, body});
  if (!response.ok) throw Object.assign(new Error("CRM 数据库暂时无法完成请求"), {statusCode:response.status===409?409:503, gatewayStatus:response.status});
  return response.json();
}

async function mutateRows(transform, scope, send = rpc) {
  for (let attempt=0; attempt<16; attempt++) {
    const {items, version} = await send({op:"snapshot", scope});
    const before = new Map(items.map(item=>[item.id, structuredClone(item)]));
    const result = await transform(items);
    if (!result.items) return result.value;
    const records = result.items.filter(item=>!isDeepStrictEqual(before.get(item.id), item));
    if (!records.length || (await send({op:"commit", scope, version, records})).modified) {
      return result.includeStorage ? {...result.value, storage:"postgres"} : result.value;
    }
    await delay(Math.min(100, (attempt+1)*6) + Math.floor(Math.random()*10));
  }
  throw Object.assign(new Error("客户资料正在更新，请重试。"), {statusCode:503});
}

module.exports = {mode, rpc, mutateRows};
