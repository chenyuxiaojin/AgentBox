import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { listen } from "./screen.mjs";
import { windowServer } from "./window.mjs";

async function fixture(t) {
  const seen = [], applied = [];
  const guest = http.createServer((req,res) => {
    seen.push({ url: req.url, headers: req.headers });
    res.writeHead(200, {
      "Content-Type": "text/html", "Set-Cookie": "guest=test",
      "Content-Security-Policy": "frame-ancestors 'self'"
    });
    res.end("<title>desktop</title>");
  });
  await listen(guest);
  const adapter = { name:"class", verify:async () => adapter.moved ? 0 : guest.address().port,
    settings:async () => ({ locked:true, folders:{selected:[]} }),
    apply:async data => { applied.push(data); return { message:"ok" }; }
  };
  const win = await windowServer(adapter);
  t.after(() => { win.close(); guest.close(); guest.closeAllConnections(); });
  const { origin, hash } = new URL(win.url);
  const auth = (path, token, data = {}, headers = {}) => fetch(origin + path, {
    method:"POST", headers:{ origin, "Content-Type":"application/json", authorization:"Bearer " + token, ...headers },
    body:JSON.stringify(data)
  });
  return { origin, ticket: hash.slice(1), adapter, auth, applied, seen };
}

test("设置密钥只交换一次，拒绝其他来源、无权限请求和不支持的操作", async t => {
  const { origin, ticket, auth, applied } = await fixture(t);
  const home = await fetch(origin + "/");
  assert.equal(home.headers.get("cache-control"), "no-store");
  assert.match(home.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  const html = await home.text();
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, "控件和图标不能重名");
  const script = readFileSync(new URL("./window/window.js", import.meta.url), "utf8");
  for (const [, id] of script.matchAll(/\bclick\("([^"]+)"/g))
    assert.match(html, new RegExp('<button[^>]* id="' + id + '"'), id);
  assert.doesNotMatch(html, new RegExp(ticket));
  assert.match(html, /桌面设置/);
  for (const p of ["/window.css","/window.js","/mark.svg"]) assert.equal((await fetch(origin + p)).status, 200);
  assert.equal((await fetch(origin + "/.env")).status, 403);
  assert.equal((await auth("/settings","undefined")).status,403);
  assert.equal((await auth("/enter",ticket,{}, {origin:"https://example.org"})).status,403);
  const grants = await Promise.all([auth("/enter",ticket),auth("/enter",ticket)]);
  assert.deepEqual(grants.map(x=>x.status).sort(),[200,403]);
  const { screen, session } = await grants.find(g=>g.ok).json();
  assert.notEqual(session,ticket);
  assert.notEqual(screen,origin);
  assert.equal((await auth("/settings",ticket)).status,403);
  assert.equal((await auth("/apply",session,{ op:"hostrun",enabled:true },{ origin:screen })).status,403);
  assert.equal((await auth("/apply",session,{ op:"unknown" })).status,400);
  assert.equal((await auth("/apply",session,{ op:"folders",folders:["a".repeat(1200)] })).status,413);
  assert.deepEqual(applied,[]);
  assert.equal((await auth("/settings",session)).status,200);
  assert.equal((await auth("/apply",session,{ op:"folders",folders:[] })).status,200);
  assert.deepEqual(applied,[{ op:"folders",folders:[] }]);
});

test("桌面和设置端口隔离，不转发浏览器凭据，端口失去归属立即拒绝", async t => {
  const { origin, ticket, auth, seen, adapter } = await fixture(t);
  const { screen,session } = await (await auth("/enter",ticket)).json();
  const r = await fetch(screen + "/", { headers: { authorization:"Bearer " + session, cookie:"local=true" } });
  assert.equal(r.status,200);
  assert.match(await r.text(),/desktop/);
  assert.equal(r.headers.get("content-security-policy"),"frame-ancestors " + origin);
  assert.equal(r.headers.get("set-cookie"),null);
  assert.equal(seen[0].headers.authorization,undefined);
  assert.equal(seen[0].headers.cookie,undefined);
  assert.equal((await fetch(screen + "/", { method:"HEAD", headers: { "sec-fetch-dest":"empty" } })).status,200);
  assert.equal((await fetch(screen + "/", {method:"POST"})).status,403);
  assert.equal((await fetch(screen + "/", {headers:{origin:"https://example.org"}})).status,403);
  adapter.apply = async () => ({reload:true});
  await auth("/apply",session,{op:"repair"});
  assert.equal((await fetch(screen + "/app.js")).status,503);
  adapter.moved = true;
  assert.equal((await fetch(screen + "/")).status,503);
  assert.equal(seen.length,2);
});

test("操作串行，页面不泄露内部错误和私有路径", async t => {
  const { auth, ticket, adapter } = await fixture(t);
  const { session } = await (await auth("/enter",ticket)).json();
  let begin, finish;
  const started = new Promise(r=>{ begin=r; });
  adapter.apply = () => new Promise(resolve=>{ finish=resolve; begin(); });
  const first = auth("/apply",session,{op:"backup"});
  await started;
  assert.equal((await auth("/apply",session,{op:"repair"})).status,409);
  finish({message:"完成"});
  assert.equal((await first).status,200);
  adapter.apply = async () => { throw Error("private-settings.env"); };
  const rejected = await auth("/apply",session,{op:"memory",gb:4});
  assert.equal(rejected.status,409);
  assert.doesNotMatch(await rejected.text(),/private-settings/);
});
