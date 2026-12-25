// Exercise the CLI, real macOS icon creation, and a simulated Docker Desktop.
// All home directories, process records and browser launches stay in the fixture.
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const source = fileURLToPath(new URL("../", import.meta.url));
const mac = { skip: process.platform !== "darwin" };
function fixture(t) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "agentbox-launch-")));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const home = path.join(tmp, "Mac User"), cwd = path.join(tmp, "应用 安装");
  const app = path.join(home, "Desktop/AgentBox Claude.app");
  const put = (file, data) => fs.writeFileSync(path.resolve(cwd, file), data, { mode: 0o700 });
  const read = file => fs.readFileSync(path.resolve(cwd, file), "utf8");
  for (const sub of ["Desktop", "Applications/Docker.app", "tools"])
    fs.mkdirSync(path.join(home, sub), { recursive: true });
  for (const f of ["manager", "mac", ".env.example", "proxy/sing-box.json.example",
    "desktop/root/usr/share/selkies/web/icon-512.png", "desktop/root/usr/local/bin/agentbox-install-cli"])
    fs.cpSync(path.join(source, f), path.join(cwd, f), { recursive: true });
  put("mock.mjs", 'globalThis.fetch = async () => ({ ok: true });\n');
  // Exercise the browser handoff separately from worker/network tests.
  put("manager/launch.mjs", 'export async function windowLink(kind,name,port){ if (kind!=="mac" || name!=="default") throw Error(); return "http://127.0.0.1:"+port+"/" }');
  for (const f of ["events", "rows", "volume"]) put(f, "");
  const tool = (name, body) => put(path.join(home, "tools", name), "#!/bin/bash\nset -eu\n" + body);
  tool("docker", [
    'echo "docker $*" >> events',
    'case "$1" in',
    'context) echo unix:///mock ;;',
    'info) test -f running ;;',
    'compose) test "$2" = version ;;',
    'ps) cat rows ;;',
    'volume) cat volume ;;',
    'port) if [ -e wrong-port ]; then echo 127.0.0.1:2; else echo "127.0.0.1:$(sed -n s/^DESKTOP_PORT=//p .env)"; fi ;;',
    'exec) if [ "$2" = -i ]; then cat > repair; touch repaired',
    '      elif [ "$2" != -u ]; then echo Asia/Tokyo',
    '      elif [ -e no-apps ]; then exit 1',
    '      elif [ -e no-cli ] && [ ! -e repaired ]; then echo missing; fi ;;',
    '*) exit 1 ;;',
    'esac',
  ].join("\n"));
  tool("curl", 'echo "probe" >> events\necho -n 204');
  tool("open", 'echo "open $*" >> events\nif [ "${3:-}" = Docker ]; then touch running; fi');
  tool("brew", 'echo "unexpected brew" >> events\nexit 1');
  put("mac/lib-instance.sh", [
    'start_instance() {',
    '  echo started >> events',
    '  echo agentbox_claude_default > volume',
    '  echo "agentbox-claude|desktop|running|$PWD|desktop" > rows',
    '  echo "agentbox-claude|relay|running|$PWD|gateway" >> rows',
    '}',
  ].join("\n"));
  const env = {
    PATH: path.join(home, "tools") + ":" + path.dirname(process.execPath) + ":/usr/bin:/bin",
    HOME: home, DOCKER_HOST: "unix:///mock",
    NODE_OPTIONS: "--import=" + pathToFileURL(path.join(cwd, "mock.mjs")).href,
  };
  const call = (args, ok = true, vars = {}) => {
    const [program, ...rest] = args[0] === "install"
      ? ["/bin/bash", "mac/install.sh", ...args.slice(1)]
      : [process.execPath, "manager/app.mjs", ...args];
    const result = spawnSync(program, rest, { cwd, env: { ...env, ...vars }, encoding: "utf8", timeout: 15000 });
    if (result.error) throw result.error;
    assert.equal(result.status, ok ? 0 : 1, result.stdout + result.stderr);
    return result.stdout + result.stderr;
  };
  return { tmp, home, cwd, app, read, put, call };
}

