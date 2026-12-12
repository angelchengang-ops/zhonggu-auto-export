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

/* An operator sets CRM_CUTOVER_COMMIT to the exact production commit for this run. */
module.exports.onSuccess = async function () {
  const env = process.env;
  if (env.CONTEXT !== "production" || env.BRANCH !== "main" || env.SITE_NAME !== "zhonggu-auto-export"
      || !/^[a-f0-9]{40}$/.test(env.CRM_CUTOVER_COMMIT || "") || env.CRM_CUTOVER_COMMIT !== env.COMMIT_REF) return;
  if (env.CRM_STORAGE_MODE !== "controlled" || !env.NETLIFY_AUTH_TOKEN || !env.NETLIFY_SITE_ID
      || env.NETLIFY_SITE_ID !== env.SITE_ID) throw Error("Incorrect cutover site or runtime configuration");
  const {getStore} = await import("netlify-notification-blobs");
  const store = getStore({name:env.ZHONGGU_CRM_BLOBS_STORE || "zhonggu-crm",siteID:env.SITE_ID,token:env.NETLIFY_AUTH_TOKEN,consistency:"strong"});
  const read = key => store.get(key,{type:"json",consistency:"strong"});
  const active = await storageMode();
  if (active === "postgres") return;
  const control = await read("pg-cutover/state");
  const receipt = await read("pg-cutover/preflight-20261212/complete");
  const digest = "83a880d3413f97ed1bbd252c97934cf24a82b90c7844756634080fffbbad8ce4";
  if (receipt?.sha256 !== digest || receipt.sourceKey !== "pg-cutover/preflight-20261212/source-"+digest+".json") {
    throw Error("Office import proof mismatch");
  }
  const snapshot = await read(receipt.sourceKey);
  const body = JSON.stringify(snapshot);
  if (createHash("sha256").update(body).digest("hex") !== digest || !isDeepStrictEqual(snapshot,await captureSource(store))) {
    throw Error("Source has changed since the verified office import");
  }
  const records = (await rpc({op:"snapshot",scope:{kind:"all"}})).items;
  const byId = rows => new Map(rows.map(r=>[r.id,r]));
  if (snapshot.leads.length !== records.length || !isDeepStrictEqual(byId(records),byId(snapshot.leads))
      || !isDeepStrictEqual((await rpc({op:"marked"})).sort(), snapshot.marked)) throw Error("Office reconciliation failed");
  for (const key of ["whatsapp-settings.json","approved-test-isolation-20260903.json"]) {
    if (!isDeepStrictEqual(await rpc({op:"getMeta",key}),snapshot.metadata[key]??null)) throw Error("Office metadata mismatch");
  }
  const fs = require("node:fs/promises");
  const path = require("node:path");
  const dir = await fs.mkdtemp(path.join(require("node:os").tmpdir(),"crm-cutover-"));
  const proof = path.join(dir,"snapshot.json");
  const exec = require("node:util").promisify(require("node:child_process").execFile);
  const cli = path.resolve(__dirname,"../cutover.cjs");
  try {
    await fs.writeFile(proof,body,{flag:"wx",mode:0o600});
    if (active === "blobs" && control?.mode === "blobs") {
      await exec(process.execPath,[cli,"drain"]);
    } else if (active !== "drain" || control?.mode !== "drain") {
      throw Error("Unexpected CRM state");
    }
    console.log("CRM cutover: confirmed office copy; holding new intake while existing writers finish");
    await require("node:timers/promises").setTimeout(90000);
    if (!isDeepStrictEqual(snapshot,await captureSource(store))) throw Error("Source changed during drain");
    await exec(process.execPath,[cli,"postgres",proof]);
    if (await storageMode() !== "postgres") throw Error("CRM cutover readback failed");
    console.log("CRM cutover: confirmed PostgreSQL",JSON.stringify(receipt.counts));
  } finally {
    await fs.rm(dir,{recursive:true,force:true});
  }
};
