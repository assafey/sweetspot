// Quick editor: the simple Pressure and Flow profiles. Three phases (preinfuse,
// hold, decline) as cards of sliders under a chart, a thermometer that moves
// every phase's temperature together, and a weight to stop at.

import { state, emit, set } from '../store.js';
import { api } from '../api.js';
import { actions } from '../controller.js';
import { esc, fx, toast, backButton, numin, clampNum } from '../util.js';
import { maxTimeFor, setMaxTime } from '../maxtime.js';
import { blankQuick, parseQuick, switchKind, toQuickProfile, quickCurve, withEditor } from '../quickmodel.js';
import { BANDS } from './pchart.js';
import { openProfiles, selectAfterSave } from './profiles.js';

const Q = { rec: null, m: null, dirty: false, saving: false, leaveArmed: false, held: null, drag: null };
const COLORS = [BANDS.Fill, BANDS.Pour, BANDS.Finish];
const clone = (x) => JSON.parse(JSON.stringify(x));

export function openQuick(rec, kind = 'pressure') {
  if (state.shot) return;
  Q.rec = rec || null;
  Q.m = rec ? parseQuick(rec.profile) : blankQuick(kind);
  if (!Q.m) return;
  Q.m = clone(Q.m);
  if (!rec) Q.m.title = '';
  Q.dirty = !rec; Q.saving = false; Q.held = null; Q.drag = null;
  set({ view: 'quick' });
}

const own = () => Q.rec && !Q.rec.isDefault;
export function quickKey() { return Q.held || JSON.stringify([Q.m, Q.dirty, Q.saving, Q.rec && Q.rec.id]); }

const get = (path) => path.split('.').reduce((o, k) => o[k], Q.m);
function put(path, v) {
  const ks = path.split('.'); let o = Q.m;
  for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
  o[ks[ks.length - 1]] = v; Q.dirty = true;
}

// ---------- chart ----------
const GEO = { W: 1060, H: 190, L: 46, R: 10, T: 12, B: 30 };
const yMax = (m) => (m.kind === 'pressure' ? 11 : 8);

// The four dots you can drag. 1 and 2 sit on the same line (the end of preinfusion): 1 is where it moves on, 2 where the hold starts.
function handles(m) {
  const pr = m.kind === 'pressure', t1 = m.pre.secs, t2 = t1 + m.hold.secs;
  return [[t1, pr ? m.pre.exitP : m.pre.flow], [t1, m.hold.level], [t2, m.hold.level], [t2 + m.decline.secs, m.decline.to]];
}
// Where a handle's position goes in the model: [seconds path, value path, min secs, max secs, min value, max value]
function handleTargets(m) {
  const pr = m.kind === 'pressure';
  return [
    ['pre.secs', pr ? 'pre.exitP' : 'pre.flow', pr ? [0.5, 11] : [0.5, 10]],
    ['pre.secs', 'hold.level', pr ? [1, 12] : [0.1, 8]],
    ['hold.secs', 'hold.level', pr ? [1, 12] : [0.1, 8]],
    ['decline.secs', 'decline.to', pr ? [0.5, 12] : [0.1, 8]],
  ];
}
function handleLabel(m, i) {
  const u = m.kind === 'pressure' ? 'bar' : 'ml/s', v = (n) => `${n.toFixed(1)} ${u}`;
  return [`Up to ${Math.round(m.pre.secs)} s · ${v(m.kind === 'pressure' ? m.pre.exitP : m.pre.flow)}`, `Hold at ${v(m.hold.level)}`, `For ${Math.round(m.hold.secs)} s · ${v(m.hold.level)}`, `Over ${Math.round(m.decline.secs)} s · ${v(m.decline.to)}`][i];
}

