// Profile editor: the steps of a profile (pressure or flow, how long, when to
// move on), a live preview, and save as a new profile or over your own.

import { state, emit, set } from '../store.js';
import { api } from '../api.js';
import { actions } from '../controller.js';
import { esc, fx, toast, backButton, gestures, menuSpot, numin, clampNum } from '../util.js';
import { maxTimeFor, setMaxTime } from '../maxtime.js';
import { withEditor } from '../quickmodel.js';
import { selectAfterSave } from './profiles.js';

const SECS = ['type', 'target', 'limit', 'change', 'temp', 'move'];
const E = { rec: null, p: null, sel: 0, sec: 0, stop: false, dirty: false, saving: false, prevView: 'setup', confirmDel: false, menu: null, spot: null, confirmStep: false, maxOn: false, maxSecs: 45 };

const clone = (x) => JSON.parse(JSON.stringify(x));
const NEW_STEP = () => ({ name: 'New step', pump: 'pressure', pressure: 9, flow: 2, seconds: 10, temperature: 93, sensor: 'coffee', transition: 'fast', volume: 0, weight: null, exit: null, limiter: null });

export function openEditor(profileId, sec = 0) {
  if (state.shot) return;
  E.prevView = state.view === 'editor' ? E.prevView : state.view;
  const rec = state.profiles.find((p) => p.id === (profileId || state.selectedProfileId)) || state.profiles[0];
  load(rec);
  E.sec = Math.min(SECS.length - 1, Math.max(0, sec));
  E.stop = sec >= SECS.length; // one past the last setting of a step: the profile's stop settings
  set({ view: 'editor' });
}

// A new profile in the Steps editor: one blank step, saved as a new profile.
export function openNewEditor() {
  if (state.shot) return;
  E.prevView = state.view === 'editor' ? E.prevView : state.view;
  load(null); E.dirty = true; E.sec = 0;
  set({ view: 'editor' });
}

function load(rec) {
  E.rec = rec || null;
  E.p = rec ? clone(rec.profile) : { title: 'New profile', author: '', notes: '', beverage_type: 'espresso', steps: [NEW_STEP()], target_weight: 36, target_volume: 0, target_volume_count_start: 0, tank_temperature: 0 };
  E.p.steps = (E.p.steps || []).map((s) => ({ ...NEW_STEP(), ...s, pump: s.pump || (s.pressure != null ? 'pressure' : 'flow') }));
  E.sel = 0; E.stop = false; E.dirty = false; E.confirmDel = false; E.menu = null; E.confirmStep = false;
  const mx = maxTimeFor(E.p.title); E.maxOn = !!mx; E.maxSecs = mx || 45;
}

const own = () => E.rec && !E.rec.isDefault && !(E.rec.metadata && E.rec.metadata.builtIn);

export function editorKey() { return JSON.stringify([E.rec && E.rec.id, E.p, E.sel, E.sec, E.stop, E.dirty, E.saving, E.confirmDel, E.menu, E.confirmStep, E.maxOn, E.maxSecs, state.profiles.length]); }

