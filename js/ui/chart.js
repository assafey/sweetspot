import { fx, tv, tunit, esc, backButton } from '../util.js';
// Shot chart drawn as SVG sized to its container.
// Left axis 0–10: pressure (bar), water flow (ml/s), cup flow (g/s). Right axis: temperature.

export const LINES = [
  // machine readings stop at the end of the pour: after the stop the DE1 stays
  // in 'pouringDone' for a moment and its flow figure there is not water going
  // through the puck. The cup (scale) keeps going so the last drips count.
  { key: 'pressure', label: 'Pressure', color: '#3ddc97', get: (s) => (s.substate === 'pouringDone' ? null : s.pressure) },
  { key: 'waterFlow', label: 'Water flow', color: '#4c9bff', get: (s) => (s.substate === 'pouringDone' ? null : s.flow) },
  { key: 'cupFlow', label: 'Cup flow', color: '#f5a524', get: (s) => s.cupFlow },
  { key: 'temp', label: 'Temperature', color: '#ff7a7a', get: (s) => (s.substate === 'pouringDone' ? null : s.temp), right: true },
];

const PAD = { l: 34, r: 40, t: 12, b: 26 };
const T_MIN = 80, T_MAX = 95;

// The profile step a sample belongs to (`frame`) gives the step lines and the
// target temperature. Returns the times where the step changed.
export function stepMarks(series, steps) {
  const marks = [];
  if (!steps || !series) return marks;
  let prev = null;
  for (const s of series) {
    if (s.frame == null) continue;
    if (prev != null && s.frame !== prev) marks.push({ t: s.t, name: (steps[s.frame] && steps[s.frame].name) || `Step ${s.frame + 1}` });
    prev = s.frame;
  }
  return marks;
}

const LABEL = { pressure: 'Pressure', waterFlow: 'Flow', cupFlow: 'Cup', temp: 'Temp' };
const UNIT = { pressure: 'bar', waterFlow: 'ml/s', cupFlow: 'g/s' };
const playIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg>';
let fsClose = null, fsSim = null;

// Tap the chart: it fills the screen. Tap it again, or Back, to return.
function bindFullScreen(host) {
  if (host._fs) return;
  host._fs = true;
  host.classList.add('chartfs-able');
  const set = (on) => {
    if (!on && host._sim) stopSim(host, false);
    host.classList.toggle('chartfs', on);
    if (fsClose) { fsClose.remove(); fsClose = null; }
    if (fsSim) { fsSim.remove(); fsSim = null; }
    if (on) {
      if (host._args && host._args.onSim && host._args.series && host._args.series.length > 1) { // Run simulation: only in full screen
        fsSim = document.createElement('button');
        fsSim.className = 'btn chartfs-sim';
        fsSim.innerHTML = playIcon + 'Run simulation';
        fsSim.addEventListener('click', (e) => { e.stopPropagation(); host._args.onSim(host); });
        document.body.appendChild(fsSim);
      }
      const tmp = document.createElement('div');
      tmp.innerHTML = backButton('data-chartfs');
      fsClose = tmp.firstElementChild;
      fsClose.classList.add('chartfs-back');
      fsClose.addEventListener('click', (e) => { e.stopPropagation(); set(false); });
      document.body.appendChild(fsClose);
    }
    host._html = null; if (host._args) drawChart(host, host._args);
  };
  host._setFs = set;
  host.addEventListener('click', () => { if (!host._sim) set(!host.classList.contains('chartfs')); });
}

