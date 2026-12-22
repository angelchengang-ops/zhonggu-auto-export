const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const core = require('../netlify/lib/vehicle-business');
const sync = require('../netlify/lib/vehicle-sync');
const { published } = require('../netlify/lib/vehicle-catalog');
const { productSku } = require('../scripts/lib/product-sku');
const read = p => fs.readFileSync(p, 'utf8');
const rows = core.unpack([0, [], published.map(source => ({ id: source.id, rev: 0, source, draft: {} }))]).rows;
const feed = sync.snapshot({ rows, head: 1, at: Date.now() });
const entities = html => [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
  .flatMap(m => { const obj = JSON.parse(m[1]); return obj['@graph'] || [obj]; });
const products = html => entities(html).filter(obj => obj['@type'] === 'Product');
const render = async (record, data = feed, language = 'en') => {
  const { view } = await import('../netlify/vehicle/view.mjs');
  const site = (await import('../netlify/vehicle/shell.mjs')).default;
  const raw = record.path.startsWith('/vehicles/') ? '' : read(record.id + '.html');
  return view(site, data).html(raw, record.path, language);
};
const sku = id => feed.items.find(r => r.id === id);
const single = record => render(record, { items: [record] });
const root = 'https://zhongguauto.com';
const referenceOnly = /^(?:livan-x3-pro-|gac-trumpchi-international-version-tw8-06)/;

test('public catalogue emits one complete product per eligible detail and preserves other schema', async () => {
  for (const record of feed.items) {
    const html = await render(record);
    const list = products(html);
    if (!record.listed || !record.offer.amount || referenceOnly.test(record.id)) {
      assert.deepEqual(list, [], record.id);
      continue;
    }
    assert.equal(list.length, 1, record.id);
    const [product] = list;
    assert.equal(product.sku, productSku(record.id));
    assert.equal(product.url, root + record.path);
    assert.ok(product.name && product.brand.name && product.description, record.id);
    assert.ok(product.image.length, record.id);
    for (const image of product.image) {
      const {origin, pathname} = new URL(image);
      assert.equal(origin, root);
      assert.ok(html.includes(pathname), pathname);
      assert.ok(fs.existsSync(decodeURI(pathname.slice(1))), pathname);
    }
    assert.equal(product.offers.price, record.offer.amount);
    assert.equal(product.offers.priceCurrency, record.offer.currency === 'RMB' ? 'CNY' : 'USD');
    if (record.stock === 'unknown') assert.ok(!('availability' in product.offers));
    const otherTypes = h => entities(h).map(n => n['@type']).filter(t => t !== 'Product');
    assert.deepEqual(otherTypes(html), otherTypes(read(record.id + '.html')), record.id);
  }
});

test('Fit uses the public RMB offer, not a fabricated USD price or rating', async () => {
  const row = sku('used-honda-fit-2021-001');
  const [product] = products(await render(row));
  assert.equal(product.offers.priceCurrency, 'CNY');
  assert.equal(product.offers.price, row.offer.amount);
  assert.equal(product.offers.itemCondition, 'https://schema.org/UsedCondition');
  assert.equal(product.brand.name, 'Honda');
  assert.ok(!product.review && !product.aggregateRating);
});

test('repricing, stale data, offers on request, expiry, unlisting and supply changes', async () => {
  const row = sku('geely-coolray-full-option');
  const replacement = { ...row, label:'US$9,123', offer:{...row.offer, amount:9123} };
  for (const [stock, expected] of [['order','PreOrder'], ['ready','InStock'], ['unknown',null]]) {
    const html = await single({...replacement, stock});
    const [product] = products(html);
    assert.equal(product.offers.price, 9123);
    assert.equal(product.offers.availability, expected ? 'https://schema.org/' + expected : undefined);
    assert.doesNotMatch(JSON.stringify(product), /9,800/);
    assert.doesNotMatch(html.match(/<title>.*?<\/title>/)[0], /Contact for availability|Ready stock|Available to order/);
  }
  const expired = sync.current({...feed,items:[{...row,offer:{...row.offer,until:'2020-01-01'}}]},feed.at);
  for (const data of [null, expired, {...feed,stale:true}, {items:[{...row,listed:false}]},
    {items:[{...row,offer:{mode:'ask',amount:null}}]}]) {
    assert.deepEqual(products(await render(row, data)), []);
  }
});

test('approved dynamic data overrides the old cover and resists markup in the description', async () => {
  const record = sku('gac-trumpchi-international-version-tw8-06');
  const content = {...rows.find(r => r.id === record.id).live, cover:'images/vehicle-media/demo.webp',
    photos:['images/vehicle-media/demo.webp'], description:'Reviewed </script><script>demo', ar:'سيارة للتصدير'};
  for (const r of [{...record,content,customPage:true},
    {...record,content,id:'test-import',path:'/vehicles/test-import.html'}]) {
    const html = await single(r);
    const [p] = products(html);
    assert.deepEqual(p.image, [root + '/' + content.cover]);
    assert.equal(p.description,content.description);
    assert.ok(!html.includes('</script><script>demo'));
    const [ar] = products(await render(r,{items:[r]},'ar'));
    assert.equal(ar.description,content.ar);
    assert.match(html,/class="inquiry-form"/);
  }
});

test('Arabic trade guides and search snippets survive the build and retain contact destinations', () => {
  const targets = [
    ['ar/export-cars-from-china-to-iraq.html','أم قصر','بغداد'],
    ['ar/export-cars-from-china-to-algeria.html','كولراي','ميناء الجزائر'],
    ['ar/export-cars-from-china-to-syria.html','MG5','بطاقة المصنع'],
    ['ar/shipping-cars-china-syria.html','طرطوس','رسوم تُدفع'],
    ['export-cars-from-china-to-uae.html','UAE','Jebel Ali'],
    ['export-cars-from-china-to-egypt.html','ACI','Nafeza'],
    ['car-importer-center.html','FOB and CIF','wholesale'],
    ['landing/geely-coolray-exporter-china/index.html','Binyue','manual'],
    ['geely-coolray-battle-edition.html','1.5T 7DCT','Battle Edition'],
    ['geely-coolray-full-option.html','Panoramic','sunroof'],
    ['livan-x3-pro-white-automatic-version.html','White Livan','automatic']
  ];
  for(const [file, term, body] of targets){
    const html = read(file);
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    assert.ok(title.includes(term),file);
    assert.ok(html.includes('property="og:title" content="'+title+'"'),file);
    assert.ok(html.includes(body),file);
    assert.equal((html.match(/<h1\b/g)||[]).length,1,file);
    assert.equal((html.match(/rel="canonical"/g)||[]).length,1,file);
    assert.ok(html.includes('id="contact"'),file);
    if(file.startsWith('ar/')){
      assert.match(html,/<html lang="ar" dir="rtl"/);
      assert.match(html,/<form[^>]*class="inquiry-form(?: [^"]*)?"[^>]*data-netlify="true"/);
      // Regional forms render a single WhatsApp input. The shared script
      // upgrades it to calling_code / phone_number when the page loads.
      assert.match(html,/<input[^>]+name="whatsapp"[^>]*required/);
      assert.match(html,/phone-input\.js/);
      assert.match(html,/src="(?:\.\.)?\/script\.js\?v=/);
      assert.match(read('script.js'),/select\.name = "calling_code"/);
      assert.match(read('script.js'),/input\.name = "phone_number"/);
    }
    for (const m of html.matchAll(/<section[^>]+id="quote-example"[\s\S]*?<\/section>/g)){
      for (const [,href] of m[0].matchAll(/href="\/([^"#]+)"/g)) assert.ok(fs.existsSync(href + (href.endsWith('/')?'index.html':'')),href);
    }
  }
});
