import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { read, proxyAddress } from './config.mjs'
import { deploy } from './desktop.mjs'
import { openBrowser } from './system.mjs'

const assets = new Map([
  ['/', ['index.html','text/html']],
  ['/mark.svg', ['../../desktop/root/opt/agentbox/desktop/mark.svg','image/svg+xml']],
  ['/style.css', ['style.css','text/css']],
  ['/setup.js', ['setup.js','text/javascript']]
])

export async function serve(options, install = deploy) {
  const token = randomBytes(24).toString('hex')
  const existing = read(options.name)
  let origin, timer, done
  const finished = new Promise(resolve => { done = resolve })
  const state = { name: options.name, saved: existing?.proxy || '', phase: 'form' }
  function close() {
    clearTimeout(timer)
    server.close()
    done(state.result)
  }
  function expire(ms) {
    clearTimeout(timer)
    timer = setTimeout(close, ms)
  }
  const server = createServer(async (req, res) => {
    const headers = {
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'",
      'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY'
    }
    const reply = (code, data = {}, type = 'application/json') => {
      res.writeHead(code, { ...headers, 'Content-Type': type + '; charset=utf-8' })
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data))
    }
    if ('http://' + req.headers.host !== origin) return reply(403)
    if (req.method === 'GET' && req.url === '/favicon.ico') return reply(204)
    if (req.method === 'GET' && assets.has(req.url)) {
      const [path, type] = assets.get(req.url)
      try { return reply(200, readFileSync(new URL('./web/' + path, import.meta.url)), type) }
      catch { return reply(404) }
    }
    if (req.method !== 'POST' || !['/state','/install'].includes(req.url)) return reply(404)
    if (req.headers.origin !== origin || req.headers.authorization !== 'Bearer ' + token ||
        req.headers['content-type'] !== 'application/json') return reply(403)
    if (req.url === '/state') {
      if (state.result) expire(3000)
      return reply(200, state)
    }
    if (!(Number(req.headers['content-length']) <= 256)) return reply(413)
    let proxy
    try {
      let body = ''
      for await (const chunk of req) body += chunk
      const input = JSON.parse(body)
      if (typeof input.proxy !== 'string') throw Error()
      proxy = proxyAddress(input.proxy).display
    } catch { return reply(400, { message: '请填混合端口，范围 1 到 65535。请勿输入订阅或密码。' }) }
    if (state.phase !== 'form') return reply(409)
    clearTimeout(timer)
    Object.assign(state, { phase: 'install', stage: 0, message: '正在准备' })
    reply(202, state)
    try {
      state.result = await install({ ...options, proxy }, (stage, message) => {
        Object.assign(state, { stage, message })
        console.log(message)
      })
      state.phase = 'done'
      expire(60000)
    } catch (err) {
      console.error(err.message)
      state.phase = 'form'
      state.message = /^[\u4e00-\u9fa5]|^(HTTP|SOCKS5|Docker |Claude )/.test(err.message)
        ? err.message.slice(0, 240) : '安装遇到问题，请在本机终端查看详情后重试。'
      expire(30 * 60000)
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://127.0.0.1:' + server.address().port
  expire(30 * 60000)
  return { url: origin + '/#' + token, finished, close }
}

export async function wizard(options, install) {
  const page = await serve(options, install)
  console.log('请在本机窗口填写混合端口。没有代理时，选择「还没有代理」查看建议。')
  const show = () => console.log('仅在本机打开此一次性安装页（不要转发） ' + page.url)
  if (options.noOpen) show()
  else await openBrowser(page.url).catch(show)
  const result = await page.finished
  if (!result) throw Error('安装页已过期，请重新启动。')
  return result
}
