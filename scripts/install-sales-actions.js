const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const write = (file, html) => fs.writeFileSync(path.join(root, file), html);
const escape = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const decode = value => value.replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) => ({
  amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'"
})[entity]);
const assets = ['assets/css/sales-actions.css', 'assets/js/sales-actions.js'];
const [css, js] = assets.map(file => `/${file}?v=${createHash('sha256').update(read(file)).digest('hex').slice(0, 12)}`);
const labels = {
  en: ['Get a quote', 'Chat on WhatsApp'],
  ar: ['اطلب عرض سعر', 'تواصل عبر واتساب'],
  fr: ['Demander un devis', 'Discuter sur WhatsApp']
};
const chat = (model, label, placement, market) => {
  const url = `https://wa.me/8618661888866?text=${encodeURIComponent(`Hello, I'm interested in ${model}. [ZG-WEB]`)}`;
  return `<a class="sales-actions__link sales-actions__chat" href="${url}" target="_blank" rel="noopener noreferrer" data-whatsapp-button="true" data-whatsapp-direct data-vehicle="${escape(model)}" data-market="${escape(market)}" data-source="direct_whatsapp_${placement}">${label}</a>`;
};

const paths = [
  'index.html', 'contact.html', 'landing/geely-coolray-exporter-china/index.html',
  ...['en', 'fr', 'ar'].map(lang => `${lang === 'en' ? '' : lang + '/'}landing/geely-binyue-export-algeria/index.html`)
];
for (const dir of ['', 'new-cars']) {
  for (const name of fs.readdirSync(path.join(root, dir))) {
    const file = path.join(dir, name);
    if (name.endsWith('.html') && /<body[^>]+class="[^"]*\bvehicle-detail-page\b/.test(read(file))) paths.push(file);
  }
}

