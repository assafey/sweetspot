// Side menu and settings sheets (Flush, Hot water, Steam, add coffee, profiles, settings).

import { state, prefs, savePrefs } from '../store.js';
import { actions, useDemo } from '../controller.js';
import { gatewayAddress } from '../api.js';
import { esc, fx, icon, clamp, round } from '../util.js';
import { steamCurve } from '../steam.js';
import { update, updateAvailable, checkForUpdate, installUpdate, REPO } from '../updater.js';

const scrim = () => document.getElementById('scrim');
const sheet = () => document.getElementById('sheet');
const drawer = () => document.getElementById('drawer');

export function closeAll() {
  scrim().hidden = true;
  sheet().hidden = true;
  drawer().hidden = true;
  sheet().classList.remove('wide');
}

export function initOverlays() {
  scrim().addEventListener('click', closeAll);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });
}

// ---------------- drawer ----------------

export function openDrawer() {
  const d = drawer();
  d.innerHTML = `
    <div class="row"><div><div style="font-size:18px;font-weight:600">Sweetspot</div>
      <div class="mono faint" style="font-size:12px">${state.connection === 'demo' ? 'demo machine' : esc(gatewayAddress)}</div></div>
      <button class="close" data-x aria-label="Close menu">${icon.close}</button></div>
    <div class="dgroup"><span class="h">SETUP · ALSO DOUBLE-TAP IN THE HEADER</span>
      <div class="tiles3">
        <button data-sheet="steam">${icon.steam}Steam</button>
        <button data-sheet="water">${icon.water}Hot water</button>
        <button data-sheet="flush">${icon.flush}Flush</button>
      </div></div>
    <div class="dgroup"><span class="h">BREWING</span>
      <button class="ditem" data-sheet="pickProfile">Profiles<span class="faint">›</span></button>
      <button class="ditem" data-sheet="addCoffee">Add a coffee<span class="faint">›</span></button>
      <button class="ditem" disabled style="opacity:.5">Profile editor<span class="faint" style="font-size:12px">next version</span></button>
      <button class="ditem" disabled style="opacity:.5">Shot history<span class="faint" style="font-size:12px">next version</span></button>
    </div>
    <div class="dgroup"><span class="h">SKIN</span>
      <button class="ditem" data-sheet="settings">Sweetspot settings<span class="faint">›</span></button>
    </div>
    <button class="btn" style="margin-top:auto" data-sleep>${icon.power}Sleep</button>`;
  d.hidden = false;
  scrim().hidden = false;
  d.querySelector('[data-x]').addEventListener('click', closeAll);
  d.querySelector('[data-sleep]').addEventListener('click', () => { closeAll(); actions.sleep(); });
  d.querySelectorAll('[data-sheet]').forEach((b) => b.addEventListener('click', () => { drawer().hidden = true; openSheet(b.dataset.sheet); }));
}

// ---------------- sheets ----------------

let draft = {};
let current = null;

export function openSheet(kind, opts = {}) {
  const wf = state.workflow || {};
  current = { kind, opts };
  if (kind === 'flush') draft = { flow: (wf.rinseData && wf.rinseData.flow) || 6, duration: (wf.rinseData && wf.rinseData.duration) || 10 };
  if (kind === 'water') draft = { targetTemperature: (wf.hotWaterData && wf.hotWaterData.targetTemperature) || 85, volume: (wf.hotWaterData && wf.hotWaterData.volume) || 120, flow: (wf.hotWaterData && wf.hotWaterData.flow) || 4 };
  if (kind === 'steam') draft = { flow: (wf.steamSettings && wf.steamSettings.flow) || 1.5, targetTemperature: (wf.steamSettings && wf.steamSettings.targetTemperature) || 150, duration: (wf.steamSettings && wf.steamSettings.duration) || 40, ...prefs.milk };
  if (kind === 'addCoffee') draft = { name: '', roaster: '', roastDate: new Date().toISOString().slice(0, 10), processing: '' };
  if (kind === 'editCoffee' || kind === 'beanMenu' || kind === 'deleteCoffee') {
    const b = state.beans.find((x) => x.id === opts.id) || {};
    draft = { name: b.name || '', roaster: b.roaster === 'Unknown' ? '' : (b.roaster || ''), roastDate: b.batch && b.batch.roastDate ? b.batch.roastDate.slice(0, 10) : '', processing: b.processing || '' };
  }
  if (kind === 'pickProfile') draft = { q: '' };
  if (kind === 'settings') draft = {};
  drawer().hidden = true;
  scrim().hidden = false;
  sheet().hidden = false;
  renderSheet();
}

