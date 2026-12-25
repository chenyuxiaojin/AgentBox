import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";

const run = promisify(execFile);
const appName = "AgentBox Claude.app";
const info = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>AgentBox Claude</string>
  <key>CFBundleDisplayName</key><string>AgentBox Claude</string>
  <key>CFBundleIdentifier</key><string>local.agentbox.claude.launcher</string>
  <key>CFBundleExecutable</key><string>AgentBox</string>
  <key>CFBundleIconFile</key><string>AgentBox</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>2</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
`;

const fail = message => { throw Error(message); };
const existing = p => fs.lstatSync(p, { throwIfNoEntry: false });
const read = p => fs.readFileSync(p, "utf8").trimEnd();
const launcher = () => path.join(os.homedir(), "Desktop", appName);

// A Finder click can happen immediately after a reboot. Refuse remote contexts
// before waking Docker. Never switch contexts or change login items.
export async function wakeDocker() {
  const cli = async (...args) =>
    (await run("docker", args, { timeout: args[0] === "info" ? 5000 : 12000 })).stdout.trim();
  if (process.env.DOCKER_HOST && !process.env.DOCKER_HOST.startsWith("unix://"))
    fail("请使用本机 Docker Desktop");
  let endpoint;
  try { endpoint = await cli("context", "inspect", "--format", "{{.Endpoints.docker.Host}}"); }
  catch (err) {
    if (err.code === "ENOENT") fail("没有找到本机 Docker，请先完成 Docker Desktop 安装");
    fail("暂时无法确认本机 Docker 连接，请等待 Docker Desktop 就绪后再试。");
  }
  if (!endpoint.startsWith("unix://")) fail("请使用本机 Docker Desktop");
  const up = () => cli("info", "--format", "{{.ServerVersion}}").then(() => true, () => false);
  if (!(await up())) {
    console.log("正在后台启动 Docker Desktop，请稍候…");
    try { await run("open", ["-gj", "-a", "Docker"], { timeout: 12000 }); }
    catch { fail("无法启动 Docker Desktop，请检查是否已安装"); }
    const end = Date.now() + 150000;
    while (!(await up())) {
      if (Date.now() >= end)
        fail("Docker Desktop 尚未就绪，请检查是否有需要本人确认的提示");
      await sleep(1500);
    }
  }
  try { await cli("compose", "version"); }
  catch { fail("找不到 Docker Compose，请先完成 Docker Desktop 首次设置"); }
}

export async function installShortcut({ automatic = false } = {}) {
  if (process.platform !== "darwin") fail("此图标仅适用于 Mac");
  if (!fs.existsSync(".env")) fail("没有找到默认桌面，请先完成安装");
  const target = launcher(), desktop = path.dirname(target);
  const root = fs.realpathSync(".");
  const flag = ".manager/shortcut-installed";
  const previous = existing(target);
  const managedBefore = fs.existsSync(flag) || /^DESKTOP_SHORTCUT=1$/m.test(read(".env"));
  if (automatic && !previous && managedBefore) return ""; // Respect a deleted icon.
  if (!fs.existsSync(desktop)) fail("未找到 Mac 桌面，请允许安装程序访问桌面文件夹");
  const dir = path.join(target, "Contents");
  const record = path.join(dir, "Resources/AgentBoxProject");
  const executable = path.join(dir, "MacOS/AgentBox");
  if (previous) {
    const refuse = () => fail("Mac 桌面已有其他「AgentBox Claude」应用，已保留原文件。请先移开同名应用。");
    if (!previous.isDirectory()) refuse();
    for (const p of [dir, path.join(dir, "MacOS"), path.join(dir, "Resources")]) {
      if (!existing(p)?.isDirectory()) refuse();
    }
    if (existing(record)) {
      if (!existing(record).isFile() || read(record) !== root) refuse();
    } else {
      // v0.4 created an AgentBox Claude.app with an executable named GoldCage.
      // Recognize only generated launchers from an installation that recorded it.
      const legacy = existing(executable) ? executable : path.join(dir, "MacOS/GoldCage");
      const plist = path.join(dir, "Info.plist");
      if (!managedBefore || !existing(legacy)?.isFile() || !existing(plist)?.isFile() ||
        !read(plist).includes("<string>local.agentbox.claude.launcher</string>") ||
        !/^#!\/bin\/bash\n# (?:AgentBox Claude|GoldCage) 桌面图标（由 mac\/start\.command 生成）/.test(read(legacy)))
        refuse();
    }
  }
  const contents = {
    "Info.plist": Buffer.from(info),
    "MacOS/AgentBox": fs.readFileSync("mac/AgentBox"),
    "Resources/AgentBoxProject": Buffer.from(root + "\n"),
    "Resources/NodePath": Buffer.from(process.execPath + "\n"),
  };
  const icon = "Resources/AgentBox.icns";
  if (previous && existing(path.join(dir, icon))?.isFile() &&
    Object.entries(contents).every(([k, data]) => {
      const file = path.join(dir, k);
      return existing(file)?.isFile() && data.equals(fs.readFileSync(file));
    }) && (existing(executable).mode & 0o100)) return target;

  // Build away from the visible icon; install only our own files, never
  // recursively remove a pre-existing app, a symlink, or the user's Desktop.
  let staging;
  try {
    staging = fs.mkdtempSync(path.join(desktop, ".agentbox-icon-"));
    const bundle = path.join(staging, appName), tmp = path.join(bundle, "Contents");
    for (const sub of ["MacOS", "Resources"]) fs.mkdirSync(path.join(tmp, sub), { recursive: true });
    for (const [k, data] of Object.entries(contents))
      fs.writeFileSync(path.join(tmp, k), data, { mode: k === "MacOS/AgentBox" ? 0o700 : 0o600 });
    await run("/usr/bin/plutil", ["-lint", path.join(tmp, "Info.plist")]);
    await run("/usr/bin/sips", ["-s", "format", "icns",
      "desktop/root/usr/share/selkies/web/icon-512.png", "--out", path.join(tmp, icon)]);
    if (!fs.statSync(path.join(tmp, icon)).size) fail("图标转换失败");
    if (!previous) fs.renameSync(bundle, target);
    else {
      for (const k of [...Object.keys(contents), icon]) fs.renameSync(path.join(tmp, k), path.join(dir, k));
      fs.utimesSync(target, new Date(), new Date());
    }
    fs.writeFileSync(flag, "2\n", { mode: 0o600 });
    return target;
  } catch {
    fail("无法创建 AgentBox Claude 图标，请检查 Mac 桌面访问权限后重新运行安装命令");
  } finally {
    if (staging) fs.rmSync(staging, { recursive: true, force: true });
  }
}

export async function openDesktop(port, name = "default") {
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail("桌面端口无效");
  if (process.env.NO_BROWSER === "1") return;
  const { windowLink } = await import("./launch.mjs");
  const url = await windowLink("mac", name, port);
  const chrome = ["/Applications", path.join(os.homedir(), "Applications")]
    .map(base => path.join(base, "Google Chrome.app")).find(item => fs.existsSync(item));
  if (chrome) {
    try { await run("open", ["-na", chrome, "--args", "--app=" + url]); return; }
    catch {} // A default browser can also open the local desktop.
  }
  try { await run("open", [url]); }
  catch { fail("桌面已启动，浏览器打开失败，请重新双击桌面图标。"); }
}