// ---------- big preview: target pressure (green) / flow (blue) / temperature (red) ----------
function preview(p, sel) {
  const W = 760, H = 190, L = 34, R = 40, T = 14, B = 26;
  const steps = p.steps || [];
  const total = Math.max(10, steps.reduce((a, s) => a + (+s.seconds || 0), 0));
  const X = (t) => L + (t / total) * (W - L - R);
  const Y = (v) => T + (H - T - B) * (1 - Math.min(11, Math.max(0, +v || 0)) / 11);
  const YT = (v) => T + (H - T - B) * (1 - (Math.min(100, Math.max(80, +v || 80)) - 80) / 20);
  const out = [`<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;width:58%;margin:0 auto" role="img" aria-label="Profile preview">`];
  for (let v = 0; v <= 10; v += 2) out.push(`<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#2A2421"/><text x="${L - 8}" y="${Y(v) + 4}" fill="#8d857e" font-size="10" text-anchor="end">${v}</text>`);
  let t = 0, prev = { pressure: 0, flow: 0 };
  let pp = '', fp = '', tp = '';
  steps.forEach((s, i) => {
    const sec = +s.seconds || 0, x0 = X(t), x1 = X(t + sec);
    if (i === sel) out.push(`<rect x="${x0}" y="${T}" width="${Math.max(2, x1 - x0)}" height="${H - T - B}" fill="#F2E8DC" opacity=".07"/>`);
    out.push(`<line x1="${x0}" x2="${x0}" y1="${T}" y2="${H - B}" stroke="#2A2421"/>`);
    out.push(`<text x="${(x0 + x1) / 2}" y="${H - 8}" fill="${i === sel ? '#F2E8DC' : '#8d857e'}" font-size="10" text-anchor="middle">${i + 1}</text>`);
    const key = s.pump === 'pressure' ? 'pressure' : 'flow';
    const v = +s[key] || 0, from = prev[key];
    const seg = s.transition === 'smooth' ? `M${x0} ${Y(from)}L${x1} ${Y(v)}` : `M${x0} ${Y(v)}L${x1} ${Y(v)}`;
    if (key === 'pressure') pp += seg; else fp += seg;
    if (s.limiter && +s.limiter.value) {
      const lv = +s.limiter.value;
      out.push(`<path d="M${x0} ${Y(lv)}L${x1} ${Y(lv)}" stroke="${key === 'pressure' ? '#4c9bff' : '#3ddc97'}" stroke-width="1" stroke-dasharray="2 4" opacity=".7"/>`);
    }
    tp += `${i ? 'L' : 'M'}${x0} ${YT(s.temperature)}L${x1} ${YT(s.temperature)}`;
    prev = { ...prev, [key]: v };
    t += sec;
  });
  out.push(`<path d="${tp}" stroke="#ff7a7a" stroke-width="1.5" fill="none" opacity=".8"/>`);
  out.push(`<path d="${pp}" stroke="#3ddc97" stroke-width="3" fill="none" stroke-linecap="round"/>`);
  out.push(`<path d="${fp}" stroke="#4c9bff" stroke-width="3" fill="none" stroke-linecap="round"/>`);
  out.push(`<text x="${W - R + 6}" y="${YT(100) + 4}" fill="#ff7a7a" font-size="10">100°</text><text x="${W - R + 6}" y="${YT(80) + 4}" fill="#ff7a7a" font-size="10">80°</text>`);
  out.push(`<text x="${W - R}" y="${H - 8}" fill="#8d857e" font-size="10" text-anchor="end">${Math.round(total)} s max</text>`);
  out.push('</svg>');
  return out.join('');
}

const LABELS = { pressure: 'Pressure', flow: 'Flow', limit: 'Limit', temperature: 'Temperature', seconds: 'Seconds', exitValue: 'Move on at', weight: 'Weight', volume: 'Volume', target_weight: 'Stop at weight', maxSecs: 'Longest time' };
const stepper = (k, v, unit, step, digits = 1) => `<span class="estep"><button class="sbtn sm" data-st="${k}" data-d="${-step}" aria-label="Less">−</button><span class="mono">${v == null ? '–' : numin(`data-sn="${k}"`, v, digits, LABELS[k] || k)}<small> ${unit}</small></span><button class="sbtn sm" data-st="${k}" data-d="${step}" aria-label="More">+</button></span>`;
const big = (k, v, unit, step, digits = 1) => `<div class="ebig"><button class="sbtn" data-st="${k}" data-d="${-step}" aria-label="Less">−</button><span class="mono">${numin(`data-sn="${k}"`, +v || 0, digits, LABELS[k] || k)}<small> ${unit}</small></span><button class="sbtn" data-st="${k}" data-d="${step}" aria-label="More">+</button></div>`;
const seg = (k, cur, opts) => `<span class="seg">${opts.map(([v, n]) => `<button class="${cur === v ? 'on' : ''}" data-seg="${k}" data-v="${v}">${n}</button>`).join('')}</span>`;
const tog = (k, on, extra = '') => `<button class="toggle ${on ? 'on' : ''}" data-tg="${k}" aria-label="${k}" ${extra}></button>`;
const chips = (k, items, cur) => `<div class="echips">${items.map(([v, t]) => `<button class="pill ${Math.abs(cur - v) < 0.05 ? 'on' : ''}" data-chip="${k}" data-val="${v}">${t}</button>`).join('')}</div>`;
const opt = (k, v, title, sub, cur) => `<button class="eopt ${cur === v ? 'on' : ''}" data-seg="${k}" data-v="${v}"><b>${title}</b><span class="faint">${sub}</span></button>`;

