const fs = require('node:fs');
const path = require('node:path');

const routes = {
  arAlgeria: '/ar/export-cars-from-china-to-algeria.html',
  arCif: '/ar/landing/cif-car-price-to-algiers/',
  k1: '/bestune-k1-europe.html',
  shortRange: '/bestune-yueyi-03-2026-445km-zhixuan-edition.html',
  longRange: '/bestune-yueyi-03-2026-565km-xinxiang-edition.html',
  air: '/bestune-yueyi-08-2026-pure-electric-565-air.html',
  buy: '/buy-cars-from-china.html',
  newCars: '/china-new-car-exporter.html',
  algeria: '/export-cars-from-china-to-algeria.html',
  libya: '/export-cars-from-china-to-libya.html',
  jinzhi: '/gac-trumpchi-gs3-2026-270t-dynamic-smart-edition.html',
  jinxiang: '/gac-trumpchi-gs3-2026-270t-jingxiang-edition.html',
  sunroof: '/geely-coolray-automatic-super-power-edition-with-sunroof.html',
  solidRoof: '/geely-coolray-automatic-super-power-edition-without-sunroof.html',
  starship: '/geely-xingjian-7-leading-edition-135km-qianli-haohan-h3.html',
  honda: '/honda-used-cars-china.html',
  kia: '/kia-kx1-2021-with-sunroof.html',
  channels: '/landing/algeria-car-importer-channels/',
  asia: '/landing/china-car-exporter-for-central-asia/',
  westAfrica: '/landing/china-used-cars-export-to-west-africa/',
  mg: '/mg5-85900-rmb.html',
  corolla: '/toyota-corolla-hybrid-2026-1-8l-elite-edition.html',
  phev: '/used-bestune-yueyi-07-2025.html',
  fit: '/used-honda-fit-2021-001.html',
  rav4: '/used-toyota-rav4-2024-001.html',
  cross: '/used-vw-t-cross-2024-001.html',
  tacqua: '/used-vw-tacqua-2023-001.html',
  arGeely: '/ar/landing/geely-binyue-export-algeria/',
  cif: '/landing/cif-car-price-to-algiers/',
  algiers: '/landing/china-cars-for-algeria-importers/',
  binyue: '/landing/geely-binyue-export-algeria/',
  usedDZ: '/landing/used-cars-export-to-algeria/',
  africa: '/export-cars-from-china-to-africa.html',
  ghana: '/export-cars-from-china-to-ghana.html',
  ivory: '/export-cars-from-china-to-ivory-coast.html',
  central: '/export-cars-from-china-to-central-asia.html',
  kazakh: '/export-cars-from-china-to-kazakhstan.html',
  uzbek: '/export-cars-from-china-to-uzbekistan.html',
  home: '/',
  importer: '/car-importer-center.html',
  used: '/used-cars.html',
  catalogue: '/new-cars.html',
  brand: '/bestune-car-exporter-china.html',
  yueyi: '/bestune-yueyi-03-wholesale.html',
  plus: '/bestune-yueyi-08-2026-pure-electric-565-plus.html',
  pony: '/bestune-xiaoma-2026-222km-shanyaoma-edition.html',
  geely: '/landing/geely-car-exporter-china/',
  mgDealer: '/landing/mg-car-exporter-china/',
  mgOther: '/mg5-67900-rmb.html',
  usedToyota: '/used-toyota-corolla-2023-001.html',
  process: '/export-process.html',
  usedEV: '/used-electric-cars-from-china.html',
  usedGuide: '/china-used-car-exporter.html',
  arAfrica: '/ar/export-cars-from-china-to-africa.html',
};

