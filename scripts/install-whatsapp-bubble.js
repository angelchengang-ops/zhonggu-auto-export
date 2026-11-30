const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const site = 'https://zhongguauto.com';
const chat = 'https://wa.me/8618661888866';
const escapeAttr = value => value.replace(/[&<>"']/g, char =>
  ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
const decodeAttr = value => value.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, entity =>
  ({'&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'"}[entity]));
const generalMessage = {
  en: 'Hello, I’d like to ask about exporting a vehicle.',
  fr: 'Bonjour, j’aimerais me renseigner sur l’exportation d’un véhicule.',
  ar: 'مرحباً، أود الاستفسار عن تصدير سيارة.',
  ru: 'Здравствуйте! Хочу узнать об экспорте автомобиля.',
  es: 'Hola, quisiera consultar sobre la exportación de un vehículo.',
  fa: 'سلام، می‌خواهم درباره صادرات خودرو اطلاعات بگیرم.'
};
const vehicleMessage = {
  en: model => `Hello, I’m interested in ${model}. Could you share availability and export pricing?`,
  fr: model => `Bonjour, je m’intéresse à ${model}. Pouvez-vous m’indiquer la disponibilité et le prix à l’export ?`,
  ar: model => `مرحباً، أنا مهتم بـ ${model}. هل يمكنكم إرسال معلومات التوفر وسعر التصدير؟`,
  ru: model => `Здравствуйте! Меня интересует ${model}. Сообщите, пожалуйста, наличие и цену на экспорт.`,
  es: model => `Hola, me interesa ${model}. ¿Podrían indicarme la disponibilidad y el precio de exportación?`,
  fa: model => `سلام، به ${model} علاقه دارم. لطفاً موجودی و قیمت صادراتی را اعلام کنید.`
};
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const write = (file, html) => fs.writeFileSync(path.join(root, file), html);
const sitemapPaths = name => [...read(`sitemap-${name}-current.xml`).matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(match => new URL(match[1]).pathname);
const vehicles = sitemapPaths('vehicles');
const htmlPaths = new Set([...sitemapPaths('pages'), ...sitemapPaths('landing'), ...vehicles, '/vehicle.html']);
const htmlPath = pathname => pathname.endsWith('/') ? `${pathname.slice(1)}index.html`
  : pathname.slice(1) + (pathname.endsWith('.html') ? '' : '.html');
const labels = {
  en: 'Chat on WhatsApp',
  fr: 'Discuter sur WhatsApp',
  ar: 'تواصل عبر واتساب',
  ru: 'Написать в WhatsApp',
  es: 'Chatear por WhatsApp',
  fa: 'گفتگو در واتساپ'
};

for (const pathname of htmlPaths) {
  const file = htmlPath(pathname);
  let html = read(file);
  const lang = html.match(/<html\b[^>]*\blang="([^"]+)"/i)?.[1].toLowerCase().split('-')[0];
  const label = labels[lang] || labels.en;
  const body = html.match(/<body\b[^>]*>/i)?.[0] || '';
  const model = decodeAttr(body.match(/\bdata-vehicle-name="([^"]*)"/i)?.[1] || '').trim();
  const url = new URL(chat);
  url.searchParams.set('text', model
    ? (vehicleMessage[lang] || vehicleMessage.en)(model) + '\n' + new URL(pathname, site).href
    : generalMessage[lang] || generalMessage.en);
  const link = `<a class="zg-whatsapp-bubble" data-whatsapp-bubble data-whatsapp-direct data-source="floating_whatsapp"${model ? ` data-vehicle="${escapeAttr(model)}"` : ''} href="${escapeAttr(url.href)}" target="_blank" rel="noopener noreferrer" aria-label="${label}"><span aria-hidden="true">WhatsApp</span></a>`;
  html = html.replace(/<(a|button)\b[^>]*\bdata-whatsapp-(?:inquiry-)?bubble\b[^>]*>[\s\S]*?<\/\1>/g, '');
  html = html.replace('</body>', link + '</body>');
  if (!/<script\b[^>]*src="\/assets\/js\/inquiry-channels\.js(?:\?|")/.test(html)) {
    html = html.replace('</body>', '<script defer src="/assets/js/inquiry-channels.js"></script></body>');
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
