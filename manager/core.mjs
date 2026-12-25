import fs from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomBytes } from "node:crypto";
import { createServer, isIPv4 } from "node:net";
import { fileURLToPath } from "node:url";
import { changeFolders, folderState } from "./folders.mjs";
import { setTimeout as sleep } from "node:timers/promises";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
process.umask(0o077);
fs.mkdirSync(".manager", { recursive: true });
const run = promisify(execFile);
const read = (p) => fs.readFileSync(p, "utf8");
const json = (p) => JSON.parse(read(p));
const check = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
const write = (p, s) => {
  const tmp = ".manager/" + randomBytes(12).toString("hex") + ".tmp";
  fs.writeFileSync(tmp, s, { flag: "wx", mode: 0o600 });
  fs.renameSync(tmp, p);
};
const db = ".manager/proxies.json";
const extra = () => (fs.existsSync(db) ? json(db) : []);
const dir = (n) => (n === "default" ? "." : "instances/" + n);
const envFile = (n) => dir(n) + "/.env";
const gateway = (n) =>
  n === "default" ? "proxy/sing-box.json" : dir(n) + "/sing-box.json";
const project = (n) => "agentbox-claude" + (n === "default" ? "" : "-" + n);
const volume = (n) => n === "default" ? "agentbox_claude_default" : project(n) + "_config";
function belongsHere(directory) {
  try {
    return fs.realpathSync(directory) === fs.realpathSync(process.cwd());
  } catch {
    return false;
  }
}
const valid = (n) =>
  typeof n === "string" && /^[a-z0-9][a-z0-9-]{0,19}$/.test(n) && n !== "all";
