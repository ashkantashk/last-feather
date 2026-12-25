/* A small QR code maker, so inviting people works without internet.
 * LFQR.make(text) -> rows of 0/1; LFQR.svg(text) -> an SVG string.
 * Byte mode, versions 1 to 10, error correction M, or L when M is too small. */
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LFQR = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // per version: [error words per block, [blocks, data words], ...]
  const M = [[10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]], [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]];
  const L = [[7, [1, 19]], [10, [1, 34]], [15, [1, 55]], [20, [1, 80]], [26, [1, 108]], [18, [2, 68]], [20, [2, 78]], [24, [2, 97]], [30, [2, 116]], [18, [2, 68], [2, 69]]];
  const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  const EXP = [], LOG = [];
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
  const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

  function errorWords(data, n) {
    let gen = [1];
    for (let i = 0; i < n; i++) {
      const next = Array(gen.length + 1).fill(0);
      gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
      gen = next;
    }
    const rest = data.concat(Array(n).fill(0));
    for (let i = 0; i < data.length; i++) {
      const k = rest[i];
      if (k) gen.forEach((g, j) => { rest[i + j] ^= mul(g, k); });
    }
    return rest.slice(data.length);
  }

  function make(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let v = 0, level = 0, table = null;
    pick: for (const [bits, list] of [[0, M], [1, L]]) {
      for (let i = 0; i < 10; i++) {
        const room = list[i].slice(1).reduce((s, [b, d]) => s + b * d, 0);
        if (bytes.length + (i >= 9 ? 3 : 2) <= room) { v = i + 1; level = bits; table = list[i]; break pick; }
      }
    }
    if (!table) throw new Error('too long for a code');

    // the data words
    const size = table.slice(1).reduce((s, [b, d]) => s + b * d, 0);
    let bits = '0100' + bytes.length.toString(2).padStart(v >= 10 ? 16 : 8, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('');
    bits += '0'.repeat(Math.min(4, size * 8 - bits.length));
    bits += '0'.repeat((8 - (bits.length % 8)) % 8);
    const words = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
    for (let p = 0; words.length < size; p ^= 1) words.push(p ? 17 : 236);
    const blocks = [];
    let at = 0;
    for (const [n, d] of table.slice(1)) for (let i = 0; i < n; i++) { blocks.push(words.slice(at, at + d)); at += d; }
    const errs = blocks.map((b) => errorWords(b, table[0]));
    const all = [];
    for (let i = 0; i < Math.max(...blocks.map((b) => b.length)); i++) for (const b of blocks) if (i < b.length) all.push(b[i]);
    for (let i = 0; i < table[0]; i++) for (const e of errs) all.push(e[i]);

    // the fixed patterns
    const N = 17 + 4 * v;
    const g = Array.from({ length: N }, () => Array(N).fill(0)), fixed = Array.from({ length: N }, () => Array(N).fill(false));
    const put = (y, x, d) => { if (y >= 0 && x >= 0 && y < N && x < N) { g[y][x] = d ? 1 : 0; fixed[y][x] = true; } };
    for (const [cy, cx] of [[3, 3], [3, N - 4], [N - 4, 3]]) {
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const r = Math.max(Math.abs(y), Math.abs(x)); put(cy + y, cx + x, r !== 2 && r !== 4); }
    }
    for (let i = 8; i < N - 8; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
    const A = ALIGN[v - 1], end = A[A.length - 1];
    for (const cy of A) for (const cx of A) {
      if ((cy === 6 && (cx === 6 || cx === end)) || (cy === end && cx === 6)) continue;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) put(cy + y, cx + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
    }
    if (v >= 7) {
      let r = v;
      for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >> 11) * 0x1f25);
      const info = (v << 12) | r;
      for (let i = 0; i < 18; i++) { const d = (info >> i) & 1; put(Math.floor(i / 3), N - 11 + (i % 3), d); put(N - 11 + (i % 3), Math.floor(i / 3), d); }
    }
    const format = (mask) => {
      const five = ((level === 0 ? 0 : 1) << 3) | mask; // M is 00, L is 01
      let r = five;
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
      const f = ((five << 10) | r) ^ 0x5412;
      const bit = (i) => (f >> i) & 1;
      for (let i = 0; i <= 5; i++) put(i, 8, bit(i));
      put(7, 8, bit(6)); put(8, 8, bit(7)); put(8, 7, bit(8));
      for (let i = 9; i < 15; i++) put(8, 14 - i, bit(i));
      for (let i = 0; i < 8; i++) put(8, N - 1 - i, bit(i));
      for (let i = 8; i < 15; i++) put(N - 15 + i, 8, bit(i));
      put(N - 8, 8, 1);
    };
    format(0);

    // the data, in its zigzag
    let k = 0;
    for (let x = N - 1; x > 0; x -= 2) {
      if (x === 6) x = 5;
      for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) {
        const xx = x - j, y = ((x + 1) & 2) === 0 ? N - 1 - i : i;
        if (!fixed[y][xx] && k < all.length * 8) { g[y][xx] = (all[k >> 3] >> (7 - (k & 7))) & 1; k++; }
      }
    }

    // the mask that is easiest to read
    const MASK = [(y, x) => (y + x) % 2, (y) => y % 2, (y, x) => x % 3, (y, x) => (y + x) % 3, (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2,
      (y, x) => ((y * x) % 2) + ((y * x) % 3), (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2, (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2];
    const flip = (m) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!fixed[y][x] && MASK[m](y, x) === 0) g[y][x] ^= 1; };
    const cost = () => {
      let c = 0, dark = 0;
      const line = (get) => {
        for (let a = 0; a < N; a++) {
          let run = 0, was = -1, s = '';
          for (let b = 0; b < N; b++) { const d = get(a, b); s += d; if (d === was) { run++; if (run === 5) c += 3; else if (run > 5) c++; } else { was = d; run = 1; } }
          for (const p of ['10111010000', '00001011101']) for (let i = s.indexOf(p); i >= 0; i = s.indexOf(p, i + 1)) c += 40;
        }
      };
      line((a, b) => g[a][b]); line((a, b) => g[b][a]);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        dark += g[y][x];
        if (y && x && g[y][x] === g[y - 1][x] && g[y][x] === g[y][x - 1] && g[y][x] === g[y - 1][x - 1]) c += 3;
      }
      return c + 10 * Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N));
    };
    let best = 0, low = Infinity;
    for (let m = 0; m < 8; m++) { flip(m); format(m); const c = cost(); if (c < low) { low = c; best = m; } flip(m); }
    flip(best); format(best);
    return g;
  }

  function svg(text) {
    const g = make(text), n = g.length + 8;
    let d = '';
    g.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
    return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="${typeof LFLang === 'undefined' ? 'QR code' : LFLang.t('QR code')}"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#1a1230"/></svg>`;
  }
  /** For a terminal: two rows of dots per line of text. */
  function ascii(text) {
    const g = make(text), n = g.length, at = (y, x) => (y >= 0 && x >= 0 && y < n && x < n ? g[y][x] : 0);
    let out = '';
    for (let y = -2; y < n + 2; y += 2) {
      for (let x = -2; x < n + 2; x++) out += [' ', '\u2584', '\u2580', '\u2588'][(at(y, x) ? 0 : 2) + (at(y + 1, x) ? 0 : 1)];
      out += '\n';
    }
    return out;
  }
  return { make, svg, ascii };
});
