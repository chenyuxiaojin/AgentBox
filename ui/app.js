import { imports } from './import.js';
import { WorkbenchRFB, wireKeyboard } from './display.js';

const $ = (id) => document.getElementById(id);
const els = (s) => document.querySelectorAll(s);
const icons = {
  down: 'M5 9l7 7 7-7',
  terminal: 'M4 5l7 7-7 7m9-1h7',
  settings: 'M4 6h9m4 0h3M4 12h2m4 0h10M4 18h11m4 0h1M15 4v4M8 10v4m9 2v4',
  keys: 'M2 5h20v14H2zM6 9h.3m3.5 0h.3m3.5 0h.3m3.5 0h.3M6 12h.3m3.5 0h.3m3.5 0h.3m3.5 0h.3M8 15h8',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  chev: 'm9 5 7 7-7 7',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  folder: 'M2.5 6a2 2 0 0 1 2-2H9l2.5 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2zM3 10h18',
  mac: 'M4 17V5h16v12M2 17h20l-1 2H3zM10 17h4',
  desktop: 'M2 4h20v13H2zM12 17v4m-5 0h10',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5zm9 5v10m-9-15 9 5 9-5m-13-2.7 9 5',
  refresh: 'M20 8a9 9 0 1 0 0 8M20 3v6h-6',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  paste: 'M9 5H5v16h14V5h-4M9 3h6v4H9zm0 9h6m-6 4h4',
};
function svg(paths, view = '0 0 24 24') {
  return (
    '<svg aria-hidden="true" viewBox="' +
    view +
    '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    paths +
    '</svg>'
  );
}
const icon = (name) => svg('<path d="' + icons[name] + '"/>');
for (const e of els('[data-icon]')) e.innerHTML = icon(e.dataset.icon);
const apps = [
  [
    'desktop',
    'Claude Desktop',
    '#d66e4d',
    svg(
      Array.from(
        { length: 12 },
        (_, i) =>
          '<path d="M12 12V3" stroke="#fff" stroke-width="2" transform="rotate(' + i * 30 + ' 12 12)"/>',
      ).join(''),
    ),
  ],
  [
    'code',
    'Claude Code',
    '#f9e2d8',
    svg(
      '<path fill="#c96743" stroke="none" d="M5 5h14v4h3v6h-3v2h-1v3h-2v-3h-2v3h-2v-3h-2v3H8v-3H7v3H5v-5H2V9h3Z"/><path d="M8 9v3m8-3v3" stroke="#6d341e" stroke-width="1.6"/>',
    ),
  ],
  [
    'codex',
    'Codex',
    '#295dda',
    svg(
      '<path stroke="#fff" d="M6 18a4.7 4.7 0 0 1-1-9.1 6 6 0 0 1 11.6-1.4A5.4 5.4 0 0 1 18 18zM8 10l2 2-2 2m5 0h3"/>',
    ),
  ],
  [
    'browser',
    '浏览器',
    '#dcefed',
    svg(
      '<g stroke="#227c79"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></g>',
    ),
  ],
  [
    'terminal',
    '终端',
    '#223438',
    svg('<path d="M5 6l6 6-6 6m7 0h7" stroke="#ceffe6" stroke-width="2.2"/>'),
  ],
  [
    'files',
    '文件管理',
    '#e6efff',
    svg(
      '<path d="M2 7Q2 5 4 5h5l2 2h9q2 0 2 2v8q0 2-2 2H4q-2 0-2-2z" fill="#81acf4" stroke="none"/><path d="M2 11h20v6q0 2-2 2H4q-2 0-2-2z" fill="#4b80dc" stroke="none"/>',
    ),
  ],
];
for (const [id, name, bg, logo] of apps) {
  for (const area of ['apps', 'miniApps']) {
    const button = document.createElement('button');
    button.dataset.launch = id;
    button.title = '打开' + name;
    button.setAttribute('aria-label', name);
    button.innerHTML = '<span class="appicon" style="background:' + bg + '">' + logo + '</span>' + name;
    $(area).append(button);
  }
}
for (const [id, title, mount] of [
  ['work', '项目', '/work'],
  ['inbox', '素材', '/inbox'],
]) {
  const d = document.createElement('div');
  d.className = 'feature card';
  d.innerHTML =
    '<div class="line"><span class="symbol ' +
    (id === 'work' ? '' : 'cold') +
    '">' +
    icon('folder') +
    '</span><span class="badge">' +
    (id === 'work' ? '可读写' : '只读') +
    '</span></div><h3>' +
    title +
    '</h3><code>' +
    mount +
    '</code><pre id="' +
    id +
    'Path"></pre><div class="buttons"><button class="dark" data-find="' +
    id +
    '">在访达打开</button><button class="plain" data-launch="' +
    (id === 'work' ? 'files' : id) +
    '">在舱内打开</button></div>';
  $('shares').append(d);
}
function menu(show) {
  $('hud').hidden = !show;
  $('homeButton').setAttribute('aria-expanded', String(show));
}
function updateTasks(g) {
  const list = g?.windows || [];
  const key = JSON.stringify(list);
  if (key !== taskSnapshot) {
    taskSnapshot = key;
    $('tasks').replaceChildren(
      ...list.map((w) => {
        const btn = document.createElement('button');
        btn.dataset.id = w.id;
        btn.dataset.act = 'activate';
        const a = apps.find((item) => item[0] === w.app);
        const name = a?.[1] || '窗口';
        btn.title = '切换至' + name;
        btn.innerHTML =
          '<span class="appicon" style="background:' +
          (a?.[2] || '#476780') +
          '">' +
          (a?.[3] || icon('desktop')) +
          '</span>' +
          name;
        return btn;
      }),
    );
  }
  for (const b of els('#tasks button'))
    b.classList.toggle('open', Number(b.dataset.id) === Number(g?.active));
  for (const b of els('#miniApps button'))
    b.classList.toggle(
      'live',
      list.some((x) => x.app === b.dataset.launch),
    );
  $('dockZone').hidden = !screenOnline || !!g?.native;
  $('dockZone').classList.toggle(
    'compact',
    !!list.length && !g.showingDesktop && list.some((w) => Number(w.id) === Number(g.active)),
  );
  text('hudStatus', g?.display ? '工作舱运行中' : '未连接');
  text('hudMemory', g ? '内存 ' + gib(g.memory) + ' GB' : '内存 —');
  text('hudCpu', 'CPU ' + $('cpu').textContent.split('/')[0].trim());
  text(
    'now',
    new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }),
  );
}
const key = 'agentbox-session';
if (/^#[a-f0-9]{64}$/.test(location.hash)) {
  sessionStorage.setItem(key, location.hash.slice(1));
  history.replaceState(null, '', '/');
}
const token = sessionStorage.getItem(key);
let locked = false,
  data,
  page,
  cpuSample,
  rfb,
  reconnectTimer,
  navId = 0,
  pendingId = null,
  toastTimer;
