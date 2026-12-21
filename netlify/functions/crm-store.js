const follow=require("../lib/followup");
const followSave=require("../lib/crm-followup-save");
const needs=require("../lib/purchase-needs");
const postgres = require("../lib/crm-postgres");
const crypto = require("crypto");
const { normalizeAttribution } = require("../../scripts/lib/lead-attribution");
const legacyRecovery = require('../../scripts/lib/approved-test-recovery');

const STORE_NAME = process.env.ZHONGGU_CRM_BLOBS_STORE || "zhonggu-crm";
const LEADS_KEY = "leads.json";
const SETTINGS_KEY = "whatsapp-settings.json";
const RECOVERY_KEY = "approved-test-isolation-20260903.json";
const MAX_FORM_IMPORT = Number(process.env.ZHONGGU_FORMS_IMPORT_LIMIT || 200);

const memory = globalThis.__ZHONGGU_CRM_MEMORY__ || (globalThis.__ZHONGGU_CRM_MEMORY__ = { leads: [], settings: null });

const firstValue = (...values) => values.map((value) => String(value ?? "").trim()).find(Boolean) || "";
const clean = (value) => String(value ?? "").trim();
const nowIso = () => new Date().toISOString();
const clone = (value) => JSON.parse(JSON.stringify(value));
const leadId = (prefix = "INQ") => `${prefix}-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

const getHeader = (headers = {}, name) => {
  const target = String(name).toLowerCase();
  const key = Object.keys(headers || {}).find((item) => item.toLowerCase() === target);
  return key ? headers[key] : "";
};

const isNetlifyRuntime = () => Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY_DEV);
const compactError = (error) => String(error?.message || error || "Unknown error").split(/\r?\n/)[0].replace(/\s+imported from .+$/, "").replace(/\s+from \/var\/task\/.+$/, "");
const blobDebug = () => ({
  hasSiteID: Boolean(process.env.NETLIFY_SITE_ID),
  hasToken: Boolean(process.env.NETLIFY_AUTH_TOKEN),
  storeName: STORE_NAME
});

let blobModulePromise = null;
let blobStorePromise = null;
const loadBlobs = async () => {
  if (!blobModulePromise) {
    blobModulePromise = import("netlify-notification-blobs").catch((error) => {
      blobModulePromise = null;
      throw new Error(`Blobs import failed: ${compactError(error)}`);
    });
  }
  return blobModulePromise;
};

const getBlobStore = async () => {
  if (blobStorePromise) return blobStorePromise;
  blobStorePromise = (async () => {
    let blobs;
    try {
      blobs = await loadBlobs();
    } catch (error) {
      if (isNetlifyRuntime()) throw error;
      return null;
    }
    try {
      const getStore = blobs.getStore || blobs.default?.getStore;
      if (typeof getStore !== "function") throw new Error("getStore export was not found");
      if (process.env.NETLIFY_SITE_ID && process.env.NETLIFY_AUTH_TOKEN) {
        return getStore({
          name: STORE_NAME,
          consistency: "strong",
          siteID: process.env.NETLIFY_SITE_ID,
          token: process.env.NETLIFY_AUTH_TOKEN
        });
      }
      return getStore({name: STORE_NAME, consistency: "strong"});
    } catch (error) {
      blobStorePromise = null;
      if (isNetlifyRuntime()) {
        const debug = blobDebug();
        const detail = debug.hasSiteID && debug.hasToken
          ? compactError(error)
          : "Missing NETLIFY_SITE_ID or NETLIFY_AUTH_TOKEN.";
        throw new Error(`Blobs getStore failed: ${detail}`);
      }
      return null;
    }
  })();
  return blobStorePromise;
};

const readJson = async (key, fallback) => {
  if (await postgres.mode() === "postgres") {
    if (key === LEADS_KEY) return (await postgres.rpc({op:"snapshot", scope:{kind:"all"}})).items;
    return (await postgres.rpc({op:"getMeta", key})) ?? clone(fallback);
  }
  const store = await getBlobStore();
  if (!store) return clone(key === LEADS_KEY ? memory.leads : (key === RECOVERY_KEY ? memory.legacyTestIsolation || fallback : memory.settings || fallback));
  try {
    const value = await store.get(key, { type: "json", consistency: "strong" });
    return value ?? clone(fallback);
  } catch (error) {
    throw new Error(`Blobs read failed for ${STORE_NAME}/${key}: ${compactError(error)}`);
  }
};

const writableMode = async () => {
  const current = await postgres.mode();
  if (current === "drain") throw Object.assign(new Error("CRM 正在切换数据存储，请稍后重试"), {statusCode:503,code:"CRM_DRAIN"});
  return current;
};
const writeJson = async (key, value) => {
  const backend = await writableMode();
  if(key===LEADS_KEY) throw new Error("Use conditional CRM lead mutation");
  if (backend === "postgres") {
    await postgres.rpc({op:"setMeta", key, value});
    return {ok:true,storage:"postgres"};
  }
  const store = await getBlobStore();
  if (!store) {
    if (key === LEADS_KEY) memory.leads = clone(value);
    if (key === SETTINGS_KEY) memory.settings = clone(value);
    if (key === RECOVERY_KEY) memory.legacyTestIsolation = clone(value);
    return { ok: true, storage: "memory" };
  }
  try {
    const result = typeof store.setJSON === "function"
      ? await store.setJSON(key, value)
      : await store.set(key, JSON.stringify(value), { contentType: "application/json; charset=utf-8" });
    if (key === LEADS_KEY) memory.leads = clone(value);
    if (key === SETTINGS_KEY) memory.settings = clone(value);
    return { ok: true, storage: "netlify-blobs", result };
  } catch (error) {
    throw new Error(`Blobs write failed for ${STORE_NAME}/${key}: ${compactError(error)}`);
  }
};

const sourceTypeOf = (item = {}) => {
  const sourceType = clean(item.sourceType || item.source_type).toLowerCase();
  const source = clean(item.source).toLowerCase();
  if (sourceType === "whatsapp_click" || source === "whatsapp_click" || source === "whatsapp") return "whatsapp_click";
  if (sourceType === "manual" || source === "manual") return "manual";
  return "website_form";
};

const normalizeStatus = (value, fallback = "new") => {
  const status = clean(value || fallback).toLowerCase();
  if (status === "pending") return "waiting";
  if (["new", "assigned", "contacted", "quoted", "waiting", "won", "closed", "lost", "whatsapp_click", "whatsapp_lead"].includes(status)) return status;
  return fallback;
};

const normalizeAssignedTo = (value) => {
  const assigned = clean(value);
  if (!assigned || /^unassigned$/i.test(assigned) || assigned === "未分配") return "";
  const key = assigned.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (["chen", "chen_gang", "admin", "admin_chen"].includes(key)) return "admin_chen";
  if (["zheng", "zheng_guozhi", "sales_zheng"].includes(key)) return "sales_zheng";
  return assigned;
};

const assignedName = (assignedTo) => {
  const id = normalizeAssignedTo(assignedTo);
  if (id === "admin_chen") return "Chen Gang";
  if (id === "sales_zheng") return "Zheng Guozhi";
  return id || "unassigned";
};

const normalizeWhatsapp = (body = {}) => {
  const raw = firstValue(body.rawWhatsapp, body.raw_whatsapp, body.whatsapp, body.phone, body.mobile, body.tel);
  const suppliedUsername = firstValue(body.whatsappUsername);
  const legacyUsername = /^@[a-z0-9._]{3,35}$/i.test(raw);
  const handle = suppliedUsername || (legacyUsername ? raw : "");
  const whatsappUsername = handle ? "@" + handle.replace(/^@/, "") : "";
  if (legacyUsername) return { rawWhatsapp: "", whatsapp: "", whatsappUsername };
  const digits = raw.replace(/^00/, "").replace(/\D/g, "");
  return { rawWhatsapp: raw, whatsapp: digits || raw, whatsappUsername };
};

const clientIpHash = (event = {}) => {
  const raw = firstValue(
    getHeader(event.headers, "x-nf-client-connection-ip"),
    getHeader(event.headers, "client-ip"),
    getHeader(event.headers, "x-forwarded-for").split(",")[0]
  );
  if (!raw) return "";
  const salt = process.env.ZHONGGU_IP_HASH_SALT || "zhonggu-auto-export";
  return crypto.createHash("sha256").update(`${salt}:${raw}`).digest("hex").slice(0, 24);
};

const normalizeLead = (input = {}, event = {}, options = {}) => {
  const body = input || {};
  const createdAt = firstValue(body.createdAt, body.created_at, body.submittedAt, body.submitted_at, body.timestamp) || nowIso();
  const updatedAt = firstValue(body.updatedAt, body.updated_at) || createdAt;
  const vehicle = firstValue(body.vehicle, body.car_type, body.interestedModel, body.interested_model, body.model, body.car, body.requirement);
  const destinationPort = firstValue(body.destinationPort, body.destination_port, body.port, body.destination);
  const fobOrCif = firstValue(body.fobOrCif, body.fob_or_cif, body.fobCif, body.quoteType, body.quote_type);
  let whatsapp = normalizeWhatsapp(body);
  const requestedSource = clean(options.sourceType || body.sourceType || body.source_type || body.source).toLowerCase();
  const isClick = options.kind === "whatsapp_click" || requestedSource === "whatsapp_click" || clean(body.eventType || body.event_type).toLowerCase().includes("click");
  const isManual = options.kind === "manual" || requestedSource === "manual";
  let review = !isClick && ["pending","format_valid"].includes(body.whatsappReview) ? body.whatsappReview : "";
  // Only a persisted, matching attestation can authorize an exception. New submissions never can.
  const proof=body.profileRecord?.verification;
  if (!isClick && body.whatsappReview==="manual_verified") {
    const valid=!options.kind && Array.isArray(body.profileRecord?.history) && proof?.actorId && proof.at &&
      proof.raw===body.rawWhatsapp && proof.number===body.whatsapp && /^[1-9]\d{6,14}$/.test(proof.number);
    review=valid?"manual_verified":"pending";
  }
  if(review){
    const raw=clean(body.rawWhatsapp);
    const phone=review==="format_valid" && require("../../scripts/lib/phone").normalize(raw);
    whatsapp={...whatsapp,rawWhatsapp:raw,whatsapp:review==="manual_verified"?proof.number:phone?phone.number.slice(1):""};
  }
  const source = isClick ? "whatsapp_click" : isManual ? "manual" : "website_form";
  const sourceType = isClick ? "whatsapp_click" : isManual ? "manual" : "website";
  const sourceUrl = firstValue(body.sourceUrl, body.source_url, body.pageUrl, body.page_url, body.url, getHeader(event.headers, "referer"));
  const idPrefix = isClick ? "WA" : isManual ? "MAN" : "INQ";
  const notes = Array.isArray(body.notes) ? body.notes : [];
  const noteText = firstValue(body.note, body.followUp, body.follow_up);
  const isTest = options.isTest === true || body.is_test === true || clean(body.is_test || body.isTest).toLowerCase() === "true";
  const testType = isTest ? firstValue(body.test_type, body.testType) : "";
  const testId = isTest ? firstValue(body.test_id, body.testId) : "";
  if (noteText && !notes.some((note) => clean(note.text) === noteText)) notes.push({ id: leadId("NOTE"), createdAt: nowIso(), authorName: "admin", text: noteText });

  return {
    id: firstValue(body.id, body.leadId, body.lead_id) || (isTest && testId ? testId : leadId(idPrefix)),
    createdAt,
    updatedAt,
    source,
    sourceType,
    sourceDetail: firstValue(body.sourceDetail, body.source_detail) || (isClick ? "WhatsApp Click" : isManual ? "Manual CRM Entry" : "Website Inquiry Form"),
    sourceChannel: firstValue(body.sourceChannel, body.source_channel),
    sourceEntry: firstValue(body.sourceEntry, body.source_entry),
    ...(firstValue(body.sourceEntry, body.source_entry) === "car_sourcing" && { listingUrl: firstValue(body.listingUrl, body.listing_url) }),
    sourceButton: firstValue(body.sourceButton, body.source_button, body.buttonText, body.button_text),
    name: firstValue(body.name, body.customerName, body.customer_name, body.contact_name, body.fullName, body.full_name) || (isClick ? "未知客户" : ""),
    country: firstValue(body.country, body.market_country),
    market: firstValue(body.market, body.market_region, body.market_country) || "Other",
    whatsapp: whatsapp.whatsapp,
    rawWhatsapp: whatsapp.rawWhatsapp,
    ...(review?{whatsappReview:review}:{}),
    whatsappUsername: whatsapp.whatsappUsername,
    countryCode: firstValue(body.countryCode, body.callingCode, body.calling_code),
    whatsappLocal: firstValue(body.whatsappLocal, body.phoneNumber, body.phone_number),
    phoneCountry: firstValue(body.phoneCountry),
    email: firstValue(body.email, body.mail, body.emailAddress, body.customerEmail),
    replyChannel: firstValue(body.replyChannel, body.reply_channel) || (whatsapp.whatsapp || whatsapp.whatsappUsername ? "whatsapp" : firstValue(body.email, body.mail, body.emailAddress, body.customerEmail) ? "email" : ""),
    language: firstValue(body.language, body.lang),
    // Accept classification only from staff creation or a saved CRM record.
    ...((!options.kind || (options.kind==="manual" && options.manualActor)) && !isClick
      ? {...needs.stored(body), ...(body.customerType ? {customerType:body.customerType} : {}),
         ...(typeof body.companyName==="string" ? {companyName:body.companyName} : {})} : {}),
    vehicle,
    car_type: vehicle,
    interestedModel: firstValue(body.interestedModel, body.interested_model) || vehicle,
    quantity: firstValue(body.quantity, body.qty),
    budget: firstValue(body.budget, body.budgetPerUnit, body.budget_per_unit, body.totalBudget, body.total_budget),
    fobOrCif,
    quoteType: fobOrCif || firstValue(body.quoteType, body.quote_type) || "Unknown",
    destinationPort,
    message: firstValue(body.message, body.requirements, body.remark, body.comments),
    status: isClick ? "whatsapp_click" : normalizeStatus(body.status, "new"),
    assignmentVersion: clean(body.assignmentVersion),
    ...(!isClick && !options.kind && Array.isArray(body.followup?.events) ? {followup:body.followup} : {}),
    ...(!options.kind && Number.isFinite(Date.parse(body.lastFollowUpAt)) ? {lastFollowUpAt:body.lastFollowUpAt} : {}),
    assignedTo: isTest ? "" : normalizeAssignedTo(firstValue(body.assignedTo, body.assigned_to, body.owner, body.salesId, body.sales_id)),
    assignedName: isTest ? "unassigned" : assignedName(firstValue(body.assignedTo, body.assigned_to, body.owner, body.salesId, body.sales_id)),
    notes,
    note: notes.length ? notes[notes.length - 1].text : "",
    pageUrl: sourceUrl,
    sourcePage: firstValue(body.sourcePage, body.source_page, body.page) || sourceUrl,
    sourceUrl,
    attribution: normalizeAttribution(body.attribution),
    userAgent: firstValue(body.userAgent, body.user_agent, getHeader(event.headers, "user-agent")),
    ipHash: firstValue(body.ipHash, body.ip_hash) || clientIpHash(event),
    eventType: firstValue(body.eventType, body.event_type),
    leadSessionId: firstValue(body.leadSessionId, body.lead_session_id),
    converted: body.converted === true || clean(body.converted).toLowerCase() === "true",
    convertedLeadId: firstValue(body.convertedLeadId, body.converted_lead_id),
    sourceSubmissionId: firstValue(body.sourceSubmissionId, body.netlifySubmissionId, body.netlify_submission_id),
    submissionId: /^[a-f0-9-]{36}$/i.test(clean(body.submissionId)) ? clean(body.submissionId) : "",
    is_test: isTest,
    test_type: testType,
    test_id: testId,
    ...(!options.kind && Array.isArray(body.profileRecord?.history) ? {profileRecord:body.profileRecord} : {}),
    raw: body.raw && typeof body.raw === "object" ? body.raw : body
  };
};

const readLeadsRaw = async (id) => {
  const stored = id && await postgres.mode() === "postgres"
    ? postgres.rpc({op:"snapshot",scope:{kind:"ids",ids:[id]}}).then(result => result.items)
    : readJson(LEADS_KEY, []);
  const [value, registry] = await Promise.all([stored, readJson(RECOVERY_KEY, {})]);
  return Array.isArray(value) ? value.map((item) => legacyRecovery.applyIsolation(normalizeLead(item), registry)) : [];
};

// Separate, narrowly scoped registry: recovery never rewrites leads.json or
// triggers Forms import. Re-imported legacy rows retain their isolation on read.
const inspectApprovedTestRecovery = async () => legacyRecovery.planRecovery(
  await readJson(LEADS_KEY, []), await readJson(RECOVERY_KEY, {})
);
const restoreApprovedTestIsolation = async (fingerprint) => {
  const records = await readJson(LEADS_KEY, []);
  const current = await readJson(RECOVERY_KEY, {});
  const plan = legacyRecovery.planRecovery(records, current);
  if (!plan.eligible) throw Object.assign(new Error('Fixed identity or record metadata did not match; no writes'), { statusCode: 409 });
  if (plan.complete) return { ...plan, changed: 0, externalActionsSuppressed: true };
  if (!fingerprint || fingerprint !== plan.fingerprint) throw Object.assign(new Error('Recovery preview is stale; refresh before restoring'), { statusCode: 409 });
  await writeJson(RECOVERY_KEY, legacyRecovery.makeRegistry(plan, current));
  const verified = await inspectApprovedTestRecovery();
  if (!verified.complete) throw Object.assign(new Error('Recovery verification failed; inspect before retrying'), { statusCode: 409 });
  return { ...verified, changed: plan.records.filter(item => !item.applied).length, externalActionsSuppressed: true };
};

// Every writer of leads.json must recompute its change against a fresh, strong snapshot.
const { mutateSnapshot } = require("../lib/crm-conditional-write");
const mutateLeads = async (transform, scope = {kind:"all"}) => {
  const backend = await writableMode();
  if (backend === "postgres") {
    const registry = await readJson(RECOVERY_KEY, {});
    return postgres.mutateRows(async raw => {
      const items = raw.map(item => legacyRecovery.applyIsolation(normalizeLead(structuredClone(item)), registry));
      const original = new Map(items.map((item, i) => [item.id, {normalized:structuredClone(item), raw:raw[i]}]));
      const result = await transform(items);
      if (result.items) result.items = result.items.map(item => {
        const prior = original.get(item.id);
        if (prior && require("node:util").isDeepStrictEqual(prior.normalized, item)) return prior.raw;
        return {...prior?.raw, ...item};
      });
      return result;
    }, scope);
  }
  const store = await getBlobStore();
  return mutateSnapshot({
    store, key: LEADS_KEY,
    readMemory: () => memory.leads,
    writeMemory: value => { memory.leads = clone(value); },
    transform: async raw => {
      const registry = await readJson(RECOVERY_KEY, {});
      if (!Array.isArray(raw)) throw new Error("CRM lead storage is not an array");
      const items = raw.map(item => legacyRecovery.applyIsolation(normalizeLead(item), registry));
      const result = await transform(items);
      if (result.items) result.items = result.items.map(item=>normalizeLead(item));
      return result;
    }
  });
};

const mergeLeads = (existing, incoming) => {
  const byId = new Map();
  existing.forEach((item) => byId.set(item.id, item));
  incoming.forEach((item) => {
    const duplicate = [...byId.values()].find((existingItem) => item.sourceSubmissionId && existingItem.sourceSubmissionId === item.sourceSubmissionId);
    if (duplicate) byId.set(duplicate.id, { ...duplicate, ...item, id: duplicate.id, notes: duplicate.notes?.length ? duplicate.notes : item.notes });
    else byId.set(item.id, item);
  });
  return [...byId.values()].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
};

const netlifyApi = async (path) => {
  const token = process.env.NETLIFY_AUTH_TOKEN;
  if (!token) throw new Error("NETLIFY_AUTH_TOKEN is not configured");
  const response = await fetch(`https://api.netlify.com/api/v1${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Netlify API ${path} failed with HTTP ${response.status}`);
  return response.json();
};

