const auth = require("./admin-session");
const {json} = auth;
const catalog = require("../lib/vehicle-catalog");
const review = require("../lib/vehicle-review");
const business=require("../lib/vehicle-sync");
const messages = {507:"图片或备份未通过校验，未加入图库。请稍后重新选择图片。",423:"请核对文案，移除固定报价、库存承诺或未翻译的中文。",422:"调价超过 20% 或币种已变化，请再次确认。",424:"图片无法加载，请核对站内图片路径。",400:"请核对车辆、封面和展示说明",403:"本环境未开放此操作",404:"未找到车辆",
  409:"车辆版本或来源已变化，请刷新核对。若已提交审核，请先查看现有申请。",
  503:"车辆服务暂时不可用，请刷新核对后再操作。"};
exports.handler = async event => {
  try {
    const user = await auth.requireStaffAdmin(event);
    if (user.statusCode) return user;
    const actor = user.id;
    if (event.httpMethod === "GET") {
      if(business.enabled())return json(200,await business.manage(event,user));
      const rows = catalog.checkedRows(await catalog.gateway({action:"list",actor}));
      return json(200,{rows, reviewEnabled:review.enabled()});
    }
    if (event.httpMethod !== "POST") return json(405,{error:"不支持此操作"});
    const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k,v])=>[k.toLowerCase(),v]));
    if (headers.origin !== "https://zhongguauto.com" || headers["x-vehicle-admin"] !== "1" ||
        !/^application\/json(?:;|$)/i.test(headers["content-type"]||"")) catalog.fail(403);
    if(business.enabled())return json(200,await business.manage(event,user));
    if (event.isBase64Encoded || !event.body || event.body.length>4096) catalog.fail(400);
    let input;
    try { input=JSON.parse(event.body); } catch { catalog.fail(400); }
    const {action,id,rev,draft} = input || {};
    const car = catalog.published.find(c=>c.id===id);
    if (!car || !Number.isSafeInteger(rev) || rev<0) catalog.fail(400);
    if (action==="save") {
      catalog.validate(car,draft);
      const result=await catalog.gateway({action,actor,id,rev,draft});
      if (result?.id!==id || !Number.isSafeInteger(result.rev)) catalog.fail(503);
      return json(200,result);
    }
    if (action==="review") {
      if (!review.enabled()) catalog.fail(403);
      const rows=catalog.checkedRows(await catalog.gateway({action:"list",actor}));
      const item=rows.find(row=>row.id===id);
      if (item.rev!==rev) catalog.fail(409);
      return json(200,{number:await review.requestReview(item)});
    }
    catalog.fail(400);
  } catch (error) {
    const status=Object.hasOwn(messages,error.status) ? error.status : 503;
    return json(status,{error:messages[status]});
  }
};
