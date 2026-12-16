const crypto = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const published = require("../../cars.json");

function fail(status) { throw Object.assign(new Error("vehicle operation rejected"), { status }); }
const defaults = car => ({
  caption: car.catalogCaption || "", cover: car.catalogCover || "", visible: car.catalogVisible !== false
});
function baseline({catalogCaption, catalogCover, catalogVisible, ...source}) { return source; }
const images = car => [...new Set([car.image, car.mainImage, ...(car.images || [])]
  .filter(x => typeof x === "string" && x.startsWith("images/") && !x.includes("..")))];
function validate(car, draft) {
  if (!draft || Object.keys(draft).sort().join() !== "caption,cover,visible" ||
      typeof draft.caption !== "string" || draft.caption.length > 160 || /[<>\x00-\x1f]/.test(draft.caption) ||
      typeof draft.visible !== "boolean" || typeof draft.cover !== "string" ||
      (draft.cover && !images(car).includes(draft.cover))) fail(400);
}
function checkedRows(rows) {
  if (!Array.isArray(rows) || rows.length !== published.length) fail(409);
  return rows.map(({id, source, draft, rev}, index) => {
    const car = published[index];
    if (id !== car.id || !Number.isSafeInteger(rev) || rev < 0 || !equal(baseline(source), baseline(car))) fail(409);
    const fields = rev === 0 ? defaults(car) : draft;
    validate(car, fields);
    return {id, rev, car, fields, live: defaults(car), images: images(car)};
  });
}
// Never serialize a NAS document into the public site. Start with the reviewed
// repository object and overlay just three catalog-only display properties.
function project(cars, id, draft) {
  const car = cars.find(c => c.id === id);
  if (!car) fail(404);
  validate(car, draft);
  const next = baseline(car);
  if (draft.caption) next.catalogCaption = draft.caption;
  if (draft.cover) next.catalogCover = draft.cover;
  if (!draft.visible) next.catalogVisible = false;
  return cars.map(c => c.id === id ? next : c);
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
module.exports = { gateway, checkedRows, project, validate, fail, published };
