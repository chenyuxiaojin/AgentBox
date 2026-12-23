// Deterministic detailing for the original vector wallpaper.
import { readFileSync } from 'node:fs';
let seed = 321045;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const round = Math.round;
const fmt = (n) => Number(n.toFixed(2));
function grove(count, from, to, level, range, base) {
  return repeat(count, (i) => {
    const t = i / count,
      x = from + (to - from) * t;
    const y = level + range(t) + rnd() * 6;
    const h = base(t) * (0.22 + rnd() ** 1.4 * 0.98);
    return (
      '<use xlink:href="#pine" transform="translate(' +
      round(x) +
      ' ' +
      round(y) +
      ') scale(' +
      fmt((0.66 + rnd() * 0.4) * h) +
      ' ' +
      fmt(h) +
      ')"/>'
    );
  });
}
const file = readFileSync(new URL('wallpaper.svg', import.meta.url), 'utf8')
  .replace(
    'STARS',
    repeat(
      110,
      () =>
        '<circle cx="' +
        round(rnd() * 2400) +
        '" cy="' +
        round(rnd() * 412) +
        '" r="' +
        fmt(0.3 + rnd() * 1.3) +
        '" opacity="' +
        fmt(0.08 + rnd() * 0.67) +
        '"/>',
    ),
  )
  .replace(
    'GLITTER',
    repeat(155, (i) => {
      const u = i / 155,
        w = round(4 + rnd() * (110 - u * 54)),
        x = round(1520 + (rnd() - 0.5) * (110 + u * 190) - w / 2);
      return (
        '<rect x="' +
        x +
        '" y="' +
        round(884 + u ** 1.55 * 410) +
        '" width="' +
        w +
        '" height="' +
        fmt(0.7 + rnd() * 2.2) +
        '" opacity="' +
        fmt(0.24 + rnd() * 0.61) +
        '"/>'
      );
    }),
  )
  .replace(
    'WAVE',
    repeat(
      420,
      () =>
        '<rect x="' +
        round(rnd() * 2400) +
        '" y="' +
        round(882 + rnd() ** 1.8 * 531) +
        '" width="' +
        round(3 + rnd() * 127) +
        '" height="' +
        fmt(0.2 + rnd() * 2) +
        '" opacity="' +
        fmt(0.04 + rnd() * 0.26) +
        '"/>',
    ),
  )
  .replace(
    'PINES1',
    grove(
      277,
      0,
      756,
      800,
      (t) => 105 * (1 - (1 - t) ** 2),
      (t) => 1.32 * (1 - t) + 0.09,
    ),
  )
  .replace(
    'PINES2',
    grove(
      289,
      2400,
      1730,
      750,
      (t) => 184 * (1 - (1 - t) ** 1.6),
      (t) => 1.7 * (1 - t) + 0.09,
    ),
  )
  .replace(
    'SHADOWS',
    grove(
      146,
      0,
      744,
      921,
      (t) => 0,
      (t) => -1.05 * (1 - t),
    ).concat(
      grove(
        169,
        2400,
        1760,
        948,
        (t) => 0,
        (t) => -1.24 * (1 - t),
      ),
    ),
  )
  .replace(
    'CLOSE',
    grove(
      130,
      -30,
      990,
      994,
      (t) => 510 * t,
      (t) => (3.4 + 0.59 * Math.sin(t * 17)) * (1 - t) + 0.26,
    ).concat(
      grove(
        110,
        2450,
        1600,
        960,
        (t) => 550 * t,
        (t) => (3.9 + 0.8 * Math.cos(t * 15)) * (1 - t) + 0.17,
      ),
    ),
  );
process.stdout.write(file);