const isFlow = (s) => s.pump !== 'pressure';
const dose = () => (state.workflow && state.workflow.context && state.workflow.context.targetDoseWeight) || 18;
const hasLimit = (s) => !!(s.limiter && +s.limiter.value > 0);
const unitOf = (type) => (type === 'pressure' ? 'bar' : 'ml/s');
const exitOn = (s, type) => !!(s.exit && s.exit.type === type);
const stopText = () => `${fx(E.p.target_weight || 0)} g${E.maxOn ? ` · ${Math.round(E.maxSecs)} s` : ''}`;

function sectionRows(s) {
  const flow = isFlow(s);
  const moves = 1 + (s.exit ? 1 : 0) + (+s.weight > 0 ? 1 : 0) + (+s.volume > 0 ? 1 : 0);
  return [
    ['Type', flow ? 'Flow' : 'Pressure'],
    ['Target', flow ? `${fx(s.flow)} ml/s` : `${fx(s.pressure)} bar`],
    ['Limit', hasLimit(s) ? `max ${fx(s.limiter.value)} ${flow ? 'bar' : 'ml/s'}` : 'none'],
    ['Change', s.transition === 'smooth' ? 'Ramp' : 'Jump'],
    ['Temperature', `${fx(s.temperature)}° · ${s.sensor === 'water' ? 'water' : 'coffee'}`],
    ['Move on', `${moves} on`],
  ];
}

const cond = (label, on, tgKey, ctrl, locked) => `<div class="econd ${on ? 'on' : ''}">${tog(tgKey, on, locked ? 'disabled' : '')}<span class="el">${label}</span>${on ? ctrl : ''}</div>`;

// The stop settings are one for the whole profile, not per step.
function stopDetail() {
  let title = '', hint = '', body = '';
    title = 'Stop the shot at'; hint = 'The whole shot ends at the first one reached. One setting for the whole profile.';
    const tw = +E.p.target_weight || 0;
    body = `<div class="estops"><div class="etile"><b>Weight in the cup</b>${stepper('target_weight', tw, 'g', 0.5)}
        ${chips('target_weight', [2, 2.5, 3].map((r) => [Math.round(dose() * r * 10) / 10, `1:${r}`]), tw)}</div>
      <div class="etile"><b>Total time</b><span class="erowc"><span class="faint">Use a limit</span>${tog('maxOn', E.maxOn)}</span>${E.maxOn ? stepper('maxSecs', E.maxSecs, 's', 1, 0) : ''}</div></div>
      <div class="faint" style="font-size:12px;text-align:center">The time limit is kept by Sweetspot, so it only works while Sweetspot is running.</div>`;
  return `<div class="edetail"><h2>${title}</h2><div class="faint" style="font-size:14px;margin-top:2px">${hint}</div>
    <div class="ebody">${body}</div>
    <div style="display:flex;justify-content:flex-end;min-height:48px"><span class="faint" style="font-size:13px;align-self:center">Save when you are done.</span></div></div>`;
}

