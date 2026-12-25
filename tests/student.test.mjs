import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { proxyAddress, validate, validName, imageTags, composeEnv, root, freePort } from '../installer/config.mjs'
import { localDocker, docker } from '../installer/system.mjs'
import { serve } from '../installer/wizard.mjs'

const c = { name: 'qa', id: 'b123456789abcde0', port: 13200, proxy: '7890', scale: 1, hostrun: false, ...imageTags() }
test('安装包内置 AgentBox 原图和桌面入口，不需要再下载壁纸', () => {
  const files = join(root, 'desktop/root')
  const theme = join(files, 'opt/agentbox/desktop')
  assert.equal(createHash('sha256').update(readFileSync(join(theme,'nightshift.png'))).digest('hex'),
    'da5345abad2c7ff8c3c373d987426056fda503732b5b0883d9589f412259f5e9')
  const panel = readFileSync(join(files,'defaults/xfce/xfce4-panel.xml'),'utf8')
  const menu = readFileSync(join(theme,'whiskermenu.rc'),'utf8').match(/^favorites=(.*)$/m)[1].split(',')
  for (const id of ['com.anthropic.Claude','claude-code','google-chrome','claude-duet','claude-update','agentbox-work','xfce4-terminal'])
    assert.ok(menu.includes(id + '.desktop'), id)
  assert.match(panel, /value="whiskermenu"/)
  assert.match(panel, /value="agentbox-work\.desktop"/)
  assert.match(panel, /value="xfce4-terminal\.desktop"/)
})

test('不接受地址中的密码、订阅、范围外端口或任意公网主机', () => {
  for (const text of ['', '0','65536','07890','-1','socks5://user:pass@example.org','https://example.org','10.0.0.800:123','8.8.8.8:80','172.32.0.2:7890','7890;true','7890\n--help'])
    assert.throws(() => proxyAddress(text))
  assert.equal(proxyAddress('127.0.0.1:7890').display,'7890')
  assert.equal(proxyAddress('192.168.1.5:7890').host,'192.168.1.5')
  assert.equal(proxyAddress('65535').port,65535)
})

test('环境名与挂载路径不能越界，默认无共享', () => {
  for (const name of ['../desk','a/b','CON','lpt1','all','foo bar','-desk',undefined,'a'.repeat(25)]) assert.throws(() => validName(name))
  for (const dir of ['relative','~','/tmp/a:/var/run/docker.sock','/tmp/a\nb','/tmp/a,b'])
    assert.throws(() => validate({ ...c, code: dir },'qa'))
  assert.throws(() => validate({ ...c, net: 'latest' },'qa'))
  assert.throws(() => validate({ ...c, id: 'abc' },'qa'))
  const env = composeEnv(c)
  assert.equal(env.HOSTRUN, '0')
  for (const key of ['DATA_DIR','SKILLS_DIR','CODE_DIR','DESKTOP_DIR','DOWNLOADS_DIR']) assert.equal(env[key],'')
})

test('不接管远程 Docker 引擎', () => {
  for (const endpoint of ['tcp://example.com:2375', 'ssh://example.com', 'http://example.com', '']) assert.throws(() => localDocker(endpoint))
  localDocker('unix:///var/run/docker.sock')
  localDocker('npipe:////./pipe/docker_engine')
})

test('被其他应用占用的本机端口不复用', async t => {
  const server = createServer().listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server,'listening')
  assert.equal(await freePort(server.address().port),false)
})

