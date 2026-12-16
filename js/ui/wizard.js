// Step-by-step profile editor: Fill → Pause → Pour → Finish → Review.
// Works on the phase model (profilemodel.js); the preview and the plain-words
// description follow every change. Built-in profiles save as your own copy.

import { state, emit, set } from '../store.js';
import { api } from '../api.js';
import { actions } from '../controller.js';
import { esc, fx, toast, backButton } from '../util.js';
import { maxTimeFor, setMaxTime } from '../maxtime.js';
import { blankModel, toProfile, describe, timeline, stepPhases, scanList } from '../profilemodel.js';
import { profileChart, LEGEND, BANDS } from './pchart.js';
import { openProfiles, selectAfterSave } from './profiles.js';
import { openEditor } from './editor.js';

const PHASES = ['Fill', 'Pause', 'Pour', 'Finish', 'Review'];
const W = { rec: null, m: null, at: 'Fill', saving: false, dirty: false, leaveArmed: false, open: '' };

export function openWizard(rec, model) {
  if (state.shot) return;
  W.rec = rec; W.m = model ? JSON.parse(JSON.stringify(model)) : blankModel();
  { const mx = maxTimeFor(rec && rec.profile && rec.profile.title); W.m.finish.maxOn = !!mx; W.m.finish.maxSecs = mx || 45; }
  if (!rec) W.m.title = '';
  W.at = W.m.fill.on || !rec ? 'Fill' : W.m.pause.on ? 'Pause' : 'Pour';
  W.dirty = !rec; W.saving = false; W.open = '';
  set({ view: 'pedit' });
}

export function wizardKey() { return JSON.stringify([W.at, W.m, W.saving, W.dirty, W.open, W.rec && W.rec.id]); }

// ---------- generic controls bound to a model path ----------
const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), W.m);
function put(path, v) {
  const ks = path.split('.'); let o = W.m;
  for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
  o[ks[ks.length - 1]] = v;
  const ph = ks[0];
  if (W.m[ph] && typeof W.m[ph] === 'object' && 'dirty' in W.m[ph]) W.m[ph].dirty = true;
  if (path.startsWith('pour.scan.')) W.m.pour.scan.edited = true;
  W.dirty = true; emit();
}
const num = (path, label, unit, step, min, max, digits = 1, sub = '') => `<div class="wrow"><span><span class="wl">${label}</span>${sub ? `<br><span class="faint" style="font-size:12px">${sub}</span>` : ''}</span>
  <span class="estep"><button class="sbtn sm" data-n="${path}" data-s="${-step}" data-min="${min}" data-max="${max}" aria-label="Less ${label}">−</button><span class="mono">${(+get(path) || 0).toFixed(digits)}<small> ${unit}</small></span><button class="sbtn sm" data-n="${path}" data-s="${step}" data-min="${min}" data-max="${max}" aria-label="More ${label}">+</button></span></div>`;
const part = (path, label, unit, step, min, max, digits = 1) => `<div class="wpart"><span class="faint">${label}</span><span class="mono">${(+get(path) || 0).toFixed(digits)}<small> ${unit}</small></span>
  <span style="display:flex;gap:6px"><button class="sbtn sm" data-n="${path}" data-s="${-step}" data-min="${min}" data-max="${max}">−</button><button class="sbtn sm" data-n="${path}" data-s="${step}" data-min="${min}" data-max="${max}">+</button></span></div>`;
