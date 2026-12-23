// Run only against an idle test workspace with no pending approvals.
// No access to personal files is needed. All fixtures have random names.
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { readFileSync, existsSync, writeFileSync, rmSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { execFile, execFileSync } = require('node:child_process');
const { promisify } = require('node:util');
const delay = promisify(setTimeout);
const home = join(homedir(), 'Library/Application Support/AgentBox');
const cli = join(__dirname, '../target/release/abctl');
const server = JSON.parse(readFileSync(join(home, 'run/server.json')));
const base = 'http://' + server.address;
assert.match(base, /^http:\/\/127\.0\.0\.1:[0-9]+$/);
const headers = { Authorization: 'Bearer ' + server.token, 'Content-Type': 'application/json' };
const run = (cmd, options = {}) =>
  promisify(execFile)(cli, ['ssh', cmd], { timeout: 14500, ...options }).then((o) => o.stdout);
async function request(path, params, ignore = false) {
  const r = await fetch(base + '/api/' + path, {
    headers,
    method: params ? 'POST' : 'GET',
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(35000),
  });
  const body = await r.json();
  if (!ignore) assert.ok(body.ok, body.message);
  return ignore ? body : body.data;
}
const act = (op, extra = {}, ignore = false) => request('action', { op, ...extra }, ignore);
const state = () => request('state');
async function transfer(name, body) {
  const res = await fetch(base + '/api/import?name=' + encodeURIComponent(name), {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/octet-stream' },
    body,
  });
  return await res.json();
}
async function checkTask(allow) {
  const command = 'cd /work && ab-mac run ffmpeg -version';
  const done = run(command)
    .then((out) => ({ ok: true, out }))
    .catch((err) => ({ ok: false, out: err.stderr }));
  let job;
  for (let n = 0; n < 60 && !job; n++) {
    job = (await state()).pending;
    if (!job) await delay(100);
  }
  assert.ok(job, 'expected confirmation');
  assert.ok(job.program.endsWith('/ffmpeg'));
  assert.deepEqual(job.args, ['-version']);
  assert.ok(!(await act('answer', { id: job.id + '-1', allow: true }, true)).ok);
  await act('answer', { id: job.id, allow });
  const result = await done;
  assert.equal(result.ok, allow);
  assert.match(result.out, allow ? /ffmpeg version/i : /未批准/);
  console.log('PASS: Mac task ' + (allow ? 'approval' : 'denial'));
}
async function main() {
  const original = await state();
  assert.ok(original.guest?.display && original.guest?.forward);
  assert.equal(original.pending, null, 'do not test during a user task');
  assert.equal((await fetch(base + '/api/state')).status, 403);
  assert.equal(
    (await fetch(base + '/api/state', { headers: { ...headers, Origin: 'https://example.invalid' } }))
      .status,
    403,
  );
  assert.equal(
    (
      await fetch(base + '/api/action', {
        method: 'POST',
        headers: { ...headers, Origin: 'null' },
        body: '{}',
      })
    ).status,
    403,
  );
  assert.ok(!(await act('launch', { app: 'unknown command' }, true)).ok);
  assert.ok(!(await act('activate', { id: '0xnotvalid' }, true)).ok);
  assert.ok(!(await act('settings', { cpu: 4, ram: 4096 }, true)).ok);
  console.log(
    'PASS: unauthenticated, cross-origin, invalid action and unconfirmed restart requests rejected',
  );
  const { work, inbox } = original.settings;
  const id = 'test-' + randomUUID() + '-项目.txt',
    fixture = Buffer.from('工作舱 · 测试 01\n'.repeat(6000));
  const dest = join(work, id),
    source = join(inbox, id);
  try {
    assert.ok(!existsSync(dest) && !existsSync(source));
    assert.equal((await transfer('../' + id, 'rejected')).ok, false);
    assert.ok((await transfer(id, fixture)).ok);
    assert.equal((await transfer(id, 'duplicate')).ok, false);
    assert.deepEqual(readFileSync(dest), fixture);
    writeFileSync(source, '只读', { flag: 'wx' });
    assert.equal(await run("cat '/inbox/" + id + "'"), '只读');
    await assert.rejects(run("printf overwrite >'/inbox/" + id + "'"));
    assert.equal(readFileSync(source, 'utf8'), '只读');
    await run("printf OK >>'/work/" + id + "'");
    assert.deepEqual(readFileSync(dest), Buffer.concat([fixture, Buffer.from('OK')]));
    console.log('PASS: streamed import, duplicate rejection, read/write project and read-only inbox');
  } finally {
    for (const f of [dest, source]) if (existsSync(f)) rmSync(f);
  }
  assert.match(await run('echo "$https_proxy"'), /^http:\/\/127\.0\.0\.1:18080/);
  await assert.rejects(
    run('curl -q --max-time 3 --noproxy "*" -sSf https://deb.debian.org/debian/ -o /dev/null'),
  );
  const check = await act('probe');
  console.log(
    'PASS: direct access unavailable, HTTPS proxy available, endpoint ' + (check.node || 'n/a'),
  );
  await assert.rejects(run('cd /work && ab-mac run sh -c true'));
  await assert.rejects(run('cd /tmp && ab-mac run ffmpeg -version'));
  assert.ok(original.tools.includes('ffmpeg'), 'requires FFmpeg on this test Mac');
  const before = original.settings.jobs;
  try {
    await act('jobs', { enabled: false });
    await assert.rejects(run('cd /work && ab-mac run ffmpeg -version'));
    await act('jobs', { enabled: true });
    await checkTask(false);
    await checkTask(true);
  } finally {
    await act('jobs', { enabled: before });
  }
  const windows = (await state()).guest.windows;
  for (let i = 0; i < 2; i++) {
    await act('reconnect');
    assert.ok((await state()).guest.forward);
    await act('probe');
  }
  assert.deepEqual((await state()).guest.windows, windows);
  const count = execFileSync(
    '/Applications/Docker.app/Contents/Resources/bin/docker',
    ['--context', 'desktop-linux', 'exec', 'agentbox-v1-studio', 'pgrep', '-xc', 'nc'],
    { encoding: 'utf8' },
  ).trim();
  assert.equal(count, '1');
  console.log('PASS: two SSH reconnections, preserved windows, one active tunnel');
  const old = original.settings.proxy;
  assert.ok(!(await act('proxy', { port: 1 }, true)).ok);
  assert.equal((await state()).settings.proxy, old);
  assert.ok((await state()).guest.forward);
  const checks = await act('check');
  assert.ok(
    checks.every((x) => x.pass),
    JSON.stringify(checks.filter((x) => !x.pass)),
  );
  console.log('PASS: rejected invalid proxy and passed ' + checks.length + ' checks');
}
main().catch((e) => {
  console.error(
    String(e.stack)
      .replace(/[0-9a-f]{64}/gi, '[redacted]')
      .replaceAll(homedir(), '~')
      .slice(0, 560),
  );
  process.exitCode = 1;
});