function chart(m) {
  const { W, H, L, R, T, B } = GEO, pressure = m.kind === 'pressure';
  const { segs, total: t0 } = quickCurve(m), ymax = yMax(m), total = Q.drag ? Q.drag.total : t0;
  const X = (t) => L + (Math.min(t, total) / total) * (W - L - R), Y = (v) => T + (H - T - B) * (1 - Math.min(ymax, Math.max(0, v)) / ymax);
  const o = [`<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block" role="img" aria-label="Profile preview">`];
  for (let v = 1; v <= ymax; v += 2) o.push(`<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#2A2421"/><text x="${L - 10}" y="${Y(v) + 4}" fill="#8d857e" font-size="12" text-anchor="end">${v}</text>`);
  for (let t = 0; t <= total; t += 20) o.push(`<line y1="${T}" y2="${H - B}" x1="${X(t)}" x2="${X(t)}" stroke="#2A2421"/><text x="${X(t)}" y="${H - 10}" fill="#8d857e" font-size="12" text-anchor="middle">${t ? t + ' s' : 'start'}</text>`);
  o.push(`<text x="14" y="${H / 2 - 10}" fill="#8d857e" font-size="12" transform="rotate(-90 14 ${H / 2 - 10})" text-anchor="middle">${pressure ? 'pressure (bar)' : 'flow (ml/s)'}</text>`);
  segs.forEach((s) => {
    const c = COLORS[s.phase];
    let d = s.pts.map(([t, v], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
    if (s.jump) d = `M${X(s.jump[0])} ${Y(s.jump[1])}L${X(s.jump[0])} ${Y(s.jump[2])}` + d.replace('M', 'L');
    o.push(`<path d="${d}" stroke="${c}" stroke-width="20" fill="none" opacity=".3" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
  });
  if (m.pre.secs > 0) o.push(`<circle cx="${X(0)}" cy="${Y(pressure ? 1 : m.pre.flow)}" r="8" fill="#F2E8DC" stroke="#151211" stroke-width="3"/>`);
  const hs = handles(m);
  hs.forEach(([t, v], i) => {
    const on = Q.drag && Q.drag.i === i;
    if (on) o.push(`<line x1="${X(t)}" x2="${X(t)}" y1="${T}" y2="${H - B}" stroke="#F2E8DC" stroke-dasharray="3 4" opacity=".7"/><line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#F2E8DC" stroke-dasharray="3 4" opacity=".7"/>`);
    o.push(`<circle cx="${X(t)}" cy="${Y(v)}" r="${on ? 11 : 8}" fill="#F2E8DC" stroke="#151211" stroke-width="3"/><circle data-qh="${i}" cx="${X(t)}" cy="${Y(v)}" r="22" fill="transparent" style="cursor:grab"/>`);
  });
  if (Q.drag) {
    const i = Q.drag.i, [t, v] = hs[i], x = X(t), y = Y(v), right = x > W - 220, w = 190;
    o.push(`<rect x="${right ? x - w - 16 : x + 16}" y="${Math.max(2, y - 44)}" width="${w}" height="30" rx="8" fill="#2A2421" stroke="#F2E8DC"/><text x="${(right ? x - w - 16 : x + 16) + w / 2}" y="${Math.max(2, y - 44) + 20}" fill="#F2E8DC" font-size="15" text-anchor="middle" font-family="Geist Mono, monospace">${handleLabel(m, i)}</text>`);
  } else o.push(`<text x="${W - R - 4}" y="${T + 8}" fill="#8d857e" font-size="11" text-anchor="end">Drag the dots to shape the curve</text>`);
  o.push('</svg>');
  return o.join('');
}

// ---------- controls ----------
// The number beside a slider: tap it to type a value instead of dragging.
const qval = (path, label, unit, v, step, offAt0) => `<span class="mono qval">${numin(`data-qn="${path}" data-step="${step}"`, v, step < 1 ? 1 : 0, label)}<small data-qu="${path}" data-unit="${unit}" data-off="${offAt0 ? 1 : 0}">${offAt0 && v === 0 ? 'off' : unit}</small></span>`;
const slider = (path, label, unit, min, max, step, o = {}) => {
  const v = +get(path) || 0, pct = Math.round(((v - min) / (max - min)) * 100);
  return `<div class="qrow"><div class="qlabel"><span class="faint">${label}</span>${qval(path, label, unit, v, step, o.offAt0)}</div>
    <input type="range" class="qs" data-q="${path}" min="${min}" max="${max}" step="${step}" value="${v}" style="--p:${pct}%" aria-label="${label}"></div>`;
};
const temp = (i) => `<div class="qtemp"><span class="faint">Temp</span><button class="sbtn xs" data-qt="${i}" data-d="-0.5" aria-label="Colder">−</button><span class="mono qval">${numin(`data-qtn="${i}"`, Q.m.temps[i], 1, 'Temperature')}<small>°</small></span><button class="sbtn xs" data-qt="${i}" data-d="0.5" aria-label="Hotter">+</button></div>`;
const phase = (n, name, color, body, i) => `<div class="card qphase" style="--c:${color}"><b>${n} · ${name}</b><div class="qbody">${body}</div>${temp(i)}</div>`;

export function renderQuick(el) {
  const m = Q.m;
  if (!m) { el.innerHTML = ''; return; }
  const pr = m.kind === 'pressure';
  const t0 = m.temps[0], pct = Math.round(((Math.min(105, Math.max(80, t0)) - 80) / 25) * 100);
  const cards = [
    phase(1, 'Preinfuse', COLORS[0], slider('pre.secs', 'Up to', 's', 0, 60, 1) + slider('pre.flow', 'Flow', 'ml/s', 0.5, 10, 0.1) + slider('pre.exitP', 'Move on at pressure', 'bar', 0.5, 11, 0.1), 0),
    phase(2, pr ? 'Rise and hold' : 'Hold', COLORS[1], slider('hold.secs', 'For', 's', 0, 127, 1)
      + (pr ? slider('hold.limit', 'Limit flow', 'ml/s', 0, 8, 0.1, { offAt0: true }) + slider('hold.level', 'Pressure', 'bar', 1, 12, 0.1)
        : slider('hold.level', 'Flow', 'ml/s', 0.1, 8, 0.1) + slider('hold.limit', 'Limit pressure', 'bar', 0, 12, 0.1, { offAt0: true })), 1),
    phase(3, 'Decline', COLORS[2], slider('decline.secs', 'Over', 's', 0, 127, 1) + (pr ? slider('decline.to', 'Down to', 'bar', 0.5, 12, 0.1) : slider('decline.to', 'Down to', 'ml/s', 0.1, 8, 0.1)), 2),
  ].join('');
  const label = own() || !Q.rec ? 'Save' : 'Save as my copy';
  el.innerHTML = `
  <div class="quick">
    <div class="row" style="justify-content:flex-start;gap:14px">
      ${backButton('data-qe="close"')}<h1 style="font-size:24px;margin:0">Quick editor</h1>
      <span class="seg" style="margin-left:6px"><button class="${pr ? 'on' : ''}" data-qk="pressure">Pressure</button><button class="${pr ? '' : 'on'}" data-qk="flow">Flow</button></span>
      <input class="input" data-qe="title" value="${esc(m.title)}" placeholder="Name your profile" aria-label="Profile name" style="max-width:300px;margin-left:auto">
    </div>
    <div class="card qchartcard"><div class="qchart" data-qchart>${chart(m)}</div>
      <div class="qthermo"><button class="sbtn sm" data-qall="1" aria-label="Hotter, all phases">+</button>
        <div class="qtube"><div data-qfill style="height:${pct}%"></div></div>
        <span class="mono" data-qall-v style="color:var(--coral);font-size:14px">${fx(t0)}°C</span><span class="faint" style="font-size:11px">all phases</span>
        <button class="sbtn sm" data-qall="-1" aria-label="Colder, all phases">−</button></div></div>
    <div class="qphases">${cards}
      <div class="card qphase qstop" style="--c:var(--cream)"><b>4 · Stop at weight</b><span class="mono qval">${numin('data-qn="weight" data-step="0.5"', m.weight, 1, 'Stop at weight')}<small data-qu="weight" data-unit="g" data-off="0">g</small></span>
        <input type="range" class="qs vert" data-q="weight" min="0" max="150" step="0.5" value="${m.weight}" style="--p:${Math.round((Math.min(150, m.weight) / 150) * 100)}%" aria-label="Stop at weight"><span class="faint" style="font-size:12px">weight in the cup</span></div></div>
    <div class="row">
      <span class="faint" style="font-size:12px">${Q.dirty ? 'Unsaved changes' : own() ? 'Your profile · Save updates it' : Q.rec ? 'Built-in profile · saving makes your own copy' : 'New profile · Save creates it'}</span>
      <span style="display:flex;gap:10px"><button class="btn" data-qe="cancel" style="height:48px">Cancel</button><button class="btn primary" data-qe="save" style="height:48px" ${Q.saving ? 'disabled' : ''}>${label}</button></span>
    </div>
  </div>`;
  bind(el);
}

function bind(el) {
  const on = (k, fn) => { const b = el.querySelector(`[data-qe="${k}"]`); if (b) b.addEventListener('click', fn); };
  const leave = () => {
    if (Q.dirty && !Q.leaveArmed) { Q.leaveArmed = true; toast('Unsaved changes. Tap again to leave without saving.', 4000); setTimeout(() => { Q.leaveArmed = false; }, 4000); return; }
    Q.leaveArmed = false; openProfiles();
  };
  on('close', leave); on('cancel', leave); on('save', save);
  const title = el.querySelector('[data-qe="title"]');
  title.addEventListener('change', () => { Q.m.title = title.value.trim(); Q.dirty = true; emit(); });
  el.querySelectorAll('[data-qk]').forEach((b) => b.addEventListener('click', () => { Q.m = switchKind(Q.m, b.dataset.qk); Q.dirty = true; emit(); }));
  el.querySelectorAll('[data-qt]').forEach((b) => b.addEventListener('click', () => {
    const i = +b.dataset.qt; Q.m.temps[i] = Math.min(105, Math.max(80, Math.round((Q.m.temps[i] + +b.dataset.d) * 10) / 10)); Q.dirty = true; emit();
  }));
  el.querySelectorAll('[data-qtn]').forEach((n) => n.addEventListener('change', () => {
    const v = parseFloat(n.value); if (Number.isNaN(v)) { emit(); return; }
    Q.m.temps[+n.dataset.qtn] = Math.round(clampNum(v, 80, 105) * 10) / 10; Q.dirty = true; emit();
  }));
  el.querySelectorAll('[data-qn]').forEach((n) => n.addEventListener('change', () => {
    const sl = el.querySelector(`.qs[data-q="${n.dataset.qn}"]`), v = parseFloat(n.value);
    if (!sl || Number.isNaN(v)) { emit(); return; }
    put(n.dataset.qn, Math.round(clampNum(v, +sl.min, +sl.max) * 10) / 10); emit();
  }));
  el.querySelectorAll('[data-qall]').forEach((b) => b.addEventListener('click', () => {
    const d = +b.dataset.qall;
    Q.m.temps = Q.m.temps.map((t) => Math.min(105, Math.max(80, Math.round((t + d) * 10) / 10))); Q.dirty = true;
    toast(`All phases ${d > 0 ? '+' : '−'}1°`); emit();
  }));
  // Sliders write the model while dragging but don't rebuild the page (that would drop the finger); the page rebuilds on release.
  el.querySelectorAll('.qs').forEach((s) => {
    const path = s.dataset.q;
    s.addEventListener('pointerdown', () => { Q.held = quickKey(); window.addEventListener('pointerup', release, { once: true }); window.addEventListener('pointercancel', release, { once: true }); });
    s.addEventListener('input', () => {
      put(path, +s.value);
      const v = +s.value, min = +s.min, max = +s.max;
      s.style.setProperty('--p', Math.round(((v - min) / (max - min)) * 100) + '%');
      showVal(el, s);
      el.querySelector('[data-qchart]').innerHTML = chart(Q.m);
      if (!Q.held) emit();
    });
    s.addEventListener('change', () => { if (!Q.held) return; release(); });
  });
  function release() { if (Q.held) { Q.held = null; emit(); } }
  bindDrag(el);
}

// Dragging a dot: left/right sets the time of its phase, up/down its pressure or flow. The sliders follow.
function bindDrag(el) {
  const box = el.querySelector('[data-qchart]');
  box.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('[data-qh]'); if (!h || Q.drag) return;
    e.preventDefault();
    const i = +h.dataset.qh;
    Q.held = quickKey(); Q.drag = { i, total: quickCurve(Q.m).total };
    box.innerHTML = chart(Q.m);
    const move = (ev) => {
      const svg = box.querySelector('svg'), r = svg.getBoundingClientRect(), { W, H, L, R, T, B } = GEO;
      const x = ((ev.clientX - r.left) / r.width) * W, y = ((ev.clientY - r.top) / r.height) * H;
      const t = Math.max(0, Math.min(Q.drag.total, ((x - L) / (W - L - R)) * Q.drag.total));
      const ymax = yMax(Q.m), v = Math.max(0, Math.min(ymax, ymax * (1 - (y - T) / (H - T - B))));
      const [sp, vp, [vmin, vmax]] = handleTargets(Q.m)[i], m = Q.m;
      const base = i === 0 || i === 1 ? 0 : i === 2 ? m.pre.secs : m.pre.secs + m.hold.secs;
      const lim = sp === 'pre.secs' ? 60 : 127;
      put(sp, Math.max(0, Math.min(lim, Math.round(t - base))));
      put(vp, Math.max(vmin, Math.min(vmax, Math.round(v * 10) / 10)));
      box.innerHTML = chart(m); syncControls(el);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      Q.drag = null; Q.held = null; emit();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
}

// Put the model's numbers into the sliders and their labels without rebuilding the page.
function syncControls(el) {
  el.querySelectorAll('.qs').forEach((s) => {
    const v = +get(s.dataset.q), min = +s.min, max = +s.max;
    s.value = v; s.style.setProperty('--p', Math.round(((v - min) / (max - min)) * 100) + '%');
    showVal(el, s);
  });
}

// Show a slider's value in the number beside it (and "off" for a limit at 0), unless that number is the one being typed in.
function showVal(el, s) {
  const v = +s.value, n = el.querySelector(`[data-qn="${s.dataset.q}"]`), u = el.querySelector(`[data-qu="${s.dataset.q}"]`);
  if (n && document.activeElement !== n && !document.querySelector('#keybar:not([hidden])')) { n.value = v.toFixed(+s.step < 1 ? 1 : 0); n.style.width = n.value.length + 1 + 'ch'; }
  if (u) u.textContent = u.dataset.off === '1' && v === 0 ? 'off' : u.dataset.unit;
}

async function save() {
  const m = Q.m;
  if (!m.title.trim()) { toast('Give the profile a name first', 4000); const f = document.querySelector('.quick [data-qe="title"]'); if (f) f.focus(); return; }
  Q.saving = true; emit();
  try {
    const mine = own();
    const profile = toQuickProfile({ ...m, title: m.title.trim() }, Q.rec ? Q.rec.profile : {});
    if (Q.rec && !mine && profile.title === Q.rec.profile.title) profile.title = `${profile.title} (mine)`;
    const rec = mine ? await api.updateProfile(Q.rec.id, { profile, metadata: withEditor(Q.rec, 'quick') }) : await api.createProfile({ profile, parentId: Q.rec ? Q.rec.id : undefined, metadata: withEditor(Q.rec, 'quick') });
    if (mine && Q.rec.profile.title !== profile.title) { const mx = maxTimeFor(Q.rec.profile.title); if (mx) await setMaxTime(profile.title, mx, Q.rec.profile.title); }
    let loaded = true;
    if (mine && rec) { await actions.remapProfileId(Q.rec.id, rec.id); loaded = await actions.syncWorkflowProfile(Q.rec.id, Q.rec.profile.title, rec); }
    await actions.reloadProfiles();
    if (loaded) toast(mine ? 'Profile saved' : `Saved “${profile.title}”`);
    Q.dirty = false; Q.saving = false;
    selectAfterSave(rec && rec.id);
    openProfiles();
  } catch (e) { Q.saving = false; toast('Could not save: ' + e.message, 5000); emit(); }
}
