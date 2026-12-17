const header = document.querySelector(".site-header");
const menuToggle = document.querySelector(".menu-toggle");
const mainNav = document.querySelector(".main-nav");
const whatsappDisplayNumber = "+86 18661888866";
const fallbackVehicleInquiry = (() => {
  const text = (value) => {
    if (value && typeof value === "object" && !Array.isArray(value)) return text(value.en || Object.values(value).find(Boolean));
    return String(value || "").replace(/\s+/g, " ").trim();
  };
  const slugify = (value) => text(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const formatVehicleName = (car = {}) => {
    const brand = text(car.brand);
    const name = text(car.title || car.model || car.name || car.id);
    if (!name) return brand || "Vehicle";
    if (!brand || name.toLowerCase().startsWith(brand.toLowerCase())) return name;
    return `${brand} ${name}`;
  };
  const vehicleSlug = (car = {}) => text(car.slug || car.id) || slugify(formatVehicleName(car));
  const vehicleDetailUrl = (car = {}) => `https://zhongguauto.com/${vehicleSlug(car)}.html`;
  const buildVehicleMessage = (car = {}) => {
    const title = formatVehicleName(car);
    const price = text(car.fobPriceDisplay || car.fobNanShaUsd || car.price || car.guidePriceDisplay || car.guidePriceRmb || car.fobRange);
    const url = text(car.detailUrl || car.url) || vehicleDetailUrl(car);
    return [`I am interested in ${title}. Please send me the latest FOB price and stock list.`, `Model: ${title}`, price ? `Price: ${price}` : "", url ? `Page: ${url}` : ""].filter(Boolean).join("\n");
  };
  return { formatVehicleName, vehicleSlug, vehicleDetailUrl, buildVehicleMessage };
})();
const vehicleInquiry = window.ZhongguVehicleInquiry || fallbackVehicleInquiry;
window.trackEvent = window.trackEvent || ((eventName, parameters = {}) => {
  if (typeof window.gtag === "function") window.gtag("event", eventName, parameters);
});
const APP_VERSION = "20260626-data-engine-v1";

const languageOptions = [
  { value: "en", label: "English", dir: "ltr" },
  { value: "ar", label: "\u0627\u0644\u0639\u0631\u0628\u064a\u0629", dir: "rtl" },
  { value: "ru", label: "\u0420\u0443\u0441\u0441\u043a\u0438\u0439", dir: "ltr" },
  { value: "fr", label: "Fran\u00e7ais", dir: "ltr" },
  { value: "es", label: "Espa\u00f1ol", dir: "ltr" }
];

const en = {
  "nav.home": "Home",
  "nav.newCars": "New Cars",
  "nav.usedCars": "Used Cars",
  "nav.brands": "Brands",
  "nav.company": "Company",
  "nav.process": "Export Process",
  "nav.contact": "Contact Us",
  "hero.eyebrow": "Direct sourcing Global shipping Trusted service",
  "hero.title": "Reliable New & Used Cars Exporter from China",
  "hero.subtitle": "Quality vehicles, competitive prices, and dependable export support for dealers and buyers worldwide.",
  "hero.explore": "Explore Vehicles",
  "hero.quote": "Request FOB Quote",
  "hero.statsBrands": "Leading Brands",
  "hero.statsSupport": "Export Support",
  "hero.statsSupportValue": "100%",
  "hero.statsNetwork": "Shipping Network",
  "hero.statsNetworkValue": "Global",
  "brands.eyebrow": "Our partners",
  "brands.title": "Popular Chinese Car Brands",
  "brands.subtitle": "Access a wide selection from trusted manufacturers.",
  "new.eyebrow": "Latest inventory",
  "new.title": "Featured New Cars",
  "new.subtitle": "Factory-fresh vehicles ready for international delivery.",
  "used.eyebrow": "Inspected & verified",
  "used.pageTitle": "Used Cars Available in China",
  "used.pageSubtitle": "Browse imported used-car inventory with photos, videos, mileage, colors, and configuration details.",
  "used.title": "Featured Used Cars",
  "used.subtitle": "Carefully selected vehicles with transparent condition details.",
  "used.viewAll": "View All Used Cars",
  "process.eyebrow": "Simple and transparent",
  "process.title": "Our Export Process",
  "process.subtitle": "From your first inquiry to delivery at your destination port.",
  "process.choose": "Choose a Vehicle",
  "process.chooseText": "Tell us your preferred model, quantity, and destination.",
  "process.confirm": "Confirm & Inspect",
  "process.confirmText": "We confirm specifications and provide condition details.",
  "process.payment": "Payment & Documents",
  "process.paymentText": "Secure payment and complete all export documentation.",
  "process.shipping": "Shipping & Delivery",
  "process.shippingText": "Your vehicle is shipped with regular tracking updates.",
  "contact.eyebrow": "Start your order today",
  "contact.title": "Looking for a Specific Vehicle?",
  "contact.subtitle": "Send us your requirements and receive a competitive export quotation.",
  "contact.whatsapp": "Chat on WhatsApp",
  "form.title": "Inquiry Form",
  "form.name": "Name",
  "form.country": "Country",
  "form.whatsapp": "WhatsApp",
  "form.vehicle": "Interested Model",
  "form.message": "Message",
  "form.submit": "Request FOB Quote",
  "form.success": "Thank you, your inquiry has been received. Our sales team will contact you soon by WhatsApp or email.",
  "footer.tagline": "Reliable vehicles from China, delivered worldwide.",
  "footer.rights": "Zhonggu Auto Export. All rights reserved.",
  "car.used": "Used Car",
  "car.new": "New Car",
  "car.available": "Available for export from China with FOB support",
  "car.fob_price": "FOB Price",
  "car.ask_fob": "Request FOB Quote",
  "company.heroEyebrow": "About Zhonggu Auto Export",
  "company.heroTitle": "Reliable Vehicle Export Partner from China",
  "company.heroSubtitle": "Professional sourcing, inspection, documentation and delivery support for new cars, used vehicles and new energy vehicles.",
  "company.viewVehicles": "View Vehicles",
  "company.legalNameZh": "中谷国际贸易（青岛）有限公司",
  "company.legalNameEn": "Zhonggu International Trade (Qingdao) Co., Ltd.",
  "company.brandName": "Zhonggu Auto Export",
  "company.heroPanelText": "New cars, used vehicles and new energy vehicles for global buyers.",
  "company.trustBadgePilot": "First Batch Used Car Export Pilot Enterprise",
  "company.trustBadgeTax": "A-Class Taxpayer Enterprise",
  "company.trustBadgeExporter": "Government Registered Exporter",
  "company.trustBadgeNetwork": "Full 4S Network Coverage",
  "company.proofPilotTitle": "First-Batch Pilot Enterprise",
  "company.proofPilotText": "One of China's first-batch pilot enterprises for used vehicle export",
  "company.proofTaxTitle": "A-Class Taxpayer",
  "company.proofTaxText": "A-Class taxpayer enterprise with standardized and compliant operations",
  "company.proofRevenueTitle": "USD 100M+",
  "company.proofRevenueText": "Annual vehicle export-related revenue",
  "company.proofNetworkTitle": "Multi-Brand 4S Network",
  "company.proofNetworkText": "Volkswagen, SAIC, FAW, Geely, BYD, GAC and other brand resources",
  "company.kpi4s": "Authorized 4S Partners",
  "company.kpiVehicles": "Vehicles Exported",
  "company.kpiCountries": "Countries Covered",
  "company.kpiCapacityValue": "USD 100M+",
  "company.kpiRevenue": "Annual Export Revenue",
  "company.aboutEyebrow": "About Zhonggu Auto Export",
  "company.aboutTitle": "Built for global B2B vehicle export",
  "company.aboutSummary": "Zhonggu International Trade (Qingdao) Co., Ltd. is a China-based professional vehicle export company, serving global dealers and fleet buyers with reliable, compliant, and efficient export solutions.",
  "company.aboutOverviewTitle": "Company Overview",
  "company.aboutIntro": "Zhonggu Auto Export is a China-based professional vehicle export company under Zhonggu International Trade (Qingdao) Co., Ltd.",
  "company.aboutCoreLabel": "Core Strengths",
  "company.aboutCore1": "<strong>First-batch pilot enterprise</strong><br>for used vehicle export in China",
  "company.aboutCore2": "<strong>A-Class taxpayer enterprise</strong><br>with compliant operations",
  "company.aboutCore3": "<strong>Multi-brand &amp; network</strong><br>covering Volkswagen, SAIC, FAW, Geely, BYD and GAC",
  "company.aboutCore4": "<strong>Professional inspection and export coordination system</strong>",
  "company.aboutMission": "With over USD 100M annual export-related revenue, we serve global dealers and fleet buyers with stable and efficient export solutions. Mission: connect global buyers with high-quality Chinese vehicles through trusted sourcing and reliable delivery.",
  "company.coreCapabilitiesTitle": "Core Capabilities",
  "company.miniExportTitle": "Export Capability",
  "company.miniExportText": "Certified export documentation<br>Compliance-ready sourcing",
  "company.miniDealerTitle": "Dealer Network",
  "company.miniDealerText": "45+ active sourcing system<br>Multi-brand coverage",
  "company.miniInspectionTitle": "Inspection System",
  "company.miniInspectionText": "Pre-shipment inspection<br>Condition verification",
  "company.miniLogisticsTitle": "Logistics System",
  "company.miniLogisticsText": "Global shipping coordination<br>Export delivery support",
  "company.networkEyebrow": "Brand & 4S Store Network",
  "company.networkTitle": "Multi-brand sourcing supported by dealership resources",
  "company.networkText": "Our dealership and 4S store resources allow us to provide reliable vehicle sourcing, condition verification and after-sales coordination.",
  "company.mediaEyebrow": "Media Section",
  "company.mediaTitle": "Company Strength Display",
  "company.mediaSubtitle": "Trusted Export Infrastructure",
  "company.mediaText": "Based on real export operations and dealership supply chain",
  "company.mediaPreparation": "Vehicle Preparation",
  "company.mediaInspection": "Pre-Shipment Inspection",
  "company.mediaDelivery": "Vehicle Transport",
  "company.mediaLoading": "Stockyard Overview",
  "company.videoEyebrow": "Company Videos",
  "company.videos": "Company Videos",
  "company.videoText": "Operational footage from live export workflow",
  "company.videoCategoryInspection": "Inspection",
  "company.videoCategoryLoading": "Loading",
  "company.videoCard1Title": "Pre-shipment Vehicle Inspection",
  "company.videoCard1Text": "Inspection and preparation footage from the export yard.",
  "company.videoCard2Title": "International Export Loading Process",
  "company.videoCard2Text": "Loading and delivery footage from the export dock.",
  "company.ctaTitle": "Ready to source vehicles from China?",
  "company.ctaSubtitle": "Send your vehicle requirements and destination port information. Our export team will prepare a practical sourcing and FOB quotation plan.",
  "company.sendInquiry": "Send Inquiry",  "car.year": "Year"
};

const i18n = {
  en,
  fr: {
    ...en,
    "nav.home": "Accueil",
    "nav.newCars": "Voitures neuves",
    "nav.usedCars": "Voitures d'occasion",
    "nav.brands": "Marques",
    "nav.company": "Entreprise",
    "nav.process": "Processus d'exportation",
    "nav.contact": "Contact",
    "hero.eyebrow": "Approvisionnement direct Expedition mondiale Service fiable",
    "hero.title": "Exportateur fiable de voitures neuves et d'occasion depuis la Chine",
    "hero.subtitle": "Vehicules de qualite, prix competitifs et support export fiable pour les concessionnaires internationaux.",
    "hero.explore": "Voir les vehicules",
    "hero.quote": "Obtenir le prix FOB",
    "hero.statsBrands": "Marques principales",
    "hero.statsSupport": "Support export",
    "hero.statsNetwork": "Reseau d'expedition",
    "brands.eyebrow": "Nos partenaires",
    "brands.title": "Marques automobiles chinoises populaires",
    "brands.subtitle": "Accedez a une large selection de constructeurs reconnus.",
    "new.eyebrow": "Inventaire recent",
    "new.title": "Voitures neuves en vedette",
    "new.subtitle": "Vehicules neufs prets pour la livraison internationale.",
    "used.eyebrow": "Inspecte et verifie",
    "used.pageTitle": "Voitures d'occasion disponibles en Chine",
    "used.pageSubtitle": "Consultez les vehicules avec photos, videos, kilometrage, couleurs et details.",
    "used.title": "Voitures d'occasion en vedette",
    "used.subtitle": "Vehicules selectionnes avec informations de condition transparentes.",
    "used.viewAll": "Voir toutes les occasions",
    "process.eyebrow": "Simple et transparent",
    "process.title": "Notre processus d'exportation",
    "process.subtitle": "De votre premiere demande a la livraison au port de destination.",
    "process.choose": "Choisir un vehicule",
    "process.chooseText": "Indiquez le modele, la quantite et la destination souhaites.",
    "process.confirm": "Confirmer et inspecter",
    "process.confirmText": "Nous confirmons les specifications et fournissons les details d'etat.",
    "process.payment": "Paiement et documents",
    "process.paymentText": "Paiement securise et preparation des documents d'exportation.",
    "process.shipping": "Expedition et livraison",
    "process.shippingText": "Votre vehicule est expedie avec des mises a jour regulieres.",
    "contact.eyebrow": "Commencez votre commande",
    "contact.title": "Vous cherchez un vehicule precis ?",
    "contact.subtitle": "Envoyez vos besoins et recevez une offre export competitive.",
    "contact.whatsapp": "Discuter sur WhatsApp",
    "form.title": "Formulaire de demande",
    "form.name": "Nom",
    "form.country": "Pays",
    "form.whatsapp": "WhatsApp",
    "form.vehicle": "Modele recherche",
    "form.message": "Message",
    "form.submit": "Envoyer la demande",
    "form.success": "Merci, votre demande a ete recue. Notre equipe vous contactera bientot par WhatsApp ou e-mail.",
    "footer.tagline": "Vehicules fiables depuis la Chine, livres dans le monde entier.",
    "footer.rights": "Zhonggu Auto Export. Tous droits reserves.",
    "car.used": "Occasion",
    "car.new": "Neuf",
    "car.available": "Disponible a l'export depuis la Chine avec support FOB",
    "car.fob_price": "Prix FOB",
    "car.ask_fob": "Demander le prix FOB",
    "car.year": "Annee"
  },
  ar: { ...en, "nav.home": "\u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629", "nav.newCars": "\u0633\u064a\u0627\u0631\u0627\u062a \u062c\u062f\u064a\u062f\u0629", "nav.usedCars": "\u0633\u064a\u0627\u0631\u0627\u062a \u0645\u0633\u062a\u0639\u0645\u0644\u0629", "nav.brands": "\u0627\u0644\u0639\u0644\u0627\u0645\u0627\u062a", "nav.company": "\u0627\u0644\u0634\u0631\u0643\u0629", "nav.process": "\u0639\u0645\u0644\u064a\u0629 \u0627\u0644\u062a\u0635\u062f\u064a\u0631", "nav.contact": "\u0627\u062a\u0635\u0644 \u0628\u0646\u0627" },
  ru: { ...en, "nav.home": "\u0413\u043b\u0430\u0432\u043d\u0430\u044f", "nav.newCars": "\u041d\u043e\u0432\u044b\u0435 \u0430\u0432\u0442\u043e", "nav.usedCars": "\u0410\u0432\u0442\u043e \u0441 \u043f\u0440\u043e\u0431\u0435\u0433\u043e\u043c", "nav.brands": "\u0411\u0440\u0435\u043d\u0434\u044b", "nav.company": "\u041a\u043e\u043c\u043f\u0430\u043d\u0438\u044f", "nav.process": "\u041f\u0440\u043e\u0446\u0435\u0441\u0441 \u044d\u043a\u0441\u043f\u043e\u0440\u0442\u0430", "nav.contact": "\u041a\u043e\u043d\u0442\u0430\u043a\u0442\u044b" },  es: { ...en, "nav.home": "Inicio", "nav.newCars": "Autos nuevos", "nav.usedCars": "Autos usados", "nav.brands": "Marcas", "nav.company": "Empresa", "nav.process": "Proceso de exportacion", "nav.contact": "Contacto" }
};


Object.assign(i18n.ar, {
  "hero.eyebrow": "توريد مباشر · شحن عالمي · خدمة موثوقة",
  "hero.title": "مصدّر موثوق للسيارات الجديدة والمستعملة من الصين",
  "hero.subtitle": "سيارات عالية الجودة وأسعار تنافسية ودعم تصدير موثوق للتجار والمشترين حول العالم.",
  "hero.explore": "تصفح السيارات", "hero.quote": "اطلب عرض سعر FOB",
  "hero.statsBrands": "علامات تجارية رائدة", "hero.statsSupport": "دعم التصدير", "hero.statsNetwork": "شبكة الشحن", "hero.statsNetworkValue": "عالمية",
  "brands.eyebrow": "شركاؤنا", "brands.title": "علامات سيارات صينية معروفة", "brands.subtitle": "تشكيلة واسعة من الشركات المصنّعة الموثوقة.",
  "new.eyebrow": "أحدث المخزون", "new.title": "سيارات جديدة مميزة", "new.subtitle": "سيارات جديدة جاهزة للشحن الدولي.",
  "used.eyebrow": "فحص وتحقق", "used.title": "سيارات مستعملة مميزة", "used.subtitle": "سيارات مختارة بعناية مع تفاصيل واضحة عن حالتها.", "used.viewAll": "عرض جميع السيارات المستعملة",
  "process.eyebrow": "خطوات واضحة", "process.title": "عملية التصدير", "process.subtitle": "من استفسارك الأول إلى التسليم في ميناء الوجهة.",
  "process.choose": "اختر السيارة", "process.chooseText": "أخبرنا بالطراز والكمية والوجهة المطلوبة.",
  "process.confirm": "التأكيد والفحص", "process.confirmText": "نؤكد المواصفات ونقدم تفاصيل حالة السيارة.",
  "process.payment": "الدفع والمستندات", "process.paymentText": "إتمام الدفع ومستندات التصدير.",
  "process.shipping": "الشحن والتسليم", "process.shippingText": "شحن سيارتك مع تحديثات منتظمة.",
  "contact.eyebrow": "ابدأ طلبك", "contact.title": "هل تبحث عن سيارة محددة؟", "contact.subtitle": "أرسل متطلباتك للحصول على عرض سعر للتصدير.", "contact.whatsapp": "تواصل عبر واتساب",
  "form.title": "نموذج الاستفسار", "form.name": "الاسم", "form.country": "بلد العميل", "form.whatsapp": "واتساب", "form.vehicle": "الطراز المطلوب", "form.message": "الرسالة", "form.submit": "اطلب عرض سعر FOB",
  "form.success": "شكراً، تم استلام استفسارك. سيتواصل معك فريق المبيعات عبر واتساب أو البريد الإلكتروني.",
  "footer.tagline": "سيارات موثوقة من الصين إلى مختلف أنحاء العالم.", "footer.rights": "Zhonggu Auto Export. جميع الحقوق محفوظة.",
  "car.new": "سيارة جديدة", "car.used": "سيارة مستعملة", "car.fob_price": "سعر FOB", "car.ask_fob": "اطلب عرض سعر FOB", "car.year": "السنة"
});

Object.assign(i18n.en, {
  "menu.open": "Open navigation",
  "menu.close": "Close navigation",
  "thanks.received": "Inquiry Received",
  "thanks.title": "Thank you for your inquiry.",
  "thanks.text": "Our export team will contact you soon via WhatsApp or email.",
  "thanks.home": "Back to Home",
  "stock.eyebrow": "Request FOB Quote",
  "stock.title": "Check Current Stock",
  "stock.available": "Check Current Availability",
  "stock.new": "Send your destination country and timing. Our sales team will confirm current stock, available colors and FOB export quotation.",
  "stock.used": "Send your destination country and timing. Our sales team will confirm current units, available colors, mileage and export quotation.",
  "form.stockRequest": "Please send current availability, FOB quotation, colors and export timing for {model}."
});
Object.assign(i18n.ru, {
  "form.required": "Заполните это поле.",
  "form.invalidEmail": "Введите действительный адрес электронной почты.",
  "form.title": "Форма запроса",
  "form.name": "Имя",
  "form.country": "Страна",
  "form.vehicle": "Интересующая модель",
  "form.message": "Сообщение",
  "form.submit": "Отправить запрос",
  "form.success": "Спасибо! Мы получили ваш запрос и скоро свяжемся с вами по WhatsApp или электронной почте.",
  "form.budget": "Бюджет (необязательно)",
  "form.port": "Порт назначения (необязательно)",
  "form.phoneExample": "Местный номер или международный номер с +",
  "form.currency": "В долларах США или юанях",
  "form.sending": "Отправляем…",
  "form.error": "Не удалось отправить запрос. Попробуйте ещё раз или свяжитесь с отделом продаж.",
  "menu.open": "Открыть меню",
  "menu.close": "Закрыть меню",
  "thanks.received": "Запрос получен",
  "thanks.title": "Спасибо за ваш запрос!",
  "thanks.text": "Наш отдел экспорта скоро свяжется с вами по WhatsApp или электронной почте.",
  "thanks.home": "На главную",
  "stock.eyebrow": "Запрос цены FOB",
  "stock.title": "Уточнить наличие",
  "stock.available": "Уточнить наличие автомобилей",
  "stock.new": "Укажите страну назначения и нужные сроки. Мы уточним наличие, доступные цвета и экспортную цену FOB.",
  "stock.used": "Укажите страну назначения и нужные сроки. Мы уточним наличие автомобилей, цвета, пробег и экспортную цену.",
  "form.stockRequest": "Сообщите, пожалуйста, о наличии, цене FOB, доступных цветах и сроках экспорта модели {model}."
});
i18n.es = {
  "form.required": "Complete este campo.",
  "form.invalidEmail": "Introduzca una dirección de correo electrónico válida.",
  "form.title": "Formulario de consulta",
  "form.name": "Nombre",
  "form.country": "País",
  "form.vehicle": "Modelo de interés",
  "form.message": "Mensaje",
  "form.submit": "Enviar consulta",
  "form.success": "Gracias. Hemos recibido su consulta y le contactaremos pronto por WhatsApp o correo electrónico.",
  "form.budget": "Presupuesto (opcional)",
  "form.port": "Puerto de destino (opcional)",
  "form.phoneExample": "Número local o internacional con +",
  "form.currency": "En dólares estadounidenses o yuanes",
  "form.sending": "Enviando…",
  "form.error": "No se pudo enviar la consulta. Inténtelo de nuevo o contacte con nuestro equipo de ventas.",
  "menu.open": "Abrir menú",
  "menu.close": "Cerrar menú",
  "thanks.received": "Consulta recibida",
  "thanks.title": "Gracias por su consulta.",
  "thanks.text": "Nuestro equipo de exportación le contactará pronto por WhatsApp o correo electrónico.",
  "thanks.home": "Volver al inicio",
  "stock.eyebrow": "Solicitar cotización FOB",
  "stock.title": "Consultar existencias",
  "stock.available": "Consultar disponibilidad actual",
  "stock.new": "Indique el país de destino y el plazo deseado. Confirmaremos las existencias, los colores disponibles y el precio de exportación FOB.",
  "stock.used": "Indique el país de destino y el plazo deseado. Confirmaremos las unidades disponibles, los colores, el kilometraje y el precio de exportación.",
  "form.stockRequest": "Indiquen la disponibilidad, el precio FOB, los colores y los plazos de exportación del modelo {model}."
};

class DataEngine {
  constructor(source = "/cars.json") {
    this.source = source;
    this.rawCars = null;
  }
  async load() {
    if (this.rawCars) return this.getRawCars();
    const response = await fetch(`${this.source}?v=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`Unable to load ${this.source}`);
    const data = await response.json();
    const cars = Array.isArray(data) ? data
      : Array.isArray(data?.cars) ? data.cars
      : Array.isArray(data?.vehicles) ? data.vehicles
      : Array.isArray(data?.items) ? data.items
      : [];
    const settings = Object.create(null);
    document.querySelectorAll("script[data-catalog-settings]").forEach(el => {
      Object.assign(settings,JSON.parse(el.textContent));
    });
    this.rawCars = cars.map(car => {
      const edit=car.publicOffer?null:settings[car.id];
      const original=car.mainImage || car.image || car.images?.[0] || "";
      if(!edit || edit.sourceCover!==original) return Object.freeze({...car});
      return Object.freeze({...car,catalogCaption:edit.caption,catalogVisible:edit.visible,
        catalogCover:edit.cover,originalCover:original});
    });
    console.info("cars.json loaded", { source: this.source, total: this.rawCars.length });
    return this.getRawCars();
  }
  getRawCars() {
    return (this.rawCars || []).map((car) => ({ ...car }));
  }
  normalizeType(car) {
    if (car?.isUsed === true) return "used";
    if (car?.isUsed === false) return "new";
    const values = [car?.category, car?.type, car?.condition, car?.vehicleType, car?.status].map((value) => String(value || "").trim().toLowerCase());
    if (values.some((value) => value === "used" || value === "used car" || value.includes("used"))) return "used";
    if (values.some((value) => value === "new" || value === "new car" || value.includes("new"))) return "new";
    return "new";
  }
  getNewCars() {
    return this.getRawCars().filter((car) => car.catalogVisible !== false && this.normalizeType(car) === "new");
  }
  getUsedCars() {
    return this.getRawCars().filter((car) => car.catalogVisible !== false && this.normalizeType(car) === "used");
  }
}

class CarService {
  constructor(dataEngine) {
    this.dataEngine = dataEngine;
  }
  async init() {
    await this.dataEngine.load();
    return this;
  }
  getFeaturedNewCars(limit = Infinity) {
    return this.dataEngine.getNewCars().slice(0, limit).map((car) => ({ ...car }));
  }
  getFeaturedUsedCars(limit = Infinity) {
    return this.dataEngine.getUsedCars().slice(0, limit).map((car) => ({ ...car }));
  }
  getCarById(id) {
    return this.dataEngine.getRawCars().find((car) => car.id === id) || null;
  }
  getStats() {
    const rawCars = this.dataEngine.getRawCars();
    return { total: rawCars.length, new: this.dataEngine.getNewCars().length, used: this.dataEngine.getUsedCars().length };
  }
}const state = { language: "en", carService: null };
try {
  if (localStorage.getItem("zhonggu-app-version") !== APP_VERSION) localStorage.setItem("zhonggu-app-version", APP_VERSION);
  const savedLanguage = localStorage.getItem("zhonggu-language");
  if (languageOptions.some((item) => item.value === savedLanguage)) state.language = savedLanguage;
} catch {}

if ("serviceWorker" in navigator) navigator.serviceWorker.getRegistrations().then((items) => items.forEach((item) => item.unregister())).catch(() => {});
if (window.caches?.keys) caches.keys().then((keys) => keys.forEach((key) => caches.delete(key))).catch(() => {});

const companyFallbacks = {
  "company.proofPilotTitle": "First-Batch Pilot Enterprise",
  "company.proofPilotText": "One of China's first-batch pilot enterprises for used vehicle export",
  "company.proofTaxTitle": "A-Class Taxpayer",
  "company.proofTaxText": "A-Class taxpayer enterprise with standardized and compliant operations",
  "company.proofRevenueTitle": "USD 100M+",
  "company.proofRevenueText": "Annual vehicle export-related revenue",
  "company.proofNetworkTitle": "Multi-Brand 4S Network",
  "company.proofNetworkText": "Volkswagen, SAIC, FAW, Geely, BYD, GAC and other brand resources",
  "company.kpi4s": "Authorized 4S Partners",
  "company.kpiVehicles": "Vehicles Exported",
  "company.kpiCountries": "Countries Covered",
  "company.kpiCapacityValue": "USD 100M+",
  "company.kpiRevenue": "Annual Export Revenue"
};
const t = (key) => i18n[state.language]?.[key] || i18n.en[key] || companyFallbacks[key] || "";
const localized = (value, fallback = "") => {
  if (value && typeof value === "object" && !Array.isArray(value)) return value[state.language] || value.en || Object.values(value).find(Boolean) || fallback;
  return value || fallback;
};
const versioned = (url) => url ? `${url}${url.includes("?") ? "&" : "?"}v=${Date.now()}` : "";
const cleanPath = (url) => String(url || "").replace(/^\/+/, "");
const vehicleUrl = (id) => `${id || "vehicle"}.html`;
const escapeHtml = (value) => String(value || "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
const waUrl = (message = "") => `https://wa.me/8618661888866${message ? `?text=${encodeURIComponent(message)}` : ""}`;
const WHATSAPP_CLICK_API = "/api/whatsapp-clicks";
const escapeRegExp = (value) => String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const normalizeVehicleName = (name, brand = "") => {
  const cleanedName = String(name || "").replace(/\s+/g, " ").trim();
  const cleanedBrand = String(brand || "").replace(/\s+/g, " ").trim();
  if (!cleanedName || !cleanedBrand) return cleanedName;
  const brandPrefix = escapeRegExp(cleanedBrand);
  return cleanedName
    .replace(new RegExp(`^${brandPrefix}\\s+(${brandPrefix}\\S*)`, "i"), "$1")
    .replace(new RegExp(`^(${brandPrefix})\\s+\\1\\b`, "i"), "$1")
    .replace(/\s+/g, " ")
    .trim();
};
const vehicleNameFromParts = (brand, model, year = "") => {
  const cleanedBrand = String(brand || "").replace(/\s+/g, " ").trim();
  const cleanedModel = normalizeVehicleName(model, cleanedBrand);
  const startsWithBrand = cleanedBrand && cleanedModel.toLowerCase().startsWith(cleanedBrand.toLowerCase());
  return [startsWithBrand ? "" : cleanedBrand, cleanedModel, year].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
};
const absoluteUrl = (path) => new URL(path || "", window.location.origin).href;
const buildVehicleWhatsappMessage = ({ title, model, year, price, url } = {}) => [
  `I am interested in ${title}. Please send me the latest FOB price and stock list.`,
  title ? `Model: ${title}` : (model ? `Model: ${model}` : ""),
  year ? `Year: ${year}` : "",
  price ? `Price: ${price}` : "",
  url ? `Page: ${url}` : ""
].filter(Boolean).join("\n");
const stockRequest = model => t("form.stockRequest").replace("{model}", () => model);
const updateMenuLabel = () => {
  if (menuToggle) menuToggle.setAttribute("aria-label", t(menuToggle.getAttribute("aria-expanded") === "true" ? "menu.close" : "menu.open"));
};
if(document.querySelector("[data-vehicle-copy]")){
  const requested=new URLSearchParams(location.search).get("lang");
  if(languageOptions.some(item=>item.value===requested))state.language=requested;
}
const applyLanguage = () => {
  document.querySelectorAll("[data-vehicle-copy]").forEach(el=>{
    const languageCopy=JSON.parse(el.dataset.vehicleCopy);
    el.textContent=languageCopy[state.language]||languageCopy.en;
  });
  const meta = languageOptions.find((item) => item.value === state.language) || languageOptions[0];
  document.documentElement.lang = state.language;
  document.documentElement.dir = meta.dir;
  document.querySelectorAll(".language-select").forEach((select) => {
    select.replaceChildren(...languageOptions.map(({ value, label }) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      return option;
    }));
    select.value = state.language;
  });
  document.querySelectorAll("[data-i18n]").forEach((node) => { node.textContent = operationsCopy[state.language]?.[node.dataset.i18n] || sourcingHomeCopy[state.language]?.[node.dataset.i18n] || t(node.dataset.i18n) || node.textContent; });
  document.querySelectorAll("[data-i18n-html]").forEach((node) => { node.innerHTML = t(node.dataset.i18nHtml) || node.innerHTML; });
  document.querySelectorAll("[data-sourcing-link]").forEach((link) => {
    const language = sourcingHomeCopy[state.language] ? state.language : "en";
    link.href = (language === "en" ? "" : "/" + language) + "/car-sourcing";
  });
  document.querySelectorAll(".main-nav a:not(.operations-menu a)").forEach((link) => {
    const href = link.getAttribute("href") || "";
    const key = href.includes("new-cars") || href === "#new-cars" ? "nav.newCars"
      : href.includes("used-cars") ? "nav.usedCars"
      : href.includes("brands") || href === "#brands" ? "nav.brands"
      : href.includes("company") ? "nav.company"
      : href.includes("export-process") || href.includes("process") || href === "#process" ? "nav.process"
      : href.includes("contact") || href === "#contact" ? "nav.contact"
      : href.includes("index") || href === "#home" || href === "index.html" ? "nav.home"
      : "";
    if (key) link.textContent = t(key);
  });
  document.querySelectorAll(".site-footer p").forEach((node) => {
    const yearNode = node.querySelector("#year");
    if (yearNode) {
      const currentYear = yearNode.textContent || String(new Date().getFullYear());
      node.innerHTML = `&copy; <span id="year">${currentYear}</span> ${escapeHtml(t("footer.rights"))}`;
    } else {
      node.textContent = t("footer.tagline");
    }
  });
  document.querySelectorAll(".inquiry-panel h3").forEach((node) => { node.textContent = t("form.title"); });
  document.querySelectorAll(".inquiry-form [name='name']").forEach((input) => { const label = input.closest("label")?.querySelector("span"); if (label) label.textContent = t("form.name"); });
  document.querySelectorAll(".inquiry-form [name='country']").forEach((input) => { const label = input.closest("label")?.querySelector("span"); if (label) label.textContent = t("form.country"); });
  document.querySelectorAll(".inquiry-form [name='whatsapp']").forEach((input) => { const label = input.closest("label")?.querySelector("span"); if (label) label.textContent = t("form.whatsapp"); });
  document.querySelectorAll(".inquiry-form [name='model']").forEach((input) => { const label = input.closest("label")?.querySelector("span"); if (label) label.textContent = t("form.vehicle"); });
  document.querySelectorAll(".inquiry-form [name='message']").forEach((input) => { const label = input.closest("label")?.querySelector("span"); if (label) label.textContent = t("form.message"); });
  document.querySelectorAll(".inquiry-success").forEach((node) => { node.textContent = t("form.success"); });
  document.querySelectorAll(".js-inquiry-cta, .inquiry-submit").forEach((node) => {
    if (node.dataset.staticLabel) {
      node.textContent = node.dataset.staticLabel;
      return;
    }
    node.textContent = node.classList.contains("inquiry-submit") ? t("form.submit") : t("hero.quote");
  });
  document.querySelectorAll("a.whatsapp-btn, .hero-actions a[href*='wa.me']").forEach((node) => { node.textContent = t("contact.whatsapp"); });
  updateMenuLabel();
  document.querySelectorAll("textarea[data-stock-model]").forEach(field => {
    const original = field.defaultValue;
    const translated = stockRequest(field.dataset.stockModel);
    if (field.value === original) field.value = translated;
    field.defaultValue = translated;
  });
  localizePhoneFields();
};
const operationsCopy = {
  "en": {
    "operations.china": "China Operations",
    "operations.hongKong": "Hong Kong Operations",
    "operations.title": "Our International Operations",
    "operations.qingdao": "Qingdao, China",
    "operations.chinaDescription": "Vehicle sourcing, inspection coordination and export execution in mainland China.",
    "operations.chinaLink": "Explore China Operations",
    "operations.hongKongCity": "Hong Kong SAR",
    "operations.hongKongDescription": "International trade, overseas customer support and settlement for its own transactions.",
    "operations.hongKongLink": "Explore Hong Kong Operations"
  },
  "fr": {
    "operations.title": "Nos activités internationales",
    "operations.qingdao": "Qingdao, Chine",
    "operations.china": "Activités en Chine",
    "operations.chinaDescription": "Recherche de véhicules, coordination des inspections et exportation depuis la Chine continentale.",
    "operations.chinaLink": "Découvrir les activités en Chine",
    "operations.hongKongCity": "Hong Kong (RAS)",
    "operations.hongKong": "Activités à Hong Kong",
    "operations.hongKongDescription": "Commerce international, assistance aux clients étrangers et règlement de ses propres transactions.",
    "operations.hongKongLink": "Découvrir les activités à Hong Kong"
  },
  "ar": {
    "operations.title": "عملياتنا الدولية",
    "operations.qingdao": "تشينغداو، الصين",
    "operations.china": "العمليات في الصين",
    "operations.chinaDescription": "توريد المركبات وتنسيق الفحص وتنفيذ التصدير في البر الرئيسي للصين.",
    "operations.chinaLink": "اكتشف عملياتنا في الصين",
    "operations.hongKongCity": "هونغ كونغ",
    "operations.hongKong": "العمليات في هونغ كونغ",
    "operations.hongKongDescription": "التجارة الدولية ودعم العملاء في الخارج وتسوية معاملاتها الخاصة.",
    "operations.hongKongLink": "اكتشف عملياتنا في هونغ كونغ"
  },
  "ru": {
    "operations.title": "Наша международная деятельность",
    "operations.qingdao": "Циндао, Китай",
    "operations.china": "Деятельность в Китае",
    "operations.chinaDescription": "Подбор автомобилей, координация осмотров и экспорт из материкового Китая.",
    "operations.chinaLink": "Подробнее о работе в Китае",
    "operations.hongKongCity": "САР Гонконг",
    "operations.hongKong": "Деятельность в Гонконге",
    "operations.hongKongDescription": "Международная торговля, поддержка зарубежных клиентов и расчёты по собственным сделкам.",
    "operations.hongKongLink": "Подробнее о работе в Гонконге"
  },
  "es": {
    "operations.title": "Nuestras operaciones internacionales",
    "operations.qingdao": "Qingdao, China",
    "operations.china": "Operaciones en China",
    "operations.chinaDescription": "Búsqueda de vehículos, coordinación de inspecciones y exportación desde China continental.",
    "operations.chinaLink": "Ver operaciones en China",
    "operations.hongKongCity": "Hong Kong (RAE)",
    "operations.hongKong": "Operaciones en Hong Kong",
    "operations.hongKongDescription": "Comercio internacional, atención a clientes extranjeros y liquidación de sus propias operaciones.",
    "operations.hongKongLink": "Ver operaciones en Hong Kong"
  }
};
const sourcingHomeCopy = {
  "en": {
    "nav.carSourcing": "Car Sourcing",
    "sourcing.headline": "You Choose. We Inspect. We Export.",
    "sourcing.intro": "Choose a used car in China and send us the listing. We check whether the vehicle can be exported and admitted to your destination before confirming a quote."
  },
  "fr": {
    "nav.carSourcing": "Achat sur demande",
    "sourcing.headline": "Vous choisissez. Nous inspectons. Nous exportons.",
    "sourcing.intro": "Choisissez une voiture d’occasion en Chine et envoyez-nous l’annonce. Nous vérifions les conditions d’exportation et d’admission dans le pays de destination avant de confirmer le devis."
  },
  "ar": {
    "nav.carSourcing": "شراء السيارات بالوكالة",
    "sourcing.headline": "أنت تختار. نحن نفحص ونصدّر.",
    "sourcing.intro": "اختر سيارة مستعملة في الصين وأرسل إلينا رابط الإعلان. نتحقق من أهلية السيارة للتصدير وإمكانية إدخالها إلى بلد الوجهة قبل تأكيد عرض السعر."
  },
  "ru": {
    "nav.carSourcing": "Авто под заказ",
    "sourcing.headline": "Вы выбираете. Мы проверяем и экспортируем.",
    "sourcing.intro": "Выберите автомобиль с пробегом в Китае и пришлите ссылку. Мы проверим возможность экспорта и ввоза в страну назначения до подтверждения предложения."
  },
  "es": {
    "nav.carSourcing": "Compra por encargo",
    "sourcing.headline": "Tú eliges. Inspeccionamos. Exportamos.",
    "sourcing.intro": "Elige un coche usado en China y envíanos el anuncio. Verificamos si el vehículo se puede exportar y admitir en el país de destino antes de confirmar la cotización."
  }
};

const setLanguage = (language) => {
  if (!languageOptions.some((item) => item.value === language)) return;
  state.language = language;
  try { localStorage.setItem("zhonggu-language", language); } catch {}
  if (!document.body.classList.contains("localized-market-page")) applyLanguage();
  renderVehicleGrids();
};
document.querySelectorAll(".language-select").forEach((select) => select.addEventListener("change", () => setLanguage(select.value)));

const onScroll = () => {
  if (!header) return;
  header.classList.toggle("scrolled", window.scrollY > 8 || document.body.classList.contains("used-cars-page") || document.body.classList.contains("company-page") || document.body.classList.contains("seo-page"));
};
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

menuToggle?.addEventListener("click", () => {
  const expanded = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!expanded));
  mainNav?.classList.toggle("open", !expanded);
  updateMenuLabel();
});
const closeMobileMenu = () => {
  menuToggle?.setAttribute("aria-expanded", "false");
  mainNav?.classList.remove("open");
  updateMenuLabel();
};
mainNav?.addEventListener("click", event => {
  if (event.target.closest("a")) closeMobileMenu();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && menuToggle?.getAttribute("aria-expanded") === "true") {
    closeMobileMenu();
    menuToggle.focus();
  }
});