for (const file of new Set(paths)) {
  let html = read(file);
  if (html.includes('data-sales-quote')) continue;
  const lang = html.match(/<html lang="([^"]+)/)?.[1] || 'en';
  const [quoteLabel, chatLabel] = labels[lang] || labels.en;
  const vehicle = html.match(/<body[^>]+data-vehicle-name="([^"]+)"/)?.[1];
  const market = file.includes('algeria') ? 'Algeria' : '';
  const coolrayLanding = /^(?:(?:fr|ar)\/)?landing\/geely-binyue-export-algeria\/index\.html$/.test(file);
  const model = coolrayLanding ? (lang === 'ar' ? 'جيلي كولراي (بينيو)' : 'Geely Coolray (Binyue)') : vehicle ? decode(vehicle) : ['index.html', 'contact.html', 'vehicle.html'].includes(file)
    ? 'Zhonggu Auto Export vehicles' : 'Geely Coolray / Binyue';
  const sold = /<body[^>]+\bvehicle-sold-page\b/.test(html);
  const localizedLanding = (lang === 'fr' || lang === 'ar') && file.includes('geely-binyue-export-algeria');
  if (localizedLanding) {
    const template = read(`${lang}/export-cars-from-china-to-algeria.html`);
    const panel = template.match(/<form\b[^>]*class="inquiry-form[^"]*"[\s\S]*?<\/form>/)?.[0];
    const contactUrl = 'https://zhongguauto.com/' + file.replace(/index\.html$/, '');
    if (!panel || !html.includes('id="quote"')) throw Error(`Missing localized quote template: ${file}`);
    const copy = lang === 'fr'
      ? { port: 'Port de destination (facultatif)', budget: 'Budget (facultatif)', currency: 'USD ou RMB', phone: 'Numéro local ou international avec +' }
      : { port: 'ميناء الوصول (اختياري)', budget: 'الميزانية (اختياري)', currency: 'دولار أمريكي أو يوان صيني', phone: 'رقم محلي أو دولي يبدأ بـ +' };
    const optionalFields = `<label>${copy.port}<input name="destinationPort" autocomplete="off"></label><label>${copy.budget}<input name="budget" inputmode="decimal" placeholder="${copy.currency}"></label>`;
    const countryField = lang === 'fr' ? ['Votre pays', 'Algérie'] : ['بلدك', 'الجزائر'];
    const form = panel
      .replace('<input type="hidden" name="country" value="Algeria">', '')
      .replace(/(<label><span>[^<]+<\/span><input name="name" required><\/label>)/, `$1<label><span>${countryField[0]}</span><input name="country" value="${countryField[1]}" required></label>`)
      .replace(/(<form\b[^>]*?)>/, `$1 data-phone-placeholder="${copy.phone}">`)
      .replace(/<label[^>]*><span>[^<]*<\/span><textarea name="message"/, match => optionalFields + match)
      .replace(/(name="model" value=")[^"]*/, '$1' + model)
      .replace(/(name="source_url" value=")[^"]*/, '$1' + contactUrl)
      .replace(/(name="source_page" value=")[^"]*/, '$1' + model);
    html = html.replace(/(<section[^>]+id="quote"[\s\S]*?)<\/div><\/section>/,
      (_, start) => `${start}<div id="contact" class="inquiry-panel">${form}</div></div></section>`);
    html = html.replace(/<a class="quote-link" href="\/(?:fr|ar)\/export-cars-from-china-to-algeria\.html#contact">[^<]*<\/a>/, '');
    html = html.replace(/(<body[^>]+)>/, '$1 data-lightweight-page>');
    html = html.replace('</body>', '<script defer src="/script.js"></script></body>');
  }
  if (coolrayLanding) {
    const messages = {
      en: ['Please confirm availability and the FOB China price.', 'Please quote CIF for my destination port, including freight and insurance.'],
      fr: ['Merci de confirmer la disponibilité et le prix FOB Chine.', 'Merci de chiffrer le prix CIF pour mon port, fret et assurance compris.'],
      ar: ['يرجى تأكيد التوفر وسعر FOB من الصين.', 'يرجى إرسال سعر CIF لميناء الوصول شاملاً الشحن والتأمين.']
    }[lang];
    const statusLabels = lang === 'fr' ? ' data-submitting-label="Envoi en cours…" data-error-label="Échec de l’envoi. Réessayez ou contactez notre équipe."' : '';
    html = html.replace('<input type="hidden" name="market_country" value="Algeria">', '<input type="hidden" name="market_country" value="Algeria"><input type="hidden" name="market" value="Algeria">')
      .replace(/<form\b/, `<form data-coolray-inquiry data-default-phone-country="DZ" data-fob-message="${escape(messages[0])}" data-cif-message="${escape(messages[1])}"${statusLabels}`)
      .replace(/(<textarea name="message"[^>]*>)[\s\S]*?<\/textarea>/, `$1${escape(messages[0])}</textarea>`)
      .replace(/(<button[^>]*?) type="submit"/, '$1 data-inquiry-submit type="submit"');
  }
  if (!html.includes('id="contact"') || !/<h1\b[^>]*>/.test(html)) throw Error(`Missing quote section or heading: ${file}`);
  const actions = placement => `<div class="sales-actions${placement === 'mobile' ? ' sales-actions--mobile' : ''}"><a class="sales-actions__link sales-actions__quote" href="#quote-form" data-sales-quote${sold ? ' data-sold' : ''}>${sold ? 'Ask about similar cars' : quoteLabel}</a>${chat(model, chatLabel, placement, market)}</div>`;
  // Existing WhatsApp links within the selected pages should open the same chat.
  html = html.replace(/<a\b([^>]+)>([\s\S]*?)<\/a>/g, (all, attrs, content) => {
    if (!/href="(?:https:\/\/wa\.me\/|#contact-whatsapp)/.test(attrs) || /floating-whatsapp-btn/.test(attrs)) return all;
    return chat(model, chatLabel, 'inline', market);
  });
  // On the English campaign landing and contact page the new pair replaces the old hero buttons.
  if (file === 'contact.html' || file === 'landing/geely-coolray-exporter-china/index.html' || file === 'index.html') {
    html = html.replace(/<div class="hero-actions">[\s\S]*?<\/div>/, old =>
      file === 'index.html' ? old.replace(/<a\b(?![^>]*href="#new-cars")[^>]*>[\s\S]*?<\/a>/g, '') : '');
  }
  html = html
    .replace(/<form class="inquiry-form\b/, '<form id="quote-form" class="inquiry-form')
    .replace(/(<body[^>]+class=")([^"]+)/, '$1$2 sales-actions-page')
    .replace(/<\/h1>/, '</h1>' + actions('hero'))
    .replace('</head>', `<link rel="stylesheet" href="${css}"></head>`)
    .replace('</body>', `${coolrayLanding ? '<div class="coolray-desktop-chat">' + chat(model, chatLabel, 'desktop_float', market) + '</div>' : ''}${actions('mobile')}<script defer src="${js}"></script></body>`);
  write(file, html);
}
console.log(`Installed sales actions on ${new Set(paths).size} pages.`);