const importNetlifyFormsIfConfigured = async () => {
  if (!process.env.NETLIFY_AUTH_TOKEN || !process.env.NETLIFY_SITE_ID) return { enabled: false, imported: 0 };
  const formName = process.env.NETLIFY_FORM_NAME || "inquiry";
  const forms = await netlifyApi(`/sites/${encodeURIComponent(process.env.NETLIFY_SITE_ID)}/forms`);
  const form = (Array.isArray(forms) ? forms : []).find((item) => item.name === formName || item.id === formName);
  if (!form?.id) return { enabled: true, imported: 0, warning: `Netlify form ${formName} not found` };
  const submissions = await netlifyApi(`/forms/${encodeURIComponent(form.id)}/submissions?per_page=${MAX_FORM_IMPORT}`);
  const imported = (Array.isArray(submissions) ? submissions : []).map((item) => normalizeLead({
    ...(item.data || {}),followup:undefined,lastFollowUpAt:undefined,customerType:undefined,companyName:undefined,
    ...Object.fromEntries(needs.keys.map(key=>[key,undefined])),
    id: item.id ? `NF-${item.id}` : "",
    createdAt: item.created_at,
    updatedAt: item.created_at,
    source: "netlify-form",
    sourceType: "website",
    sourceSubmissionId: item.id,
    userAgent: item.user_agent,
    raw: { netlifySubmission: item }
  }));
  if (!imported.length) return { enabled: true, imported: 0 };
  return mutateLeads(existing => {
    // Historical imports may add records, but may not overwrite live ownership, notes or test flags.
    const newRecords = imported.filter(item => !existing.some(old => old.id===item.id || (item.sourceSubmissionId && old.sourceSubmissionId===item.sourceSubmissionId)));
    const merged = mergeLeads(existing, newRecords);
    const count=merged.length-existing.length;
    return {items:count?merged:null,value:{enabled:true,imported:count}};
  });
};

