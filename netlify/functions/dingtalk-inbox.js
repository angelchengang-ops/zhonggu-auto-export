const {contactPaused}=require("../lib/followup");
const { whatsappUsernameUrl } = require("../lib/whatsapp-username-url");
const { assignmentPhone } = require("../lib/assignment-phone");
const { readLeads } = require("./crm-store");
const { identifyMember } = require("../lib/dingtalk-inquiry");
const { openStore } = require("../lib/dingtalk-outbox");
const { keyPattern, listInbox, readInquiry } = require("../lib/dingtalk-inbox");

function respond(statusCode, data) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    },
    body: JSON.stringify(data)
  };
}

async function currentOwnerItems(items, readCrm) {
  const legacyIds = new Set(items.filter(item =>
    !item.sourceEntry && /^Car Sourcing(?: · |$)/.test(item.vehicle || "")
  ).map(item => item.id));
  if (!items.length) return items;
  try {
    const { items: leads } = await readCrm({ syncForms: false });
    const matches = new Map(leads.filter(lead =>
      !lead.is_test && (contactPaused(lead) || lead.profileRecord || (legacyIds.has(lead.id) && lead.sourceEntry === "car_sourcing"))
    ).map(lead => [lead.id, lead]));
    return items.map(item => {
      const lead = matches.get(item.id);
      if(lead && contactPaused(lead)){
        const {id,name,country,vehicle,pushedAt}=item;
        return {id,name,country,vehicle,pushedAt,message:"已暂停联系，请在 CRM 查看。"};
      }
      if (lead?.profileRecord) {
        const current={...item};
        for(const key of ["name","country","vehicle","quantity","destinationPort","quoteType","email","whatsapp","whatsappUsername","replyChannel","whatsappReview","countryCode","sourceEntry","listingUrl"]) {
          current[key]=lead[key] || "";
        }
        current.rawWhatsapp=lead.whatsappReview==="pending" ? lead.rawWhatsapp : "";
        current.usernameUrl=whatsappUsernameUrl(lead.whatsappUsername);
        current.phone=assignmentPhone(lead);
        return current;
      }
      return lead ? { ...item, sourceEntry: lead.sourceEntry, listingUrl: lead.listingUrl, destinationPort: lead.destinationPort } : item;
    });
  } catch {
    throw new Error("Current CRM details unavailable");
  }
}