// Each entry describes one buying decision. Model facts come from the linked
// listings. Stock-dependent features stay questions for the supplier.
const guides = {
  arAlgeria: [
    'ما الذي يختلف بين كولراي الجديدة وT-Cross المستعملة؟',
    'في كولراي الأوتوماتيكية، اطلب صورة للسقف من الخارج وصورة لأزرار التحكم من الداخل لتمييز الفئة بفتحة سقف عن الفئة ذات السقف الثابت. أما سيارة T-Cross المعروضة بمحرك 1.5 لتر، فطابق رقم الهيكل في تقرير الفحص مع وثيقة التسجيل، وتحقق مع المخلّص في الجزائر من أهلية السيارة قبل الحجز.',
    { arGeely: 'فئات جيلي كولراي', arCif: 'حساب التكلفة إلى ميناء الجزائر', cross: 'مواصفات T-Cross بالإنجليزية' }
  ],
  arCif: [
    'ما المبلغ الذي يبقى بعد وصول السيارة؟',
    'اطلب من وكيلك في الجزائر تقديراً مستقلاً لمصاريف الميناء والتخليص والنقل إلى مدينتك. ضع كل بند بجانب عرض المورد وحدد ما يشمله العقد بالفعل. إذا تغيّر عدد السيارات، أعد حساب تكلفة الوحدة قبل مقارنة العرضين.',
    { arAlgeria: 'اختيار السيارة المناسبة', arGeely: 'مقارنة أسعار فئات كولراي' }
  ],
  algeria: [
    'Coolray or used T-Cross for an Algiers order?',
    'For a new automatic Coolray, specify a solid roof or a sunroof and request a matching interior photo. For the used 1.5L T-Cross, match the production plate, first registration and inspection report to one VIN. Have your local broker check the exact vehicle before reserving it. Compare the two offers for the same shipment size and arrival port.',
    { solidRoof: 'Coolray with a solid roof', sunroof: 'Coolray with a sunroof', cross: '2024 T-Cross 1.5L', channels: 'Check an Algerian listing' }
  ],
  channels: [
    'Compare the price at the same handover point',
    'Put the local delivery price in one column. In the other, start with the CIF offer to Algiers and add only the destination costs your local agent confirms are excluded. Leave a missing charge open until you have a figure for it. Record both quote dates and the currency used.',
    { cif: 'CIF Algiers breakdown', algeria: 'Algeria model selection', binyue: 'Binyue trim guide' }
  ],
  sunroof: [
    'Which roof does this automatic Coolray have?',
    'This Super Power listing specifies a sunroof. If your customer expects panoramic glass, ask for a view from the rear seats showing the full glass area and a short clip of the opening mechanism. Keep the roof description on the order line alongside the automatic gearbox and exterior colour.',
    { solidRoof: 'Compare the solid-roof automatic', binyue: 'Algeria trim comparison' }
  ],
  solidRoof: [
    'How to specify the automatic Coolray without a sunroof',
    'A closed sunshade can make a glass roof look solid in a cabin photo. Ask for an overhead view of the painted roof and a photo of the gear selector on the same car. For mixed orders, list the number of solid-roof automatics separately so a manual or sunroof version cannot be substituted unnoticed.',
    { sunroof: 'Compare the sunroof automatic', algeria: 'Plan an Algeria order' }
  ],
  cross: [
    'T-Cross 1.5L or TACQUA 200TSI?',
    'The T-Cross listed here has a naturally aspirated 1.5L engine and an automatic gearbox. The TACQUA comparison car uses a turbocharged 1.2L engine with DSG. For an Algiers inquiry, request a photo of the April 2024 production plate and the first registration record separately. Ask your broker to review both dates for the specific VIN.',
    { tacqua: 'TACQUA 200TSI DSG', usedDZ: 'Used cars for Algeria', channels: 'Compare a local offer' }
  ],
  tacqua: [
    'Which production date applies to your TACQUA?',
    'The 200TSI DSG listing spans production from April 2023 to May 2024. Ask for a separate row per VIN showing build month, first registration and odometer reading. Match the service record and a low-speed shift video to that row before comparing this turbo model with the 1.5L T-Cross.',
    { cross: 'T-Cross 1.5L automatic', usedGuide: 'Used vehicle export process' }
  ],
  fit: [
    'Check the September 2021 Fit before comparing mileage',
    'For this 1.5L CVT, match the odometer photo with the most recent dated service entry. Ask for a cold start and a short drive showing engagement from park into drive. For a batch purchase, request the same evidence for each car, even when the exterior colour is identical.',
    { honda: 'Compare used Hondas', usedGuide: 'Used car sourcing' }
  ],
  rav4: [
    'Identify the 2WD Plus in a mixed RAV4 batch',
    'The listing covers production from April 2024 through June 2025. Specify 2.0L CVT, 2WD Plus on each line and ask for the production label and drivetrain record for that VIN. Compare tyre wear, underbody photos and mileage on cars built in the same period before choosing between them.',
    { usedToyota: 'Used Corolla comparison', corolla: 'New Corolla Hybrid', used: 'Used car inventory' }
  ],
  shortRange: [
    'When does the 445 km Zhixuan suit a fleet?',
    'The Zhixuan pairs a 48.35 kWh LFP battery with a 122 kW motor. A fleet returning to a depot each night can compare its longest shift and charging window against that pack. Ask for a photo of the charging inlet and confirm the depot connection. The 445 km figure is a CLTC rating, so allow for weather and air conditioning.',
    { longRange: '565 km Xinxiang battery', yueyi: 'Yueyi 03 fleet options' }
  ],
  longRange: [
    'What does the 565 km Xinxiang add?',
    'Compared with the 445 km Zhixuan, the listed battery rises from 48.35 to 61.47 kWh while motor power stays at 122 kW. Check whether the extra capacity covers a second shift on your route. If you plan to use the listed 3.3 kW external power output, ask which adapter comes with the car.',
    { shortRange: '445 km Zhixuan', air: 'Yueyi 08 565 Air' }
  ],
  air: [
    'Distinguish the Yueyi 08 565 Air from the 565 Plus',
    'Both names contain 565. Ask for the factory configuration sheet marked Pure Electric 565 Air and compare it with the Plus sheet line by line. Mark the seat adjustment, parking cameras and charging accessories your customer requires. Request photos for any item missing from the sheet.',
    { plus: 'Yueyi 08 565 Plus', longRange: 'Yueyi 03 565 Xinxiang' }
  ],
  phev: [
    'How to read a used Yueyi 07 battery report',
    'The 210 km figure describes the CLTC electric rating when new. Ask for the battery diagnostic date, VIN and odometer together, then compare a charging session with the displayed state of charge before and after it. Review the petrol engine service record separately, even for a car driven mainly on electric power.',
    { usedEV: 'Used electrified cars', longRange: 'Pure electric Yueyi 03' }
  ],
  k1: [
    'Matching a K1 to a European city fleet',
    'If a supplier uses the names Pony or Xiaoma, ask for the model code and seating layout on the proposed K1. Compare the charging connector and cable with your depot equipment. Ask the local registration office to check the documents for that exact variant before planning a trial fleet around the 222 km CLTC figure.',
    { pony: 'China-market 222 km listing', brand: 'Bestune vehicle range' }
  ],
  jinzhi: [
    'Identifying the GS3 270T Jinzhi on an order sheet',
    'A quote labelled only GS3 270T leaves the trim open. Attach the Jinzhi equipment sheet and mark which parking aids and cabin controls your buyer expects. Request a dashboard photo with the display switched on and match the trim code before comparing the offer with Jinxiang.',
    { jinxiang: 'GS3 270T Jinxiang', newCars: 'New car order checklist' }
  ],
  jinxiang: [
    'Compare a Jinxiang offer with the Jinzhi trim',
    'Start with the 2026 Jinxiang factory code and a list of equipment included in the base offer. Ask the supplier to separate factory options from dealer additions, particularly wheels and upholstery. Compare the two 270T quotes in the same colour with the same accessories included.',
    { jinzhi: 'GS3 270T Jinzhi', catalogue: 'Browse new vehicles' }
  ],
  starship: [
    'Confirm the Starship 7 Leading Edition and H3 package',
    'Request the factory option list showing both the 135KM Leading Edition and Qianli Haohan H3. Ask the supplier to identify functions that depend on a local account, maps or network access and demonstrate the features needed in your market. Check the charging inlet against your intended equipment.',
    { geely: 'Geely model guide', phev: 'Used Yueyi 07 PHEV' }
  ],
  kia: [
    'Inspecting a 2021 white KX1 offered as new',
    'Check the build date, registration history and storage record separately. Ask for tyre date codes, a recent starter battery test and a video of the sunroof opening and closing. A low odometer reading alone tells you little about time spent in storage.',
    { newCars: 'Confirm new vehicle details', sunroof: 'Coolray sunroof alternative' }
  ],
  mg: [
    'How to distinguish the two MG5 listings',
    'The 85,900 RMB reference identifies this catalogue entry. Request its model year, transmission and factory trim code alongside the 67,900 RMB entry. Keep the quoted export amount and the domestic reference in separate columns, then check which equipment accounts for the difference.',
    { mgOther: 'Other MG5 listing', mgDealer: 'MG export options' }
  ],
  corolla: [
    'Verify the Corolla 1.8L Dual Hybrid Elite',
    'Ask for the hybrid system identification and a photo of the instrument cluster in ready mode. Compare the Elite equipment list with the petrol or used Corolla your buyer has in mind. For fleet orders, confirm the local availability of hybrid diagnostics and replacement parts before choosing the service plan.',
    { usedToyota: 'Used Corolla 2023', rav4: 'RAV4 2WD Plus' }
  ],
  honda: [
    'How to shortlist used Honda Fit units',
    'Group the offers by production month and gearbox, then compare mileage against the date of the last service. For a 1.5L CVT, request the transmission service entry and photos of the boot floor and rear opening. Keep cars with incomplete records separate until you can compare the inspection results.',
    { fit: '2021 Fit 1.5L CVT', used: 'Other used cars' }
  ],
  buy: [
    'What to send when you only have a local advertisement',
    'Start with the listing link or a screenshot showing the model year and trim. Identify one feature you cannot change and one you would trade for earlier delivery. Include your quantity and handover point. For used cars add a mileage ceiling, and for new cars specify whether colour substitutions are acceptable.',
    { newCars: 'New vehicle orders', honda: 'Used Honda checks', process: 'Export steps' }
  ],
  newCars: [
    'Protect the agreed specification across a batch',
    'Ask for a sample order line with the factory code, model year, exterior and interior colours, and included accessories. For example, two GS3 offers can both say 270T while referring to different trims. Approve an example configuration before splitting quantities by colour and checking the production dates.',
    { jinzhi: 'GS3 Jinzhi', jinxiang: 'GS3 Jinxiang', kia: 'KX1 storage checks' }
  ],
  libya: [
    'Comparing delivery to Tripoli and Misrata',
    'Ask the forwarder to check both ports for the same loading week and origin. Record whether each option involves a transfer and where the shipping quote ends. Add the local agent’s handling estimate and the onward trip to your showroom before choosing a port.',
    { africa: 'African destinations', buy: 'Prepare a vehicle request' }
  ],
  asia: [
    'Where does the overland quotation end?',
    'For a vehicle collected at a border terminal, ask who arranges unloading and the next carrier. For delivery to Almaty or Tashkent, request a separate onward transport line. Compare the same handover points and ask who records vehicle condition at each transfer.',
    { kazakh: 'Kazakhstan routes', uzbek: 'Uzbekistan routes', central: 'Central Asia markets' }
  ],
  westAfrica: [
    'Comparing a used-car batch for Tema or Abidjan',
    'Build a list by VIN, first registration, mileage and inspection grade. Ask your agent at each destination to review the same list before comparing freight. If a unit is removed, request a revised loading plan and per-car freight estimate for the remaining vehicles.',
    { ghana: 'Ghana sourcing', ivory: 'Côte d’Ivoire sourcing', fit: 'Used Honda Fit' }
  ]
};