let screenOnline = false,
  taskSnapshot = '',
  lastNet = 0,
  proxyBusy = false,
  polling = false,
  clipText = '',
  connectAt = Date.now(),
  busy = false,
  applied = '';
function lock() {
  locked = true;
  $('main').hidden = true;
  $('lock').hidden = false;
  disconnect();
  document.body.classList.remove('view');
  sessionStorage.removeItem(key);
}
async function api(path = 'state', params) {
  if (locked || !token) {
    lock();
    throw Error('请从本机启动器重新打开控制台');
  }
  const r = await fetch('/api/' + path, {
    method: params ? 'POST' : 'GET',
    cache: 'no-store',
    headers: {
      'Content-Type': params instanceof Blob ? 'image/png' : 'application/json',
      Authorization: 'Bearer ' + token,
    },
    body: params instanceof Blob ? params : params ? JSON.stringify(params) : undefined,
  });
  if (r.status === 403) {
    lock();
    throw Error('本机身份已失效，请使用启动器重新打开');
  }
  if (!r.ok) throw Error('本机服务暂不可用');
  const body = await r.json();
  if (!body.ok) throw Error(body.message);
  return body.data;
}
const action = (op, extra = {}) => api('action', { op, ...extra });
function text(id, str) {
  $(id).textContent = str;
}
function toast(msg, error = false) {
  clearTimeout(toastTimer);
  text('toast', msg);
  $('toast').classList.toggle('error', error);
  $('toast').hidden = false;
  toastTimer = setTimeout(() => ($('toast').hidden = true), error ? 7200 : 3500);
}
function problem(e) {
  if (!locked)
    toast(
      e.message === 'Failed to fetch' ? '控制台已断开，请用启动器重新打开' : e.message || String(e),
      true,
    );
}
function badge(id, str, ok) {
  const e = $(id);
  e.classList.toggle('good', ok === true);
  e.classList.toggle('bad', ok === false);
  if (id === 'running') e.querySelector('span').textContent = str;
  else e.textContent = str;
}
function confirmBox(title, msg, yes = '确认', detail = '', deny = '取消') {
  const box = $('prompt');
  if (box.open) return Promise.resolve(false);
  text('promptTitle', title);
  text('promptMsg', msg);
  text('yes', yes);
  text('no', deny);
  text('promptDetail', detail);
  $('promptDetail').hidden = !detail;
  box.showModal();
  $('no').focus();
  return new Promise((resolve) => {
    const end = (answer) => {
      box.close();
      resolve(answer);
    };
    $('yes').onclick = () => end(true);
    $('no').onclick = () => end(false);
    box.oncancel = (e) => {
      e.preventDefault();
      end(false);
    };
  });
}
async function approval(job) {
  if (!job) {
    if (pendingId && $('prompt').open) $('no').click();
    pendingId = null;
    return;
  }
  if (pendingId === job.id || $('prompt').open || $('clip').open) return;
  if (document.fullscreenElement) await document.exitFullscreen();
  pendingId = job.id;
  const details =
    '程序  ' + job.program + '\n目录  ' + job.cwd + '\n参数  ' + JSON.stringify(job.args, null, 2);
  const allow = await confirmBox(
    '允许在 Mac 上运行一次？',
    '程序会以你的 Mac 用户权限运行，可能读写其他文件或连接网络。仅批准你刚发起并核对过的请求。90 秒后自动拒绝。',
    '允许一次',
    details,
    '拒绝',
  );
  if (pendingId !== job.id) return;
  await action('answer', { id: job.id, allow });
  toast(allow ? '已批准本次任务' : '已拒绝本次任务');
}
function netShort(label, ok) {
  text('netShort', label);
  text('hudNet', label);
  $('deskNet').classList.toggle('ok', ok === true);
  $('deskNet').classList.toggle('fail', ok === false);
}
function showNet(result) {
  netShort(result ? result.node || '已连通' : '代理异常', !!result);
  lastNet = Date.now();
  badge('netState', result ? '已连通' : '连接失败', !!result);
  const at = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  text('heroNet', !result ? '检测未通过' : result.node ? '已连接 · ' + result.node : '已连接');
  text(
    'netTest',
    result
      ? (result.node ? '测试节点 ' + result.node : '代理可用') + ' · ' + at
      : '检查代理端口及线路 · ' + at,
  );
}
async function checkNet(feedback = false) {
  if (proxyBusy) return;
  if (!data?.guest?.forward) {
    if (feedback) toast('请先启动工作舱或重连 SSH', true);
    return;
  }
  proxyBusy = true;
  badge('netState', '检测中');
  const port = data.settings.proxy;
  try {
    const result = await action('probe');
    if (data?.guest?.forward && port === data.settings.proxy) showNet(result);
    if (feedback) toast('容器内 HTTPS 请求已通过');
  } catch {
    if (data?.guest?.forward) showNet(null);
    if (feedback) toast('未能通过代理访问测试网站', true);
  } finally {
    proxyBusy = false;
  }
}
const gib = (bytes) => (bytes / 1024 ** 3).toFixed(2);
function bar(id, pct) {
  $(id).style.width = Math.min(100, Math.max(0, pct)) + '%';
}
const homePath = (s) => s.replace(/^\/Users\/[^/]+(?=\/)/, '~');
function redraw(d) {
  const { settings: c, guest: g, tools } = d;
  const ready = !!g?.display;
  if (g) document.body.classList.toggle('native', !!g.native);
  const connecting = !ready && Date.now() - connectAt < 6800;
  badge(
    'running',
    ready ? '运行中' : connecting ? '连接中' : g ? '桌面未就绪' : '未连接',
    ready ? true : undefined,
  );
  badge('sshState', g ? '已连接' : '未连接', !!g);
  text('specs', 'Debian 13  ·  ' + c.cpu + ' 核  ·  ' + c.ram / 1024 + ' GB');
  $('enter').firstChild.textContent = ready ? '打开桌面 ' : connecting ? '正在连接… ' : '启动工作舱 ';
  $('enter').disabled = connecting;
  text('ram', g ? gib(g.memory) + ' / ' + c.ram / 1024 + ' GB' : '—');
  text('live', ready ? '实时更新' : '暂无数据');
  bar('ramBar', g ? (100 * g.memory) / (c.ram * 1024 ** 2) : 0);
  const t = performance.now();
  if (g && cpuSample && g.cpu >= cpuSample.value && t - cpuSample.t > 100) {
    const rate = Math.max(
      0,
      Math.min(100, (g.cpu - cpuSample.value) / (10 * (t - cpuSample.t) * c.cpu)),
    );
    bar('cpuBar', rate);
    text('cpu', rate.toFixed(1) + '%  /  ' + c.cpu + ' 核');
  } else if (!g || !cpuSample) {
    bar('cpuBar', 0);
    text('cpu', g ? '采样中' : '—');
  }
  cpuSample = g ? { t, value: g.cpu } : null;
  if (!g?.forward) {
    lastNet = 0;
    netShort('待连接');
    badge('netState', '等待通道');
    text('heroNet', '待连接');
    text('netTest', '等待 SSH 转发就绪');
  } else if (Date.now() - lastNet > 120000) checkNet();
  if ($('desk').hidden === false && !rfb && g?.display && !reconnectTimer) connect().catch(problem);
  if (!ready && page === 'desk' && !rfb) {
    $('deskNotice').hidden = false;
    $('deskNotice').querySelector('button').hidden = connecting;
    text('displayStatus', connecting ? '正在连接工作舱…' : '桌面未运行');
  }
  updateTasks(g);
  text('version', 'AgentBox v' + d.version);
  text(
    'toolCount',
    d.busy ? '正在 Mac 上运行任务' : c.jobs ? tools.length + ' 个可用工具 · 逐次确认' : '已暂停接收任务',
  );
  text(
    'sysInfo',
    '时区 ' + c.timezone + '。停止后保留项目文件和用户数据。退出控制台会断开代理和 SSH 通道。',
  );
  $('jobs').checked = c.jobs;
  if (JSON.stringify(c) !== applied) {
    if (applied) {
      $('comparison').hidden = true;
      text('compareHint', '设置已更新。点击「对比线路」重新检查 Mac 和工作舱的响应。');
    }
    applied = JSON.stringify(c);
    for (const k of ['cpu', 'ram', 'scale']) $('settingsForm').elements[k].value = c[k] ?? 2;
    $('proxyForm').elements.port.value = c.proxy;
    for (const id of ['work', 'inbox']) {
      const label = homePath(c[id]);
      text(id + 'Path', label);
      $('settingsForm').elements[id].value = label;
    }
    text('sshCmd', d.shell);
    $('tools').replaceChildren(
      ...tools.map((t) => {
        const el = document.createElement('code');
        el.textContent = t;
        return el;
      }),
    );
  }
  text('stopBtn', g ? '停止工作舱' : '启动工作舱');
  $('stopBtn').dataset.act = g ? 'stop' : 'start';
  $('stopBtn').className = g ? 'warn' : 'dark';
  approval(d.pending).catch(problem);
}
async function update() {
  if (locked || polling) return;
  polling = true;
  try {
    const first = !data;
    data = await api();
    if (first) {
      $('main').hidden = false;
      navigate();
    }
    redraw(data);
  } catch (e) {
    if (!locked) {
      badge('running', '已断开', false);
      if (!data) lock();
      else if (e.message !== 'Failed to fetch') problem(e);
    }
  } finally {
    polling = false;
  }
}
function navigate() {
  if (!data || locked) return;
  if (!$('toast').classList.contains('error')) {
    clearTimeout(toastTimer);
    $('toast').hidden = true;
  }
  const id = location.hash.slice(1);
  page = ['overview', 'desk', 'share', 'link', 'settings'].includes(id) ? id : 'desk';
  menu(false);
  if (page !== 'desk' && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  for (const e of els('main section')) e.hidden = e.id !== page;
  for (const a of els('nav a')) a.classList.toggle('selected', a.hash === '#' + page);
  document.body.classList.toggle('view', page === 'desk');
  if (page === 'desk') {
    if (data.guest?.display && !rfb) connect().catch(problem);
    else if (!rfb) {
      $('deskNotice').hidden = false;
      text('displayStatus', '等待桌面');
    }
  } else disconnect();
  window.scrollTo(0, 0);
}
function disconnect() {
  navId++;
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  clipText = '';
  screenOnline = false;
  $('dockZone').hidden = true;
  if (rfb) {
    const client = rfb;
    rfb = null;
    client.disconnect();
  }
}
async function connect() {
  disconnect();
  if (page !== 'desk' || locked) return;
  const id = navId;
  text('displayStatus', '正在连接桌面…');
  $('deskNotice').hidden = false;
  $('deskNotice').querySelector('button').hidden = true;
  const ticket = await api('ticket', {});
  if (id !== navId || page !== 'desk') return;
  $('canvas').replaceChildren();
  const r = (rfb = new WorkbenchRFB($('canvas'), 'ws://' + location.host + '/display/' + ticket, {
    shared: true,
  }));
  r.bridge = true;
  r.density = data.guest?.scale || 1;
  r.scaleViewport = true;
  r.resizeSession = true;
  r.qualityLevel = 9;
  r.compressionLevel = 2;
  r.addEventListener('connect', () => {
    if (rfb === r) {
      screenOnline = true;
      text('displayStatus', '桌面已连接');
      $('deskNotice').hidden = true;
      updateTasks(data.guest);
      r.focus();
    }
  });
  r.addEventListener('clipboard', (e) => {
    if (rfb === r) clipText = e.detail.text;
  });
  r.addEventListener('disconnect', () => {
    if (rfb !== r || id !== navId) return;
    rfb = null;
    screenOnline = false;
    $('deskNotice').hidden = false;
    $('dockZone').hidden = true;
    text('displayStatus', '正在重连…');
    if (page === 'desk' && !locked)
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (data.guest?.display && !rfb) connect().catch(problem);
        else $('deskNotice').hidden = false;
      }, 1600);
  });
}

