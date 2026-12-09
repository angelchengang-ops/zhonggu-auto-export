const test = require("node:test");
const assert = require("node:assert/strict");
const accounts = require("../netlify/lib/employees");
const session = require("../netlify/functions/admin-session");
const login = require("../netlify/functions/admin-login").handler;
const manage = require("../netlify/functions/admin-users").handler;
const me = require("../netlify/functions/admin-me").handler;

test("staff changes persist across sessions and revoke obsolete access", async t => {
  let record;
  const store = {
    async getWithMetadata() { return record && structuredClone(record); },
    async setJSON(key, data, condition) {
      if (record ? condition.onlyIfMatch !== record.etag : !condition.onlyIfNew) return { modified: false };
      record = { data: structuredClone(data), etag: String(Number(record?.etag || 0) + 1) };
      return { modified: true };
    }
  };
  const auditStore = require("./helpers/crm-test-store")();
  t.mock.method(accounts, "directory", async (_, name) => name ? auditStore : store);
  const oldSecret = process.env.ZHONGGU_ADMIN_PASSWORD;
  process.env.ZHONGGU_ADMIN_PASSWORD = "isolated-root-fixture";
  t.after(() => {
    if (oldSecret === undefined) delete process.env.ZHONGGU_ADMIN_PASSWORD;
    else process.env.ZHONGGU_ADMIN_PASSWORD = oldSecret;
  });
  const cookie = res => res.headers["Set-Cookie"].split(";")[0];
  const root = session.createSessionCookie().split(";")[0];
  const call = async (handler, method, cookie, body, path="/api/admin/sales-users") =>
    handler({ httpMethod: method, path, headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
  const account = { username:"staff-test", name:"Test", password:"test-password-123", role:"sales" };
  const post = await call(manage, "POST", root, account);
  assert.equal(post.statusCode, 201);
  const user = JSON.parse(post.body).user;
  const path = "/api/admin/sales-users/" + user.id;
  assert.equal(user.hash, undefined);
  assert.equal((await call(manage, "POST", root, account)).statusCode, 409);
  const first = cookie(await call(login, "POST", "", account));
  assert.equal(JSON.parse((await call(me, "GET", first)).body).user.role, "sales");
  assert.equal((await call(manage, "GET", first)).statusCode, 403);
  assert.equal((await call(manage, "PATCH", root, {name:"Renamed", markets:["Algeria"]}, path)).statusCode, 200);
  assert.equal(JSON.parse((await call(me, "GET", first)).body).user.name, "Renamed");
  const list = JSON.parse((await call(manage, "GET", root)).body).users;
  assert.deepEqual(list.find(u => u.id === user.id).markets, ["Algeria"]);
  assert.equal((await call(manage, "PATCH", root, {role:"admin",password:"test-password-456"}, path)).statusCode, 200);
  assert.equal((await call(me, "GET", first)).statusCode, 401);
  assert.equal((await call(login, "POST", "", account)).statusCode, 401);
  const next = cookie(await call(login, "POST", "", {...account,password:"test-password-456"}));
  assert.equal((await call(manage, "GET", next)).statusCode, 200);
  assert.equal((await call(manage, "PATCH", root, {active:false}, path)).statusCode, 200);
  assert.equal((await call(manage, "GET", next)).statusCode, 401);
  const concurrent = await Promise.all([accounts.change(store,null,{...account,username:"dupe"}),accounts.change(store,null,{...account,username:"dupe"})].map(p=>p.catch(e=>e)));
  assert.equal(concurrent.filter(x=>x.statusCode===409).length,1);
});
