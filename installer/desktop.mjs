import { get } from 'node:http'
import { mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { composeEnv, folders, freePort, fresh, imageTags, locked, names, persist, project, proxyAddress, read, select, state } from './config.mjs'
import { docker, checkProxy, doctor } from './system.mjs'

export const url = c => 'http://127.0.0.1:' + c.port + '/'
const image = (c, service) => service === 'desktop' ? 'agentbox-student-desktop:' + c.desk : 'agentbox-student-gateway:' + c.net
const label = 'io.agentbox.owner'
function compose(c, args, options = {}) {
  return docker(['compose', '-p', project(c), '--env-file', 'installer/defaults.env', '-f', 'compose.portable.yaml',
    ...(c.dmi ? ['-f','compose.dmi.yaml'] : []), ...args], { vars: composeEnv(c), ...options })
}

async function ownsHome(c) {
  const volume = composeEnv(c).DATA_VOLUME
  const list = await docker(['volume','ls','-q','--filter','name=^' + volume + '$'])
  if (!list) return false
  const owner = await docker(['volume','inspect',volume,'--format','{{index .Labels "' + label + '"}}'])
  if (owner !== volume) throw Error('该数据卷属于其他安装，已停止操作。')
  return true
}

export async function status(c) {
  const filter = 'label=com.docker.compose.project=' + project(c)
  const fields = ['{{.ID}}','{{.Label "io.agentbox.owner"}}','{{.Label "com.docker.compose.service"}}','{{.State}}','{{.Status}}']
  const lines = await docker(['ps','-a','--filter',filter,'--format',fields.join('|')])
  const services = {}
  for (const line of lines.split('\n').filter(Boolean)) {
    const [id, owner, key, state, info] = line.split('|')
    if (owner !== composeEnv(c).DATA_VOLUME || !['net','desktop'].includes(key) || services[key])
      throw Error('Docker 项目名已被占用，未操作其他容器。')
    services[key] = { id, state, healthy: state === 'running' && info.endsWith('(healthy)') }
  }
  return { ...services, ready: !!(services.net?.healthy && services.desktop?.healthy) }
}

function localPage(c) {
  return new Promise((resolve, reject) => {
    const req = get(url(c), { agent: false, timeout: 8000 }, res => {
      res.resume()
      if (res.statusCode === 200) resolve()
      else reject(Error('本机桌面服务返回 ' + res.statusCode))
    })
    req.on('timeout', () => req.destroy(Error('本机桌面连接超时。')))
    req.on('error', reject)
  })
}

export async function verify(c) {
  const { ready, net, desktop } = await status(c)
  if (!ready) throw Error('桌面或网关未就绪，请运行启动程序。')
  const network = await docker(['inspect', '-f', '{{.HostConfig.NetworkMode}}', desktop.id])
  const bound = await docker(['port',net.id,'3000/tcp'])
  if (!network.startsWith('container:' + net.id) || bound !== '127.0.0.1:' + c.port)
    throw Error('网络隔离或端口绑定异常，已阻止自动打开。')
  const rules = await docker(['exec',net.id,'sh','-ec','ip link show tun0 >/dev/null; ip rule show | grep -q "sport 3000 lookup main"; ip6tables -S OUTPUT | head -1; iptables -S OUTPUT'])
  if (!rules.startsWith('-P OUTPUT DROP\n-P OUTPUT DROP\n') || !rules.includes('-o tun0 -j ACCEPT'))
    throw Error('网关缺少断网保护，请停止环境并修复。')
  await localPage(c)
  const result = await docker(['exec',desktop.id,'/usr/local/bin/box-verify'], { timeout: 65000 })
  return { name: c.name, url: url(c), ...JSON.parse(result) }
}

async function prepare(c, rebuild, progress) {
  for (const key of folders) {
    if (c[key] && !statSync(c[key], { throwIfNoEntry: false })?.isDirectory())
      throw Error('已授权的 ' + key + ' 目录不可用。请先恢复目录，或通过 config 取消共享。')
  }
  const missing = []
  for (const service of ['net','desktop']) {
    if (rebuild || !(await docker(['image','ls','-q',image(c,service)]))) missing.push(service)
  }
  if (missing.length) {
    progress(2, '正在准备桌面镜像，首次下载约需数 GB。可在安装终端查看进度。')
    try {
      await compose(c, ['build', ...(rebuild ? ['--pull','--no-cache'] : []), ...missing], { verbose: true, timeout: 3600000 })
    } catch {
      throw Error('镜像构建失败。请检查 Docker 能否拉取 ghcr.io 和 lscr.io 镜像、代理是否允许本机 Docker 访问，以及磁盘空间。可原样重试。')
    }
  }
  c.dmi = (await docker(['run','--rm','--network','none','--entrypoint','/bin/sh',image(c,'net'),
    '-c','if test -d /sys/devices/virtual/dmi/id; then echo yes; fi'])) === 'yes'
  await compose(c, ['config','--quiet'])
}

async function backup(c, progress) {
  progress(2, '正在备份当前桌面数据。')
  const dir = join(state,'backups')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = c.name + '-' + Date.now() + '.tar'
  await docker(['run','--rm','--network','none','--entrypoint','/bin/sh',
    '-v',composeEnv(c).DATA_VOLUME + ':/data:ro','-v',dir + ':/backup',
    image(c,'desktop'),'-ec','umask 077; tar cf "/backup/$1" -C /data .; tar tf "/backup/$1" >/dev/null','sh',file], { timeout: 1800000 })
  console.log('已备份到 .agentbox/backups/' + file + '，请勿分享。')
}

async function up(c, force, resume = false, progress) {
  const args = resume ? ['start'] : ['up','-d','--no-build', ...(force ? ['--force-recreate'] : [])]
  // Show only the size of the private download, never its directory or logs.
  let last = '', running = true
  const probe = c.pending && progress && setInterval(async () => {
    const size = await compose(c, ['exec','-T','desktop','sh','-c',
      'if test -x /config/.local/bin/claude; then echo ready; else du -sm /config/.local/share/claude/versions/.agentbox.* 2>/dev/null | cut -f1; fi'],
      { timeout: 5000 }).catch(() => '')
    if (!running || !size || size === last) return
    last = size
    if (size === 'ready') progress(3, 'Claude Code 已安装，正在启动图形桌面')
    else if (/^\d+$/.test(size)) progress(3, '首次下载 Claude Code，已接收约 ' + size + ' MB。请保持代理和安装终端运行。')
  }, 8000)
  try {
    await compose(c, [...args, '--wait','--wait-timeout','1200'], { timeout: 1230000, verbose: true })
  } finally {
    running = false
    clearInterval(probe)
  }
}
const stop = c => compose(c, ['stop','-t','30'], { timeout: 100000 })

// One transaction for the local page, double-click launchers and unattended CLI.
export function deploy(options, progress = (_, message) => console.log(message)) {
  return locked(async () => {
    const { name, action = 'start', proxy, changes = {} } = options
    const old = read(name)
    const rebuild = action === 'rebuild'
    if (action === 'new' && old && !old.pending) throw Error('此名称已有环境，请直接启动，或使用其他名称。')
    if (!old && names().length && action !== 'new') throw Error('没有这个环境。请用 list 查看已有名称，或用 new 明确新建。')
    if (!old && !['install','new','start','setup'].includes(action)) throw Error('请先安装桌面。')
    const address = proxyAddress(proxy || old?.proxy || '').display
    const c = old ? { ...old, ...changes, proxy: address } : await fresh(name, address)
    const changing = !!old && (old.proxy !== address || Object.keys(changes).length)
    if (changing && !old.pending && !['setup','config'].includes(action)) throw Error('此环境已经绑定其他代理。请用 setup 明确更改并重启。')
    progress(0, '检查 Docker 和本机资源')
    await doctor(true)
    const before = await status(c)
    const home = await ownsHome(c)
    if (old && !home) throw Error('找不到原数据卷。请确认 Docker 使用原来的本机引擎，未创建空白桌面。')
    if (!old && (home || before.net || before.desktop)) throw Error('环境标识冲突，请重试。')
    progress(1, '测试 HTTP 和 SOCKS5 混合端口')
    await checkProxy(address)
    const force = !!(changing || rebuild || action === 'repair')
    const resume = !force && before.net && before.desktop
    if (!before.ready || force || action === 'setup' || old?.pending) {
      if (before.net?.state !== 'running' && !(await freePort(c.port))) throw Error('桌面端口被其他软件占用，关闭冲突的软件后重试。')
      if (action === 'repair') Object.assign(c, imageTags())
      if (rebuild) {
        const rev = Date.now().toString(16)
        c.desk = imageTags().desk + rev
        c.net = imageTags().net + rev
      }
      await prepare(c, rebuild, progress)
      if (!old) {
        const volume = composeEnv(c).DATA_VOLUME
        await docker(['volume','create','--label',label + '=' + volume,volume])
        if (!(await ownsHome(c))) throw Error('无法创建本机数据卷。')
        c.pending = true
        const first = names().length === 0
        persist(c)
        if (first) select(name)
      } else if (old.pending) {
        persist(c)
      }
      if (rebuild) {
        await stop(old)
        try { await backup(old, progress) }
        catch (err) {
          if (before.ready) await up(old, true)
          throw err
        }
      }
      progress(3, '启动独立网关和桌面，按出口地区设置语言与时区')
      try {
        if (resume && (action === 'setup' || old.pending || before.net.state !== 'running' && before.desktop.state === 'running'))
          await stop(c)
        await up(c, force, resume, progress)
        progress(4, '检查图形界面、Claude Code、Claude Desktop、Chrome 和实际联网')
        const result = await verify(c)
        delete c.pending
        persist(c)
        select(c.name)
        return result
      } catch (err) {
        if (old && !old.pending && force) {
          await stop(c).catch(() => {})
          if (before.ready) await up(old, true).catch(() => console.error('原配置已保留，自动重启未成功。'))
        }
        console.error(err.message)
        const detail = /^(桌面无法通过网关|Claude Code 尚未安装|网关缺少|本机桌面|网络隔离)/.test(err.message)
          ? err.message : '请检查代理、出口地区检测及安装终端的提示。'
        throw Error('桌面未通过验收。' + detail + ' 数据已保留，可直接重试。')
      }
    }
    progress(4, '复用原桌面，核验应用与网络')
    const result = await verify(c)
    select(c.name)
    return result
  })
}

export async function manage(action, name) {
  return locked(async () => {
    const c = read(name)
    if (!c) throw Error('找不到这个环境。')
    const info = await status(c)
    if (action === 'stop') return stop(c)
    if (!info.ready) throw Error('请先启动此桌面。')
    if (action === 'backup') {
      if (!(await ownsHome(c))) throw Error('找不到原数据卷。')
      await stop(c)
      try { await backup(c, () => {}) } finally { await up(c, false, true) }
      await localPage(c)
      return { name, url: url(c) }
    }
    if (action === 'update') await compose(c, ['exec','-T','desktop','box-update'], { timeout: 1800000, verbose: true })
    return verify(c)
  })
}
