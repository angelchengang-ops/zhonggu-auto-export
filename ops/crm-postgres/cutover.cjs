// Operator-only state changes in the production store. No public migration endpoint.
const crypto = require("node:crypto");
async function run() {
  const [action, proof] = process.argv.slice(2);
  const {getStore} = await import("netlify-notification-blobs");
  const store = getStore({name:process.env.ZHONGGU_CRM_BLOBS_STORE || "zhonggu-crm",siteID:process.env.NETLIFY_SITE_ID,token:process.env.NETLIFY_AUTH_TOKEN,consistency:"strong"});
  const key="pg-cutover/state";
  const current=await store.getWithMetadata(key,{type:"json",consistency:"strong"});
  if (action==="status") { console.log(current?.data?.mode || "uninitialized"); return; }
  const previous=current?.data?.mode;
  const allowed = (!current && action==="blobs") || (previous==="blobs" && action==="drain") || (previous==="drain" && action==="postgres");
  if (!allowed) throw new Error("Invalid cutover transition");
  if (action==="postgres") {
    if (!proof) throw new Error("Verified source snapshot is required");
    const snapshot = JSON.parse(await require("node:fs/promises").readFile(proof,"utf8"));
    const leads = await store.getWithMetadata("leads.json",{type:"json",consistency:"strong"});
    if (!leads?.etag || snapshot.etag!==leads.etag) throw new Error("Source changed after snapshot");
    // Recheck the actual target, including exact notes and historical isolation data.
    const {rpc} = require("../../netlify/lib/crm-postgres");
    const items = (await rpc({op:"snapshot",scope:{kind:"all"}})).items;
    const same = require("node:util").isDeepStrictEqual;
    const byID = rows => new Map(rows.map(r=>[r.id,r]));
    if (items.length!==snapshot.leads.length || !same(byID(items),byID(snapshot.leads))) throw new Error("Target lead reconciliation failed");
    const marked = (await rpc({op:"marked"})).sort();
    const sourceMarked = [];
    const prefix = "owner-test-inquiries/";
    for await (const page of store.list({prefix,paginate:true})) for(const entry of page.blobs) sourceMarked.push(decodeURIComponent(entry.key.slice(prefix.length)));
    if (!same(marked,snapshot.marked) || !same(marked,sourceMarked.sort())) throw new Error("Owner marker reconciliation failed");
    for (const entry of ["whatsapp-settings.json","approved-test-isolation-20260903.json"]) {
      const value = await rpc({op:"getMeta",key:entry});
      const source = await store.get(entry,{type:"json",consistency:"strong"});
      if (!same(source,value) || !same(value,snapshot.metadata[entry]??null)) throw new Error("Metadata reconciliation failed");
    }
  }
  const state={mode:action,changedAt:new Date().toISOString(),changeId:crypto.randomUUID()};
  const result=await store.setJSON(key,state,current ? {onlyIfMatch:current.etag}:{onlyIfNew:true});
  if (!result?.modified) throw new Error("Another operator changed cutover state");
  console.log(action);
}
run().catch(err=>{console.error(err.message);process.exitCode=1;});