function detail(s) {
  const flow = isFlow(s), sec = SECS[E.sec], next = SECS[E.sec + 1];
  const nextName = next && sectionRows(s)[E.sec + 1][0];
  const target = flow ? `${fx(s.flow)} ml/s` : `${fx(s.pressure)} bar`;
  let title = '', hint = '', body = '';
  if (sec === 'type') {
    title = 'Step type'; hint = 'What does the pump hold steady in this step?';
    body = `<div class="eopts">${opt('pump', 'pressure', 'Pressure', 'Holds a pressure (bar)', s.pump)}${opt('pump', 'flow', 'Flow', 'Holds a water flow (ml/s)', flow ? 'flow' : 'pressure')}</div>`;
  } else if (sec === 'target') {
    title = flow ? 'Flow target' : 'Pressure target'; hint = flow ? 'How much water per second.' : 'How hard the pump pushes.';
    body = flow ? big('flow', s.flow, 'ml/s', 0.1) + chips('flow', [[2, 'gentle 2'], [4, 'normal 4'], [8, '8'], [10, 'fast 10']], +s.flow)
      : big('pressure', s.pressure, 'bar', 0.1) + chips('pressure', [[3, '3'], [6, '6'], [9, '9']], +s.pressure);
  } else if (sec === 'limit') {
    title = flow ? 'Pressure limit' : 'Flow limit';
    hint = flow ? 'The pump never pushes harder than this, even if it needs to slow the flow.' : 'The flow never goes above this, even if the pressure would allow more.';
    body = `<div class="erowc"><span>Use a limit</span>${tog('limit', hasLimit(s))}</div>` + (hasLimit(s) ? big('limit', s.limiter.value, flow ? 'bar' : 'ml/s', 0.1) : '');
  } else if (sec === 'change') {
    title = 'How it gets there'; hint = `Jump or ramp to ${target}?`;
    body = `<div class="eopts">${opt('transition', 'fast', 'Jump', 'As fast as possible', s.transition === 'smooth' ? 'smooth' : 'fast')}${opt('transition', 'smooth', 'Ramp', 'Smoothly over the step', s.transition === 'smooth' ? 'smooth' : 'fast')}</div>`;
  } else if (sec === 'temp') {
    title = 'Water temperature'; hint = 'For this step.';
    body = big('temperature', s.temperature, '°', 0.5) + `<div class="erowc"><span class="faint">Measured at</span>${seg('sensor', s.sensor === 'water' ? 'water' : 'coffee', [['coffee', 'Coffee'], ['water', 'Water']])}</div>`;
  } else if (sec === 'move') {
    title = 'Move on'; hint = 'The step ends at the first one reached.';
    const x = s.exit;
    const ex = (type) => seg('excond', x && x.type === type ? x.condition : 'over', [['over', 'over'], ['under', 'under']]) + stepper('exitValue', x ? x.value : 0, unitOf(type), 0.1);
    body = `<div class="econds">${cond('Pressure', exitOn(s, 'pressure'), 'ex-pressure', ex('pressure'))}${cond('Flow', exitOn(s, 'flow'), 'ex-flow', ex('flow'))}
      ${cond('Weight in the cup', +s.weight > 0, 'weight', stepper('weight', s.weight, 'g', 0.5))}${cond('Volume pumped', +s.volume > 0, 'volume', stepper('volume', s.volume, 'ml', 5, 0))}
      ${cond('Time', true, 'time', stepper('seconds', s.seconds, 's', 1, 0), true)}</div>
      <div class="faint" style="font-size:12px;text-align:center">The machine checks one pressure or flow condition per step, so turning one on turns the other off.</div>`;
  }
  return `<div class="edetail"><h2>${title}</h2><div class="faint" style="font-size:14px;margin-top:2px">${hint}</div>
    <div class="ebody">${body}</div>
    <div style="display:flex;justify-content:flex-end;min-height:48px">${next ? `<button class="btn primary" data-e="next">Next: ${nextName} →</button>` : '<span class="faint" style="font-size:13px;align-self:center">Last one. Save when you are done.</span>'}</div></div>`;
}

