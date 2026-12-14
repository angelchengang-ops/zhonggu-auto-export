const phoneRules = require("../../scripts/lib/phone");
const {createHash} = require("node:crypto");

const limits = Object.freeze({
  name:120, country:100, language:50, market:100, whatsapp:40, whatsappUsername:36,
  email:254, vehicle:300, quantity:30, quoteType:30, destinationPort:180
});
const fields = Object.keys(limits);
function fail(message, statusCode=400) { throw Object.assign(new Error(message),{statusCode}); }
function snapshot(lead) {
  return Object.fromEntries(fields.map(key => [key, key==="whatsapp"
    ? lead.rawWhatsapp || lead.whatsapp || "" : lead[key] || ""]));
}
function version(lead) {
  return createHash("sha256").update(JSON.stringify([lead.id, lead.updatedAt, lead.assignedTo,
    lead.assignmentVersion, lead.profileRecord?.history.length || 0, snapshot(lead)])).digest("hex");
}
function detail(lead, user) {
  const {profileRecord, raw, ...item} = lead;
  item.profileVersion = version(lead);
  if (user.role === "admin") {
    item.raw = raw;
    if (profileRecord) item.profileRecord = profileRecord;
  }
  return item;
}

function changedContactExists(current, next, others) {
  const digits = l => phoneRules.digits(l.whatsapp || l.rawWhatsapp).trim().replace(/^00/,"").replace(/\D/g,"");
  const keys = [digits, l => (l.whatsappUsername || "").replace(/^@/,"").toLowerCase(),
    l => (l.email || "").toLowerCase()];
  return keys.some(key => {
    const value=key(next);
    return value && value!==key(current) && others.some(other=>other.id!==current.id && key(other)===value);
  });
}

function edit(current, input, user, others) {
  if (!user.id || !(user.role==="admin" || user.role==="sales" && current.assignedTo===user.id))
    fail("客户已改派或无权编辑，请刷新列表。",403);
  if (current.is_test || current.source==="whatsapp_click") fail("此记录不允许编辑。",403);
  if (!input || Object.keys(input).some(k=>!["version","changes","callingCode"].includes(k)))
    fail("仅可修改客户资料。");
  if (input.version!==version(current)) fail("客户资料已更新，请关闭编辑窗口，重新打开该客户后再修改。",409);
  const changes=input.changes;
  if (!changes || typeof changes!=="object" || Array.isArray(changes)) fail("请检查编辑内容。");
  const next={...current};
  for (const [key, value] of Object.entries(changes)) {
    if (!Object.hasOwn(limits,key) || typeof value!=="string" || value.length>limits[key] || /[\u0000-\u001f\u007f]/.test(value))
      fail("包含不可编辑的字段，或输入过长、含有换行。");
    next[key]=value.trim();
  }
  if (Object.hasOwn(changes,"name") && !next.name) fail("请填写客户姓名。");
  if (Object.hasOwn(changes,"quantity") && next.quantity && !/^[1-9]\d{0,6}$/.test(next.quantity))
    fail("数量请填写正整数，未确认可留空。");
  if (Object.hasOwn(changes,"quoteType") && !["FOB","CIF","未确认","Unknown"].includes(next.quoteType))
    fail("请选择报价方式。");
  if (Object.hasOwn(changes,"vehicle")) next.car_type=next.interestedModel=next.vehicle;
  if (Object.hasOwn(changes,"quoteType")) next.fobOrCif=next.quoteType;
  if (Object.hasOwn(changes,"email") && next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email))
    fail("请检查邮箱格式。");
  if (Object.hasOwn(changes,"whatsappUsername") && next.whatsappUsername) {
    if (!phoneRules.usernameValid(next.whatsappUsername)) fail("请检查 WhatsApp 账号，手机号请填入手机号栏。");
    next.whatsappUsername="@"+next.whatsappUsername.replace(/^@/,"");
  }
  if (Object.hasOwn(changes,"whatsapp")) {
    const raw=phoneRules.digits(next.whatsapp);
    const code=input.callingCode || "";
    if (typeof code!=="string" || code && !/^\+[1-9]\d{0,2}$/.test(code)) fail("请检查国际区号。");
    const explicit=/^(?:\+|00)/.test(raw);
    const parsed=raw && (explicit || code) ? phoneRules.normalize(raw,code) : null;
    if (raw && !parsed) fail("号码格式不正确，请填写完整国际号码或选择区号后输入本地号码。");
    next.rawWhatsapp=parsed ? (explicit ? raw : parsed.number) : "";
    next.whatsapp=parsed ? parsed.number.slice(1) : "";
    next.whatsappReview=parsed ? "format_valid" : "";
    next.countryCode=parsed?.callingCode || "";
    next.whatsappLocal=parsed?.nationalNumber || "";
    next.phoneCountry=parsed?.country || "";
  }
  if (["email","whatsapp","whatsappUsername"].some(key=>Object.hasOwn(changes,key))) {
    if (!next.whatsapp && !next.rawWhatsapp && !next.whatsappUsername && !next.email)
      fail("至少保留一个联系方式。");
    const available=next.whatsapp || next.whatsappUsername;
    next.replyChannel=available ? "whatsapp" : next.email ? "email" : "";
    if (changedContactExists(current,next,others)) fail("修改后的联系方式已在其他客户记录中使用，请联系管理员核对。",409);
  }
  const original=snapshot(current), updated=snapshot(next);
  const diff={};
  for (const key of fields) if (original[key]!==updated[key]) diff[key]=[original[key],updated[key]];
  if (next.whatsappReview!==current.whatsappReview && next.whatsapp && !diff.whatsapp)
    diff.whatsapp=[original.whatsapp,updated.whatsapp];
  if (!Object.keys(diff).length) fail("资料没有变化。");
  next.updatedAt=new Date().toISOString();
  const entry={at:next.updatedAt, actorId:user.id, actor:user.name || user.username || user.id, changes:diff};
  // A single conditional write persists the new fields and the private history together.
  next.profileRecord={original:current.profileRecord?.original || original,
    history:[...(current.profileRecord?.history || []), entry]};
  return next;
}
module.exports={edit,detail,version};