function setting(name, key) {
  const lines = read(envFile(name)).split("\n");
  return lines.findLast(line => line.startsWith(key + "="))?.slice(key.length + 1).trim() || "";
}
const desktopPort = name => Number(setting(name, "DESKTOP_PORT"));
const pinnedProxy = name => setting(name, "AGENTBOX_EGRESS_LOCK");
function names() {
  const list = fs.existsSync("instances") ? fs.readdirSync("instances") : [];
  return ["default", ...list.filter(n => n !== "default" && valid(n))]
    .filter(n => fs.existsSync(envFile(n)));
}
const upstream = config => config.outbounds.find(x => x.tag === "upstream-proxy");
const localHost = "host.docker.internal";
function endpoint(n) {
  try {
    const { server, server_port } = upstream(json(gateway(n)));
    return (server === localHost ? "127.0.0.1" : server) + ":" + server_port;
  } catch {
    return "";
  }
}
export function address(raw) {
  let s = String(raw ?? "").trim().replace(/^localhost:/, "127.0.0.1:");
  if (/^\d+$/.test(s)) s = "127.0.0.1:" + s;
  const [host, port, extra] = s.split(":");
  const allowed = /^(127\.0\.0\.1$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  check(extra === undefined && isIPv4(host) && allowed && /^\d{1,5}$/.test(port)
    && +port > 0 && +port <= 65535, "请填写本机混合端口或局域网 IPv4:端口");
  return host + ":" + Number(port);
}
async function probe(protocol, addr) {
  try {
    const { stdout } = await run("curl", [
      "-q", "--silent", "--fail", "--max-time", "10", "--noproxy", "",
      "--retry", "2", "--retry-delay", "2", "--retry-all-errors",
      "--proxy", protocol + "://" + addr, "-o", "/dev/null",
      "-w", "%{http_code}", "https://www.gstatic.com/generate_204",
    ]);
    check(stdout === "204", "status");
  } catch {
    const label = protocol === "http" ? "HTTP" : "SOCKS5";
    throw new Error(label + " 检测失败，请确认代理已开启且使用混合端口，能访问 gstatic.com");
  }
}
export async function testProxy(raw) {
  const addr = address(raw);
  await Promise.all(["http", "socks5h"].map(protocol => probe(protocol, addr)));
  return addr;
}
async function docker(...args) {
  const timeout = args[0] === "compose" ? 65000 : 12000;
  const { stdout } = await run("docker", args, { timeout });
  return stdout.trim();
}
const columns = [
  '{{.Label "com.docker.compose.project"}}',
  '{{.Label "com.docker.compose.service"}}',
  "{{.State}}",
  '{{.Label "com.docker.compose.project.working_dir"}}',
  "{{.Names}}",
];
async function inventory() {
  try {
    const host = process.env.DOCKER_HOST;
    check(!host || host.startsWith("unix://"), "请使用本机 Docker");
    const socket = await docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}");
    check(socket.startsWith("unix://"), "请切换到本机 Docker Desktop");
    const ps = await docker("ps", "-a", "--filter", "label=com.docker.compose.project",
      "--format", columns.join("|"));
    return ps.split("\n").map(line => line.split("|"));
  } catch {
    throw new Error("请先启动本机 Docker Desktop，并检查当前 Docker 上下文");
  }
}
// Display and actions must agree on ownership and on paused/restarting instances.
function instanceStatus(ps, name) {
  const rows = ps.filter(([id]) => id === project(name));
  const desktop = rows.find(([, service, status]) => service === "desktop" && status === "running");
  const active = rows.some(([, , status]) => ["running", "restarting", "paused"].includes(status));
  const foreign = rows.some(([, , , directory]) => !belongsHere(directory));
  return { present: rows.length > 0, desktop, active, foreign };
}
const free = (port) =>
  new Promise((resolve) => {
    const s = createServer().once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
async function portFor() {
  const used = names().map(desktopPort);
  for (let p = 13100; p < 14100; p++)
    if (!used.includes(p) && (await free(p))) return p;
  throw new Error("没有可用的桌面端口");
}
function configure(n, addr, port) {
  const fresh = !fs.existsSync(envFile(n));
  const [ip, p] = addr.split(":");
  const host = ip === "127.0.0.1" ? localHost : ip;
  const path = gateway(n);
  const config = json(fresh || !fs.existsSync(path) ? "proxy/sing-box.json.example" : path);
  const out = upstream(config);
  check(out?.type === "socks" && !out.username && !out.password, "自定义代理请手动维护");
  Object.assign(out, { server: host, server_port: +p });
  let env = read(fresh ? ".env.example" : envFile(n));
  const set = (k, v) => {
    const re = new RegExp("^" + k + "=.*$", "m");
    const line = k + "=" + v;
    env = re.test(env) ? env.replace(re, line) : env + "\n" + line + "\n";
  };
  set("PROXY_URL", "http://" + host + ":" + p);
  if (fresh) {
    fs.mkdirSync(dir(n), { recursive: true });
    set("BOX_HOSTNAME", "desktop-" + randomBytes(5).toString("hex"));
    set("DESKTOP_PORT", port);
    if (n !== "default") {
      set("DATA_VOLUME", volume(n));
      set("SINGBOX_CONFIG", "./" + path);
    }
  }
  write(path, JSON.stringify(config, null, 2) + "\n");
  write(envFile(n), env);
}
async function describe(name, { active, desktop, foreign }) {
  const port = desktopPort(name);
  let ready = false, zone = "";
  if (desktop && !foreign) {
    try {
      const response = await fetch("http://127.0.0.1:" + port, {
        method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(1500),
      });
      ready = response.ok;
      zone = await docker("exec", desktop[4], "cat", "/etc/timezone");
    } catch {} // A running container can still be starting its desktop.
  }
  return { name, port, addr: endpoint(name), locked: !!pinnedProxy(name), active, ready, zone, foreign,
    folders: folderState(read(envFile(name))) };
}
export async function state() {
  let ps = [], warning = "";
  try {
    ps = await inventory();
  } catch (error) {
    warning = error.message;
  }
  const items = await Promise.all(names().map(name => describe(name, instanceStatus(ps, name))));
  const proxies = extra();
  for (const { name, addr } of items) {
    if (addr && !proxies.some(p => p.addr === addr)) proxies.push({ label: name + " 线路", addr });
  }
  return { items, proxies, warning };
}
// Opening the desktop should work without a running management page. Verify
// the local port belongs to this very project, not just any HTTP responder.
export async function verifyDesktop(name = "default", { apps = false, repair } = {}) {
  check(valid(name) && names().includes(name), "找不到安装好的桌面");
  const rows = await inventory();
  const info = instanceStatus(rows, name);
  check(!info.foreign && info.desktop, "原桌面尚未就绪");
  const { ready, port } = await describe(name, info);
  check(ready && Number.isInteger(port) && port > 0 && port <= 65535, "原桌面尚未就绪");
  const owner = pinnedProxy(name) ? "relay" : "net";
  const publisher = rows.find(([p, service, status]) =>
    p === project(name) && service === owner && status === "running");
  check(publisher && (await docker("port", publisher[4], "3000/tcp")).split("\n")
    .includes("127.0.0.1:" + port), "桌面端口与原安装不一致，已取消打开");
  if (apps) {
    const container = info.desktop[4];
    try {
      const missing = await docker("exec", "-u", "abc", container, "sh", "-ec",
        "command -v claude-desktop >/dev/null; test -x /config/.local/bin/claude || echo missing");
      if (missing === "missing" && repair) {
        repair("正在原桌面中补装 Claude Code，保留原有数据和线路");
        // An older image may not contain this helper. Run the checked-in
        // installer as the desktop user, never on the Mac or via hostrun.
        const child = run("docker", ["exec", "-i", "-u", "abc", container, "env",
          "HOME=/config", "/bin/bash", "-s"], { timeout: 1800000, maxBuffer: 4 * 1024 * 1024 });
        child.child.stdin.on("error", () => {});
        child.child.stdin.end(read("desktop/root/usr/local/bin/agentbox-install-cli"));
        await child;
      }
      await docker("exec", "-u", "abc", container, "/config/.local/bin/claude", "--version");
    } catch { throw Error("桌面已启动，Claude 桌面版或 Claude Code 尚未安装完成，请检查线路后在原目录重试安装"); }
  }
  return port;
}
export function action(data, progress = () => {}) {
  return locked(() => perform(data, progress));
}
export function install({ name, addr }, progress = () => {}) {
  return locked(async () => {
    const message = await perform({ op: "install", name, addr, wait: true }, progress);
    const port = await verifyDesktop(name, { apps: true, repair: progress });
    return { message, port };
  });
}
async function locked(task) {
  const lock = ".manager/action.lock";
  let fd;
  try {
    fd = fs.openSync(lock, "wx");
  } catch {
    throw new Error(
      "有其他任务正在运行。若上次异常退出，请先按 README 排查操作锁",
    );
  }
  try {
    fs.writeFileSync(fd, String(process.pid));
    return await task();
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}
async function manageProxy({ op, addr, label }) {
  addr = await testProxy(addr);
  const result = "HTTP 和 SOCKS5 检测通过";
  if (op === "probe") return result;
  check(typeof label === "string" && label.trim() && label.length <= 32,
    "请填写线路名称，最多 32 个字符");
  label = label.trim();
  const list = extra().filter(p => p.addr !== addr);
  check(!list.some(p => p.label === label), "该名称已被使用");
  write(db, JSON.stringify([...list, { label, addr }]));
  return result + "，已保存";
}
async function perform(data, progress) {
  let { op, name, addr } = data;
  if (op === "probe" || op === "save") return manageProxy(data);
  check(valid(name), "实例名请使用 1–20 位小写字母、数字或连字符，不能使用 all");
  check(["create", "change", "start", "stop", "install", "folders"].includes(op), "未知操作");
  const existing = names().includes(name);
  const status = instanceStatus(await inventory(), name);
  check(!status.foreign, "同名容器属于其他目录，请从原目录管理");
  const { active, present, desktop } = status;
  if (op === "stop") {
    check(existing, "找不到实例");
    await docker("compose", "-p", project(name), "--env-file", envFile(name), "stop");
    return "已停止 " + name;
  }
  if (op === "create" || (op === "install" && !existing)) {
    const reserved = name === "default" ? gateway(name) : dir(name);
    check(!existing && !present && !fs.existsSync(reserved),
      "实例已存在或有未完成的配置，请换名或检查原目录");
    if (op === "install" && !addr) {
      const saved = extra();
      check(saved.length === 1, "请提供 --proxy 混合端口，或在管理台添加并选择一条线路");
      addr = saved[0].addr;
    }
    progress("正在验证 HTTP 和 SOCKS5");
    addr = await testProxy(addr);
    const volumes = (await docker("volume", "ls", "-q")).split("\n");
    check(!volumes.includes(volume(name)), "同名数据卷已存在，请使用原安装目录");
    configure(name, addr, await portFor());
  } else {
    check(existing, "实例不存在");
    const pin = pinnedProxy(name);
    if (op === "change") {
      check(!active, "请先停止该实例再换线路");
      check(!pin, "该实例已锁定代理，不能切换线路");
      addr = await testProxy(addr);
      configure(name, addr);
      return "线路已更新，下次启动生效";
    }
    const current = endpoint(name);
    check(!pin || (pin === current && setting(name, "COMPOSE_FILE") === "compose.yaml:compose.isolated.yaml"),
      "断网保护配置与锁定线路不一致，已拒绝启动");
    if (op === "folders") {
      return changeFolders({
        data, name, file: envFile(name), project: project(name), status, pinned: pin,
        docker, write, progress,
        ready: async () => (await describe(name, instanceStatus(await inventory(), name))).ready,
      });
    }
    if (addr) check(address(addr) === current, "已有实例使用其他代理，请在管理台停机后切换");
    if (active && desktop) {
      let item = await describe(name, status);
      if (data.wait && !item.ready) {
        progress("正在等待桌面恢复");
        const until = Date.now() + (op === "install" ? 1800000 : 120000);
        while (Date.now() < until && !item.ready) {
          await sleep(1500);
          const currentStatus = instanceStatus(await inventory(), name);
          check(!currentStatus.foreign && currentStatus.active, "原桌面尚未就绪");
          item = await describe(name, currentStatus);
        }
      }
      check(item.ready, "桌面尚未就绪，请稍后重试或先停止该实例");
      return "已运行 http://127.0.0.1:" + item.port;
    }
    const dataPath = setting(name, "DATA_DIR");
    check(!dataPath || fs.statSync(dataPath, { throwIfNoEntry: false })?.isDirectory(),
      "原来的桌面数据目录不可用，请先接回存储设备，保留原数据");
    const installed = name === "default" && fs.existsSync(".manager/shortcut-installed");
    if (data.wait && (op === "start" || installed || present) && !dataPath) {
      const previous = setting(name, "DATA_VOLUME");
      check(previous && (await docker("volume", "ls", "-q")).split("\n").includes(previous),
        "未找到原来的桌面数据，已停止启动，避免创建空白桌面");
    }
    await testProxy(current);
  }
  return start(name, active, progress, op === "install");
}
async function start(name, active, progress, installing) {
  const port = desktopPort(name);
  check(Number.isInteger(port) && port > 0 && port <= 65535, "实例端口无效");
  check(active || (await free(port)), "桌面端口被占用，请检查其他服务");
  progress("正在启动 " + name + "，首次构建可能需要 10–30 分钟");
  try {
    const child = run(
      "bash",
      ["-c", '. mac/lib-instance.sh; start_instance "$1"', "manager", name],
      { env: { ...process.env, NO_BROWSER: "1", AGENTBOX_INSTALLING: installing ? "1" : "0" },
        maxBuffer: 32 * 1024 * 1024 },
    );
    child.child.stdin.end();
    child.child.stdout.on("data", (b) => {
      if (b.toString().includes("等待桌面")) progress("正在等待远程桌面就绪");
    });
    await child;
  } catch {
    throw new Error(
      "启动失败，配置已保留。请检查 Docker、镜像下载及代理，运行 bash mac/start.command " +
        name +
        " 查看详情",
    );
  }
  const item = await describe(name, instanceStatus(await inventory(), name));
  check(item.ready, "桌面尚未就绪，请检查 Docker 日志");
  return "已启动 " + name + "  http://127.0.0.1:" + port;
}