// Keep manual classifications separate from the original customer records.
const manualPrefix = "owner-test-inquiries/";
async function markedIds() {
  if (await postgres.mode() === "postgres") return new Set(await postgres.rpc({op:"marked"}));
  const store = await getBlobStore();
  if (!store) return new Set(memory.manualIds || []);
  const { blobs } = await store.list({prefix: manualPrefix});
  return new Set(blobs.map(({key}) => decodeURIComponent(key.slice(manualPrefix.length))));
}
async function setManualTest(id, enabled) {
  const backend = await writableMode();
  const original = (await readLeadsRaw()).find(item => item.id === id);
  if (!original) return false;
  if (original.is_test || sourceTypeOf(original) === "whatsapp_click") {
    throw Object.assign(new Error("仅可对正式询盘执行此操作"), {statusCode:409});
  }
  if (backend === "postgres") return postgres.rpc({op:"mark", id, enabled});
  const store = await getBlobStore();
  if (store) {
    const key = manualPrefix + encodeURIComponent(id);
    if (enabled) await store.setJSON(key, {id});
    else await store.delete(key);
  } else {
    const ids = new Set(memory.manualIds || []);
    if (enabled) ids.add(id);
    else ids.delete(id);
    memory.manualIds = [...ids];
  }
  return true;
}