export function renderEditor(el) {
  const p = E.p;
  if (!p) { el.innerHTML = '<div class="empty">No profile.</div>'; return; }
  const s = p.steps[E.sel] || p.steps[0];
  const menuStep = E.menu != null ? p.steps[E.menu] : null;
  el.innerHTML = `
  <div class="editor">
    <section class="esteps">
      <div class="ptop">${backButton('data-e="close"')}<h1 style="font-size:24px">Step editor</h1></div>
      <label class="efield"><span class="label">Name</span><input class="input" data-e="title" value="${esc(p.title)}"></label>
      <div class="label" style="margin-top:4px">Steps</div>
      <div class="elist">
        ${p.steps.map((x, i) => `<button class="estepitem ${i === E.sel && !E.stop ? 'on' : ''}" data-step="${i}">
          <span class="n">${i + 1}</span>
          <span style="min-width:0;flex:1"><span class="t">${esc(x.name || 'Step ' + (i + 1))}</span>
            <span class="m"><span style="color:${x.pump === 'pressure' ? 'var(--green)' : 'var(--blue, #4c9bff)'}">${x.pump === 'pressure' ? fx(x.pressure) + ' bar' : fx(x.flow) + ' ml/s'}</span> · ${fx(x.seconds, 0)} s · ${fx(x.temperature)}°${x.exit ? ' · exit' : ''}</span></span>
        </button>`).join('')}
        <button class="eadd" data-e="add"><span class="n">+</span>Add step</button>
        <button class="estepitem estop ${E.stop ? 'on' : ''}" data-e="stop"><span class="n">■</span><span style="min-width:0;flex:1"><span class="t">Stop the shot at</span><span class="m">${esc(stopText())} · for the whole profile</span></span></button>
      </div>
      ${menuStep ? `<div class="pscrim" data-e="scrim"></div><div class="pmenu" style="top:${E.spot.top}px;left:${E.spot.left}px">
        <button data-m="dup">Duplicate</button>
        ${E.menu > 0 ? '<button data-m="up">Up</button>' : ''}${E.menu < p.steps.length - 1 ? '<button data-m="down">Down</button>' : ''}
        ${p.steps.length > 1 ? (E.confirmStep ? '<button class="danger" data-m="delyes">Confirm</button>' : '<button class="danger" data-m="del">Delete</button>') : ''}</div>` : ''}
    </section>
    <section class="emain">
      <div class="card" style="padding:12px 14px 6px">${preview(p, E.sel)}</div>
      ${E.stop ? `<div class="card epanel" style="grid-template-columns:minmax(0,1fr)">${stopDetail()}</div>` : `<div class="card epanel">
        <div class="esecs"><label class="efield"><input class="input" data-e="sname" value="${esc(s.name || '')}" placeholder="Step name (Step ${E.sel + 1})" aria-label="Step name"></label>${sectionRows(s).map(([n, v], i) => `<button class="esec ${i === E.sec ? 'on' : ''}" data-sec="${i}"><span><span class="k">${i + 1}</span><b>${n}</b></span><span class="v mono">${esc(v)}</span></button>`).join('')}</div>
        ${detail(s)}
      </div>`}
      <div class="row" style="margin-top:auto">
        <span class="faint" style="font-size:12px">${E.dirty ? 'Unsaved changes' : own() ? 'Your profile · Save updates it' : E.rec ? 'Built-in profile · saving makes your own copy' : 'New profile · Save creates it'}</span>
        <span style="display:flex;gap:10px;align-items:center">
          ${own() && !E.dirty ? (E.confirmDel ? '<span style="color:var(--coral);font-size:13px">Delete this profile?</span><button class="btn" data-e="delno">Keep</button><button class="btn" style="background:var(--coral);color:#fff" data-e="delyes">Delete</button>' : '<button class="btn" data-e="pdel">Delete profile</button>') : ''}
          ${E.dirty ? '<button class="btn" data-e="revert">Undo changes</button>' : ''}
          ${own() ? `<button class="btn primary" data-e="save" ${E.dirty && !E.saving ? '' : 'disabled'}>Save</button>` : `<button class="btn primary" data-e="saveas" ${E.saving ? 'disabled' : ''}>${E.rec ? 'Save as my copy' : 'Save'}</button>`}
        </span>
      </div>
    </section>
  </div>`;
  bind(el);
}

