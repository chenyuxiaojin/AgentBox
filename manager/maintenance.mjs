import { readFileSync, mkdirSync, lstatSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as pause } from "node:timers/promises";
import { address, testProxy, verifyDesktop, withDesktop } from "./core.mjs";
const run = promisify(execFile);
const fail = message => { throw Object.assign(Error(message), { publicMessage: message }); };
const read = p => readFileSync(p, "utf8");
const safeUp = ["up", "-d", "--no-deps", "--no-build", "--pull", "never", "--force-recreate"];
async function ready(name) {
  const end = Date.now() + 180000;
  while (Date.now() < end) {
    try { await verifyDesktop(name); return; } catch { await pause(1500); }
  }
  fail("桌面尚未恢复。原数据已保留，请检查代理和 Docker。");
}

async function backup({ name, dc, home }) {
  const dir = resolve(".manager/backups");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (realpathSync(dir) !== dir || !lstatSync(dir).isDirectory() || dir.includes(","))
    fail("备份目录不可用。请检查安装目录。");
  const file = name + "-" + new Date().toISOString().replace(/[-:.]/g,"") + ".tar";
  // Stop only the selected desktop so its login databases are consistent.
  // The read-only volume never shares a network or the host's home folder.
  await dc("stop", "-t", "30", "desktop");
  try {
    await run("docker", ["run","--rm","--pull=never","--network=none","--read-only",
      "--security-opt=no-new-privileges","--cap-drop=ALL","--cap-add=DAC_OVERRIDE",
      "--entrypoint=/bin/sh", "--mount", "type=volume,source=" + home.volume + ",target=/source,readonly",
      "--mount", "type=bind,source=" + dir + ",target=/backup", home.image, "-ec",
      'umask 077; cd /backup; test ! -e "$1"; tar -cf "$1.partial" -C /source .; tar -tf "$1.partial" >/dev/null; mv "$1.partial" "$1"',
      "backup", file], { timeout: 1800000 });
  } catch { fail("备份未完成。请检查磁盘空间和目录权限，原数据卷仍保留。"); }
  finally { await dc("start", "desktop"); await ready(name); }
  return { message: "备份已校验，保存在安装目录 .manager/backups/" + file + "。请勿分享。", reload: true };
}

async function hostrun(context, data) {
  if (typeof data.enabled !== "boolean") fail("请选择明确的授权状态。");
  if (data.enabled) {
    if (!context.pin || process.platform !== "darwin") fail("在 Mac 上使用锁定线路的桌面才能开启此项。");
    // A browser click alone is not sufficient to grant a guest a host shell.
    try {
      await run("/usr/bin/osascript", ["-e",
        'display dialog "允许桌面「' + context.name + '」以你的身份在 Mac 执行任意命令？它能读写你的文件、使用 Mac 网络，无需逐条批准。关闭共享不会撤销此权限。" with title "AgentBox · 授权 hostrun" buttons {"取消","允许本机执行"} default button "取消" cancel button "取消" with icon caution giving up after 90',
        "-e", "if gave up of result then error number -128"], { timeout: 95000 });
    } catch { fail("未获得 Mac 授权，没有开启本机执行。"); }
  }
  try {
    await run("/bin/bash", ["tools/hostrun.sh", data.enabled ? "enable" : "disable", context.name],
      { timeout: 180000 });
  } catch { fail("没有完成授权变更。请检查 Mac 远程登录、tmux 和 jq。AgentBox 不会替你打开系统远程登录。"); }
  return { message: data.enabled ? "本机执行已授权并通过连接检查。" : "已撤销授权。已经启动的本机任务不会自动退出。" };
}

async function reconfigure(ctx, data) {
  const { name, file, gateway, pin, current, dc, write, configure, setting, config } = ctx;
  const before = read(file), original = read(gateway);
  const memory = data.op === "memory";
  let next;
  if (memory) {
    if (![2,4,6,8].includes(data.gb)) fail("请选择 2、4、6 或 8 GB。");
    if ((before.match(/^MEM_LIMIT=/gm) || []).length > 1) fail("内存配置重复，请检查原文件。");
    next = before.replace(/^MEM_LIMIT=.*\n?/m, "").trimEnd() + "\nMEM_LIMIT=" + data.gb + "g\n";
  } else {
    if (pin && setting("AGENTBOX_MANAGED_PIN") !== "1")
      fail("这台桌面已锁定指定代理，不能从设置改写。");
    if (!/^[1-9]\d{0,4}$/.test(data.port) || +data.port > 65535) fail("请填写有效的本机混合端口。");
    next = address(data.port);
    if (current === next) return { message: "已在使用这个端口。" };
    try { await testProxy(next); } catch { fail("新线路未通过 HTTP 和 SOCKS5 检测，已保留原线路。"); }
  }
  const restart = async () => {
    if (!memory) {
      await dc("stop", "desktop");
      // Always keep the same topology. A locked desktop never gets a NIC.
      if (pin) await dc(...safeUp, "--wait", "relay");
      else await dc(...safeUp, "net");
    }
    await dc(...safeUp, "desktop");
    await ready(name);
  };
  let changed = false;
  try {
    if (memory) write(file, next);
    else configure(next);
    const home = await config();
    if (home.volume !== ctx.home.volume) throw Error("volume");
    changed = true;
    await restart();
    if (memory) {
      const bytes = await ctx.docker("inspect", "-f", "{{.HostConfig.Memory}}", await dc("ps", "-q", "desktop"));
      if (+bytes !== data.gb * 1024 ** 3) throw Error("limit");
    }
    return { message: memory ? "内存上限已调整为 " + data.gb + " GB。" : "线路已更新，桌面已重新连接。", reload: true };
  } catch {
    write(file, before);
    if (!memory) write(gateway, original);
    if (changed) await restart();
    fail("未能应用更改，已恢复之前的配置。");
  }
}

export function maintain(name, data) {
  return withDesktop(name, async ctx => {
    switch (data.op) {
      case "backup": return backup(ctx);
      case "hostrun": return hostrun(ctx, data);
      case "network": case "memory": return reconfigure(ctx, data);
      case "repair":
        try { await testProxy(ctx.current); }
        catch { fail("原线路未通过连接检查。请确认代理可用后重试，尚未重建桌面。"); }
        await ctx.dc(...safeUp, "desktop");
        await ready(name);
        await verifyDesktop(name, { apps: true, repair: () => {} });
        return { message: "已用原镜像重新创建桌面，保留原账户和文件。", reload: true };
      case "update":
        await run("docker", ["compose", "-p", ctx.project,
          "--env-file", ctx.file, "exec", "-T", "desktop", "box-update", "--quiet"], { timeout: 1800000 });
        return { message: "应用更新检查已完成。重开应用即可使用新版本。" };
      default: fail("不支持此操作。");
    }
  });
}