const stepper = (key, value, label, unit, sm) => `
  <div class="subcard">
    <div class="label">${label}${unit ? ' · ' + unit : ''}</div>
    <div class="stepper"><button class="sbtn${sm ? ' sm' : ''}" data-step="${key}" data-dir="-1" aria-label="Less ${label}">−</button>
      <span class="bigval" style="font-size:36px">${value}</span>
      <button class="sbtn${sm ? ' sm' : ''}" data-step="${key}" data-dir="1" aria-label="More ${label}">+</button></div>
  </div>`;

// compact one-line stepper for the steam sheet's narrow column
const rowStepper = (key, value, label, unit) => `
  <div class="subcard" style="flex-direction:row;align-items:center;justify-content:space-between;padding:12px 14px">
    <div><div style="font-size:15px;font-weight:500">${label}</div><div class="faint" style="font-size:12px">${unit}</div></div>
    <div style="display:flex;align-items:center;gap:8px"><button class="sbtn sm" data-step="${key}" data-dir="-1" aria-label="Less ${label}">−</button>
      <span class="mono" style="font-size:24px;min-width:64px;text-align:center">${value}</span>
      <button class="sbtn sm" data-step="${key}" data-dir="1" aria-label="More ${label}">+</button></div>
  </div>`;

const head = (title, sub) => `
  <div class="row" style="align-items:flex-start">
    <div><h2>${title}</h2>${sub ? `<div class="faint" style="font-size:13px;margin-top:4px">${sub}</div>` : ''}</div>
    <button class="close" data-x aria-label="Close">${icon.close}</button></div>`;

const foot = (info, saveLabel = 'Save') => `
  <div class="row"><span class="mono faint" style="font-size:13px">${info || ''}</span>
    <span style="display:flex;gap:10px"><button class="btn" data-x>Cancel</button><button class="btn primary" data-save>${saveLabel}</button></span></div>`;

const RANGES = {
  flush: { flow: [2, 10, 0.5], duration: [1, 30, 1] },
  water: { targetTemperature: [30, 98, 1], volume: [5, 500, 5], flow: [1, 10, 0.5] },
  steam: { flow: [0.4, 2.5, 0.1], targetTemperature: [135, 160, 5], duration: [0, 120, 1], ml: [80, 600, 10] },
};