const change = () => { E.dirty = true; emit(); };
const r1 = (v) => Math.round(v * 10) / 10;
const clampTo = { pressure: [0, 12], flow: [0, 10], seconds: [0, 127], temperature: [70, 105], exitValue: [0, 12], limit: [0, 12], volume: [0, 1000], weight: [0, 200], target_weight: [0, 300], maxSecs: [5, 300] };

function bind(el) {
  const on = (k, fn) => { const b = el.querySelector(`[data-e="${k}"]`); if (b) b.addEventListener(b.tagName === 'SELECT' ? 'change' : 'click', fn); };
  const s = E.p.steps[E.sel];
  const menuOff = () => { E.menu = null; E.confirmStep = false; };
  on('close', () => {
    if (E.dirty && !E.leaveArmed) { E.leaveArmed = true; toast('Unsaved changes. Tap Back again to leave without saving.', 4000); setTimeout(() => { E.leaveArmed = false; }, 4000); return; }
    E.leaveArmed = false; set({ view: E.prevView === 'editor' || E.prevView === 'quick' ? 'profiles' : E.prevView });
  });
  const sname = el.querySelector('[data-e="sname"]');
  if (sname) sname.addEventListener('change', () => { s.name = sname.value.trim(); change(); });
  const title = el.querySelector('[data-e="title"]');
  title.addEventListener('change', () => { E.p.title = title.value.trim() || 'Untitled'; change(); });
  el.querySelectorAll('[data-step]').forEach((b) => gestures(b, {
    tap: () => { E.sel = +b.dataset.step; E.stop = false; menuOff(); emit(); },
    longPress: () => { E.sel = +b.dataset.step; E.stop = false; E.menu = E.sel; E.confirmStep = false; E.spot = menuSpot(b, el.querySelector('.esteps')); emit(); },
  }));
  on('add', () => { const n = { ...NEW_STEP(), temperature: s ? s.temperature : 93 }; E.p.steps.push(n); E.sel = E.p.steps.length - 1; E.sec = 0; E.stop = false; change(); });
  on('stop', () => { E.stop = true; menuOff(); emit(); });
  on('scrim', () => { menuOff(); emit(); });
  const m = (k, fn) => { const b = el.querySelector(`[data-m="${k}"]`); if (b) b.addEventListener('click', fn); };
  m('dup', () => { const i = E.menu, a = E.p.steps; a.splice(i + 1, 0, { ...clone(a[i]), name: a[i].name + ' copy' }); E.sel = i + 1; menuOff(); change(); });
  m('up', () => { const a = E.p.steps, i = E.menu; [a[i - 1], a[i]] = [a[i], a[i - 1]]; E.sel = i - 1; menuOff(); change(); });
  m('down', () => { const a = E.p.steps, i = E.menu; [a[i + 1], a[i]] = [a[i], a[i + 1]]; E.sel = i + 1; menuOff(); change(); });
  m('del', () => { E.confirmStep = true; emit(); });
  m('delyes', () => { const i = E.menu; E.p.steps.splice(i, 1); E.sel = Math.max(0, Math.min(E.sel, E.p.steps.length - 1)); menuOff(); change(); });
  el.querySelectorAll('[data-sec]').forEach((b) => b.addEventListener('click', () => { E.sec = +b.dataset.sec; emit(); }));
  on('next', () => { E.sec = Math.min(SECS.length - 1, E.sec + 1); emit(); });
  el.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.seg, v = b.dataset.v;
    if (k === 'excond') s.exit.condition = v;
    else s[k] = v;
    if (k === 'pump' && s.limiter) s.limiter = null; // the limit is for the other quantity
    change();
  }));
  el.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.chip, v = +b.dataset.val;
    if (k === 'target_weight') E.p.target_weight = v; else s[k] = v;
    change();
  }));
  el.querySelectorAll('[data-tg]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.tg;
    if (k === 'limit') s.limiter = hasLimit(s) ? null : { value: isFlow(s) ? 6 : 3, range: (s.limiter && s.limiter.range) || 0.6 };
    else if (k === 'ex-pressure' || k === 'ex-flow') {
      const type = k.slice(3);
      s.exit = exitOn(s, type) ? null : { type, condition: type === 'pressure' ? 'over' : 'under', value: type === 'pressure' ? 4 : 2 };
    } else if (k === 'weight') s.weight = +s.weight > 0 ? 0 : (+E.p.target_weight || 36);
    else if (k === 'volume') s.volume = +s.volume > 0 ? 0 : 40;
    else if (k === 'maxOn') E.maxOn = !E.maxOn;
    change();
  }));
  // a value is set with − / + (relative) or typed (absolute): both end in the same clamp
  const setValue = (k, f) => {
    const cl = (v) => clampNum(r1(v), clampTo[k][0], clampTo[k][1]);
    if (k === 'target_weight') E.p.target_weight = cl(f(+E.p.target_weight || 0));
    else if (k === 'maxSecs') E.maxSecs = cl(f(E.maxSecs));
    else if (k === 'exitValue') s.exit.value = cl(f(+s.exit.value));
    else if (k === 'limit') s.limiter.value = cl(f(+s.limiter.value));
    else s[k] = cl(f(+s[k] || 0));
    change();
  };
  el.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => setValue(b.dataset.st, (v) => v + +b.dataset.d)));
  el.querySelectorAll('[data-sn]').forEach((n) => n.addEventListener('change', () => {
    const v = parseFloat(n.value);
    if (Number.isNaN(v)) { emit(); return; }
    setValue(n.dataset.sn, () => v);
  }));
  on('revert', () => { load(E.rec); emit(); });
  on('save', () => save(false));
  on('saveas', () => save(true));
  on('pdel', () => { E.confirmDel = true; emit(); });
  on('delno', () => { E.confirmDel = false; emit(); });
  on('delyes', async () => {
    try { await api.deleteProfile(E.rec.id); toast('Profile deleted'); await actions.reloadProfiles(); load(state.profiles[0]); emit(); }
    catch (e) { toast('Could not delete: ' + e.message); }
  });
}

async function save(asNew) {
  E.saving = true; emit();
  const profile = { ...clone(E.p), type: 'advanced' };
  if (asNew && E.rec && profile.title === E.rec.profile.title) profile.title += ' (mine)';
  try {
    const rec = asNew ? await api.createProfile({ profile, parentId: E.rec ? E.rec.id : undefined, metadata: withEditor(E.rec, 'steps') }) : await api.updateProfile(E.rec.id, { profile, metadata: withEditor(E.rec, 'steps') });
    await setMaxTime(profile.title, E.maxOn ? Math.round(E.maxSecs) : 0, !asNew && E.rec ? E.rec.profile.title : null);
    let loaded = true;
    if (!asNew && rec && E.rec) { await actions.remapProfileId(E.rec.id, rec.id); loaded = await actions.syncWorkflowProfile(E.rec.id, E.rec.profile.title, rec); }
    await actions.reloadProfiles();
    if (loaded) toast(asNew ? 'Saved as a new profile' : 'Profile saved');
    E.saving = false; E.dirty = false;
    selectAfterSave(rec && rec.id);
    set({ view: 'profiles' });
    return;
  } catch (e) { toast('Could not save: ' + e.message, 5000); }
  E.saving = false; emit();
}
