const byId = id => document.getElementById(id)
const form = byId('form')
const key = location.hash.slice(1)
history.replaceState(null, '', '/')
let first = true
async function request(path, data = {}) {
  const response = await fetch(path, {
    method: 'POST', cache: 'no-store', credentials: 'omit',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify(data)
  })
  if (![200,202,400].includes(response.status)) throw Error()
  return response.json()
}
function offline() {
  byId('offline').hidden = false
  byId('submit').disabled = true
}
form.addEventListener('change', () => {
  byId('instructions').hidden = form.elements.mode.value === 'ready'
  byId('provider').hidden = form.elements.mode.value !== 'help'
})
function show(state) {
  const phase = state.phase || 'form'
  byId('setup').hidden = phase !== 'form'
  byId('progress').hidden = phase !== 'install'
  byId('complete').hidden = phase !== 'done'
  if (phase === 'form') {
    if (first && state.saved) {
      byId('kicker').textContent = '当前环境 · ' + state.name
      byId('title').textContent = '配置桌面网络'
      byId('explanation').textContent = '将重启这套桌面，文件和登录状态保留。请先保存正在编辑的内容。'
      byId('proxy').value = state.saved
      byId('submit').textContent = '检测并重启桌面 →'
    }
    first = false
    byId('error').hidden = !state.message
    byId('error').textContent = state.message || ''
    byId('submit').disabled = false
    byId('proxy').focus()
  } else if (phase === 'install') {
    byId('message').textContent = state.message
    Array.from(byId('steps').children).forEach((li, i) => {
      li.className = i < state.stage ? 'ok' : i === state.stage ? 'now' : ''
    })
    setTimeout(poll, 1200)
  } else {
    const { locale, zone, url } = state.result
    if (!/^http:\/\/127\.0\.0\.1:\d+\/(?:#[a-f0-9]{64})?$/.test(url)) return offline()
    byId('result').textContent = [locale, zone].filter(Boolean).join(' · ') + '。正在进入桌面，右上角可打开设置。'
    byId('enter').href = url
    setTimeout(() => location.replace(url), 1500)
  }
}
form.addEventListener('submit', async e => {
  e.preventDefault()
  byId('submit').disabled = true
  try { show(await request('/install', { proxy: byId('proxy').value.trim() })) }
  catch { offline() }
})
function poll() { request('/state').then(show).catch(offline) }
poll()
