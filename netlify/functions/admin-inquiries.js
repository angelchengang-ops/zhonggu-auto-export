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
  const number = lead.whatsappReview==="pending" ? "" : String(lead.whatsapp || lead.rawWhatsapp || "").replace(/\D/g, "");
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
  let notification=null, defer=false, auditDelayed=false;
  async function afterAssignment(before,after){
    if(after.assignedTo && after.assignmentVersion && before?.assignedTo!==after.assignedTo){
      try { notification=await assignment.notify(event,after,{defer}); }
      catch {notification={state:"unconfirmed"};}
    }
  }
  async function afterUpdate(before,after){
    const audit=security.audit(event,user,"修改询盘",after.id,{changes:security.changes(before,after)});
    await Promise.all([afterAssignment(before,after), audit.catch(error=>{
      if(!defer)throw error;
      auditDelayed=true;
      console.warn("[crm] Assignment saved, audit write failed");
    })]);
  }
  const present = item => {
    const detail=require("../lib/customer-profile").detail(item,user);
    delete detail.followup;
    const follow=require("../lib/followup");
    return {...detail,followupContext:require("../lib/crm-followup-save").context(item,user),...follow.describe(item),followupResults:follow.options(item,user),lostReasons:follow.reasons};
  };
  const path = url.pathname;
  const parts = partsAfterInquiries(path);

  if (path.endsWith("/export.csv")) return require("./admin-export-inquiries").handler(event);
  if (event.httpMethod === "GET") {
    if (!parts.length && url.searchParams.has("page")) {
      const page = Number(url.searchParams.get("page"));
      const size = Number(url.searchParams.get("pageSize") ?? 50);
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(size) || size < 1 || size > 100) {
        return json(400, {success:false, message:"分页参数无效"});
      }
      const result = await require("../lib/inquiry-search").pageOfInquiries(user, url.searchParams, page, size);
      return json(200, {ok:true, success:true, ...result});
    }
    const result = await readLeads({id:parts[0]});
    const items = user.role === "admin" ? result.items : result.items.filter(item => item.assignedTo === user.id && !item.is_test);
    const formsImport = user.role === "admin" ? result.formsImport : undefined;
    const filtered = filterLeads(items, url.searchParams);
    if (parts.length && parts[0] !== "export.csv") {
      const match = items.find((item) => item.id === parts[0]);
      const inquiry = match ? present(match) : null;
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
  if (parts.length === 2 && parts[0] && ["profile","whatsapp-review"].includes(parts[1])) {
    if (event.httpMethod !== "POST") return json(405,{success:false,message:"Method not allowed"});
    if (!["admin","sales"].includes(user.role)) return json(403,{success:false,message:"无权编辑客户资料。"});
    if (!/application\/json/i.test(event.headers?.["content-type"] || event.headers?.["Content-Type"] || ""))
      return json(415,{success:false,message:"请从客户详情保存。"});
    const saved=await require("./crm-store").editProfile(parts[0],parseBody(event),user,parts[1]==="whatsapp-review");
    if (!saved) return json(404,{success:false,message:"客户已改派或无权编辑，请刷新列表。"});
    const fields=Object.keys(saved.profileRecord.history.at(-1).changes);
    // The full history is already durable. Only field names go to the shared activity log.
    let auditDelayed=false;
    try {
      await security.audit(event,user,"修改询盘",saved.id,{
        changes:Object.fromEntries(fields.map(key=>[key,"已更新，详见询盘"]))
      });
    } catch { auditDelayed=true; }
    return json(200,{ok:true,success:true,inquiry:present(saved),summary:security.summary(saved),auditDelayed});
  }
  if(parts.length===2 && parts[1]==="follow-up"){
    if(event.httpMethod!=="POST")return json(405,{success:false,message:"请使用跟进表单。"});
    if(!/^application\/json(?:;|$)/i.test(event.headers?.["content-type"]||event.headers?.["Content-Type"]||""))
      return json(415,{success:false,message:"请从客户详情保存。"});
    const payload=parseBody(event);
    const change=await require("./crm-store").recordFollowup(parts[0],payload,user);
    if(!change)return json(404,{success:false,message:"客户已改派或无权查看。"});
    const {before,after}=change;
    let auditDelayed=false;
    try{
      const receipt=payload.requestId && after.notes.find(n=>n.requestId===payload.requestId && n.authorId===user.id);
      await security.audit(event,user,"修改询盘",after.id,{changes:change.replayed?{note:"已更新，详见询盘"}:security.changes(before,after)},receipt);
    }
    catch{auditDelayed=true;}
    return json(200,{success:true,ok:true,inquiry:present(after),summary:security.summary(after),replayed:!!change.replayed,auditDelayed});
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
    // Both internal roles use the same contact validation. Never accept a client-supplied review state.
    const fields=["name","country","whatsapp","whatsappUsername","email","interestedModel","quantity","quoteType","destinationPort","sourceDetail","message"];
    let input=Object.fromEntries(fields.map(key=>[key,String(body[key]??"").trim()]));
    Object.assign(input,require("../lib/customer-profile").customerInfo(body));
    const phoneRules=require("../../scripts/lib/phone");
    const raw=input.whatsapp;
    const folded=phoneRules.digits(raw).trim();
    if(raw && (folded.length>40 || !/^[+0-9\s.()\-]+$/.test(folded) || !/\d/.test(folded))) return json(400,{success:false,message:"请输入号码数字；WhatsApp 用户名请填写在账号栏。"});
    const phone=raw && /^(?:\+|00)/.test(folded) ? phoneRules.normalize(folded) : null;
    if(input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return json(400,{success:false,message:"请输入有效邮箱。"});
    if(!raw && !input.whatsappUsername && !input.email) return json(400,{success:false,message:"请至少填写 WhatsApp 手机号、账号或邮箱之一。"});
    if(raw && !phone && body.confirmUnverifiedPhone!==true) return json(422,{success:false,code:"PHONE_REVIEW_REQUIRED",message:"号码格式可能异常（缺少国际区号、位数异常或旧号码）。请核对；也可点击仍然保存，原号码将标记为待核实，不会自动补区号。"});
    input={...input,rawWhatsapp:raw,whatsapp:phone?.number||"",whatsappReview:raw?(phone?"format_valid":"pending"):"",
      replyChannel:phone||input.whatsappUsername?"whatsapp":input.email?"email":"",
      ...(phone?{countryCode:phone.callingCode,whatsappLocal:phone.nationalNumber,phoneCountry:phone.country}:{}),
      assignedTo:salesCreate?user.id:String(body.assignedTo||"").trim(),status:"new",
      ...(salesCreate?{sourceChannel:"sales_self_entry"}:{})};
    const saved = await createLead({ ...input, source: "manual", sourceType: "manual", assignedTo: input.assignedTo || "" }, event, { kind: "manual", manualActor:user });
    if(saved.contactConflict) return json(409,{success:false,message:saved.message,...(saved.existingId?{existingId:saved.existingId}:{})});
    if(saved.duplicate) return json(200,{success:true,ok:true,inquiry:saved.lead,item:saved.lead});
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
    return json(200, { ok: true, success: true, notification, inquiry: present(updated), item: present(updated), assignedName: assignedName(updated.assignedTo) });
  }

  if ((event.httpMethod === "PATCH" || event.httpMethod === "POST") && parts.length >= 1) {
    const id = parts[0];
    const action = parts[1] || "";
    const body = parseBody(event);
    if (action === "contact-email" || action === "contact-whatsapp") {
      const current = (await readLeads({syncForms:false,id})).items.find(item => item.id === id && (user.role === "admin" || item.assignedTo === user.id));
      if (!current) return json(404,{success:false,message:"找不到该询盘"});
      if(current.is_test) return json(403,{success:false,message:"测试记录为只读"});
      if(require("../lib/followup").contactPaused(current))
        return json(409,{success:false,message:"该客户已暂停联系，请先核对客户状态。"});
      const email = action === "contact-email";
      const url = email ? (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(current.email) ? "mailto:"+encodeURIComponent(current.email)+"?subject="+encodeURIComponent("Zhonggu Auto Export — "+current.vehicle) : "") : whatsappUrl(current);
      if (!url) return json(400,{success:false,message:"该询盘缺少有效联系方式"});
      await security.audit(event,user,email ? "打开邮件草稿" : "打开 WhatsApp",id);
      return json(200,{success:true,ok:true,url,inquiry:present(current),item:present(current),summary:security.summary(current)});
    }
    defer = action==="assign" && body.backgroundNotification===true;
    const patch = action === "assign" ? { assignedTo: body.assignedTo ?? body.userId ?? body.salesId ?? "", onlyIfUnassigned: body.onlyIfUnassigned === true }
      : action === "status" ? { status: body.status }
      : action === "note" ? { note: body.note }
      : body;
    const updated = await updateLead(id, patch, user, afterUpdate);
    if (!updated) return json(404, { ok: false, success: false, message: "Inquiry not found" });
    const inquiry=present(updated);
    return json(200, { ok:true, success:true, notification, auditDelayed, inquiry,
      ...(defer ? {summary:security.summary(inquiry)} : {item:inquiry}), assignedName:assignedName(updated.assignedTo) });
  }

  return json(405, { ok: false, success: false, message: "Method not allowed" });
  } catch (error) {
    if(error.code==="CRM_UNAVAILABLE" || error.message==="fetch failed")
      return json(503,{ok:false,success:false,code:"CRM_UNAVAILABLE",message:"CRM 连接不稳定，请稍后重试。"});
    return json(error.statusCode || 500, { ok: false, success: false, message: error.message });
  }
};
