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
const btn = (text, click, cls) => {
  const b = el("button", text, cls);
  b.onclick = click;
  return b;
};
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
function form(kind, x = {}) {
  op = kind;
  target = x;
  const save = kind === "save",
    create = kind === "create";
  $("form").reset();
  $("note").textContent = "";
  $("proxyFields").hidden = !save;
  $("fields").hidden = save;
  $("title").textContent = save
    ? "添加代理"
    : create
      ? "新建 Claude 桌面"
      : "切换代理";
  $("help").textContent = save
    ? "保存前通过两种协议访问 gstatic.com 进行检测。只填端口或局域网地址，无需订阅链接。"
    : create
      ? "名称使用小写字母、数字和连字符。首次构建约需 10–30 分钟，完成后点击「打开桌面」。"
      : "下次启动时会按新线路重新识别地区。";
  $("select").replaceChildren(
    ...current.proxies.map(
      (p) =>
        new Option(p.label + " · " + p.addr, p.addr, false, p.addr === x.addr),
    ),
  );
  $("name").value = x.name || (!current.items.length ? "default" : "");
  $("name").disabled = !create;
  $("select").disabled = save;
  for (const id of ["label", "addr"]) $(id).disabled = !save;
  $("label").required = $("addr").required = save;
  $("name").required = create;
  $("submit").textContent = save
    ? "检测并保存"
    : create
      ? "创建并启动"
      : "保存线路";
  modal.showModal();
}
function render(s) {
  current = s;
  const { items, proxies, job, warning } = s;
  $("docker").textContent = warning ? "Docker 未连接" : "●  Docker 已连接";
  $("warning").textContent = warning;
  $("count").textContent = items.length
    ? items.filter((i) => i.ready).length +
      " 个就绪 · 共 " +
      items.length +
      " 个实例"
    : proxies.length
      ? "第二步 · 新建实例并选择代理线路"
      : "第一步 · 添加代理后再创建桌面";
  document.body.classList.toggle("first", !items.length);
  $("proxy").className = proxies.length ? "" : "primary";
  $("add").disabled = !proxies.length || !!warning || job.busy;
  $("proxy").disabled = job.busy;
  $("cards").replaceChildren(
    ...items.map((x) => {
      const card = el("article", "", x.ready ? "live" : "");
      const top = el("div", "", "row");
      top.append(
        el("h2", x.name),
        el(
          "span",
          x.foreign
            ? "其他目录"
            : warning
              ? "未连接"
              : x.ready
                ? "● 就绪"
                : x.active
                  ? "启动中"
                  : "已停止",
          "badge",
        ),
      );
      const dl = el("dl");
      const route = proxies.find((p) => p.addr === x.addr);
      for (const [k, v] of [
        ["代理线路", route?.label || "待配置"],
        ["桌面时区", x.zone || "启动后检测"],
        ["本机端口", x.port],
      ])
        dl.append(el("dt", k), el("dd", v));
      const actions = el("div", "", "actions");
      if (!x.foreign && !warning) {
        if (x.ready) {
          const a = el("a", "打开桌面 ↗", "btn primary");
          a.href = "http://127.0.0.1:" + x.port + "/";
          a.target = "_blank";
          a.rel = "noreferrer";
          actions.append(a);
        }
        if (x.active)
          actions.append(
            btn("停止", () => {
              if (
                confirm(
                  "停止 " + x.name + " 会关闭桌面窗口，请先保存工作。继续吗？",
                )
              )
                send({ op: "stop", name: x.name });
            }),
          );
        else
          actions.append(
            btn("启动", () => send({ op: "start", name: x.name }), "primary"),
            btn("切换代理", () => form("change", x)),
          );
      } else
        actions.append(
          el(
            "small",
            x.foreign ? "请到原安装目录管理" : "请检查 Docker Desktop",
          ),
        );
      card.append(top, dl, actions);
      return card;
    }),
  );
  $("lines").replaceChildren(
    ...proxies.map((p) => {
      const row = el("div", "", "row"),
        desc = el("div");
      desc.append(el("b", p.label), el("span", p.addr, "address"));
      row.append(
        desc,
        btn("检测线路", () => send({ op: "probe", addr: p.addr })),
      );
      return row;
    }),
  );
  for (const b of document.querySelectorAll(
    "#cards button,#lines button,#submit",
  ))
    b.disabled = job.busy;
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
$("form").onsubmit = (e) => {
  e.preventDefault();
  send(
    op === "save"
      ? { op, label: $("label").value, addr: $("addr").value }
      : { op, name: target.name || $("name").value, addr: $("select").value },
  );
};
refresh();
setInterval(refresh, 3000);
