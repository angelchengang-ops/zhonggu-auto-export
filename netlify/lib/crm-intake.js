const {createHash} = require("node:crypto");
const {getBlobStore, createLead} = require("../functions/crm-store");
const {queueInquiry} = require("./dingtalk-outbox");
const {mode} = require("./crm-postgres");

function requestKey(lead) {
  const identity = lead.is_test ? ["test", lead.test_id] : lead.submissionId
    ? [lead.submissionId, lead.whatsapp, lead.whatsappUsername, lead.email.toLowerCase(), lead.name, lead.replyChannel,
       lead.whatsappReview === "pending" ? [lead.rawWhatsapp, lead.countryCode] : null]
    : ["lead", lead.id];
  return createHash("sha256").update(JSON.stringify(identity)).digest("hex");
}
const rawKey = key => "pg-intake/requests/" + key;
const pendingKey = key => "pg-intake/pending/" + key;
const strong = {type:"json", consistency:"strong"};

async function register(store, lead) {
  const key = requestKey(lead);
  const previous = await store.get(rawKey(key), strong);
  if (previous) return {key, lead:previous, duplicate:true};
  await store.setJSON(pendingKey(key), {created:Date.now()}, {onlyIfNew:true});
  const created = await store.setJSON(rawKey(key), lead, {onlyIfNew:true});
  if (typeof created?.modified !== "boolean") throw new Error("Failed to confirm intake persistence");
  const accepted = created.modified ? lead : await store.get(rawKey(key), strong);
  if (!accepted) throw new Error("Missing intake receipt");
  return {key, lead:accepted, duplicate:!created.modified};
}

async function forwardWebhook(lead) {
  const url = process.env.ZHONGGU_LEAD_WEBHOOK_URL;
  if (!url) return false;
  const headers = {"Content-Type":"application/json","Idempotency-Key":requestKey(lead)};
  if (process.env.ZHONGGU_LEAD_WEBHOOK_SECRET) headers["X-Zhonggu-Lead-Secret"] = process.env.ZHONGGU_LEAD_WEBHOOK_SECRET;
  const response = await fetch(url, {method:"POST", headers, body:JSON.stringify({success:true, lead}),signal:AbortSignal.timeout(4500)});
  if (!response.ok) throw new Error("Lead webhook failed with HTTP " + response.status);
  return true;
}

async function deliver(store, key, event) {
  if (await mode() !== "postgres") return;
  const lead = await store.get(rawKey(key), strong);
  if (!lead) return;
  // The immutable intake ID is also the database ID on every replay.
  const scope = {kind:"ids", ids:[lead.id]};
  const db = require("./crm-postgres");
  const existing = (await db.rpc({op:"snapshot", scope})).items[0];
  const saved = existing || (await createLead(lead, {}, {kind:lead.sourceType === "whatsapp_click" ? "whatsapp_click" : "website",isTest:lead.is_test})).lead;
  if (!saved) throw new Error("PostgreSQL storage was not confirmed");
  // Suppress repeat notifications for a record already present before cutover.
  if (saved.id === lead.id && !lead.is_test) {
    if (lead.sourceType === "website") await queueInquiry(lead, event);
    if (process.env.ZHONGGU_LEAD_WEBHOOK_URL) {
      // An external webhook without an idempotent API cannot safely be retried after an uncertain send.
      const receipt = "pg-intake/webhook/" + key;
      const claimed = await store.setJSON(receipt, {state:"sending"}, {onlyIfNew:true});
      if (claimed.modified) {
        try {
          await forwardWebhook(lead);
          await store.setJSON(receipt, {state:"sent"});
        } catch (error) {
          await store.setJSON(receipt, {state:"uncertain"});
          throw error;
        }
      }
    }
  }
  await store.delete(pendingKey(key));
}
async function accept(lead) {
  const store = await getBlobStore();
  if (!store) throw new Error("Durable intake storage unavailable");
  const receipt = await register(store, lead);
  return {lead:receipt.lead, duplicate:receipt.duplicate, storage:"netlify-intake"};
}

async function drain(event) {
  if (await mode() !== "postgres") return {checked:0,errors:0};
  const store = await getBlobStore();
  if (!store) throw new Error("Durable intake storage unavailable");
  let checked = 0, errors = 0;
  const started = Date.now();
  for await (const page of store.list({prefix:"pg-intake/pending/",paginate:true})) {
    for (const entry of page.blobs) {
      try { await deliver(store, entry.key.slice("pg-intake/pending/".length), event); }
      catch { errors++; }
      checked++;
      if (Date.now()-started > 18000) return {checked,errors};
    }
  }
  return {checked,errors};
}

module.exports = {accept, drain, register, requestKey, forwardWebhook};
