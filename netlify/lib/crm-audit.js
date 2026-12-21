const { createHash, randomUUID } = require("node:crypto");
const { isIP } = require("node:net");
const accounts = require("./employees");
const auditStore = event => accounts.directory(event, "zhonggu-crm-audit");
const hash = value => createHash("sha256").update(value).digest("hex");
const day = time => new Date(time + 8 * 3600000).toISOString().slice(0, 10);
const actor = user => ({ id: user.id || user.username, name: user.name || user.username, username: user.username });
function client(event) {
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k,v]) => [k.toLowerCase(),v]));
  const ip = headers["x-nf-client-connection-ip"] || "";
  const ua = headers["user-agent"] || "";
  const device = [/iPhone|iPad|Android|Windows|Macintosh|Linux/i, /Edg|Firefox|Chrome|Safari/i].map(re => ua.match(re)?.[0]).filter(Boolean).join(" / ");
  return { ip: isIP(ip) ? ip : "", device };
}
async function record(store, user, kind, target, detail = {}, receipt) {
  const now = receipt ? Date.parse(receipt.createdAt) : Date.now();
  const key = "events/" + day(now) + "/" + (9999999999999-now) + "-" + (receipt ? hash(JSON.stringify([target,user.id,receipt.requestId])) : randomUUID());
  if (detail.newIp) await store.setJSON("alerts/"+day(now)+"/"+hash(user.username+"/"+detail.ip), {time:now}, {onlyIfNew:true});
  await store.setJSON(key, { time: now, actor: actor(user), kind, target, ...detail }, { onlyIfNew: true });
}
async function audit(event, ...args) { return record(await auditStore(event), ...args); }
async function mutate(store, key, transform) {
  for (let i = 0; i < 16; i++) {
    const row = await store.getWithMetadata(key, {type:"json", consistency:"strong"});
    const updated = transform(row?.data || {});
    const saved = await store.setJSON(key, updated, row ? {onlyIfMatch:row.etag} : {onlyIfNew:true});
    if (saved.modified) return updated;
  }
  throw new Error("登录保护繁忙");
}
function loginKeys(username, ip) {
  return { account: "limits/account/" + hash(username.toLowerCase()), ip: ip ? "limits/ip/" + hash(ip) : null };
}
async function blockedUntil(store, keys) {
  const states = await Promise.all(Object.values(keys).filter(Boolean).map(key => store.get(key, {type:"json",consistency:"strong"})));
  return Math.max(0, ...states.map(s => s?.until || 0));
}
async function failure(store, keys, now) {
  if (keys.ip) await mutate(store, keys.ip, old => {
    const hits = (old.hits || []).filter(t => t > now - 600000).concat(now).slice(-10);
    return { hits, until: hits.length >= 10 ? now + 900000 : old.until || 0 };
  });
  await mutate(store, keys.account, old => {
    const count = old.last > now - 900000 ? (old.count || 0) + 1 : 1;
    return { count, last:now, until:count < 5 ? 0 : now + Math.min(300, 5 * 2 ** Math.min(count-5, 6)) * 1000 };
  });
}
async function success(store, keys, username, ip) {
  await mutate(store, keys.account, () => ({}));
  if (!ip) return false;
  return (await store.setJSON("seen/" + hash(username.toLowerCase() + "/" + ip), { first:Date.now() }, {onlyIfNew:true})).modified;
}
function summary(item) {
  const fields = ["id","name","sourceChannel","sourceEntry","sourceDetail","createdAt","updatedAt","status","assignedTo","assignedName","country","market","vehicle","interestedModel","quantity","quoteType","fobOrCif","destinationPort","source","sourceType","replyChannel","whatsappReview","is_test","test_id","test_type","lastFollowUpAt"];
  const result = Object.fromEntries(fields.filter(k => Object.hasOwn(item,k)).map(k => [k,item[k]]));
  if(item.task)result.task=item.task;
  if(item.followup?.review)result.contactPaused=true;
  if (item.whatsappReview === "pending") result.contactChannel = require("./whatsapp-username-url").whatsappUsernameUrl(item.whatsappUsername) ? "whatsapp" : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email || "") ? "email" : "";
  return result;
}
function changes(before, after) {
  const diff = {};
  for (const field of ["assignedTo","status","quantity","vehicle","interestedModel","quoteType","market","budget","destinationPort","fobOrCif","country","message","name","email","whatsapp","note"]) {
    if ((before[field] || "") === (after[field] || "")) continue;
    diff[field] = ["email","whatsapp","name","message","note"].includes(field) ? "已更新，详见询盘" : [before[field] || "",after[field] || ""];
  }
  return diff;
}
module.exports = {auditStore, audit, record, day, client, loginKeys, blockedUntil, failure, success, summary, changes};