function createHandler(identify = identifyMember, getStore = openStore, readCrm = readLeads) {
  return async event => {
    if (event.httpMethod !== "POST") return respond(405, { error: "METHOD_NOT_ALLOWED" });
    if (!event.body || event.body.length > 2048) return respond(400, { error: "INVALID_REQUEST" });

    let input;
    try {
      const contentType = Object.entries(event.headers || {})
        .find(([name]) => name.toLowerCase() === "content-type")?.[1] || "";
      input = contentType.startsWith("application/x-www-form-urlencoded")
        ? Object.fromEntries(new URLSearchParams(event.body))
        : JSON.parse(event.body);
    } catch {
      return respond(400, { error: "INVALID_REQUEST" });
    }

    const { code, before, ref } = input || {};
    if (typeof code !== "string" || !/^[!-~]{1,512}$/.test(code)) {
      return respond(401, { error: "AUTH_REQUIRED" });
    }
    if (before != null && (typeof before !== "string" || !keyPattern.test(before))) {
      return respond(400, { error: "INVALID_CURSOR" });
    }

    if (ref != null && (before != null || typeof ref !== "string" || !/^[0-9a-f]{64}$/.test(ref))) {
      return respond(400, { error: "INVALID_REFERENCE" });
    }

    let owner;
    try {
      owner = input.assignment === true && input.login === "web"
        ? await require("../lib/dingtalk-inquiry").identifyWebMember(code)
        : await identify(code);
    } catch {
      console.error("[dingtalk-inbox] DingTalk identity service unavailable");
      return respond(503, { error: "IDENTITY_UNAVAILABLE" });
    }
    if (!owner) {
      console.info("[dingtalk-inbox] DingTalk identity rejected");
      return respond(403, { error: "ACCESS_DENIED" });
    }

    try {
      if (input.assignment === true) {
        if (!ref) return respond(400, { error: "INVALID_REFERENCE" });
        const accounts = require("../lib/employees");
        const { users } = await accounts.snapshot(await accounts.directory(event));
        const employee = users.find(user => user.active && user.dingUserId === owner);
        const { openAssignmentStore } = require("../lib/dingtalk-outbox");
        const assignments = await openAssignmentStore(event);
        const binding = await assignments.get("assignments/" + ref, { type: "json", consistency: "strong" });
        if (!employee || !binding || binding.staff !== employee.id || binding.recipient !== owner) {
          return respond(403, { error: "ACCESS_DENIED" });
        }
        const { items } = await readCrm({ syncForms: false });
        const lead = items.find(item => item.id === binding.leadId);
        const { matches } = require("../lib/crm-assignment");
        const { audit } = require("../lib/crm-audit");
        if (!matches(lead, binding)) {
          await audit(event, employee, "改派后打开旧卡片", binding.leadId);
          return respond(403, { error: "ACCESS_DENIED" });
        }
        if(contactPaused(lead))return respond(409,{error:"CONTACT_PAUSED"});
        await audit(event, employee, "从钉钉打开分配询盘", lead.id);
        const { id, name, country, vehicle, quantity, message, whatsapp, whatsappUsername, email } = lead;
        return respond(200, { item: { id, name, country, vehicle, quantity, message, whatsapp, whatsappUsername, email, usernameUrl: whatsappUsernameUrl(whatsappUsername), phone: assignmentPhone(lead) } });
      }
      const store = await getStore(event);
      if(owner!==true && owner!=="manager2141"){
        const accounts=require("../lib/employees");
        const {users}=await accounts.snapshot(await accounts.directory(event));
        const employee=users.find(u=>u.active && u.dingUserId===owner);
        if(!employee)return respond(403,{error:"ACCESS_DENIED"});
        const {items}=await readCrm({syncForms:false});
        const {refFor}=require("../lib/crm-assignment");
        const visible=items.filter(l=>!l.is_test && !contactPaused(l) && l.assignedTo===employee.id && l.assignmentVersion);
        const toItem=l=>Object.fromEntries(["id","name","vehicle","country","message","email","whatsapp","whatsappUsername","replyChannel","sourceEntry","listingUrl","destinationPort","pushedAt"].map(k=>[k,k==="pushedAt"?l.updatedAt:l[k]]));
        if(ref){
          const lead=visible.find(l=>refFor(l)===ref);
          if(!lead)return respond(404,{error:"INQUIRY_NOT_FOUND"});
          await require("../lib/crm-audit").audit(event,employee,"从钉钉打开分配询盘",lead.id);
          return respond(200,{item:toItem(lead)});
        }
        const page=visible.map(l=>({key:"inbox/"+String(Date.parse(l.updatedAt)).padStart(13,"0")+"/"+refFor(l),lead:l}))
          .filter(row=>!before || row.key<before).sort((a,b)=>b.key.localeCompare(a.key));
        return respond(200,{items:page.slice(0,20).map(row=>toItem(row.lead)),next:page.length>20?page[19].key:null});
      }
      if (ref) {
        const item = await readInquiry(store, ref);
        console.info("[dingtalk-inbox] Owner inquiry detail", { found: Boolean(item) });
        if (!item) return respond(404, { error: "INQUIRY_NOT_FOUND" });
        const [detail] = await currentOwnerItems([item], readCrm);
        return respond(200, { item: detail });
      }
      const page = await listInbox(store, before);
      console.info("[dingtalk-inbox] Owner inbox read", { records: page.items.length });
      return respond(200, { ...page, items: await currentOwnerItems(page.items, readCrm) });
    } catch {
      console.error("[dingtalk-inbox] Inbox storage read failed");
      return respond(503, { error: "STORAGE_UNAVAILABLE" });
    }
  };
}

exports.createHandler = createHandler;
exports.handler = createHandler();
