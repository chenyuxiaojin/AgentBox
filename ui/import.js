// Data goes only to the authenticated loopback endpoint, one file at a time.
export function imports({ token, toast, problem, action }) {
  const $ = (id) => document.getElementById(id);
  const panel = $('dropGuide');
  let sending = false,
    level = 0,
    active = null;
  const files = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  const status = (heading, body, pct) => {
    $('dropTitle').textContent = heading;
    $('dropText').textContent = body;
    $('dropProgress').hidden = pct === undefined;
    $('abortTransfer').hidden = !sending;
    $('dropProgress').value = pct || 0;
    panel.hidden = false;
  };
  function send(file, index, total) {
    return new Promise((resolve, reject) => {
      const req = (active = new XMLHttpRequest());
      req.open('POST', '/api/import?name=' + encodeURIComponent(file.name));
      req.setRequestHeader('Authorization', 'Bearer ' + token);
      req.setRequestHeader('Content-Type', 'application/octet-stream');
      req.responseType = 'json';
      const progress = (pct) => status('正在复制到项目  ' + index + ' / ' + total, file.name, pct);
      progress(0);
      req.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total) progress(e.loaded / e.total);
      };
      req.onload = () => {
        if (req.response?.ok) resolve(req.response.data);
        else reject(Error(req.response?.message || '复制失败，请检查工作舱连接和目录权限'));
      };
      req.onerror = () => reject(Error('本机连接中断，请在访达中检查项目目录'));
      req.onabort = () => reject(Error('已取消传输'));
      req.send(file);
    });
  }
  async function copy(batch) {
    if (sending || !batch.length) return;
    if (!token || $('main').hidden) return;
    sending = true;
    let copied = 0;
    try {
      for (const file of batch) {
        if (file.size > 4294967296) throw Error('超过 4 GB 的文件请用访达移入项目目录');
        await send(file, copied + 1, batch.length);
        copied++;
      }
      toast('已复制 ' + copied + ' 个文件到项目文件夹 /work');
      if (!$('desk').hidden) await action('launch', { app: 'files' });
    } catch (e) {
      problem(Error((copied ? '已复制 ' + copied + ' 个。' : '') + e.message));
    } finally {
      active = null;
      panel.hidden = true;
      sending = false;
      level = 0;
    }
  }
  document.addEventListener(
    'dragenter',
    (e) => {
      if (!files(e) || $('main').hidden) return;
      e.preventDefault();
      level++;
      if (!sending) status('放到项目文件夹', '保留原件，复制到 /work。同名文件不会被覆盖。');
    },
    true,
  );
  document.addEventListener(
    'dragover',
    (e) => {
      if (files(e)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }
    },
    true,
  );
  document.addEventListener(
    'dragleave',
    (e) => {
      if (!files(e)) return;
      level = Math.max(0, level - 1);
      if (level === 0 && !sending) panel.hidden = true;
    },
    true,
  );
  document.addEventListener(
    'drop',
    (e) => {
      if (!files(e)) return;
      e.preventDefault();
      e.stopPropagation();
      level = 0;
      if (sending) return;
      panel.hidden = true;
      if (Array.from(e.dataTransfer.items).some((i) => i.webkitGetAsEntry?.()?.isDirectory)) {
        toast('文件夹请从访达直接移入项目目录', true);
        return;
      }
      copy(Array.from(e.dataTransfer.files));
    },
    true,
  );
  $('abortTransfer').onclick = () => active?.abort();
  $('chooseFiles').onclick = () => $('fileInput').click();
  $('fileInput').onchange = (e) => {
    copy(Array.from(e.target.files));
    e.target.value = '';
  };
}
