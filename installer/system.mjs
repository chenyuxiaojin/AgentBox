import { spawn } from 'node:child_process'
import { existsSync, statfsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { proxyAddress, root } from './config.mjs'

export const windows = process.platform === 'win32'
const mac = process.platform === 'darwin'
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
  !/^(COMPOSE_|BUILDX_BUILDER$|DOCKER_DEFAULT_PLATFORM$|(?:http|https|all|no|ftp)_proxy$)/i.test(k)))
if (mac) env.PATH = [env.PATH, '/opt/homebrew/bin', '/usr/local/bin', join(homedir(), '.docker/bin'), '/Applications/Docker.app/Contents/Resources/bin'].join(':')

function clean(text) {
  return text.replace(/[\w+.-]+:\/\/\S+?@/g, '[已隐藏]@').replace(/([?&](?:token|key|sig|password)=)[^&\s]+/gi, '$1***')
}

// No shell. Limit retained logs for large Docker builds. Never forward raw logs to the setup site.
export function run(file, args, { timeout = 30_000, vars, verbose = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { env: { ...env, ...vars }, cwd: root, windowsHide: true, timeout, stdio: ['ignore','pipe','pipe'] })
    let out = '', err = ''
    child.stdout.on('data', data => { out = (out + data).slice(-65536); if (verbose) process.stdout.write(clean(String(data))) })
    child.stderr.on('data', data => { err = (err + data).slice(-8192); if (verbose) process.stderr.write(clean(String(data))) })
    child.on('error', reject)
    child.on('close', (code, signal) => {
      if (code === 0) resolve(out.trim())
      else reject(Object.assign(Error(signal ? file + ' 超时或被中断' : clean((err || out).trim().slice(-1000)) || file + ' 未通过检查'), { code }))
    })
  })
}
export const docker = (args, options) => run(windows ? 'docker.exe' : 'docker', args, options)

export function localDocker(endpoint) {
  if (!/^(unix:\/\/\/|npipe:\/\/)/.test(endpoint)) throw Error('当前 Docker 指向远程主机，请切回本机 Docker Desktop 的 Linux 引擎。')
}

export async function doctor(start = false, log = console.log) {
  let endpoint
  try {
    endpoint = await docker(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'])
  } catch (error) {
    if (error.code === 'ENOENT') throw Error('缺少 Docker Desktop，请先安装并完成首次打开。')
    throw error
  }
  if (env.DOCKER_HOST) localDocker(env.DOCKER_HOST)
  localDocker(endpoint)
  const version = await docker(['compose', 'version', '--short']).catch(() => '')
  if (!(parseInt(version.replace(/^v/, '')) >= 2)) throw Error('需要带 Compose v2 或更高版本的 Docker Desktop。')
  const info = () => docker(['info', '--format', '{{.OSType}} {{.Architecture}} {{.MemTotal}} {{.ServerVersion}}'], { timeout: 8000 }).catch(() => '')
  let result = await info()
  if (!result && start && (mac || windows)) {
    log('正在启动 Docker Desktop。首次使用请在电脑上完成系统授权和许可确认。')
    await launch(mac ? 'open' : join(env.ProgramFiles || 'C:\\Program Files', 'Docker', 'Docker', 'Docker Desktop.exe'), mac ? ['-g', '-a', 'Docker'] : []).catch(() => {})
    for (let end = Date.now() + 120000; !result && Date.now() < end;) {
      await delay(2000)
      result = await info()
    }
  }
  if (!result) throw Error('Docker 尚未就绪。请打开 Docker Desktop，完成首次授权，等引擎运行后重试。Windows 需启用 WSL 2 或 Hyper-V。')
  const [type, arch, bytes, engine] = result.split(' ')
  if (type !== 'linux' || !['x86_64','aarch64','amd64','arm64'].includes(arch)) throw Error('需要 Docker 的 Linux 引擎，架构为 x86_64 或 arm64。')
  if (parseInt(engine) < 28) throw Error('请更新 Docker Desktop 至引擎 28 或更新版本，保证本机端口隔离。')
  const disk = statfsSync(root)
  const gb = n => Math.round(n / 2 ** 30)
  log('Docker ' + engine + ' · ' + arch + ' · Compose ' + version + ' · 引擎内存 ' + gb(bytes) + ' GB · 项目所在磁盘剩余 ' + gb(disk.bavail * disk.bsize) + ' GB')
  if (gb(bytes) < 6) log('建议给 Docker 分配至少 6 GB 内存。')
  if (gb(disk.bavail * disk.bsize) < 15) log('首次构建建议预留 15 GB 可用空间。')
}

export async function checkProxy(proxy) {
  const { address } = proxyAddress(proxy)
  const curl = windows ? 'curl.exe' : 'curl'
  await Promise.all(['http','socks5h'].map(async protocol => {
    try {
      const status = await run(curl, ['-q','--silent','--show-error','--connect-timeout','6','--max-time','15',
        '--noproxy','','--proxy',protocol + '://' + address,'--output',windows ? 'NUL' : '/dev/null',
        '--write-out','%{http_code}','https://www.gstatic.com/generate_204'])
      if (status !== '204') throw Error()
    } catch (err) {
      if (err.code === 'ENOENT') throw Error('系统缺少 curl，请先安装 curl。')
      throw Error((protocol === 'http' ? 'HTTP' : 'SOCKS5') + ' 检查失败。请确认代理在运行、端口是 Mixed Port（混合端口），且能访问 www.gstatic.com。')
    }
  }))
}

export function launch(file, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { detached: true, windowsHide: true, stdio: 'ignore', env })
    child.once('error', reject)
    child.once('spawn', () => { child.unref(); resolve() })
  })
}
export async function openBrowser(url) {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/(?:#[a-f0-9]+)?$/.test(url)) throw Error('只允许打开本机桌面。')
  if (mac) {
    if (existsSync('/Applications/Google Chrome.app')) return launch('open', ['-na', 'Google Chrome', '--args', '--app=' + url, '--start-maximized'])
    return launch('open', [url])
  }
  if (windows) {
    for (const browser of ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']) {
      for (const dir of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean)) {
        const exe = join(dir, browser)
        if (existsSync(exe)) return launch(exe, ['--app=' + url, '--start-maximized'])
      }
    }
    return launch('rundll32.exe', ['url.dll,FileProtocolHandler', url])
  }
  return launch('xdg-open', [url])
}
