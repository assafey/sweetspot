// Profile editor: the steps of a profile (pressure or flow, how long, when to
// move on), a live preview, and save as a new profile or over your own.

import { state, emit, set } from '../store.js';
import { api } from '../api.js';
import { actions } from '../controller.js';
import { esc, fx, icon, toast } from '../util.js';

const E = { rec: null, p: null, sel: 0, dirty: false, saving: false, prevView: 'setup', confirmDel: false };

const clone = (x) => JSON.parse(JSON.stringify(x));
const NEW_STEP = () => ({ name: 'New step', pump: 'pressure', pressure: 9, flow: 2, seconds: 10, temperature: 93, sensor: 'coffee', transition: 'fast', volume: 0, weight: null, exit: null, limiter: null });

export function openEditor(profileId) {
  if (state.shot) return;
  E.prevView = state.view === 'editor' ? E.prevView : state.view;
  const rec = state.profiles.find((p) => p.id === (profileId || state.selectedProfileId)) || state.profiles[0];
  load(rec);
  set({ view: 'editor' });
}

function load(rec) {
  E.rec = rec || null;
  E.p = rec ? clone(rec.profile) : { title: 'My profile', author: '', notes: '', beverage_type: 'espresso', steps: [NEW_STEP()], target_weight: 36, target_volume: 0, target_volume_count_start: 0, tank_temperature: 0 };
  E.p.steps = (E.p.steps || []).map((s) => ({ ...NEW_STEP(), ...s, pump: s.pump || (s.pressure != null ? 'pressure' : 'flow') }));
  E.sel = 0; E.dirty = false; E.confirmDel = false;
}

const own = () => E.rec && !E.rec.isDefault && !(E.rec.metadata && E.rec.metadata.builtIn);

export function editorKey() { return JSON.stringify([E.rec && E.rec.id, E.p, E.sel, E.dirty, E.saving, E.confirmDel, state.profiles.length]); }