const seg = (path, opts) => `<span class="seg wseg">${opts.map(([v, t]) => `<button class="${get(path) === v ? 'on' : ''}" data-v="${path}" data-val="${v}">${t}</button>`).join('')}</span>`;
const tog = (path) => `<button class="toggle ${get(path) ? 'on' : ''}" data-t="${path}" aria-label="${path}"></button>`;
// a "move on when" condition: tick to use it; when ticked, − / + set its value
const cond = (path, label, unit, step, min, max, digits = 1) => {
  const on = get(path + '.on');
  return `<div class="wcond ${on ? 'on' : ''}"><button class="wchk" data-t="${path}.on" aria-label="${label}">${on ? '✓' : ''}</button>
    <span style="flex:1"><span class="wl">${label}</span><br><span class="mono faint" style="font-size:12px">${on ? (+get(path + '.v')).toFixed(digits) + ' ' + unit : 'off'}</span></span>
    ${on ? `<span style="display:flex;gap:6px"><button class="sbtn sm" data-n="${path}.v" data-s="${-step}" data-min="${min}" data-max="${max}">−</button><button class="sbtn sm" data-n="${path}.v" data-s="${step}" data-min="${min}" data-max="${max}">+</button></span>` : ''}</div>`;
};
const card = (title, sub, path, val, icon) => `<button class="wcard ${get(path) === val ? 'on' : ''}" data-v="${path}" data-val="${val}"><span style="font-size:18px">${icon || ''}</span><b>${title}</b><span class="faint">${sub}</span></button>`;
const head = (ph, extra = '') => `<div class="row"><span style="display:flex;align-items:center;gap:10px"><i class="wdot" style="background:${BANDS[ph] || 'var(--cream)'}"></i><span style="font-size:24px;font-weight:700">${ph}</span></span>${extra}</div>`;
const tempRow = (ph) => (W.m.perPhaseTemp ? num(`${ph}.temp`, 'Water temperature', '°', 0.5, 70, 100, 1, 'for this phase') : '');

// ---------- phase screens ----------
function fillScreen() {
  const f = W.m.fill;
  return head('Fill', `<span class="faint" style="display:flex;align-items:center;gap:10px;font-size:14px">Use a fill ${tog('fill.on')}</span>`)
  + (!f.on ? '<div class="faint" style="font-size:14px">No fill: the pour starts straight away (as in Rao Allongé).</div>' : `
    <div class="faint" style="font-size:14px;margin-top:-6px">Water soaks the coffee before real pressure builds.</div>
    <div class="wq">Control the fill by</div>${seg('fill.mode', [['flow', 'Flow'], ['pressure', 'Pressure']])}
    ${f.mode === 'flow' ? num('fill.flow', 'Fill flow', 'ml/s', 0.5, 0.5, 10, 1, 'gentle 2 · normal 4 · fast 8') + num('fill.cap', 'Pressure cap', 'bar', 0.5, 0, 12, 1, '0 = no cap')
      : num('fill.pressure', 'Fill pressure', 'bar', 0.5, 0.5, 11) + num('fill.cap', 'No faster than', 'ml/s', 0.5, 0, 10)}
    <div class="wq">Move on when…<span class="faint" style="font-weight:400;font-size:12px"> whichever comes first</span></div>
    <div class="wconds">${cond('fill.exitPressure', 'Pressure over', 'bar', 0.5, 0.5, 11)}${cond('fill.exitWeight', 'Weight in the cup', 'g', 0.5, 0.5, 20)}${cond('fill.exitDrops', 'First drops', 'g', 0.1, 0.1, 3)}
      <div class="wcond on"><span class="wchk">✓</span><span style="flex:1"><span class="wl">Time</span><br><span class="mono faint" style="font-size:12px">after ${fx(f.maxSecs)} s</span></span><span style="display:flex;gap:6px"><button class="sbtn sm" data-n="fill.maxSecs" data-s="-1" data-min="1" data-max="127">−</button><button class="sbtn sm" data-n="fill.maxSecs" data-s="1" data-min="1" data-max="127">+</button></span></div></div>
    ${num('fill.prefill', 'Prefill (fast first seconds)', 's', 1, 0, 10, 0, '0 = off')}`)
  + `<div class="wrow"><span><span class="wl">Water temperature</span><br><span class="faint" style="font-size:12px">${W.m.perPhaseTemp ? 'per phase' : 'same for the whole shot'}</span></span>
      <span style="display:flex;align-items:center;gap:12px">${W.m.perPhaseTemp ? '' : `<span class="estep"><button class="sbtn sm" data-n="temp" data-s="-0.5" data-min="70" data-max="100">−</button><span class="mono">${fx(W.m.temp)}<small> °</small></span><button class="sbtn sm" data-n="temp" data-s="0.5" data-min="70" data-max="100">+</button></span>`}
      <span class="faint" style="font-size:12px">per phase</span>${tog('perPhaseTemp')}</span></div>`
  + (f.on ? tempRow('fill') : '');
}

