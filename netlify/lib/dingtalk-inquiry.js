const agentId = 5152231732;
const recipient = "manager2141";

const cardText = (value, limit) => String(value || "")
  .replace(/[\[\]()*_`<>!#\\\r\n]/g, " ")
  .slice(0, limit)
  .trim();

async function post(url, body, signal) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
    signal
  });
  if (!response.ok) throw new Error("DingTalk request failed");
  return response.json();
}

async function getAccessToken() {
  const configured = process.env.ZHONGGU_DINGTALK_INQUIRY_CREDENTIALS;
  if (!configured) throw new Error("Missing DingTalk configuration");
  const { appKey, appSecret } = JSON.parse(configured);
  if (!appKey || !appSecret) throw new Error("Invalid DingTalk configuration");

  const signal = AbortSignal.timeout(5000);
  const auth = await post("https://api.dingtalk.com/v1.0/oauth2/accessToken", { appKey, appSecret }, signal);
  if (!auth.accessToken) {
    console.warn("[inquiries] DingTalk token rejected", { code: Number.isInteger(auth.errcode) ? auth.errcode : null });
    throw new Error("DingTalk authentication failed");
  }

  return auth.accessToken;
}

async function identifyMember(code) {
  const token = await getAccessToken();
  const endpoint = new URL("https://oapi.dingtalk.com/topapi/v2/user/getuserinfo");
  endpoint.searchParams.set("access_token", token);
  const result = await post(endpoint, { code }, AbortSignal.timeout(5000));
  return result.errcode === 0 ? result.result?.userid || null : null;
}

async function identifyWebMember(code) {
  const { appKey, appSecret } = JSON.parse(process.env.ZHONGGU_DINGTALK_INQUIRY_CREDENTIALS);
  const auth = await post("https://api.dingtalk.com/v1.0/oauth2/userAccessToken", {
    clientId: appKey, clientSecret: appSecret, code, grantType: "authorization_code"
  }, AbortSignal.timeout(5000));
  if (!auth.accessToken) return null;
  const profile = await fetch("https://api.dingtalk.com/v1.0/contact/users/me", {
    headers: { "x-acs-dingtalk-access-token": auth.accessToken },
    signal: AbortSignal.timeout(5000), redirect: "error"
  });
  if (!profile.ok) throw Error("DingTalk identity lookup failed");
  const { unionId } = await profile.json();
  if (!unionId) return null;
  const lookup = new URL("https://oapi.dingtalk.com/topapi/user/getbyunionid");
  lookup.searchParams.set("access_token", await getAccessToken());
  const member = await post(lookup, { unionid: unionId }, AbortSignal.timeout(5000));
  if (member.errcode !== 0) throw Error("DingTalk membership lookup failed");
  return member.result?.userid || null;
}

async function identifyInboxOwner(code) { return await identifyMember(code) === recipient; }

// Archive only the rendered action card. Never pass the authenticated endpoint to storage.
async function sendCard(endpoint, payload, beforeSend) {
  if (beforeSend) await beforeSend(payload.msg.action_card);
  return post(endpoint, payload, AbortSignal.timeout(5000));
}

async function notifyInquiry(lead, token, ref, beforeSend) {
  const phone = String(lead.whatsapp || "");
  const selfEntry = lead.sourceChannel === "sales_self_entry";
  const username = /^@?(?=[a-z0-9._]*[a-z])[a-z0-9._]{3,35}$/i.test(String(lead.whatsappUsername||"")) ? lead.whatsappUsername : "";
  const pending=lead.whatsappReview==="pending";
  const byEmail = lead.replyChannel === "email" || (!phone && !username && lead.email);
  if (byEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(lead.email || ""))) throw new Error("Invalid email");
  if (!pending && !byEmail && !username && !/^[1-9][0-9]{6,14}$/.test(phone)) throw new Error("Invalid WhatsApp number");

  const sourcing = lead.sourceEntry === "car_sourcing";
  if (!/^[\w-]{1,128}$/.test(lead.id || "")) throw new Error("Missing inquiry ID");

  const vehicle = cardText(String(lead.vehicle || "").replace(/^Car Sourcing(?: · |$)/, ""), 120);
  const heading = selfEntry ? "销售自主录入" : sourcing ? "二手车撮合" : "中谷网站新询盘";
  const cardHeading = sourcing && vehicle ? heading + "｜" + vehicle : heading;
  const message = sourcing
    ? String(lead.message || "").replace(/^Listing: [^\r\n]*(?:\r?\n|$)/, "")
    : lead.message;
  const id = cardText(lead.id, 100);
  const summary = [
    "客户：" + (cardText(lead.name, 80) || "未填写"),
    "国家：" + (cardText(lead.country, 60) || "未填写"),
    "车型：" + (cardText(lead.vehicle, 120) || "未填写"),
    ...(sourcing && lead.destinationPort ? ["目的港：" + cardText(lead.destinationPort, 80)] : []),
    "留言：" + (cardText(message, 320) || "未填写"),
    byEmail ? (sourcing ? "回复方式：邮箱 · " : "Email：") + cardText(lead.email, 254) : phone ? "WhatsApp：+" + phone : username ? "WhatsApp 账号：" + cardText(username,36) : "联系方式待核实",
    ...(pending?["原号码（待核实）："+cardText(lead.rawWhatsapp,40),...(lead.countryCode?["客户选择区号："+cardText(lead.countryCode,8)]:[])]:[]),
    ...(selfEntry ? ["录入销售："+cardText(lead.assignedTo,80)] : []),
    "编号：" + id
  ];
  const endpoint = new URL("https://oapi.dingtalk.com/topapi/message/corpconversation/asyncsend_v2");
  endpoint.searchParams.set("access_token", token);
  const result = await sendCard(endpoint, {
    agent_id: agentId,
    userid_list: recipient,
    to_all_user: false,
    msg: {
      msgtype: "action_card",
      action_card: {
        title: heading + " · " + id.slice(0, 40),
        markdown: "### " + cardHeading + "\n\n" + summary.join("\n\n"),
        single_title: "处理这条询盘",
        single_url: "https://zhongguauto.com/admin/inquiries.html?inquiry=" + encodeURIComponent(lead.id)
      }
    }
  }, beforeSend);

  if (result.errcode === 0 && result.task_id) return { taskId: result.task_id };
  if (!result.task_id && Number.isInteger(result.errcode) && result.errcode !== 0) {
    const detail = typeof result.errmsg === "string" ? result.errmsg : "";
    const field = detail.match(/(?:action_card\.(?:single_url|single_title|markdown|title)|voice\.message_url|userid_list|agent_id)/i)?.[0];
    const issue = /长度|超长|length/i.test(detail) ? "length"
      : /格式|invalid format/i.test(detail) ? "format"
      : /不能为空|必填|required/i.test(detail) ? "required" : undefined;
    console.warn("[inquiries] DingTalk send rejected", { id: String(lead.id || "").slice(0, 100), code: result.errcode, field, issue });
    return { rejected: true };
  }
  throw new Error("DingTalk send result unknown");
}

async function deliveryResult(token, taskId, target = recipient) {
  const endpoint = new URL("https://oapi.dingtalk.com/topapi/message/corpconversation/getsendresult");
  endpoint.searchParams.set("access_token", token);
  const response = await post(endpoint, { agent_id: agentId, task_id: taskId }, AbortSignal.timeout(4000));
  const result = response.send_result;
  if (response.errcode !== 0 || !result) return "pending";
  if (result.read_user_id_list?.includes(target) || result.unread_user_id_list?.includes(target)) return "delivered";
  if (result.invalid_user_id_list?.includes(target)) return "invalid";
  if (result.forbidden_user_id_list?.includes(target) || result.forbidden_list?.length) return "unconfirmed";
  if (result.failed_user_id_list?.includes(target)) {
    endpoint.pathname = "/topapi/message/corpconversation/getsendprogress";
    const progress = await post(endpoint, { agent_id: agentId, task_id: taskId }, AbortSignal.timeout(4000));
    if (progress.errcode === 0 && progress.progress?.status === 2) return "failed";
  }
  return "pending";
}

async function notifyAssignment(lead, token, ref, target, origin, beforeSend) {
  const endpoint = new URL("https://oapi.dingtalk.com/topapi/message/corpconversation/asyncsend_v2");
  endpoint.searchParams.set("access_token",token);
  const result = await sendCard(endpoint,{agent_id:agentId,userid_list:target,to_all_user:false,msg:{msgtype:"action_card",action_card:{title:"有一条询盘分配给你",markdown:["### 有一条询盘分配给你","国家："+cardText(lead.country,60),"车型："+cardText(lead.vehicle,100),"编号："+cardText(lead.id,100), ...(lead.needsCountryCode ? ["客户留了 WhatsApp，请点开核对国际区号。"] : [])].join("\n\n"),single_title:"查看这条询盘",single_url:origin + "/admin/assigned.html?ref=" + ref}}}, beforeSend);
  if(result.errcode===0 && result.task_id) return {taskId:result.task_id};
  if(Number.isInteger(result.errcode) && result.errcode!==0 && !result.task_id) return {rejected:true};
  throw Error("通知送达情况待确认");
}
async function notifyReminder(card,token,beforeSend){
  const endpoint=new URL("https://oapi.dingtalk.com/topapi/message/corpconversation/asyncsend_v2");
  endpoint.searchParams.set("access_token",token);
  const action_card={title:card.title,markdown:["### "+card.title,...card.lines].join("\n\n"),
    single_title:card.link==="crm_tasks_due"?"查看待办客户":"查看客户",
    single_url:"https://zhongguauto.com/admin/assigned.html?inquiry="+encodeURIComponent(card.link)};
  const result=await sendCard(endpoint,{agent_id:agentId,userid_list:card.target,to_all_user:false,
    msg:{msgtype:"action_card",action_card}}, beforeSend);
  if(result.errcode===0 && result.task_id)return {taskId:result.task_id};
  if(Number.isInteger(result.errcode)&&result.errcode!==0&&!result.task_id)return {rejected:true};
  throw new Error("Unknown reminder receipt");
}

module.exports = { notifyReminder, recipient, identifyWebMember, notifyAssignment, identifyMember, deliveryResult, getAccessToken, identifyInboxOwner, notifyInquiry };
