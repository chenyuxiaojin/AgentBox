import { randomBytes, createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { isIPv4, createServer } from 'node:net'
import { join, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const state = join(root, '.agentbox')
export const current = () => existsSync(join(state, 'current')) ? validName(readFileSync(join(state, 'current'), 'utf8').trim()) : 'default'
export const names = () => existsSync(state) ? readdirSync(state).filter(f => f.endsWith('.json')).map(f => validName(f.slice(0, -5))) : []

export function validName(name) {
  if (typeof name !== 'string' || !/^[a-z][a-z0-9-]{0,23}$/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d|all)$/.test(name))
    throw Error('环境名称以小写字母开头，最多 24 位，只用小写字母、数字或短横线。')
  return name
}

export function proxyAddress(value) {
  const match = /^(?:(\d{1,3}(?:\.\d{1,3}){3}):)?([1-9]\d{0,4})$/.exec(String(value).trim())
  if (!match || +match[2] > 65535) throw Error('请填本机混合端口（1–65535），不要输入订阅、网址或密码。')
  const ip = match[1] || '127.0.0.1'
  if (!isIPv4(ip) || !/^(127\.0\.0\.1$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip))
    throw Error('只支持本机端口或你授权的局域网代理，例如 192.168.1.10:7890。')
  const host = ip === '127.0.0.1' ? '' : ip
  return { host, port: +match[2], address: ip + ':' + match[2], display: host ? match[0] : match[2] }
}

export const folders = ['code', 'skills', 'desktop', 'downloads']
export function validate(config, name) {
  if (config.name !== validName(name) || !/^[a-f0-9]{16}$/.test(config.id) ||
      !Number.isInteger(config.port) || config.port < 1024 || config.port > 65535 ||
      ![1, 2].includes(config.scale) || (config.memory !== undefined && ![2,4,6,8].includes(config.memory)) ||
      typeof config.hostrun !== 'boolean' || typeof config.proxy !== 'string' ||
      !['desk', 'net'].every(k => /^[a-f0-9]{12,32}$/.test(config[k])))
    throw Error('本地配置损坏，已停止以保护原环境。请恢复 .agentbox 的备份。')
  proxyAddress(config.proxy)
  for (const key of folders) {
    const path = config[key]
    if (path && (!isAbsolute(path) || /[\r\n\0,]/.test(path) || path.slice(process.platform === 'win32' ? 2 : 0).includes(':')))
      throw Error('共享目录必须是本机绝对路径，且不能包含逗号或换行。')
  }
  return config
}

export function read(name) {
  const path = join(state, validName(name) + '.json')
  return existsSync(path) ? validate(JSON.parse(readFileSync(path, 'utf8')), name) : null
}

function save(file, text) {
  const path = join(state, file)
  writeFileSync(path + '.tmp', text + '\n', { mode: 0o600 })
  renameSync(path + '.tmp', path)
}
export const select = name => save('current', validName(name))
export const persist = config => save(validName(config.name) + '.json', JSON.stringify(validate(config, config.name), null, 2))

// Serialize project changes across double-clicks and AI retries. Never expire a live build.
export async function locked(fn) {
  mkdirSync(state, { recursive: true, mode: 0o700 })
  const lock = join(state, 'busy')
  try {
    writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const pid = Number(readFileSync(lock, 'utf8'))
    if (pid > 0) {
      try { process.kill(pid, 0) } catch (e) {
        if (e.code === 'ESRCH') { unlinkSync(lock); return locked(fn) }
      }
    }
    throw Error('已有安装或启动任务在运行。请回到之前的窗口查看。')
  }
  try { return await fn() } finally { unlinkSync(lock) }
}

export async function freePort(port) {
  return new Promise(resolve => {
    const server = createServer().unref()
    server.on('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
  })
}

export async function fresh(name, proxy) {
  const used = new Set(names().map(n => read(n).port))
  let port = 13200
  while (used.has(port) || !(await freePort(port))) {
    if (++port > 14200) throw Error('没有可用的本地桌面端口。')
  }
  return { name: validName(name), proxy: proxyAddress(proxy).display, port, id: randomBytes(8).toString('hex'),
    scale: process.platform === 'darwin' ? 2 : 1, memory: 4, hostrun: false, ...imageTags() }
}

// Do not hash any private local overrides or use moving "latest" tags for saved environments.
export function imageTags() {
  function digest(dir, files) {
    const hash = createHash('sha256')
    function add(relative) {
      const path = resolve(root, dir, relative)
      if (statSync(path).isDirectory()) return readdirSync(path).sort().forEach(file => add(relative + '/' + file))
      hash.update(relative).update('\0').update(readFileSync(path)).update('\0')
    }
    files.forEach(add)
    return hash.digest('hex').slice(0, 16)
  }
  return { net: digest('proxy', ['Dockerfile', 'start.sh', 'sing-box.json.example']),
    desk: digest('desktop', ['Dockerfile', 'keysync/im-keysync.c', 'root']) }
}

export function project(c) { return 'ab-student-' + c.id }
export function composeEnv(c) {
  validate(c, c.name)
  const p = proxyAddress(c.proxy)
  return {
    PROXY_URL: 'http://' + (p.host || 'host.docker.internal') + ':' + p.port,
    PROXY_IP: p.host, PROXY_PORT: String(p.port), NET_TAG: c.net, DESK_TAG: c.desk,
    DATA_VOLUME: 'home-' + c.id, BOX_HOSTNAME: 'desktop-' + c.id.slice(0, 8),
    HOSTRUN: c.hostrun ? '1' : '0', DESKTOP_PORT: String(c.port), UI_TITLE: 'AgentBox · ' + c.name,
    BOX_SCALE: String(c.scale), MEM_LIMIT: (c.memory || 6) + 'g', DATA_DIR: '',
    ...Object.fromEntries(folders.map(k => [k.toUpperCase() + '_DIR', c[k] || '']))
  }
}
