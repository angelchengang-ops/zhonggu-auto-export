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
// Only explicitly approved per-id changes enter the public list. Include the
// original cover to detect stale inventory in the browser and provide fallback.
function applyListings(cars, listings) {
  if (!listings || typeof listings !== "object" || Array.isArray(listings)) fail(400);
  const byId = new Map(cars.map(c=>[c.id,c]));
  for(const [id,fields] of Object.entries(listings)){
    const car=byId.get(id);
    if(!car) fail(409);
    validate(car,fields);
  }
  return cars.map(c => {
    if(!Object.hasOwn(listings,c.id))return c;
    const {cover,caption,visible}=listings[c.id];
    return {...c,catalogCaption:caption,catalogCover:cover,catalogVisible:visible};
  });
}
function browserData(cars, listings, kind) {
  const data={};
  for(const c of cars){
    if(c.category!==kind || !Object.hasOwn(listings,c.id)) continue;
    data[c.id]={...listings[c.id],sourceCover:c.mainImage||c.image||c.images?.[0]||""};
  }
  return data;
}
module.exports={images,fail,validate,defaults,applyListings,project,browserData};