function classifyLead(item, marked) {
  return !item.is_test && marked
    ? { ...item, is_test:true, test_type:"owner_marked", test_id:item.id, assignedTo:"", assignedName:"unassigned" }
    : item;
}
const readLeads = async (options = {}) => {
  let formsImport = null;
  if (options.syncForms && await postgres.mode() !== "drain") {
    try { formsImport = await importNetlifyFormsIfConfigured(); }
    catch (error) { formsImport = { enabled: true, imported: 0, error: error.message }; }
  }
  let items;
  if(await postgres.mode()==="postgres"){
    const scope=options.id?{kind:"ids",ids:[options.id]}:{kind:"all"};
    const bundle=await postgres.rpc({op:"snapshot",scope,includeFlags:true});
    if(bundle.followupProtocol===1){
      items=followSave.fromBundle(bundle,normalizeLead,options.id);
    }else{
      // Old gateway ignores includeFlags. Reuse its snapshot and fetch the two
      // isolation sources on the warm connection. Never infer an empty list.
      const registry=await readJson(RECOVERY_KEY,{});
      const marked=await markedIds();
      items=bundle.items.map(raw=>{const item=legacyRecovery.applyIsolation(normalizeLead(raw),registry);
        return classifyLead(item,marked.has(item.id));});
    }
  }else{
    const [originals, marked]=await Promise.all([readLeadsRaw(options.id),markedIds()]);
    items=originals.map(item=>classifyLead(item,marked.has(item.id)));
  }
  items.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return { items, formsImport };
};

