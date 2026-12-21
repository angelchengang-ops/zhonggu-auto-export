const pg = require("./crm-postgres");
const crm = require("../functions/crm-store");
const {applyIsolation} = require("../../scripts/lib/approved-test-recovery");
const {summary} = require("./crm-audit");

function projectBatch(batch) {
  return batch.pending.map(({document, revision, marked}) => {
    const normalized = applyIsolation(crm.normalizeLead(document), batch.registry);
    const item = crm.classifyLead(normalized, marked);
    const time = Date.parse(item.createdAt);
    return {revision, marked, registryTag:batch.registryTag, createdMs:Number.isFinite(time) ? time : null,
      searchText:crm.searchableText(item), summary:summary(item)};
  });
}

async function indexedPage(request, maxBatches) {
  for (let batch = 0; batch <= maxBatches; batch++) {
    let result;
    try { result = await pg.rpc({op:"searchPage", ...request}); }
    catch (err) {
      // During staged rollout the previous gateway rejects unknown operations.
      if (err.gatewayStatus === 400) return null;
      throw err;
    }
    if (!result.pending) return result;
    if (batch === maxBatches) return null;
    await pg.rpc({op:"storeSummaries", rows:projectBatch(result)});
  }
}

async function pageOfInquiries(user, params, page, size) {
  const customersOnly = params.get("leadType") === "all";
  // A cached page cannot determine today's tasks. Filter before pagination.
  // The summary index omits staff preferences. Scope and match full records before slicing.
  if (params.get("overview")!=="1" && !params.get("due") && !require("./purchase-needs").active(params) && await pg.mode() === "postgres") {
    const result = await indexedPage({actor:{id:user.id, role:user.role}, filters:crm.inquiryFilters(params, customersOnly), page, size}, 1);
    if (result) return result;
  }
  const {items} = await crm.readLeads();
  const visible = user.role === "admin" ? items : items.filter(item => !item.is_test && item.assignedTo === user.id);
  const filtered = crm.filterLeads(visible, params);
  const matches = customersOnly ? filtered.filter(item => crm.sourceTypeOf(item) !== "whatsapp_click") : filtered;
  const current = Math.min(page, Math.max(1, Math.ceil(matches.length / size)));
  // A task query already needs the current snapshot. Reuse it for the dashboard.
  const extra=params.get("overview")==="1"
    ? {overview:require("./inquiry-overview").overview(user,visible)} : {};
  return {...extra, items:matches.slice((current-1)*size, current*size).map(summary), total:matches.length, page:current};
}

module.exports = {pageOfInquiries, indexedPage, projectBatch};
