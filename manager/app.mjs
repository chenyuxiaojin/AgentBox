import { action, install, state, verifyDesktop } from "./core.mjs";
import { installShortcut, openDesktop, wakeDocker } from "./desktop.mjs";
import fs from "node:fs";
import http from "node:http";
import { randomBytes } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
const [mode, ...args] = process.argv.slice(2);
const file = ".manager/session.json";
async function open() {
  try {
    const { port, key } = JSON.parse(fs.readFileSync(file));
    const origin = "http://127.0.0.1:" + Number(port);
    const res = await fetch(origin + "/ping", {
      signal: AbortSignal.timeout(600),
      redirect: "error",
    });
    if ((await res.text()) !== "AgentBox Claude") return false;
    execFileSync("open", [origin + "/#" + key]);
    console.log("管理台已在本机浏览器打开");
    return true;
  } catch {
    return false;
  }
}
async function serve() {
  const key = randomBytes(32).toString("hex");
  let job = { busy: false, message: "", error: false },
    origin;
  const server = http.createServer(async (req, res) => {
    const send = (status, data, type = "application/json") => {
      res.writeHead(status, {
        "Content-Type": type + "; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy":
          "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      });
      res.end(type === "application/json" ? JSON.stringify(data) : data);
    };
    if ("http://" + req.headers.host !== origin) return send(403, {});
    if (req.method === "GET") {
      if (req.url === "/ping")
        return send(200, "AgentBox Claude", "text/plain");
      if (req.url === "/")
        return send(200, fs.readFileSync("manager/index.html"), "text/html");
      if (req.url === "/ui.js")
        return send(200, fs.readFileSync("manager/ui.js"), "text/javascript");
    }
    if (
      req.method !== "POST" ||
      req.headers.origin !== origin ||
      req.headers.authorization !== "Bearer " + key ||
      req.headers["content-type"] !== "application/json"
    )
      return send(403, {});
    try {
      if (req.url === "/state") return send(200, { ...(await state()), job });
      if (req.url !== "/action") return send(404, {});
      let body = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        body += part;
        if (body.length > 2048) return send(413, {});
      }
      const data = JSON.parse(body);
      if (job.busy) return send(409, { message: "已有任务正在执行" });
      job = { busy: true, message: "正在处理…", error: false };
      send(202, job);
      try {
        let message;
        if (data.op === "window") {
          await openDesktop(await verifyDesktop(data.name), data.name);
          message = "已打开桌面，右上角可进入设置。";
        } else {
          message = await action(data, progress => { job.message = progress; });
        }
        job = { busy: false, message, error: false };
      } catch (e) {
        const message = e.message.startsWith("Command failed")
          ? "Docker 操作失败，请检查 Docker Desktop" : e.message;
        job = { busy: false, message, error: true };
      }
    } catch {
      send(400, { message: "本地配置或请求格式错误" });
    }
  });
  server.listen(0, "127.0.0.1", () => {
    const port = server.address().port;
    origin = "http://127.0.0.1:" + port;
    fs.writeFileSync(file, JSON.stringify({ port, key }), { mode: 0o600 });
  });
}
try {
  if (mode === "serve") await serve();
  else if (mode === "desktop") {
    await wakeDocker();
    await action({ op: "start", name: "default", wait: true });
    await openDesktop(await verifyDesktop());
    console.log("已就绪");
  } else if (mode === "window") {
    const name = args[0] || "default";
    await openDesktop(await verifyDesktop(name), name);
  } else if (mode === "repair") {
    const { maintain } = await import("./maintenance.mjs");
    console.log((await maintain(args[0] || "default", { op: "repair" })).message);
  } else if (mode === "shortcut") {
    if (args.length && (args.length !== 1 || args[0] !== "--if-needed"))
      throw Error("用法：node manager/app.mjs shortcut");
    const shortcut = await installShortcut({ automatic: args[0] === "--if-needed" });
    if (shortcut) console.log("桌面图标已就绪：AgentBox Claude");
  }
  else if (mode === "open") {
    if (!(await open())) {
      const child = spawn(process.execPath, ["manager/app.mjs", "serve"], {
        detached: true,
        stdio: "ignore",
      });
      child.unref();
      for (let i = 0; i < 40; i++) {
        await wait(150);
        if (await open()) process.exit(0);
      }
      throw new Error(
        "管理台未启动，请运行 node manager/app.mjs serve 查看错误",
      );
    }
  } else if (mode === "status") {
    const s = await state();
    console.log(s.warning || "Docker 已连接");
    for (const x of s.items) {
      const status = x.foreign ? "属于其他目录" : x.ready ? "就绪" : x.active ? "启动中" : "停止";
      const shared = x.folders.custom ? "自定义共享" : x.folders.selected.length
        ? "共享 " + x.folders.selected.length + " 个 Mac 文件夹" : "文件夹共享已关";
      console.log(x.name, status, x.port, x.zone, ...(x.locked ? ["代理已锁定"] : []), shared);
    }
  } else if (["install", "probe"].includes(mode)) {
    const options = {};
    for (let i = 0; i < args.length; i += 2) {
      const key = args[i], value = args[i + 1];
      if (!["--proxy", "--name"].includes(key) || value === undefined || value.startsWith("--"))
        throw new Error("用法：install --proxy 端口 [--name 名称]");
      options[key] = value;
    }
    const request = { op: mode, name: options["--name"] || "default", addr: options["--proxy"] };
    if (mode === "install") {
      await wakeDocker();
      if (!request.addr && request.name === "default" && !fs.existsSync(".env") &&
          !fs.existsSync(".manager/proxies.json")) {
        const { wizard } = await import("../installer/wizard.mjs");
        const { installMac } = await import("./setup.mjs");
        await wizard({ name: request.name, noOpen: process.env.NO_BROWSER === "1" }, installMac);
        console.log("安装完成。以后双击「AgentBox Claude」，右上角可打开设置。");
        process.exit(0);
      }
      const { message, port } = await install(request, console.log);
      console.log(message);
      if (request.name === "default") {
        await installShortcut();
        await openDesktop(port);
        console.log("安装完成。以后双击 Mac 桌面上的「AgentBox Claude」即可。");
      }
    } else console.log(await action(request, console.log));
  } else throw new Error("可用命令：install、desktop、shortcut、status、probe、open");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
