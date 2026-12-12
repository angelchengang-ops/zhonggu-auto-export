const {createHash} = require("node:crypto");
const {isDeepStrictEqual} = require("node:util");
const {captureSource} = require("../export.cjs");
const {rpc, mode:storageMode} = require("../../../netlify/lib/crm-postgres");

// Run once, solely in the authorized production deployment. The copy stays in
// the private source store. Neither the publish directory nor build logs get customer data.
module.exports.onPostBuild = async function () {
  if (process.env.CONTEXT !== "production" || process.env.SITE_NAME !== "zhonggu-auto-export") return;
  const {getStore} = await import("netlify-notification-blobs");
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_AUTH_TOKEN;
  if (!siteID || !token || siteID !== process.env.SITE_ID) {
    throw Error("CRM preflight requires the configured credentials for this site");
  }
  const store = getStore({
    name: process.env.ZHONGGU_CRM_BLOBS_STORE || "zhonggu-crm",
    consistency: "strong",
    siteID,
    token
  });
  const prefix = "pg-cutover/preflight-20261212/";
  if (await store.get(prefix+"complete", {type:"json", consistency:"strong"})) {
    // Compare once while Blobs remains authoritative. This receipt never grants a cutover.
    const key = prefix + "controlled-comparison";
    if (process.env.CRM_STORAGE_MODE !== "controlled" || await store.get(key)) return;
    if (await storageMode() !== "blobs") return;
    const source = await captureSource(store);
    const target = (await rpc({op:"snapshot", scope:{kind:"all"}})).items;
    const byId = rows => new Map(rows.map(row => [row.id, row]));
    const marked = (await rpc({op:"marked"})).sort();
    const metadata = {};
    for (const name of ["whatsapp-settings.json", "approved-test-isolation-20260903.json"]) {
      const value = await rpc({op:"getMeta", key:name});
      if (value !== null) metadata[name] = value;
    }
    const summary = {
      sourceRecords:source.leads.length, targetRecords:target.length,
      recordsEqual:source.leads.length === target.length && isDeepStrictEqual(byId(source.leads), byId(target)),
      sourceMarks:source.marked.length, targetMarks:marked.length,
      marksEqual:isDeepStrictEqual(source.marked, marked),
      metadataEqual:isDeepStrictEqual(source.metadata, metadata)
    };
    await store.setJSON(key, {at:new Date().toISOString(), etag:source.etag, summary}, {onlyIfNew:true});
    console.log("CRM controlled readiness", JSON.stringify(summary));
    return;
  }

  const probe = await rpc({op:"snapshot", scope:{kind:"ids",ids:[]}});
  if (!Array.isArray(probe.items) || probe.items.length || !probe.version) throw Error("CRM production transport check failed");
  const source = await captureSource(store);
  const ids = new Set(source.leads.map(row=>row.id));
  if (!source.leads.length || ids.size !== source.leads.length || source.leads.some(row=>typeof row.id!=="string" || !row.id)
      || source.marked.some(id=>!ids.has(id))) throw Error("CRM source identity check failed");
  const body = JSON.stringify(source);
  const digest = createHash("sha256").update(body).digest("hex");
  const key = prefix + "source-" + digest + ".json";
  await store.setJSON(key,source,{onlyIfNew:true});
  const saved = await store.get(key,{type:"json",consistency:"strong"});
  if (!isDeepStrictEqual(saved,source)) throw Error("Private source copy mismatch");
  const counts = {
    records:ids.size,
    assigned:source.leads.filter(row=>row.assignedTo).length,
    notes:source.leads.reduce((n,row)=>n+(row.notes?.length||0),0),
    marks:source.marked.length,metadata:Object.keys(source.metadata).length
  };
  const controlKey = "pg-cutover/state";
  const current = await store.get(controlKey, {type:"json",consistency:"strong"});
  if (!current) {
    await store.setJSON(controlKey, {mode:"blobs",changedAt:new Date().toISOString(),
      changeId:require("node:crypto").randomUUID()}, {onlyIfNew:true});
  }
  const mode = (await store.get(controlKey,{type:"json",consistency:"strong"}))?.mode;
  if (mode!=="blobs") throw Error("Preflight expected the existing Blobs source to be active");
  const receipt={sourceKey:key,sha256:digest,etag:source.etag,counts,at:new Date().toISOString()};
  await store.setJSON(prefix+"complete",receipt,{onlyIfNew:true});
  console.log("CRM signed production read OK; private source verified",JSON.stringify(counts));
};
