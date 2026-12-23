// This test temporarily closes the local controller. AgentBox's volume and windows are kept.
const { createServer } = require('node:net');
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const cli = join(__dirname, '../target/release/abctl');
const path = join(homedir(), 'Library/Application Support/AgentBox/run/server.json');
const port = () => Number(JSON.parse(readFileSync(path)).address.split(':')[1]);
const ctl = (...args) =>
  execFileSync(cli, args, { timeout: 65000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
(async () => {
  assert.equal(port(), 17632, 'skip if the default port was already occupied');
  const listener = createServer((socket) => socket.destroy());
  try {
    ctl('close');
    await delay(600);
    const noProxy = ctl(
      'ssh',
      'if curl -q -sS --max-time 3 https://deb.debian.org/debian/ -o /dev/null 2>/dev/null; then echo UNEXPECTED;else echo NO_CONNECTION;fi',
    );
    assert.equal(noProxy.trim(), 'NO_CONNECTION');
    console.log('PASS: SSH remained available, HTTPS could not fall back to a default route');
    listener.listen(17632, '127.0.0.1');
    await once(listener, 'listening');
    ctl('open', '--no-open');
    assert.notEqual(port(), 17632);
    assert.ok(ctl('check').includes('项全部通过'));
    console.log('PASS: occupied default port, private fallback usable');
    ctl('close');
  } finally {
    if (listener.listening) listener.close();
    ctl('open', '--no-open');
    assert.equal(port(), 17632);
    assert.ok(ctl('check').includes('项全部通过'));
    console.log('PASS: default port restored and health verified');
  }
})().catch((e) => {
  console.error(
    e.message
      .replace(/[0-9a-f]{64}/gi, '[redacted]')
      .replaceAll(homedir(), '~')
      .slice(0, 210),
  );
  process.exitCode = 1;
});
