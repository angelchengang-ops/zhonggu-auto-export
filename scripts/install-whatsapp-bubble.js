const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const site = 'https://zhongguauto.com';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const write = (file, html) => fs.writeFileSync(path.join(root, file), html);
const sitemapPaths = name => [...read(`sitemap-${name}-current.xml`).matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(match => new URL(match[1]).pathname);
const vehicles = sitemapPaths('vehicles');
const htmlPaths = new Set([...sitemapPaths('pages'), ...sitemapPaths('landing'), ...vehicles, '/vehicle.html']);
const htmlPath = pathname => pathname.endsWith('/') ? `${pathname.slice(1)}index.html`
  : pathname.slice(1) + (pathname.endsWith('.html') ? '' : '.html');
const labels = {
  en: 'Request a quote via WhatsApp',
  fr: 'Demander un devis via WhatsApp',
  ar: 'اطلب عرض سعر عبر واتساب',
  ru: 'Запросить цену через WhatsApp',
  es: 'Solicitar cotización por WhatsApp',
  fa: 'درخواست قیمت از طریق واتساپ'
};

for (const pathname of htmlPaths) {
  const file = htmlPath(pathname);
  let html = read(file);
  const lang = html.match(/<html\b[^>]*\blang="([^"]+)"/i)?.[1].toLowerCase().split('-')[0];
  const label = labels[lang] || labels.en;
  if (!html.includes('data-whatsapp-inquiry-bubble')) {
    const button = `<button type="button" class="zg-whatsapp-bubble" data-whatsapp-inquiry-bubble data-source="floating_whatsapp" aria-haspopup="dialog" aria-label="${label}"><span aria-hidden="true">WhatsApp</span></button>`;
    html = html.replace('</body>', button + '</body>');
  }
  // Keep the fixed quote action while consolidating the floating WhatsApp entries.
  html = html.replace(/(<div class="sales-actions sales-actions--mobile">[\s\S]*?<\/a>)<a\b[^>]*class="sales-actions__link sales-actions__chat"[^>]*>[\s\S]*?<\/a>/g, '$1');
  html = html.replace(/<div class="coolray-desktop-chat">[\s\S]*?<\/div>/g, '');
  if (!/<script\b[^>]*src="\/assets\/js\/phone-input\.js(?:\?|")/.test(html)) {
    html = html.replace('</head>', '<script defer src="/assets/js/phone-input.js"></script></head>');
  }
  html = html.replace(/<script\b[^>]*src="\/assets\/js\/whatsapp-lead-modal\.js[^"]*"[^>]*><\/script>/g, '');
  html = html.replace('</body>', '<script defer src="/assets/js/whatsapp-lead-modal.js" data-whatsapp-lead-modal="true"></script></body>');
  if (!/<link\b[^>]*href="\/assets\/css\/whatsapp-lead-modal\.css(?:\?|")/.test(html)) {
    html = html.replace('</head>', '<link rel="stylesheet" href="/assets/css/whatsapp-lead-modal.css"></head>');
  }
  if (file === 'vehicle.html') {
    const routes = Object.fromEntries(vehicles.map(url => [path.basename(url, '.html'), url]));
    html = html.replace('<!-- legacy-vehicle-routes -->', () => `<script type="application/json" id="legacy-vehicle-routes">${JSON.stringify(routes)}</script>`);
  }
  write(file, html);
}

console.log(`Installed the shared WhatsApp bubble on ${htmlPaths.size} public pages.`);
