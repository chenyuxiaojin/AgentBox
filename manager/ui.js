const $ = (id) => document.getElementById(id),
  modal = $("modal");
if (location.hash) {
  sessionStorage.key = location.hash.slice(1);
  history.replaceState(null, "", "/");
}
let generation = 0,
  current,
  op,
  target,
  pending = false,
  loading = false,
  last = "";
const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
function group(tag, cls, ...children) {
  const node = el(tag, "", cls);
  node.append(...children);
  return node;
}
function btn(text, click, cls) {
  const button = el("button", text, cls);
  button.onclick = click;
  return button;
}
async function api(path, body = {}) {
  const res = await fetch("/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + sessionStorage.key,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok)
    throw Error(data.message || "请重新双击「管理台.command」打开管理页");
  return data;
}
const dialogs = {
  save: ["添加代理", "检测并保存", "保存前通过两种协议访问 gstatic.com 进行检测。只填端口或局域网地址，无需订阅链接。"],
  create: ["新建 Claude 桌面", "创建并启动", "名称使用小写字母、数字和连字符。首次构建约需 10–30 分钟，完成后点击「打开桌面」。"],
  change: ["切换代理", "保存线路", "下次启动时会按新线路重新识别地区。"],
};
function form(kind, x = {}) {
  op = kind;
  target = x;
  const save = kind === "save", create = kind === "create", folders = kind === "folders";
  $("form").reset();
  $("note").textContent = "";
  $("proxyFields").hidden = !save;
  $("fields").hidden = save || folders;
  $("folderFields").hidden = !folders;
  $("submit").disabled = false;
  if (folders) folderForm(x);
  else [$("title").textContent, $("submit").textContent, $("help").textContent] = dialogs[kind];
  $("select").replaceChildren(
    ...current.proxies.map(
      (p) =>
        new Option(p.label + " · " + p.addr, p.addr, false, p.addr === x.addr),
    ),
  );
  $("name").value = x.name || (!current.items.length ? "default" : "");
  $("name").disabled = !create;
  $("select").disabled = save || folders;
  for (const id of ["label", "addr"]) $(id).disabled = !save;
  $("label").required = $("addr").required = save;
  $("name").required = create;
  modal.showModal();
}

const folders = [
  ["desktop", "桌面", "Desktop"],
  ["downloads", "下载", "Downloads"],
  ["projects", "项目", "项目"],
];
const picked = () => Array.from($("choices").querySelectorAll("input:checked"), i => i.value);
function folderForm(x) {
  const { selected, available } = x.folders;
  const off = x.turnOff;
  const verb = off ? "关闭" : selected.length ? "调整" : "开启";
  $("title").textContent = verb + " Mac 文件夹共享";
  $("help").textContent = off
    ? "「" + x.name + "」将停止共享所选的 " + selected.length + " 个文件夹。"
    : "选择「" + x.name + "」可以直接打开的 Mac 文件夹。";
  $("choices").replaceChildren();
  $("choices").hidden = !!off;
  if (!off) {
    for (const [id, name, dir] of folders) {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = id;
      input.disabled = !available.includes(id);
      input.checked = !input.disabled && (!selected.length || selected.includes(id));
      const hint = input.disabled ? "未找到可用的 ~/" + dir + "，请检查 Mac 上的文件夹" : "在 Claude 中显示为「Mac " + name + "」";
      const desc = group("span", "choice-label", el("b", name), el("small", hint));
      $("choices").append(group("label", "folder-choice", input, desc));
    }
  }
  $("restartHint").textContent = x.active ? "这台桌面会短暂重启，请先保存工作。" : "下次启动这台桌面时生效。";
  $("choices").onchange = folderSubmitState;
  folderSubmitState();
}
function folderSubmitState() {
  const selection = picked();
  const { selected, hostrun } = target.folders;
  const off = !selection.length && !!selected.length;
  const verb = off ? "关闭" : selected.length ? "保存" : "开启";
  $("folderEffect").textContent = off
    ? "共享入口将关闭，Mac 原文件会保留。" + (hostrun ? "本机命令（hostrun）仍可访问 Mac。" : "")
    : selection.length
      ? "桌面里的程序可读写所选文件夹。修改或删除文件，会直接影响 Mac 上的原件。"
      : "请至少选择一个文件夹。";
  $("submit").textContent = verb + (target.active ? "并重启桌面" : verb === "保存" ? "更改" : "共享");
  $("submit").disabled = selection.join(",") === selected.join(",");
}
function sharePanel(x, warning) {
  const box = group("div", "sharing");
  const title = el("h3", "共享 Mac 文件夹");
  const heading = group("div", "row", title);
  box.append(heading);
  if (!x.folders || x.folders.custom) {
    box.append(el("p", x.folders ? "已自定义共享路径，管理台会保留原设置。" : "请重新打开管理台以更新共享设置。"));
    return box;
  }
  const { selected, hostrun } = x.folders;
  const on = selected.length > 0;
  const names = folders.filter(([id]) => selected.includes(id)).map(([, name]) => "Mac " + name);
  if (!x.foreign && !warning && (!x.active || x.ready)) {
    const toggle = btn(on ? "已开启" : "已关闭", () => form("folders", { ...x, turnOff: on }), "toggle");
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-label", x.name + " 共享 Mac 文件夹");
    toggle.setAttribute("aria-checked", String(on));
    heading.append(toggle);
  } else heading.append(el("small", on ? "已配置" : "未开启"));
  if (on) {
    const list = group("div", "share-list", el("span", names.join("、")));
    if (heading.querySelector("button"))
      list.append(btn("调整范围", () => form("folders", x), "link"));
    box.append(list, el("p", "点 Claude Code 左下角的文件夹图标，或打开桌面的「Mac 文件夹」。"));
    if (x.folders.protected) box.append(el("small", "共享视图已隐藏 AgentBox 安装目录。"));
  } else {
    box.append(el("p", "开启后，可在 Claude 里直接选择 Mac 上的桌面、下载或项目文件夹。"));
    if (hostrun) box.append(el("small", "本机命令（hostrun）仍可访问 Mac。"));
  }
  return box;
}
function badge(x, warning) {
  if (x.foreign) return "其他目录";
  if (warning) return "未连接";
  if (x.ready) return "● 就绪";
  return x.active ? "启动中" : "已停止";
}
function controls(x, warning) {
  const actions = group("div", "actions");
  const { name, foreign } = x;
  if (foreign || warning) {
    actions.append(el("small", foreign ? "请到原安装目录管理" : "请检查 Docker Desktop"));
    return actions;
  }
  if (x.ready) {
    const link = el("a", "打开桌面 ↗", "btn primary");
    link.href = "http://127.0.0.1:" + x.port + "/";
    link.target = "_blank";
    link.rel = "noreferrer";
    actions.append(link);
  }
  if (x.active) {
    actions.append(btn("停止", () => {
      if (confirm("停止 " + name + " 会关闭桌面窗口，请先保存工作。继续吗？"))
        send({ op: "stop", name });
    }));
  } else {
    actions.append(btn("启动", () => send({ op: "start", name }), "primary"));
    if (!x.locked) actions.append(btn("切换代理", () => form("change", x)));
  }
  return actions;
}
function card(x, routes, warning) {
  const title = group("div", "row", el("h2", x.name), el("span", badge(x, warning), "badge"));
  const details = el("dl");
  for (const [key, value] of [
    ["代理线路", (routes.get(x.addr) || "待配置") + (x.locked ? "（已锁定）" : "")],
    ["桌面时区", x.zone || "启动后检测"],
    ["本机端口", x.port],
  ]) details.append(el("dt", key), el("dd", value));
  const body = group("div", "card-body", details, sharePanel(x, warning));
  return group("article", x.ready ? "live" : "", title, body, controls(x, warning));
}
function route({ label, addr }) {
  const desc = group("div", "", el("b", label), el("span", addr, "address"));
  return group("div", "row", desc, btn("检测线路", () => send({ op: "probe", addr })));
}
function render(s) {
  current = s;
  const { items, proxies, job, warning } = s;
  $("docker").textContent = warning ? "Docker 未连接" : "●  Docker 已连接";
  $("warning").textContent = warning;
  $("count").textContent = items.length
    ? `${items.filter(i => i.ready).length} 个就绪 · 共 ${items.length} 个实例`
    : proxies.length
      ? "第二步 · 新建实例并选择代理线路"
      : "第一步 · 添加代理后再创建桌面";
  document.body.classList.toggle("first", !items.length);
  $("proxy").className = proxies.length ? "" : "primary";
  $("add").disabled = !proxies.length || !!warning || job.busy;
  $("proxy").disabled = job.busy;
  const routes = new Map(proxies.map(p => [p.addr, p.label]));
  $("cards").replaceChildren(...items.map(x => card(x, routes, warning)));
  $("lines").replaceChildren(...proxies.map(route));
  for (const b of document.querySelectorAll("#cards button,#lines button,#submit"))
    b.disabled = job.busy;
  if (modal.open && op === "folders" && !job.busy) folderSubmitState();
  if (modal.open && op === "folders") {
    $("choices").inert = job.busy;
    $("cancel").disabled = job.busy;
  }
  if (pending && !job.busy) {
    pending = false;
    if (!job.error) modal.close();
  }
  const info = $(modal.open && (pending || job.error) ? "note" : "notice");
  info.textContent = job.message;
  info.className = job.error ? "error" : "";
}
async function refresh() {
  if (loading) return;
  loading = true;
  const seq = generation;
  try {
    const data = await api("state"),
      stamp = JSON.stringify(data);
    if (seq === generation && (stamp !== last || pending)) {
      render(data);
      last = stamp;
    }
  } catch (e) {
    $("warning").textContent = e.message;
    last = "";
  } finally {
    loading = false;
  }
}
async function send(data) {
  if (pending) return;
  $("submit").disabled = true;
  try {
    const job = await api("action", data);
    generation++;
    pending = true;
    last = "";
    render({ ...current, job });
    setTimeout(refresh, 200);
  } catch (e) {
    $(modal.open ? "note" : "notice").textContent = e.message;
    $("submit").disabled = false;
  }
}
$("proxy").onclick = () => form("save");
$("add").onclick = () => form("create");
$("cancel").onclick = () => modal.close();
modal.oncancel = (e) => { if (pending) e.preventDefault(); };
$("form").onsubmit = (e) => {
  e.preventDefault();
  if (op === "folders") {
    if (!$("submit").disabled) send({ op, name: target.name, folders: target.turnOff ? [] : picked() });
    return;
  }
  send(
    op === "save"
      ? { op, label: $("label").value, addr: $("addr").value }
      : { op, name: target.name || $("name").value, addr: $("select").value },
  );
};
refresh();
setInterval(refresh, 3000);
