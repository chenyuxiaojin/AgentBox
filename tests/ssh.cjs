// Exercise OpenSSH and SFTP with the generated, per-project configuration.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const fs = require('node:fs');
const cli = join(__dirname, '../target/release/abctl');
const opts = { encoding: 'utf8', timeout: 30000 };
const run = (bin, args, extra = {}) => execFileSync(bin, args, { ...opts, ...extra }).trim();
const cfg = run(cli, ['ssh-config']);
const settings = JSON.parse(run(cli, ['status']));
const ssh = (cmd) => run('/usr/bin/ssh', ['-F', cfg, '-T', 'agentbox', cmd]);
const sftp = (cmd, cwd) =>
  run('/usr/bin/sftp', ['-F', cfg, '-b', '-', 'agentbox'], { input: cmd + '\n', cwd });
const directory = fs.mkdtempSync(join(tmpdir(), 'agentbox-sftp-'));
const name = '双向测试 ' + randomUUID() + '.txt';
const project = join(settings.work, name);
const resource = join(settings.inbox, name);
const content = '中文与空格 · SFTP\n';
assert.equal(fs.existsSync(project) || fs.existsSync(resource), false);
try {
  assert.equal(ssh('id -un'), 'maker');
  assert.equal(ssh('test -z "$SSH_AUTH_SOCK" && printf OK'), 'OK');
  const conf = run('/usr/bin/ssh', ['-G', '-F', cfg, 'agentbox'], { stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(conf, /stricthostkeychecking (yes|true)/i);
  assert.match(conf, /forwardagent no/i);
  console.log('PASS: independent SSH identity, strict host check, no agent forwarding');
  fs.writeFileSync(join(directory, 'in.txt'), content, { flag: 'wx' });
  sftp('put "in.txt" "/work/' + name + '"', directory);
  assert.equal(fs.readFileSync(project, 'utf8'), content);
  fs.appendFileSync(project, 'from Mac\n');
  sftp('get "/work/' + name + '" "out.txt"', directory);
  assert.equal(fs.readFileSync(join(directory, 'out.txt'), 'utf8'), content + 'from Mac\n');
  fs.writeFileSync(resource, '素材', { flag: 'wx' });
  sftp('get "/inbox/' + name + '" "resource.txt"', directory);
  assert.equal(fs.readFileSync(join(directory, 'resource.txt'), 'utf8'), '素材');
  assert.throws(() =>
    run('/usr/bin/sftp', ['-F', cfg, '-b', '-', 'agentbox'], {
      cwd: directory,
      input: 'put "in.txt" "/inbox/' + name + '"\n',
      stdio: ['pipe', 'pipe', 'pipe'],
    }),
  );
  assert.equal(fs.readFileSync(resource, 'utf8'), '素材');
  console.log('PASS: SFTP round-trip, Unicode names with spaces, read-only media');
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
  for (const f of [project, resource]) fs.rmSync(f, { force: true });
}
