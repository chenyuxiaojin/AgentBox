import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstatSync, realpathSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, isAbsolute, sep } from "node:path";

const run = promisify(execFile);
const deny = text => { throw Object.assign(Error(text), { publicMessage: text }); };
const checked = { message: "桌面、应用和线路检查通过。" };
const restarted = { message: "设置已保存，桌面已重新连接。", reload: true };

async function macAdapter(name) {
  const { state, action, verifyDesktop, testProxy } = await import("./core.mjs");
  const { maintain } = await import("./maintenance.mjs");
  async function settings() {
    const item = (await state()).items.find(i => i.name === name);
    if (!item || item.foreign || !item.ready) deny("原桌面尚未就绪，请重新双击图标。");
    const { zone, locked, folders, memory, canChange, addr } = item;
    return { zone, locked, folders, memory, canChange, addr, mac: true, hostrun: locked || folders.hostrun };
  }
  const verify = () => verifyDesktop(name);
  async function apply(data) {
    await verify();
    if (data.op === "check") {
      const item = await settings();
      try { await testProxy(item.addr); }
      catch { deny("混合端口未通过 HTTP 和 SOCKS5 检查，请查看代理客户端。"); }
      try { await verifyDesktop(name, { apps: true }); }
      catch { deny("桌面或 Claude 应用未就绪。保留原始目录并重试安装。"); }
      try {
        await run("docker", ["compose", "-p", name === "default" ? "agentbox-claude" : "agentbox-claude-"+name,
          "--env-file", name === "default" ? ".env" : "instances/"+name+"/.env", "exec", "-T", "-u", "abc",
          "desktop", "sh", "-ec", readFileSync(new URL("../desktop/root/usr/local/bin/agentbox-check-route", import.meta.url), "utf8")],
          { timeout: 60000 });
      } catch { deny("本机端口正常，桌面内尚未连通。请稍后重试或检查网关。"); }
      return checked;
    }
    if (data.op === "advanced") {
      await run(process.execPath, ["manager/app.mjs", "open"], { timeout: 15000 });
      return { message: "已在本机打开多桌面管理台。" };
    }
    if (data.op === "folders") {
      try {
        const message = await action({ name, op: "folders", folders: data.folders });
        return { message, reload: true };
      } catch (error) {
        if (/^(请|共享|桌面|断网保护|当前|未能|已恢复|Docker 无法|安装目录|找不到)/.test(error.message))
          deny(error.message.slice(0,150));
        throw error;
      }
    }
    return maintain(name, data);
  }
  return { name, verify, settings, apply };
}

// The portable adapter is for Windows and installations originally made
// with student. Keep the old volume identity, gateway and ownership labels.
async function portableAdapter(name) {
  const { read, root, proxyAddress } = await import("../installer/config.mjs");
  const { status, deploy, manage } = await import("../installer/desktop.mjs");
  const { docker, localDocker } = await import("../installer/system.mjs");
  const saved = read(name);
  if (!saved) deny("找不到原安装。");
  const verify = async () => {
    if (process.env.DOCKER_HOST) localDocker(process.env.DOCKER_HOST);
    localDocker(await docker(["context","inspect","--format","{{.Endpoints.docker.Host}}"]));
    const c = read(name);
    if (!c || c.id !== saved.id || c.port !== saved.port) deny("桌面配置已变化，请从图标重新打开。");
    const info = await status(c);
    if (!info.ready || await docker(["port",info.net.id,"3000/tcp"]) !== "127.0.0.1:" + c.port)
      deny("桌面或网关未就绪。");
    return c.port;
  };
  const dirs = { desktop: "Desktop", downloads: "Downloads", projects: "项目" };
  const field = id => id === "projects" ? "code" : id;
  function shares(c) {
    const available = [], selected = [];
    let custom = false;
    for (const [id, folder] of Object.entries(dirs)) {
      const path = join(homedir(), folder);
      try {
        const rel = relative(realpathSync(path), realpathSync(root));
        if (lstatSync(path).isDirectory() && (isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep))) available.push(id);
      } catch {}
      if (c[field(id)]) {
        selected.push(id);
        if (path !== c[field(id)] || !available.includes(id)) custom = true;
      }
    }
    return { selected, available, custom, hostrun: c.hostrun };
  }
  const settings = async () => {
    await verify();
    const c = read(name);
    return { memory: (c.memory || 6) + "g", folders: shares(c), zone: "", locked: true, canChange: true,
      addr: proxyAddress(c.proxy).address, mac: false, hostrun: false };
  };
  const apply = async data => {
    await verify();
    if (["check","repair","update","backup"].includes(data.op)) {
      if (data.op === "repair") await deploy({ name, action: "repair" });
      else await manage(data.op, name);
      if (data.op === "check") return checked;
      if (data.op === "backup") return { message: "备份已校验，保存在安装目录 .agentbox/backups。请勿分享。", reload: true };
      return { message: data.op === "update" ? "应用更新检查完成。" : "桌面已修复。", reload: true };
    }
    if (data.op === "network") {
      if (typeof data.port !== "string" || !/^[1-9]\d{0,4}$/.test(data.port)) deny("请输入本机混合端口。");
      await deploy({ name, action: "setup", proxy: proxyAddress(data.port).display });
      return restarted;
    }
    const changes = {};
    if (data.op === "memory" && [2,4,6,8].includes(data.gb)) changes.memory = data.gb;
    else if (data.op === "folders") {
      const f = shares(read(name));
      if (f.custom || !Array.isArray(data.folders) || !data.folders.every(id => f.available.includes(id)))
        deny("目录不可用，已保留原来的设置。");
      for (const id of Object.keys(dirs))
        changes[field(id)] = data.folders.includes(id) ? join(homedir(), dirs[id]) : "";
    } else deny("当前安装不提供这项操作。");
    await deploy({ name, action: "config", changes });
    return restarted;
  };
  return { name, verify, settings, apply };
}

export function createAdapter(kind, name) {
  if (!/^[a-z0-9][a-z0-9-]{0,23}$/.test(name)) deny("无效桌面。");
  if (kind === "mac" && process.platform === "darwin") return macAdapter(name);
  if (kind === "portable") return portableAdapter(name);
  deny("没有找到匹配的安装方式。");
}