const createLead = async (body, event = {}, options = {}) => {
  let lead = normalizeLead({...body,profileRecord:undefined,followup:undefined,lastFollowUpAt:undefined}, event, options);
  delete lead.profileRecord;
  lead.assignmentVersion = options.kind==="manual" && lead.assignedTo ? crypto.randomUUID() : "";
  if(lead.assignmentVersion && follow.eligible(lead))lead=follow.reset(lead,Date.now());
  return mutateLeads(async existing => {
  if (lead.is_test && lead.test_id) {
    const duplicate = existing.find((item) => item.is_test && item.test_id === lead.test_id);
    if (duplicate) {
      const {profileRecord, ...safe} = duplicate;
      return { value:{ lead: safe, duplicate: true, storage: "existing" } };
    }
  }
  if (!lead.is_test && lead.submissionId) {
    const duplicate = existing.find(item => !item.is_test && item.submissionId === lead.submissionId && item.whatsapp === lead.whatsapp && (lead.whatsappReview!=="pending" || (item.whatsappReview==="pending" && item.rawWhatsapp===lead.rawWhatsapp && item.countryCode===lead.countryCode)) && item.whatsappUsername === lead.whatsappUsername && item.email.toLowerCase() === lead.email.toLowerCase() && item.replyChannel === lead.replyChannel && item.name === lead.name);
    if (duplicate) {
      const {profileRecord, ...safe} = duplicate;
      return { value:{ lead: safe, duplicate: true, storage: "existing" } };
    }
  }
  if (options.manualActor) {
    const marked = await markedIds();
    const digits = v=>require("../../scripts/lib/phone").digits(v).trim().replace(/^00/,"").replace(/\D/g,"");
    const username = v=>String(v||"").trim().replace(/^@/,"").toLowerCase();
    const email = v=>String(v||"").trim().toLowerCase();
    const phone = digits(lead.whatsapp || (lead.whatsappReview==="pending"?lead.rawWhatsapp:""));
    const handle = username(lead.whatsappUsername);
    const mail = email(lead.email);
    const matches = existing.filter(item=>!item.is_test && !marked.has(item.id) && sourceTypeOf(item)!=="whatsapp_click" && (
      (phone && digits(item.whatsapp || (item.whatsappReview==="pending"?item.rawWhatsapp:""))===phone) ||
      (handle && username(item.whatsappUsername)===handle) ||
      (mail && email(item.email)===mail)
    ));
    if(matches.length){
      const actor=options.manualActor;
      const own=matches.every(item=>item.assignedTo===actor.id);
      const mayView=actor.role==="admin" || own;
      return {value:{contactConflict:true,existingId:mayView&&matches.length===1?matches[0].id:undefined,message:mayView?"该客户已存在，请查看已有记录。":"该客户已存在，请联系管理员处理。"}};
    }
  }
  if(existing.some(item=>item.id===lead.id || (lead.sourceSubmissionId && item.sourceSubmissionId===lead.sourceSubmissionId))){
    throw Object.assign(new Error("询盘编号已存在，请刷新后重试"),{statusCode:409});
  }
  return {items:mergeLeads(existing,[lead]),value:{lead,ok:true,storage:"netlify-blobs"},includeStorage:true};
  }, options.manualActor ? {kind:"all"} : {kind:"create", id:lead.id, submissionId:lead.submissionId, sourceSubmissionId:lead.sourceSubmissionId, test_id:lead.test_id});
};

const recoverSyntheticFormAttempts = async (testId = "", approvedIds = []) => {
  const marker = clean(testId);
  const ids = [...new Set((approvedIds || []).map(clean).filter(Boolean))];
  if (!/^AUTO-TEST-\d{8}$/.test(marker) || !ids.length) return { recovered: 0, canonicalId: "", duplicateIds: [] };
  return mutateLeads(items => {
  const candidates = ids.map((id) => items.find((item) => item.id === id)).filter(Boolean);
  const allApprovedRecordsMatch = candidates.length === ids.length && candidates.every((item) => !item.is_test
    && item.name === "[AUTO TEST] Daily Inquiry Check"
    && item.country === "Automation Test"
    && (item.vehicle === "[AUTO TEST]" || item.interestedModel === "[AUTO TEST]")
    && clean(item.message).includes(marker));
  if (!allApprovedRecordsMatch) throw new Error("Approved synthetic recovery records did not match the fixed test identity");

  candidates.sort((left, right) => {
    const leftRank = String(left.id || "").startsWith("INQ-") ? 0 : 1;
    const rightRank = String(right.id || "").startsWith("INQ-") ? 0 : 1;
    return leftRank - rightRank || new Date(left.createdAt || 0) - new Date(right.createdAt || 0);
  });
  const duplicateIds = [];
  candidates.forEach((candidate, index) => {
    candidate.is_test = true;
    candidate.test_type = index === 0 ? "daily_morning_check" : "daily_morning_check_recovered_duplicate";
    candidate.test_id = index === 0 ? marker : `${marker}-RECOVERED-${index}`;
    candidate.assignedTo = "";
    candidate.assignedName = "unassigned";
    candidate.updatedAt = nowIso();
    if (index > 0) duplicateIds.push(candidate.id);
  });
  return {items,value:{recovered:candidates.length,canonicalId:candidates[0].id,duplicateIds}};
  });
};

async function editProfile(id, input, user, review=false) {
  // Contact changes need a consistent duplicate check, including concurrent creates.
  const contactEdit=review || ["whatsapp","whatsappUsername","email"].some(k=>Object.hasOwn(input?.changes || {},k));
  return mutateLeads(async items=>{
    const index=items.findIndex(item=>item.id===id);
    if(index<0) return {value:null};
    const current=items[index];
    if(user.role!=="admin" && (!user.id || user.role!=="sales" || current.assignedTo!==user.id))
      return {value:null};
    const marked=await markedIds();
    if(current.is_test || marked.has(id) || sourceTypeOf(current)==="whatsapp_click")
      throw Object.assign(new Error("该记录只读。"),{statusCode:403});
    const others=contactEdit ? items.filter(i=>!i.is_test && !marked.has(i.id) && sourceTypeOf(i)!=="whatsapp_click") : [];
    const profile=require("../lib/customer-profile");
    const next=(review ? profile.reviewWhatsapp : profile.edit)(current,input,user,others);
    const saved=normalizeLead(follow.contactChange(current,next,Date.now()));
    items[index]=saved;
    return {items,value:saved};
  },contactEdit ? {kind:"all"} : {kind:"ids",ids:[id]});
}

