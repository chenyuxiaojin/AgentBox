// Small, original matching Xfwm4 themes for regular and Retina framebuffers.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
for (const factor of [1, 2]) {
  const base = '/usr/share/themes/AgentBox-' + factor + '/xfwm4/';
  mkdirSync(base, { recursive: true });
  function tile(name, w, h, shape) {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" width="' +
      w * factor +
      '" height="' +
      h * factor +
      '">' +
      shape +
      '</svg>';
    execFileSync('rsvg-convert', ['-o', base + name + '.png'], { input: svg });
  }
  for (const state of ['active', 'inactive', 'prelight', 'pressed']) {
    const live = state !== 'inactive';
    const hover = state === 'prelight' || state === 'pressed';
    const bg = live ? '#233342' : '#252f39',
      line = live ? '#425567' : '#354654';
    const rect = '<rect fill="' + bg + '" width="100%" height="100%"/>';
    if (!hover) {
      for (let i = 1; i <= 5; i++)
        tile('title-' + i + '-' + state, 8, 35, rect + '<path d="M0 .5h8" stroke="' + line + '"/>');
      for (const edge of ['left', 'right']) {
        const flip = edge === 'left' ? '' : ' transform="translate(10 0) scale(-1 1)"';
        tile(
          'top-' + edge + '-' + state,
          10,
          35,
          '<g' +
            flip +
            '><path fill="' +
            bg +
            '" d="M10 0H8Q0 0 0 8v27h10z"/><path d="M10 .5H8Q.5 .5 .5 8V35" fill="none" stroke="' +
            line +
            '"/></g>',
        );
        tile(edge + '-' + state, 2, 8, rect);
        tile('bottom-' + edge + '-' + state, 2, 2, rect);
      }
      tile('bottom-' + state, 8, 2, rect);
    }
    const glyphs = {
      hide: 'M7 12.5h10',
      maximize: 'M8 8h8v8H8z',
      close: 'M8 8l8 8m0-8-8 8',
      menu: 'M6 9h12M6 12h12M6 15h12',
      shade: 'm8 14 4-4 4 4',
      stick: 'M9 9h6v6H9z',
    };
    for (const [key, d] of Object.entries(glyphs)) {
      const color = key === 'close' && hover ? '#df6a61' : hover ? '#4c6172' : bg;
      tile(
        key + '-' + state,
        24,
        24,
        '<circle r="11.5" cx="12" cy="12" fill="' +
          color +
          '"/><path d="' +
          d +
          '" stroke="' +
          (live ? '#e0ebf3' : '#80919e') +
          '" stroke-width="1.4" fill="none" stroke-linejoin="round" stroke-linecap="round"/>',
      );
    }
  }
  writeFileSync(
    base + 'themerc',
    [
      'button_offset=' + 5 * factor,
      'button_spacing=' + 4 * factor,
      'show_app_icon=false',
      'full_width_title=true',
      'title_shadow_active=false',
      'title_shadow_inactive=false',
      'title_vertical_offset_active=0',
      'title_vertical_offset_inactive=0',
      'active_text_color=#e0ebf3',
      'inactive_text_color=#8595a6',
      'frame_border_top=' + 4 * factor,
      'shadow_opacity=48',
      'shadow_delta_y=-4',
    ].join('\n') + '\n',
  );
}
