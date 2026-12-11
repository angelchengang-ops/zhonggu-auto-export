const security = require("../lib/crm-audit");
const { assignedName, createLead, filterLeads, readLeads, setManualTest, updateLead } = require("./crm-store");
const { json, getAdminUser, requireEmployee } = require("./admin-session");

const parseBody = (event) => {
  const raw = event.body || "";
  if (!raw) return {};
  const contentType = event.headers?.["content-type"] || event.headers?.["Content-Type"] || "";
  if (contentType.includes("application/json") || raw.trim().startsWith("{") || raw.trim().startsWith("[")) return JSON.parse(raw);
  return Object.fromEntries(new URLSearchParams(raw).entries());
};

const partsAfterInquiries = (path = "") => {
  const marker = "/api/admin/inquiries";
  const rest = String(path || "").split("?")[0].slice(marker.length).replace(/^\//, "");
  return rest ? rest.split("/").map(decodeURIComponent) : [];
};

const { whatsappUsernameUrl } = require("../lib/whatsapp-username-url");
const whatsappUrl = (lead) => {
  const number = String(lead.whatsapp || lead.rawWhatsapp || "").replace(/\D/g, "");
  if (!number) return whatsappUsernameUrl(lead.whatsappUsername);
  const text = encodeURIComponent(`Hello ${lead.name || ""}, this is Zhonggu Auto Export. We received your inquiry about ${lead.vehicle || lead.interestedModel || "vehicles"}.`);
  return `https://wa.me/${number}?text=${text}`;
};

exports.handler = async (event) => {
  try {
  const user = await requireEmployee(event);
  if (user.statusCode) return user;

  const url = new URL(event.rawUrl || `https://zhongguauto.com${event.path || "/api/admin/inquiries"}`);
  const assignment=require("../lib/crm-assignment");
  let notification=null;
  async function afterAssignment(before,after){
    if(after.assignedTo && after.assignmentVersion && before?.assignedTo!==after.assignedTo){
      try { notification=await assignment.notify(event,after); }
      catch {notification={state:"unconfirmed"};}
    }
  }
  async function afterUpdate(before,after){
    await afterAssignment(before,after);
    await security.audit(event,user,"修改询盘",after.id,{changes:security.changes(before,after)});
  }
  const path = url.pathname;
  const parts = partsAfterInquiries(path);

  if (path.endsWith("/export.csv")) return require("./admin-export-inquiries").handler(event);
  if (event.httpMethod === "GET") {
    const result = await readLeads({ syncForms: !parts.length && user.role === "admin" && url.searchParams.get("is_test") !== "true" });
    const items = user.role === "admin" ? result.items : result.items.filter(item => item.assignedTo === user.id && !item.is_test);
    const formsImport = user.role === "admin" ? result.formsImport : undefined;
    const filtered = filterLeads(items, url.searchParams);
    if (parts.length && parts[0] !== "export.csv") {
      const inquiry = items.find((item) => item.id === parts[0]) || null;
      if (inquiry) await security.audit(event,user,"查看询盘",inquiry.id);
      return inquiry
        ? json(200, { ok: true, success: true, inquiry, item: inquiry })
        : json(404, { ok: false, success: false, message: "Inquiry not found" });
    }
    return json(200, { ok: true, success: true, inquiries: filtered.map(security.summary), items: filtered.map(security.summary), total: filtered.length, formsImport });
  }

  if (parts.length === 2 && parts[1] === "test-classification") {
    if (!getAdminUser(event)) return json(403, {success:false, message:"仅限主账号操作"});
    if (event.httpMethod !== "POST") return json(405, {success:false, message:"Method not allowed"});
    const {enabled} = parseBody(event);
    if (typeof enabled !== "boolean") return json(400, {success:false, message:"缺少分类操作"});
    if (!await setManualTest(parts[0], enabled)) return json(404, {success:false, message:"找不到该询盘"});
    await security.audit(event,user,enabled ? "标记为测试" : "恢复为正式询盘",parts[0]);
    return json(200, {success:true});
  }
  const salesCreate = user.role === "sales" && event.httpMethod === "POST" && parts.length === 0;
  if (user.role !== "admin" && !salesCreate) {
    const action = parts[1];
    if (!parts[0] || !["POST","PATCH"].includes(event.httpMethod) || !["note","status","contact-email","contact-whatsapp"].includes(action)) {
      return json(403, { success: false, message: "销售仅可跟进已分配的询盘" });
    }

  }
  if (event.httpMethod === "POST" && parts.length === 0) {
    const body = parseBody(event);
    if (body.is_test || body.isTest || body.test_id || body.testId) return json(403, { ok: false, error: "Use the authenticated isolated test channel" });
    if (body.whatsappUsername && !/^@?(?=[a-z0-9._]*[a-z])[a-z0-9._]{3,35}$/i.test(String(body.whatsappUsername).trim())) return json(400, { error: "请填写完整 WhatsApp 用户名，例如 @Name123" });
    if (body.whatsapp && /[a-z@]/i.test(body.whatsapp)) return json(400, { error: "请将 WhatsApp 账号填入账号栏" });
    let input = body;
    if (salesCreate) {
      // Never trust sales-supplied IDs, owner, state, timestamps or attribution.
      input = Object.fromEntries(["name","country","whatsapp","whatsappUsername","email","interestedModel","quantity","quoteType","destinationPort","sourceDetail","message"].map(key=>[key,String(body[key]??"").trim()]));
      const phone = input.whatsapp ? require("../../scripts/lib/phone").normalize(input.whatsapp) : null;
      if(input.whatsapp && !phone) return json(400,{success:false,message:"请输入带国际区号的有效 WhatsApp 手机号。"});
      if(input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return json(400,{success:false,message:"请输入有效邮箱。"});
      if(!phone && !input.whatsappUsername && !input.email) return json(400,{success:false,message:"请至少填写一种有效联系方式。"});
      if(phone) input.whatsapp=phone.number;
      const existing = (await readLeads({syncForms:false})).items;
      const digits = v=>String(v||"").replace(/^00/,"").replace(/\D/g,"");
      const username = v=>String(v||"").trim().replace(/^@/,"").toLowerCase();
      const email = v=>String(v||"").trim().toLowerCase();
      const matches = existing.filter(item=>!item.is_test && item.source!=="whatsapp_click" && item.sourceType!=="whatsapp_click" && (
        (phone && digits(item.whatsapp)===digits(phone.number)) ||
        (input.whatsappUsername && username(item.whatsappUsername)===username(input.whatsappUsername)) ||
        (input.email && email(item.email)===email(input.email))
      ));
      if(matches.length){
        const own=matches.every(item=>item.assignedTo===user.id);
        return json(409,{success:false,message:own?"该客户已在你的线索中，已定位已有记录。":"该客户已存在，请联系管理员处理。",...(own&&matches.length===1?{existingId:matches[0].id}:{})});
      }
      input={...input,sourceChannel:"sales_self_entry",assignedTo:user.id,status:"new"};
    }
    const saved = await createLead({ ...input, source: "manual", sourceType: "manual", assignedTo: input.assignedTo || "" }, event, { kind: "manual" });
    if(salesCreate){
      await security.audit(event,user,"新增询盘",saved.lead.id,{sourceChannel:"sales_self_entry"});
      try { await require("../lib/dingtalk-outbox").queueInquiry(saved.lead,event); notification={state:"queued_or_processed"}; }
      catch { notification={state:"unconfirmed"}; }
    }else{
      await afterAssignment(null,saved.lead);
      await security.audit(event,user,"新增询盘",saved.lead.id);
    }
    return json(200, { ok: true, success: true, notification, inquiry: saved.lead, item: saved.lead });
  }

  if (event.httpMethod === "PATCH" && parts.length === 0) {
    const body = parseBody(event);
    const id = body.id || body.leadId || body.lead_id;
    if (!id) return json(400, { ok: false, success: false, message: "id is required" });
    const updated = await updateLead(id, body, user, afterUpdate);
    if (!updated) return json(404, { ok: false, success: false, message: "Inquiry not found" });
    return json(200, { ok: true, success: true, notification, inquiry: updated, item: updated, assignedName: assignedName(updated.assignedTo) });
  }

  if ((event.httpMethod === "PATCH" || event.httpMethod === "POST") && parts.length >= 1) {
    const id = parts[0];
    const action = parts[1] || "";
    const body = parseBody(event);
    if (action === "contact-email" || action === "contact-whatsapp") {
      const current = (await readLeads({syncForms:false})).items.find(item => item.id === id && (user.role === "admin" || item.assignedTo === user.id));
      if (!current) return json(404,{success:false,message:"找不到该询盘"});
      if(current.is_test) return json(403,{success:false,message:"测试记录为只读"});
      const email = action === "contact-email";
      const url = email ? (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(current.email) ? "mailto:"+encodeURIComponent(current.email)+"?subject="+encodeURIComponent("Zhonggu Auto Export — "+current.vehicle) : "") : whatsappUrl(current);
      if (!url) return json(400,{success:false,message:"该询盘缺少有效联系方式"});
      await security.audit(event,user,email ? "打开邮件草稿" : "打开 WhatsApp",id);
      return json(200,{success:true,ok:true,url,inquiry:current,item:current});
    }
    const patch = action === "assign" ? { assignedTo: body.assignedTo ?? body.userId ?? body.salesId ?? "", onlyIfUnassigned: body.onlyIfUnassigned === true }
      : action === "status" ? { status: body.status }
      : action === "note" ? { note: body.note }
      : body;
    const updated = await updateLead(id, patch, user, afterUpdate);
    if (!updated) return json(404, { ok: false, success: false, message: "Inquiry not found" });
    return json(200, { ok: true, success: true, notification, inquiry: updated, item: updated, assignedName: assignedName(updated.assignedTo) });
  }

  return json(405, { ok: false, success: false, message: "Method not allowed" });
  } catch (error) {
    return json(error.statusCode || 500, { ok: false, success: false, message: error.message });
  }
};
