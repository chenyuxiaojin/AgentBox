// Run real management code in a private copy. Never contact Docker, a proxy or a user's desktop.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { once } from "node:events";

const source = fileURLToPath(new URL("../", import.meta.url));
const request = globalThis.fetch;
const root = fs.mkdtempSync(path.join(os.tmpdir(), "agentbox-test-"));
// Replacing process.env alone leaves os.homedir() pointing at the real Mac.
test.mock.method(os, "homedir", () => root);
const env = process.env;
process.env = { ...env, CODE: "204", VOLUME: "" };
test.after(() => {
  process.chdir(source);
  process.env = env;
  globalThis.fetch = request;
  fs.rmSync(root, { recursive: true, force: true });
});
for (const f of ["manager", "mac", ".env.example", "proxy/sing-box.json.example"])
  fs.cpSync(path.join(source, f), path.join(root, f), { recursive: true });
process.chdir(root);
process.env.PATH = root + ":/usr/bin:/bin:/usr/sbin:/sbin";
process.env.HOME = root;
process.env.DOCKER_HOST = "unix:///mock";
function mock(name, body) {
  fs.writeFileSync(name, "#!/bin/bash\n" + body, { mode: 0o700 });
}
mock("docker", `echo "$*" >> calls
case "$1" in
  context) echo unix:///mock ;;
  ps) cat rows ;;
  volume) echo "$VOLUME" ;;
  exec) echo Asia/Tokyo ;;
  compose) exit 0 ;;
  *) exit 1 ;;
esac`);
mock("curl", 'echo "$*" >> calls; echo -n "${CODE:-204}"');
mock("ssh", 'printf "%s\\n" "${*: -1}" | sed "s/^.*hostjob //"');
fs.writeFileSync("rows", "");
const bash = (cmd, input = "") => execFileSync("/bin/bash", ["-c", cmd], { input, encoding: "utf8" });
const read = (file) => fs.readFileSync(file, "utf8");
const { action, state } = await import(pathToFileURL(path.join(root, "manager/core.mjs")));
const name = "work";
const config = "instances/work/.env";
const row = (status, dir = fs.realpathSync(root)) =>
  fs.writeFileSync("rows", `agentbox-claude-work|desktop|${status}|${dir}|worker\n`);
globalThis.fetch = async () => ({ ok: true });

test("管理台和命令行共用线路检测、实例生命周期与保护规则", async () => {
  process.env.CODE = "403";
  await assert.rejects(action({ op: "save", label: "A", addr: "7890" }), /检测失败/);
  assert.equal(fs.existsSync(".manager/proxies.json"), false);
  process.env.CODE = "204";
  await action({ op: "save", label: "A", addr: "7890" });
  assert.match(read("calls"), /socks5h:\/\/127.0.0.1:7890/);
  assert.match(read("calls"), /http:\/\/127.0.0.1:7890/);
  await assert.rejects(action({ op: "save", label: "A", addr: "7891" }), /已被使用/);
  process.env.VOLUME = "agentbox-claude-work_config";
  await assert.rejects(action({ op: "install", name }), /数据卷/);
  assert.ok(!fs.existsSync(config));
  delete process.env.VOLUME;
  // Stub only the startup boundary. The real shell helpers are tested separately.
  fs.appendFileSync("mac/lib-instance.sh", '\nstart_instance() { echo "agentbox-claude-$1|desktop|running|$(pwd -P)|worker" > rows; }\n');
  await action({ op: "install", name });
  assert.match(read(config), /^DATA_VOLUME=agentbox-claude-work_config$/m);
  assert.match(read(config), /^SINGBOX_CONFIG=.\/instances\/work\/sing-box.json$/m);
  const fresh = read(config);
  assert.match(fresh, /^AGENTBOX_MANAGED_PIN=1$/m);
  assert.match(fresh, /^AGENTBOX_EGRESS_LOCK=127\.0\.0\.1:7890$/m);
  for (const key of ["AGENTBOX_EGRESS_LOCK", "COMPOSE_FILE", "PROXY_URL"]) {
    fs.writeFileSync(config, fresh.replace(new RegExp("^"+key+"=.*$", "m"), ""));
    await assert.rejects(action({ op:"start", name }), /断网保护/);
  }
  // An older unlocked install must retain its original proxy workflow.
  const original = fresh.replace(/^(?:AGENTBOX_MANAGED_PIN|AGENTBOX_EGRESS_LOCK|COMPOSE_FILE)=.*\n/gm, "");
  fs.writeFileSync(config, original);
  assert.match(await action({ op: "install", name }), /已运行/);
  assert.equal((await state()).items[0].zone, "Asia/Tokyo");
  for (const status of ["running", "paused", "restarting"]) {
    row(status);
    await assert.rejects(action({ op: "change", name, addr: "7891" }), /停止/);
  }
  row("running", "/");
  assert.equal((await state()).items[0].foreign, true);
  await assert.rejects(action({ op: "stop", name }), /其他目录/);
  row("running");
  await action({ op: "stop", name });
  assert.match(read("calls"), /compose -p agentbox-claude-work --env-file instances\/work\/.env stop/);
  row("exited");
  await action({ op: "change", name, addr: "7891" });
  assert.equal(read(config), original.replace(":7890", ":7891"));
  assert.equal((await state()).items[0].addr, "127.0.0.1:7891");
  const unlocked = read(config);
  fs.appendFileSync(config, "\nAGENTBOX_EGRESS_LOCK=127.0.0.1:7891\n");
  assert.equal((await state()).items[0].locked, true);
  await assert.rejects(action({ op: "start", name }), /断网保护/);
  fs.appendFileSync(config, "COMPOSE_FILE=compose.yaml:compose.isolated.yaml\n");
  const locked = read(config);
  await assert.rejects(action({ op: "change", name, addr: "7890" }), /锁定代理/);
  assert.equal(read(config), locked);
  assert.equal((await state()).items[0].addr, "127.0.0.1:7891");
  fs.writeFileSync(config, locked.replace("LOCK=127.0.0.1:7891", "LOCK=127.0.0.1:7890"));
  await assert.rejects(action({ op: "start", name }), /断网保护/);
  fs.writeFileSync(config, unlocked);
  fs.writeFileSync(".manager/action.lock", "busy");
  await assert.rejects(action({ op: "start", name }), /操作锁/);
  assert.equal(read(".manager/action.lock"), "busy");
  fs.unlinkSync(".manager/action.lock");
});

