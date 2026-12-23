import RFB from '/vendor/core/rfb.js';

// Isolate the two noVNC 1.7.0 extension points used for HiDPI. Rendering and
// pointer mapping stay in CSS pixels. Only the requested framebuffer is doubled.
export class WorkbenchRFB extends RFB {
  _requestRemoteResize() {
    this.measuringRemote = true;
    try {
      super._requestRemoteResize();
    } finally {
      this.measuringRemote = false;
    }
  }
  _screenSize() {
    const rect = super._screenSize();
    if (!this.measuringRemote) return rect;
    const scale = this.density || 1;
    const w = Math.max(920, rect.w),
      h = Math.max(580, rect.h);
    const f = Math.min(scale, 6400 / w, 4096 / h);
    return { w: Math.round(w * f), h: Math.round(h * f) };
  }
  focus(options) {
    const input = document.getElementById('keyboard');
    if (input && this.bridge) input.focus({ preventScroll: true });
    else super.focus(options);
  }
}
export function wireKeyboard({ client, action, image, onError, notify }) {
  const input = document.querySelector('#keyboard');
  const viewport = document.querySelector('#viewport');
  const canvas = document.querySelector('#canvas');
  const send = (mode, text) => action('clipboard', { mode, text });
  let composing = false,
    handled = false,
    chain = Promise.resolve();
  const queue = (job) => {
    chain = chain.then(job).catch(onError);
  };
  const selected = () =>
    document.activeElement === input || document.activeElement === canvas.querySelector('canvas');
  function place(e) {
    const r = viewport.getBoundingClientRect();
    input.style.left = Math.max(1, Math.min(r.width - 245, e.clientX - r.left)) + 'px';
    input.style.top = Math.max(1, Math.min(r.height - 110, e.clientY - r.top)) + 'px';
  }
  canvas.addEventListener('pointerdown', place, true);
  input.addEventListener('compositionstart', () => {
    composing = true;
    input.classList.add('composing');
  });
  input.addEventListener('compositionend', (e) => {
    composing = false;
    input.classList.remove('composing');
    input.value = '';
    if (e.data) {
      handled = true;
      queue(() => send('paste', e.data));
      setTimeout(() => {
        handled = false;
        input.value = '';
      }, 0);
    }
  });
  // Some IMEs and accessibility tools use insertText without composing.
  input.addEventListener('input', (e) => {
    if (e.isComposing || composing) return;
    const value = input.value;
    input.value = '';
    if (!handled && value) queue(() => send('paste', value));
  });
  document.addEventListener(
    'paste',
    (e) => {
      if (!client() || !selected()) return;
      const body = e.clipboardData?.getData('text/plain');
      e.preventDefault();
      e.stopPropagation();
      const png = Array.from(e.clipboardData?.files || []).find((file) => file.type === 'image/png');
      if (png) {
        if (png.size > 12 * 1024 * 1024) {
          notify('截图超过 12 MiB，请直接拖入文件');
          return;
        }
        queue(async () => {
          const status = await image(png);
          notify(
            status.terminal
              ? '截图已放入舱内剪贴板，请使用当前工具的图片粘贴快捷键'
              : '截图已送到当前窗口',
          );
        });
      } else if (body) queue(() => send('paste', body));
      else notify('支持粘贴文字和 PNG 截图。文件可以拖到桌面。');
    },
    true,
  );
  function copy() {
    if (!navigator.clipboard) throw Error('浏览器不支持写入剪贴板');
    const data = send('copy').then((text) => {
      if (!text) throw Error('未读取到选中文字');
      return text;
    });
    if (window.ClipboardItem && navigator.clipboard.write) {
      const item = new ClipboardItem({
        'text/plain': data.then((t) => new Blob([t], { type: 'text/plain' })),
      });
      return navigator.clipboard.write([item]);
    }
    return data.then((t) => navigator.clipboard.writeText(t));
  }
  function pressed(e) {
    if (e.isComposing || e.keyCode === 229 || composing) return;
    const desktop = client(),
      target = canvas.querySelector('canvas');
    if (!desktop || !target) return;
    if (e.key === 'Meta' || e.metaKey) {
      // Let the browser dispatch a real paste gesture instead of reading in the background.
      if (e.code === 'KeyV') return;
      if (e.type !== 'keydown') return;
      if (e.code === 'KeyC') {
        e.preventDefault();
        copy().catch(onError);
        return;
      }
      if (!['KeyA', 'KeyF', 'KeyL', 'KeyS', 'KeyX', 'KeyZ', 'KeyT', 'KeyR', 'KeyN'].includes(e.code))
        return;
      e.preventDefault();
      const letter = e.code.slice(3).toLowerCase().charCodeAt(0);
      desktop.sendKey(0xffe3, 'ControlLeft', true);
      desktop.sendKey(letter, e.code);
      desktop.sendKey(0xffe3, 'ControlLeft', false);
      return;
    }
    e.preventDefault();
    const clone = () => target.dispatchEvent(new KeyboardEvent(e.type, e));
    // Serialize keyboard input after completed Chinese composition, e.g. Enter.
    queue(() => {
      if (client() === desktop) clone();
    });
  }
  input.addEventListener('keydown', pressed);
  input.addEventListener('keyup', pressed);
  input.addEventListener('blur', () => {
    input.classList.remove('composing');
    composing = false;
    input.value = '';
  });
}