async function recordFollowup(id,input,user){
  const linking=user.role==="admin" && Boolean(input?.duplicateOf);
  const receipt=followSave.identity(id,input,user);
  if(receipt && !linking && input.context && await writableMode()==="postgres"){
    const state=followSave.unpack(input.context,id,user);
    if(state)return followSave.append(id,input,user,receipt,state,normalizeLead);
  }
  const scope=linking?{kind:"all"}:{kind:"ids",ids:[id]};
  return mutateLeads(async items=>{
    const index=items.findIndex(l=>l.id===id);
    const lead=items[index];
    if(!lead || (user.role!=="admin" && (!user.id || user.id!==lead.assignedTo)))return {value:null};
    if((await markedIds()).has(id))throw Object.assign(new Error("测试记录只读。"),{statusCode:403});
    if(lead.is_test)throw Object.assign(new Error("测试记录只读。"),{statusCode:403});
    if(followSave.replay(lead,receipt,user))return {value:{before:lead,after:lead,replayed:true}};
    const saved=normalizeLead(follow.complete(lead,input,user));
    if(receipt)Object.assign(saved.notes.at(-1),receipt);
    if(follow.merged(saved)){
      const master=items.find(row=>row.id===saved.followup.duplicateOf);
      const child=items.some(row=>row.followup?.duplicateOf===id);
      if(!linking || !master || !follow.eligible(master) || follow.stopped(master) ||
          master.followup?.review || (await markedIds()).has(master.id) || child || saved.followup.deals.length)
        throw Object.assign(new Error("请指定可用主客户。含成交或已关联其他询盘的客户须保留为主记录。"),{statusCode:400});
    }
    items[index]=saved;
    return {items,value:{before:lead,after:saved}};
  },scope);
}

const updateLead = async (id, patch = {}, user = {}, onSaved) => {
  const outcome = await mutateLeads(async existing => {
  const index = existing.findIndex((item) => item.id === id);
  if (index < 0) return {value:null};
  const current = existing[index];
  if (["sales","supervisor"].includes(user.role) && current.assignedTo !== user.id) return {value:null};
  if (current.is_test || (await markedIds()).has(id)) throw Object.assign(new Error("Synthetic records are read-only; contact, assignment and changes are disabled"), { statusCode: 403 });
  if(Object.hasOwn(patch,"status") && follow.eligible(current))
    throw Object.assign(new Error("请在客户详情中填写跟进结果和文字说明。"),{statusCode:400});
  let next = { ...current, updatedAt: nowIso() };
  ["status", "market", "destinationPort", "budget", "vehicle", "interestedModel", "quantity", "fobOrCif", "quoteType", "message", "email", "whatsapp", "name", "country"].forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(patch, field)) next[field] = clean(patch[field]);
  });
  if(current.whatsappReview && Object.prototype.hasOwnProperty.call(patch,"whatsapp")){
    if (current.whatsappReview==="manual_verified")
      throw Object.assign(new Error("请通过编辑客户信息修改已核实号码。"),{statusCode:409});
    const raw=clean(patch.whatsapp);
    const folded=require("../../scripts/lib/phone").digits(raw);
    const phone=/^(?:\+|00)/.test(folded)?require("../../scripts/lib/phone").normalize(folded):null;
    if(raw && !phone)throw Object.assign(new Error("请核实后填写有效国际号码"),{statusCode:400});
    next.rawWhatsapp=raw; next.whatsapp=phone?.number||""; next.whatsappReview=phone?"format_valid":"";
    next.countryCode=phone?.callingCode||"";next.whatsappLocal=phone?.nationalNumber||"";next.phoneCountry=phone?.country||"";
    next.replyChannel=phone||next.whatsappUsername?"whatsapp":next.email?"email":"";
  }
  if (Object.prototype.hasOwnProperty.call(patch, "assignedTo")) {
    if (patch.onlyIfUnassigned && current.assignedTo) throw Object.assign(new Error("这条询盘已分配，请刷新后查看当前负责人。"), { statusCode: 409 });
    next.assignedTo = normalizeAssignedTo(patch.assignedTo);
    if (current.assignedTo !== next.assignedTo) {
      next.assignmentVersion = crypto.randomUUID();
      if(follow.eligible(next)){
        if(follow.stopped(current) || current.followup?.review)
          throw Object.assign(new Error("请先完成审核或恢复跟进，再调整负责人。"),{statusCode:409});
        next=follow.reset(next,Date.now());
      }
    }
    next.assignedName = assignedName(next.assignedTo);
    if (next.assignedTo && next.status === "new") next.status = "assigned";
  }
  if (patch.status) next.status = normalizeStatus(patch.status, next.status);
  const noteText = firstValue(patch.note, patch.followUp, patch.follow_up);
  if (noteText) {
    next.notes = Array.isArray(next.notes) ? [...next.notes] : [];
    next.notes.push({ id: leadId("NOTE"), createdAt: nowIso(), authorName: user.name || user.username || "admin", text: noteText });
    next.note = noteText;
    // A free-form memo never completes a follow-up task.
  }
  next.car_type = next.vehicle;
  next.interestedModel = next.interestedModel || next.vehicle;
  if(current.assignedTo===next.assignedTo)next=follow.contactChange(current,next,Date.now());
  existing[index] = normalizeLead(next);
  return {items:existing,value:{before:current,after:existing[index]}};
  }, {kind:"ids", ids:[id]});
  if(!outcome) return null;
  if(onSaved) await onSaved(outcome.before,outcome.after);
  return outcome.after;
};

const searchableText = item => [item.id, item.test_id, item.name, item.country, item.market, item.whatsapp, item.rawWhatsapp, item.whatsappUsername, item.email, item.vehicle, item.interestedModel, item.message, item.sourcePage, item.sourceUrl, item.assignedTo, item.assignedName].join(" ").toLowerCase();
const textMatch = (item, keyword) => !keyword || searchableText(item).includes(clean(keyword).toLowerCase());

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const shanghaiStartOfDay = (value = new Date(), offset = 0) => {
  const shifted = new Date(new Date(value).getTime() + SHANGHAI_OFFSET_MS);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + offset) - SHANGHAI_OFFSET_MS);
};
const startOfDay = (offset = 0) => shanghaiStartOfDay(new Date(), offset);
const startOfMonth = () => {
  const shifted = new Date(Date.now() + SHANGHAI_OFFSET_MS);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1) - SHANGHAI_OFFSET_MS);
};
const inRange = (value, start, end) => { const time = new Date(value || 0).getTime(); return time >= start.getTime() && (!end || time < end.getTime()); };

function dateBounds(range) {
  if (range === "today") return {start:+startOfDay(), end:+startOfDay(1)};
  if (range === "yesterday") return {start:+startOfDay(-1), end:+startOfDay()};
  if (range === "last7") return {start:+startOfDay(-6)};
  if (range === "month") return {start:+startOfMonth()};
  return {};
}
function inquiryFilters(params, customersOnly = false) {
  const get = key => clean(params.get(key));
  const exact = {is_test:firstValue(get("is_test"), get("isTest")).toLowerCase() === "true"};
  for (const key of ["replyChannel", "market"]) if (get(key)) exact[key] = get(key);
  const owner = normalizeAssignedTo(get("assignedTo"));
  if (owner) exact.assignedTo = owner;
  if (get("status")) exact.status = normalizeStatus(get("status"));
  if (get("entry") === "car_sourcing") exact.sourceEntry = "car_sourcing";
  const testId = firstValue(get("test_id"), get("testId"));
  if (testId) exact.test_id = testId;
  const types = ["website_form","manual","whatsapp_click"];
  const tab = {website:"website_form",manual:"manual",whatsapp:"whatsapp_click"}[get("leadType")];
  const source = get("source");
  const selected = types.filter(type => (!tab || type === tab) &&
    (!customersOnly || type !== "whatsapp_click") &&
    (!source || source === type || (type === "website_form" && source === "website")));
  return {exact, types:selected.length === types.length ? null : selected,
    q:firstValue(get("q"), get("keyword")).toLowerCase(),
    ...dateBounds(firstValue(get("range"), get("dateRange")))};
}

