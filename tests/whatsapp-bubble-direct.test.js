const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const pages = new Set(['https://zhongguauto.com/vehicle.html']);
for (const kind of ['pages', 'landing', 'vehicles']) {
  for (const match of fs.readFileSync(`sitemap-${kind}-current.xml`, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)) {
    pages.add(match[1]);
  }
}

test('every public WhatsApp bubble is one accessible direct link, not an inquiry modal trigger', () => {
  assert.ok(pages.size > 100);
  for (const page of pages) {
    const { pathname } = new URL(page);
    const file = pathname.endsWith('/') ? `${pathname.slice(1)}index.html`
      : pathname.slice(1) + (pathname.endsWith('.html') ? '' : '.html');
    const html = fs.readFileSync(file, 'utf8');
    const links = [...html.matchAll(/<a\b[^>]*\bdata-whatsapp-bubble\b[^>]*>/g)];
    assert.equal(links.length, 1, file);
    assert.doesNotMatch(html, /data-whatsapp-inquiry-bubble/, file);
    const link = links[0][0];
    assert.match(link, /data-whatsapp-direct\b/, file);
    assert.match(link, /target="_blank" rel="noopener noreferrer"/, file);
    assert.match(link, /aria-label="[^"]+"/, file);
    assert.match(html, /<script\b[^>]*src="\/assets\/js\/inquiry-channels\.js\?v=/, file);
    const destination = new URL(link.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'));
    assert.equal(destination.origin, 'https://wa.me', file);
    assert.equal(destination.pathname, '/8618661888866', file);
    assert.ok(destination.searchParams.get('text')?.trim(), file);
    if (/\bdata-vehicle-name="[^"]+"/.test(html.match(/<body\b[^>]*>/i)?.[0] || '')) {
      assert.match(link, /\bdata-vehicle="[^"]+"/, file);
      assert.ok(destination.searchParams.get('text')?.endsWith('\n' + page), file);
    }
  }
});

test('the Hong Kong information page does not gain a quote form on a repeated build', () => {
  const html = fs.readFileSync('hong-kong.html', 'utf8');
  assert.doesNotMatch(html, /<form[^>]+inquiry-form/);
});