// Existing catalogue and market pages provide direct, crawlable wayfinding.
const links = {
  home: ['Vehicle buying guides', { algeria: 'Compare cars for Algeria', buy: 'Buy from China', newCars: 'New car orders' }],
  arAfrica: ['شراء السيارات للجزائر', { arAlgeria: 'كولراي أم T-Cross؟', arCif: 'الشحن والتأمين إلى ميناء الجزائر' }],
  importer: ['Compare offers by destination', { channels: 'Algerian listings', libya: 'Libyan ports', asia: 'Central Asia handover points', westAfrica: 'West African ports' }],
  algiers: ['Before accepting an Algeria offer', { channels: 'Verify a local listing', algeria: 'Choose a model', cross: 'Used T-Cross' }],
  africa: ['Plan delivery by port', { libya: 'Tripoli or Misrata', westAfrica: 'Tema or Abidjan', algeria: 'Algiers' }],
  central: ['Compare inland delivery terms', { asia: 'Border or city handover', buy: 'Prepare a sourcing request' }],
  catalogue: ['Compare model specifications', { jinzhi: 'GS3 Jinzhi', jinxiang: 'GS3 Jinxiang', kia: 'Kia KX1', corolla: 'Corolla Hybrid Elite', mg: 'MG5 trim check' }],
  used: ['Used car inspection guides', { fit: 'Fit CVT', rav4: 'RAV4 2WD', cross: 'T-Cross', tacqua: 'TACQUA DSG', phev: 'Yueyi 07 PHEV' }],
  usedGuide: ['Choose a used vehicle', { honda: 'Honda selection', rav4: 'Toyota RAV4', tacqua: 'Volkswagen TACQUA' }],
  brand: ['Bestune battery and charging guides', { k1: 'K1 for Europe', shortRange: '03 Zhixuan', longRange: '03 Xinxiang', air: '08 565 Air', phev: 'Used 07' }],
  geely: ['Check Geely equipment', { sunroof: 'Coolray with sunroof', solidRoof: 'Coolray without sunroof', starship: 'Starship 7 H3' }]
};