const brandLogos = [["BYD", "images/brand-logos/byd.svg"], ["Geely", "images/brand-logos/geely.svg"], ["SAIC", "images/brand-logos/saic.svg"], ["FAW", "images/brand-logos/faw.png"], ["GAC", "images/brand-logos/gac.png"], ["Volkswagen", "images/brand-logos/volkswagen.svg"]];
document.querySelectorAll("[data-brand-logo-grid]").forEach((grid) => {
  grid.replaceChildren(...brandLogos.map(([name, src]) => {
    const card = document.createElement("article");
    card.className = "brand-card";
    card.innerHTML = `<img src="${src}" alt="${name} car brand for export from China" loading="lazy"><span>${name}</span>`;
    return card;
  }));
});

const handleImageError = (image) => { image.onerror = null; image.src = "/images/hero/hero-car.jpg"; };
const getVehicleTitle = (car = {}) => {
  const brand = localized(car.brand, "");
  const name = localized(car.cardTitle || car.title || car.model) || localized(car.name) || String(car.id || "Vehicle");
  return normalizeVehicleName(name, brand) || vehicleNameFromParts(brand, name) || fallbackVehicleInquiry.formatVehicleName(car);
};
const getVehicleDescription = (car = {}, type = "new") => type === "used" ? "" : (localized(car.shortDescription) || localized(car.description) || localized(car.descriptionShort) || localized(car.configuration) || t("car.available"));
const getVehiclePrice = (car = {}) => localized(car.salePriceDisplay || car.fobPriceDisplay || car.fobNanShaUsd || car.price || car.guidePriceDisplay || car.guidePriceRmb || car.fobRange, "Contact for price");
const getVehicleImage = (car = {}) => cleanPath(localized(car.catalogCover || car.image || car.mainImage || car.thumbnail || (Array.isArray(car.images) ? car.images[0] : ""), "images/hero/hero-car.jpg"));
const getVehicleSlug = (car = {}) => localized(car.slug || car.id) || vehicleInquiry.vehicleSlug?.(car) || fallbackVehicleInquiry.vehicleSlug(car);
const getVehicleHref = (car = {}) => {
  const detailUrl = localized(car.detailUrl || car.canonicalPath || car.urlPath, "");
  if (detailUrl) return /^https?:\/\//i.test(detailUrl) || detailUrl.startsWith("/") ? detailUrl : `/${cleanPath(detailUrl)}`;
  return `/${getVehicleSlug(car)}.html`;
};
const getVehicleLocation = (car = {}) => localized(car.locationDisplay || car.location, "");
const getInventoryBadge = (car = {}) => localized(car.inventoryBadge || car.supplyMode || (car.isBatchInventory ? "Batch Inventory" : ""), "");
const getVehicleMessage = (car = {}, title = "Vehicle", href = "") => {
  try { return vehicleInquiry.buildVehicleMessage({ ...car, title, detailUrl: absoluteUrl(href) }); }
  catch { return buildVehicleWhatsappMessage({ title, model: title, price: getVehiclePrice(car), url: absoluteUrl(href) }); }
};
const setHiddenFieldValue = (form, name, value = "") => {
  if (!form) return null;
  let input = form.querySelector(`[name="${name}"]`);
  if (!input) {
    input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    form.appendChild(input);
  }
  input.value = value || "";
  return input;
};
const prefillInventoryInquiry = (form, data = {}) => {
  if (!form) return;
  if (form.dataset.draftStarted === "true") { form.scrollIntoView({behavior:"smooth"}); return; }
  const title = data.title || data.model || "Vehicle inquiry";
  const modelField = form.elements.namedItem("model");
  const messageField = form.elements.namedItem("message");
  if (modelField) modelField.value = title;
  if (messageField) messageField.value = stockRequest(title);
  setHiddenFieldValue(form, "vehicle_id", data.vehicleId || "");
  setHiddenFieldValue(form, "vehicle_name", title);
  setHiddenFieldValue(form, "model_year", data.year || "");
  setHiddenFieldValue(form, "page_url", data.url ? absoluteUrl(data.url) : window.location.href);
  setHiddenFieldValue(form, "source_url", data.url ? absoluteUrl(data.url) : window.location.href);
  setHiddenFieldValue(form, "lead_source", data.leadSource || "used_car_list");
  setHiddenFieldValue(form, "source", data.leadSource || "used_car_list");
  setHiddenFieldValue(form, "sale_price", data.price || "");
  setHiddenFieldValue(form, "inventory_type", data.inventoryType || "");
  form.scrollIntoView({ behavior: "smooth", block: "start" });
  form.querySelector("input, textarea, select")?.focus({ preventScroll: true });
};

