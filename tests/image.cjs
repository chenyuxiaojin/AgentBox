// Test the browser paste event with a generated PNG. The Mac clipboard is never read.
const { chromium } = require('playwright-core');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const home = join(homedir(), 'Library/Application Support/AgentBox');
const cli = join(__dirname, '../target/release/abctl');
const ssh = (cmd, input = '') =>
  execFileSync(cli, ['ssh', '. /etc/profile.d/agentbox.sh; ' + cmd], {
    input,
    encoding: 'utf8',
    timeout: 24000,
  }).trim();
const dir = ssh('mktemp -d /tmp/ab-png-XXXXXX');
assert.match(dir, /^\/tmp\/ab-png-[a-z0-9]+$/i);
const id = 'AB' + randomUUID().replaceAll('-', '').slice(0, 12);
const html =
  '<!doctype html><html><head><title>' +
  id +
  '</title></head><body><div contenteditable="true" id="target" style="height:80vh"></div><script>' +
  'const target=document.getElementById("target");target.focus();' +
  'window.addEventListener("paste",e=>{e.preventDefault();document.title="' +
  id +
  '-"+(e.clipboardData.files[0]?.type||e.clipboardData.types.join("-")||"empty")});' +
  '</script></body></html>';
(async () => {
  const browser = await chromium.launch({ headless: true });
  let handle = '';
  try {
    const page = await browser.newPage({ viewport: { width: 1340, height: 840 } });
    page.setDefaultTimeout(15000);
    await page.goto(pathToFileURL(join(home, 'run/open.html')).href);
    await page.waitForFunction(
      () => document.querySelector('#displayStatus').textContent === '桌面已连接',
    );
    ssh('cat > ' + dir + '/test.html', html);
    handle = ssh(
      'wmctrl -k off; nohup chromium --user-data-dir=' +
        dir +
        '/profile --disable-background-networking --disable-sync --no-first-run --no-default-browser-check --app=file://' +
        dir +
        '/test.html >' +
        dir +
        '/test.log 2>&1 </dev/null & timeout 12 xdotool search --sync --onlyvisible --name "^' +
        id +
        '" |head -1',
    );
    assert.match(handle, /^[0-9]+$/);
    ssh('xdotool windowactivate --sync ' + handle);
    await page.waitForTimeout(450);
    const hash = await page.evaluate(async () => {
      const src = document.createElement('canvas');
      src.width = 512;
      src.height = 440;
      const c = src.getContext('2d');
      const raw = c.createImageData(src.width, src.height);
      for (let i = 0; i < raw.data.length; i += 65536)
        crypto.getRandomValues(raw.data.subarray(i, i + 65536));
      c.putImageData(raw, 0, 0);
      const png = await new Promise((ok) => src.toBlob(ok, 'image/png'));
      if (png.size <= 512 * 1024) throw Error('PNG fixture is too small');
      const data = new DataTransfer();
      data.items.add(new File([png], 'screen.png', { type: 'image/png' }));
      const input = document.querySelector('#keyboard');
      input.focus();
      input.dispatchEvent(
        new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }),
      );
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await png.arrayBuffer())))
        .map((n) => n.toString(16).padStart(2, '0'))
        .join('');
    });
    await page.getByText('截图已送到当前窗口').waitFor();
    const received = ssh(
      'timeout 5 xclip -selection clipboard -t image/png -o | sha256sum |cut -d" " -f1',
    );
    assert.equal(received, hash);
    await page.waitForTimeout(800);
    assert.equal(
      ssh('timeout 6 xdotool search --sync --onlyvisible --name "^' + id + '-image/png" | head -1'),
      handle,
    );
    console.log(
      'PASS: a >512 KiB synthetic PNG reached the Linux browser and its clipboard hash matches',
    );
  } finally {
    if (/^[0-9]+$/.test(handle)) ssh('wmctrl -i -c ' + handle + ' || :; sleep .8');
    ssh('rm -rf -- ' + dir);
    await browser.close();
  }
})().catch((e) => {
  console.error(String(e).replace(/[0-9a-f]{64}/gi, '[redacted]'));
  process.exitCode = 1;
});