function renderSheet() {
  const el = sheet();
  const { kind, opts } = current;
  el.classList.toggle('wide', kind === 'steam');
  let html = '';

  if (kind === 'flush') {
    html = head('Flush settings', 'Double-tap Flush to open this. A single tap just flushes, with nothing on screen.')
      + `<div class="grid2">${stepper('flow', fx(draft.flow), 'Flow rate', 'ml/s')}${stepper('duration', draft.duration, 'Time', 'seconds')}</div>
      <div class="grid4">${[3, 5, 10, 15].map((s) => `<button class="pill ${draft.duration === s ? 'on' : ''}" data-set="duration" data-v="${s}">${s} s</button>`).join('')}</div>`
      + foot(`Uses ≈${Math.round(draft.flow * draft.duration)} ml per flush`);
  }

  if (kind === 'water') {
    const presets = [['Cup warm', 40, 10], ['Americano', 85, 120], ['Long black', 88, 90], ['Tea', 80, 250]];
    html = head('Hot water settings', 'Double-tap Hot water to open this. A single tap pours with these settings, right where you are.')
      + `<div class="grid3">${stepper('targetTemperature', draft.targetTemperature + '°', 'Temperature', '°C', true)}${stepper('volume', draft.volume, 'Volume', 'ml', true)}${stepper('flow', fx(draft.flow), 'Flow rate', 'ml/s', true)}</div>
      <div class="grid4">${presets.map(([n, t, v]) => `<button class="preset ${draft.targetTemperature === t && draft.volume === v ? 'on' : ''}" data-preset="${t},${v}">${n}<small>${t}° · ${v} ml</small></button>`).join('')}</div>`
      + foot(`Pours in ≈${Math.max(1, Math.round(draft.volume / draft.flow))} s${state.tank.ml != null ? ` · tank ${state.tank.ml} → ${Math.max(0, state.tank.ml - draft.volume)} ml` : ''}`);
  }

  if (kind === 'steam') {
    const sim = steamCurve({ ...draft, efficiency: prefs.steamEfficiency });
    const over = draft.duration > 0 && sim.endTemp > draft.targetC + 4;
    const presets = [['Latte', 250, 60], ['Flat white', 150, 60], ['Cappuccino', 180, 65]];
    html = head('Steam settings', 'Double-tap Steam to open this. A single tap just steams with these settings.')
      + `<div style="display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:18px">
        <div style="display:flex;flex-direction:column;gap:12px;min-width:0">
          <div class="grid3">
            <div class="subcard"><div class="label">Timer</div><div class="bigval" style="text-align:left">${draft.duration ? '0:' + String(draft.duration).padStart(2, '0') : 'manual'}</div></div>
            <div class="subcard" style="box-shadow:inset 0 -3px 0 ${sim.endTemp > 70 ? '#ff7a7a' : '#3ddc97'}"><div class="label">Milk at timer end</div><div class="bigval" style="text-align:left;color:${sim.endTemp > 70 ? '#ff7a7a' : '#3ddc97'}">≈${Math.round(sim.endTemp)}°</div></div>
            <div class="subcard"><div class="label">Reaches ${draft.targetC}° at</div><div class="bigval" style="text-align:left">${sim.hitTime ? '≈' + sim.hitTime + ' s' : '> 60 s'}</div></div>
          </div>
          ${over ? `<div class="warnbox"><span style="flex:1">The timer runs past your target. Milk would reach about ${Math.round(sim.endTemp)}°.</span><button class="btn primary" style="height:44px" data-fit="${sim.hitTime}">Set timer to ${sim.hitTime} s</button></div>` : ''}
          <div class="subcard" style="height:230px">${sim.svg(draft.duration)}</div>
          <div class="faint" style="font-size:12px">Estimate only: assumes ${Math.round(prefs.steamEfficiency * 100)}% of the steam's heat reaches the milk. Measure a few pitchers and correct it in Sweetspot settings.</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${rowStepper('flow', fx(draft.flow), 'Steam flow', 'ml/s of water to the heater')}
          ${rowStepper('targetTemperature', draft.targetTemperature + '°', 'Steam temperature', 'heater set point, 135–160°')}
          ${rowStepper('duration', draft.duration, 'Timer', 'seconds, 0 = manual stop')}
          ${rowStepper('ml', draft.ml, 'Milk in pitcher', 'ml')}
          <div class="grid3" style="grid-template-columns:72px repeat(2,minmax(0,1fr));align-items:center;gap:6px"><span class="label">Starts at</span>
            ${[['Fridge 4°', 4], ['Room 20°', 20]].map(([l, v]) => `<button class="pill ${draft.startC === v ? 'on' : ''}" data-set="startC" data-v="${v}">${l}</button>`).join('')}</div>
          <div class="grid3" style="grid-template-columns:72px repeat(3,minmax(0,1fr));align-items:center;gap:6px"><span class="label">Target</span>
            ${[55, 60, 65].map((v) => `<button class="pill ${draft.targetC === v ? 'on' : ''}" data-set="targetC" data-v="${v}">${v}°</button>`).join('')}</div>
          <div class="grid3" style="gap:6px">${presets.map(([n, ml, tc]) => `<button class="preset ${draft.ml === ml && draft.targetC === tc ? 'on' : ''}" data-milk="${ml},${tc}">${n}<small>${ml} ml · ${tc}°</small></button>`).join('')}</div>
        </div>
      </div>` + foot(`adds ≈${Math.round(draft.flow * Math.min(draft.duration || 60, sim.hitTime || 60))} g water to the milk`);
  }

  if (kind === 'beanMenu') {
    html = head(esc(draft.name), esc([draft.roaster, draft.roastDate && 'roasted ' + draft.roastDate].filter(Boolean).join(' · ')))
      + `<div class="list" style="max-height:none">
        <button data-go="editCoffee"><span>Edit coffee</span><span class="faint">›</span></button>
        <button data-go="deleteCoffee" style="color:var(--coral)"><span>Delete coffee</span><span class="faint">›</span></button>
      </div>`;
  }

  if (kind === 'deleteCoffee') {
    html = head(`Delete ${esc(draft.name)}?`, 'This removes the coffee and its roast dates from the machine and cannot be undone. Shots already pulled with it keep their record.')
      + `<div class="row" style="justify-content:flex-end;gap:10px"><button class="btn" data-x>Cancel</button><button class="btn" style="background:var(--coral);color:var(--ink);font-weight:600" data-confirm-delete>Delete</button></div>`;
  }

  if (kind === 'addCoffee' || kind === 'editCoffee') {
    html = head(kind === 'addCoffee' ? 'Add a coffee' : 'Edit coffee', 'The roast date lets Sweetspot show how many days the coffee is off roast.')
      + `<div class="grid2">
        <label style="display:flex;flex-direction:column;gap:6px"><span class="label">Name</span><input class="input" data-f="name" placeholder="Ethiopia Guji" value="${esc(draft.name)}"></label>
        <label style="display:flex;flex-direction:column;gap:6px"><span class="label">Roaster</span><input class="input" data-f="roaster" placeholder="Roastery" value="${esc(draft.roaster)}"></label>
        <label style="display:flex;flex-direction:column;gap:6px"><span class="label">Roast date</span><input class="input" type="date" data-f="roastDate" value="${esc(draft.roastDate)}"></label>
        <label style="display:flex;flex-direction:column;gap:6px"><span class="label">Process (optional)</span><input class="input" data-f="processing" placeholder="washed, natural…" value="${esc(draft.processing)}"></label>
      </div>` + foot('', kind === 'addCoffee' ? 'Add coffee' : 'Save');
  }

  if (kind === 'pickProfile') {
    const slot = opts.slot;
    const title = slot == null ? 'All profiles' : `Quick slot ${slot + 1}`;
    const q = draft.q.trim().toLowerCase();
    const list = state.profiles.filter((p) => !q || `${p.profile.title} ${p.profile.author || ''}`.toLowerCase().includes(q));
    html = head(title, slot == null ? 'Tap a profile to use it for this shot.' : 'Pick the profile for this slot. It is also used for this shot.')
      + `<label class="row" style="padding:0 14px;height:48px;border-radius:12px;justify-content:flex-start;gap:10px;color:var(--muted);background:#151211;border:1px solid var(--line-2)">
          ${icon.search}<input data-q placeholder="Search ${state.profiles.length} profiles" aria-label="Search profiles" value="${esc(draft.q)}" style="flex:1;border:0;background:transparent;outline:none;color:var(--text);font-size:15px;height:44px"></label>
      <div class="list">${list.map((p) => `<button data-pick="${esc(p.id)}" class="${p.id === state.selectedProfileId ? 'on' : ''}"><span>${esc(p.profile.title)}</span><span class="faint" style="font-size:12px">${esc(p.profile.author || '')}</span></button>`).join('')
        || `<div class="empty">${q ? 'No profile matches your search.' : 'No profiles found on the machine.'}</div>`}</div>
      ${slot != null && slot < state.quickProfiles.length ? '<div class="row"><button class="btn" data-clear>Remove from quick slots</button><button class="btn" data-x>Cancel</button></div>' : ''}`;
  }

  if (kind === 'settings') {
    const row = (h, d, control) => `<div class="srow"><div><div class="h">${h}</div><div class="d">${d}</div></div>${control}</div>`;
    const num = (key, v, unit) => `<span style="display:flex;align-items:center;gap:8px"><button class="sbtn sm" data-pref="${key}" data-dir="-1" aria-label="Decrease">−</button><span class="mono" style="min-width:84px;text-align:center">${v}${unit}</span><button class="sbtn sm" data-pref="${key}" data-dir="1" aria-label="Increase">+</button></span>`;
    const tog = (key) => `<button class="toggle ${prefs[key] ? 'on' : ''}" data-tog="${key}" aria-label="${key}"></button>`;
    html = head('Sweetspot settings', 'Stored on this tablet. Machine settings stay in Decaid.')
      + `<div>
        ${row('Minimum group temperature', 'Continue to brew stays locked below this', num('minGroupTemp', prefs.minGroupTemp, '°'))}
        ${row('Minimum water in tank', 'Continue to brew stays locked below this', num('minTankMl', prefs.minTankMl, ' ml'))}
        ${row('Require a connected scale', 'Continue to brew stays locked without one', tog('requireScale'))}
        ${row('Tank level correction', `Machine reads ${state.tank.mm != null ? fx(state.tank.mm) + ' mm' : '–'} → ${state.tank.ml != null ? state.tank.ml + ' ml' : '–'}`, num('tankOffsetMm', prefs.tankOffsetMm, ' mm'))}
        ${row('Milk estimate correction', 'Share of steam heat that reaches the milk', num('steamEfficiency', Math.round(prefs.steamEfficiency * 100), '%'))}
        ${row('Update automatically', 'Installs new versions when the machine is idle on the Coffee screen', tog('autoUpdate'))}
        ${row(`Version ${update.current ? 'v' + update.current : ''}`, versionLine(), updateAvailable()
          ? `<button class="btn primary" data-install>Install v${esc(update.latest)}</button>`
          : `<button class="btn" data-check ${update.checking ? 'disabled' : ''}>${update.checking ? 'Checking…' : 'Check now'}</button>`)}
        ${state.connection !== 'demo' ? row('Demo machine', 'Try the skin with a simulated machine', '<button class="btn" data-demo>Start demo</button>') : ''}
      </div><div class="row"><span class="faint" style="font-size:12px">github.com/${REPO}</span><button class="btn primary" data-x>Done</button></div>`;
  }

  el.innerHTML = html;
  bindSheet(el);
}