const makeVehicleCard = (car, type = "new") => {
  const brand = localized(car.brand, "Zhonggu Auto Export");
  const model = localized(car.cardTitle || car.model) || localized(car.title) || localized(car.name) || String(car.id || "Vehicle");
  const year = localized(car.year || car.modelYear, "");
  const title = getVehicleTitle(car);
  const displayModel = normalizeVehicleName(model, brand) || title;
  const trim = localized(car.catalogCaption || car.cardSubtitle || car.trimEn || car.configuration || car.transmission, "");
  const transmission = localized(car.transmission || car.fuel, type === "used" ? "" : "New vehicle");
  const mileage = localized(car.mileage, type === "used" ? "" : "New vehicle");
  const price = getVehiclePrice(car);
  const image = getVehicleImage(car);
  const href = getVehicleHref(car);
  const video = type === "used" ? cleanPath(localized((car.videos || [])[0], "")) : "";
  const location = getVehicleLocation(car);
  const inventoryBadge = getInventoryBadge(car);
  const inventoryStatus = localized(car.inventoryStatusLabel || car.inventoryStatusDisplay || car.inventoryStatus, "");
  const message = getVehicleMessage(car, title, href);
  const meta = type === "used"
    ? [year && `${t("car.year")}: ${year}`, mileage, location].filter(Boolean).join(" | ")
    : [year && `${t("car.year")}: ${year}`, location || transmission].filter(Boolean).join(" | ");
  const extraTags = (Array.isArray(car.listingTags) ? car.listingTags : Array.isArray(car.tags) ? car.tags : []).map((item) => localized(item, "")).filter(Boolean);
  const inventoryTags = type === "used"
    ? [inventoryBadge, ...extraTags]
    : [inventoryBadge, inventoryStatus, ...extraTags].filter((item) => !/ample stock|contact us/i.test(item));
  const tagMarkup = inventoryTags.filter(Boolean).length ? `<div class="vehicle-tags">${[...new Set(inventoryTags.filter(Boolean))].map((item) => `<span class="vehicle-tag">${escapeHtml(item)}</span>`).join("")}</div>` : "";
  const description = getVehicleDescription(car, type);
  const inventoryType = localized(car.inventoryType || car.listingType || (car.isBatchInventory ? "batch_inventory" : ""), "");
  const quoteAttrs = `data-title="${escapeHtml(title)}" data-model="${escapeHtml(displayModel)}" data-year="${escapeHtml(year)}" data-price="${escapeHtml(price)}" data-url="${escapeHtml(href)}" data-vehicle-id="${escapeHtml(car.id || "")}" data-lead-source="${type === "used" ? "used_car_list" : "vehicle_card"}" data-inventory-type="${escapeHtml(inventoryType)}"`;
  const card = document.createElement("article");
  card.className = "vehicle-card";
  card.dataset.vehicleId = car.id || "";
  card.innerHTML = `
    <a class="vehicle-image" href="${href}" aria-label="View ${escapeHtml(title)}">
      <img src="${image}" alt="${escapeHtml(title)} ${type === "used" ? "used car" : "new car"} for export from China" loading="lazy">
      <span class="vehicle-badge">${escapeHtml(type === "used" ? t("car.used") : t("car.new"))}</span>
    </a>
    <div class="vehicle-body">
      <p class="vehicle-brand">${escapeHtml(brand)}</p>
      <h3><a href="${href}">${escapeHtml(displayModel)}</a></h3>
      <p class="vehicle-subtitle">${escapeHtml(trim)}</p>
      <p class="vehicle-meta">${escapeHtml(meta)}</p>
      ${tagMarkup}
      ${description ? `<p class="vehicle-description">${escapeHtml(description)}</p>` : ""}
      ${type === "used" ? `<div class="vehicle-media-actions"><a class="media-action-btn" href="${href}">View Details</a>${video ? `<a class="media-action-btn media-action-video" href="${video}" target="_blank" rel="noopener">Play Video</a>` : ""}</div>` : ""}
    </div>
    <div class="vehicle-footer"><div class="price"><small>${escapeHtml(car.publicOffer?car.priceLabel:type === "used" ? "Sale Price" : t("car.fob_price"))}</small><strong>${escapeHtml(price)}</strong></div><a class="vehicle-fob-btn js-inquiry-cta" href="#contact" ${quoteAttrs}>Request FOB Quote</a></div>
  `;
  const img = card.querySelector("img");
  img.addEventListener("error", () => {
    if (car.catalogCover && car.originalCover) {
      img.addEventListener("error", () => handleImageError(img), {once:true});
      img.src = "/" + cleanPath(car.originalCover);
    } else handleImageError(img);
  }, {once:true});
  const quote = card.querySelector(".vehicle-fob-btn");
  quote.dataset.message = message;
  quote.addEventListener("click", (event) => {
    event.preventDefault();
    prefillInventoryInquiry(document.querySelector(".inquiry-form"), {
      title,
      model: displayModel,
      year,
      price,
      url: href,
      vehicleId: car.id || "",
      leadSource: type === "used" ? "used_car_list" : "vehicle_card",
      inventoryType
    });
  });
  return card;
};
const fetchJson = async (url) => {
  const response = await fetch(`${url}?v=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Unable to load ${url}`);
  return response.json();
};
const vehicleGridKind = (grid) => {
  const explicit = String(grid.dataset.vehicleGrid || grid.dataset.carGrid || "").toLowerCase();
  if (explicit.includes("used")) return "used";
  if (explicit.includes("new") || explicit.includes("featured")) return "new";
  if (grid.dataset.usedCarsLimit !== undefined) return "used";
  if (grid.dataset.newCarsLimit !== undefined) return "new";
  const text = [grid.id, grid.className, grid.closest("section")?.id, grid.closest("section")?.className, document.body.className].join(" ").toLowerCase();
  if (text.includes("used")) return "used";
  return "new";
};
const vehicleGrids = (type) => {
  const selectors = ["#featured-cars", "#featured-new-cars", "#new-cars-grid", "#used-cars-grid", ".vehicle-grid", "[data-vehicle-grid]", "[data-car-grid]"];
  const grids = [...new Set(selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector))))].filter((grid) => vehicleGridKind(grid) === type);
  console.info(grids.length ? "render container found" : "render container not found", { type, count: grids.length });
  return grids;
};
const vehicleEmptyState = (message, isError = false) => {
  const node = document.createElement("p");
  node.className = isError ? "vehicle-empty-state vehicle-load-error" : "vehicle-empty-state";
  node.textContent = message;
  return node;
};
const renderCarsIntoGrid = (grid, cars, type) => {
  try {
    const cards = cars.map((car) => {
      try { return makeVehicleCard(car, type); }
      catch (error) { console.warn("Vehicle card render skipped", { type, id: car?.id, error }); return null; }
    }).filter(Boolean);
    if (!cards.length) {
      const message = type === "used"
        ? "Current used car stock list is being updated. Please send your requirements and our team will check available stock."
        : "Current new car stock list is being updated. Please send an inquiry for the latest available vehicles.";
      grid.replaceChildren(vehicleEmptyState(message));
      return;
    }
    grid.replaceChildren(...cards);
  } catch (error) {
    console.error("Vehicle grid render failed", { type, error });
    grid.replaceChildren(vehicleEmptyState("Unable to load vehicle inventory. Please contact us for the latest stock list.", true));
  }
};
const showVehicleLoadError = () => {
  [...vehicleGrids("new"), ...vehicleGrids("used")].forEach((grid) => {
    grid.replaceChildren(vehicleEmptyState("Unable to load vehicle inventory. Please contact us for the latest stock list.", true));
  });
};
const renderVehicleGrids = () => {
  if (!state.carService) return;
  const newCars = state.carService.getFeaturedNewCars(Infinity);
  const usedCars = state.carService.getFeaturedUsedCars(Infinity);
  vehicleGrids("new").forEach((grid) => {
    const rawLimit = grid.dataset.newCarsLimit || "all";
    const limit = rawLimit === "all" ? Infinity : Number(rawLimit);
    renderCarsIntoGrid(grid, newCars.slice(0, Number.isFinite(limit) ? limit : Infinity), "new");
  });
  vehicleGrids("used").forEach((grid) => {
    const rawLimit = grid.dataset.usedCarsLimit || "all";
    const limit = rawLimit === "all" ? Infinity : Number(rawLimit);
    renderCarsIntoGrid(grid, usedCars.slice(0, Number.isFinite(limit) ? limit : Infinity), "used");
  });
};
const loadVehicles = async () => {
  try {
    state.carService = await new CarService(new DataEngine()).init();
    const stats = state.carService.getStats();
    console.info("total cars count", stats.total);
    console.info("new cars count", stats.new);
    console.info("used cars count", stats.used);
    renderVehicleGrids();
  } catch (error) {
    console.error("Unable to load vehicle inventory", error);
    showVehicleLoadError();
  }
};

