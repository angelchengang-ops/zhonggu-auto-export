const { overview } = require("../lib/inquiry-overview");
const { readLeads } = require("./crm-store");
const { json, requireEmployee } = require("./admin-session");

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") return json(405, { ok: false, success: false, message: "Method not allowed" });
  const user = await requireEmployee(event);
  if (user.statusCode) return user;
  let result;
  try { result=await readLeads(); }
  catch { return json(503,{success:false,code:"CRM_UNAVAILABLE",message:"统计暂时无法读取，请稍后刷新。"}); }
  const items = user.role === "admin" ? result.items : result.items.filter(item => !item.is_test && item.assignedTo === user.id);
  const formsImport = user.role === "admin" ? result.formsImport : undefined;
  return json(200,{ok:true,success:true,...overview(user,items),formsImport});
};