test("文件夹只接受三个选项，保护自定义目录，拒绝扩大到用户主目录", async () => {
  const { planFolders, folderState } = await import(pathToFileURL(path.join(root, "manager/folders.mjs")));
  const original = read(config);
  for (const dir of ["Desktop", "Downloads", "项目"]) fs.mkdirSync(dir);
  assert.deepEqual(folderState(original).selected, []);
  const protectedEnv = original + "\nCOMPOSE_PROFILES=hostrun\n";
  const all = planFolders(protectedEnv, ["projects", "desktop", "downloads"]);
  assert.deepEqual(folderState(all.next).selected, ["desktop", "downloads", "projects"]);
  assert.equal(folderState(all.next).hostrun, true);
  assert.equal(planFolders(all.next, []).next, protectedEnv);
  const single = planFolders(all.next, ["projects"]);
  assert.deepEqual(folderState(single.next).selected, ["projects"]);
  assert.doesNotMatch(single.next, /^(DESKTOP_DIR|DOWNLOADS_DIR)=/m);
  for (const folders of [null, "../", ["desktop", "desktop"], ["/"], ["Desktop"], ["~/.ssh"], ["projects", {}]]) {
    assert.throws(() => planFolders(original, folders), /列表/);
  }
  assert.throws(() => planFolders(original + "\nCODE_DIR=/custom\n", []), /自定义/);
  fs.rmdirSync("Downloads");
  fs.symlinkSync(root, "Downloads");
  assert.throws(() => planFolders(original, ["downloads"]), /符号链接/);
  assert.deepEqual(folderState(original).available, ["desktop", "projects"]);
  fs.unlinkSync("Downloads");
  row("running", "/");
  await assert.rejects(action({ op: "folders", name, folders: [] }), /其他目录/);
  row("exited");
  await assert.rejects(action({ op: "folders", name, folders: ["projects"] }), /Docker 配置/);
  assert.equal(read(config), original, "Compose 校验失败时原配置保持不变");
});

