// An unprivileged local view of one verified Selkies port. The remote Linux
// desktop gets its own origin. It never receives the host settings capability.
import http from "node:http";
import { once } from "node:events";

export async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

export async function screen(parent, port, verify) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535 ||
      !/^http:\/\/127\.0\.0\.1:\d+$/.test(parent)) throw Error("桌面端口无效");
  const target = "127.0.0.1:" + port;
  const peers = new Set();
  let origin, permitted = false;
  function valid(req) {
    return req.headers.host === origin.slice(7) &&
      (!req.headers.origin || req.headers.origin === origin) &&
      /^\/(?![\\/])/.test(req.url);
  }
  function options(req, upgrade = false) {
    // No cookies, authentication, forwarded host or arbitrary destinations.
    const headers = { host: target };
    for (const k of ["accept", "accept-language", "accept-encoding", "user-agent", "range"])
      if (req.headers[k]) headers[k] = req.headers[k];
    if (upgrade) {
      Object.assign(headers, { origin: "http://" + target, upgrade: "websocket", connection: "Upgrade" });
      for (const k of ["sec-websocket-version","sec-websocket-key","sec-websocket-extensions","sec-websocket-protocol"])
        if (req.headers[k]) headers[k] = req.headers[k];
    }
    return { host: "127.0.0.1", port, path: req.url, headers, method: req.method, agent: false };
  }
  const server = http.createServer(async (req, res) => {
    if (!valid(req) || !["GET", "HEAD"].includes(req.method)) return res.writeHead(403).end();
    // The Selkies client also issues a HEAD / readiness request from inside the frame.
    const document = req.method === "GET" && req.url.split("?")[0] === "/";
    if (document) {
      if (req.headers["sec-fetch-dest"] && req.headers["sec-fetch-dest"] !== "iframe")
        return res.writeHead(403).end();
      try { permitted = (await verify()) === port; } catch { permitted = false; }
    }
    if (!permitted) return res.writeHead(503).end();
    const upstream = http.request(options(req), reply => {
      // Replace the default same-site embedding restriction with the single
      // parent origin for this window. Never allow a wildcard or another site.
      const csp = (reply.headers["content-security-policy"] || "").split(";")
        .filter(rule => rule.trim() && !/^frame-ancestors\b/i.test(rule.trim()));
      const headers = {
        "Content-Security-Policy": [...csp, "frame-ancestors " + parent].join("; "),
        "Referrer-Policy": "no-referrer", "Cache-Control": "no-store",
      };
      for (const k of ["content-type","content-encoding","content-length","content-range","accept-ranges"])
        if (reply.headers[k]) headers[k] = reply.headers[k];
      res.writeHead(reply.statusCode, headers);
      reply.on("error", () => res.destroy());
      reply.pipe(res);
    });
    upstream.setTimeout(30000, () => upstream.destroy());
    upstream.on("error", () => res.headersSent ? res.destroy() : res.writeHead(502).end());
    res.on("close", () => upstream.destroy());
    upstream.end();
  });
  server.on("upgrade", async (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    if (!permitted || !valid(req) || req.method !== "GET" || req.headers.origin !== origin ||
        req.headers.upgrade?.toLowerCase() !== "websocket") return socket.destroy();
    try { if ((await verify()) !== port) return socket.destroy(); } catch { return socket.destroy(); }
    const upstream = http.request(options(req, true));
    const timer = setTimeout(() => upstream.destroy(), 12000);
    upstream.on("error", () => { clearTimeout(timer); socket.destroy(); });
    upstream.on("response", r => { clearTimeout(timer); r.resume(); socket.destroy(); });
    upstream.on("upgrade", (r, remote, extra) => {
      clearTimeout(timer);
      if (socket.destroyed || r.statusCode !== 101) { remote.destroy(); return socket.destroy(); }
      const reply = ["HTTP/1.1 101 Switching Protocols", "Connection: Upgrade", "Upgrade: websocket"];
      for (const k of ["sec-websocket-accept","sec-websocket-extensions","sec-websocket-protocol"])
        if (r.headers[k]) reply.push(k + ": " + r.headers[k]);
      socket.write(reply.join("\r\n") + "\r\n\r\n");
      if (extra.length) socket.write(extra);
      if (head.length) remote.write(head);
      socket.on("close", () => remote.destroy());
      remote.on("error", () => socket.destroy());
      remote.on("close", () => socket.destroy());
      remote.pipe(socket).pipe(remote);
    });
    upstream.end();
  });
  server.on("connection", s => { peers.add(s); s.on("close", () => peers.delete(s)); });
  origin = await listen(server);
  const reset = () => { permitted = false; for (const s of peers) s.destroy(); };
  return { origin, reset, close() { reset(); server.close(); } };
}
