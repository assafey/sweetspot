// A small QR code encoder (byte mode, error correction L, versions 1-6: up to 134 characters).
// qrMatrix(text) → array of rows of booleans (true = dark). No dependencies.

// version → [total codewords, error codewords per block, blocks]
const VERSIONS = { 1: [26, 7, 1], 2: [44, 10, 1], 3: [70, 15, 1], 4: [100, 20, 1], 5: [134, 26, 1], 6: [172, 18, 2] };
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34] };

// Galois field 256 arithmetic for Reed-Solomon
const EXP = new Array(512), LOG = new Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function rsRemainder(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); });
    gen = next;
  }
  const rem = new Array(n).fill(0);
  for (const b of data) {
    const f = b ^ rem.shift();
    rem.push(0);
    if (f) for (let i = 0; i < n; i++) rem[i] ^= mul(gen[i + 1], f);
  }
  return rem;
}

function bch(value, poly, bits) {
  let v = value << bits;
  const top = (n) => 31 - Math.clz32(n);
  while (v && top(v) >= top(poly)) v ^= poly << (top(v) - top(poly));
  return v;
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (((r / 2) | 0) + ((c / 3) | 0)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function penalty(m) {
  const n = m.length;
  let p = 0;
  const runs = (line) => {
    let s = 0, run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && line[i] === line[i - 1]) run++;
      else { if (run >= 5) s += run - 2; run = 1; }
    }
    return s;
  };
  for (let i = 0; i < n; i++) { p += runs(m[i]); p += runs(m.map((row) => row[i])); }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
  const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], rev = [...pat].reverse();
  const hit = (get, i, j, q) => q.every((v, k) => (get(i, j + k) ? 1 : 0) === v);
  for (let i = 0; i < n; i++) for (let j = 0; j + 11 <= n; j++) {
    if (hit((a, b) => m[a][b], i, j, pat) || hit((a, b) => m[a][b], i, j, rev)) p += 40;
    if (hit((a, b) => m[b][a], i, j, pat) || hit((a, b) => m[b][a], i, j, rev)) p += 40;
  }
  const dark = m.flat().filter(Boolean).length;
  p += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return p;
}

export function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  const version = Object.keys(VERSIONS).map(Number).find((v) => {
    const [total, ecc, blocks] = VERSIONS[v];
    return bytes.length <= total - ecc * blocks - 2;
  });
  if (!version) throw new Error('QR text too long');
  const [total, eccPer, blocks] = VERSIONS[version];
  const dataCount = total - eccPer * blocks;

  // bit stream: mode 0100, 8-bit length, data, terminator, padding
  const bits = [];
  const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, dataCount * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < dataCount; pad ^= 0xec ^ 0x11) data.push(pad);

  // blocks, error correction, interleave
  const per = dataCount / blocks;
  const dBlocks = Array.from({ length: blocks }, (_, i) => data.slice(i * per, (i + 1) * per));
  const eBlocks = dBlocks.map((b) => rsRemainder(b, eccPer));
  const words = [];
  for (let i = 0; i < per; i++) dBlocks.forEach((b) => words.push(b[i]));
  for (let i = 0; i < eccPer; i++) eBlocks.forEach((b) => words.push(b[i]));
  const stream = [];
  words.forEach((w) => { for (let i = 7; i >= 0; i--) stream.push((w >> i) & 1); });

  // function patterns
  const n = version * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = v; fn[r][c] = true; } };
  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const d = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      set(r0 + r, c0 + c, d !== 2 && d !== 4);
    }
  };
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
  for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const al = ALIGN[version];
  al.forEach((r) => al.forEach((c) => {
    if (fn[r][c]) return; // overlaps a finder
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }));
  set(n - 8, 8, true); // the always-dark module
  for (let i = 0; i < 9; i++) { fn[8][i] = true; fn[i][8] = true; }
  for (let i = 0; i < 8; i++) { fn[8][n - 1 - i] = true; fn[n - 1 - i][8] = true; }

  // data placement, zig-zag from the bottom right
  let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < n; v++) for (let j = 0; j < 2; j++) {
      const c = right - j, up = ((right + 1) & 2) === 0, r = up ? n - 1 - v : v;
      if (!fn[r][c]) m[r][c] = k < stream.length ? stream[k++] === 1 : false;
    }
  }

  const finish = (mask) => {
    const out = m.map((row, r) => row.map((v, c) => (fn[r][c] ? v : v !== MASKS[mask](r, c))));
    const f = ((1 << 3 | mask) << 10 | bch(1 << 3 | mask, 0x537, 10)) ^ 0x5412; // level L = 01
    const bit = (i) => ((f >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) out[i][8] = bit(i);
    out[7][8] = bit(6); out[8][8] = bit(7); out[8][7] = bit(8);
    for (let i = 9; i < 15; i++) out[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) out[8][n - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) out[n - 15 + i][8] = bit(i);
    out[n - 8][8] = true;
    return out;
  };
  let best = null, bestP = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const cand = finish(mask), p = penalty(cand);
    if (p < bestP) { best = cand; bestP = p; }
  }
  return best;
}

// The code as an inline SVG (with the quiet border), sized by CSS.
export function qrSvg(text, { dark = '#1a1410', light = '#f3ead9' } = {}) {
  const m = qrMatrix(text), n = m.length, q = 4;
  let d = '';
  m.forEach((row, r) => row.forEach((v, c) => { if (v) d += `M${c + q} ${r + q}h1v1h-1z`; }));
  return `<svg viewBox="0 0 ${n + q * 2} ${n + q * 2}" shape-rendering="crispEdges" role="img" aria-label="QR code" style="display:block;width:100%;height:100%"><rect width="100%" height="100%" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}
