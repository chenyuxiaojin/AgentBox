import fs from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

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
const owned = (row) => {
  try {
    return fs.realpathSync(row[3]) === fs.realpathSync(process.cwd());
  } catch {
    return false;
  }
};
const valid = (n) =>
  typeof n === "string" && /^[a-z0-9][a-z0-9-]{0,19}$/.test(n) && n !== "all";
const vars = (n) =>
  Object.fromEntries(
    read(envFile(n))
      .split("\n")
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.split("=")[0], l.slice(l.indexOf("=") + 1)]),
  );
const names = () =>
  [
    "default",
    ...(fs.existsSync("instances")
      ? fs.readdirSync("instances").filter((n) => n !== "default" && valid(n))
      : []),
  ].filter((n) => fs.existsSync(envFile(n)));
const endpoint = (n) => {
  try {
    const p = json(gateway(n)).outbounds.find(
      (x) => x.tag === "upstream-proxy",
    );
    return (
      (p.server === "host.docker.internal" ? "127.0.0.1" : p.server) +
      ":" +
      p.server_port
    );
  } catch {
    return "";
  }
};
export function address(raw) {
  let s = String(raw ?? "")
    .trim()
    .replace(/^localhost:/, "127.0.0.1:");
  if (/^\d+$/.test(s)) s = "127.0.0.1:" + s;
  const m = s.match(/^((?:\d{1,3}\.){3}\d{1,3}):(\d{1,5})$/);
  check(
    m &&
      m[1]
        .split(".")
        .every((x) => Number(x) < 256 && String(Number(x)) === x) &&
      /^(127\.0\.0\.1$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(m[1]) &&
      +m[2] > 0 &&
      +m[2] <= 65535,
    "请填写本机混合端口或局域网 IPv4:端口",
  );
  return m[1] + ":" + Number(m[2]);
}
export async function testProxy(raw) {
  const addr = address(raw);
  await Promise.all(
    ["http", "socks5h"].map(async (protocol) => {
      try {
        const { stdout } = await run("curl", [
          "-q",
          "--silent",
          "--fail",
          "--max-time",
          "10",
          "--noproxy",
          "",
          "--proxy",
          protocol + "://" + addr,
          "-o",
          "/dev/null",
          "-w",
          "%{http_code}",
          "https://www.gstatic.com/generate_204",
        ]);
        check(stdout === "204", "status");
      } catch {
        throw new Error(
          (protocol === "http" ? "HTTP" : "SOCKS5") +
            " 检测失败，请确认代理已开启且使用混合端口，能访问 gstatic.com",
        );
      }
    }),
  );
  return addr;
}
const docker = async (...args) =>
  (
    await run("docker", args, {
      timeout: args[0] === "compose" ? 65000 : 12000,
    })
  ).stdout.trim();
async function inventory() {
  try {
    check(
      !process.env.DOCKER_HOST || process.env.DOCKER_HOST.startsWith("unix://"),
      "请使用本机 Docker",
    );
    check(
      (
        await docker(
          "context",
          "inspect",
          "--format",
          "{{.Endpoints.docker.Host}}",
        )
      ).startsWith("unix://"),
      "请切换到本机 Docker Desktop",
    );
    const ps = await docker(
      "ps",
      "-a",
      "--filter",
      "label=com.docker.compose.project",
      "--format",
      '{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.service"}}|{{.State}}|{{.Label "com.docker.compose.project.working_dir"}}|{{.Names}}',
    );
    return ps.split("\n").map((line) => line.split("|"));
  } catch {
    throw new Error("请先启动本机 Docker Desktop，并检查当前 Docker 上下文");
  }
}
const free = (port) =>
  new Promise((resolve) => {
    const s = createServer().once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
async function portFor() {
  const used = names().map((n) => Number(vars(n).DESKTOP_PORT));
  for (let p = 13100; p < 14100; p++)
    if (!used.includes(p) && (await free(p))) return p;
  throw new Error("没有可用的桌面端口");
}
function configure(n, addr, port) {
  const fresh = !fs.existsSync(envFile(n));
  const [ip, p] = addr.split(":");
  const host = ip === "127.0.0.1" ? "host.docker.internal" : ip;
  const config = json(
    fresh || !fs.existsSync(gateway(n))
      ? "proxy/sing-box.json.example"
      : gateway(n),
  );
  const out = config.outbounds.find((x) => x.tag === "upstream-proxy");
  check(
    out.type === "socks" && !out.username && !out.password,
    "自定义代理请手动维护",
  );
  Object.assign(out, { server: host, server_port: +p });
  let env = read(fresh ? ".env.example" : envFile(n));
  const set = (k, v) => {
    const re = new RegExp("^" + k + "=.*$", "m");
    env = re.test(env)
      ? env.replace(re, k + "=" + v)
      : env + "\n" + k + "=" + v + "\n";
  };
  set("PROXY_URL", "http://" + host + ":" + p);
  if (fresh) {
    fs.mkdirSync(dir(n), { recursive: true });
    set("BOX_HOSTNAME", "desktop-" + randomBytes(5).toString("hex"));
    set("DESKTOP_PORT", port);
    if (n !== "default") {
      set("DATA_VOLUME", project(n) + "_config");
      set("SINGBOX_CONFIG", "./" + gateway(n));
    }
  }
  write(gateway(n), JSON.stringify(config, null, 2) + "\n");
  write(envFile(n), env);
}
function proxies() {
  const list = extra();
  for (const n of names()) {
    const addr = endpoint(n);
    if (addr && !list.some((p) => p.addr === addr))
      list.push({ label: n + " 线路", addr });
  }
  return list;
}
export async function state() {
  let ps = [],
    warning = "";
  try {
    ps = await inventory();
  } catch (e) {
    warning = e.message;
  }
  const items = await Promise.all(
    names().map(async (name) => {
      const rows = ps.filter((r) => r[0] === project(name));
      const foreign = rows.some((r) => !owned(r));
      const desktop = rows.find(
        (r) => r[1] === "desktop" && r[2] === "running",
      );
      const active = rows.some((r) =>
        ["running", "restarting", "paused"].includes(r[2]),
      );
      const port = Number(vars(name).DESKTOP_PORT);
      let ready = false,
        zone = "";
      if (desktop && !foreign) {
        try {
          const res = await fetch("http://127.0.0.1:" + port, {
            method: "HEAD",
            redirect: "manual",
            signal: AbortSignal.timeout(1500),
          });
          ready = res.ok;
          zone = await docker("exec", desktop[4], "cat", "/etc/timezone");
        } catch {}
      }
      return { name, port, addr: endpoint(name), active, ready, zone, foreign };
    }),
  );
  return { items, proxies: proxies(), warning };
}
export async function action(data, progress = () => {}) {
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
    return await perform(data, progress);
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}
async function perform({ op, name, addr, label }, progress) {
  if (op === "probe" || op === "save") {
    addr = await testProxy(addr);
    if (op === "save") {
      check(
        typeof label === "string" && label.trim() && label.length <= 32,
        "请填写线路名称，最多 32 个字符",
      );
      const list = extra().filter((p) => p.addr !== addr);
      check(!list.some((p) => p.label === label.trim()), "该名称已被使用");
      write(db, JSON.stringify([...list, { label: label.trim(), addr }]));
    }
    return "HTTP 和 SOCKS5 检测通过" + (op === "save" ? "，已保存" : "");
  }
  check(
    valid(name),
    "实例名请使用 1–20 位小写字母、数字或连字符，不能使用 all",
  );
  check(
    ["create", "change", "start", "stop", "install"].includes(op),
    "未知操作",
  );
  const existing = names().includes(name);
  const rows = (await inventory()).filter((r) => r[0] === project(name));
  check(rows.every(owned), "同名容器属于其他目录，请从原目录管理");
  const active = rows.some((r) =>
    ["running", "restarting", "paused"].includes(r[2]),
  );
  if (op === "stop") {
    check(existing, "找不到实例");
    await docker(
      "compose",
      "-p",
      project(name),
      "--env-file",
      envFile(name),
      "stop",
    );
    return "已停止 " + name;
  }
  if (op === "create" || (op === "install" && !existing)) {
    check(
      !existing &&
        !rows.length &&
        (name === "default"
          ? !fs.existsSync(gateway(name))
          : !fs.existsSync(dir(name))),
      "实例已存在或有未完成的配置，请换名或检查原目录",
    );
    if (op === "install" && !addr) {
      const saved = extra();
      check(saved.length === 1, "请提供 --proxy 混合端口，或在管理台添加并选择一条线路");
      addr = saved[0].addr;
    }
    progress("正在验证 HTTP 和 SOCKS5");
    addr = await testProxy(addr);
    const volume =
      name === "default"
        ? "agentbox_claude_default"
        : project(name) + "_config";
    check(
      !(await docker("volume", "ls", "-q")).split("\n").includes(volume),
      "同名数据卷已存在，请使用原安装目录",
    );
    configure(name, addr, await portFor());
  } else {
    check(existing, "实例不存在");
    if (op === "change") {
      check(!active, "请先停止该实例再换线路");
      addr = await testProxy(addr);
      configure(name, addr);
      return "线路已更新，下次启动生效";
    }
    if (addr)
      check(
        address(addr) === endpoint(name),
        "已有实例使用其他代理，请在管理台停机后切换",
      );
    if (active && rows.some((r) => r[1] === "desktop" && r[2] === "running")) {
      const item = (await state()).items.find((i) => i.name === name);
      check(item.ready, "桌面尚未就绪，请稍后重试或先停止该实例");
      return "已运行 http://127.0.0.1:" + item.port;
    }
    await testProxy(endpoint(name));
  }
  const port = Number(vars(name).DESKTOP_PORT);
  check(Number.isInteger(port) && port > 0 && port <= 65535, "实例端口无效");
  check(active || (await free(port)), "桌面端口被占用，请检查其他服务");
  progress("正在启动 " + name + "，首次构建可能需要 10–30 分钟");
  try {
    const child = run(
      "bash",
      ["-c", '. mac/lib-instance.sh; start_instance "$1"', "manager", name],
      { env: { ...process.env, NO_BROWSER: "1" }, maxBuffer: 32 * 1024 * 1024 },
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
  check(
    (await state()).items.some((i) => i.name === name && i.ready),
    "桌面尚未就绪，请检查 Docker 日志",
  );
  return "已启动 " + name + "  http://127.0.0.1:" + port;
}