const trackWhatsappClickToCrm = (target) => {
  if (!target || new URLSearchParams(window.location.search).has("daily_test_id")) return;
  const payload = {
    eventType: "whatsapp_click",
    source: "whatsapp_click",
    sourceType: "whatsapp_click",
    pageUrl: window.location.href,
    page: window.location.pathname + window.location.search,
    sourcePage: window.location.pathname || "/",
    sourceUrl: window.location.href,
    sourceButton: String(target.textContent || target.getAttribute("aria-label") || "WhatsApp button").trim(),
    buttonText: String(target.textContent || target.getAttribute("aria-label") || "WhatsApp button").trim(),
    vehicle: target.dataset.vehicle || target.dataset.model || target.dataset.car || document.body.dataset.vehicleName || document.querySelector("h1")?.textContent || "Vehicles from Zhonggu Auto Export",
    market: target.dataset.market || document.body.dataset.marketCountry || document.body.dataset.marketRegion || "",
    createdAt: new Date().toISOString(),
    userAgent: navigator.userAgent || ""
  };
  const summary = { api: WHATSAPP_CLICK_API, vehicle: payload.vehicle, page: payload.pageUrl };
  try {
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      const queued = navigator.sendBeacon(WHATSAPP_CLICK_API, new Blob([body], { type: "application/json" }));
      if (queued) {
        console.info("Zhonggu WhatsApp click tracked", { ...summary, queued: true });
        return;
      }
      console.warn("Zhonggu WhatsApp tracking failed", { ...summary, error: "sendBeacon not queued" });
    }
    fetch(WHATSAPP_CLICK_API, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true })
      .then((response) => {
        const info = { ...summary, status: response.status, ok: response.ok };
        if (response.ok) console.info("Zhonggu WhatsApp click tracked", info);
        else console.warn("Zhonggu WhatsApp tracking failed", info);
      })
      .catch((error) => console.warn("Zhonggu WhatsApp tracking failed", { ...summary, error: error.message }));
  } catch (error) {
    console.warn("Zhonggu WhatsApp tracking failed", { ...summary, error: error.message });
  }
};
const bindWhatsappButtons = () => {
  document.querySelectorAll("a[href='#contact-whatsapp'], [data-whatsapp-button='true'], .whatsapp-btn").forEach((button) => {
    const label = `Contact Zhonggu Auto Export through ${whatsappDisplayNumber}`;
    button.title = whatsappDisplayNumber;
    button.setAttribute("aria-label", label);
  });
  document.addEventListener("click", (event) => {
    const whatsappTarget = event.target.closest("a[href='#contact-whatsapp'], [data-whatsapp-button='true'], .whatsapp-btn");
    if (whatsappTarget && new URLSearchParams(window.location.search).has("daily_test_id")) {
      event.preventDefault();
      return;
    }
    if (whatsappTarget) {
      window.trackEvent("whatsapp_click", { link_url: whatsappTarget.href || waUrl(whatsappTarget.dataset.message || "Website inquiry") });
      trackWhatsappClickToCrm(whatsappTarget);
    }
    const button = event.target.closest(".whatsapp-btn, .vehicle-card button");
    if (!button || button.tagName === "A") return;
    const message = button.dataset.message || `Hello Zhonggu Auto Export, I would like to request FOB price and stock list for ${button.dataset.car || "a vehicle"}.`;
    button.dataset.whatsappButton = "true";
    button.dataset.whatsappMessage = encodeURIComponent(message);
    if (window.ZhongguWhatsappLeadModal?.open) {
      window.ZhongguWhatsappLeadModal.open({
        vehicle: button.dataset.car || button.dataset.model || "Vehicle inquiry",
        sourceButton: button.textContent || "WhatsApp button",
        sourcePage: window.location.pathname || "/",
        sourceUrl: window.location.href
      });
    } else {
      if (!new URLSearchParams(window.location.search).has("daily_test_id")) window.location.href = waUrl(message);
    }
  });
};
const loadLazyVideo = (video) => {
  if (!video || video.dataset.lazyVideoLoaded === "true") return false;
  let changed = false;
  const videoSrc = video.dataset.src;
  if (videoSrc && !video.getAttribute("src")) {
    video.setAttribute("src", videoSrc);
    changed = true;
  }
  video.querySelectorAll("source[data-src]").forEach((source) => {
    if (!source.getAttribute("src")) {
      source.setAttribute("src", source.dataset.src);
      changed = true;
    }
  });
  video.dataset.lazyVideoLoaded = "true";
  if (changed) video.load();
  return changed;
};
const playLazyVideo = (video) => {
  const wasLoaded = video?.dataset.lazyVideoLoaded === "true";
  loadLazyVideo(video);
  if (!wasLoaded) video?.play?.().catch(() => {});
};
const prepareLazyVideo = (video) => {
  if (!video) return;
  const hasDeferredSource = Boolean(video.dataset.src || video.querySelector("source[data-src]"));
  video.controls = true;
  video.preload = hasDeferredSource ? "none" : video.preload || "metadata";
  video.removeAttribute("autoplay");
  video.playsInline = true;
  if (!hasDeferredSource || video.dataset.lazyVideoBound === "true") return;
  video.dataset.lazyVideoBound = "true";
  video.addEventListener("click", () => playLazyVideo(video));
  video.addEventListener("play", () => loadLazyVideo(video), { once: true });
};
const initLazyVideos = (root = document) => {
  root.querySelectorAll("video").forEach(prepareLazyVideo);
};
const updateCompanyMedia = async () => {
  if (!document.body.classList.contains("company-page")) return;
  try {
    const config = window.ZHONGGU_PUBLIC_MEDIA_CONFIG;
    if (!config) return;
    Object.entries(config.strengthImages || {}).forEach(([slot, entry]) => {
      const card = document.querySelector(`[data-media-slot="${slot}"]`);
      const img = card?.querySelector("[data-media-image]");
      if (!img || !entry.active) return;
      img.src = versioned(entry.active);
      img.alt = `Zhonggu Auto Export ${entry.title || "company media"}`;
      const title = card.querySelector("[data-media-title]");
      if (title && entry.title) title.textContent = entry.title;
    });
    Object.entries(config.companyVideos || {}).forEach(([slot, entry]) => {
      const card = document.querySelector(`[data-video-slot="${slot}"]`);
      const video = card?.querySelector("[data-media-video]");
      if (!video || !entry.active) return;
      const nextSrc = versioned(entry.active);
      if (video.dataset.src !== nextSrc && video.getAttribute("src") !== nextSrc) {
        video.removeAttribute("src");
        video.dataset.src = nextSrc;
        video.dataset.lazyVideoLoaded = "false";
      }
      if (entry.poster) video.poster = versioned(entry.poster);
      prepareLazyVideo(video);
      const title = card.querySelector("[data-media-title]");
      const subtitle = card.querySelector("[data-media-subtitle]");
      if (title && entry.title) title.textContent = entry.title;
      if (subtitle && entry.subtitle) subtitle.textContent = entry.subtitle;
    });
  } catch (error) { console.info("Using static company media fallback"); }
};
const bindVideoStages = () => {
  document.querySelectorAll(".video-stage").forEach((stage) => {
    const video = stage.querySelector("video");
    if (!video) return;
    prepareLazyVideo(video);
    stage.addEventListener("click", (event) => { if (!event.target.closest("video")) playLazyVideo(video); });
  });
};
const selectVehicleGalleryImage = (gallery, button) => {
  if (!gallery || !button) return;
  const main = gallery.querySelector("[data-gallery-main]");
  const nextSrc = button.dataset.gallerySrc || "";
  if (!main || !nextSrc) return;
  main.removeAttribute("srcset");
  main.removeAttribute("sizes");
  main.src = nextSrc;
  main.setAttribute("src", nextSrc);
  main.alt = button.dataset.galleryAlt || button.querySelector("img")?.alt || main.alt;
  gallery.querySelectorAll("[data-gallery-src]").forEach((item) => {
    const selected = item === button;
    item.setAttribute("aria-current", selected ? "true" : "false");
    item.setAttribute("aria-selected", selected ? "true" : "false");
    item.classList.toggle("is-active", selected);
  });
};
const initVehicleGalleries = () => {
  document.querySelectorAll("[data-vehicle-gallery]").forEach((gallery) => {
    if (gallery.dataset.galleryBound === "true") return;
    gallery.dataset.galleryBound = "true";
    const buttons = Array.from(gallery.querySelectorAll("[data-gallery-src]"));
    buttons.forEach((button) => {
      if (button.tagName === "BUTTON" && !button.getAttribute("type")) button.setAttribute("type", "button");
      const selected = button.getAttribute("aria-current") === "true" || button.classList.contains("is-active");
      button.setAttribute("aria-selected", selected ? "true" : "false");
      button.classList.toggle("is-active", selected);
    });
    gallery.addEventListener("click", (event) => {
      const button = event.target.closest("[data-gallery-src]");
      if (!button || !gallery.contains(button)) return;
      event.preventDefault();
      selectVehicleGalleryImage(gallery, button);
    });
    gallery.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const button = event.target.closest("[data-gallery-src]");
      if (!button || !gallery.contains(button)) return;
      event.preventDefault();
      selectVehicleGalleryImage(gallery, button);
    });
  });
};

