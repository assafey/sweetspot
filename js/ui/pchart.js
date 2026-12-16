// Profile preview chart: target pressure (green) and flow (blue), temperature
// (red, right scale), caps (dotted) and the phases as coloured bands.

export const BANDS = { Fill: '#4C9BFF', Pause: '#A78BFA', Pour: '#3DDC97', Finish: '#F5A524' };

export function profileChart(segs, W, H, hi) {
  const L = 34, R = 40, T = 14, B = 26;
  if (!segs.length) return `<svg width="${W}" height="${H}"></svg>`;
  const total = segs.reduce((a, s) => a + s.secs, 0) || 1;
  const X = (t) => L + (t / total) * (W - L - R);
  const Y = (v) => T + (H - T - B) * (1 - Math.min(11, Math.max(0, v)) / 11);
  const temps = segs.map((s) => s.temp);
  const tLo = Math.min(60, ...temps) , tHi = Math.max(100, ...temps);
  const YT = (v) => T + (H - T - B) * (1 - (Math.min(tHi, Math.max(tLo, v)) - tLo) / (tHi - tLo));
  const o = [`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block" role="img" aria-label="Profile preview">`];
  for (const v of [0, 3, 6, 9]) o.push(`<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#2A2421"/><text x="${L - 8}" y="${Y(v) + 4}" fill="#6F6862" font-size="11" text-anchor="end">${v}</text>`);
  for (const v of [70, 90]) o.push(`<text x="${W - R + 6}" y="${YT(v) + 4}" fill="#FF7A7A" font-size="10" opacity=".8">${v}°</text>`);
  // phase bands
  const spans = {};
  let t = 0;
  for (const s of segs) {
    if (s.phase) { const [a] = spans[s.phase] || [t]; spans[s.phase] = [Math.min(a, t), t + s.secs]; }
    t += s.secs;
  }
  for (const [ph, [a, b]] of Object.entries(spans)) {
    const col = BANDS[ph] || '#888';
    o.push(`<rect x="${X(a)}" y="${T}" width="${Math.max(1, X(b) - X(a))}" height="${H - T - B}" fill="${col}" opacity="${hi === ph ? '.16' : '.05'}" rx="4"/>`);
    o.push(`<text x="${(X(a) + X(b)) / 2}" y="${H - 8}" fill="${!hi || hi === ph ? col : '#6F6862'}" font-size="12" font-weight="600" text-anchor="middle">${ph}</text>`);
  }
  let pp = '', fp = '', tp = '';
  t = 0;
  segs.forEach((s, i) => {
    const x0 = X(t), x1 = X(t + s.secs);
    if (s.kind === 'off') {
      o.push(`<path d="M${x0} ${Y(s.decay0)} Q${(x0 + x1) / 2} ${Y(s.decay1)} ${x1} ${Y(s.decay1)}" stroke="#A78BFA" stroke-width="2" stroke-dasharray="4 4" fill="none"/>`);
    } else {
      const seg = `M${x0} ${Y(s.v0)}L${x1} ${Y(s.v1)}`;
      if (s.kind === 'pressure') pp += seg; else fp += seg;
    }
    if (s.cap) o.push(`<path d="M${x0} ${Y(s.cap[1])}L${x1} ${Y(s.cap[1])}" stroke="${s.cap[0] === 'flow' ? '#4C9BFF' : '#3DDC97'}" stroke-width="1.2" stroke-dasharray="2 4" opacity=".8"/>`);
    tp += `${i ? 'L' : 'M'}${x0} ${YT(s.temp)}L${x1} ${YT(s.temp)}`;
    t += s.secs;
  });
  o.push(`<path d="${tp}" stroke="#FF7A7A" stroke-width="1.5" fill="none" opacity=".75"/>`);
  o.push(`<path d="${pp}" stroke="#3DDC97" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
  o.push(`<path d="${fp}" stroke="#4C9BFF" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
  o.push('</svg>');
  return o.join('');
}

export const LEGEND = '<span style="display:flex;gap:10px;font-size:11.5px"><span style="color:#3DDC97">— pressure</span><span style="color:#4C9BFF">— flow</span><span style="color:#FF7A7A">— temp</span><span class="faint">· · · cap</span></span>';
