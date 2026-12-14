const endpoint = "/api/admin/dingtalk-login";
const validInquiry = id => typeof id === "string" && /^[\w-]{1,128}$/.test(id);

function nativeCode() {
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(new Error("钉钉客户端未响应。")),6500);
    const fail = () => { clearTimeout(timer); reject(new Error("当前客户端需要点按授权。")); };
    const script = document.createElement("script");
    script.src = "/admin/vendor/dingtalk-3.1.0.js";
    script.onerror = fail;
    script.onload = () => {
      const dd = window.dd;
      if (!dd?.ready) return fail();
      dd.ready(() => {
        try {
          dd.requestAuthCode({
            corpId:"ding402565cf6caa5419ee0f45d8e4f7c288",clientId:"dingvztg14glyl3pbnxw",
            success: result => { clearTimeout(timer); result?.code ? resolve(result.code) : fail(); },
            fail
          });
        } catch { fail(); }
      });
    };
    document.head.append(script);
  });
}

export async function openCrm(params) {
  const message = document.getElementById("message");
  document.title = document.querySelector("h1").textContent = "打开 CRM 询盘";
  message.textContent = "正在验证你的钉钉身份…";
  const inquiry = params.get("inquiry");
  const state = params.get("state");
  const callback = /^crm-/.test(state || "");
  const code = params.get("authCode") || params.get("code");
  if (callback) history.replaceState(null,"",location.pathname);
  if (!callback && !validInquiry(inquiry)) {
    message.textContent = "询盘链接无效，请从原卡片重新打开。";
    return;
  }
  const login = document.getElementById("login");
  if (!callback) {
    login.href = endpoint+"?inquiry="+encodeURIComponent(inquiry);
    login.textContent = "使用钉钉授权继续";
    const password = document.createElement("a");
    password.href = "/admin/login.html?password=1&inquiry="+encodeURIComponent(inquiry);
    password.textContent = "使用 CRM 密码登录";
    login.after(" ",password);
    if (!/DingTalk/i.test(navigator.userAgent)) {
      message.textContent = "请使用已绑定 CRM 的钉钉账号继续。";
      login.hidden = false;
      return;
    }
  }
  try {
    const payload = callback ? {mode:"web",state,code} : {mode:"native",inquiry,code:await nativeCode()};
    if (!payload.code) throw new Error("授权已取消，请重新打开原卡片。");
    const response = await fetch(endpoint,{method:"POST",credentials:"same-origin",cache:"no-store",
      headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const data = await response.json();
    if (!response.ok || !data.ok || !validInquiry(data.inquiry)) {
      if ([403,429].includes(response.status)) {
        message.textContent = data.message || "当前账号无权访问。";
        return;
      }
      throw new Error(data.message || "暂时无法完成钉钉登录。");
    }
    location.replace(data.inquiry==="crm_tasks_due"?"/admin/inquiries.html?due=tasks":"/admin/inquiries.html?inquiry="+encodeURIComponent(data.inquiry));
  } catch (error) {
    if (callback) message.textContent = (error.message || "钉钉验证失败。")+" 请重新打开原卡片。";
    else {
      message.textContent = "请点下方按钮，用钉钉身份继续。";
      login.hidden = false;
    }
  }
}
