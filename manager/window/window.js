"use strict";
const by = id => document.getElementById(id);
const text = (id, value) => { by(id).textContent = value; };
const visible = (id, show) => { by(id).hidden = !show; };
const screen = by("frame").content.querySelector("iframe");
let key = location.hash.slice(1);
history.replaceState(null, "", "/");
let source, busy = false, current, heartbeat;
async function request(path, data = {}, keepalive = false) {
  const response = await fetch(path, {
    method: "POST", cache: "no-store", credentials: "omit", redirect: "error",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify(data), keepalive
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.message || "窗口已过期，请重新双击桌面图标。");
  return result;
}
function notice(message = "", error = false) {
  text("notice", message);
  by("notice").classList.toggle("error", error);
  visible("notice", !!message);
  if (message) by("drawer").scrollTop = 0;
}
function connect() {
  screen.src = source;
  if (!screen.isConnected) by("frame").after(screen);
  visible("empty", false);
}
function render(info) {
  current = info;
  const { folders, hostrun, mac, memory, locked, addr, zone, canChange } = info;
  const badge = (id, value, active) => {
    text(id, value);
    by(id).classList.toggle("on", !!active);
  };
  badge("fileState", folders.custom ? "自定义" : folders.selected.length ? "已共享 " + folders.selected.length + " 个" : "已关闭", folders.selected.length);
  badge("hostState", folders.hostrun ? "已开启" : "已关闭", folders.hostrun);
  badge("security", locked ? "断网保护" : "原线路", locked);
  badge("memState", memory.replace(/^(\d+)g$/i, "$1 GB"));
  by("gb").value = memory.replace(/g$/i, "");
  const paths = { desktop: ["桌面","Desktop"], downloads: ["下载","Downloads"], projects: ["项目","code"] };
  by("choices").replaceChildren();
  for (const [id, [label, mount]] of Object.entries(paths)) {
    const row = document.createElement("label"), box = document.createElement("input"), hint = document.createElement("small");
    box.type = "checkbox";
    box.value = id;
    box.checked = folders.selected.includes(id);
    box.disabled = folders.custom || (!folders.available.includes(id) && !box.checked);
    hint.textContent = box.disabled && !box.checked ? "目录不可用" : "/workspace/" + mount;
    row.append(box, document.createTextNode(label), hint);
    by("choices").append(row);
  }
  text("fileGuide", folders.custom ? "检测到自定义目录，已保留原配置。" :
    "桌面应用可以读写你勾选的文件夹。修改和删除会同步到本机。" +
    (folders.hostrun ? "关闭共享不会撤销本机执行权限。" : ""));
  visible("share", !folders.custom);
  visible("filePath", !!folders.selected.length);
  visible("host", hostrun || folders.hostrun);
  visible("hostApply", hostrun);
  visible("hostHint", hostrun && !folders.hostrun);
  if (!mac) text("hostHelp", "原安装保留了宿主机通道设置。请按原安装说明管理主机授权。");
  text("hostApply", folders.hostrun ? "撤销本机执行授权" : "申请开启本机执行");
  text("route", ["当前线路 " + addr, zone].filter(Boolean).join(" · "));
  text("networkHint", (locked ? "网关断开时，桌面停止联网。请确保上游代理也关闭了直连回退。" : "此桌面沿用原有网络配置。") +
    (canChange ? "这里只更换当前桌面的端口。" : "该线路已锁定，无法在此替换。"));
  visible("networkEdit", canChange);
  visible("advanced", mac);
  visible("options", true);
}
async function drawer(show) {
  if (busy) return;
  visible("drawer", show);
  visible("shade", show);
  screen.inert = show;
  by("toggle").setAttribute("aria-expanded", String(show));
  if (!show) { screen.focus(); return; }
  by("close").focus();
  visible("options", false);
  notice("正在读取当前桌面设置…");
  try { render(await request("/settings")); notice(); }
  catch (e) { notice(e.message, true); }
}
function confirmAction(title, detail, button) {
  const d = by("confirm");
  text("prompt", title);
  text("detail", detail);
  text("confirmOk", button || "确认并重启");
  d.returnValue = "cancel";
  return new Promise(resolve => {
    d.addEventListener("close", () => resolve(d.returnValue === "ok"), { once: true });
    d.showModal();
  });
}
async function apply(data, prompt, detail, button) {
  if (busy || !current) return;
  if (prompt && !await confirmAction(prompt, detail, button)) return;
  busy = true;
  by("options").inert = true;
  by("close").disabled = by("toggle").disabled = true;
  notice(data.op === "hostrun" && data.enabled ? "请在 Mac 弹窗中确认授权。" : "正在处理，请保持窗口打开…");
  try {
    const result = await request("/apply", data);
    if (result.reload) connect();
    render(await request("/settings"));
    notice(result.message);
  } catch (e) {
    try {
      render(await request("/settings"));
      if (["folders","memory","network","repair","backup"].includes(data.op)) connect();
    } catch {}
    notice(e.message, true);
  } finally {
    by("options").inert = false;
    by("close").disabled = by("toggle").disabled = false;
    busy = false;
  }
}
const click = (id, action) => by(id).addEventListener("click", action);
click("toggle", () => drawer(by("drawer").hidden));
click("close", () => drawer(false));
click("shade", () => drawer(false));
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !by("confirm").open && !by("drawer").hidden) drawer(false);
});
click("full", async () => {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
  catch { by("full").hidden = true; }
});
document.addEventListener("fullscreenchange", () => {
  const label = document.fullscreenElement ? "退出全屏" : "全屏";
  by("full").title = label;
  by("full").setAttribute("aria-label", label);
});
const restart = "请先保存工作。只有这台桌面会短暂重启，原账户和文件会保留。";
click("share", () => {
  const selected = [...by("choices").querySelectorAll("input:checked")];
  const folders = selected.map(box => box.value);
  if (folders.join() === current.folders.selected.join()) return notice("共享范围没有变化。");
  const message = folders.length ? "允许读写本机的" + selected.map(box => box.nextSibling.textContent).join("、") +
    "。桌面中的修改、删除会影响本机原文件。" : "本机文件会保留。已经授权的 hostrun 不受影响。";
  return apply({ op:"folders", folders }, folders.length ? "更改文件夹共享？" : "关闭文件夹共享？", message + restart);
});
click("hostApply", () => {
  const enabled = !current.folders.hostrun;
  return apply({ op:"hostrun", enabled }, enabled ? "允许在 Mac 上执行命令？" : "撤销本机执行权限？",
    enabled ? "桌面内的程序将能以你的身份运行任意命令，访问 Mac 文件和网络。无需每次确认。仅共享文件夹时请取消。" :
      "新的命令将无法连接 Mac。已启动的后台任务仍会继续运行。", enabled ? "继续授权" : "撤销授权");
});
click("replace", () => {
  const port = by("newPort").value.trim();
  if (!/^[1-9]\d{0,4}$/.test(port) || +port > 65535) return notice("请只填写本机混合端口，范围 1–65535。", true);
  return apply({ op:"network", port }, "切换到本机端口 " + port + "？", "先检测新线路。" + restart);
});
click("memory", () => {
  const gb = Number(by("gb").value);
  if (![2,4,6,8].includes(gb)) return notice("请选择内存上限。", true);
  if (current.memory === gb + "g") return notice("内存上限没有变化。");
  return apply({ op:"memory", gb }, "将内存上限设为 " + gb + " GB？", restart);
});
click("advanced", () => apply({ op:"advanced" }));
click("check", () => apply({ op:"check" }));
click("update", () => apply({ op:"update" }, "更新桌面里的应用？", "请先保存工作。将通过桌面线路检查并安装应用更新。", "检查并更新"));
click("backup", () => apply({ op:"backup" }, "备份桌面数据？", "备份包括登录凭据和桌面内的文件，不包含共享文件夹。请确保本机空间充足。" + restart, "开始备份"));
click("repair", () => apply({ op:"repair" }, "修复这台桌面？", "将重建桌面容器。自行安装在系统目录的内容可能丢失，建议先备份。" + restart, "确认修复"));

async function start() {
  try {
    const data = await request("/enter");
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(data.screen) || !/^[a-f0-9]{64}$/.test(data.session)) throw Error();
    key = data.session;
    source = data.screen + "/";
    if (data.name !== "default") text("name", data.name);
    by("toggle").disabled = false;
    connect();
    heartbeat = setInterval(() => request("/alive").catch(() => clearInterval(heartbeat)), 60000);
    window.addEventListener("pagehide", () => {
      clearInterval(heartbeat);
      request("/leave", {}, true).catch(() => {});
    }, { once:true });
  } catch {
    key = "";
    text("splash", "此窗口的连接已过期，请重新双击 AgentBox Claude。原桌面和文件会保留。");
  }
}
start();
