// Exercise the actual drag-and-drop target and per-command approval dialog.
// Only run in a new, idle test workspace.
const { chromium } = require('playwright-core');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { pathToFileURL } = require('node:url');
const { randomUUID } = require('node:crypto');
const { readFileSync, existsSync, rmSync } = require('node:fs');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const assert = require('node:assert/strict');
const home = join(homedir(), 'Library/Application Support/AgentBox');
const { work, inbox } = JSON.parse(readFileSync(join(home, 'settings.json')));
const cli = join(__dirname, '../target/release/abctl');
const ctl = (...args) => promisify(execFile)(cli, args, { timeout: 65000 }).then((x) => x.stdout.trim());
const fixture = '投递 ' + randomUUID() + '.txt';
const path = join(work, fixture);
const text = 'Drag & drop / 中文';
(async () => {
  assert.ok(!existsSync(path));
  const browser = await chromium.launch({ headless: true });
  let demo;
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(join(home, 'run/open.html')).href);
    await page.waitForFunction(
      () => document.getElementById('displayStatus').textContent === '桌面已连接',
    );
    await page.evaluate(
      ({ fixture, text }) => {
        const dt = new DataTransfer();
        dt.items.add(new File([text], fixture, { type: 'text/plain' }));
        for (const type of ['dragenter', 'dragover', 'drop']) {
          document
            .querySelector('#viewport')
            .dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
        }
      },
      { fixture, text },
    );
    await page.getByText(/已复制 1 个文件/).waitFor();
    assert.equal(readFileSync(path, 'utf8'), text);
    assert.equal(await ctl('ssh', "cat '/work/" + fixture + "'"), text);
    console.log('PASS: UI dropped Chinese filename, exact content visible on both sides');
    demo = await ctl('demo');
    assert.match(demo, /^AgentBox-demo-[0-9-]+\.mp4$/);
    const info = await ctl('ssh', 'inspect');
    assert.ok(JSON.parse(info).apps.includes('files'));
    for (const allow of [false, true]) {
      const request = ctl(
        'ssh',
        'cd /work && ab-mac run ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 /work/' +
          demo,
      )
        .then((s) => ({ ok: true, text: s }))
        .catch((e) => ({ ok: false, text: e.stderr }));
      const popup = page.locator('#prompt[open]');
      await popup.waitFor();
      const details = await popup.locator('pre').textContent();
      assert.ok(details.includes(join(work, demo)));
      assert.ok(details.includes('/ffprobe'));
      await popup.locator(allow ? '#yes' : '#no').click();
      const r = await request;
      assert.equal(r.ok, allow);
      if (allow) assert.equal(Number(r.text), 2);
      else assert.match(r.text, /未批准/);
      await page.waitForTimeout(360);
      console.log('PASS: ' + (allow ? 'approved' : 'declined') + ' real mapped Mac job');
    }
    await page.locator('#homeButton').click();
    await page.locator('#hud a[href="#share"]').click();
    await page.getByText('在舱内打开').first().waitFor();
    for (const [id, real] of Object.entries({ inbox, work })) {
      const label = await page.locator('#' + id + 'Path').textContent();
      assert.equal(label, real.replace(homedir(), '~'));
      assert.ok(!label.includes(homedir()));
    }
    await page.locator('nav a[href="#settings"]').click();
    await page.waitForSelector('#settings:not([hidden])');
    assert.equal(await page.locator('input[name=work]').inputValue(), work.replace(homedir(), '~'));
    await page.locator('#settingsForm button').click();
    await page.getByText('当前设置没有变化').waitFor();
    assert.equal(await page.locator('#prompt[open]').count(), 0);
    await page.locator('nav a[href="#desk"]').click();
    await page.waitForFunction(
      () => document.getElementById('displayStatus').textContent === '桌面已连接',
    );
    assert.deepEqual(errors, []);
    console.log('PASS: toolbar, directory configuration, desktop reconnect');
  } finally {
    if (existsSync(path)) rmSync(path);
    if (/^AgentBox-demo-[0-9-]+\.mp4$/.test(demo || '')) rmSync(join(work, demo), { force: true });
    await browser.close();
  }
})().catch((e) => {
  console.error(
    String(e.stack)
      .replace(/[0-9a-f]{64}/gi, '[private]')
      .replaceAll(homedir(), '~')
      .slice(0, 580),
  );
  process.exitCode = 1;
});
