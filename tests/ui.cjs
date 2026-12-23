// Authenticated local browser test. Never log the private launch URL or capture real account data.
const { chromium } = require('playwright-core');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { mkdirSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const home = join(homedir(), 'Library/Application Support/AgentBox');
const folder = join(home, 'checks');
const modes = process.argv.slice(2);
const redact = (s) => s.replace(/[0-9a-f]{64}/gi, '[redacted]').replaceAll(homedir(), '~');
(async () => {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const browser = await chromium.launch({ headless: true });
  try {
    const viewport = modes.includes('xfce')
      ? { width: 1366, height: 800 }
      : { width: 1340, height: 840 };
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => console.error(redact('JS: ' + e.message)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error(redact(msg.text()).slice(0, 240));
    });
    await page.goto(pathToFileURL(join(home, 'run/open.html')).href);
    await page.waitForSelector('#main:not([hidden])');
    if (modes.includes('panel') || modes.includes('health') || modes.includes('diagnosis')) {
      await page.waitForFunction(
        () =>
          document.getElementById('displayStatus').textContent === '桌面已连接' ||
          !document.querySelector('#deskNotice button').hidden,
      );
      await page.evaluate(() => {
        location.hash = 'overview';
      });
      await page.waitForSelector('#overview:not([hidden])');
    }
    const nav = async (id) => {
      await page.locator('nav a[href="#' + id + '"]').click();
      await page.waitForSelector('#' + id + ':not([hidden])');
    };
    const capture = async (name) => {
      const layout = await page.evaluate(() => ({
        w: innerWidth,
        x: document.documentElement.scrollWidth,
        y: document.documentElement.scrollHeight,
      }));
      assert.ok(layout.x <= layout.w, 'horizontal overflow');
      await page.screenshot({
        path: join(folder, name + '.png'),
        fullPage: true,
        animations: 'disabled',
      });
      console.log(name, layout.w + ' × ' + layout.y);
    };
    if (modes.includes('panel')) {
      await page.waitForTimeout(3450);
      await capture('overview');
      for (const id of ['share', 'settings', 'link']) {
        await nav(id);
        await capture(id);
      }
      await nav('overview');
      await page.setViewportSize({ width: 390, height: 844 });
      await capture('mobile');
      await page.setViewportSize(viewport);
    }
    if (modes.includes('diagnosis')) {
      await nav('link');
      await page.locator('[data-act=diagnose]').click();
      await page.waitForSelector('#comparison .detail', { timeout: 65000 });
      assert.equal(await page.locator('#comparison .detail').count(), 4);
      await capture('diagnosis');
      await page.setViewportSize({ width: 390, height: 844 });
      await capture('diagnosis-compact');
      await page.setViewportSize(viewport);
    }
    if (modes.includes('health')) {
      await nav('link');
      await page.locator('#link [data-act=check]').click();
      await page.waitForSelector('#checks .line', { timeout: 75000 });
      await capture('health');
      console.log(await page.locator('#checkSummary').textContent());
      assert.equal(await page.locator('#checks .bad').count(), 0);
    }
    if (modes.includes('desktop') || modes.includes('xfce') || modes.some((x) => x.startsWith('app='))) {
      if (!(await page.locator('#desk').isVisible())) await nav('desk');
      await page.waitForFunction(
        () => document.getElementById('displayStatus').textContent === '桌面已连接',
      );
      await page.waitForTimeout(1450);
      await capture('desktop');
      if (modes.includes('xfce')) {
        const bounds = await page.locator('#canvas canvas').boundingBox();
        assert.ok(
          bounds && Math.abs(bounds.y) < 1 && bounds.height >= viewport.height - 1,
          'Xfce takes the full window',
        );
        assert.equal(await page.locator('#dockZone').isVisible(), false);
        assert.equal(await page.locator('#tasks').isVisible(), false);
        await page.mouse.click(40, 16);
        await page.waitForTimeout(550);
        await capture('xfce-menu');
        await page.keyboard.press('Escape');
        await page.mouse.click(418, 248, { button: 'right' });
        await page.waitForTimeout(420);
        await capture('xfce-context');
        await page.keyboard.press('Escape');
        await page.locator('#homeButton').click();
        await page.waitForSelector('#hud:not([hidden])');
        await page.mouse.move(514, 150);
        await page.waitForTimeout(200);
        await capture('xfce-controls');
        await page.locator('#hud [data-act=paste]').click();
        await page.waitForSelector('#clip[open]');
        await page.keyboard.press('Escape');
        await page.focus('#keyboard');
        await page.keyboard.press('Control+Alt+Space');
        await page.waitForSelector('#hud:not([hidden])');
        await page.keyboard.press('Escape');
        await page.waitForSelector('#hud[hidden]', { state: 'attached' });
      }
      for (const mode of modes.filter((x) => x.startsWith('app='))) {
        const app = mode.slice(4);
        if (!/^[a-z]{2,15}$/.test(app)) throw Error('invalid app');
        await page.locator('#homeButton').click();
        await page.locator('#hud a[href="#overview"]').click();
        await page.locator('#apps [data-launch=' + app + ']').click();
        await page.waitForSelector('#canvas canvas');
        await page.waitForTimeout(app === 'desktop' || app === 'browser' ? 5100 : 1900);
        await capture('app-' + app);
      }
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(redact(String(e)));
  process.exitCode = 1;
});