function pauseScreen() {
  const p = W.m.pause;
  return head('Pause', `<span class="faint" style="display:flex;align-items:center;gap:10px;font-size:14px">Use a pause ${tog('pause.on')}</span>`)
  + (!p.on ? '<div class="faint" style="font-size:14px">No pause: the pour starts right after the fill.</div>' : `
    <div class="wq">What happens between fill and pour?</div>
    <div class="wcards">${card('Soak', 'Hold a gentle pressure', 'pause.kind', 'soak', '◐')}${card('Bloom', 'Pump stops, puck rests and pressure falls', 'pause.kind', 'bloom', '❀')}${card('Compress', 'Hold pressure until the puck is full', 'pause.kind', 'compress', '⇊')}</div>
    ${p.kind === 'soak' ? num('pause.pressure', 'Hold at', 'bar', 0.5, 0.5, 6) + num('pause.secs', 'For', 's', 1, 0, 127, 0) : ''}
    ${p.kind === 'bloom' ? `<div class="wrow"><span><span class="wl">Move on when pressure falls below</span>${p.exitBelowOn !== false ? '' : '<br><span class="faint" style="font-size:12px">off: blooms for the full time</span>'}</span>
        <span style="display:flex;align-items:center;gap:12px">${p.exitBelowOn !== false ? `<span class="estep"><button class="sbtn sm" data-n="pause.exitBelow" data-s="-0.1" data-min="0.3" data-max="6">−</button><span class="mono">${(+p.exitBelow).toFixed(1)}<small> bar</small></span><button class="sbtn sm" data-n="pause.exitBelow" data-s="0.1" data-min="0.3" data-max="6">+</button></span>` : ''}<button class="toggle ${p.exitBelowOn !== false ? 'on' : ''}" data-t="pause.exitBelowOn" aria-label="Pressure condition"></button></span></div>`
      + num('pause.secs', p.exitBelowOn !== false ? 'At most' : 'Bloom for', 's', 1, 1, 127, 0) : ''}
    ${p.kind === 'compress' ? num('pause.pressure', 'Hold at', 'bar', 0.5, 0.5, 6) + num('pause.flowUnder', 'Puck is full when flow drops under', 'ml/s', 0.1, 0.3, 6) + num('pause.secs', 'At most', 's', 1, 1, 127, 0) : ''}
    <div class="wconds">${cond('pause.exitWeight', 'Or weight in the cup', 'g', 0.5, 0.5, 20)}${cond('pause.exitDrops', 'Or first drops', 'g', 0.1, 0.1, 3)}</div>
    <div class="wrow"><span><span class="wl">Then relax</span><br><span class="faint" style="font-size:12px">lets the puck settle before the pour</span></span>${tog('pause.relax.on')}</div>
    ${p.relax.on ? `<div class="wparts">${part('pause.relax.pressure', 'at', 'bar', 0.1, 0, 3)}${part('pause.relax.secs', 'for', 's', 1, 1, 30, 0)}</div>` : ''}
    ${tempRow('pause')}`);
}

