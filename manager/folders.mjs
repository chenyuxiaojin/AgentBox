// A desktop may share these three Mac folders. The API accepts IDs only.
// No user-supplied paths, shell commands or Docker options enter this module.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const presets = [
  ["desktop", "Desktop", "DESKTOP_DIR", "/workspace/Desktop", "桌面"],
  ["downloads", "Downloads", "DOWNLOADS_DIR", "/workspace/Downloads", "下载"],
  ["projects", "项目", "CODE_DIR", "/workspace/code", "项目"],
];
const flag = "AGENTBOX_MAC_FOLDERS";
const mask = "AGENTBOX_INSTALL_MASK";
const keys = [flag, mask, ...presets.map(p => p[2])];
const assert = (ok, message) => { if (!ok) throw Error(message); };
const get = (env, k) => env.split("\n").findLast(line => line.startsWith(k + "="))
  ?.slice(k.length + 1).trim() || "";
const safePath = p => path.isAbsolute(p) && !/[\r\n:$#"'\\,]/.test(p);

function definitions() {
  return presets.map(([id, dirname, key, dest, label]) => {
    const source = path.join(os.homedir(), dirname);
    let available = false;
    try {
      // A symlink to the home directory (or elsewhere) must not expand the grant.
      available = safePath(source) && fs.lstatSync(source).isDirectory();
    } catch {}
    return { id, key, dest, source, available, label };
  });
}

export function folderState(env) {
  const defs = definitions();
  const selected = get(env, flag).split(",").filter(Boolean);
  const custom = selected.some(id => !defs.some(f => f.id === id)) ||
    defs.some(f => get(env, f.key) !== (selected.includes(f.id) ? f.source : "")) ||
    keys.some(k => env.split("\n").filter(line => line.startsWith(k + "=")).length > 1);
  return {
    selected, custom,
    available: defs.filter(f => f.available).map(f => f.id),
    hostrun: get(env, "COMPOSE_PROFILES").split(",").includes("hostrun"),
    protected: !!get(env, mask),
  };
}

export function planFolders(env, folders) {
  const defs = definitions();
  assert(Array.isArray(folders) && folders.length <= defs.length &&
    new Set(folders).size === folders.length && folders.every(id => defs.some(f => f.id === id)),
    "请从列表中选择 Mac 文件夹");
  assert(!folderState(env).custom, "当前桌面有自定义共享路径，已保留原配置");
  const selected = defs.filter(f => folders.includes(f.id));
  const values = new Map();
  if (selected.length) values.set(flag, selected.map(f => f.id).join(","));
  for (const f of selected) {
    assert(f.available, "找不到 Mac 上的「" + f.label + "」目录，请检查它是否存在且不是替身或符号链接");
    try {
      fs.accessSync(f.source, fs.constants.R_OK | fs.constants.W_OK | fs.constants.X_OK);
    } catch { throw Error("Mac 未允许访问「" + f.label + "」，请检查文件夹权限"); }
    values.set(f.key, f.source);
    // Do not expose this installation's private manager/session files through
    // a user-selected parent (for instance, a project kept inside ~/项目).
    const relative = path.relative(fs.realpathSync(f.source), fs.realpathSync("."));
    assert(relative, "AgentBox 安装在该文件夹根目录，请先把程序放入单独的子目录");
    if (!relative.startsWith("../") && relative !== "..") {
      const hidden = path.posix.join(f.dest, relative);
      assert(safePath(hidden), "请检查 AgentBox 安装目录名是否包含特殊字符");
      values.set(mask, hidden);
    }
  }
  const contents = env.replace(new RegExp("^(" + keys.join("|") + ")=[^\\n]*(?:\\n|$)", "gm"), "");
  const next = contents + (contents.endsWith("\n") ? "" : "\n") +
    [...values].map(([k, v]) => k + "=" + v + "\n").join("");
  return { next, selected, defs, hidden: values.get(mask), ids: values.get(flag) || "" };
}

const mountAt = (list, dest) => list.find(m => (m.Destination || m.target) === dest);
// Docker Desktop may keep /host_mnt on just one of several bind mounts.
// Accept exactly the configured path or that path with the VM prefix.
const matchesBind = (actual, source) => actual === source || actual === "/host_mnt" + source;
function correctFolders(mounts, plan) {
  return plan.defs.every(f => {
    const mount = mountAt(mounts, f.dest);
    if (!mount) return false;
    if (!plan.selected.includes(f)) return (mount.Type || mount.type) === "volume";
    return (mount.Type || mount.type) === "bind" &&
      (mount.Type ? matchesBind(mount.Source, f.source) : mount.source === f.source) &&
      mount.RW !== false && !mount.read_only;
  });
}

export async function changeFolders({ data, name, file, project, pinned, status, docker, write, progress, ready }) {
  assert(!status.active || status.desktop, "请等桌面就绪后再调整共享");
  const old = fs.readFileSync(file, "utf8");
  const plan = planFolders(old, data.folders);
  const dc = (...args) => docker("compose", "-p", project, "--env-file", file, ...args);
  const mounts = async id => JSON.parse(await docker("inspect", "-f", "{{json .Mounts}}", id));
  const running = !!status.desktop;
  const previous = running ? mountAt(await mounts(status.desktop[4]), "/config") : null;
  if (running) assert(previous && await ready(), "请等桌面就绪后再调整共享");
  let applied = false;
  const restart = async expected => {
    // The gateway, hostrun, other desktops and the persistent /config volume
    // are deliberately left in place. Compose replaces only this desktop.
    await dc("up", "-d", "--no-build", "--pull", "never", "--no-deps", "desktop");
    const id = await dc("ps", "-q", "--status", "running", "desktop");
    assert(id, "桌面没有启动");
    const actual = await mounts(id);
    const home = mountAt(actual, "/config");
    assert(home && home.Type === previous.Type && (home.Type === "volume"
      ? previous.Name === home.Name
      : matchesBind(home.Source, previous.Source) || matchesBind(previous.Source, home.Source)), "桌面数据卷发生变化");
    assert(correctFolders(actual, expected), "共享位置与实际挂载不一致");
    const until = Date.now() + 120000;
    do {
      try {
        const marker = await docker("exec", id, "cat", "/tmp/.agentbox-mac-folders");
        if (marker === expected.ids && await ready()) return;
      } catch {} // Desktop init may still be preparing the user's bookmarks.
      await delay(1400);
    } while (Date.now() < until);
    throw Error("等待桌面启动超时");
  };
  // A project .env is private. Never pass its contents to the browser.
  progress("正在检查 Mac 文件夹和桌面数据");
  const previousPlan = { defs: plan.defs, selected: plan.defs.filter(f =>
    folderState(old).selected.includes(f.id)), ids: get(old, flag) };
  try {
    write(file, plan.next);
    const cfg = JSON.parse(await dc("config", "--format", "json"));
    const desktop = cfg.services.desktop;
    const home = mountAt(desktop.volumes, "/config");
    assert(cfg.name === project && correctFolders(desktop.volumes, plan) &&
      (desktop.environment[flag] || "") === plan.ids &&
      (!plan.hidden || desktop.tmpfs?.some(v => v.startsWith(plan.hidden + ":ro,"))),
      "共享配置与桌面不一致，请检查自定义挂载");
    if (pinned) assert(desktop.network_mode === "service:local" &&
      cfg.services.local?.network_mode === "none" && cfg.services.net?.network_mode === "service:local" &&
      cfg.services.relay?.environment?.TARGET === pinned, "断网保护配置不一致，已取消变更");
    if (running) {
      assert(home && (home.type === "volume" ? cfg.volumes[home.source]?.name === previous.Name :
        home.type === "bind" && matchesBind(previous.Source, home.source)), "账户数据位置不一致，已取消变更");
      if (plan.selected.length) {
        // Check Docker Desktop's sharing permissions before touching a live desktop.
        // No account volume, networking or file writes in this short-lived check.
        try {
          await docker("run", "--rm", "--pull=never", "--network=none", "--cap-drop=ALL",
            "--read-only", "--user=1000:1000", "--entrypoint=/bin/sh",
            ...plan.selected.flatMap(f => ["--mount", "type=bind,source=" + f.source + ",target=" + f.dest]),
            desktop.image, "-ec", 'for d do test -r "$d" && test -x "$d" && test -w "$d" || exit 1; done',
            "check", ...plan.selected.map(f => f.dest));
        } catch { throw Error("Docker 无法读写所选目录，请在 Mac 上允许 Docker Desktop 访问这些文件夹"); }
      }
      progress("正在重启「" + name + "」桌面，保存的文件和登录数据会保留");
      applied = true;
      await restart(plan);
    }
    return (plan.ids ? "已共享 Mac " + plan.selected.map(f => f.label).join("、") : "已关闭 Mac 文件夹共享") +
      (running ? "。可以打开桌面了" : "。下次启动桌面后生效");
  } catch (err) {
    write(file, old);
    if (applied) {
      progress("切换未完成，正在恢复原来的共享设置");
      try { await restart(previousPlan); }
      catch { throw Error("已恢复原配置，但桌面未确认就绪。请停止此桌面后重新启动，检查共享状态"); }
      throw Error("共享切换失败，已恢复原来的桌面和共享设置", { cause: err });
    }
    if (err.message.startsWith("Command failed") || err instanceof SyntaxError)
      throw Error("无法确认 Docker 配置，已保留原来的设置");
    throw err;
  }
}
