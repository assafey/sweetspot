// Quick editor: the simple Pressure and Flow profiles. Three phases (preinfuse,
// hold, decline) as cards of sliders under a chart, a thermometer that moves
// every phase's temperature together, and a weight to stop at.

import { state, emit, set } from '../store.js';
import { api } from '../api.js';
import { actions } from '../controller.js';
import { esc, fx, toast, backButton } from '../util.js';
import { maxTimeFor, setMaxTime } from '../maxtime.js';
import { blankQuick, parseQuick, switchKind, toQuickProfile, quickCurve, withEditor } from '../quickmodel.js';
import { BANDS } from './pchart.js';
import { openProfiles, selectAfterSave } from './profiles.js';

const Q = { rec: null, m: null, dirty: false, saving: false, leaveArmed: false, held: null };
const COLORS = [BANDS.Fill, BANDS.Pour, BANDS.Finish];
const clone = (x) => JSON.parse(JSON.stringify(x));

export function openQuick(rec, kind = 'pressure') {
  if (state.shot) return;
  Q.rec = rec || null;
  Q.m = rec ? parseQuick(rec.profile) : blankQuick(kind);
  if (!Q.m) return;
  Q.m = clone(Q.m);
  if (!rec) Q.m.title = '';
  Q.dirty = !rec; Q.saving = false; Q.held = null;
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
function chart(m) {
  const W = 1060, H = 190, L = 46, R = 10, T = 12, B = 30, pressure = m.kind === 'pressure';
  const { segs, total } = quickCurve(m), ymax = pressure ? 11 : 8;
  const X = (t) => L + (t / total) * (W - L - R), Y = (v) => T + (H - T - B) * (1 - Math.min(ymax, Math.max(0, v)) / ymax);
  const o = [`<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block" role="img" aria-label="Profile preview">`];
  for (let v = 1; v <= ymax; v += 2) o.push(`<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#2A2421"/><text x="${L - 10}" y="${Y(v) + 4}" fill="#8d857e" font-size="12" text-anchor="end">${v}</text>`);
  for (let t = 0; t <= total; t += 20) o.push(`<line y1="${T}" y2="${H - B}" x1="${X(t)}" x2="${X(t)}" stroke="#2A2421"/><text x="${X(t)}" y="${H - 10}" fill="#8d857e" font-size="12" text-anchor="middle">${t ? t + ' s' : 'start'}</text>`);
  o.push(`<text x="14" y="${H / 2 - 10}" fill="#8d857e" font-size="12" transform="rotate(-90 14 ${H / 2 - 10})" text-anchor="middle">${pressure ? 'pressure (bar)' : 'flow (ml/s)'}</text>`);
  const dots = [];
  segs.forEach((s) => {
    const c = COLORS[s.phase];
    let d = s.pts.map(([t, v], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
    if (s.jump) d = `M${X(s.jump[0])} ${Y(s.jump[1])}L${X(s.jump[0])} ${Y(s.jump[2])}` + d.replace('M', 'L');
    o.push(`<path d="${d}" stroke="${c}" stroke-width="20" fill="none" opacity=".3" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (s.jump) dots.push(s.jump.slice(0, 2), [s.jump[0], s.jump[2]]);
    else dots.push(s.pts[0]);
    dots.push(s.pts[s.pts.length - 1]);
  });
  dots.forEach(([t, v]) => o.push(`<circle cx="${X(t)}" cy="${Y(v)}" r="8" fill="#F2E8DC" stroke="#151211" stroke-width="3"/>`));
  o.push('</svg>');
  return o.join('');
}

// ---------- controls ----------
const slider = (path, label, unit, min, max, step, o = {}) => {
  const v = +get(path) || 0, pct = Math.round(((v - min) / (max - min)) * 100);
  const text = o.offAt0 && v === 0 ? 'off' : `${v.toFixed(step < 1 ? 1 : 0)} ${unit}`;
  return `<div class="qrow"><div class="qlabel"><span class="faint">${label}</span><span class="mono" data-qv="${path}" data-unit="${unit}" data-off="${o.offAt0 ? 1 : 0}">${text}</span></div>
    <input type="range" class="qs" data-q="${path}" min="${min}" max="${max}" step="${step}" value="${v}" style="--p:${pct}%" aria-label="${label}"></div>`;
};
const temp = (i) => `<div class="qtemp"><span class="faint">Temp</span><button class="sbtn xs" data-qt="${i}" data-d="-0.5" aria-label="Colder">−</button><span class="mono" data-qtv="${i}">${fx(Q.m.temps[i])}°</span><button class="sbtn xs" data-qt="${i}" data-d="0.5" aria-label="Hotter">+</button></div>`;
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
      <div class="card qphase qstop" style="--c:var(--cream)"><b>4 · Stop at weight</b><span class="mono" data-qv="weight" data-unit="g">${fx(m.weight)} g</span>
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
      const t = el.querySelector(`[data-qv="${path}"]`);
      if (t) t.textContent = t.dataset.off === '1' && v === 0 ? 'off' : `${v.toFixed(+s.step < 1 ? 1 : 0)} ${t.dataset.unit}`;
      el.querySelector('[data-qchart]').innerHTML = chart(Q.m);
      if (!Q.held) emit();
    });
    s.addEventListener('change', () => { if (!Q.held) return; release(); });
  });
  function release() { if (Q.held) { Q.held = null; emit(); } }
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
    await actions.reloadProfiles();
    toast(mine ? 'Profile saved' : `Saved “${profile.title}”`);
    Q.dirty = false; Q.saving = false;
    selectAfterSave(rec && rec.id);
    openProfiles();
  } catch (e) { Q.saving = false; toast('Could not save: ' + e.message, 5000); emit(); }
}