function datePass(item, range) {
  const {start, end} = dateBounds(range);
  if (start === undefined) return true;
  const time = new Date(item.createdAt || 0).getTime();
  return time >= start && (end === undefined || time < end);
}

const filterLeads = (items = [], params = new URLSearchParams()) => {
  const source = clean(params.get("source"));
  const status = clean(params.get("status"));
  const replyChannel = clean(params.get("replyChannel"));
  const market = clean(params.get("market"));
  const assignedTo = normalizeAssignedTo(params.get("assignedTo"));
  const q = firstValue(params.get("q"), params.get("keyword"));
  const range = firstValue(params.get("range"), params.get("dateRange"));
  const leadType = clean(params.get("leadType"));
  const entry = clean(params.get("entry"));
  const testFilter = firstValue(params.get("is_test"), params.get("isTest")).toLowerCase();
  const testId = firstValue(params.get("test_id"), params.get("testId"));
  const matchesNeeds=needs.predicate(params);
  const filtered=items.filter((item) => {
    if(matchesNeeds && (sourceTypeOf(item)==="whatsapp_click" || !matchesNeeds(item)))return false;
    if (testFilter === "true" && !item.is_test) return false;
    if (testFilter !== "true" && item.is_test) return false;
    if (testId && item.test_id !== testId) return false;
    if (replyChannel && item.replyChannel !== replyChannel) return false;
    if (entry === "car_sourcing" && item.sourceEntry !== entry) return false;
    const type = sourceTypeOf(item);
    if (leadType === "website" && type !== "website_form") return false;
    if (leadType === "manual" && type !== "manual") return false;
    if (leadType === "whatsapp" && type !== "whatsapp_click") return false;
    if (source && type !== source && item.source !== source && item.sourceType !== source) return false;
    if (status && normalizeStatus(item.status) !== normalizeStatus(status)) return false;
    if (market && item.market !== market) return false;
    if (assignedTo && normalizeAssignedTo(item.assignedTo) !== assignedTo) return false;
    if (!datePass(item, range)) return false;
    if (!textMatch(item, q)) return false;
    return true;
  });
  return follow.select(filtered,params.get("due"));
};

const isWebsiteForm = (item) => sourceTypeOf(item) === "website_form";
const isManual = (item) => sourceTypeOf(item) === "manual";
const isWhatsappClick = (item) => sourceTypeOf(item) === "whatsapp_click";
const isWhatsappButtonForm = (item) => isWebsiteForm(item) && /whatsapp/i.test([item.sourceDetail, item.sourceChannel, item.sourceEntry, item.sourceButton].join(" "));
const isAssigned = (item) => Boolean(normalizeAssignedTo(item.assignedTo));

const buildStats = (items = []) => {
  const businessItems = items.filter((item) => !item.is_test);
  const customer = businessItems.filter((item) => !isWhatsappClick(item));
  const today = startOfDay();
  const tomorrow = startOfDay(1);
  const yesterday = startOfDay(-1);
  const last7 = startOfDay(-6);
  const month = startOfMonth();
  const countStatus = (status) => customer.filter((item) => normalizeStatus(item.status) === status).length;
  const websiteForm = businessItems.filter(isWebsiteForm).length;
  const manual = businessItems.filter(isManual).length;
  const salesManual = businessItems.filter(item=>isManual(item) && item.sourceChannel==="sales_self_entry").length;
  const whatsappClicks = businessItems.filter(isWhatsappClick).length;
  const whatsappForms = businessItems.filter(isWhatsappButtonForm).length;
  const stats = {
    total: customer.length,
    today: customer.filter((item) => inRange(item.createdAt, today, tomorrow)).length,
    yesterday: customer.filter((item) => inRange(item.createdAt, yesterday, today)).length,
    last7Days: customer.filter((item) => inRange(item.createdAt, last7)).length,
    thisMonth: customer.filter((item) => inRange(item.createdAt, month)).length,
    new: countStatus("new") + countStatus("assigned"),
    assigned: customer.filter(isAssigned).length,
    contacted: countStatus("contacted"),
    quoted: countStatus("quoted"),
    waiting: countStatus("waiting"),
    won: countStatus("won"),
    closed: countStatus("closed"),
    lost: countStatus("lost"),
    website: websiteForm,
    manual,
    whatsapp: whatsappClicks,
    whatsappToday: businessItems.filter((item) => isWhatsappClick(item) && inRange(item.createdAt, today, tomorrow)).length,
    unassigned: customer.filter((item) => !isAssigned(item)).length
  };
  return {
    ...stats,
    customerLeads: { total: customer.length, today: stats.today, yesterday: stats.yesterday, last7Days: stats.last7Days, thisMonth: stats.thisMonth },
    source: {
      allLeads: customer.length,
      websiteForm,
      whatsappForm: whatsappForms,
      manual,
      salesManual,
      whatsappClickLeads: whatsappClicks,
      whatsappRawClicks: whatsappClicks,
      whatsappConvertedClicks: businessItems.filter((item) => isWhatsappClick(item) && item.converted).length,
      whatsappClickConversionRate: whatsappClicks ? `${Math.round((businessItems.filter((item) => isWhatsappClick(item) && item.converted).length / whatsappClicks) * 100)}%` : "0%"
    },
    assignment: {
      unassigned: stats.unassigned,
      assigned: stats.assigned,
      admin_chen: customer.filter((item) => normalizeAssignedTo(item.assignedTo) === "admin_chen").length,
      sales_zheng: customer.filter((item) => normalizeAssignedTo(item.assignedTo) === "sales_zheng").length
    },
    status: { new: countStatus("new") + countStatus("assigned"), contacted: stats.contacted, quoted: stats.quoted, waiting: stats.waiting, won: stats.won, lost: stats.lost, closed: stats.closed },
    tabs: { websiteForm, manual, whatsappClick: whatsappClicks, all: customer.length },
    synthetic: { total: items.filter((item) => item.is_test).length }
  };
};