test("Mac 双击入口保留配置继承、独立数据卷及代理失败后手动继续", () => {
  fs.copyFileSync(".env.example", ".env");
  fs.appendFileSync(".env", "\nCUSTOM=keep\n");
  fs.appendFileSync(".env", "DESKTOP_DIR=/x\nDOWNLOADS_DIR=/y\nCODE_DIR=/z\nSKILLS_DIR=/skills\n" +
    "AGENTBOX_MAC_FOLDERS=desktop,downloads,projects\nAGENTBOX_INSTALL_MASK=/workspace/code/app\nCOMPOSE_PROFILES=hostrun\n");
  fs.appendFileSync(".env", "AGENTBOX_EGRESS_LOCK=127.0.0.1:7891\nCOMPOSE_FILE=compose.yaml:compose.isolated.yaml\n");
  process.env.CODE = "503";
  bash('. mac/lib-instance.sh; new_instance spare', '7893\ny\n');
  const data = read("instances/spare/.env");
  assert.match(data, /^CUSTOM=keep$/m);
  assert.doesNotMatch(data, /^(AGENTBOX_EGRESS_LOCK|COMPOSE_FILE)=/m);
  assert.doesNotMatch(data, /^(DESKTOP_DIR|DOWNLOADS_DIR|CODE_DIR|SKILLS_DIR|AGENTBOX_MAC_FOLDERS|AGENTBOX_INSTALL_MASK|COMPOSE_PROFILES)=/m);
  assert.match(data, /^DATA_VOLUME=agentbox-claude-spare_config$/m);
  assert.match(data, /^PROXY_URL=http:\/\/host.docker.internal:7893$/m);
  assert.notEqual(data.match(/^DESKTOP_PORT=(.*)$/m)[1], "13100");
});

test("Hostrun 路径、空格、任务名和超时参数", () => {
  const hostrun = path.join(source, "desktop/root/usr/local/bin/hostrun");
  process.env.HOSTRUN_CONF = path.join(root, "host.conf");
  fs.writeFileSync("host.conf", 'HOST_HOME=/Users/demo\nSHARE_ROOT=/shared\nSHARE_MAPS=("/extra=/Volumes/My Drive")\n');
  const run = (...args) => execFileSync("/bin/bash", [hostrun, ...args], { encoding: "utf8", stdio: ["ignore","pipe","pipe"] });
  assert.equal(run("--path", "/shared", "/extra/a b"), "/Users/demo\n/Volumes/My Drive/a b\n");
  for (const op of ["wait", "attach"]) assert.equal(run("--" + op, "job", "-T", "42"), op + " job 42\n");
  assert.throws(() => run("--wait", "bad name"));
  assert.throws(() => run("--path", "/extra2"));
  const shared = path.join(root, "shared folder");
  fs.mkdirSync(path.join(shared, "demo"), { recursive: true });
  fs.writeFileSync(path.join(shared, "demo/SKILL.md"), "test");
  process.env.TEST_SHARE = shared;
  fs.appendFileSync("host.conf", 'SHARE_ROOT=""\nSHARE_MAPS+=("$TEST_SHARE=/Users/demo/.agents/skills")\n');
  run("--link-skill", "demo");
  assert.equal(fs.readlinkSync(".claude/skills/demo"), shared + "/demo");
});

test("CLI 参数解析、管理台授权和请求限制", async (t) => {
  process.env.CODE = "204";
  const cli = (...args) => execFileSync(process.execPath, ["manager/app.mjs", ...args],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.match(cli("probe", "--proxy", "7890"), /检测通过/);
  assert.throws(() => cli("install", "--name", "--proxy", "7890"), /用法/);
  const server = spawn(process.execPath, ["manager/app.mjs", "serve"], { stdio: "ignore" });
  t.after(async () => {
    if (server.exitCode !== null || server.signalCode) return;
    const closed = once(server, "close");
    server.kill();
    await closed;
  });
  const file = ".manager/session.json";
  for (let i = 0; i < 100 && !fs.existsSync(file); i++) await wait(50);
  const { port, key } = JSON.parse(read(file));
  const origin = "http://127.0.0.1:" + port;
  const headers = { origin, authorization: "Bearer " + key, "content-type": "application/json" };
  const post = async (url, override = {}, body = "{}") => (await request(origin + url, {
    method: "POST", headers: { ...headers, ...override }, body, signal: AbortSignal.timeout(3000),
  })).status;
  assert.equal(await post("/state", { authorization: "" }), 403);
  assert.equal(await post("/state", { origin: "https://example.org" }), 403);
  assert.equal(await post("/state"), 200);
  assert.equal(await post("/action", {}, "x".repeat(2049)), 413);
  assert.equal(await post("/action", {}, "{"), 400);
  assert.equal(await post("/action", {}, JSON.stringify({ op: "probe", addr: "7890" })), 202);
});