function pourScreen() {
  const o = W.m.pour;
  const shapes = [['flat', 'Flat', 'Hold one pressure'], ['declining', 'Declining', 'Rise, hold, ease off'], ['flow', 'Steady flow', 'Hold a flow rate'], ['adaptive', 'Adaptive', 'Flow target, pressure ceiling'], ['turbo', 'Turbo', 'Low pressure, flow cap'], ['scan', 'Flow scan', 'Steps flow down to fit the puck']];
  const tips = { adaptive: 'Pours at the flow you set; if the puck resists, pressure rises only to the ceiling and the flow drops. A fine grind runs like a pressure shot, a coarse one like a flow shot.', turbo: 'Low pressure with a firm flow cap: a coarse grind runs fast and even. Short, bright shots.', scan: 'Starts at a high flow and steps down until the flow the puck can hold is found, so one profile fits many grinds.' };
  let body = '';
  if (o.shape === 'flat') body = num('pour.pressure', 'Pressure', 'bar', 0.1, 1, 11) + `<div class="wq">Reach it</div>${seg('pour.rise', [['jump', 'Jump'], ['ramp', 'Ramp']])}`;
  if (o.shape === 'declining' || o.shape === 'turbo') body = `<div class="wq">Rise, hold, then ease off</div><div class="wparts">${part('pour.pressure', 'Rise to', 'bar', 0.1, 1, 11)}${part('pour.riseSecs', 'in', 's', 1, 0, 30, 0)}${part('pour.holdSecs', 'Hold for', 's', 1, 0, 60, 0)}${part('pour.endPressure', 'Ease to', 'bar', 0.1, 0, 11)}${part('pour.declineSecs', 'over', 's', 1, 1, 127, 0)}</div>
    <div class="wq">Rise</div>${seg('pour.rise', [['jump', 'Jump (as fast as possible)'], ['ramp', 'Ramp (smooth, lever-like)']])}`;
  if (o.shape === 'flow') body = num('pour.flow', 'Flow', 'ml/s', 0.1, 0.3, 8) + `<div class="wq">Reach it</div>${seg('pour.rise', [['jump', 'Jump'], ['ramp', 'Ramp']])}`;
  if (o.shape === 'adaptive') body = num('pour.flow', 'Flow', 'ml/s', 0.1, 0.3, 8) + num('pour.ceiling', 'Pressure ceiling', 'bar', 0.1, 2, 12)
    + `<div class="wrow"><span><span class="wl">Start from the flow the puck allows</span><br><span class="faint" style="font-size:12px">then rise to the target over ${fx(o.latchSecs)} s (as Adaptive v3)</span></span>${tog('pour.latch')}</div>`;
  if (o.shape === 'scan') body = `<div class="wq">First rise and hold <span class="faint" style="font-weight:400;font-size:12px">(0 s = skip)</span></div><div class="wparts">${part('pour.pressure', 'Rise to', 'bar', 0.1, 0, 11)}${part('pour.riseSecs', 'hold for', 's', 1, 0, 30, 0)}</div>
    <div class="wq">Then scan the flow</div><div class="wparts">${part('pour.scan.start', 'Start at', 'ml/s', 0.1, 0.5, 8)}${part('pour.scan.end', 'Down to', 'ml/s', 0.1, 0.3, 6)}${part('pour.scan.step', 'Steps of', 'ml/s', 0.1, 0.1, 1)}${part('pour.scan.maxP', 'Max pressure', 'bar', 0.5, 2, 11)}</div>
    <div class="card" style="padding:10px 12px"><span class="faint" style="font-size:13px">Makes <b style="color:var(--text)">${scanList(o.scan).length} steps</b>:</span> <span class="mono" style="font-size:12px">${scanList(o.scan).map((v) => fx(v)).join(' · ')}</span></div>`;
  const capOk = ['flat', 'declining', 'turbo'].includes(o.shape);
  return head('Pour') + `<div class="wshapes">${shapes.map(([v, t, s]) => card(t, s, 'pour.shape', v)).join('')}</div>`
    + (tips[o.shape] ? `<div class="wtip">${tips[o.shape]}</div>` : '') + body
    + (capOk ? `<div class="wrow"><span><span class="wl">Cap flow at</span><br><span class="faint" style="font-size:12px">${o.capOn ? 'stops a loose puck from gushing' : 'off'}</span></span>
        <span style="display:flex;align-items:center;gap:12px">${o.capOn ? `<span class="estep"><button class="sbtn sm" data-n="pour.cap" data-s="-0.1" data-min="0.5" data-max="10">−</button><span class="mono">${fx(o.cap)}<small> ml/s</small></span><button class="sbtn sm" data-n="pour.cap" data-s="0.1" data-min="0.5" data-max="10">+</button></span>` : ''}${tog('pour.capOn')}</span></div>`
      + (o.capOn && o.shape !== 'flat' ? `<div class="wrow"><span><span class="wl">No cap during the rise</span><br><span class="faint" style="font-size:12px">the cap starts once the peak is reached</span></span>${tog('pour.capAfterRise')}</div>` : '') : '')
    + `<div class="wrow"><span><span class="wl">Pressurize before the pour</span>${o.pressurize.on ? '' : '<br><span class="faint" style="font-size:12px">ramp up first, then switch to the pour</span>'}</span>${tog('pour.pressurize.on')}</div>`
    + (o.pressurize.on ? `<div class="wparts">${part('pour.pressurize.to', 'up to', 'bar', 0.1, 2, 11)}${part('pour.pressurize.maxFlow', 'flow at most', 'ml/s', 0.1, 0, 8)}</div>` : '')
    + tempRow('pour');
}

