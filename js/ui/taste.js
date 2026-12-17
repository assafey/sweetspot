// Step 3: what the shot did, how it tasted, and a hint for the next one.

import { state, prefs, emit } from '../store.js';
import { actions } from '../controller.js';
import { esc, fx, icon, uploadIcon } from '../util.js';
import { drawChart } from './chart.js';
import { dialIn } from '../goals.js';

// Upload to Visualizer (only when Visualizer is connected and does not upload
// by itself), or a mark once the shot is on Visualizer.
function visButton(shot) {
  const v = state.vis;
  if (!v.connected) return '';
  const pos = 'position:absolute;right:0;top:-4px;height:40px;gap:6px;padding:0 14px;font-size:14px;background:transparent;border:1px solid #2f5d58;color:#5fd0c4';
  if (shot.visualizerId) return `<a class="btn" style="${pos}" href="https://visualizer.coffee/shots/${encodeURIComponent(shot.visualizerId)}" target="_blank" rel="noopener">✓ Uploaded</a>`;
  if (v.auto) return '';
  return `<button class="btn" data-act="upload" style="${pos}" ${shot.uploading ? 'disabled' : ''}>${shot.uploading ? '<span class="spin"></span> Uploading…' : uploadIcon + 'Upload'}</button>`;
}

export function tasteKey() {
  const s = state.lastShot;
  return JSON.stringify([s && s.samples.length, s && s.id, state.taste && state.taste.rating, state.taste && state.taste.auto, state.vis, s && s.visualizerId, s && s.uploading]);
}

// Auto-save: with nobody touching the screen for prefs.autoSaveSecs, the shot is
// saved without a rating. Any tap or typing starts the count again.
const autoOn = () => prefs.autoSaveTaste && !prefs.skipTaste;
const left = (t) => Math.max(0, Math.ceil((t.deadline - Date.now()) / 1000));
const arm = (t) => { t.deadline = Date.now() + prefs.autoSaveSecs * 1000; };

export function patchTaste(el) {
  const t = state.taste;
  if (!t || !state.lastShot || !autoOn()) return;
  if (!t.deadline) arm(t);
  if (Date.now() >= t.deadline) { t.deadline = 0; actions.saveNoRating(); return; }
  const n = el.querySelector('[data-live="autosave"]');
  const txt = left(t) + ' s';
  if (n && n._txt !== txt) { n._txt = txt; n.textContent = txt; }
}

const delta = (a, b, d = 1, unit = '') => (a == null || b == null ? null : `${a - b >= 0 ? '+' : '−'}${Math.abs(a - b).toFixed(d)}${unit}`);

