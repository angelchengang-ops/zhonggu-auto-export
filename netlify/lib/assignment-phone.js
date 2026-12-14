const { getCountries, parsePhoneNumberFromString } = require("libphonenumber-js/max");

const regions = new Map();
for (const language of ["en", "fr", "ar", "es", "ru", "zh"]) {
  const names = new Intl.DisplayNames([language], { type: "region" });
  for (const code of getCountries()) {
    regions.set(code.toLowerCase(), code);
    regions.set(names.of(code).toLowerCase(), code);
  }
}

function assignmentPhone(lead) {
  const raw = String(lead.rawWhatsapp || lead.whatsapp || lead.whatsappLocal || "").trim();
  if (!raw) return null;
  if(lead.whatsappReview==="pending") return {raw,needsReview:true};
  if(lead.whatsappReview==="manual_verified" && /^[1-9]\d{6,14}$/.test(lead.whatsapp))
    return {raw,direct:"+"+lead.whatsapp,manualVerified:true};
  const compact = raw.replace(/[\s().-]/g, "");
  const region = value => regions.get(String(value || "").trim().toLowerCase());
  const country = region(lead.phoneCountry) || region(lead.country);
  const explicit = /^(\+|00)/.test(compact);
  const digits = compact.replace(/^(\+|00)/, "");
  const result = { raw };
  if (!/^\d{6,15}$/.test(digits)) return result;

  const stored = String(lead.whatsapp || "").replace(/[\s().-]/g, "").replace(/^(\+|00)/, "");
  if (!explicit && stored !== digits && /^[1-9]\d{6,14}$/.test(stored) && stored.endsWith(digits.replace(/^0/, ""))) {
    const canonical = parsePhoneNumberFromString("+" + stored);
    if (canonical?.isValid()) return { raw, direct: canonical.number };
  }
  const international = parsePhoneNumberFromString("+" + digits);
  const local = country && parsePhoneNumberFromString(digits, country);
  if (international?.isValid() && (explicit || !local?.isValid() || local.number === international.number)) {
    result.direct = international.number;
  } else if (!explicit && local?.isValid()) {
    result.suggested = local.number;
    result.callingCode = local.countryCallingCode;
  }
  return result;
}
module.exports = { assignmentPhone };
