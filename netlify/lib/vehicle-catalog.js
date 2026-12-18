const crypto = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const published = require("../../cars.json");

const {fail, images, validate, defaults, project, applyListings} = require("../../scripts/lib/vehicle-listings");
const listings = require("../../data/vehicle-listings.json");
const liveCars = applyListings(published,listings);
function checkedRows(rows) {
  if (!Array.isArray(rows) || rows.length !== published.length) fail(409);
  return rows.map(({id, source, draft, rev}, index) => {
    const car = published[index];
    if (id !== car.id || !Number.isSafeInteger(rev) || rev < 0 || !equal(source, car)) fail(409);
    const live = defaults(liveCars[index]);
    const fields = rev === 0 ? live : draft;
    validate(car, fields);
    return {id, rev, car, fields, live, images: images(car)};
  });
}
async function gateway(payload) {
  const url = new URL(process.env.VEHICLE_CATALOG_URL);
  const key = process.env.VEHICLE_CATALOG_KEY || "";
  if (url.protocol !== "https:" || url.pathname !== "/vehicle-catalog/v1" ||
      url.search || url.hash || url.username || url.password || !/^[a-f0-9]{64}$/.test(key)) fail(503);
  const body = JSON.stringify(payload);
  // A slow NAS transfer must not trigger a second write. Sign each read attempt separately.
  const list = ["list","directory","timeline"].includes(payload.action);
  for (let attempt=0; ; attempt++) {
    const ts = String(Math.floor(Date.now()/1000));
    const sig = crypto.createHmac("sha256", key).update(ts + "." + body).digest("hex");
    const retry = list && attempt === 0;
    try {
      const res = await fetch(url, {method:"POST", redirect:"error", signal:AbortSignal.timeout(payload.action==="copyModel" ? 22500 : retry ? 9000 : 12000),
        headers:{"Content-Type":"application/json","Accept-Encoding":"gzip","X-Time":ts,"X-Signature":sig}, body});
      if (res.ok) return (await res.json()).data;
      await res.body?.cancel().catch(()=>{});
      if (!retry || ![502,503,504].includes(res.status)) fail([400,409].includes(res.status) ? res.status : 503);
    } catch (error) {
      if (!retry || !["TimeoutError","AbortError","TypeError"].includes(error.name)) throw error;
    }
  }
}
module.exports = { gateway, checkedRows, project, validate, fail, published, listings };
