const { audit } = require("../lib/crm-audit");
const { requireStaffAdmin, json } = require("./admin-session");
const accounts = require("../lib/employees");
exports.handler = async event => {
  try {
    const auth = await requireStaffAdmin(event);
    if (auth.statusCode) return auth;
    const store = await accounts.directory(event);
    const path = new URL(event.rawUrl || event.path, "https://localhost").pathname;
    const route = path.match(/\/(?:sales-users|employees|users|admin-users)(?:\/([^/]+))?\/?$/);
    if (!route) return json(404, { success: false, error: "员工路径不存在" });
    const id = route[1];
    if (event.httpMethod === "GET" && !id) {
      const { users } = await accounts.snapshot(store);
      return json(200, { success: true, canEdit: true, users: users.map(accounts.publicUser) });
    }
    if ((event.httpMethod === "PATCH" && id) || (event.httpMethod === "POST" && !id)) {
      let fields;
      try { fields = JSON.parse(event.body); } catch { return json(400, { success: false, error: "请求格式错误" }); }
      if (!fields || typeof fields !== "object" || Array.isArray(fields)) return json(400, { success: false, error: "请求格式错误" });
      const user = await accounts.change(store, id, fields, async (before, after) => {
        const changes = {};
        for (const key of ["name","role","active","markets","whatsapp"]) {
          if (JSON.stringify(before?.[key]) !== JSON.stringify(after[key])) changes[key] = key === "whatsapp" ? "已更新" : [before?.[key] ?? "",after[key]];
        }
        if(fields.password) changes.password = "已设置";
        await audit(event,auth,id ? "修改员工" : "新增员工",after.username,{changes});
      });
      return json(id ? 200 : 201, { success: true, user });
    }
    return json(405, { success: false, error: "不支持该操作" });
  } catch (error) {
    const expected = [400, 404, 409].includes(error.statusCode);
    return json(expected ? error.statusCode : 503, { success: false, error: expected ? error.message : "员工存储暂时不可用，请刷新核实后重试" });
  }
};
