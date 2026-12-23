// Explicitly opt in. This test recreates the container and closes the AgentBox desktop.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
if (!process.argv.includes('--idle-desktop'))
  throw Error('Run only with --idle-desktop in a disposable workspace');
const path = join(homedir(), 'Library/Application Support/AgentBox');
const cli = join(__dirname, '../target/release/abctl');
const s = JSON.parse(readFileSync(join(path, 'run/server.json')));
const base = 'http://' + s.address;
const hostKey = readFileSync(join(path, 'known_hosts'));
const ssh = (cmd) => execFileSync(cli, ['ssh', cmd], { encoding: 'utf8', timeout: 16000 }).trim();
const hdr = { Authorization: 'Bearer ' + s.token, 'Content-Type': 'application/json' };
async function req(body, allowFail = false) {
  const res = await fetch(base + (body ? '/api/action' : '/api/state'), {
    method: body ? 'POST' : 'GET',
    headers: hdr,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(125000),
  });
  const value = await res.json();
  if (allowFail) return value;
  assert.ok(value.ok, value.message);
  return value.data;
}
async function check() {
  for (let i = 0; i < 40; i++) {
    const state = await req();
    if (state.guest?.display && state.guest.forward) break;
    await delay(500);
  }
  assert.deepEqual(hostKey, readFileSync(join(path, 'known_hosts')));
  const output = execFileSync(cli, ['check'], { encoding: 'utf8', timeout: 65000 });
  assert.ok(output.includes('项全部通过'));
}
async function main() {
  const { settings: before, pending, guest } = await req();
  assert.ok(guest?.display && !guest.windows.length && !pending, 'AgentBox must be idle');
  const id = 'ab-persistence-' + randomUUID();
  const target = before.cpu === 2 ? 4 : 2;
  const newScale = before.scale === 2 ? 1 : 2;
  const apply = (cpu, scale, extra = {}) => ({
    op: 'settings',
    confirm: true,
    work: before.work,
    inbox: before.inbox,
    ram: before.ram,
    cpu,
    scale,
    ...extra,
  });
  const alt = apply(target, newScale);
  assert.equal((await req({ ...alt, inbox: alt.work }, true)).ok, false);
  assert.deepEqual((await req()).settings, before);
  assert.equal((await req({ ...alt, work: homedir() }, true)).ok, false);
  assert.deepEqual((await req()).settings, before);
  console.log('PASS: overlapping shares and home directory refused without changes');
  ssh('touch ~/' + id);
  try {
    const t = Date.now();
    await req(alt);
    await check();
    console.log(
      'PASS: applied ' +
        target +
        ' CPU, scale ' +
        newScale +
        '; verified in ' +
        (Date.now() - t) / 1000 +
        's',
    );
    assert.equal((await req()).guest.scale, newScale);
    assert.equal((await req()).settings.cpu, target);
    ssh('test -f ~/' + id);
    await req({ op: 'stop' });
    await delay(750);
    assert.equal((await req()).guest, null);
    const t2 = Date.now();
    await req({ op: 'start' });
    await check();
    console.log('PASS: stopped, restarted and checked in ' + (Date.now() - t2) / 1000 + 's');
    ssh('test -f ~/' + id);
  } finally {
    const live = await req();
    if (!live.guest) await req({ op: 'start' });
    if (live.settings.cpu !== before.cpu || live.settings.scale !== before.scale)
      await req(apply(before.cpu, before.scale));
    await check();
    ssh('test -f ~/' + id + ' && rm -- ~/' + id);
    assert.deepEqual((await req()).settings, before);
    console.log('PASS: original settings restored, SSH identity and home volume unchanged');
  }
}
main().catch((e) => {
  console.error(
    String(e.stack)
      .replace(/[0-9a-f]{64}/gi, '[redacted]')
      .replaceAll(homedir(), '~')
      .slice(0, 480),
  );
  process.exitCode = 1;
});