function finishScreen() {
  const f = W.m.finish;
  const dose = (state.workflow && state.workflow.context && state.workflow.context.targetDoseWeight) || 18;
  return head('Finish') + '<div class="faint" style="font-size:14px;margin-top:-6px">The first limit reached ends the shot.</div>'
    + num('finish.weight', 'Stop at weight in the cup', 'g', 0.5, 0, 300, 1, '0 = no weight stop')
    + `<div class="wratios">${[2, 2.5, 3, 5, 7.5].map((r) => `<button class="${Math.abs(f.weight - dose * r) < 0.3 ? 'on' : ''}" data-ratio="${r}">1:${r} · ${fx(dose * r)} g</button>`).join('')}</div>`
    + `<div class="wrow"><span><span class="wl">Or water pumped</span><br><span class="faint" style="font-size:12px">a stop that works without a scale</span></span>
        <span style="display:flex;align-items:center;gap:12px">${f.volumeOn ? `<span class="estep"><button class="sbtn sm" data-n="finish.volume" data-s="-5" data-min="5" data-max="1000">−</button><span class="mono">${fx(f.volume)}<small> ml</small></span><button class="sbtn sm" data-n="finish.volume" data-s="5" data-min="5" data-max="1000">+</button></span>` : ''}${tog('finish.volumeOn')}</span></div>`
    + `<div class="wrow"><span><span class="wl">Never longer than</span><br><span class="faint" style="font-size:12px">${f.maxOn ? 'Sweetspot stops the shot at this time, counted from the start' : 'off'}</span></span>
        <span style="display:flex;align-items:center;gap:12px">${f.maxOn ? `<span class="estep"><button class="sbtn sm" data-n="finish.maxSecs" data-s="-1" data-min="5" data-max="300">−</button><span class="mono">${Math.round(f.maxSecs)}<small> s</small></span><button class="sbtn sm" data-n="finish.maxSecs" data-s="1" data-min="5" data-max="300">+</button></span>` : ''}${tog('finish.maxOn')}</span></div>`
    + (f.maxOn ? '<div class="faint" style="font-size:12px">The time limit is kept by Sweetspot, not in the profile, so it only works while Sweetspot is running.</div>' : '')
    + '<div class="faint" style="font-size:12px">Stop early for drips is a machine setting: Settings → Machine → Calibration.</div>';
}