const encodeFormData = (formData) => new URLSearchParams(formData).toString();
const INQUIRY_API = "/api/public/inquiries";
const DAILY_TEST_ID_PATTERN = /^AUTO-TEST-\d{8}(?:-[A-Z0-9_]{2,32})?$/;
const dailyTestId = () => {
  const value = new URLSearchParams(window.location.search).get("daily_test_id") || "";
  return DAILY_TEST_ID_PATTERN.test(value) ? value : "";
};
const showDailyTestMode = () => {
  const testId = dailyTestId();
  if (!testId || document.getElementById("daily-test-mode-banner")) return;
  const banner = document.createElement("div");
  banner.id = "daily-test-mode-banner";
  banner.setAttribute("role", "status");
  banner.style.cssText = "position:relative;z-index:9999;padding:12px 18px;background:#fff3cd;color:#664d03;border-bottom:1px solid #ffecb5;font-weight:700;text-align:center";
  banner.textContent = `Daily CRM isolated test mode: ${testId}. Admin authentication is required and checked on submit.`;
  document.body.prepend(banner);
};
const prepareDailyTestPayload = async (payload) => {
  const testId = dailyTestId();
  if (new URLSearchParams(window.location.search).has("daily_test_id") && !testId) throw new Error("Invalid daily test marker; ordinary submission is disabled");
  if (!testId) return payload;
  const auth = await fetch("/api/admin/me", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (auth.status === 401) throw new Error("CRM_AUTH_EXPIRED");
  if (!auth.ok) throw new Error(`CRM authentication preflight failed with status ${auth.status}`);
  const identity = await auth.json();
  if (identity.ok !== true || identity.user?.role !== "admin") throw new Error("CRM administrator identity was not confirmed");
  return {
    ...payload,
    id: testId,
    name: "[AUTO TEST] Daily Inquiry Check",
    country: "Automation Test",
    whatsapp: payload.replyChannel === "email" ? "" : "0000000000",
    email: payload.replyChannel === "email" ? "auto-test@zhonggu.example.invalid" : "",
    vehicle: "[AUTO TEST] " + payload.vehicle,
    interestedModel: "[AUTO TEST] " + payload.vehicle,
    message: `Daily CRM delivery verification ${testId}`,
    source: "website_form",
    leadSource: "website_form",
    sourceDetail: "Website Inquiry Form - Daily Check",
    sourceChannel: "inquiry_form",
    sourceEntry: payload.sourceEntry === "car_sourcing" ? payload.sourceEntry : "daily_morning_check",
    assignedTo: "",
    status: "new",
    is_test: true,
    test_type: "daily_morning_check",
    test_id: testId
  };
};
const formDataValue = (formData, ...names) => names.map((name) => String(formData.get(name) || "").trim()).find(Boolean) || "";
const callingCodeChoices = [
  ["+213", "Algeria (+213)"],
  ["+7", "Russia / Kazakhstan (+7)"],
  ["+966", "Saudi Arabia (+966)"],
  ["+971", "United Arab Emirates (+971)"],
  ["+226", "Burkina Faso (+226)"],
  ["+86", "China (+86)"],
  ["+20", "Egypt (+20)"],
  ["+964", "Iraq (+964)"],
  ["+98", "Iran (+98)"],
  ["+234", "Nigeria (+234)"],
  ["+254", "Kenya (+254)"],
  ["+255", "Tanzania (+255)"],
  ["+233", "Ghana (+233)"],
  ["+998", "Uzbekistan (+998)"]
];
const normalizeCallingCode = (value = "") => {
  const cleaned = String(value || "").replace(/[^\d+]/g, "");
  if (!cleaned) return "";
  return cleaned.startsWith("+") ? cleaned : "+" + cleaned;
};
const normalizePhoneNumber = (value = "") => String(value || "")
  .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06F0))
  .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
  .replace(/[^\d]/g, "");