const buildDailyReport = (items = [], options = {}) => {
  const now = options.now ? new Date(options.now) : new Date();
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const businessItems = items.filter((item) => !item.is_test);
  const customer = businessItems.filter((item) => !isWhatsappClick(item));
  const clicks = businessItems.filter(isWhatsappClick);
  const within = (item, since) => {
    const created = new Date(item.createdAt || 0);
    return Number.isFinite(created.getTime()) && created >= since && created <= now;
  };
  const customer24h = customer.filter((item) => within(item, since24h));
  const clicks24h = clicks.filter((item) => within(item, since24h));
  const customer7d = customer.filter((item) => within(item, since7d));
  const unresolvedStatuses = new Set(["new", "assigned"]);
  const overdue = customer.filter((item) => {
    const created = new Date(item.createdAt || 0);
    return Number.isFinite(created.getTime())
      && created < since24h
      && unresolvedStatuses.has(normalizeStatus(item.status));
  });
  const unassigned = customer24h.filter((item) => !isAssigned(item));
  const countBy = (list, getter, fallback = "Unknown") => Object.fromEntries(
    [...list.reduce((map, item) => {
      const key = clean(getter(item)) || fallback;
      map.set(key, (map.get(key) || 0) + 1);
      return map;
    }, new Map())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  );
  const contactKey = (item) => clean(item.whatsapp || item.whatsappUsername || item.email).toLowerCase();
  const duplicateGroups = [...customer.reduce((map, item) => {
    const key = contactKey(item);
    if (!key) return map;
    const group = map.get(key) || [];
    group.push(item);
    map.set(key, group);
    return map;
  }, new Map()).values()].filter((group) => group.length > 1);
  const publicLead = (item) => ({
    id: item.id,
    createdAt: item.createdAt,
    name: item.name || "Unknown",
    country: item.country || item.market || "Unknown",
    vehicle: item.vehicle || item.interestedModel || "Unknown",
    quoteType: item.fobOrCif || item.quoteType || "Unknown",
    destinationPort: item.destinationPort || "",
    source: sourceTypeOf(item),
    status: normalizeStatus(item.status),
    assignedTo: assignedName(item.assignedTo)
  });
  const priority = customer24h
    .filter((item) => {
      const text = [item.message, item.vehicle, item.fobOrCif, item.destinationPort].join(" ");
      return !isAssigned(item) || /\b(fob|cif|stock|inventory|vin|urgent|delivery|document|price|quote)\b/i.test(text);
    })
    .slice(0, 20)
    .map(publicLead);

  return {
    generatedAt: now.toISOString(),
    window: { from: since24h.toISOString(), to: now.toISOString() },
    summary: {
      newLeads24h: customer24h.length,
      whatsappClicks24h: clicks24h.length,
      unassigned24h: unassigned.length,
      overdueFirstFollowUp: overdue.length,
      last7Days: customer7d.length,
      sevenDayDailyAverage: Number((customer7d.length / 7).toFixed(1)),
      duplicateContactGroups: duplicateGroups.length
    },
    sources24h: countBy(customer24h, sourceTypeOf),
    countries24h: countBy(customer24h, (item) => item.country || item.market),
    vehicles24h: countBy(customer24h, (item) => item.vehicle || item.interestedModel),
    statusesAll: countBy(customer, (item) => normalizeStatus(item.status)),
    assigneesAll: countBy(customer, (item) => assignedName(item.assignedTo), "unassigned"),
    priorityLeads: priority,
    unassignedLeads: unassigned.slice(0, 20).map(publicLead),
    overdueLeads: overdue.slice(0, 20).map(publicLead),
    duplicateGroups: duplicateGroups.slice(0, 20).map((group) => ({
      count: group.length,
      leadIds: group.map((item) => item.id),
      newestAt: group.map((item) => item.createdAt).sort().at(-1) || ""
    }))
  };
};

const escapeCsv = (value) => `"${String(value ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
const toCsv = (items = []) => {
  const headers = ["createdAt", "name", "country", "whatsapp", "whatsappUsername", "email", "vehicle", "quantity", "budget", "fobOrCif", "destinationPort", "source", "status", "assignedTo", "message", "notes"];
  const rows = items.map((item) => headers.map((key) => {
    if (key === "notes") return escapeCsv((item.notes || []).map((note) => `${note.createdAt || ""} ${note.authorName || ""}: ${note.text || ""}`).join(" | "));
    if (key === "assignedTo") return escapeCsv(assignedName(item.assignedTo));
    if (key === "whatsapp" && item.whatsappReview==="pending") return escapeCsv(item.rawWhatsapp);
    return escapeCsv(item[key]);
  }).join(","));
  return `\ufeff${headers.join(",")}\n${rows.join("\n")}${rows.length ? "\n" : ""}`;
};

const defaultWhatsappSettings = () => ({
  activeMode: "default",
  defaultWhatsapp: { id: "default", name: "Default WhatsApp", displayName: "Zhonggu Auto Export", rawNumber: "+86 18661888866", waNumber: "8618661888866", active: true },
  salesNumbers: [],
  messageTemplate: { enabled: true, activeTemplateId: "vehicle_inquiry", templates: [], includeSource: true, includePage: true, includeVehicle: true, includeMarket: true },
  updatedAt: "",
  updatedBy: ""
});

const readWhatsappSettings = async () => readJson(SETTINGS_KEY, defaultWhatsappSettings());
const writeWhatsappSettings = async (settings, user = {}) => {
  const next = { ...defaultWhatsappSettings(), ...(settings || {}), updatedAt: nowIso(), updatedBy: user.name || user.username || "admin" };
  await writeJson(SETTINGS_KEY, next);
  return next;
};

module.exports = {
  assignedName,
  classifyLead,
  inquiryFilters,
  searchableText,
  importNetlifyFormsIfConfigured,
  getBlobStore,
  blobDebug,
  buildDailyReport,
  buildStats,
  createLead,
  filterLeads,
  firstValue,
  leadId,
  normalizeAssignedTo,
  normalizeLead,
  readLeads,
  inspectApprovedTestRecovery,
  restoreApprovedTestIsolation,
  readWhatsappSettings,
  recoverSyntheticFormAttempts,
  shanghaiStartOfDay,
  sourceTypeOf,
  toCsv,
  setManualTest,
  editProfile,
  updateLead, recordFollowup,
  writeWhatsappSettings
};