export function drawChart(host, args) {
  host._args = args;
  bindFullScreen(host);
  const { series: all, lines, minSeconds = 30, marker, preinfusionEnd, message, steps } = args;
  const sim = host._sim; // replay of the shot: only what has happened up to sim.t is drawn
  const series = sim && all ? all.filter((x) => x.t <= sim.t) : all;
  const ghost = sim && sim.ghost !== undefined ? sim.ghost : args.ghost;
  const fs = host.classList.contains('chartfs'); // full screen: the chart sits under the Back button
  const w = Math.max(200, host.clientWidth - (fs ? 32 : 0)), h = Math.max(120, host.clientHeight - (fs ? 86 : 0));
  const maxT = Math.max(minSeconds, Math.ceil(((all && all.length ? all[all.length - 1].t : 0) + 2) / 5) * 5,
    ghost && ghost.length ? Math.ceil(ghost[ghost.length - 1].t / 5) * 5 : 0);
  const pw = w - PAD.l - PAD.r, ph = h - PAD.t - PAD.b;
  host._geom = { w, maxT, pw };
  const X = (t) => PAD.l + (t / maxT) * pw;
  const Y = (v) => PAD.t + ph - (Math.max(0, Math.min(10.5, v)) / 10) * ph;
  const YT = (v) => PAD.t + ph - ((Math.max(T_MIN - 2, Math.min(T_MAX, v)) - T_MIN) / (T_MAX - T_MIN)) * ph;

  const out = [];
  out.push(`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Shot chart">`);
  if (preinfusionEnd) out.push(`<rect x="${PAD.l}" y="${PAD.t}" width="${X(preinfusionEnd) - PAD.l}" height="${ph}" fill="#4c9bff" opacity=".05"/><text x="${PAD.l + 8}" y="${PAD.t + 14}" fill="#8d857e" font-size="11">preinfusion</text>`);
  // grid
  let grid = '';
  for (let v = 0; v <= 10; v += 2) grid += `M${PAD.l} ${Y(v)}H${w - PAD.r}`;
  const step = maxT > 60 ? 10 : 5;
  for (let t = step; t < maxT; t += step) grid += `M${X(t)} ${PAD.t}V${PAD.t + ph}`;
  out.push(`<path d="${grid}" stroke="#26211e" stroke-width="1" fill="none"/>`);
  out.push(`<g fill="#8d857e" font-size="12" font-family="ui-monospace, monospace">`);
  for (let v = 0; v <= 10; v += 2) out.push(`<text x="${PAD.l - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`);
  for (const tc of [80, 85, 90, 95]) out.push(`<text x="${w - PAD.r + 6}" y="${YT(tc) + 4}" fill="#c46262">${fx(tv(tc), 0)}°</text>`);
  for (let t = 0; t <= maxT; t += step) out.push(`<text x="${X(t)}" y="${h - 6}" text-anchor="middle">${t === 0 ? '0s' : t}</text>`);
  out.push('</g>');

  const path = (data, line) => {
    let d = '', pen = false;
    for (const s of data) {
      const v = line.get(s);
      if (v == null || Number.isNaN(v)) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${X(s.t).toFixed(1)} ${(line.right ? YT(v) : Y(v)).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  if (ghost && ghost.length) {
    for (const line of LINES) if (lines[line.key]) out.push(`<path d="${path(ghost, line)}" stroke="${line.color}" stroke-width="2" stroke-dasharray="6 5" fill="none" opacity=".45" stroke-linejoin="round"/>`);
  }
  // lines where the profile moves to its next step, with the step's name
  // names that would touch the one before go on a second row
  let lastLabelX = -999, row = 0;
  for (const mk of stepMarks(series, steps)) {
    out.push(`<path d="M${X(mk.t)} ${PAD.t}V${PAD.t + ph}" stroke="#a78bfa" stroke-width="1.5" stroke-dasharray="2 4" opacity=".8"/>`);
    const name = String(mk.name).slice(0, 16);
    row = X(mk.t) - lastLabelX < name.length * 7 + 14 ? 1 - row : 0;
    out.push(`<text x="${X(mk.t) + 4}" y="${PAD.t + 14 + row * 16}" fill="#a78bfa" font-size="12">${esc(name)}</text>`);
    lastLabelX = X(mk.t);
  }
  // the temperature the profile asks for, dashed, next to the real one
  if (steps && lines.temp && series && series.length && !sim) {
    let d = '', pen = false;
    for (const s of series) {
      const st = s.frame != null && steps[s.frame], tt = st ? parseFloat(st.temperature) : NaN;
      if (!(tt > 0)) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${X(s.t).toFixed(1)} ${YT(tt).toFixed(1)}`; pen = true;
    }
    if (d) out.push(`<path d="${d}" stroke="#ff7a7a" stroke-width="1.8" stroke-dasharray="6 5" fill="none" opacity=".75"/>`);
  }
  if (series && series.length) {
    for (const line of LINES) if (lines[line.key]) out.push(`<path d="${path(series, line)}" stroke="${line.color}" stroke-width="3" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`);
    // each line is named where it ends
    const lastT = series[series.length - 1].t;
    if (sim || lastT > 1) {
      const ends = [];
      for (const line of LINES) {
        if (!lines[line.key]) continue;
        for (let i = series.length - 1; i >= 0; i--) { const v = line.get(series[i]); if (v != null && !Number.isNaN(v)) { ends.push({ line, v, y: line.right ? YT(v) : Y(v), x: X(series[i].t) }); break; } }
      }
      ends.sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < (sim ? 22 : 14)) ends[i].y = ends[i - 1].y + (sim ? 22 : 14);
      if (sim) {
        for (const e of ends) {
          const txt = `${LABEL[e.line.key]}  ${e.line.key === 'temp' ? fx(tv(e.v), 1) + tunit() : fx(e.v, 1) + ' ' + UNIT[e.line.key]}`;
          const tw = txt.length * 8.6 + 14, left = X(sim.t) + 24 + tw > w - PAD.r + 4, x0 = left ? X(sim.t) - 24 - tw : X(sim.t) + 20;
          out.push(`<rect x="${x0}" y="${e.y - 17}" width="${tw}" height="24" rx="6" fill="#121010" opacity=".88"/><text x="${x0 + 7}" y="${e.y}" fill="${e.line.color}" font-size="15" font-weight="600">${esc(txt)}</text>`);
        }
      }
      else for (const e of ends) {
        const left = e.x + 70 > w - PAD.r;
        out.push(`<text x="${left ? e.x - 8 : e.x + 8}" y="${e.y - 6}" fill="${e.line.color}" font-size="12" text-anchor="${left ? 'end' : 'start'}">${LABEL[e.line.key]}</text>`);
      }
    }
  }
  const now = sim ? sim.t : marker != null ? marker : (series && series.length ? series[series.length - 1].t : 0);
  out.push(`<path d="M${X(now)} ${PAD.t}V${PAD.t + ph}" stroke="#f2e8dc" stroke-width="1.5" ${marker != null ? 'stroke-dasharray="3 4"' : ''}/>`);
  if (sim) { // the handle: drag the line back and forward
    const hy = PAD.t + ph * 0.4;
    out.push(`<rect x="${X(now) - 16}" y="${hy - 30}" width="32" height="60" rx="16" fill="#f2e8dc"/><path d="M${X(now) - 4} ${hy - 14}V${hy + 14}M${X(now) + 4} ${hy - 14}V${hy + 14}" stroke="#1a1614" stroke-width="2.5" stroke-linecap="round"/>`);
  }
  if (message) out.push(`<text x="${PAD.l + pw / 2}" y="${PAD.t + ph / 2}" text-anchor="middle" fill="#8d857e" font-size="14">${message}</text>`);
  out.push('</svg>');
  const html = out.join('');
  if (host._html !== html) { host.innerHTML = html; host._html = html; } // unchanged chart: leave the page alone
}

// ---- Run simulation: replay a stored shot at the speed it ran, in full screen ----
// The progress line can be paused and dragged back and forward. Only the chart
// is drawn here (drawChart reads host._sim); this adds the clock, the profile
// steps and Pause / Play on top.
const pauseIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></svg>';

export function startSim(host, { ghost, ghostLabel } = {}) {
  const all = host._args && host._args.series;
  if (!all || all.length < 2 || host._sim) return false;
  const total = all[all.length - 1].t;
  const sim = { t: 0, total, playing: true, base: 0, t0: performance.now(), ghost: ghost || null, drawn: -1, bar: null };
  host._sim = sim;
  bindSimDrag(host);
  host._setFs(true);
  if (fsSim) { fsSim.remove(); fsSim = null; }
  const steps = host._args.steps || [];
  const bar = document.createElement('div');
  bar.className = 'simbar';
  bar.innerHTML = `<div class="simclock mono">0.0 s</div><div class="simsteps"></div>${ghost ? `<div class="simghost">Dashed: ${ghostLabel || 'previous shot'}</div>` : ''}<button class="btn simplay" data-sim="play"></button>`;
  document.body.appendChild(bar);
  sim.bar = bar;
  const pills = bar.querySelector('.simsteps'), clock = bar.querySelector('.simclock'), btn = bar.querySelector('.simplay');
  const stepName = (i) => (steps[i] && steps[i].name) || `Step ${i + 1}`;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (sim.playing) sim.playing = false;
    else { if (sim.t >= sim.total - 0.05) sim.t = 0; sim.base = sim.t; sim.t0 = performance.now(); sim.playing = true; }
  });
  const update = () => {
    const shown = all.filter((x) => x.t <= sim.t), cur = shown.length ? shown[shown.length - 1].frame : null;
    const c = sim.t.toFixed(1) + ' s'; if (clock._v !== c) { clock.textContent = c; clock._v = c; }
    let html = '';
    if (steps.length && steps.length <= 7) html = steps.map((_, i) => `<span class="simpill${i === cur ? ' on' : ''}">${esc(stepName(i))}</span>`).join('');
    else if (steps.length && cur != null) html = `<span class="simpill on">Step ${cur + 1} of ${steps.length} · ${esc(stepName(cur))}</span>`;
    if (pills._v !== html) { pills.innerHTML = html; pills._v = html; }
    const b = sim.playing ? pauseIcon + 'Pause' : playIcon + 'Play'; if (btn._v !== b) { btn.innerHTML = b; btn._v = b; }
  };
  const tick = () => {
    if (host._sim !== sim) return;
    if (sim.playing) {
      sim.t = Math.min(sim.total, sim.base + (performance.now() - sim.t0) / 1000);
      if (sim.t >= sim.total) sim.playing = false;
    }
    const q = Math.round(sim.t * 20);
    if (q !== sim.drawn) { sim.drawn = q; drawChart(host, host._args); }
    update();
    sim.raf = requestAnimationFrame(tick);
  };
  update();
  tick();
  return true;
}

export function stopSim(host, redraw = true) {
  const sim = host._sim;
  if (!sim) return;
  cancelAnimationFrame(sim.raf);
  if (sim.bar) sim.bar.remove();
  host._sim = null;
  if (redraw && host._args) { host._html = null; drawChart(host, host._args); }
}

// Touch or drag anywhere on the chart to move the progress line there (pauses)
function bindSimDrag(host) {
  if (host._simDrag) return;
  host._simDrag = true;
  host.style.touchAction = 'none';
  const move = (e) => {
    const sim = host._sim, g = host._geom, svg = host.querySelector('svg');
    if (!sim || !g || !svg) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * g.w;
    sim.t = Math.max(0, Math.min(sim.total, ((x - PAD.l) / g.pw) * g.maxT));
    sim.playing = false;
  };
  host.addEventListener('pointerdown', (e) => { if (!host._sim) return; host._dragging = true; host._wasPlaying = host._sim.playing; try { host.setPointerCapture(e.pointerId); } catch (err) { /* no capture: the move still works over the chart */ } move(e); });
  host.addEventListener('pointermove', (e) => { if (host._dragging) move(e); });
  const up = () => { // let go: keep playing from here if it was playing when grabbed
    const sim = host._sim;
    if (host._dragging && sim && host._wasPlaying && sim.t < sim.total - 0.05) { sim.base = sim.t; sim.t0 = performance.now(); sim.playing = true; }
    host._dragging = false;
  };
  host.addEventListener('pointerup', up);
  host.addEventListener('pointercancel', up);
}

// Small preview of a profile's goals for the setup screen.
export function profilePreview(profile, w = 200, h = 92) {
  const steps = (profile && profile.steps) || [];
  if (!steps.length) return `<svg width="100%" viewBox="0 0 ${w} ${h}" aria-hidden="true"></svg>`;
  const total = steps.reduce((a, s) => a + (+s.seconds || 10), 0) || 1;
  const X = (t) => 8 + (t / total) * (w - 16);
  const Y = (v) => h - 8 - (Math.min(10, +v || 0) / 10) * (h - 16);
  let t = 0, prev = 0, p = '', f = '';
  for (const s of steps) {
    const sec = +s.seconds || 10;
    const isP = (s.pump || (s.pressure != null ? 'pressure' : 'flow')) === 'pressure';
    const v = isP ? s.pressure : s.flow;
    const seg = s.transition === 'smooth'
      ? `M${X(t)} ${Y(prev)}L${X(t + sec * .4)} ${Y(v)}L${X(t + sec)} ${Y(v)}`
      : `M${X(t)} ${Y(v)}L${X(t + sec)} ${Y(v)}`;
    if (isP) p += seg; else f += seg;
    t += sec; prev = v;
  }
  return `<svg width="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Profile preview" style="display:block;background:#151211;border-radius:12px;max-height:${h}px">
    <path d="${p}" stroke="#3ddc97" stroke-width="2.5" fill="none" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>
    <path d="${f}" stroke="#4c9bff" stroke-width="2.5" fill="none" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/></svg>`;
}