function versionLine() {
  if (update.installing) return 'Installing… the skin reloads when done';
  if (update.error) return esc(update.error);
  if (updateAvailable()) return `v${esc(update.latest)} is available`;
  if (update.lastChecked) return `Up to date · checked ${update.lastChecked.toTimeString().slice(0, 5)}`;
  return 'Not checked yet';
}

function bindSheet(el) {
  const { kind, opts } = current;
  el.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', closeAll));
  el.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
    const [lo, hi, st] = RANGES[kind][b.dataset.step];
    draft[b.dataset.step] = round(clamp(draft[b.dataset.step] + +b.dataset.dir * st, lo, hi), st);
    if (b.dataset.step === 'flow' || b.dataset.step === 'volume') draft[b.dataset.step] = +draft[b.dataset.step].toFixed(1);
    renderSheet();
  }));
  el.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => { draft[b.dataset.set] = +b.dataset.v; renderSheet(); }));
  el.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => { const [t, v] = b.dataset.preset.split(',').map(Number); draft.targetTemperature = t; draft.volume = v; renderSheet(); }));
  el.querySelectorAll('[data-milk]').forEach((b) => b.addEventListener('click', () => { const [ml, t] = b.dataset.milk.split(',').map(Number); draft.ml = ml; draft.targetC = t; renderSheet(); }));
  const fit = el.querySelector('[data-fit]');
  if (fit) fit.addEventListener('click', () => { draft.duration = +fit.dataset.fit; renderSheet(); });
  el.querySelectorAll('[data-f]').forEach((i) => i.addEventListener('input', () => { draft[i.dataset.f] = i.value; }));
  el.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    if (opts.slot != null) actions.setQuickSlot(opts.slot, b.dataset.pick);
    actions.selectProfile(b.dataset.pick);
    closeAll();
  }));
  const qi = el.querySelector('[data-q]');
  if (qi) qi.addEventListener('input', () => {
    draft.q = qi.value;
    renderSheet();
    const n = sheet().querySelector('[data-q]');
    n.focus();
    n.setSelectionRange(n.value.length, n.value.length);
  });
  el.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.go, opts)));
  const del = el.querySelector('[data-confirm-delete]');
  if (del) del.addEventListener('click', async () => { closeAll(); await actions.deleteBean(opts.id); });
  const clear = el.querySelector('[data-clear]');
  if (clear) clear.addEventListener('click', () => { actions.setQuickSlot(opts.slot, null); closeAll(); });
  el.querySelectorAll('[data-pref]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.pref, d = +b.dataset.dir;
    const steps = { minGroupTemp: [1, 60, 95], minTankMl: [50, 0, 1500], tankOffsetMm: [1, -10, 20], steamEfficiency: [0.05, 0.2, 0.9] };
    const [st, lo, hi] = steps[k];
    savePrefs({ [k]: +clamp(prefs[k] + d * st, lo, hi).toFixed(2) });
    renderSheet();
  }));
  el.querySelectorAll('[data-tog]').forEach((b) => b.addEventListener('click', () => { savePrefs({ [b.dataset.tog]: !prefs[b.dataset.tog] }); renderSheet(); }));
  const check = el.querySelector('[data-check]');
  if (check) check.addEventListener('click', async () => { const p = checkForUpdate({ quiet: false }); renderSheet(); await p; if (current && current.kind === 'settings' && !sheet().hidden) renderSheet(); });
  const inst = el.querySelector('[data-install]');
  if (inst) inst.addEventListener('click', () => { installUpdate(); renderSheet(); });
  const demo = el.querySelector('[data-demo]');
  if (demo) demo.addEventListener('click', () => { closeAll(); useDemo(); });

  const save = el.querySelector('[data-save]');
  if (save) save.addEventListener('click', async () => {
    if (kind === 'flush') await actions.saveFlush({ flow: draft.flow, duration: draft.duration });
    if (kind === 'water') await actions.saveHotWater({ targetTemperature: draft.targetTemperature, volume: draft.volume, flow: draft.flow });
    if (kind === 'steam') {
      savePrefs({ milk: { ml: draft.ml, startC: draft.startC, targetC: draft.targetC } });
      await actions.saveSteam({ targetTemperature: draft.targetTemperature, duration: draft.duration, flow: draft.flow });
    }
    if (kind === 'addCoffee' || kind === 'editCoffee') {
      if (!draft.name.trim()) { el.querySelector('[data-f="name"]').focus(); return; }
      const data = { name: draft.name.trim(), roaster: draft.roaster.trim(), roastDate: draft.roastDate, processing: draft.processing.trim() };
      if (kind === 'addCoffee') await actions.addBean(data);
      else await actions.editBean(opts.id, data);
    }
    closeAll();
  });
}
