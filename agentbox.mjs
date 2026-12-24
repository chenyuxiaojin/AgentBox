#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { current, folders, names, read, validName, imageTags } from './installer/config.mjs'
import { deploy, manage, status } from './installer/desktop.mjs'
import { doctor, openBrowser } from './installer/system.mjs'
import { wizard } from './installer/wizard.mjs'
import { shortcut } from './installer/shortcut.mjs'

const flags = Object.fromEntries(['name','proxy','scale','hostrun', ...folders.map(k => k + '-dir')].map(k => [k,{ type: 'string' }]))
for (const k of ['no-open','help','check','all']) flags[k] = { type: 'boolean' }

async function main() {
  const { values: v, positionals } = parseArgs({ options: flags, allowPositionals: true })
  const action = positionals[0] || 'start'
  if (v.help || action === 'help') return console.log(
    'node agentbox.mjs [start|setup|install|new|doctor|list|verify|stop|repair|update|config|rebuild] [--name 名称] [--no-open]\n' +
    '首次启动打开本机向导。已有混合端口可用 install --proxy 7890。新环境用 new --name work。\n' +
    'config 可选 --scale 1|2，--hostrun on|off，--code-dir /绝对路径 等。用 off 取消挂载。')
  if (positionals.length > 1 || !['start','setup','new','install','doctor','list','verify','check','stop','repair','update','config','rebuild'].includes(action))
    throw Error('命令无效，使用 node agentbox.mjs --help 查看。')
  if (v.all && (v.name || !['start','stop','verify','check'].includes(action))) throw Error('--all 仅用于启动、停止或检查所有环境。')
  if (v.proxy !== undefined && !['setup','new','install','start'].includes(action)) throw Error('更改代理请使用 setup。')
  if (v.check && action !== 'rebuild') throw Error('--check 仅用于检查重建需求。')
  if (action === 'doctor') return doctor()
  const all = names()
  if (action === 'list') {
    if (!all.length) return console.log('尚未安装桌面。')
    await doctor()
    for (const name of all) {
      const c = read(name)
      const info = await status(c)
      console.log(name === current() ? '*' : ' ', name, info.ready ? '运行中' : '未就绪', '端口', c.port)
    }
    return
  }
  let name = v.name || current()
  if (!v.name && action === 'new') {
    let n = all.length + 1
    do { name = 'desk-' + n++ } while (all.includes(name))
  }
  const changes = {}
  if (v.scale !== undefined) {
    if (!['1','2'].includes(v.scale)) throw Error('缩放只支持 1 或 2。')
    changes.scale = Number(v.scale)
  }
  if (v.hostrun !== undefined) {
    if (!['on','off'].includes(v.hostrun)) throw Error('Hostrun 只支持 on 或 off。')
    changes.hostrun = v.hostrun === 'on'
  }
  for (const key of folders) {
    const dir = v[key + '-dir']
    if (dir !== undefined) changes[key] = dir === 'off' ? '' : dir
  }
  if (action !== 'config' && Object.keys(changes).length) throw Error('修改共享目录、缩放或 Hostrun 请使用 config。')
  if (action === 'config' && !Object.keys(changes).length) throw Error('请指定要修改的设置。查看 node agentbox.mjs --help。')
  if (v.all && !all.length) throw Error('尚未安装桌面。')
  for (const target of v.all ? all : [validName(name)]) {
    const saved = read(target)
    const noOpen = !!v['no-open']
    if (v.check) {
      if (!saved) throw Error('尚未安装桌面。')
      const tags = imageTags()
      console.log(saved.desk.startsWith(tags.desk) && saved.net.startsWith(tags.net) ? '已使用本地当前镜像配方。' : '镜像配方已变化，可执行 rebuild。')
      continue
    }
    const options = { name: target, action, proxy: v.proxy, changes, noOpen }
    let result, viaPage = false
    if (['verify','check','stop','update'].includes(action)) {
      await doctor()
      result = await manage(action, target)
      if (action === 'stop') { console.log('已停止',target,'，文件保留。'); continue }
    } else {
      if (action === 'new' && saved && !saved.pending) throw Error('此名称已存在，原环境未更改。')
      viaPage = !v.proxy && (['setup','new'].includes(action) || (!saved && ['install','start'].includes(action)))
      if (viaPage && !saved && all.length && action !== 'new') throw Error('请用 list 查看原环境，或用 new 明确创建新环境。')
      if (viaPage) {
        await doctor(true)
        result = await wizard(options)
      } else {
        try { result = await deploy(options) }
        catch (err) {
          if (action !== 'start' || !saved || noOpen || !/^(HTTP|SOCKS5) 检查失败/.test(err.message)) throw err
          console.warn(err.message)
          viaPage = true
          result = await wizard({ ...options, action: 'setup' })
        }
      }
      if (!noOpen) {
        if (!viaPage) await openBrowser(result.url).catch(() => console.error('请用下方本机链接打开桌面。'))
        await shortcut().catch(() => console.warn('未添加快捷方式，仍可使用项目启动程序。'))
      }
    }
    console.log('验收通过 ·',result.name,'·',result.locale,result.zone)
    console.log('Claude Desktop', result.desktop, '·', result.code, '·', result.chrome)
    console.log('Claude in Chrome', result.extension || '已配置自动安装，首次打开 Chrome 后检查')
    console.log('本机桌面', result.url)
    if (!saved) console.log('首次打开 Claude 时若提示 Choose password for new keyring，请在新桌面内自行设置并记住独立的钥匙环密码，勿发给 AI。')
  }
}

console.log('AgentBox 学生版 · 基于 GoldCage，原作者 jidouqie（吉豆茄）· 非商业使用')
main().catch(error => { console.error(error.message); process.exitCode = 1 })