const fileFor = url => url.slice(1) + (url.endsWith('/') ? 'index.html' : '');
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function render(key, html) {
  const [heading, copy, targets] = guides[key] || [links[key][0], '', links[key][1]];
  const anchors = Object.entries(targets).map(([name, label]) => {
    if (!routes[name] || name === key) throw new Error('Invalid buyer link: ' + name);
    return `<a href="${routes[name]}">${escape(label)}</a>`;
  }).join('');
  const section = `<section class="seo-section" id="buyer-guide"><div class="container"><h2>${escape(heading)}</h2>${copy ? '<p>' + escape(copy) + '</p>' : ''}<div class="related-links">${anchors}</div></div></section>`;
  const clean = html.replace(/<section class="seo-section" id="buyer-guide">[\s\S]*?<\/section>/g, '');
  // Keep the hero and media together. Show model-specific information ahead
  // of the generic specifications placeholder and leave contact forms intact.
  const anchor = clean.includes('class="seo-section key-specifications-section"')
    ? '<section class="seo-section key-specifications-section"'
    : '<section id="contact"';
  const index = clean.indexOf(anchor);
  if (index < 0) throw new Error('Missing buyer guide placement: ' + key);
  return clean.slice(0, index) + section + clean.slice(index);
}

if (require.main === module) {
  for (const key of [...Object.keys(guides), ...Object.keys(links)]) {
    const file = path.resolve(__dirname, '..', fileFor(routes[key]));
    const html = fs.readFileSync(file, 'utf8');
    const next = render(key, html);
    if (html !== next) fs.writeFileSync(file, next);
  }
}
module.exports = { routes, guides, links, fileFor, render };

