const phoneRules = require("../../scripts/lib/phone");
const {createHash} = require("node:crypto");

const needs=require("./purchase-needs");
const limits = Object.freeze({
  ...needs.limits,
  name:120, country:100, customerType:12, companyName:180, language:50, market:100, whatsapp:40, whatsappUsername:36,
  email:254, vehicle:300, quantity:30, quoteType:30, destinationPort:180
});
const fields = Object.keys(limits);
function fail(message, statusCode=400) { throw Object.assign(new Error(message),{statusCode}); }
const types = ["待确认","个人客户","汽车经销商","其他"];
function customerInfo(input) {
  const customerType=input.customerType===undefined ? types[0] : input.customerType;
  const companyName=input.companyName===undefined ? "" : input.companyName;
  if(!types.includes(customerType))fail("请选择有效的客户类型。");
  if(typeof companyName!=="string" || companyName.length>limits.companyName || /[\u0000-\u001f\u007f]/.test(companyName))
    fail("公司名称最多 180 个字符，不能包含换行。");
  return {customerType,companyName:companyName.trim(),...needs.validate(input)};
}
function snapshot(lead) {
  return Object.fromEntries(fields.map(key => [key, key==="whatsapp"
    ? (lead.whatsappReview==="manual_verified" ? "+"+lead.whatsapp : lead.rawWhatsapp || lead.whatsapp || "") : lead[key] || (key==="customerType" ? types[0] : "")]));
}
function version(lead) {
  return createHash("sha256").update(JSON.stringify([lead.id, lead.updatedAt, lead.assignedTo,
    lead.assignmentVersion, lead.whatsappReview, lead.rawWhatsapp, lead.profileRecord?.history.length || 0, snapshot(lead)])).digest("hex");
}
function detail(lead, user) {
  const {profileRecord, raw, ...item} = lead;
  item.customerType ||= types[0];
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

function authorize(current,input,user) {
  if (!user.id || !(user.role==="admin" || user.role==="sales" && current.assignedTo===user.id))
    fail("客户已改派或无权编辑，请刷新列表。",403);
  if (current.is_test || current.source==="whatsapp_click") fail("此记录不允许编辑。",403);
  if (input?.version!==version(current)) fail("客户资料已更新，请重新打开该客户后再操作。",409);
}

// This is an employee attestation for a specific WhatsApp destination, not phone validation.
function reviewWhatsapp(current, input, user, others) {
  authorize(current,input,user);
  const revoke=input.action==="revoke";
  const allowed=revoke ? ["version","action"] : ["version","action","confirmed","number"];
  if(Object.keys(input).some(k=>!allowed.includes(k))) fail("不支持的核实字段。");
  if(!current.rawWhatsapp || current.whatsappReview!==(revoke?"manual_verified":"pending"))
    fail("当前号码状态已变化，请刷新核对。",409);
  const next={...current};
  let evidence=null;
  const at=new Date().toISOString();
  if(revoke){
    next.whatsappReview="pending";
    next.whatsapp="";
    next.replyChannel=next.whatsappUsername?"whatsapp":next.email?"email":"";
  }else{
    if(input.action!=="verify" || input.confirmed!==true || typeof input.number!=="string")
      fail("请先确认已通过此号码与客户实际沟通。");
    const value=phoneRules.digits(input.number).trim();
    const number=value.replace(/[\s().-]/g,"").replace(/^(?:\+|00)/,"");
    if(!/^(?:\+|00)/.test(value) || !/^[1-9]\d{6,14}$/.test(number) || /^(\d)\1+$/.test(number)
        || phoneRules.review(value).status==="invalid")
      fail("请照 WhatsApp 实际会话填写带 + 或 00 区号的完整号码。");
    const {parsePhoneNumberFromString}=require("libphonenumber-js/max");
    const parsed=parsePhoneNumberFromString("+"+number,{extract:false});
    if(!parsed?.countryCallingCode || parsed.nationalNumber.length<4)
      fail("请核对国际区号和号码。");
    // Preserve significant zeros and the exact digits attested by the employee.
    next.whatsapp=number;
    next.whatsappReview="manual_verified";
    next.replyChannel="whatsapp";
    if(changedContactExists({...current,rawWhatsapp:""},next,others))
      fail("该号码已用于其他客户记录，请联系管理员核对。",409);
    evidence={number,raw:current.rawWhatsapp,at,actorId:user.id};
  }
  const diff={whatsappReview:revoke?["人工已核实","待核实"]:["待核实","人工已核实"],
    whatsapp:[snapshot(current).whatsapp,snapshot(next).whatsapp]};
  return recordEdit(current,next,user,diff,evidence,at);
}

function recordEdit(current,next,user,diff,verification,at=new Date().toISOString()) {
  next.updatedAt=at;
  const entry={at, actorId:user.id, actor:user.name || user.username || user.id, changes:diff};
  next.profileRecord={original:current.profileRecord?.original || snapshot(current),
    history:[...(current.profileRecord?.history || []), entry],
    ...(verification ? {verification} : {})};
  return next;
}

function edit(current, input, user, others) {
  authorize(current,input,user);
  if (!input || Object.keys(input).some(k=>!["version","changes","callingCode"].includes(k)))
    fail("仅可修改客户资料。");
  const changes=input.changes;
  if (!changes || typeof changes!=="object" || Array.isArray(changes)) fail("请检查编辑内容。");
  const next={...current};
  for (const [key, value] of Object.entries(changes)) {
    if (!Object.hasOwn(limits,key) || typeof value!=="string" || value.length>limits[key] || /[\u0000-\u001f\u007f]/.test(value))
      fail("包含不可编辑的字段，或输入过长、含有换行。");
    next[key]=value.trim();
  }
  if(needs.keys.some(k=>Object.hasOwn(changes,k)))Object.assign(next,needs.validate(next));
  if(Object.hasOwn(changes,"customerType") || Object.hasOwn(changes,"companyName"))
    customerInfo(next);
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
  const keepVerification=!Object.hasOwn(changes,"whatsapp") && next.whatsappReview==="manual_verified";
  if (current.whatsappReview==="manual_verified" && !keepVerification)
    diff.whatsappReview=["人工已核实",next.whatsapp?"格式正常":"无号码"];
  return recordEdit(current,next,user,diff,keepVerification && current.profileRecord?.verification);
}
module.exports={edit,detail,version,reviewWhatsapp,customerInfo};