function reviewScreen() {
  const m = W.m, own = W.rec && !W.rec.isDefault;
  return head('Review')
    + `<label class="efield"><span class="label">Name</span><input class="input" data-title value="${esc(m.title)}" placeholder="Name your profile" aria-label="Profile name"></label>
       <label class="efield"><span class="label">Notes <span class="faint" style="font-weight:400">(optional)</span></span><textarea class="input" data-notes rows="3" style="height:auto;padding:10px 12px">${esc(m.notes || '')}</textarea></label>
       <div class="wsum">${['Fill', 'Pause', 'Pour', 'Finish'].map((ph) => `<button data-go="${ph}" style="border-top-color:${BANDS[ph]}"><b>${ph}</b><span class="faint">edit ›</span></button>`).join('')}</div>
       ${W.rec ? '<button class="linkbtn" data-raw style="align-self:flex-start;color:var(--muted);text-decoration:underline">Advanced: edit raw steps</button>' : ''}
       <div style="margin-top:auto;display:flex;flex-direction:column;gap:10px">
         ${own ? `<button class="go" style="height:56px;flex-direction:row;align-items:center;justify-content:center;font-size:17px" data-save="update" ${W.saving ? 'disabled' : ''}>${W.saving ? 'Saving…' : 'Save'}</button>` : ''}
         <button class="${own ? 'btn' : 'go'}" style="height:${own ? 48 : 56}px;${own ? '' : 'flex-direction:row;align-items:center;justify-content:center;font-size:17px'}" data-save="new" ${W.saving ? 'disabled' : ''}>${W.saving && !own ? 'Saving…' : W.rec && !own ? 'Save as my copy' : own ? 'Save as new profile' : 'Save profile'}</button>
       </div>`;
}

export function renderWizard(el) {
  const m = W.m;
  if (!m) { el.innerHTML = ''; return; }
  const doneIdx = PHASES.indexOf(W.at);
  const off = (ph) => (ph === 'Fill' && !m.fill.on) || (ph === 'Pause' && !m.pause.on);
  const screens = { Fill: fillScreen, Pause: pauseScreen, Pour: pourScreen, Finish: finishScreen, Review: reviewScreen };
  const words = describe(m).map(([ph, t]) => (ph === W.at ? `<span class="whl">${t}</span>` : `<span class="faint2">${t}</span>`)).join(' ');
  const nextPh = PHASES[doneIdx + 1];
  el.innerHTML = `
  <div class="wizard">
    <div class="wtop">
      <span style="display:flex;align-items:center;gap:12px">${backButton('data-w="back"')}
        <span><label class="wtitle"><input data-title value="${esc(m.title)}" placeholder="Name your profile" aria-label="Profile name"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></label><br><span class="faint" style="font-size:12px">${W.rec ? (W.rec.isDefault ? 'Built-in · saving makes your own copy' : 'Yours') : 'New profile'}${W.dirty ? ' · not saved yet' : ''}</span></span></span>
      <span class="wsteps">${PHASES.map((ph, i) => `<button class="${ph === W.at ? 'on' : i < doneIdx ? 'done' : ''} ${off(ph) ? 'off' : ''}" data-go="${ph}">${BANDS[ph] ? `<i style="background:${BANDS[ph]}"></i>` : ''}${i + 1} · ${ph}${off(ph) ? ' <small>off</small>' : ''}</button>`).join('<span class="wsep"></span>')}</span>
    </div>
    <div class="wleft">
      <div class="card" style="padding:12px 14px 6px"><div class="row" style="margin-bottom:4px"><span class="label">PREVIEW</span>${LEGEND}</div><div data-w="chart"></div></div>
      <div class="card" style="padding:14px 16px;font-size:15px;line-height:1.6"><div class="label" style="margin-bottom:4px">IN PLAIN WORDS</div>${words}</div>
    </div>
    <div class="wright">
      <div class="wbody">${screens[W.at]()}</div>
      ${W.at !== 'Review' ? `<div class="row" style="margin-top:auto;padding-top:10px">
        ${doneIdx === 0 ? '<span></span>' : `<button class="btn" data-w="prev">← ${PHASES[doneIdx - 1]}</button>`}
        <span class="faint" style="font-size:12px">Changes show in the preview right away</span>
        <button class="btn primary" data-go="${nextPh}">Next: ${nextPh} →</button></div>` : ''}
    </div>
  </div>`;
  bind(el);
  const ch = el.querySelector('[data-w="chart"]');
  const prof = toProfile(m);
  ch.innerHTML = profileChart(timeline(prof.steps, stepPhases(m)), Math.max(420, ch.clientWidth || 528), 300, W.at === 'Review' ? null : W.at);
}

