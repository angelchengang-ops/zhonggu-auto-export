const { isDeepStrictEqual: equal } = require("node:util");
const { published, listings, validate, fail } = require("./vehicle-catalog");
const repo = "angelchengang-ops/zhonggu-auto-export";
const api = "https://api.github.com/repos/" + repo;
const enabled = () => process.env.VEHICLE_REVIEW_ENABLED === "yes" &&
  Boolean(process.env.VEHICLE_REVIEW_TOKEN) && process.env.URL === "https://zhongguauto.com";
async function github(path, method="GET", payload) {
  const result = await fetch(api+path, {
    method, redirect:"error", signal:AbortSignal.timeout(4500),
    headers: { "Authorization": "Bearer " + process.env.VEHICLE_REVIEW_TOKEN,
      "Content-Type":"application/json", Accept:"application/vnd.github+json" },
    body: payload ? JSON.stringify(payload) : undefined
  });
  if (!result.ok) fail([409,422].includes(result.status) ? 409 : 503);
  return result.json();
}
// No merge, deployment or writes to the default branch. Recover an interrupted
// review by checking for the existing PR and immutable per-revision branch.
async function requestReview({id, rev, fields, live}) {
  if (!enabled()) fail(403);
  if (!rev || equal(fields, live)) fail(409);
  const base = (await github("/git/ref/heads/main")).object.sha;
  const branch = "vehicle-review/" + id + "-r" + rev + "-" + base.slice(0,12);
  const existing = await github("/pulls?state=open&base=main&head=" + encodeURIComponent("angelchengang-ops:"+branch));
  if (existing.length) return existing[0].number;
  const source = await github("/contents/cars.json?ref=" + base);
  if (!equal(JSON.parse(Buffer.from(source.content,"base64").toString()),published)) fail(409);
  const file = await github("/contents/data/vehicle-listings.json?ref=" + base);
  const original = JSON.parse(Buffer.from(file.content, "base64").toString("utf8"));
  if (!equal(original, listings)) fail(409);
  validate(published.find(c=>c.id===id),fields);
  const next = {...original,[id]:fields};
  if (fields.visible && !fields.caption && !fields.cover) delete next[id];
  const refs = await github("/git/matching-refs/heads/" + branch);
  if (!refs.some(r => r.ref === "refs/heads/" + branch)) {
    await github("/git/refs", "POST", {ref:"refs/heads/"+branch,sha:base});
  }
  const tip = await github("/git/ref/heads/" + branch);
  if (tip.object.sha === base) {
    await github("/contents/data/vehicle-listings.json","PUT",{branch, sha:file.sha, message:"Review vehicle listing " + id,
      content:Buffer.from(JSON.stringify(next,null,2)+"\n").toString("base64")});
  } else {
    const diff = await github("/compare/" + base + "..." + tip.object.sha);
    if (diff.files?.length !== 1 || diff.files[0].filename !== "data/vehicle-listings.json") fail(409);
    const saved = await github("/contents/data/vehicle-listings.json?ref="+tip.object.sha);
    if (!equal(JSON.parse(Buffer.from(saved.content,"base64").toString()),next)) fail(409);
  }
  const pr = await github("/pulls","POST",{head:branch, base:"main",title:"车辆列表审核 · "+id+" · "+rev,
    body:"仅调整此车辆的列表展示。合并前检查差异、价格、详情页与预览，禁止自动合并。"});
  return pr.number;
}
module.exports={enabled, requestReview};