// ---------- big preview: target pressure (green) / flow (blue) / temperature (red) ----------
function preview(p, sel) {
  const W = 760, H = 190, L = 34, R = 40, T = 14, B = 26;
  const steps = p.steps || [];
  const total = Math.max(10, steps.reduce((a, s) => a + (+s.seconds || 0), 0));
  const X = (t) => L + (t / total) * (W - L - R);
  const Y = (v) => T + (H - T - B) * (1 - Math.min(11, Math.max(0, +v || 0)) / 11);
  const YT = (v) => T + (H - T - B) * (1 - (Math.min(100, Math.max(80, +v || 80)) - 80) / 20);
  const out = [`<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block" role="img" aria-label="Profile preview">`];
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

const stepper = (k, v, unit, step, digits = 1) => `<span class="estep"><button class="sbtn sm" data-st="${k}" data-d="${-step}" aria-label="Less">−</button><span class="mono">${v == null ? '–' : (+v).toFixed(digits)}<small> ${unit}</small></span><button class="sbtn sm" data-st="${k}" data-d="${step}" aria-label="More">+</button></span>`;
const seg = (k, cur, opts) => `<span class="seg">${opts.map(([v, n]) => `<button class="${cur === v ? 'on' : ''}" data-seg="${k}" data-v="${v}">${n}</button>`).join('')}</span>`;

export function renderEditor(el) {
  const p = E.p;
  if (!p) { el.innerHTML = '<div class="empty">No profile.</div>'; return; }
  const s = p.steps[E.sel] || null;
  const exitKind = s && s.exit ? `${s.exit.type}-${s.exit.condition}` : 'none';
  el.innerHTML = `
  <div class="editor">
    <section class="esteps">
      <div class="row"><h1 style="font-size:24px">Profile editor</h1><button class="btn ghost" style="height:40px" data-e="close">${icon.close}Close</button></div>
      <label class="efield"><span class="label">Profile</span>
        <select data-e="pick">${state.profiles.map((r) => `<option value="${esc(r.id)}" ${E.rec && r.id === E.rec.id ? 'selected' : ''}>${esc(r.profile.title)}</option>`).join('')}<option value="__new" ${!E.rec ? 'selected' : ''}>+ New profile</option></select></label>
      <label class="efield"><span class="label">Name</span><input class="input" data-e="title" value="${esc(p.title)}"></label>
      <div class="row"><span class="label">Stops at weight</span>${stepper('target_weight', p.target_weight || 0, 'g', 0.5)}</div>
      <div class="label" style="margin-top:4px">Steps</div>
      <div class="elist">
        ${p.steps.map((x, i) => `<button class="estepitem ${i === E.sel ? 'on' : ''}" data-step="${i}">
          <span class="n">${i + 1}</span>
          <span style="min-width:0;flex:1"><span class="t">${esc(x.name || 'Step ' + (i + 1))}</span>
            <span class="m"><span style="color:${x.pump === 'pressure' ? 'var(--green)' : 'var(--blue, #4c9bff)'}">${x.pump === 'pressure' ? fx(x.pressure) + ' bar' : fx(x.flow) + ' ml/s'}</span> · ${fx(x.seconds, 0)} s · ${fx(x.temperature)}°${x.exit ? ' · exit' : ''}</span></span>
        </button>`).join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" data-e="add">+ Add step</button>
        <button class="btn" data-e="dup" ${s ? '' : 'disabled'}>Duplicate</button>
        <button class="btn" data-e="up" ${E.sel > 0 ? '' : 'disabled'} aria-label="Move up">↑</button>
        <button class="btn" data-e="down" ${E.sel < p.steps.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
        <button class="btn" data-e="del" ${p.steps.length > 1 ? '' : 'disabled'}>Delete step</button>
      </div>
    </section>
    <section class="emain">
      <div class="card" style="padding:12px 14px 6px">${preview(p, E.sel)}
        <div class="faint" style="font-size:11px;display:flex;gap:14px;margin-top:2px"><span style="color:var(--green)">— pressure</span><span style="color:#4c9bff">— flow</span><span style="color:#ff7a7a">— temperature</span><span>· · · limit</span></div></div>
      ${s ? `<div class="card estep-card">
        <div class="egrid">
          <label class="efield" style="grid-column:1 / -1"><span class="label">Step ${E.sel + 1} name</span><input class="input" data-e="sname" value="${esc(s.name)}"></label>
          <div class="erow"><span>Controls</span>${seg('pump', s.pump, [['pressure', 'Pressure'], ['flow', 'Flow']])}</div>
          <div class="erow"><span>${s.pump === 'pressure' ? 'Pressure' : 'Flow'}</span>${s.pump === 'pressure' ? stepper('pressure', s.pressure, 'bar', 0.1) : stepper('flow', s.flow, 'ml/s', 0.1)}</div>
          <div class="erow"><span>Up to</span>${stepper('seconds', s.seconds, 's', 1, 0)}</div>
          <div class="erow"><span>Temperature</span>${stepper('temperature', s.temperature, '°', 0.5)}</div>
          <div class="erow"><span>Change</span>${seg('transition', s.transition, [['fast', 'Jump'], ['smooth', 'Ramp']])}</div>
          <div class="erow"><span>Measured at</span>${seg('sensor', s.sensor, [['coffee', 'Coffee'], ['water', 'Water']])}</div>
          <div class="erow" style="grid-column:1 / -1"><span>Move on early</span>${seg('exit', exitKind, [['none', 'No'], ['pressure-over', 'Pressure over'], ['pressure-under', 'Pressure under'], ['flow-over', 'Flow over'], ['flow-under', 'Flow under']])}
            ${s.exit ? stepper('exitValue', s.exit.value, s.exit.type === 'pressure' ? 'bar' : 'ml/s', 0.1) : ''}</div>
          <div class="erow"><span>${s.pump === 'pressure' ? 'Max flow' : 'Max pressure'}</span>${s.limiter ? stepper('limit', s.limiter.value, s.pump === 'pressure' ? 'ml/s' : 'bar', 0.1) : '<button class="pill" data-e="limon">Add a limit</button>'}${s.limiter ? '<button class="linkbtn" data-e="limoff">remove</button>' : ''}</div>
          <div class="erow"><span>Or after volume</span>${stepper('volume', s.volume || 0, 'ml', 5, 0)}</div>
        </div></div>` : ''}
      <div class="row" style="margin-top:auto">
        <span class="faint" style="font-size:12px">${E.dirty ? 'Unsaved changes' : own() ? 'Your profile' : E.rec ? 'Built-in profile · saving makes your own copy' : 'New profile'}</span>
        <span style="display:flex;gap:10px;align-items:center">
          ${own() && !E.dirty ? (E.confirmDel ? '<span style="color:var(--red);font-size:13px">Delete this profile?</span><button class="btn" data-e="delno">Keep</button><button class="btn" style="background:var(--red);color:#fff" data-e="delyes">Delete</button>' : '<button class="btn" data-e="pdel">Delete profile</button>') : ''}
          ${E.dirty ? '<button class="btn" data-e="revert">Undo changes</button>' : ''}
          ${own() ? `<button class="btn" data-e="save" ${E.dirty && !E.saving ? '' : 'disabled'}>Save</button>` : ''}
          <button class="btn ${own() ? '' : 'primary'}" data-e="saveas" ${E.saving ? 'disabled' : ''}>Save as new</button>
          <button class="btn primary" data-e="use" ${E.dirty ? 'disabled' : ''}>Use for next shot</button>
        </span>
      </div>
    </section>
  </div>`;
  bind(el);
}

const change = () => { E.dirty = true; emit(); };
const r1 = (v) => Math.round(v * 10) / 10;

function bind(el) {
  const on = (k, fn) => { const b = el.querySelector(`[data-e="${k}"]`); if (b) b.addEventListener(b.tagName === 'SELECT' ? 'change' : 'click', fn); };
  const s = E.p.steps[E.sel];
  on('close', () => {
    if (E.dirty && !E.leaveArmed) { E.leaveArmed = true; toast('Unsaved changes. Tap Close again to leave without saving.', 4000); setTimeout(() => { E.leaveArmed = false; }, 4000); return; }
    E.leaveArmed = false; set({ view: E.prevView === 'editor' ? 'setup' : E.prevView });
  });
  on('pick', (e) => { if (E.dirty) toast('Unsaved changes were discarded'); load(e.target.value === '__new' ? null : state.profiles.find((r) => r.id === e.target.value)); if (!E.rec) E.dirty = true; emit(); });
  const title = el.querySelector('[data-e="title"]');
  title.addEventListener('change', () => { E.p.title = title.value.trim() || 'Untitled'; change(); });
  const sname = el.querySelector('[data-e="sname"]');
  if (sname) sname.addEventListener('change', () => { s.name = sname.value.trim(); change(); });
  el.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => { E.sel = +b.dataset.step; emit(); }));
  on('add', () => { const n = { ...NEW_STEP(), temperature: s ? s.temperature : 93 }; E.p.steps.splice(E.sel + 1, 0, n); E.sel += 1; change(); });
  on('dup', () => { E.p.steps.splice(E.sel + 1, 0, { ...clone(s), name: s.name + ' copy' }); E.sel += 1; change(); });
  on('up', () => { const a = E.p.steps; [a[E.sel - 1], a[E.sel]] = [a[E.sel], a[E.sel - 1]]; E.sel -= 1; change(); });
  on('down', () => { const a = E.p.steps; [a[E.sel + 1], a[E.sel]] = [a[E.sel], a[E.sel + 1]]; E.sel += 1; change(); });
  on('del', () => { E.p.steps.splice(E.sel, 1); E.sel = Math.max(0, E.sel - 1); change(); });
  on('limon', () => { s.limiter = { value: s.pump === 'pressure' ? 3 : 9, range: 0.6 }; change(); });
  on('limoff', () => { s.limiter = null; change(); });
  el.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.seg, v = b.dataset.v;
    if (k === 'exit') {
      if (v === 'none') s.exit = null;
      else { const [type, condition] = v.split('-'); s.exit = { type, condition, value: s.exit && s.exit.type === type ? s.exit.value : type === 'pressure' ? 4 : 2 }; }
    } else s[k] = v;
    if (k === 'pump' && s.limiter) s.limiter = null; // the limit is for the other quantity
    change();
  }));
  el.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.st, d = +b.dataset.d;
    const lim = { pressure: [0, 12], flow: [0, 10], seconds: [0, 127], temperature: [70, 105], exitValue: [0, 12], limit: [0, 12], volume: [0, 1000], target_weight: [0, 200] };
    const cl = (v) => Math.min(lim[k][1], Math.max(lim[k][0], r1(v)));
    if (k === 'target_weight') E.p.target_weight = cl((+E.p.target_weight || 0) + d);
    else if (k === 'exitValue') s.exit.value = cl(+s.exit.value + d);
    else if (k === 'limit') s.limiter.value = cl(+s.limiter.value + d);
    else s[k] = cl((+s[k] || 0) + d);
    change();
  }));
  on('revert', () => { load(E.rec); emit(); });
  on('save', () => save(false));
  on('saveas', () => save(true));
  on('use', async () => { if (E.rec) { await actions.selectProfile(E.rec.id); set({ view: E.prevView === 'editor' ? 'setup' : E.prevView }); toast(`${E.p.title} loaded for the next shot`); } });
  on('pdel', () => { E.confirmDel = true; emit(); });
  on('delno', () => { E.confirmDel = false; emit(); });
  on('delyes', async () => {
    try { await api.deleteProfile(E.rec.id); toast('Profile deleted'); await actions.reloadProfiles(); load(state.profiles[0]); emit(); }
    catch (e) { toast('Could not delete: ' + e.message); }
  });
}

async function save(asNew) {
  E.saving = true; emit();
  const profile = clone(E.p);
  if (asNew && E.rec && profile.title === E.rec.profile.title) profile.title += ' (mine)';
  try {
    const rec = asNew ? await api.createProfile({ profile, parentId: E.rec ? E.rec.id : undefined }) : await api.updateProfile(E.rec.id, { profile });
    await actions.reloadProfiles();
    load(state.profiles.find((r) => r.id === (rec && rec.id)) || rec);
    toast(asNew ? 'Saved as a new profile' : 'Profile saved');
  } catch (e) { toast('Could not save: ' + e.message, 5000); }
  E.saving = false; emit();
}
