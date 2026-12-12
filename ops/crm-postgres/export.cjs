// Run in a private operations directory with production Blobs credentials supplied
// by the host. Never place the resulting snapshot under the site's publish root.
const fs = require("node:fs/promises");
const path = require("node:path");
async function captureSource(store) {
  const read = key=>store.getWithMetadata(key,{type:"json",consistency:"strong"});
  async function collect() {
    const leads = await read("leads.json");
    if (!leads?.etag || !Array.isArray(leads.data)) throw new Error("Cannot verify source leads");
    const metadata = {};
    for (const key of ["approved-test-isolation-20260903.json","whatsapp-settings.json"]) {
      const item = await read(key);
      if (item) metadata[key] = item.data;
    }
    const marked = [];
    const prefix = "owner-test-inquiries/";
    for await (const page of store.list({prefix,paginate:true})) {
      for (const item of page.blobs) marked.push(decodeURIComponent(item.key.slice(prefix.length)));
    }
    return {format:1,etag:leads.etag,leads:leads.data,metadata,marked:marked.sort()};
  }
  const snapshot = await collect();
  if (JSON.stringify(snapshot)!==JSON.stringify(await collect())) throw new Error("Source changed during capture; retry after writers drain");
  return snapshot;
}

async function run() {
  const dst = path.resolve(process.argv[2] || "");
  const repo = path.resolve(__dirname, "../..");
  if (!process.argv[2] || dst === repo || dst.startsWith(repo+path.sep)) throw new Error("Choose a new private snapshot path outside the repository");
  const {getStore} = await import("netlify-notification-blobs");
  const store = getStore({name:process.env.ZHONGGU_CRM_BLOBS_STORE || "zhonggu-crm",siteID:process.env.NETLIFY_SITE_ID,token:process.env.NETLIFY_AUTH_TOKEN,consistency:"strong"});
  const snapshot = await captureSource(store);
  const handle = await fs.open(dst,"wx",0o600);
  try { await handle.writeFile(JSON.stringify(snapshot)); await handle.sync(); } finally { await handle.close(); }
  console.log(JSON.stringify({leads:snapshot.leads.length,marks:snapshot.marked.length}));
}
module.exports = {captureSource};
if (require.main === module) run().catch(()=>{console.error("Snapshot failed; no migration was authorized by this command.");process.exitCode=1;});
