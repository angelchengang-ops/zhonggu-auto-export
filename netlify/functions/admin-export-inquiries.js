const { audit } = require("../lib/crm-audit");
const { filterLeads, readLeads, toCsv } = require("./crm-store");
const { requireEmployee } = require("./admin-session");

exports.handler = async (event) => {
  const user = await requireEmployee(event);
  if (user.statusCode) return user;
  if (event.httpMethod !== "GET") return {statusCode:405,body:"Method not allowed"};
  if (user.role !== "admin") {
    await audit(event,user,"导出被拒","");
    return {statusCode:403,body:"需要管理员权限"};
  }
  const url = new URL(event.rawUrl || `https://zhongguauto.com${event.path || "/api/admin/inquiries/export.csv"}`);
  const { items } = await readLeads({ syncForms: true });
  const filtered = filterLeads(items, url.searchParams).filter(item => !item.is_test);
  await audit(event,user,"导出询盘","",{count:filtered.length, filters:[...url.searchParams].filter(([k]) => ["range","status","market","assignedTo","leadType","q"].includes(k)).map(([k,v])=>k==="q" ? "关键词已隐藏" : k+"="+v.slice(0,64))});
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Disposition": "attachment; filename=\"inquiries.csv\""
    },
    body: toCsv(filtered)
  };
};