function bind(el) {
  const q = (s) => el.querySelectorAll(s);
  q('[data-n]').forEach((b) => b.addEventListener('click', () => {
    const p = b.dataset.n, s = +b.dataset.s;
    const v = Math.min(+b.dataset.max, Math.max(+b.dataset.min, Math.round(((+get(p) || 0) + s) * 100) / 100));
    put(p, v);
  }));
  q('[data-v]').forEach((b) => b.addEventListener('click', () => put(b.dataset.v, b.dataset.val)));
  q('[data-t]').forEach((b) => b.addEventListener('click', () => {
    const p = b.dataset.t;
    put(p, !get(p));
    if (p === 'perPhaseTemp' && W.m.perPhaseTemp) ['fill', 'pause', 'pour'].forEach((k) => { if (W.m[k].temp == null) W.m[k].temp = W.m.temp; });
  }));
  q('[data-go]').forEach((b) => b.addEventListener('click', () => { W.at = b.dataset.go; emit(); }));
  q('[data-ratio]').forEach((b) => b.addEventListener('click', () => {
    const dose = (state.workflow && state.workflow.context && state.workflow.context.targetDoseWeight) || 18;
    put('finish.weight', Math.round(dose * +b.dataset.ratio * 10) / 10);
  }));
  const on = (k, fn) => { const b = el.querySelector(`[data-w="${k}"]`); if (b) b.addEventListener('click', fn); };
  on('prev', () => { W.at = PHASES[Math.max(0, PHASES.indexOf(W.at) - 1)]; emit(); });
  on('back', () => {
    if (W.dirty && !W.leaveArmed) { W.leaveArmed = true; toast('Not saved. Tap Back again to leave without saving.', 4000); setTimeout(() => { W.leaveArmed = false; }, 4000); return; }
    W.leaveArmed = false; openProfiles();
  });
  el.querySelectorAll('[data-title]').forEach((t) => t.addEventListener('change', () => { W.m.title = t.value.trim(); W.dirty = true; emit(); }));
  const nt = el.querySelector('[data-notes]');
  if (nt) nt.addEventListener('change', () => { W.m.notes = nt.value; W.dirty = true; });
  const raw = el.querySelector('[data-raw]');
  if (raw) raw.addEventListener('click', () => openEditor(W.rec.id));
  q('[data-save]').forEach((b) => b.addEventListener('click', () => save(b.dataset.save === 'new')));
}

async function save(asNew) {
  const own = W.rec && !W.rec.isDefault;
  if (!W.m.title.trim()) {
    toast('Give the profile a name first', 4000);
    const f = document.querySelector('.wizard [data-title]'); if (f) f.focus();
    return;
  }
  W.saving = true; emit();
  try {
    const profile = toProfile(W.m);
    if (asNew && W.rec && profile.title === W.rec.profile.title) profile.title = own ? `Copy of ${profile.title}` : `${profile.title} (mine)`;
    const rec = asNew || !own ? await api.createProfile({ profile, parentId: W.rec ? W.rec.id : undefined }) : await api.updateProfile(W.rec.id, { profile });
    await setMaxTime(profile.title, W.m.finish.maxOn ? Math.round(W.m.finish.maxSecs) : 0, !asNew && own ? W.rec.profile.title : null);
    await actions.reloadProfiles();
    toast(asNew || !own ? `Saved “${profile.title}”` : 'Profile saved');
    W.dirty = false; W.saving = false;
    selectAfterSave(rec && rec.id);
    openProfiles();
  } catch (e) { W.saving = false; toast('Could not save: ' + e.message, 5000); emit(); }
}
