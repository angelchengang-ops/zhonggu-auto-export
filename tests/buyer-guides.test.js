const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { routes, guides, links, fileFor, render } = require('../scripts/install-buyer-guides');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const all = [...Object.keys(guides), ...Object.keys(links)];
const site = 'https://zhongguauto.com';

test('buyer guides are visible static copy, placed once before contact, with stable URLs', () => {
  assert.equal(Object.keys(guides).length, 27);
  assert.equal(new Set(Object.values(guides).map(g => g[1])).size, 27);
  const maps = ['pages','landing','vehicles'].map(name => read('sitemap-' + name + '-current.xml')).join('');
  for (const key of all) {
    const url = routes[key], html = read(fileFor(url));
    assert.equal(html.split('id="buyer-guide"').length, 2, key);
    assert.ok(html.indexOf('id="buyer-guide"') < html.indexOf('<section id="contact"'), key);
    assert.equal(render(key, html), html, key);
    assert.ok(html.includes('rel="canonical" href="' + site + url + '"'), key);
    const section = html.split('id="buyer-guide">')[1].split('</section>')[0];
    assert.doesNotMatch(section, /<form|<script|<input|hidden=|noindex/i);
    if (guides[key]) assert.ok(section.includes(guides[key][1]), key);
    for (const [,href] of section.matchAll(/<a href="([^"]+)"/g)) {
      assert.notEqual(href, url);
      assert.ok(maps.includes('<loc>' + site + href + '</loc>'), href);
    }
  }
});

test('every target has a direct link from an existing hub and at least two referring pages', () => {
  const referrers = new Map(Object.keys(guides).map(k => [routes[k],new Set()]));
  const pages = Object.keys(routes);
  for (const key of pages) {
    const html = read(fileFor(routes[key]));
    for (const [,href] of html.matchAll(/<a\b[^>]*?href="([^"]+)"/g)) {
      if (routes[key] !== href) referrers.get(href)?.add(key);
    }
  }
  for (const [href, sources] of referrers) {
    assert.ok([...sources].some(k => links[k]), href);
    assert.ok(sources.size >= 2, href);
  }
});