test('独立安装互不覆盖，锁阻止重复启动，配置文件损坏时停止', async t => {
  const temp = mkdtempSync(join(tmpdir(),'student test 中文-'))
  t.after(() => rmSync(temp,{recursive:true,force:true}))
  for (const dir of ['installer','desktop','proxy']) cpSync(join(root,dir),join(temp,dir),{recursive:true})
  const copy = await import(pathToFileURL(join(temp,'installer/config.mjs')))
  await copy.locked(async () => {
    await assert.rejects(copy.locked(async () => {}), /已有安装/)
    const a = await copy.fresh('default','7890')
    copy.persist(a)
    const b = await copy.fresh('second','7891')
    assert.notEqual(a.port,b.port)
    assert.notEqual(a.id,b.id)
    copy.persist(b)
    copy.select(b.name)
    assert.equal(copy.current(),'second')
    assert.equal(copy.read('default').id,a.id)
    writeFileSync(join(copy.state,'second.json'),'{}')
    assert.throws(() => copy.read('second'))
  })
  await copy.locked(async () => {})
})

async function site(t, handler) {
  const page = await serve({ name:'isolated-test' },handler)
  t.after(page.close)
  const u = new URL(page.url)
  const post = (body, headers = {}, path = '/install') => fetch(u.origin + path, {
    method:'POST', headers: { origin: u.origin, authorization:'Bearer ' + u.hash.slice(1), 'content-type':'application/json', ...headers },
    body: JSON.stringify(body)
  })
  return { page, u, post }
}

test('本机安装页拒绝其他来源、无授权请求、过大或带密码的输入', async t => {
  let calls = 0
  const { u, post } = await site(t, async () => { calls++ })
  assert.equal(u.hostname,'127.0.0.1')
  const home = await fetch(u.origin)
  assert.equal(home.status,200)
  assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.ok(!(await home.text()).includes(u.hash.slice(1)))
  assert.equal((await fetch(u.origin + '/.agentbox/default.json')).status,404)
  assert.equal((await post({proxy:'7890'},{origin:'https://example.org'})).status,403)
  assert.equal((await post({proxy:'7890'},{authorization:'Bearer invalid'})).status,403)
  assert.equal((await post({proxy:'7890'},{'content-type':'text/plain'})).status,403)
  assert.equal((await post({proxy:'0'.repeat(300)})).status,413)
  assert.equal((await post({proxy:'https://user:pass@example.org'})).status,400)
  assert.equal(calls,0)
})

test('安装页只允许一次并发操作，成功后仅给出本机桌面', async t => {
  let complete
  const pending = new Promise(resolve => { complete = resolve })
  const { page, post } = await site(t, async (options, progress) => {
    assert.equal(options.proxy,'7890')
    progress(1,'测试')
    return pending
  })
  assert.equal((await post({proxy:'7890'})).status,202)
  assert.equal((await post({proxy:'7890'})).status,409)
  const get = async () => (await post({}, {}, '/state')).json()
  assert.equal((await get()).stage,1)
  const result = { url:'http://127.0.0.1:13200/' }
  complete(result)
  assert.deepEqual((await get()).result,result)
  page.close()
  assert.deepEqual(await page.finished,result)
})

test('Compose 只有一套网关和桌面，默认只发布本机，没有宿主机目录或特权桌面', async t => {
  try { await docker(['compose','version']) } catch { return t.skip('需要 Docker Compose') }
  const config = await docker(['compose','-p','ab-test','--env-file','installer/defaults.env','-f','compose.portable.yaml','config','--format','json'], { vars: composeEnv(c) })
  const { services } = JSON.parse(config)
  assert.deepEqual(Object.keys(services).sort(),['desktop','net'])
  const { desktop,net } = services
  assert.equal(desktop.network_mode,'service:net')
  assert.equal(desktop.ports,undefined)
  assert.equal(net.ports.length,1)
  assert.equal(net.ports[0].host_ip,'127.0.0.1')
  assert.equal(net.environment.HOSTRUN,'0')
  assert.ok(!desktop.privileged && !net.privileged)
  assert.ok(desktop.cap_drop.includes('NET_ADMIN') && desktop.cap_drop.includes('NET_RAW'))
  for (const service of [desktop,net]) {
    for (const mount of service.volumes.filter(m => m.type === 'bind')) {
      assert.equal(mount.target,'/etc/resolv.conf')
      assert.ok(mount.read_only)
    }
  }
})