export function renderTaste(el) {
  const shot = state.lastShot;
  if (!shot) {
    el.innerHTML = `<div class="empty" style="max-width:560px;margin:80px auto;text-align:center">No shot to taste yet. Pull a shot and this screen opens when it ends.</div>`;
    return;
  }
  const t = state.taste || (state.taste = { rating: 0, balance: 0, body: 2, notes: '' });
  const m = shot.metrics || {}, p = shot.previous && shot.previous.metrics;
  const ctx = shot.context || {};
  const hint = () => dialIn(m, shot.profileData, ctx, t.balance);
  const h = hint();
  const cmp = [delta(m.time, p && p.time, 1, ' s'), delta(m.yield, p && p.yield, 1, ' g'), delta(m.peak, p && p.peak, 1, ' bar')];
  el.innerHTML = `
  <div class="taste">
    <section class="panel">
      <div class="tiles five">
        <div class="tile"><div class="k">Time</div><div class="v">${fx(m.time)}<small> s</small></div><div class="sub">${p ? 'prev ' + fx(p.time) : '&nbsp;'}</div></div>
        <div class="tile"><div class="k">Yield</div><div class="v">${fx(m.yield)}<small> g</small></div><div class="sub">${ctx.targetYield ? 'target ' + fx(ctx.targetYield) : '&nbsp;'}</div></div>
        <div class="tile"><div class="k">Ratio</div><div class="v">${m.ratio ? '1:' + m.ratio.toFixed(2) : '–'}</div><div class="sub">${m.dose ? fx(m.dose) + ' g in' : '&nbsp;'}</div></div>
        <div class="tile"><div class="k">Peak pressure</div><div class="v">${fx(m.peak)}<small> bar</small></div><div class="sub">${p ? 'prev ' + fx(p.peak) : '&nbsp;'}</div></div>
        <div class="tile"><div class="k">Preinfusion</div><div class="v">${fx(m.preinfusion)}<small> s</small></div><div class="sub">${m.firstDrops != null ? 'first drops ' + fx(m.firstDrops) + ' s' : '&nbsp;'}</div></div>
      </div>
      <div class="chartcard">
        <div class="chart" data-live="chart"></div>
        <div class="goalrow">${h.rows.map((r) => `<span class="gchip ${r.status}"><span class="k">${r.label}</span><span class="mono">${r.actual != null ? r.actual.toFixed(r.digits) : '–'}<small> ${r.unit}</small></span><span class="g mono">${r.goal != null ? (r.fromProfile ? 'profile ' : 'goal ') + r.goal.toFixed(r.digits) : 'no goal'}</span></span>`).join('')}</div>
        ${p ? `<div class="chips-row"><span class="faint" style="font-size:13px;padding:6px 0">vs previous</span>${cmp.filter(Boolean).map((c, i) => `<span class="cmp">${['time', 'yield', 'peak'][i]} ${c}</span>`).join('')}</div>` : ''}
      </div>
    </section>
    <aside class="side">
      <div class="card" style="display:flex;flex-direction:column;gap:16px">
        <div style="position:relative"><h1 style="margin:0;font-size:20px;font-weight:600">How did it taste?</h1>${visButton(shot)}
          <div class="faint" style="font-size:13px;margin-top:4px">${esc([ctx.coffeeName, shot.profile, ctx.grinderSetting && 'grind ' + ctx.grinderSetting].filter(Boolean).join(' · '))}</div></div>
        <div style="display:flex;flex-direction:column;gap:8px"><span class="row"><span class="label">Overall</span>${t.auto ? `<span style="font-size:12px;color:var(--amber)">suggested from goals · ${t.met} of ${t.measured} met · tap to change</span>` : ''}</span>
          <div class="rate">${[1, 2, 3, 4, 5].map((n) => `<button data-rate="${n}" class="${n === t.rating ? 'on' : n < t.rating ? 'lit' : ''}${t.auto ? ' auto' : ''}" aria-label="Rate ${n} of 5">${n}</button>`).join('')}</div></div>
        <label style="display:flex;flex-direction:column;gap:6px"><span class="label">Balance</span>
          <input type="range" min="-2" max="2" step="1" value="${t.balance}" data-in="balance">
          <span class="scale-labels"><span>Sour</span><span>Balanced</span><span>Bitter</span></span></label>
        <label style="display:flex;flex-direction:column;gap:6px"><span class="label">Body</span>
          <input type="range" min="0" max="4" step="1" value="${t.body}" data-in="body">
          <span class="scale-labels"><span>Thin</span><span>Syrupy</span></span></label>
        <label style="display:flex;flex-direction:column;gap:6px"><span class="label">Notes</span>
          <textarea class="input" rows="2" data-in="notes" placeholder="What did you taste?">${esc(t.notes)}</textarea></label>
      </div>
      <div class="tip" data-live="tip">${tipHtml(h)}</div>
      <div style="margin-top:auto;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px">
        <button class="btn primary" style="height:56px;font-size:16px" data-act="save">Save with rating</button>
        <button class="btn" style="height:56px" data-act="skip" title="Keep the shot, without a rating">Save without rating${autoOn() ? ' <span class="mono faint" style="margin-left:6px" data-live="autosave"></span>' : ''}</button>
      </div>
    </aside>
  </div>`;

  if (autoOn()) {
    if (!t.deadline || Date.now() >= t.deadline) arm(t);   // a stale count from an earlier visit
    const again = () => arm(t);
    const box = el.querySelector('.taste');
    box.addEventListener('pointerdown', again, true);
    box.addEventListener('input', again, true);
    box.addEventListener('keydown', again, true);
    patchTaste(el);
  }
  el.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => { t.rating = +b.dataset.rate; t.auto = false; emit(); }));
  // sliders update the hint in place, so dragging isn't interrupted by a re-render
  el.querySelectorAll('input[type=range]').forEach((r) => r.addEventListener('input', () => {
    t[r.dataset.in] = +r.value;
    el.querySelector('[data-live="tip"]').innerHTML = tipHtml(hint());
    bindTip(el, hint);
  }));
  bindTip(el, hint);
  el.querySelector('textarea').addEventListener('input', (e) => { t.notes = e.target.value; });
  el.querySelector('[data-act="save"]').addEventListener('click', actions.saveTaste);
  el.querySelector('[data-act="skip"]').addEventListener('click', actions.saveNoRating);
  const up = el.querySelector('[data-act="upload"]');
  if (up) up.addEventListener('click', actions.uploadLastShot);
  drawTasteChart(el);
}

function tipHtml(h) {
  return `${icon.bulb}<div style="display:flex;flex-direction:column;gap:6px"><div class="t">${esc(h.title)}</div><div class="s">${esc(h.text)}</div>
    ${h.grind != null ? `<button class="btn" data-apply-grind="${h.grind}" style="align-self:flex-start;height:38px;margin-top:2px">Use grind ${h.grind.toFixed(1)} next</button>` : ''}</div>`;
}
function bindTip(el, hint) {
  const b = el.querySelector('[data-apply-grind]');
  if (b) b.addEventListener('click', () => { actions.setNextGrind(+b.dataset.applyGrind); b.textContent = 'Next time: grind ' + (+b.dataset.applyGrind).toFixed(1) + ' ✓'; b.disabled = true; });
}

export function drawTasteChart(el) {
  const shot = state.lastShot, chart = el.querySelector('[data-live="chart"]');
  if (!shot || !chart) return;
  drawChart(chart, {
    series: shot.samples,
    ghost: prefs.showGhost && shot.previous ? shot.previous.samples : null,
    lines: prefs.lines,
    steps: shot.profileData && shot.profileData.steps,
    marker: shot.metrics ? shot.metrics.time : null,
    preinfusionEnd: shot.metrics ? shot.metrics.preinfusion : null,
  });
}
