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
  const ts = String(Math.floor(Date.now()/1000));
  const sig = crypto.createHmac("sha256", key).update(ts + "." + body).digest("hex");
  const res = await fetch(url, {method:"POST", redirect:"error", signal:AbortSignal.timeout(4500),
    headers:{"Content-Type":"application/json","X-Time":ts,"X-Signature":sig}, body});
  if (!res.ok) fail([400,409].includes(res.status) ? res.status : 503);
  return (await res.json()).data;
}
module.exports = { gateway, checkedRows, project, validate, fail, published, listings };
