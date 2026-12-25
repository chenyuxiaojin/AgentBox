// A short-lived local window for exactly one installation and one desktop.
// No database of login links, cookies or remote scripts. A one-use fragment
// is exchanged for a key held only in the top-level page's JavaScript memory.
import http from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { listen, screen } from "./screen.mjs";

const files = new Map([
  ["/", ["index.html", "text/html"]],
  ["/window.css", ["window.css", "text/css"]],
  ["/window.js", ["window.js", "text/javascript"]],
  ["/mark.svg", ["../../desktop/root/opt/agentbox/desktop/mark.svg", "image/svg+xml"]]
]);
const random = () => randomBytes(32).toString("hex");
const operations = new Set(["folders","memory","hostrun","check","repair","backup","update","network","advanced"]);
export async function windowServer(adapter) {
  const port = await adapter.verify();
  let ticket = random(), session, origin, view, timer, busy = false;
  const close = () => { clearTimeout(timer); view?.close(); server.close(); server.closeAllConnections(); };
  const lease = ms => {
    clearTimeout(timer);
    timer = setTimeout(() => busy ? lease(60000) : close(), ms);
    timer.unref();
  };
  const server = http.createServer(async (req, res) => {
    function reply(code, value = {}, mime = "application/json") {
      if (res.destroyed) return;
      res.writeHead(code, {
        "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
        "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Security-Policy": "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self'; " +
          "base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'; frame-src " + (view?.origin || "'none'"),
        "Content-Type": mime + "; charset=utf-8",
      });
      res.end(mime === "application/json" ? JSON.stringify(value) : value);
    }
    if ("http://" + req.headers.host !== origin || !view) return reply(403);
    if (req.method === "GET" && files.has(req.url)) {
      const [file, type] = files.get(req.url);
      try { return reply(200, readFileSync(new URL("window/" + file, import.meta.url)), type); }
      catch { return reply(404); }
    }
    if (req.method !== "POST" || req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json") return reply(403);
    const enter = req.url === "/enter";
    const key = enter ? ticket : session;
    if (!key || req.headers.authorization !== "Bearer " + key) return reply(403);
    if (!(Number(req.headers["content-length"]) <= 1024)) return reply(413);
    let body = "";
    try {
      for await (const buf of req) {
        body += buf;
        if (body.length > 1024) return reply(413);
      }
      body = JSON.parse(body);
    } catch { return reply(400); }
    if (enter) {
      if (!ticket || ticket !== key) return reply(403);
      ticket = undefined;
      session = random();
      lease(300000);
      return reply(200, { session, screen: view.origin, name: adapter.name });
    }
    if (req.url === "/leave") { lease(8000); return reply(200); }
    // Only keep the window alive. No Docker, proxy or online checks in the background.
    lease(300000);
    if (req.url === "/alive") return reply(200);
    if (busy) return reply(409, { message: "正在处理上一个操作，请稍候。" });
    try {
      if (req.url === "/settings") return reply(200, await adapter.settings());
      if (req.url !== "/apply" || !body || !operations.has(body.op)) return reply(400);
      busy = true;
      const result = await adapter.apply(body);
      if (result.reload) view.reset();
      return reply(200, result);
    } catch (err) {
      const message = err.publicMessage || "操作未完成。请确认 Docker 和所选线路可用，保留原目录后再试。";
      return reply(409, { message });
    } finally {
      if (req.url === "/apply") busy = false;
    }
  });
  origin = await listen(server);
  try { view = await screen(origin, port, adapter.verify); }
  catch (error) { server.close(); throw error; }
  lease(90000);
  return { url: origin + "/#" + ticket, close };
}
