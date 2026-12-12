const { createHash, createHmac, randomUUID } = require("node:crypto");

const fingerprint = text => createHash("sha256").update(text).digest("hex");
const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const response = (statusCode, payload) => ({ statusCode, headers, body: JSON.stringify(payload) });

exports.handler = async event => {
  const host = new URL(event.rawUrl).hostname;
  if (!/^deploy-preview-\d+--zhonggu-auto-export\.netlify\.app$/.test(host) ||
      event.httpMethod !== "POST" || Date.now() >= Date.parse("2026-12-14T00:00:00Z")) {
    return response(404, {});
  }
  const body = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString() : event.body || "";
  if (body.length > 512) return response(400, {});
  const fields = new URLSearchParams(body);
  const key = fields.get("credential") || "";
  const url = fields.get("endpoint") || "";
  if (fingerprint(key) !== "a579671f3fadcf5f3a7ca399b8a3ab635dae36417e155ea3c5aa4526502d6299" ||
      fingerprint(url) !== "ac4bd8b44ac2f3bce99697a3d95e8f8cdeb7e31cd9861c222378a57313349f09") return response(403, {});
  const result = {};
  let step = "unsigned";
  async function send(payload, signed = true) {
    const content = JSON.stringify(payload);
    const stamp = String(Math.floor(Date.now()/1000));
    const h = { "Content-Type":"application/json", "X-CRM-Time":stamp };
    if (signed) h["X-CRM-Signature"] = createHmac("sha256",key).update(stamp+"."+content).digest("hex");
    const res = await fetch(url,{method:"POST",headers:h,body:content,redirect:"error",signal:AbortSignal.timeout(7000)});
    result[step] = res.status;
    if (!signed) return res.status;
    if (res.status !== 200) throw Error("upstream");
    return res.json();
  }
  try {
    const id = "NETLIFY-CRM-LINKCHECK-20261212";
    const scope = {kind:"ids",ids:[id]};
    const read = {op:"snapshot",scope};
    if (await send(read,false) !== 403) throw Error("unsigned");
    step = "signedRead";
    const initial = await send(read);
    if (!Array.isArray(initial.items) || initial.items.some(x=>x.id!==id || x.is_test!==true)) throw Error("fixture");
    const marker = randomUUID();
    step = "signedWrite";
    const record = {id,is_test:true,marker};
    if (!(await send({op:"commit",scope,version:initial.version,records:[record]})).modified) throw Error("write");
    step = "readBack";
    const saved = await send(read);
    if (saved.items.length !== 1 || saved.items[0].id!==id || saved.items[0].marker!==marker) throw Error("readback");
    return response(200,{ok:true,fixture:id,marker,...result});
  } catch (err) {
    return response(502,{ok:false,step,...result,code:err.cause?.code||err.name});
  }
};