test("首次安装唤起 Docker，生成 Finder 图标，打开桌面并复用现有数据", mac, t => {
  const { cwd, home, app, read, put, call } = fixture(t);
  const out = call(["install", "--proxy", "7890"]);
  assert.match(out, /安装完成/);
  const events = read("events"), config = read(".env");
  const port = config.match(/^DESKTOP_PORT=(\d+)$/m)[1];
  assert.match(events, /open -gj -a Docker/);
  assert.equal(events.match(/^probe$/gm)?.length, 2);
  assert.match(events, /docker exec -u abc desktop/);
  assert.match(config, /^AGENTBOX_EGRESS_LOCK=127\.0\.0\.1:7890$/m);
  assert.match(config, /^COMPOSE_FILE=compose.yaml:compose.isolated.yaml$/m);
  assert.ok(events.trimEnd().endsWith("http://127.0.0.1:" + port + "/"));
  assert.doesNotMatch(events, /#|unexpected brew/);
  assert.doesNotMatch(config, /^(COMPOSE_PROFILES|DESKTOP_DIR|DOWNLOADS_DIR|CODE_DIR)=.+/m);
  const bundle = path.join(app, "Contents");
  const exe = path.join(bundle, "MacOS/AgentBox");
  assert.equal(read(exe), read("mac/AgentBox"));
  assert.ok(fs.statSync(exe).mode & 0o100);
  assert.equal(read(path.join(bundle, "Resources/AgentBoxProject")).trim(), cwd);
  assert.equal(read(path.join(bundle, "Resources/NodePath")).trim(), process.execPath);
  assert.equal(read(path.join(bundle, "Resources/AgentBox.icns")).slice(0, 4), "icns");
  execFileSync("/usr/bin/plutil", ["-lint", path.join(bundle, "Info.plist")]);
  assert.doesNotMatch(read(exe), /7890|PROXY_URL|sing-box\.json|session\.json/);
  const inode = fs.statSync(exe).ino;
  put("events", "");
  call(["install"]);
  assert.equal(read(".env"), config);
  assert.equal(fs.statSync(exe).ino, inode);
  assert.doesNotMatch(read("events"), /started|probe|open -gj/);
  assert.deepEqual(fs.readdirSync(path.join(home, "Desktop")), ["AgentBox Claude.app"]);

  // The saved port may have changed since the app was created.
  const newPort = Number(port) + 1;
  put(".env", config.replace("DESKTOP_PORT=" + port, "DESKTOP_PORT=" + newPort));
  call(["desktop"]);
  assert.ok(read("events").trimEnd().endsWith("http://127.0.0.1:" + newPort + "/"));
  put(".env", config);
  put("rows", "");
  call(["desktop"]);
  assert.match(read("events"), /started/);
  put("rows", "");
  put("volume", "");
  assert.match(call(["desktop"], false), /原来的桌面数据/);
  assert.match(call(["install"], false), /原来的桌面数据/);
  put("rows", "agentbox-claude|desktop|running|/another/project|other");
  assert.match(call(["desktop"], false), /其他目录/);
  assert.equal(read("events").match(/^started$/gm)?.length, 1);
});

test("本机端口不属于原网关时拒绝打开，不会误连到其他页面", mac, t => {
  const { app, read, put, call } = fixture(t);
  put("wrong-port", "");
  assert.match(call(["install", "--proxy", "7890"], false), /端口与原安装不一致/);
  assert.ok(!fs.existsSync(app));
  assert.doesNotMatch(read("events"), /http:\/\/127\.0\.0\.1:/);
});

test("首次安装拒绝远程 Docker、错误代理和缺失应用，失败时不生成图标", mac, t => {
  const { app, cwd, read, put, call } = fixture(t);
  assert.match(call(["install"], false, { DOCKER_HOST: "tcp://example.org:2375" }), /本机 Docker/);
  assert.match(call(["install", "--proxy", "https://example.org/"], false), /混合端口/);
  assert.ok(!fs.existsSync(path.join(cwd, ".env")));
  put("no-apps", "");
  assert.match(call(["install", "--proxy", "7890"], false), /尚未安装完成/);
  assert.ok(!fs.existsSync(app));
  assert.doesNotMatch(read("events"), /http:\/\/127\.0\.0\.1:/);
});

test("图标修复尊重删除操作，不替换同名文件和其他安装的应用", mac, t => {
  const { app, home, read, put, call } = fixture(t);
  put(".env", "DESKTOP_SHORTCUT=1\n");
  call(["shortcut", "--if-needed"]);
  assert.equal(fs.existsSync(app), false);
  call(["shortcut"]);
  const original = path.join(home, "saved.app");
  fs.renameSync(app, original);
  fs.symlinkSync(original, app);
  assert.match(call(["shortcut"], false), /保留原文件/);
  assert.ok(fs.lstatSync(app).isSymbolicLink());
  fs.unlinkSync(app);
  put(app, "unrelated");
  assert.match(call(["shortcut"], false), /保留原文件/);
  assert.equal(read(app), "unrelated");
  fs.unlinkSync(app);
  fs.renameSync(original, app);
  const record = path.join(app, "Contents/Resources/AgentBoxProject");
  put(record, "/different/installation");
  assert.match(call(["shortcut"], false), /保留原文件/);
  assert.equal(read(record), "/different/installation");
});

test("仅安装时在原容器补装缺失的 Claude Code，日常双击不重复安装", mac, t => {
  const { put, read, call } = fixture(t);
  put("no-cli", "");
  assert.match(call(["install", "--proxy", "7890"]), /补装 Claude Code/);
  assert.equal(read("repair"), read("desktop/root/usr/local/bin/agentbox-install-cli"));
  assert.match(read("events"), /exec -i -u abc desktop env HOME=\/config \/bin\/bash -s/);
  call(["install"]);
  call(["desktop"]);
  assert.equal(read("events").match(/exec -i/g)?.length, 1);
  assert.equal(read("events").match(/^started$/gm)?.length, 1);
});

test("识别公开旧版生成的 GoldCage 启动器，保留用户在应用内的其他文件", mac, t => {
  const { cwd, app, put, read, call } = fixture(t);
  put(".env", "DESKTOP_SHORTCUT=1\n");
  const contents = path.join(app, "Contents");
  for (const sub of ["MacOS", "Resources"]) fs.mkdirSync(path.join(contents, sub), { recursive: true });
  put(path.join(contents, "MacOS/GoldCage"), "#!/bin/bash\n# GoldCage 桌面图标（由 mac/start.command 生成）：直接用独立窗口打开 GoldCage 桌面\n");
  put(path.join(contents, "Resources/other.txt"), "preserve");
  const plist = path.join(contents, "Info.plist");
  put(plist, "<string>another.app</string>");
  assert.match(call(["shortcut"], false), /保留原文件/);
  put(plist, "<string>local.agentbox.claude.launcher</string>");
  call(["shortcut"]);
  assert.equal(read(path.join(contents, "Resources/other.txt")), "preserve");
  assert.equal(read(path.join(contents, "Resources/AgentBoxProject")).trim(), cwd);
  assert.equal(read(path.join(contents, "MacOS/AgentBox")), read("mac/AgentBox"));
});