const buildInternationalWhatsapp = (formData) => {
  const direct = formDataValue(formData, "whatsapp", "phone", "mobile", "tel");
  const callingCode = normalizeCallingCode(formDataValue(formData, "calling_code", "country_code", "dial_code"));
  const phoneNumber = formDataValue(formData, "phone_number", "national_phone", "whatsapp_number");
  return window.ZhongguPhone?.normalize(phoneNumber || direct, callingCode)?.number || "";
};
const buildInquiryPayload = (form, formData) => {
  const sourceUrl = formDataValue(formData, "source_url", "pageUrl") || window.location.href;
  const sourcePage = formDataValue(formData, "source_page", "sourcePage") || document.querySelector("h1")?.textContent || document.title || window.location.pathname;
  const isSourcing = form.dataset.sourceEntry === "car_sourcing";
  const vehicle = formDataValue(formData, "vehicle", "car_type", "interestedModel", "model", "car") || (isSourcing ? "Car Sourcing" : sourcePage);
  const port = formDataValue(formData, "destinationPort", "port", "destination_port", "destination");
  const budget = formDataValue(formData, "budget", "budgetPerUnit", "budget_per_unit", "totalBudget", "total_budget");
  const callingCode = normalizeCallingCode(formDataValue(formData, "calling_code", "country_code", "dial_code"));
  const phoneNumber = formDataValue(formData, "phone_number", "national_phone", "whatsapp_number");
  const whatsapp = buildInternationalWhatsapp(formData);
  return {
    name: formDataValue(formData, "name", "fullName", "contact_name"),
    country: formDataValue(formData, "country", "market_country"),
    port,
    destinationPort: port,
    vehicle,
    interestedModel: vehicle,
    budget,
    whatsapp,
    replyChannel: formDataValue(formData, "replyChannel") === "whatsapp_username" ? "whatsapp" : formDataValue(formData, "replyChannel"),
    whatsappUsername: formDataValue(formData,"whatsappUsername"),
    quantity: formDataValue(formData, "quantity", "qty"),
    fobOrCif: formDataValue(formData, "fobOrCif", "quoteType", "fob_cif", "fob_or_cif"),
    callingCode,
    phoneNumber,
    email: formDataValue(formData, "email", "mail", "customerEmail"),
    message: formDataValue(formData, "message", "requirements", "comments"),
    source: formDataValue(formData, "lead_source", "source", "sourceType", "source_type") || "website_form",
    leadSource: formDataValue(formData, "lead_source"),
    vehicleId: formDataValue(formData, "vehicle_id"),
    vehicleName: formDataValue(formData, "vehicle_name"),
    modelYear: formDataValue(formData, "model_year"),
    salePrice: formDataValue(formData, "sale_price"),
    inventoryType: formDataValue(formData, "inventory_type"),
    pageUrl: formDataValue(formData, "page_url") || sourceUrl,
    ...(isSourcing && { listingUrl: formDataValue(formData, "listing_url") }),
    sourceDetail: "Website Inquiry Form",
    sourceChannel: "inquiry_form",
    sourceEntry: form.dataset.sourceEntry || formDataValue(formData, "source_entry") || "inquiry_form",
    sourcePage,
    sourceUrl,
    assignedTo: formDataValue(formData, "assignedTo", "assigned_to"),
    status: "new",
    createdAt: new Date().toISOString(),
    language: formDataValue(formData, "language") || document.documentElement.lang || "en",
    market: formDataValue(formData, "market", "market_region", "market_country"),
    referrer: document.referrer || "",
    attribution: window.ZhongguTracking?.getAttribution() || null
  };
};
const submitInquiryToCrm = async (payload) => {
  if (payload.is_test) {
    const query = new URLSearchParams({ is_test: "true", test_id: payload.test_id });
    const check = await fetch(`/api/admin/inquiries?${query}`, { credentials: "same-origin", cache: "no-store" });
    if (check.status === 401) throw new Error("CRM_AUTH_EXPIRED");
    if (!check.ok) throw new Error("Test duplicate check failed; submission is disabled");
    const existing = await check.json();
    if (!Array.isArray(existing.items) || existing.items.some(item => item.is_test !== true || item.test_id !== payload.test_id)) throw new Error("Exact test lookup was not confirmed; submission is disabled");
    if (existing.items.length > 1) throw new Error("Duplicate test records detected; submission is disabled");
    if (existing.items.length === 1) return { stored: true, id: existing.items[0].id, results: { duplicate: true, externalActionsSuppressed: true } };
  }
  const summary = {
    api: INQUIRY_API,
    source: payload.source || "website_form",
    vehicle: payload.vehicle || payload.interestedModel || "",
    page: payload.sourceUrl || window.location.href
  };
  console.info("Zhonggu CRM submit start", summary);
  console.info("submitting inquiry", summary);
  const response = await fetch(INQUIRY_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const text = await response.text();
  let result = {};
  try { result = text ? JSON.parse(text) : {}; } catch { result = {}; }
  if(result.vehicleChanged)throw Object.assign(new Error(result.error),{vehicleChanged:true});
  const apiStatus = { status: response.status, ok: response.ok, stored: result.stored, id: result.id, source: result.source, storage: result.storage };
  console.info("Zhonggu CRM API response", apiStatus);
  console.info("inquiry api status", apiStatus);
  if (!response.ok || result.success === false || result.ok === false || result.stored !== true) {
    console.warn("inquiry save failed", { ...apiStatus, error: result.error || result.message || "CRM save failed" });
    throw new Error(result.error || result.message || "CRM save failed with status " + response.status);
  }
  console.info("inquiry saved ok", apiStatus);
  return result;
};

const ensureHiddenField = (form, name, value = "") => {
  let input = form.querySelector(`[name="${name}"]`);
  if (!input) {
    input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    form.appendChild(input);
  }
  if (value && !input.value) input.value = value;
  return input;
};

const createOptionalInquiryField = (name, labelText, options = {}) => {
  const label = document.createElement("label");
  if (options.wide) label.className = "field-wide";
  const span = document.createElement("span");
  span.textContent = labelText;
  const input = document.createElement("input");
  input.type = options.type || "text";
  input.name = name;
  if (options.autocomplete) input.autocomplete = options.autocomplete;
  if (options.placeholder) input.placeholder = options.placeholder;
  if (options.inputMode) input.inputMode = options.inputMode;
  label.append(span, input);
  return label;
};
const createCallingCodeField = () => {
  const label = document.createElement("label");
  const span = document.createElement("span");
  span.textContent = "WhatsApp Country Code";
  const select = document.createElement("select");
  select.name = "calling_code";
  select.autocomplete = "tel-country-code";
  select.required = true;
  select.append(new Option("Select code", ""));
  callingCodeChoices.forEach(([value, labelText]) => select.append(new Option(labelText, value)));
  label.append(span, select);
  return label;
};

const createPhoneNumberField = () => {
  const label = document.createElement("label");
  const span = document.createElement("span");
  span.textContent = "WhatsApp Number";
  const input = document.createElement("input");
  input.type = "tel";
  input.name = "phone_number";
  input.autocomplete = "tel-national";
  input.inputMode = "tel";
  input.pattern = window.ZhongguPhone?.pattern || "[0-9]{5,15}";
  input.placeholder = "Local number or +international number";
  input.required = true;
  label.append(span, input);
  return label;
};

const ensureWhatsappPhoneFields = (form, fields) => {
  const hasCallingCode = form.querySelector('[name="calling_code"]');
  const hasPhoneNumber = form.querySelector('[name="phone_number"]');
  const whatsappInput = form.querySelector('[name="whatsapp"]');
  if (!hasCallingCode || !hasPhoneNumber) {
    const phoneLabel = whatsappInput?.closest("label");
    const replacement = [createCallingCodeField(), createPhoneNumberField()];
    if (phoneLabel) phoneLabel.replaceWith(...replacement);
    else {
      const messageLabel = fields.querySelector('[name="message"]')?.closest("label");
      fields.insertBefore(replacement[0], messageLabel || null);
      fields.insertBefore(replacement[1], messageLabel || null);
    }
  }
  const hiddenWhatsapp = ensureHiddenField(form, "whatsapp");
  hiddenWhatsapp.autocomplete = "tel";
  const callingSelect = form.querySelector('select[name="calling_code"]');
  if (callingSelect && window.ZhongguPhone) {
    const previous = callingSelect.value;
    callingSelect.replaceChildren(new Option("Select country code", ""));
    window.ZhongguPhone.countries(document.documentElement.lang || "en").forEach(item => {
      const option = new Option(item.label, item.callingCode);
      option.dataset.country = item.country;
      callingSelect.append(option);
    });
    const market = document.body.dataset.marketCountry || form.querySelector('[name="country"]')?.value || "";
    const defaultCountry = form.dataset.defaultPhoneCountry;
    const defaultOption = defaultCountry && Array.from(callingSelect.options).find(option => option.dataset.country === defaultCountry);
    callingSelect.value = previous || defaultOption?.value || ({ Egypt: "+20", Iraq: "+964", Iran: "+98" }[market] || "");
  }
  const phone = form.querySelector('[name="phone_number"]');
  if (phone) {
    phone.pattern = window.ZhongguPhone?.pattern || "[0-9]{5,15}";
    phone.dir = "ltr";
    const validate = (event) => {
      if (phone.disabled) { phone.setCustomValidity(""); return; }
      const parsed = window.ZhongguPhone?.normalize(phone.value, callingSelect?.value);
      const full = /^\+|^00/.test(window.ZhongguPhone?.digits(phone.value).trim() || "");
      if (full && parsed && callingSelect && event?.target !== callingSelect) {
        const option = Array.from(callingSelect.options).find(item => item.dataset.country === parsed.country);
        if (option) option.selected = true;
        else callingSelect.value = parsed.callingCode;
      }
      // The fixed synthetic identity is only usable in marked mode; server
      // authentication and exact daily lookup still gate every test write.
      const fixedTestIdentity = dailyTestId() && phone.value === "0000000000";
      phone.setCustomValidity(!phone.value || parsed || fixedTestIdentity || (!dailyTestId() && window.ZhongguPhone?.review(phone.value,callingSelect?.value).status==="pending") ? "" : (window.ZhongguPhone?.errorMessage(document.documentElement.lang) || "Phone validation unavailable. Please reload the page."));
    };
    phone.addEventListener("input", validate);
    phone.addEventListener("change", validate);
    callingSelect?.addEventListener("change", validate);
    form.addEventListener("reset", () => phone.setCustomValidity(""));
    validate();
  }
};

const insertInquiryField = (fields, node) => {
  const messageLabel = fields.querySelector('[name="message"]')?.closest("label");
  fields.insertBefore(node, messageLabel || null);
};

const syncVehicleAliasFields = (form) => {
  const vehicleInput = form.querySelector('[name="vehicle"], [name="car_type"], [name="interestedModel"], [name="model"], [name="car"]');
  const carTypeInput = ensureHiddenField(form, "car_type");
  const sync = () => {
    if (vehicleInput?.value) carTypeInput.value = vehicleInput.value;
  };
  vehicleInput?.addEventListener("input", sync);
  vehicleInput?.addEventListener("change", sync);
  sync();
};

// Use the form language even when the browser's own validation UI uses another one.
function bindLocalizedValidation(form) {
  const clearMessage = field => {
    if (field.dataset.localizedValidation) {
      if (field.validationMessage === field.dataset.localizedValidation) field.setCustomValidity("");
      delete field.dataset.localizedValidation;
    }
  };
  for (const event of ["input", "change"]) form.addEventListener(event, e => clearMessage(e.target), true);
  form.addEventListener("invalid", event => {
    const field = event.target;
    clearMessage(field);
    const words = i18n[document.documentElement.lang.split("-")[0]];
    const key = field.validity.valueMissing ? "form.required" : field.type === "email" && field.validity.typeMismatch ? "form.invalidEmail" : "";
    if (words?.[key] && !field.validity.customError) {
      field.dataset.localizedValidation = words[key];
      field.setCustomValidity(words[key]);
    }
  }, true);
  form.addEventListener("reset", () => form.querySelectorAll("[data-localized-validation]").forEach(clearMessage));
}

const ensureInquiryFormFields = () => {
  document.querySelectorAll("form.inquiry-form").forEach((form) => {
    bindLocalizedValidation(form);
    const fields = form.querySelector(".inquiry-fields") || form;
    const emailInput = form.querySelector('[name="email"]');
    if (emailInput) {
      emailInput.required = false;
      emailInput.removeAttribute("required");
    } else {
      insertInquiryField(fields, createOptionalInquiryField("email", "Email (optional)", { type: "email", autocomplete: "email" }));
    }
    if (!form.querySelector('[name="destinationPort"], [name="port"]')) {
      insertInquiryField(fields, createOptionalInquiryField("destinationPort", "Destination Port (optional)", { autocomplete: "off" }));
    }
    const budgetInput = form.querySelector('[name="budget"]');
    if (budgetInput) {
      budgetInput.required = false;
      budgetInput.removeAttribute("required");
    } else {
      insertInquiryField(fields, createOptionalInquiryField("budget", "Budget (optional)", { placeholder: "USD or RMB", inputMode: "decimal" }));
    }
    ensureHiddenField(form, "source", form.dataset.sourceEntry || "website_form");
    ensureHiddenField(form, "lead_source", form.dataset.sourceEntry || "website_form");
    ensureHiddenField(form, "vehicle_id");
    ensureHiddenField(form, "vehicle_name");
    ensureHiddenField(form, "model_year");
    ensureHiddenField(form, "page_url");
    ensureHiddenField(form, "sale_price");
    ensureHiddenField(form, "inventory_type");
    ensureHiddenField(form, "createdAt");
    ensureWhatsappPhoneFields(form, fields);
    if (document.body.classList.contains("regional-market-page") && document.documentElement.lang === "ar") {
      const labels = { calling_code: "رمز الدولة لواتساب", phone_number: "رقم واتساب", email: "البريد الإلكتروني (اختياري)", destinationPort: "ميناء الوصول (اختياري)", budget: "الميزانية (اختياري)" };
      Object.entries(labels).forEach(([name, text]) => {
        const input = form.querySelector(`[name="${name}"]`);
        const span = input?.closest("label")?.querySelector("span");
        if (span) span.textContent = text;
      });
      const select = form.querySelector('select[name="calling_code"]');
      if (select?.options[0]?.value === "") select.options[0].textContent = "اختر رمز الدولة";
      const phone = form.querySelector('[name="phone_number"]');
      if (phone) { phone.placeholder = "الرقم بدون رمز الدولة"; phone.dir = "ltr"; }
    }
    if (document.body.classList.contains("iran-market-page")) {
      const fa = document.documentElement.lang === "fa";
      const labels = fa
        ? { calling_code: "کد کشور", phone_number: "شماره تماس", email: "ایمیل (اختیاری)", destinationPort: "بندر یا مرز ورودی (اختیاری)", budget: "بودجه و واحد پول (اختیاری)" }
        : { calling_code: "Phone country code", phone_number: "Contact phone number" };
      Object.entries(labels).forEach(([name, text]) => {
        const input = form.querySelector(`[name="${name}"]`);
        const span = input?.closest("label")?.querySelector("span");
        if (span) span.textContent = text;
      });
      const select = form.querySelector('[name="calling_code"]');
      if (select && !select.value) select.value = "+98";
      const phone = form.querySelector('[name="phone_number"]');
      if (phone) {
        phone.dir = "ltr";
        phone.pattern = window.ZhongguPhone?.pattern || "[0-9]{5,15}";
        phone.placeholder = fa ? "شماره بدون کد کشور" : "Number without country code";
      }
      if (fa) {
        const budget = form.querySelector('[name="budget"]');
        if (budget) { budget.placeholder = "مبلغ و واحد پول"; budget.inputMode = "text"; }
        if (select?.options[0]?.value === "") select.options[0].textContent = "انتخاب کد کشور";
      }
    }
    syncVehicleAliasFields(form);
  });
  localizePhoneFields();
};

function localizePhoneFields() {
  const language = (document.documentElement.lang || "en").split("-")[0];
  const words = i18n[language];
  const labels = language === "ar" ? {calling_code:"رمز دولة رقم واتساب",phone_number:"رقم واتساب",email:"البريد الإلكتروني (اختياري)",destinationPort:"ميناء الوصول (اختياري)",budget:"الميزانية (اختياري)"}
    : language === "fa" ? {calling_code:"کد کشور شماره تماس",phone_number:"شماره تماس",email:"ایمیل (اختیاری)",destinationPort:"بندر یا مرز ورودی (اختیاری)",budget:"بودجه و واحد پول (اختیاری)"}
    : {calling_code:"Phone / WhatsApp country code",phone_number:"Phone / WhatsApp number",email:"Email (optional)",destinationPort:words?.["form.port"] || "Destination port (optional)",budget:words?.["form.budget"] || "Budget (optional)"};
  const hint = {ar:"استخدم رقم واتساب الذي تتواصل به. يمكن أن يختلف رمز الرقم عن بلدك أو وجهة الشحن.",fa:"شماره‌ای را وارد کنید که با آن در تماس هستید. کد شماره می‌تواند با کشور شما یا مقصد حمل متفاوت باشد.",fr:"Le pays du numéro peut être différent de votre pays ou de la destination.",ru:"Код номера может отличаться от страны клиента и страны доставки.",es:"El prefijo del número puede ser distinto de su país o del destino."}[language] || "Use the number where we can reach you. Its country code can differ from your country or shipping destination.";
  document.querySelectorAll('form.inquiry-form').forEach((form, index) => {
    form.dataset.localizedSending = words?.["form.sending"] || "";
    form.dataset.localizedError = words?.["form.error"] || "";
    for (const [name, text] of Object.entries(labels)) {
      const span = form.querySelector(`[name="${name}"]`)?.closest('label')?.querySelector('span');
      if (span && form.dataset.sourceEntry !== "car_sourcing") span.textContent = text;
    }
    const phone = form.querySelector('[name="phone_number"]');
    if (!phone) return;
    const codeSelect = form.querySelector('select[name="calling_code"]');
    if (codeSelect?.options[1]?.dataset.country && codeSelect.dataset.labelLanguage !== language && window.ZhongguPhone) {
      const names = new Map(window.ZhongguPhone.countries(language).map(item => [item.country, item.label]));
      for (const option of codeSelect.options) {
        if (names.has(option.dataset.country)) option.textContent = names.get(option.dataset.country);
      }
      codeSelect.dataset.labelLanguage = language;
    }
    const budget = form.querySelector('[name="budget"]');
    if (budget && form.dataset.sourceEntry !== "car_sourcing") {
      budget.dataset.originalPlaceholder ??= budget.placeholder;
      budget.placeholder = words?.["form.currency"] || budget.dataset.originalPlaceholder;
    }
    if (phone.validity.customError && !phone.dataset.localizedValidation) phone.setCustomValidity(window.ZhongguPhone?.errorMessage(language) || phone.validationMessage);
    phone.placeholder = form.dataset.phonePlaceholder || words?.["form.phoneExample"] || (language === 'ar' ? 'رقم محلي أو دولي يبدأ بـ +' : language === 'fa' ? 'شماره محلی یا بین‌المللی با +' : 'Local number or +international number');
    let note = form.querySelector('.phone-country-hint');
    if (!note) { note=document.createElement('small');note.className='phone-country-hint';note.id=`phone-country-hint-${index}`;phone.closest('label')?.append(note); }
    note.textContent=hint;phone.setAttribute('aria-describedby',note.id);
  });
}

const applyInquiryFieldMappings = (formData) => {
  const vehicle = formDataValue(formData, "vehicle", "car_type", "interestedModel", "model", "car");
  if (vehicle) {
    formData.set("vehicle", vehicle);
    formData.set("car_type", vehicle);
    formData.set("interestedModel", vehicle);
  }
  const destinationPort = formDataValue(formData, "destinationPort", "port", "destination_port", "destination");
  if (destinationPort) {
    formData.set("destinationPort", destinationPort);
    formData.set("port", destinationPort);
  }
  formData.set("email", formDataValue(formData, "email", "mail", "customerEmail"));
  formData.set("budget", formDataValue(formData, "budget", "budgetPerUnit", "budget_per_unit", "totalBudget", "total_budget"));
  const callingCode = normalizeCallingCode(formDataValue(formData, "calling_code", "country_code", "dial_code"));
  const phoneNumber = formDataValue(formData, "phone_number", "national_phone", "whatsapp_number");
  if (callingCode) formData.set("calling_code", callingCode);
  if (phoneNumber) formData.set("phone_number", phoneNumber);
  const whatsapp = buildInternationalWhatsapp(formData);
  if (whatsapp) formData.set("whatsapp", whatsapp);
  formData.set("source", formDataValue(formData, "lead_source", "source", "sourceType", "source_type") || "website_form");
  formData.set("lead_source", formDataValue(formData, "lead_source") || formDataValue(formData, "source") || "website_form");
  formData.set("page_url", formDataValue(formData, "page_url", "source_url") || window.location.href);
  formData.set("createdAt", formDataValue(formData, "createdAt", "created_at") || new Date().toISOString());
};

const bindAfricaMarketTracking = () => {
  if (!document.body.classList.contains("africa-market-page")) return;
  const country = document.body.dataset.marketCountry || "Africa";
  window.trackEvent("africa_market_page_view", { country, page_location: window.location.href });
  document.querySelectorAll(".africa-inquiry-cta").forEach((button) => {
    button.addEventListener("click", () => {
      window.trackEvent("africa_inquiry_click", { country, link_url: button.href });
    });
  });
};
const bindInquiryForms = () => {
  document.querySelectorAll("form.inquiry-form").forEach((form) => {
    if (form.dataset.submitBound === "true") return;
    form.dataset.submitBound = "true";
    const clearRetry = () => { if (form.dataset.submitting !== "true") delete form.dataset.submissionId; };
    form.addEventListener("input", clearRetry);
    form.addEventListener("reset", clearRetry);
    form.addEventListener("change", clearRetry);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (form.dataset.submitting === "true" || !form.reportValidity()) return;
      form.dataset.submitting = "true";

      const submitButton = form.querySelector('button[type="submit"], button:not([type]), input[type="submit"]');
      const originalLabel = submitButton?.textContent;
      const formData = new FormData(form);
      formData.set("form-name", "inquiry");
      applyInquiryFieldMappings(formData);

      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = form.dataset.submittingLabel || form.dataset.localizedSending || (document.documentElement.lang === "fa" ? "در حال ارسال..." : document.documentElement.lang === "ar" ? "جارٍ الإرسال..." : "Submitting...");
      }

      try {
        const crmPayload = await prepareDailyTestPayload(buildInquiryPayload(form, formData));
        if (!crmPayload.is_test) {
          const raw=crmPayload.phoneNumber;
          if(crmPayload.replyChannel==="whatsapp" && raw && !crmPayload.whatsapp && window.ZhongguPhone?.review(raw,crmPayload.callingCode).status==="pending"){
            if(!window.confirm(window.ZhongguPhone.reviewMessage(document.documentElement.lang))){form.dataset.submitting="false";if(submitButton){submitButton.disabled=false;submitButton.textContent=originalLabel;}return;}
            crmPayload.confirmUnverifiedPhone=true;
          }
          form.dataset.submissionId ||= crypto.randomUUID();
          crmPayload.submissionId = form.dataset.submissionId;
        }
        const crmResult = await submitInquiryToCrm(crmPayload);
        if (crmPayload.is_test) {
          if (crmResult.results?.externalActionsSuppressed !== true) throw new Error("Synthetic inquiry external-action suppression was not confirmed");
          const success = form.parentElement?.querySelector(".inquiry-success");
          if (success) success.hidden = false;
          if (submitButton) {
            submitButton.disabled = true;
            submitButton.textContent = crmResult.results?.duplicate ? "Already verified" : "Test inquiry verified";
          }
          return;
        }
        try { await window.ZhongguTracking?.success(crmResult, "inquiry_form"); } catch (_) { /* Analytics cannot fail a saved inquiry. */ }
        if (form.dataset.sourceEntry === "car_sourcing") {
          const success = form.parentElement.querySelector(".inquiry-success");
          form.remove();
          success.hidden = false;
          success.focus();
          return;
        }
        window.location.assign("/thank-you.html");
      } catch (error) {
        form.dataset.submitting = "false";
        console.error("Inquiry submission failed", error);
        window.alert(error.vehicleChanged?error.message:form.dataset.errorLabel || form.dataset.localizedError || (document.documentElement.lang === "fa" ? "ارسال انجام نشد. لطفاً دوباره تلاش کنید یا با فروش تماس بگیرید." : document.documentElement.lang === "ar" ? "تعذر الإرسال. حاول مرة أخرى أو تواصل مع فريق المبيعات." : "Submission failed. Please try again or contact our sales team."));
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.textContent = originalLabel;
        }
      }
    });
  });
};
const year = document.getElementById("year");
if (year) year.textContent = new Date().getFullYear();
if (!document.body.classList.contains("localized-market-page")) applyLanguage();
if (!document.body.hasAttribute("data-lightweight-page")) {
  loadVehicles().catch((error) => console.error("Vehicle data engine failed", error));
  bindWhatsappButtons();
}
showDailyTestMode();
updateCompanyMedia();
bindVideoStages();
initLazyVideos();
initVehicleGalleries();
ensureInquiryFormFields();
bindInquiryForms();
bindAfricaMarketTracking();
if (document.body.classList.contains("company-page")) window.setInterval(updateCompanyMedia, 15000);