function renderNetwork(results) {
  const container = $('comparison');
  const row = (values, kind) => {
    const el = document.createElement('div');
    el.className = 'compareRow ' + kind;
    values.forEach((v, i) => {
      const label = document.createElement(i === 0 ? 'b' : 'span');
      if (typeof v === 'string') label.textContent = v;
      else {
        label.className = v.response ? (v.status >= 400 ? 'limited' : 'responded') : 'unavailable';
        label.textContent = v.message;
        if (v.ms !== null) {
          const ms = document.createElement('small');
          ms.textContent = (v.ms / 1000).toFixed(2) + ' 秒';
          label.append(ms);
        }
      }
      el.append(label);
    });
    return el;
  };
  container.replaceChildren(
    row(['检查入口', 'Mac 指定代理', 'Docker 工作舱', '结果解读'], 'titles'),
    ...results.map((r) => row([r.name, r.mac, r.guest, r.note], 'detail')),
  );
  container.hidden = false;
  const n = results.filter((x) => x.mac.response && x.guest.response).length;
  text(
    'compareHint',
    n +
      ' / ' +
      results.length +
      ' 个入口两边均有响应 · ' +
      new Date().toLocaleTimeString('zh-CN', { hour12: false }) +
      '。仅测试匿名请求，不能判断账号或模型能否使用。',
  );
}
function renderChecks(results) {
  const ok = results.filter((x) => x.pass).length;
  text(
    'checkSummary',
    ok +
      ' / ' +
      results.length +
      ' 项通过 · ' +
      new Date().toLocaleTimeString('zh-CN', { hour12: false }),
  );
  $('checks').replaceChildren(
    ...results.map((test) => {
      const row = document.createElement('div');
      row.className = 'line';
      const badge = document.createElement('span');
      badge.className = 'badge ' + (test.pass ? 'good' : 'bad');
      badge.textContent = test.pass ? '通过' : '异常';
      const label = document.createElement('b');
      label.textContent = test.name;
      const info = document.createElement('small');
      info.textContent = test.note || '';
      row.append(badge, label, info);
      return row;
    }),
  );
  toast(
    ok === results.length ? '全部自检通过' : '有 ' + (results.length - ok) + ' 项需要检查',
    ok !== results.length,
  );
}
async function task(msg, work, buttons = []) {
  if (busy) {
    toast('上一项操作还在进行');
    return;
  }
  busy = true;
  for (const btn of buttons) btn.disabled = true;
  if (msg) toast(msg);
  try {
    await work();
    await update();
  } catch (e) {
    problem(e);
  } finally {
    busy = false;
    for (const btn of buttons) btn.disabled = false;
  }
}
async function start() {
  connectAt = Date.now();
  lastNet = 0;
  await action('start');
  await update();
  toast('工作舱已启动');
}
async function act(b) {
  const op = b.dataset.act;
  if (b.dataset.find) return action('find', { dir: b.dataset.find });
  if (b.dataset.launch) {
    b.blur();
    if (b.closest('#miniApps')) $('dockZone').classList.add('rest');
    return task(
      '',
      async () => {
        if (!data.guest) await start();
        location.hash = 'desk';
        const id = b.dataset.launch;
        const existing = data.guest?.windows?.find((w) => w.app === id);
        if (existing && b.closest('#miniApps')) await action('activate', { id: existing.id });
        else await action('launch', { app: id });
        setTimeout(update, 400);
        rfb?.focus();
      },
      [b],
    );
  }
  switch (op) {
    case 'menu':
      menu($('hud').hidden);
      break;
    case 'workspace':
      return action('find', { dir: 'work' });
    case 'keys':
      $('keys').showModal();
      break;
    case 'dismissKeys':
      $('keys').close();
      rfb?.focus();
      break;
    case 'hide':
      await action('hide');
      await update();
      rfb?.focus();
      break;
    case 'activate':
      await action('activate', { id: b.dataset.id });
      rfb?.focus();
      await update();
      break;
    case 'enter':
    case 'start':
      if (!data.guest?.display) await task('正在启动 Docker 工作舱…', start, [b]);
      if (data.guest) location.hash = 'desk';
      break;
    case 'check':
      if (!data.guest) {
        toast('先启动工作舱，再运行自检', true);
        return;
      }
      location.hash = 'link';
      return task(
        '正在检查各项服务…',
        async () => {
          text('checkSummary', '正在检查…');
          try {
            renderChecks(await action('check'));
          } catch (e) {
            text('checkSummary', '未能完成');
            throw e;
          }
          checkNet();
        },
        [...els('[data-act=check]')],
      );
    case 'diagnose':
      return task(
        '',
        async () => {
          $('comparison').hidden = true;
          text('compareHint', '正在比较 Mac 和 Docker 的请求，通常需要几秒…');
          try {
            renderNetwork(await action('diagnose'));
          } catch (e) {
            text('compareHint', '未能完成检查，请查看 SSH 和本机代理状态。');
            throw e;
          }
        },
        [b],
      );
    case 'probe':
      return checkNet(true);
    case 'copySSH': {
      try {
        await navigator.clipboard.writeText($('sshCmd').textContent);
        toast('SSH 命令已复制');
      } catch {
        const range = document.createRange();
        range.selectNodeContents($('sshCmd'));
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        toast('按 ⌘C 复制已选命令');
      }
      break;
    }
    case 'shell':
      return action('shell');
    case 'demo':
      return task(
        'Mac 正在生成测试视频…',
        async () => {
          const f = await action('demo');
          text('demoLog', '已保存到项目文件夹 · ' + f);
          $('demoLog').hidden = false;
          toast('已生成测试视频');
        },
        [b],
      );
    case 'stop':
      if (
        await confirmBox(
          '停止工作舱？',
          '请先保存工作。未保存的窗口和舱内任务将关闭，数据卷与共享文件保留。',
          '停止',
        )
      )
        return task(
          '正在停止工作舱…',
          async () => {
            await action('stop');
            toast('工作舱已停止');
          },
          [b],
        );
      break;
    case 'exit':
      if (
        await confirmBox(
          '退出本机控制台？',
          '工作舱将保留当前运行状态。桌面连接、代理和本机任务通道会中断。',
          '退出',
        )
      ) {
        await action('exit');
        lock();
      }
      break;
    case 'reconnect':
      return task(
        '正在重连 SSH…',
        async () => {
          lastNet = 0;
          await action('reconnect');
          toast('SSH 已重新连接');
        },
        [b],
      );
    case 'refresh':
      return connect();
    case 'full':
      if (document.fullscreenElement) return document.exitFullscreen();
      if ($('desk').requestFullscreen) return $('desk').requestFullscreen();
      $('desk').classList.toggle('expanded');
      break;
    case 'paste':
      $('clip').querySelector('textarea').value = '';
      $('clip').showModal();
      $('clip').querySelector('textarea').select();
      break;
    case 'dismiss':
      $('clip').close();
      rfb?.focus();
      break;
    case 'send': {
      const content = $('clip').querySelector('textarea').value;
      if (!rfb || !content) {
        toast('请确认桌面已连接并填写文字', true);
        return;
      }
      await action('clipboard', { mode: 'set', text: content });
      $('clip').close();
      rfb.focus();
      toast('已放入舱内剪贴板，用 Ctrl + V 粘贴，终端用 Ctrl + Shift + V');
      break;
    }
    case 'take': {
      const value = await action('clipboard', { mode: 'get' });
      if (!value) {
        toast('工作舱的剪贴板中没有文字', true);
        return;
      }
      $('clip').querySelector('textarea').value = value;
      try {
        await navigator.clipboard.writeText(value);
        $('clip').close();
        rfb?.focus();
        toast('文字已复制到 Mac');
      } catch {
        $('clip').querySelector('textarea').select();
        toast('请按 ⌘C 复制选中的文字');
      }
      break;
    }
  }
}
document.addEventListener('pointermove', (e) => {
  if (e.clientY < innerHeight - 8 && $('dockZone').classList.contains('compact'))
    $('dockZone').classList.remove('rest');
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act],button[data-launch],button[data-find]');
  if (b?.dataset.act !== 'menu') menu(false);
  if (b) act(b).catch(problem);
});
$('settingsForm').onsubmit = async (e) => {
  e.preventDefault();
  const c = Object.fromEntries(new FormData(e.target));
  const home = data.settings.work.match(/^\/Users\/[^/]+(?=\/)/)?.[0];
  for (const id of ['work', 'inbox']) if (home && c[id].startsWith('~/')) c[id] = home + c[id].slice(1);
  c.ram = Number(c.ram);
  c.cpu = Number(c.cpu);
  c.scale = Number(c.scale);
  if (Object.keys(c).every((k) => c[k] === data.settings[k])) {
    toast('当前设置没有变化');
    return;
  }
  if (
    await confirmBox(
      '应用设置并重建工作舱？',
      '请先保存所有工作。项目文件和用户数据卷会保留，在容器系统目录中自行安装的软件会丢失。',
      '应用并重启',
    )
  )
    await task(
      '正在应用设置…',
      async () => {
        await action('settings', { confirm: true, ...c });
        toast('新配置已生效');
      },
      [e.target.querySelector('button')],
    );
};
$('proxyForm').onsubmit = async (e) => {
  e.preventDefault();
  const port = Number(e.target.elements.port.value);
  if (port === data.settings.proxy) return checkNet(true);
  if (!data.guest) {
    toast('请先启动工作舱', true);
    return;
  }
  if (
    await confirmBox(
      '切换到端口 ' + port + '？',
      '会重新连接本工作舱的 SSH 通道，正在传输的请求可能被中断。Mac 的默认代理保持不变。',
      '验证并应用',
    )
  ) {
    await task(
      '正在验证新线路…',
      async () => {
        try {
          const result = await action('proxy', { port });
          showNet(result);
          toast('新线路已在工作舱内通过验证');
        } catch (e) {
          $('proxyForm').elements.port.value = data.settings.proxy;
          lastNet = 0;
          throw e;
        }
      },
      [e.target.querySelector('button')],
    );
  }
};
$('jobs').onchange = async (e) => {
  const enabled = e.target.checked;
  e.target.checked = !enabled;
  await task(
    '',
    async () => {
      await action('jobs', { enabled });
      toast(enabled ? '已开启逐次确认' : '已暂停接收 Mac 任务');
    },
    [e.target],
  );
};
imports({ token, toast, problem, action });
wireKeyboard({
  client: () => rfb,
  action,
  image: (blob) => api('clipboard-image', blob),
  onError: problem,
  notify: toast,
});
// Capture local controls before the invisible IME bridge sends keys to Linux.
document.addEventListener(
  'keydown',
  (e) => {
    if (page !== 'desk' || locked || e.isComposing || document.querySelector('dialog[open]')) return;
    const toggle = e.code === 'Space' && e.ctrlKey && e.altKey && !e.metaKey && !e.shiftKey;
    if (toggle || (e.key === 'Escape' && !$('hud').hidden)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      const open = toggle && $('hud').hidden;
      menu(open);
      if (!open) rfb?.focus();
    }
  },
  true,
);
document.addEventListener('fullscreenchange', () => {
  const container = document.fullscreenElement || document.body;
  container.append($('toast'), $('dropGuide'));
});
window.addEventListener('hashchange', navigate);
window.addEventListener('pagehide', disconnect);
window.addEventListener('pageshow', (e) => {
  if (e.persisted) navigate();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) update();
});
update();
setInterval(() => {
  if (!document.hidden || data?.pending) update();
}, 3000);
