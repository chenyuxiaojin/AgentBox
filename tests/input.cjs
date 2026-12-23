// Run only in a new AgentBox desktop. Uses a disposable Linux document and no macOS clipboard.
const { chromium } = require('playwright-core');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const home = join(homedir(), 'Library/Application Support/AgentBox');
const cli = join(__dirname, '../target/release/abctl');
const ssh = (cmd) =>
  execFileSync(cli, ['ssh', '. /etc/profile.d/agentbox.sh; ' + cmd], {
    encoding: 'utf8',
    timeout: 10000,
  });
const file = ssh('mktemp /tmp/ab-type-XXXXXX').trim();
if (!/^\/tmp\/ab-type-[a-zA-Z0-9]+$/.test(file)) throw Error('unexpected tempfile');
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1340, height: 840 } });
    page.setDefaultTimeout(13000);
    page.on('pageerror', (err) => console.error(err.message.replace(/[0-9a-f]{64}/gi, '[redacted]')));
    await page.goto(pathToFileURL(join(home, 'run/open.html')).href);
    await page.waitForFunction(
      () => document.getElementById('displayStatus').textContent === '桌面已连接',
    );
    await page.waitForTimeout(400);
    ssh(
      'wmctrl -k off; nohup mousepad --disable-server ' +
        file +
        ' > /run/agentbox/test-editor.log 2>&1 </dev/null & sleep .85',
    );
    const active = ssh('xdotool getactivewindow getwindowname').trim();
    assert.ok(active.includes(file.slice(5)), 'test document must be active before typing');
    const window = ssh('xdotool getactivewindow').trim();
    assert.match(window, /^[0-9]+$/);
    await page.focus('#keyboard');
    const a = 'AgentBox 42 ';
    const b = '中文输入，文件夹！';
    const c = '重开后 English 03 / 进度 50%';
    await page.keyboard.type(a, { delay: 30 });
    const session = await page.context().newCDPSession(page);
    await session.send('Input.imeSetComposition', {
      text: 'zhongwen',
      selectionStart: 8,
      selectionEnd: 8,
    });
    await session.send('Input.insertText', { text: b });
    await page.waitForTimeout(550);
    await page.keyboard.press('Enter');
    await page.evaluate((payload) => {
      const data = new DataTransfer();
      data.setData('text/plain', payload);
      document
        .getElementById('keyboard')
        .dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
        );
    }, c);
    await page.waitForTimeout(500);
    await page.keyboard.press('Meta+s');
    await page.waitForTimeout(460);
    await page.screenshot({ path: join(home, 'checks/input.png') });
    const got = ssh('cat ' + file);
    assert.equal(got.trimEnd(), a + b + '\n' + c);
    await page.keyboard.press('Meta+a');
    await page.waitForTimeout(250);
    const text = ssh('clip copy');
    assert.equal(text.trimEnd(), a + b + '\n' + c);
    console.log('PASS: keyboard + composition + paste + save + select all + copy text');
    ssh('wmctrl -i -c ' + window + '; rm -f ' + file);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(String(e).replace(/[0-9a-f]{64}/gi, '[redacted]'));
  process.exitCode = 1;
});