(() => {
  const revision=document.querySelector('meta[name="vehicle-version"]')?.content;
  if(!revision)return;
  let editing=false,busy=false;
  document.addEventListener("input",e=>{if(e.target.closest("form.inquiry-form"))editing=true});
  async function refreshOffers(){
    if(document.hidden||busy)return;
    busy=true;
    try{
      const feed=await fetch("/.netlify/functions/vehicle-feed",{cache:"no-store",signal:AbortSignal.timeout(5000)}).then(r=>r.ok?r.json():null).catch(()=>null);
      const key=[feed?.head??-1,feed?.stale?1:0,Math.floor((Date.now()+28800000)/86400000)].join("-");
      if(key===revision)return;
      if(!editing&&!document.querySelector('[data-submitting="true"]')){location.reload();return}
      if(!document.getElementById("vehicle-change")){
        const note=document.createElement("aside");
        note.id="vehicle-change";
        note.setAttribute("role","alert");
        note.style.cssText="position:fixed;inset:0 0 auto;z-index:100000;background:#fff3ce;padding:14px;color:#332900;text-align:center";
        note.textContent="Availability or pricing may have changed. Please confirm the latest offer. ";
        const btn=document.createElement("a");btn.href=location.href;btn.target="_blank";btn.rel="noopener";btn.textContent="Check in a new tab";
        note.append(btn);document.body.prepend(note);
      }
    }finally{busy=false}
  }
  setInterval(refreshOffers,45000);
  document.addEventListener("visibilitychange",refreshOffers);
})();
