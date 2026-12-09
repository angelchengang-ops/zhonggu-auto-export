const { summary } = require("../lib/crm-audit");
const { buildStats, readLeads } = require("./crm-store");
const { json, requireEmployee } = require("./admin-session");

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") return json(405, { ok: false, success: false, message: "Method not allowed" });
  const user = await requireEmployee(event);
  if (user.statusCode) return user;
  const result = await readLeads({ syncForms: user.role === "admin" });
  const items = user.role === "admin" ? result.items : result.items.filter(item => !item.is_test && item.assignedTo === user.id);
  const formsImport = user.role === "admin" ? result.formsImport : undefined;
  return json(200, { ok: true, success: true, stats: buildStats(items), items: items.filter(item => !item.is_test).map(summary), formsImport });
};
