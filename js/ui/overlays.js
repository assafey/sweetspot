// Side menu, sheets (Flush, Hot water, Steam, coffee, pickers, share code, new profile…) and the Settings page.

import { state, prefs, savePrefs, set, MIN_TANK_FLOOR_ML } from '../store.js';
import { actions } from '../controller.js';
import { api } from '../api.js';
import { esc, fx, icon, clamp, round, toast, backButton, tdeg, tunit, tv, gestures, fmtDate } from '../util.js';
import { TAG_COLORS } from '../tags.js';
import { steamCurve } from '../steam.js';
import { openHistory } from './history.js';
import { openProfiles, selectAfterSave } from './profiles.js';
import { openQuick } from './quick.js';
import { openNewEditor } from './editor.js';
import { shareCodeFor, importCode, saveShareLogin, PLUGIN_SOURCE } from '../share.js';
import { ITEMS, maint, progress, markDone, setPlan, fmtUsed } from '../maint.js';
import { scales, refreshScales, searchScales, connectScale, disconnectScale, forgetScale } from '../scales.js';
import { drawDrum, dragSurface, fmt } from './dials.js';
import { THEMES, knownThemes, probeThemes } from '../saver.js';
import { update, updateAvailable, checkForUpdate, installUpdate, REPO } from '../updater.js';
import { newSession, phoneUrl, receivePhotos } from '../phonescan.js';
import { qrSvg } from '../qr.js';
import { geminiKey, readBag, readLink, readText, toForm, testKey } from '../gemini.js';

const scrim = () => document.getElementById('scrim');
const sheet = () => document.getElementById('sheet');
const drawer = () => document.getElementById('drawer');

export function closeAll() {
  stopCamera();
  stopScanPoll();
  scrim().hidden = true;
  sheet().hidden = true;
  drawer().hidden = true;
  sheet().classList.remove('wide');
  if (state.view === 'settings' && pageEl) { current = { kind: 'settings', opts: {} }; draft = {}; }
}

export function initOverlays() {
  scrim().addEventListener('click', () => { if (current && current.kind === 'aiProgress' && draft.status === 'running') return; closeAll(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });
}

// ---------------- drawer ----------------

export function openDrawer() {
  const d = drawer();
  d.innerHTML = `
    <div class="row"><div><div style="font-size:18px;font-weight:600">Sweetspot</div>
      ${state.connection === 'demo' ? '<div class="mono faint" style="font-size:12px">demo machine</div>' : ''}</div>
      <button class="close" data-x aria-label="Close menu">${icon.close}</button></div>
    <div class="dgroup">
      <button class="ditem" data-editor>Profiles<span class="faint">›</span></button>
      <button class="ditem" data-history>Shot history<span class="faint">›</span></button>
      <button class="ditem" data-sheet="settings">Settings<span class="faint">›</span></button>
    </div>
    ${state.connection === 'demo' ? '<div class="dgroup"><span class="h">DEMO</span><button class="ditem" data-demo-ghc>Press group head “start”<span class="faint">›</span></button></div>' : ''}
    <button class="btn" style="margin-top:auto" data-sleep>${icon.power}Sleep</button>`;
  d.hidden = false;
  scrim().hidden = false;
  d.querySelector('[data-x]').addEventListener('click', closeAll);
  d.querySelector('[data-sleep]').addEventListener('click', () => { closeAll(); actions.sleep(); });
  d.querySelector('[data-history]').addEventListener('click', () => { closeAll(); openHistory(); });
  d.querySelector('[data-editor]').addEventListener('click', () => { closeAll(); openProfiles(); });
  const ghc = d.querySelector('[data-demo-ghc]');
  if (ghc) ghc.addEventListener('click', () => { closeAll(); api.simulateShot && api.simulateShot(); });
  d.querySelectorAll('[data-sheet]').forEach((b) => b.addEventListener('click', () => { drawer().hidden = true; openSheet(b.dataset.sheet); }));
}

// ---------------- sheets ----------------

let draft = {};
let current = null;
let settingsTab = 'machine';
// Settings is a page (view 'settings'): Machine / App, each split into section tabs.
let pageEl = null, settingsPrev = 'setup';
const settingsSec = { machine: 'MAINTENANCE', app: 'BREWING' };
const SEC_NAMES = {
  MAINTENANCE: 'Maintenance', CALIBRATION: 'Calibration', SLEEP: 'Sleep and wake', 'TABLET BATTERY': 'Battery',
  STEAM: 'Steam', FIRMWARE: 'Firmware', DISPLAY: 'Display', SCALE: 'Scale', 'WATER TANK': 'Water tank', BREWING: 'Brewing', 'COFFEE READING': 'AI', VISUALIZER: 'Visualizer', UPDATES: 'Updates',
};
const SEC_DESC = {
  STEAM: 'Heater on or off', FIRMWARE: 'Check for a new version', DISPLAY: 'Units, screen saver',
  MAINTENANCE: 'Backflush, descale, filter, transport', CALIBRATION: 'Drip stop, flow, water tank', SLEEP: 'Auto-sleep, wake-up times',
  'TABLET BATTERY': 'Tablet smart charging', SCALE: 'Connect, switch scales', 'WATER TANK': 'Level correction',
  BREWING: 'Continue checks, Taste screen', 'COFFEE READING': 'Gemini, reads coffee bags', VISUALIZER: 'Upload shots', UPDATES: 'Version, auto-update',
};
function refreshSettings() {
  if (state.view === 'settings' && pageEl && sheet().hidden) { current = { kind: 'settings', opts: {} }; renderSheet(); }
}
// Settings → Machine → Calibration → Stop early for drips: by hand, or adjusted after every shot
function dripRow(row, sw) {
  const auto = prefs.dripAuto, last = prefs.dripLast;
  const seg = (on, key, label) => `<button class="pill ${on ? 'on' : ''}" data-dripmode="${key}" style="height:36px;min-width:96px">${label}</button>`;
  const desc = auto
    ? `After every shot, the app compares the weight with the target and adjusts this by itself${last ? ` · last shot ${last.over > 0 ? '+' : ''}${fx(last.over)} g, now ${fx(sw)} s` : ` · now ${fx(sw)} s`}`
    : `Stops this many seconds of flow before the target, so the drips land on target. Below 0 it stops after the target · now ${fx(sw)} s`;
  const ctl = auto
    ? `<span class="mono" style="min-width:64px;text-align:center">${fx(sw)} s</span>`
    : `<span style="display:flex;align-items:center;gap:8px"><button class="sbtn sm" data-sw="-0.1" aria-label="Less">−</button><span class="mono" style="min-width:64px;text-align:center">${fx(sw)} s</span><button class="sbtn sm" data-sw="0.1" aria-label="More">+</button></span>`;
  return row('Stop early for drips', desc, `<span style="display:flex;gap:8px;align-items:center">${seg(!auto, 'manual', 'Manual')}${seg(auto, 'auto', 'Automatic')}</span>`)
    + `<div style="display:flex;justify-content:flex-end;padding:0 0 10px">${ctl}</div>`;
}

function openSettings(opts = {}) {
  if (state.shot) return;
  if (opts.tab) settingsTab = opts.tab;
  if (opts.sec) settingsSec[settingsTab] = opts.sec;
  closeAll();
  current = { kind: 'settings', opts: {} }; draft = {};
  if (settingsTab === 'machine') loadMachineCfg(); else loadVis();
  probeThemes().then(() => { if (state.view === 'settings') refreshSettings(); });
  if (state.view === 'settings') renderSheet();
  else { settingsPrev = state.view; set({ view: 'settings' }); }
}
function closeSettings() {
  pageEl = null;
  set({ view: ['settings', 'profiles', 'quick', 'editor'].includes(settingsPrev) ? 'setup' : settingsPrev });
}
export const settingsKey = () => JSON.stringify(['settings', update.checking, update.installing, update.latest, update.error, update.lastChecked]);
export function renderSettingsPage(el) {
  pageEl = el;
  const saved = current;
  current = { kind: 'settings', opts: {} };
  renderSheet();
  if (!sheet().hidden && saved) current = saved;
}
const machineCfg = { p: null, loading: false, error: '' };
const fw = { busy: false, text: '' };
async function checkFirmware() {
  fw.busy = true; fw.text = ''; refreshSettings();
  try {
    const r = await api.checkFirmware();
    const st = r && r.status;
    if (st === 'available') fw.text = 'A newer firmware is available. Install it from Decaid on the tablet.';
    else if (st === 'none_published') fw.text = 'No firmware has been published yet.';
    else {
      const f = await api.firmware().catch(() => null);
      fw.text = f && f.updateAvailable === true ? 'A newer firmware is available. Install it from Decaid on the tablet.' : f && f.updateAvailable === false ? 'No newer firmware found.' : 'Could not check right now. Try again later.';
    }
  } catch (e) { fw.text = 'Could not check: ' + e.message; }
  fw.busy = false; refreshSettings();
}
async function loadMachineCfg() {
  machineCfg.loading = true; machineCfg.error = '';
  try { const p = await api.getPresence(); machineCfg.p = { ...p, schedules: p.schedules || [] }; } catch (e) { machineCfg.error = e.message; }
  try { machineCfg.s = await api.getSettings(); } catch { machineCfg.s = null; }
  try { machineCfg.cal = await api.getCalibration(); } catch { machineCfg.cal = null; }
  await refreshScales();
  machineCfg.loading = false;
  refreshSettings();
}
// change something on the machine, then re-read what Decaid saved
async function machineDo(fn) {
  try { await fn(); machineCfg.error = ''; } catch (e) { machineCfg.error = e.message; }
  await loadMachineCfg();
}
const VIS = 'visualizer.reaplugin';
const visCfg = { loaded: null, s: null, error: '', loading: false };
async function loadVis() {
  visCfg.loading = true; visCfg.error = '';
  try {
    const list = await api.listPlugins();
    const p = (Array.isArray(list) ? list : []).find((x) => x.id === VIS);
    if (!p) { visCfg.error = 'This version of Decaid has no Visualizer plugin'; visCfg.loaded = null; }
    else { visCfg.loaded = !!(p.loaded || p.autoLoad); visCfg.s = await api.pluginSettings(VIS); }
  } catch (e) { visCfg.error = e.message; }
  visCfg.loading = false;
  actions.loadVisStatus();
  refreshSettings();
}
async function visDo(fn) {
  try { await fn(); } catch (e) { visCfg.error = e.message; }
  await loadVis();
}
const findSched = (id) => machineCfg.p.schedules.find((x) => x.id === id);
const addMin = (t, d) => { const [h, m] = t.split(':').map(Number); const v = (h * 60 + m + d + 1440) % 1440; return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };

export function openSheet(kind, opts = {}) {
  if (kind === 'settings') { openSettings(opts); return; }
  const wf = state.workflow || {};
  current = { kind, opts };
  if (kind === 'flush') draft = { targetTemperature: (wf.rinseData && wf.rinseData.targetTemperature) || 90, flow: (wf.rinseData && wf.rinseData.flow) || 6, duration: (wf.rinseData && wf.rinseData.duration) || 10 };
  if (kind === 'water') {
    const hw = wf.hotWaterData || {};
    const byTime = prefs.waterMode === 'time';
    draft = { targetTemperature: hw.targetTemperature || 85, volume: (byTime ? prefs.waterVolume : hw.volume) || 120, flow: hw.flow || 4, byTime, duration: byTime ? (hw.duration || 20) : 20 };
  }
  if (kind === 'steam') draft = { flow: (wf.steamSettings && wf.steamSettings.flow) || 1.5, targetTemperature: wf.steamSettings && wf.steamSettings.targetTemperature != null ? wf.steamSettings.targetTemperature : 150, duration: (wf.steamSettings && wf.steamSettings.duration) || 40, ...prefs.milk };
  if (kind === 'addCoffee') draft = opts.prefill ? { ...EMPTY_COFFEE, ...opts.prefill } : { ...EMPTY_COFFEE, roastDate: new Date().toISOString().slice(0, 10) };
  if (kind === 'editCoffee' || kind === 'beanMenu' || kind === 'deleteCoffee' || kind === 'newBag') {
    const b = state.beans.find((x) => x.id === opts.id) || {};
    const bt = b.batch || {};
    draft = {
      ...EMPTY_COFFEE,
      name: b.name || '', roaster: b.roaster === 'Unknown' ? '' : (b.roaster || ''),
      roastDate: bt.roastDate ? bt.roastDate.slice(0, 10) : '', roastLevel: bt.roastLevel || '', weight: bt.weight ? String(bt.weight) : '',
      processing: b.processing || '', country: b.country || '', region: b.region || '', producer: b.producer || '',
      variety: (b.variety || []).join(', '), altitude: (b.altitude || []).join('-'), notes: b.notes || '', decaf: !!b.decaf, tagId: state.coffeeTags.owners[b.id] || '',
    };
  }
  if (kind === 'tag') {
    const t = state.coffeeTags.tags.find((x) => x.id === opts.tagId);
    draft = { name: t ? t.name : '', color: t ? t.color : TAG_COLORS[0], confirm: false };
  }
  if (kind === 'scanCoffee') draft = { photos: opts.photos || [], busy: false, error: null, mode: opts.mode || 'phone', sid: newSession(), url: undefined, seenAt: 0 };
  if (kind === 'aiProgress') draft = opts.job;
  if (kind === 'geminiKey') draft = { key: '' };
  if (kind === 'grindDial' || kind === 'doseDrum' || kind === 'yieldDrum') {
    const ctx = opts.shot ? ((opts.shot.workflow && opts.shot.workflow.context) || {}) : (state.workflow && state.workflow.context) || {};
    const v = kind === 'grindDial' ? (parseFloat(ctx.grinderSetting) || 0) : kind === 'doseDrum' ? (ctx.targetDoseWeight || 18) : (ctx.targetYield || (ctx.targetDoseWeight || 18) * 2);
    draft = { v: Math.round(v * 10) / 10, orig: Math.round(v * 10) / 10 };
    if (kind === 'grindDial') {
      // from Shot history: the grinder speed of that shot (empty when it was not written down)
      const sw = opts.shot && opts.shot.annotations && opts.shot.annotations.extras && opts.shot.annotations.extras.sweetspot;
      draft.rpm = opts.shot ? (sw && sw.rpm ? +sw.rpm : null) : (state.selectedBeanId && state.grindRpm[state.selectedBeanId]) ?? null;
      draft.origRpm = draft.rpm;
    }
  }
  if (kind === 'geminiTest') draft = { results: {}, done: false };
  if (kind === 'shareShot') draft = { msg: 'Getting a code…', code: null, error: null, manual: false, shot: opts.shot };
  if (kind === 'newProfile') draft = { code: '', busy: false, error: null, needsVis: false };
  if (kind === 'pickProfile') draft = { q: '' };
  if (kind === 'visLogin') draft = { user: (visCfg.s && visCfg.s.Username) || '', pass: '', checking: false, error: '' };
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
  flush: { targetTemperature: [80, 100, 1], flow: [2, 10, 0.5], duration: [1, 30, 1] },
  water: { targetTemperature: [30, 98, 1], volume: [5, 500, 5], flow: [1, 10, 0.5], duration: [1, 120, 1] },
  steam: { flow: [0.4, 2.5, 0.1], targetTemperature: [135, 160, 5], duration: [0, 120, 1], ml: [80, 600, 10] },
};

function renderSheet() {
  const { kind, opts } = current;
  const el = kind === 'settings' && pageEl ? pageEl : sheet();
  if (el === sheet()) el.classList.toggle('wide', ['steam', 'addCoffee', 'editCoffee', 'scanCoffee'].includes(kind));
  let html = '';

  if (kind === 'flush') {
    html = head('Flush settings', 'Double-tap Flush to open this. A single tap just flushes, with nothing on screen.')
      + `<div class="grid3">${stepper('targetTemperature', tdeg(draft.targetTemperature), 'Temperature', tunit())}${stepper('flow', fx(draft.flow), 'Flow rate', 'ml/s')}${stepper('duration', draft.duration, 'Time', 'seconds')}</div>
      <div class="grid4">${[3, 5, 10, 15].map((s) => `<button class="pill ${draft.duration === s ? 'on' : ''}" data-set="duration" data-v="${s}">${s} s</button>`).join('')}</div>`
      + foot(`Uses ≈${Math.round(draft.flow * draft.duration)} ml per flush`);
  }

  if (kind === 'water') {
    const presets = draft.byTime ? [['Cup warm', 40, 5], ['Americano', 85, 12], ['Long black', 88, 9], ['Tea', 80, 25]] : [['Cup warm', 40, 10], ['Americano', 85, 120], ['Long black', 88, 90], ['Tea', 80, 250]];
    const third = draft.byTime ? stepper('duration', draft.duration, 'Time', 'seconds', true) : stepper('volume', draft.volume, 'Volume', 'ml', true);
    const info = draft.byTime ? `Pours ≈${Math.round(draft.duration * draft.flow)} ml in ${draft.duration} s` : `Pours in ≈${Math.max(1, Math.round(draft.volume / draft.flow))} s`;
    const ml = draft.byTime ? Math.round(draft.duration * draft.flow) : draft.volume;
    html = head('Hot water settings', 'Double-tap Hot water to open this. A single tap pours with these settings, right where you are.')
      + `<div class="grid4" style="grid-template-columns:repeat(2,minmax(0,1fr));margin:10px 0">${[['By volume', false], ['By time', true]].map(([l, v]) => `<button class="pill ${!!draft.byTime === v ? 'on' : ''}" data-watermode="${v ? 'time' : 'volume'}">${l}</button>`).join('')}</div>`
      + `<div class="grid3">${stepper('targetTemperature', tdeg(draft.targetTemperature), 'Temperature', tunit(), true)}${third}${stepper('flow', fx(draft.flow), 'Flow rate', 'ml/s', true)}</div>
      <div class="grid4">${presets.map(([n, t, v]) => `<button class="preset ${draft.targetTemperature === t && (draft.byTime ? draft.duration : draft.volume) === v ? 'on' : ''}" data-preset="${t},${v}">${n}<small>${tdeg(t)} · ${v} ${draft.byTime ? 's' : 'ml'}</small></button>`).join('')}</div>`
      + foot(`${info}${state.tank.ml != null ? ` · tank ${state.tank.ml} → ${Math.max(0, state.tank.ml - ml)} ml` : ''}`);
  }

  if (kind === 'steam') {
    const sim = steamCurve({ ...draft, targetTemperature: draft.targetTemperature || prefs.steamTempOn || 150, efficiency: prefs.steamEfficiency });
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
          <div class="faint" style="font-size:12px">Estimate only: assumes ${Math.round(prefs.steamEfficiency * 100)}% of the steam's heat reaches the milk. Measure a few pitchers and correct it in Settings → App.</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${rowStepper('flow', fx(draft.flow), 'Steam flow', 'ml/s of water to the heater')}
          ${draft.targetTemperature ? rowStepper('targetTemperature', draft.targetTemperature + '°', 'Steam temperature', 'heater set point, 135–160°') : '<div class="subcard" style="padding:12px 14px"><div style="font-size:15px;font-weight:500">Steam heater is off</div><div class="faint" style="font-size:12px">Turn it on in Settings → Machine → Steam.</div></div>'}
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
    html = head(esc(draft.name), esc([draft.roaster, draft.roastDate && 'roasted ' + fmtDate(draft.roastDate)].filter(Boolean).join(' · ')))
      + `<div class="list" style="max-height:none">
        <button data-go="editCoffee"><span>Edit coffee</span><span class="faint">›</span></button>
        ${draft.weight ? '<button data-go="newBag"><span>New bag</span><span class="faint">›</span></button>' : ''}
        ${draft.weight && state.bagLeft[opts.id] > 0 ? '<button data-bagdone><span>Bag finished</span><span class="faint">›</span></button>' : ''}
        <button data-go="deleteCoffee" style="color:var(--coral)"><span>Delete coffee</span><span class="faint">›</span></button>
      </div>`;
  }

  if (kind === 'deleteCoffee') {
    html = head(`Delete ${esc(draft.name)}?`, 'This removes the coffee and its roast dates from the machine and cannot be undone. Shots already pulled with it keep their record.')
      + `<div class="row" style="justify-content:flex-end;gap:10px"><button class="btn" data-x>Cancel</button><button class="btn" style="background:var(--coral);color:var(--ink);font-weight:600" data-confirm-delete>Delete</button></div>`;
  }

  if (kind === 'newBag') {
    if (draft.bag == null) draft.bag = +draft.weight || 250;
    html = head(`New bag of ${esc(draft.name)}`, 'How much coffee is in the bag now. The count goes down from here. Shots already made stay in your history.')
      + `<div class="srow" style="display:flex;align-items:center;justify-content:space-between;padding:10px 0"><div><div class="h" style="font-size:15px;font-weight:600">In the bag now</div><div class="faint" style="font-size:13px">Type the grams, or use − / + (5 g). Starts at the bag weight set for the coffee</div></div>
        <span style="display:flex;align-items:center;gap:8px"><button class="sbtn sm" data-bagstep="-1" aria-label="Less">−</button><input class="input mono" type="number" inputmode="numeric" min="1" max="5000" step="5" data-bagnum value="${draft.bag == null ? '' : draft.bag}" aria-label="Grams in the bag now" style="width:96px;height:48px;text-align:center;font-size:20px"><span class="faint" style="font-size:16px">g</span><button class="sbtn sm" data-bagstep="1" aria-label="More">+</button></span></div>`
      + `<div class="row" style="justify-content:flex-end;gap:10px"><button class="btn" data-x>Cancel</button><button class="btn primary" data-confirm-newbag>Start new bag</button></div>`;
  }

  if (kind === 'addCoffee' || kind === 'editCoffee') {
    const unsure = new Set(draft.unsure || []);
    const field = (f, label, ph = '', type = 'text') => `
      <label style="display:flex;flex-direction:column;gap:6px;min-width:0"><span class="label">${label}${unsure.has(f) ? ' <span style="color:var(--amber)">· check</span>' : ''}</span>
        ${type === 'date'
    ? `<span class="input datefield" ${unsure.has(f) ? 'style="border-color:var(--amber)"' : ''}><span data-date-text>${esc(fmtDate(draft[f]) || 'Pick a date')}</span><input type="date" data-f="${f}" value="${esc(draft[f])}" aria-label="${label}"></span>`
    : `<input class="input" type="${type}" data-f="${f}" placeholder="${ph}" value="${esc(draft[f])}" ${unsure.has(f) ? 'style="border-color:var(--amber)"' : ''}>`}</label>`;
    const from = kind === 'addCoffee' && opts.prefill && opts.prefill.fromAi;
    const scanned = from === 'bag';
    const sub = from === 'link' ? "Filled in from the roaster's page. Add the roast date from your bag, check the rest, then add it."
      : from === 'bag' ? 'Filled in from your photos. Check the details, fix anything that is wrong, then add it.'
      : from === 'text' ? 'Filled in from what you said. Check the details, fix anything that is wrong, then add it.'
      : 'Scan the bag, paste a link, or read the bag aloud to fill this in. The roast date shows how many days the coffee is off roast.';
    html = head(kind === 'addCoffee' ? 'Add a coffee' : 'Edit coffee', sub)
      + (kind === 'addCoffee' ? `<div style="display:flex;gap:10px;align-items:center">
          <button class="btn ${scanned ? '' : 'primary'}" data-go-scan style="height:46px;flex-shrink:0">${icon.camera}${scanned ? 'Scan again' : 'Scan the bag'}</button>
          <span class="faint" style="font-size:13px">or</span>
          <input class="input" data-link placeholder="Paste a link to the coffee on the roaster's site" value="${esc(draft.link || '')}" style="flex:1;height:46px">
          <button class="btn" data-read-link style="height:46px;flex-shrink:0">Read link</button>
        </div>
        <div style="display:flex;gap:10px;align-items:flex-start">
          <textarea class="input" data-say rows="2" placeholder="Or say it: tap the microphone on the keyboard and read the bag aloud (name, roaster, origin, process, roast date…)" style="flex:1">${esc(draft.said || '')}</textarea>
          <button class="btn" data-read-say style="height:46px;flex-shrink:0">Fill in</button>
        </div>${draft.linkError ? `<div class="warnbox">${esc(draft.linkError)}</div>` : ''}` : '')
      + `<div class="grid3">
        ${field('name', 'Name', 'Guji Hambela')}${field('roaster', 'Roaster', 'Roastery')}${field('roastDate', 'Roast date', '', 'date')}
        ${field('country', 'Country', 'Ethiopia')}${field('region', 'Region', 'Guji')}${field('producer', 'Producer / farm')}
        ${field('processing', 'Process', 'washed, natural…')}${field('variety', 'Variety', 'Heirloom, SL28')}${field('roastLevel', 'Roast level', 'light, medium…')}
        ${field('altitude', 'Altitude (m)', '1900-2100')}${field('weight', 'Bag weight (g)', '250', 'number')}${field('notes', 'Tasting notes', 'peach, jasmine')}
      </div>`
      + `<div class="tagrow"><span class="label">Tag (optional)</span>
        <button class="tchip none${draft.tagId ? '' : ' on'}" data-tag="">No tag</button>
        ${state.coffeeTags.tags.map((t) => `<button class="tchip tg-${t.color}${draft.tagId === t.id ? ' on' : ''}" data-tag="${esc(t.id)}"><span class="otag" style="background:none;padding:0"><i></i>${esc(t.name)}</span></button>`).join('')}
        <button class="tchip new" data-tagnew>+ New tag</button></div>`
      + foot('', kind === 'addCoffee' ? 'Add coffee' : 'Save');
  }

  if (kind === 'tag') {
    const editing = !!opts.tagId;
    html = head(editing ? 'Edit tag' : 'New tag')
      + `<label style="display:flex;flex-direction:column;gap:6px"><span class="label">Name</span><input class="input" data-f="name" maxlength="20" placeholder="Name" value="${esc(draft.name)}" style="height:48px"></label>
      <div style="display:flex;flex-direction:column;gap:8px"><span class="label">Colour</span>
        <div class="swatches">${TAG_COLORS.map((c) => `<button class="swatch tg-${c}${draft.color === c ? ' on' : ''}" data-tcolor="${c}" aria-label="${c}"></button>`).join('')}</div></div>
      <div class="tagrow"><span class="label">Preview</span><span class="otag tg-${draft.color}"><i></i>${esc(draft.name.trim() || 'Name')}</span></div>
      <div class="row">${editing ? `<button class="btn" data-tagdel style="color:var(--coral)">${draft.confirm ? 'Confirm' : 'Delete'}</button>` : '<span></span>'}
        <span style="display:flex;gap:10px"><button class="btn" data-x>Cancel</button><button class="btn primary" data-save>${editing ? 'Save tag' : 'Add tag'}</button></span></div>`;
  }

  if (kind === 'scanCoffee') {
    const n = draft.photos.length;
    const phoneMode = draft.mode === 'phone';
    const slots = `<div style="display:flex;flex-direction:column;gap:10px;justify-content:space-between">
          ${[0, 1, 2].map((i) => draft.photos[i]
            ? `<div style="position:relative;aspect-ratio:4/3;border-radius:12px;overflow:hidden"><img src="${draft.photos[i]}" alt="Photo ${i + 1}" style="width:100%;height:100%;object-fit:cover"><button class="close" data-del="${i}" aria-label="Remove photo ${i + 1}" style="position:absolute;top:6px;right:6px;width:36px;height:36px">${icon.close}</button></div>`
            : `<div style="aspect-ratio:4/3;border-radius:12px;border:1px dashed var(--line-2);display:flex;align-items:center;justify-content:center;color:var(--faint);font-size:13px">Photo ${i + 1}</div>`).join('')}
        </div>`;
    const main = phoneMode
      ? `<div class="subcard scanqr">
          <div class="qrbox" data-qr data-url="${esc(draft.url || '')}">${draft.url ? qrSvg(draft.url) : ''}</div>
          <div class="qrtext">
            <b>Scan with your phone</b>
            ${draft.url === null
              ? '<div class="faint">The tablet has no Wi‑Fi address to share. Connect it to Wi‑Fi, or use the tablet camera.</div>'
              : `<div class="faint">Point your phone's camera at this code, take up to 3 photos of the bag and tap Upload. The phone must be on the same Wi‑Fi as the tablet.</div>
                 <div data-scan-wait style="color:${n ? 'var(--green)' : 'var(--amber)'}">${n ? `Got ${n} photo${n > 1 ? 's' : ''} from the phone` : 'Waiting for photos…'}</div>`}
          </div>
        </div>`
      : `<div class="subcard" style="padding:0;overflow:hidden;position:relative;height:425px;background:#000">
          <video data-cam autoplay playsinline muted style="width:100%;height:100%;object-fit:cover;transform:scaleX(-1)"></video>
          <div data-cam-msg class="faint" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;font-size:14px">Starting the camera…</div>
        </div>`;
    html = head('Scan the bag', phoneMode ? 'Take up to 3 photos with your phone: front, back and the label with the roast date.' : 'Hold the bag up to the front camera. Take up to 3 photos: front, back and the label with the roast date.')
      + `<div style="display:grid;grid-template-columns:minmax(0,1fr) 180px;gap:16px">${main}${slots}</div>
      ${draft.error ? `<div class="warnbox">${esc(draft.error)}</div>` : ''}
      <div class="row">
        <button class="btn" data-manual>Type it in instead</button>
        ${phoneMode ? '' : '<button class="btn" data-mode="phone">Use the phone</button>'}
        <span style="display:flex;gap:10px">
          ${phoneMode
            ? '<button class="btn" data-mode="tablet">Use the tablet camera</button>'
            : `<button class="btn" data-snap ${n >= 3 || draft.busy ? 'disabled style="opacity:.4"' : ''}>${icon.camera}Take photo ${n < 3 ? n + 1 : ''}</button>`}
          <button class="btn primary" data-read ${!n ? 'disabled style="opacity:.5"' : ''}>Read ${n > 1 ? n + ' photos' : 'photo'}</button>
        </span>
      </div>`;
  }

  if (kind === 'aiProgress') {
    const j = draft;
    const secs = Math.round(((j.endedAt || Date.now()) - j.startedAt) / 1000);
    const pct = j.status === 'done' ? 100 : j.status === 'failed' ? j.pct : estimate(j);
    const mark = (st) => st === 'done' ? `<span style="color:var(--green)">${icon.check}</span>`
      : st === 'active' ? '<span class="spin" aria-hidden="true"></span>'
      : st === 'failed' ? `<span style="color:var(--coral)">${icon.close}</span>`
      : '<span style="width:20px;height:20px;border-radius:50%;border:1.5px solid var(--line-2);display:inline-block"></span>';
    html = head(j.kind === 'bag' ? 'Reading the bag' : j.kind === 'link' ? "Reading the roaster's page" : 'Reading what you said',
      j.kind === 'bag' ? `${j.photos.length} photo${j.photos.length > 1 ? 's' : ''} · Gemini reads the label and fills in the coffee`
      : j.kind === 'link' ? esc(j.url) : esc(j.text.length > 110 ? j.text.slice(0, 110) + '…' : j.text))
      + `<div style="display:flex;flex-direction:column;gap:8px">
          <div class="row"><span class="label" data-ai-status>${esc(j.statusText)}</span><span class="mono faint" data-ai-secs>${secs} s</span></div>
          <div style="height:10px;border-radius:5px;background:var(--surface-3);overflow:hidden"><i data-ai-bar style="display:block;height:100%;width:${pct}%;background:${j.status === 'failed' ? 'var(--coral)' : 'var(--cream)'};transition:width .8s ease"></i></div>
        </div>
        <div style="display:flex;flex-direction:column;gap:2px">
          ${j.steps.map((s) => `<div class="srow" style="min-height:52px"><span style="width:24px;display:flex;justify-content:center">${mark(s.state)}</span>
            <div><div class="h" style="color:${s.state === 'pending' ? 'var(--faint)' : 'var(--text)'}">${esc(s.label)}</div>${s.detail ? `<div class="d">${esc(s.detail)}</div>` : ''}</div></div>`).join('')}
        </div>
        ${j.status === 'failed' ? `<div class="warnbox">${esc(j.error)}</div>` : ''}
        <div class="row">
          <span class="faint" style="font-size:12px">${j.model ? 'Model: ' + esc(j.model) : ''}</span>
          <span style="display:flex;gap:10px">
            ${j.status === 'running' ? '<button class="btn" data-ai-back>Cancel</button>' : ''}
            ${j.status === 'failed' ? `<button class="btn" data-ai-back>Back</button><button class="btn primary" data-ai-retry>Try again</button>` : ''}
          </span>
        </div>`;
  }

  if (kind === 'grindDial') {
    // same drum as Dose and Target yield
    const d = +(draft.v - draft.orig).toFixed(1);
    const hint = !opts.shot && state.selectedBeanId && state.nextGrind && state.nextGrind[state.selectedBeanId];
    const chip = (label, val, color) => `<button class="pill" data-set-v="${val}" style="height:44px;${color ? `color:${color};border-color:${color}` : ''}${Math.abs(draft.v - val) < 0.05 ? ';background:var(--cream);color:var(--ink);border-color:var(--cream)' : ''}">${label}</button>`;
    const chips = (d !== 0 ? chip(`Back to ${fmt(draft.orig)}`, draft.orig) : '') + (hint != null && Math.abs(hint - draft.orig) >= 0.05 ? chip(`Dial-in hint ${fmt(hint)}`, hint, 'var(--green)') : '');
    html = `<div style="display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:28px;height:560px">
        <div style="display:flex;flex-direction:column;gap:18px;min-width:0">
          <div><h2>Grind</h2><div class="faint" style="font-size:13px;margin-top:4px">Slide the drum up or down. Each mark is 0.1. Up is coarser, down is finer.</div></div>
          <div style="display:flex;align-items:baseline;gap:10px"><span class="mono" data-dv style="font-size:96px;font-weight:500;line-height:1">${fmt(draft.v)}</span></div>
          <div data-dd style="font-size:15px;color:${d === 0 ? 'var(--muted)' : 'var(--amber)'}">${d === 0 ? 'Unchanged' : `Was ${fmt(draft.orig)} · ${d > 0 ? '+' : ''}${d.toFixed(1)} ${d > 0 ? 'coarser' : 'finer'}`}</div>
          <div style="display:flex;gap:10px"><button class="btn" data-nudge-d="-0.1">− 0.1 finer</button><button class="btn" data-nudge-d="0.1">+ 0.1 coarser</button></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">${chips}</div>
          ${state.selectedBeanId || opts.shot ? `<div style="display:flex;align-items:center;gap:14px"><span class="label" style="min-width:90px">Grinder speed</span><button class="sbtn" data-rpm="-50" aria-label="Slower">−</button><span class="mono" data-rpmv style="font-size:36px;min-width:150px;text-align:center">${draft.rpm == null ? '–' : draft.rpm} <small style="font-size:15px">rpm</small></span><button class="sbtn" data-rpm="50" aria-label="Faster">+</button></div>` : ''}
          <div style="margin-top:auto;display:flex;gap:10px"><button class="btn primary" data-dial-done style="padding:0 34px">Done</button><button class="btn" data-x>Cancel</button></div>
        </div>
        <div style="position:relative">
          <div data-dial style="position:absolute;inset:0;border-radius:20px;overflow:hidden;touch-action:none;cursor:grab;background:linear-gradient(180deg,#171413 0%,#221E1B 18%,#2E2825 50%,#221E1B 82%,#171413 100%);box-shadow:inset 1px 0 0 #3A332F,inset -1px 0 0 #151211"></div>
          <div style="position:absolute;left:-6px;right:-6px;top:50%;height:52px;margin-top:-26px;border-top:2px solid var(--cream);border-bottom:2px solid var(--cream);background:rgba(242,232,220,.06);border-radius:4px;pointer-events:none"></div>
          <div style="position:absolute;left:-18px;top:50%;margin-top:-10px;border-top:10px solid transparent;border-bottom:10px solid transparent;border-left:13px solid var(--cream);pointer-events:none"></div>
        </div>
      </div>`;
  }

  if (kind === 'doseDrum' || kind === 'yieldDrum') {
    const y = kind === 'yieldDrum';
    const ctx = opts.shot ? ((opts.shot.workflow && opts.shot.workflow.context) || {}) : (state.workflow && state.workflow.context) || {};
    const dose = ctx.targetDoseWeight || 18;
    const prof = state.yieldFromProfile;
    const info = y
      ? (!prof ? `Ratio 1:${(draft.v / dose).toFixed(2)}` : Math.abs(draft.v - prof) < 0.05 ? 'From the profile · the shot stops here' : `Changed · profile says ${fmt(prof)} g · ratio 1:${(draft.v / dose).toFixed(2)}`)
      : opts.shot ? (Math.abs(draft.v - draft.orig) < 0.05 ? 'Unchanged' : `Was ${fmt(draft.orig)} g`) : (state.scale.connected ? `Scale reads ${fmt(state.scale.weight)} g` : 'Scale not connected');
    const chip = (label, val, color) => `<button class="pill" data-set-v="${val}" style="height:44px;${color ? `color:${color};border-color:${color}` : ''}${Math.abs(draft.v - val) < 0.05 ? ';background:var(--cream);color:var(--ink);border-color:var(--cream)' : ''}">${label}</button>`;
    const chips = y
      ? [2, 2.5, 3].map((r) => chip('1:' + r, Math.round(dose * r * 10) / 10)).join('') + (prof ? chip('Profile ' + fmt(prof), prof, 'var(--amber)') : '')
      : (!opts.shot && state.scale.connected && state.scale.weight > 1 ? chip('Use scale · ' + fmt(state.scale.weight) + ' g', Math.round(state.scale.weight * 10) / 10, 'var(--green)') : '') + chip('18.0', 18) + chip('20.0', 20);
    html = `<div style="display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:28px;height:560px">
        <div style="display:flex;flex-direction:column;gap:18px;min-width:0">
          <div><h2>${y ? 'Target yield' : 'Dose'}</h2><div class="faint" style="font-size:13px;margin-top:4px">Slide the drum up or down. Each mark is 0.1 g.</div></div>
          <div style="display:flex;align-items:baseline;gap:10px"><span class="mono" data-dv style="font-size:96px;font-weight:500;line-height:1">${fmt(draft.v)}</span><span class="faint" style="font-size:22px">g</span></div>
          <div data-dd style="font-size:15px;color:${y && prof && Math.abs(draft.v - prof) >= 0.05 ? 'var(--amber)' : 'var(--muted)'}">${info}</div>
          <div style="display:flex;gap:10px"><button class="btn" data-nudge-d="-0.1">− 0.1 g</button><button class="btn" data-nudge-d="0.1">+ 0.1 g</button></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">${chips}</div>
          <div style="margin-top:auto;display:flex;gap:10px"><button class="btn primary" data-dial-done style="padding:0 34px">Done</button><button class="btn" data-x>Cancel</button></div>
        </div>
        <div style="position:relative">
          <div data-dial style="position:absolute;inset:0;border-radius:20px;overflow:hidden;touch-action:none;cursor:grab;background:linear-gradient(180deg,#171413 0%,#221E1B 18%,#2E2825 50%,#221E1B 82%,#171413 100%);box-shadow:inset 1px 0 0 #3A332F,inset -1px 0 0 #151211"></div>
          <div style="position:absolute;left:-6px;right:-6px;top:50%;height:52px;margin-top:-26px;border-top:2px solid var(--cream);border-bottom:2px solid var(--cream);background:rgba(242,232,220,.06);border-radius:4px;pointer-events:none"></div>
          <div style="position:absolute;left:-18px;top:50%;margin-top:-10px;border-top:10px solid transparent;border-bottom:10px solid transparent;border-left:13px solid var(--cream);pointer-events:none"></div>
        </div>
      </div>`;
  }

  if (kind === 'visLogin') {
    html = head('Visualizer account', 'Your visualizer.coffee login. It is checked with Visualizer, then kept by Decaid on the machine (the password is stored encrypted).')
      + `<label style="display:flex;flex-direction:column;gap:6px"><span class="label">Email or username</span><input class="input" data-vu autocomplete="username" value="${esc(draft.user)}"></label>
         <label style="display:flex;flex-direction:column;gap:6px"><span class="label">Password</span><input class="input" type="password" data-vp autocomplete="current-password" placeholder="${visCfg.s && visCfg.s.Password && visCfg.s.Password.isSet ? 'Saved · type to replace' : ''}"></label>
         ${draft.error ? `<div style="color:var(--coral);font-size:13px">${esc(draft.error)}</div>` : ''}
         <div class="row"><a class="faint" style="font-size:12px">No account? Sign up free at visualizer.coffee</a>
           <span style="display:flex;gap:10px"><button class="btn" data-go="settings">Back</button><button class="btn primary" data-vis-save ${draft.checking ? 'disabled' : ''}>${draft.checking ? '<span class="spin"></span> Checking…' : 'Check and save'}</button></span></div>`;
  }

  if (kind === 'maintStart') {
    const it = ITEMS.find((x) => x.key === opts.key) || ITEMS[0];
    html = head(`Start ${it.name.toLowerCase()}?`, it.how)
      + `<div class="card" style="padding:14px 16px;font-size:14px;line-height:1.5">
          ${it.key === 'descale' ? '1. Empty the tank and fill it with descaling solution.<br>2. Put a large jug under the group head and the steam wand.<br>3. Tap Start. The machine runs the descale program by itself.<br>4. Afterwards empty, rinse and refill the tank with fresh water and flush.' : '1. Put the blind basket in the portafilter with a little cleaner.<br>2. Lock it into the group head.<br>3. Tap Start. The machine runs its cleaning cycle.<br>4. Afterwards rinse the basket and run a flush.'}
        </div>
        <div class="faint" style="font-size:12px">The reminder resets when the cycle finishes. If the machine doesn't start, start it from the group head or Decent's own menu, then tap Done.</div>
        <div class="row"><button class="btn" data-go="settings">Back</button><button class="btn primary" data-mstart="${it.key}">Start ${it.name.toLowerCase()}</button></div>`;
  }

  if (kind === 'transport') {
    html = head('Prepare for transport?', 'The machine pushes the water out of its boilers and pipes with air, so nothing freezes, leaks or grows inside while it is moved or stored.')
      + `<div class="card" style="padding:14px 16px;font-size:14px;line-height:1.5">
          1. Let the machine cool down if it was just used.<br>2. Take out the water tank and empty the drip tray.<br>3. Put a jug or a towel under the group head and the steam wand. Water will come out.<br>4. Tap Start and keep the machine switched on until it says it is done.<br>5. Then switch it off and pack it.
        </div>
        <div class="faint" style="font-size:12px;line-height:1.5">Afterwards the machine is empty. Next time you use it, fill the tank and switch it on: it refills itself and needs to heat up again before the first shot. If the machine doesn't start, use Decent's own transport option.</div>
        <div class="row"><button class="btn" data-go="settings">Back</button><button class="btn primary" data-tstart>Start transport purge</button></div>`;
  }

  if (kind === 'shareShot') {
    const c = (draft.shot && draft.shot.workflow && draft.shot.workflow.context) || {};
    const p = draft.shot && draft.shot.workflow && draft.shot.workflow.profile;
    html = head('Share this profile', esc([p && p.title, c.coffeeName].filter(Boolean).join(' · ')))
      + (draft.code
        ? `<div class="sharecode mono">${draft.code.split('').map((ch) => `<span>${esc(ch)}</span>`).join('')}</div>
           <div style="text-align:center;font-size:15px;line-height:1.5">Take a picture and send it to a friend.<br><span class="faint">They enter it in Sweetspot (Profiles → New profile → From a code), DYE or Visualizer. It works for about 1–2 hours.</span></div>`
        : draft.error
          ? `<div style="color:var(--coral);font-size:15px">${esc(draft.error)}</div>
             ${draft.manual ? `<div class="card" style="padding:14px 16px;font-size:14px;line-height:1.6">Install it once from Decaid's own screen: <b>Settings → Plugins → Install from GitHub release</b><br>Repository <span class="mono">${PLUGIN_SOURCE.repo}</span> · file <span class="mono">${PLUGIN_SOURCE.assetName}</span><br>Then tap Share again.</div>` : ''}`
          : `<div style="display:flex;align-items:center;gap:12px;padding:30px 0;justify-content:center;font-size:16px"><span class="spin"></span>${esc(draft.msg)}</div>`)
      + `<div class="row"><span></span><span style="display:flex;gap:10px">${draft.error ? '<button class="btn" data-share-retry>Try again</button>' : ''}<button class="btn primary" data-x>Done</button></span></div>`;
  }

  if (kind === 'newProfile') {
    html = head('New profile', 'Pick an editor, or bring in a profile someone shared with you.')
      + `<div class="npgrid">
          <button class="npcard" data-np-quick><b>Quick</b><span class="faint">Three simple phases: preinfuse, hold, decline. The quickest way to a good shot.</span><span class="go-arrow">›</span></button>
          <button class="npcard" data-np-scratch><b>Steps</b><span class="faint">Full control: any number of steps, each with its own target, limit and exit.</span><span class="go-arrow">›</span></button>
          <div class="npcard"><b>From a code</b><span class="faint">The 4-letter share code from Sweetspot, DYE or Visualizer.</span>
            <div style="display:flex;gap:10px;margin-top:6px"><input class="input mono" data-np-code maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="ABCD" value="${esc(draft.code)}" style="font-size:28px;letter-spacing:.3em;text-transform:uppercase;height:58px;width:180px;text-align:center">
              <button class="btn primary" data-np-import ${draft.busy || draft.code.trim().length !== 4 ? 'disabled' : ''} style="height:58px;padding:0 24px">${draft.busy ? '<span class="spin"></span> Importing…' : 'Import'}</button></div>
            ${draft.error ? `<div style="color:var(--coral);font-size:13px">${esc(draft.error)}</div>` : ''}
            ${draft.needsVis ? '<button class="btn" data-np-vis style="align-self:flex-start">Open Visualizer settings</button>' : ''}
          </div></div>`;
  }

  if (kind === 'geminiTest') {
    const rows = [['reach', 'The tablet can reach Google'], ['key', 'Google accepts the key'], ['model', 'A Gemini model answers']];
    const r = draft.results;
    html = head('Test Gemini', 'Checks the connection, the key and the model, one at a time.')
      + `<div>${rows.map(([id, label]) => {
          const x = r[id];
          const mark = !x ? (draft.done ? '<span style="width:20px;height:20px;border-radius:50%;border:1.5px solid var(--line-2);display:inline-block"></span>' : '<span class="spin" aria-hidden="true"></span>')
            : x.ok ? `<span style="color:var(--green)">${icon.check}</span>` : `<span style="color:var(--coral)">${icon.close}</span>`;
          return `<div class="srow"><span style="width:24px;display:flex;justify-content:center">${mark}</span><div><div class="h">${label}</div>${x ? `<div class="d" style="color:${x.ok ? 'var(--muted)' : '#ffc2a8'}">${esc(x.text)}</div>` : ''}</div></div>`;
        }).join('')}</div>
      ${draft.done ? `<div class="faint" style="font-size:13px;line-height:1.5">${Object.values(r).every((x) => x.ok) && Object.keys(r).length === 3
        ? 'Everything works. If reading a bag is still slow, try one or two photos.'
        : 'If the key was rejected, create a new one at aistudio.google.com (Get API key) and make sure it has no app or website restrictions. If Google could not be reached, check the tablet\'s Wi-Fi.'}</div>` : ''}
      <div class="row"><span></span><span style="display:flex;gap:10px"><button class="btn" data-go="settings">Back</button>${draft.done ? '<button class="btn primary" data-go="geminiTest">Test again</button>' : ''}</span></div>`;
  }

  if (kind === 'geminiKey') {
    html = head('Gemini API key', 'Used only to read coffee bags from photos. It stays on this tablet and goes only to Google.')
      + `<label style="display:flex;flex-direction:column;gap:6px"><span class="label">Key ${geminiKey.get() ? '· current ' + esc(geminiKey.masked()) : ''}</span>
          <input class="input" type="password" autocomplete="off" data-f="key" placeholder="Paste your key"></label>
        <div class="faint" style="font-size:13px;line-height:1.5">Create a key at aistudio.google.com → Get API key. Each scan sends the photos to Google's Gemini API, which may cost a little depending on your plan.</div>
        <div class="row">${geminiKey.get() ? '<button class="btn" data-key-remove>Remove key</button>' : '<span></span>'}
          <span style="display:flex;gap:10px"><button class="btn" data-x>Cancel</button><button class="btn primary" data-key-save>Save key</button></span></div>`;
  }

  if (kind === 'pickProfile') {
    const slot = opts.slot;
    const title = slot == null ? 'All profiles' : `Favorite slot ${slot + 1}`;
    const q = draft.q.trim().toLowerCase();
    const list = state.profiles.filter((p) => !q || `${p.profile.title} ${p.profile.author || ''}`.toLowerCase().includes(q));
    html = head(title, slot == null ? 'Tap a profile to use it for this shot.' : 'Pick the profile for this slot. It is also used for this shot.')
      + `<label class="row" style="padding:0 14px;height:48px;border-radius:12px;justify-content:flex-start;gap:10px;color:var(--muted);background:#151211;border:1px solid var(--line-2)">
          ${icon.search}<input data-q placeholder="Search ${state.profiles.length} profiles" aria-label="Search profiles" value="${esc(draft.q)}" style="flex:1;border:0;background:transparent;outline:none;color:var(--text);font-size:15px;height:44px"></label>
      <div class="list">${list.map((p) => `<button data-pick="${esc(p.id)}" class="${p.id === state.selectedProfileId ? 'on' : ''}"><span>${esc(p.profile.title)}</span><span class="faint" style="font-size:12px">${esc(p.profile.author || '')}</span></button>`).join('')
        || `<div class="empty">${q ? 'No profile matches your search.' : 'No profiles found on the machine.'}</div>`}</div>
      ${slot != null && slot < state.quickProfiles.length ? '<div class="row"><button class="btn" data-clear>Remove from favorites</button><button class="btn" data-x>Cancel</button></div>' : ''}`;
  }

  if (kind === 'settings') {
    const row = (h, d, control) => `<div class="srow"><div><div class="h">${h}</div><div class="d">${d}</div></div>${control}</div>`;
    const num = (key, v, unit) => `<span style="display:flex;align-items:center;gap:8px"><button class="sbtn sm" data-pref="${key}" data-dir="-1" aria-label="Decrease">−</button><span class="mono" style="min-width:84px;text-align:center">${v}${unit}</span><button class="sbtn sm" data-pref="${key}" data-dir="1" aria-label="Increase">+</button></span>`;
    const tog = (key) => `<button class="toggle ${prefs[key] ? 'on' : ''}" data-tog="${key}" aria-label="${key}"></button>`;
    const group = (t) => `\u0001${t}\u0002`;
    const seg = (key, opts) => `<span class="seg">${opts.map(([v, n]) => `<button class="${prefs[key] === v ? 'on' : ''}" data-seg="${key}" data-v="${v}">${n}</button>`).join('')}</span>`;
    const sub = (t) => `<div class="sgroup">${t}</div>`;
    const tab = settingsTab;
    let body = '';
    if (tab === 'machine') {
      const m = machineCfg;
      if (m.loading && !m.p) body = '<div class="faint" style="padding:24px 0">Loading machine settings…</div>';
      else if (m.error && !m.p) body = `<div style="padding:16px 0;color:var(--coral)">Could not load machine settings: ${esc(m.error)} <button class="btn" data-mreload style="margin-left:10px">Try again</button></div>`;
      else {
        const p = m.p, on = p.userPresenceEnabled && p.sleepTimeoutMinutes > 0;
        const awake = p.keepAwakeUntil && new Date(p.keepAwakeUntil) > new Date() ? ` · staying awake until ${new Date(p.keepAwakeUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';
        const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
        const sched = (x) => {
          const days = x.daysOfWeek || [];
          const hrs = x.keepAwakeFor ? x.keepAwakeFor / 60 : 0;
          return `<div class="sched ${x.enabled ? '' : 'off'}">
            <span style="display:flex;align-items:center;gap:6px"><button class="sbtn sm" data-st="${x.id}" data-d="-15" aria-label="Earlier">−</button><span class="mono" style="font-size:22px;min-width:76px;text-align:center">${esc(x.time)}</span><button class="sbtn sm" data-st="${x.id}" data-d="15" aria-label="Later">+</button></span>
            <span style="display:flex;gap:4px">${DAYS.map((n, i) => `<button class="day ${!days.length || days.includes(i + 1) ? 'on' : ''}" data-sday="${x.id}" data-v="${i + 1}">${n}</button>`).join('')}</span>
            <span style="display:flex;align-items:center;gap:6px"><span class="faint" style="font-size:12px">warm for</span><button class="sbtn sm" data-sk="${x.id}" data-d="-30" aria-label="Shorter">−</button><span class="mono" style="min-width:52px;text-align:center">${hrs ? fx(hrs) + ' h' : 'wake'}</span><button class="sbtn sm" data-sk="${x.id}" data-d="30" aria-label="Longer">+</button></span>
            <span style="display:flex;align-items:center;gap:8px;margin-left:auto"><button class="toggle ${x.enabled ? 'on' : ''}" data-sen="${x.id}" aria-label="Schedule on or off"></button><button class="close" data-sdel="${x.id}" aria-label="Delete schedule">${icon.close}</button></span>
          </div>`;
        };
        const mrow = (it) => {
          const p = progress(it.key), pct = Math.min(100, p.pct * 100);
          return `<div class="mrow ${p.due ? 'due' : ''}">
            <div style="min-width:0"><div class="h">${it.name}${p.due ? ' <span class="duechip">due</span>' : ''}</div>
              <div class="d">${fmtUsed(p)}${p.last ? ' · last done ' + new Date(p.last).toLocaleDateString() : ''}</div>
              <div class="mbar"><i style="width:${pct}%"></i></div></div>
            <span style="display:flex;align-items:center;gap:6px"><span class="faint" style="font-size:12px">every</span>
              <button class="sbtn sm" data-mev="${it.key}" data-d="-1" aria-label="Less often">−</button>
              <span class="mono" style="min-width:44px;text-align:center">${p.every}</span>
              <button class="sbtn sm" data-mev="${it.key}" data-d="1" aria-label="More often">+</button>
              <button class="pill" data-munit="${it.key}" style="height:36px;min-width:72px">${p.unit === 'shots' ? 'shots' : 'litres'}</button></span>
            <span style="display:flex;gap:8px">${it.start ? `<button class="btn" data-mk="${it.key}">Start</button>` : ''}<button class="btn" data-mdone="${it.key}">Done</button></span>
          </div>`;
        };
        const cal = m.cal, sw = m.s && m.s.weightFlowMultiplier;
        body = group('MAINTENANCE')
          + `<div class="faint" style="font-size:12px;margin:-4px 0 4px">Counted from every shot and the water the machine pumps. A reminder shows on the Coffee screen when one is due.</div>`
          + ITEMS.map(mrow).join('')
          + row('Prepare for transport', 'Pushes the water out of the machine with air (air purge), so it can be moved or shipped without water inside', '<button class="btn" data-transport>Start</button>')
          + group('CALIBRATION')
          + (sw != null ? dripRow(row, sw) : '')
          + (cal && cal.flowMultiplier != null ? row('Flow calibration', 'If a shot weighs more than the machine says it poured, raise this; if less, lower it. 1.00 is factory.', `<span style="display:flex;align-items:center;gap:8px"><button class="sbtn sm" data-fc="-0.01" aria-label="Lower">−</button><span class="mono" style="min-width:64px;text-align:center">${(+cal.flowMultiplier).toFixed(2)}</span><button class="sbtn sm" data-fc="0.01" aria-label="Higher">+</button></span>`) : '')
          + row('Tank level correction', `Machine reads ${state.tank.mm != null ? fx(state.tank.mm) + ' mm' : '–'} → ${state.tank.ml != null ? state.tank.ml + ' ml' : '–'}`, num('tankOffsetMm', prefs.tankOffsetMm, ' mm'))
          + (state.tank.refillMm != null ? row('Refill at', 'The machine asks for water below this level · saved on the machine', `<span style="display:flex;align-items:center;gap:8px"><button class="sbtn sm" data-refill="-1" aria-label="Lower">−</button><span class="mono" style="min-width:84px;text-align:center">${Math.round(state.tank.refillMm)} mm</span><button class="sbtn sm" data-refill="1" aria-label="Higher">+</button></span>`) : '')
          + group('SLEEP')
          + row('Sleep when idle', on ? `Goes to sleep after ${p.sleepTimeoutMinutes} min with no use${awake}` : 'Off · the machine stays warm until you tap Sleep', `<button class="toggle ${on ? 'on' : ''}" data-msleep aria-label="Sleep when idle"></button>`)
          + (on ? row('Idle time before sleep', 'Any touch on this screen or use of the machine restarts it', `<span style="display:flex;align-items:center;gap:8px"><button class="sbtn sm" data-mto="-1" aria-label="Shorter">−</button><span class="mono" style="min-width:84px;text-align:center">${p.sleepTimeoutMinutes} min</span><button class="sbtn sm" data-mto="1" aria-label="Longer">+</button></span>`) : '')
          + sub('WAKE UP AND KEEP WARM')
          + `<div class="faint" style="font-size:12px;margin:-4px 0 4px">The machine wakes at this time on the marked days and won't auto-sleep for the hours you set, so it's hot when you get to it.</div>`
          + (p.schedules.length ? p.schedules.map(sched).join('') : '<div class="faint" style="font-size:13px;padding:8px 0">No schedules yet.</div>')
          + `<div><button class="btn" data-sadd>+ Add a schedule</button></div>`
          + (m.s && m.s.chargingMode ? (() => {
            const cs = m.s.chargingState || {}, mode = m.s.chargingMode, on = mode !== 'disabled';
            const MODES = [['longevity', 'Longevity', '45–55%'], ['balanced', 'Balanced', '40–80%'], ['highAvailability', 'Always ready', '80–95%']];
            const cur = MODES.find((x) => x[0] === mode);
            return group('TABLET BATTERY')
              + row('Smart charging', (on ? `Keeps the tablet between ${cur ? cur[2] : ''}, best for a tablet that's always plugged in` : 'Off · the tablet charges to 100%') + (cs.batteryPercent != null ? ` · now ${cs.batteryPercent}%${cs.usbChargerOn ? ', charging' : ''}` : ''), `<button class="toggle ${on ? 'on' : ''}" data-charge="${on ? 'disabled' : 'longevity'}" aria-label="Smart charging"></button>`)
              + (on ? `<div style="display:flex;gap:8px;padding:4px 0 10px">${MODES.map(([k, n, r]) => `<button class="pill ${k === mode ? 'on' : ''}" data-charge="${k}" style="height:44px">${n} · ${r}${k === 'longevity' ? ' (recommended)' : ''}</button>`).join('')}</div>` : '');
          })() : '')
          + group('SCALE')
          + (() => {
            const list = scales.list;
            const line = (d) => {
              const on = d.state === 'connected', busy = scales.busy === d.id;
              return `<div class="srow"><div><div class="h">${esc(d.name || d.id)}${on ? ' <span style="color:var(--green);font-size:12px">● connected</span>' : ''}</div>
                <div class="d">${on ? (scales.battery != null ? `Battery ${scales.battery}%` : 'Connected') : d.state === 'discovered' ? 'Found nearby' : 'Used before'}</div></div>
                <span style="display:flex;gap:8px">${busy ? '<span class="spin"></span>' : on ? `<button class="btn" data-sc-off="${esc(d.id)}">Disconnect</button>` : `<button class="btn primary" data-sc-on="${esc(d.id)}">Connect</button>`}
                <button class="close" data-sc-forget="${esc(d.id)}" aria-label="Remove ${esc(d.name || '')}">${icon.close}</button></span></div>`;
            };
            return (list.length ? list.map(line).join('') : '<div class="faint" style="font-size:13px;padding:8px 0">No scales yet. Turn your scale on and tap Search.</div>')
              + `<div style="display:flex;gap:10px;align-items:center;padding:6px 0"><button class="btn" data-sc-search ${scales.searching ? 'disabled' : ''}>${scales.searching ? '<span class="spin"></span> Searching…' : 'Search for scales'}</button><span class="faint" style="font-size:12px">One scale is connected at a time.</span></div>`
              + row('Switch scales automatically', `When the battery drops to ${prefs.scaleLowBattery}% or the scale drops out, connect another scale used before. Never during a shot.`, tog('autoSwitchScale'))
              + (prefs.autoSwitchScale ? row('Switch at battery', 'Battery level that counts as low', num('scaleLowBattery', prefs.scaleLowBattery, '%')) : '')
              + (scales.error ? `<div style="color:var(--coral);font-size:13px">${esc(scales.error)}</div>` : '');
          })()
          + group('STEAM')
          + (() => {
            const heaterOn = ((state.workflow || {}).steamSettings || {}).targetTemperature !== 0;
            return row('Steam heater', heaterOn ? 'On · steam is ready when you want it' : 'Off · the heater stays cold and the Steam button is disabled · saved on the machine', `<button class="toggle ${heaterOn ? 'on' : ''}" data-steamheater aria-label="Steam heater"></button>`);
          })()
          + group('FIRMWARE')
          + row('Machine firmware', fw.text || 'Look for a newer version of the DE1 firmware. Sweetspot can only check: install it from Decaid.', `<button class="btn" data-fwcheck ${fw.busy ? 'disabled' : ''}>${fw.busy ? 'Checking…' : 'Check now'}</button>`)
          + (m.error ? `<div style="color:var(--coral);font-size:13px">${esc(m.error)}</div>` : '');
      }
    } else {
      body = group('BREWING')
        + row('Minimum group temperature', 'Continue to brew stays locked below this', num('minGroupTemp', fx(tv(prefs.minGroupTemp), 0), '°'))
        + row('Minimum water in tank', 'Continue to brew stays locked below this', num('minTankMl', prefs.minTankMl, ' ml'))
        + row('Require a connected scale', 'Continue to brew stays locked without one', tog('requireScale'))
        + row('Default preinfusion goal', 'Time until the first 0.5 g is in the cup. A goal set on a profile wins.', num('preinfusionGoal', prefs.preinfusionGoal, ' s'))
        + row('Milk estimate correction', 'Share of steam heat that reaches the milk', num('steamEfficiency', Math.round(prefs.steamEfficiency * 100), '%'))
        + row('Show coffee left in the bag', 'Takes each shot\'s dose off the bag weight set for the coffee', tog('showBagLeft'))
        + (prefs.showBagLeft ? row('Running low at', 'The number turns yellow below this', num('bagLowG', prefs.bagLowG, ' g')) : '')
        + row('Skip the Taste screen', 'After every shot, save it without a rating and go straight to the next one. With Visualizer auto upload on, it still uploads.', tog('skipTaste'))
        + row('Auto-save the Taste screen', 'Saves the shot without a rating when you tap nothing for a while', tog('autoSaveTaste'))
        + (prefs.autoSaveTaste ? row('Auto-save after', 'Any tap on the Taste screen starts the count again', num('autoSaveSecs', prefs.autoSaveSecs, ' s')) : '')
        + group('DISPLAY')
        + row('Temperature unit', 'How temperatures are shown in the app. The machine always uses °C.', seg('tempUnit', [['C', '°C'], ['F', '°F']]))
        + row('Screen saver', 'What the tablet shows while the machine sleeps. Off turns the screen off.', seg('saver', [['off', 'Off'], ['clock', 'Clock'], ['paintings', 'Paintings']]))
        + (prefs.saver === 'paintings' && (knownThemes() || []).length > 1 ? row('Paintings', 'Which set of paintings. They change every minute.', seg('saverTheme', THEMES.filter((t) => knownThemes().includes(t.key)).map((t) => [t.key, t.name]))) : '')
        + (prefs.saver === 'paintings' ? row('Show the time on paintings', 'A small clock in the corner', tog('saverClock')) : '')
        + group('COFFEE READING')
        + row('Gemini API key', geminiKey.get() ? `Set (${esc(geminiKey.masked())}) · used to read coffee bags, links and voice` : 'Not set · needed to read coffee bags, links and voice',
          `<span style="display:flex;gap:8px">${geminiKey.get() ? '<button class="btn" data-go="geminiTest">Test</button>' : ''}<button class="btn" data-go="geminiKey">${geminiKey.get() ? 'Change' : 'Add key'}</button></span>`)
        + group('VISUALIZER')
        + (() => {
          const v = visCfg, st = v.s || {};
          if (v.loaded == null) return `<div class="faint" style="font-size:13px;padding:10px 0">${v.loading ? 'Loading…' : esc(v.error || 'Not available')}</div>`;
          const signed = !!(st.Username && st.Password && st.Password.isSet);
          return row('Upload to Visualizer', v.loaded ? (signed ? 'On · shots go to visualizer.coffee' : 'On · sign in to start uploading') : 'Off · shots stay on the machine only', `<button class="toggle ${v.loaded ? 'on' : ''}" data-vis-on aria-label="Upload to Visualizer"></button>`)
            + (v.loaded ? row('Account', signed ? `Signed in as ${esc(st.Username)}` : 'Not signed in', `<button class="btn" data-go="visLogin">${signed ? 'Change' : 'Sign in'}</button>`)
              + row('Upload shots automatically', 'Every shot uploads when it ends', `<button class="toggle ${st.AutoUpload !== false ? 'on' : ''}" data-vis-tog="AutoUpload" aria-label="Upload automatically"></button>`)
              + row('Skip short shots', 'Shots shorter than this are not uploaded', `<span style="display:flex;align-items:center;gap:8px"><button class="sbtn sm" data-vis-len="-1" aria-label="Shorter">−</button><span class="mono" style="min-width:64px;text-align:center">${st.LengthThreshold != null ? st.LengthThreshold : 5} s</span><button class="sbtn sm" data-vis-len="1" aria-label="Longer">+</button></span>`)
              + row('Sync edits back', 'Notes, ratings and TDS you edit on Visualizer come back to your shots', `<button class="toggle ${st.BackSync ? 'on' : ''}" data-vis-tog="BackSync" aria-label="Sync edits back"></button>`) : '')
            + (v.error ? `<div style="color:var(--coral);font-size:13px">${esc(v.error)}</div>` : '');
        })()
        + group('UPDATES')
        + row('Update automatically', 'Installs new versions when the machine is idle on the Coffee screen', tog('autoUpdate'))
        + row(`Version ${update.current ? 'v' + update.current : ''}`, versionLine(), updateAvailable()
          ? `<button class="btn primary" data-install>Install v${esc(update.latest)}</button>`
          : `<button class="btn" data-check ${update.checking ? 'disabled' : ''}>${update.checking ? 'Checking…' : 'Check now'}</button>`);
    }
    // split the body into its sections, one tab each
    const secs = [];
    const lead = body.split('\u0001');
    const intro = lead.shift();
    for (const part of lead) { const [t, h] = part.split('\u0002'); secs.push([t, h]); }
    if (!secs.find(([t]) => t === settingsSec[tab]) && secs.length) settingsSec[tab] = secs[0][0];
    const cur = secs.find(([t]) => t === settingsSec[tab]);
    const MODE_ICON = {
      machine: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
      app: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18h2"/></svg>',
    };
    html = `<div class="spage">
      <div class="stop">
        <div class="ptop">${backButton('data-x')}<div><h1>Settings</h1><div class="faint" style="font-size:14px;margin-top:2px">${tab === 'machine' ? 'Machine · saved on the machine' : 'App · saved on this tablet'}</div></div></div>
        <nav class="steps icons two" aria-label="Machine or app settings">${[['machine', 'Machine'], ['app', 'App']].map(([k, n]) => `<span class="${tab === k ? 'on' : ''}" data-tab="${k}" title="${n}" aria-label="${n} settings">${MODE_ICON[k]}</span>`).join('')}</nav>
      </div>
      <div class="sbody">
        <nav class="snav">${secs.map(([t]) => `<button class="${cur && cur[0] === t ? 'on' : ''}" data-sec="${esc(t)}"><span class="t">${SEC_NAMES[t] || t}</span><span class="d">${SEC_DESC[t] || ''}</span></button>`).join('')}
          ${tab === 'app' ? `<span class="faint" style="font-size:12px;margin-top:auto;padding:0 16px">github.com/${REPO}</span>` : ''}</nav>
        <div class="scontent">${intro}${cur ? cur[1] : ''}</div>
      </div>
    </div>`;
  }

  const sc = el.querySelector('.scontent'), keep = sc && kind === 'settings' ? sc.scrollTop : 0;
  el.innerHTML = html;
  if (keep) el.querySelector('.scontent').scrollTop = keep;
  bindSheet(el);
  if (kind === 'scanCoffee') { if (draft.mode === 'tablet') attachCamera(el); else startScanPoll(); }
  if (kind === 'grindDial' || kind === 'doseDrum' || kind === 'yieldDrum') mountDial(el, kind);
  if (kind === 'shareShot' && !draft.started) runShare();
  if (kind === 'geminiTest' && !draft.started) {
    const d = draft;
    d.started = true;
    testKey((res) => { d.results[res.id] = res; if (draft === d) renderSheet(); })
      .finally(() => { d.done = true; if (draft === d) renderSheet(); });
  }
}

// ---------------- grind dial / dose & yield drums ----------------
function mountDial(el, kind) {
  const host = el.querySelector('[data-dial]');
  const ctx = (state.workflow && state.workflow.context) || {};
  const dose = ctx.targetDoseWeight || 18;
  const hint = state.selectedBeanId && state.nextGrind && state.nextGrind[state.selectedBeanId];
  const drumOpts = kind === 'grindDial'
    ? { ppu: 64, min: -10, marker: hint != null ? { value: hint, text: 'hint', color: '#3DDC97' } : { value: draft.orig, text: 'before', color: '#F5A524' } }
    : kind === 'yieldDrum'
    ? { ppu: 46, tag: (n) => '1:' + (n / dose).toFixed(1), marker: state.yieldFromProfile ? { value: state.yieldFromProfile, text: 'profile', color: '#F5A524' } : null }
    : { ppu: 64, marker: state.scale.connected && state.scale.weight > 1 ? { value: Math.round(state.scale.weight * 10) / 10, text: 'scale', color: '#3DDC97' } : null };
  const draw = () => drawDrum(host, draft.v, drumOpts);
  draw();
  let from = draft.v, lastTenth = Math.round(draft.v * 10);
  dragSurface(host, {
    axis: 'y',
    onStart: () => { from = draft.v; },
    onDelta: (px) => {
      // drag right / down → higher numbers come under the pointer, like turning the dial
      const ppu = drumOpts.ppu;
      draft.v = Math.max(kind === 'grindDial' ? -10 : 0, from + px / ppu);
      const tenth = Math.round(draft.v * 10);
      if (tenth !== lastTenth) { lastTenth = tenth; if (navigator.vibrate) navigator.vibrate(4); }
      draw();
      const shown = Math.round(draft.v * 10) / 10;
      el.querySelector('[data-dv]').textContent = fmt(shown);
    },
  });
  // settle on the nearest mark when released
  host.addEventListener('pointerup', () => { draft.v = Math.round(draft.v * 10) / 10; renderSheet(); });
}

// ---------------- share code ----------------
async function runShare() {
  const d = draft;
  d.started = true;
  try {
    const r = await shareCodeFor(d.shot, (msg) => { d.msg = msg; if (draft === d) renderSheet(); });
    d.code = r.code;
    if (current && current.opts && current.opts.onUploaded) current.opts.onUploaded(r.visualizerId);
  } catch (e) { d.error = 'Could not get a code: ' + e.message; d.manual = !!e.needsManualInstall; }
  if (draft === d) renderSheet();
}

// ---------------- Gemini progress ----------------
// One request with honest, real steps: prepare → sent / waiting → answer → form.
// The bar is an estimate while waiting (Gemini gives no progress), and
// completes or turns red when the real answer arrives.
function estimate(j) {
  const base = { prepare: 8, waiting: 15, received: 85, parsing: 92 }[j.phase] || 5;
  if (j.phase !== 'waiting') return base;
  const t = (Date.now() - j.waitStart) / 1000;
  return Math.min(80, base + 65 * (1 - Math.exp(-t / 14)));
}

function runAi(kind, input) {
  const steps = kind === 'bag'
    ? [{ id: 'prepare', label: 'Preparing the photos' }, { id: 'waiting', label: 'Sending to Gemini and waiting for the answer' },
      { id: 'received', label: 'Gemini read the bag' }, { id: 'parsing', label: 'Filling in the coffee form' }]
    : kind === 'link'
      ? [{ id: 'prepare', label: 'Checking the link' }, { id: 'waiting', label: 'Gemini is opening the page and reading it' },
        { id: 'received', label: 'Gemini answered' }, { id: 'parsing', label: 'Filling in the coffee form' }]
      : [{ id: 'prepare', label: 'Preparing what you said' }, { id: 'waiting', label: 'Gemini is working out the details' },
        { id: 'received', label: 'Gemini answered' }, { id: 'parsing', label: 'Filling in the coffee form' }];
  const job = { kind, ...input, steps: steps.map((s) => ({ ...s, state: 'pending' })), status: 'running', phase: 'prepare', statusText: 'Starting…', startedAt: Date.now(), pct: 0 };
  const step = (id, state, detail) => {
    const s = job.steps.find((x) => x.id === id);
    if (s) { s.state = state; if (detail != null) s.detail = detail; }
  };
  const alive = () => current && current.kind === 'aiProgress' && draft === job;
  const rerender = () => { if (alive()) renderSheet(); };
  openSheet('aiProgress', { job });

  // live seconds + bar without rebuilding the list
  const tick = setInterval(() => {
    if (!alive()) return clearInterval(tick);
    const el = sheet();
    const secs = el.querySelector('[data-ai-secs]'), bar = el.querySelector('[data-ai-bar]');
    if (secs) secs.textContent = Math.round((Date.now() - job.startedAt) / 1000) + ' s';
    if (bar && job.status === 'running') bar.style.width = estimate(job) + '%';
  }, 500);

  const onStep = (ev, info = {}) => {
    if (ev === 'waiting') {
      job.phase = 'waiting'; job.waitStart = Date.now(); job.model = info.model;
      step('prepare', 'done'); step('waiting', 'active', `${info.kb} KB sent to ${info.model}`);
      job.statusText = kind === 'bag' ? 'Gemini is reading the label…' : kind === 'link' ? 'Gemini is reading the page…' : 'Gemini is working it out…';
    }
    if (ev === 'busy') { step('waiting', 'active', info.next ? `${info.model} is busy, trying ${info.next}…` : `${info.model} is busy, trying again…`); job.model = info.next || info.model; }
    if (ev === 'findModel') { step('waiting', 'active', `${info.model} is not available, finding another Gemini model…`); }
    if (ev === 'received') {
      job.phase = 'received';
      step('waiting', 'done', `answered in ${Math.round((Date.now() - job.waitStart) / 1000)} s`);
      step('received', info.status === 200 ? 'active' : 'failed');
      job.statusText = 'Reading the answer…';
    }
    rerender();
  };

  (async () => {
    try {
      if (kind === 'bag') {
        const kb = input.photos.reduce((a, p) => a + p.length * 0.75 / 1024, 0);
        step('prepare', 'active', `${input.photos.length} photo${input.photos.length > 1 ? 's' : ''}, ${Math.round(kb)} KB`);
      } else if (kind === 'link') {
        step('prepare', 'active', new URL(input.url).hostname);
      } else {
        step('prepare', 'active', `${input.text.split(/\s+/).length} words`);
      }
      rerender();
      const result = kind === 'bag' ? await readBag(input.photos, onStep)
        : kind === 'link' ? await readLink(input.url, onStep) : await readText(input.text, onStep);
      if (!alive()) return; // cancelled
      job.phase = 'parsing';
      step('received', 'done'); step('parsing', 'active');
      const found = toForm(result);
      const filled = Object.entries(found).filter(([k, v]) => k !== 'unsure' && k !== 'decaf' && v).length;
      step('parsing', 'done', `${filled} field${filled === 1 ? '' : 's'} found${found.unsure.length ? ` · ${found.unsure.length} to check` : ''}`);
      job.status = 'done'; job.endedAt = Date.now(); job.statusText = 'Done';
      rerender();
      setTimeout(() => {
        if (!alive()) return;
        if (kind === 'bag') openSheet('addCoffee', { prefill: { ...found, fromAi: 'bag' } });
        else if (kind === 'link') {
          // keep anything already typed; the roast date comes from the bag, not the page
          const typed = Object.fromEntries(Object.entries(input.form).filter(([k, v]) => v && k in found && k !== 'unsure'));
          openSheet('addCoffee', { prefill: { ...found, ...typed, link: input.url, roastDate: input.form.roastDate || '', unsure: [...found.unsure, 'roastDate'], fromAi: 'link' } });
        } else {
          openSheet('addCoffee', { prefill: { ...found, roastDate: found.roastDate || input.form.roastDate || '', said: input.text, fromAi: 'text' } });
        }
      }, 700);
    } catch (e) {
      if (!alive()) return;
      job.pct = estimate(job);
      const at = job.steps.find((s) => s.state === 'active') || job.steps.find((s) => s.state === 'pending');
      if (at) step(at.id, 'failed');
      job.status = 'failed'; job.endedAt = Date.now(); job.error = e.message; job.statusText = 'Something went wrong';
      rerender();
    } finally {
      if (job.status !== 'running') clearInterval(tick);
    }
  })();
}

// Back from the progress view: to the photos (kept) or to the form (link kept).
// Leaves the tag sheet and returns to the coffee sheet it was opened from, keeping what was typed there.
// A new or saved tag becomes the coffee's tag; a deleted one is cleared.
function backToCoffee(tagId, deleted = false) {
  const back = current.opts.back;
  const wasNew = !current.opts.tagId;
  current = { kind: back.kind, opts: back.opts };
  draft = back.draft;
  if (deleted) { if (draft.tagId === tagId) draft.tagId = ''; } else if (tagId && wasNew) draft.tagId = tagId;
  renderSheet();
}

function aiBack(job) {
  if (job.kind === 'bag') openSheet('scanCoffee', { photos: job.photos });
  else openSheet('addCoffee', { prefill: { ...job.form, fromAi: null, linkError: job.error || null } });
}

// ---------------- camera (bag scan) ----------------
const EMPTY_COFFEE = { name: '', roaster: '', roastDate: '', processing: '', country: '', region: '', producer: '', variety: '', roastLevel: '', altitude: '', notes: '', weight: '', decaf: false, tagId: '' };
let stream = null;

async function attachCamera(el) {
  const video = el.querySelector('[data-cam]'), msg = el.querySelector('[data-cam-msg]');
  try {
    if (!stream) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('This screen has no camera access');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    }
    if (!current || current.kind !== 'scanCoffee') { stopCamera(); return; } // sheet closed meanwhile
    video.srcObject = stream;
    msg.hidden = true;
  } catch (e) {
    msg.hidden = false;
    msg.textContent = e.name === 'NotAllowedError'
      ? 'Camera access was refused. In Decaid, open the skin selector, choose Sweetspot and set Live camera access to Allow (or Ask).'
      : 'Could not start the camera: ' + e.message;
  }
}

// Phone mode: show the QR code, then look every 1.5 s for photos the phone left in the store.
let scanPoll = null;
function stopScanPoll() { if (scanPoll) clearInterval(scanPoll); scanPoll = null; }
function startScanPoll() {
  if (draft.url === undefined) {
    const d = draft;
    phoneUrl(d.sid).then((u) => { d.url = u; if (current && current.kind === 'scanCoffee' && draft === d && d.mode === 'phone') renderSheet(); });
  }
  if (scanPoll) return;
  const d = draft;
  let busy = false;
  scanPoll = setInterval(async () => {
    if (busy) return;
    if (!current || current.kind !== 'scanCoffee' || draft !== d || d.mode !== 'phone') { stopScanPoll(); return; }
    busy = true;
    try {
      const got = await receivePhotos(d.sid, d.seenAt);
      if (got && draft === d && d.mode === 'phone') { d.seenAt = got.at; d.photos = got.photos; d.error = null; stopScanPoll(); runAi('bag', { photos: got.photos.slice() }); } // the phone's Upload is the go-ahead: no second tap
    } catch { /* try again on the next tick */ } finally { busy = false; }
  }, 1500);
}

function stopCamera() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
}

// A frame from the live video, at most 1280 px wide, as JPEG.
function snapshot(video) {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w) return null;
  const s = Math.min(1, 1280 / w);
  const c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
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
  el.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', kind === 'settings' ? closeSettings : kind === 'tag' ? () => backToCoffee() : closeAll));
  el.querySelectorAll('[data-tag]').forEach((b) => gestures(b, {
    tap: () => { draft.tagId = b.dataset.tag; renderSheet(); },
    longPress: () => { if (b.dataset.tag) openSheet('tag', { ...opts, tagId: b.dataset.tag, back: { kind, opts, draft } }); },
  }));
  const tnew = el.querySelector('[data-tagnew]');
  if (tnew) tnew.addEventListener('click', () => openSheet('tag', { ...opts, tagId: null, back: { kind, opts, draft } }));
  el.querySelectorAll('[data-tcolor]').forEach((b) => b.addEventListener('click', () => { draft.color = b.dataset.tcolor; renderSheet(); }));
  const tdel = el.querySelector('[data-tagdel]');
  if (tdel) tdel.addEventListener('click', async () => {
    if (!draft.confirm) { draft.confirm = true; renderSheet(); return; }
    await actions.deleteTag(opts.tagId);
    backToCoffee(opts.tagId, true);
  });
  el.querySelectorAll('[data-sec]').forEach((b) => b.addEventListener('click', () => { settingsSec[settingsTab] = b.dataset.sec; renderSheet(); const c = el.querySelector('.scontent'); if (c) c.scrollTop = 0; }))
  el.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
    const [lo, hi, st] = RANGES[kind][b.dataset.step];
    draft[b.dataset.step] = round(clamp(draft[b.dataset.step] + +b.dataset.dir * st, lo, hi), st);
    if (b.dataset.step === 'flow' || b.dataset.step === 'volume') draft[b.dataset.step] = +draft[b.dataset.step].toFixed(1);
    renderSheet();
  }));
  const heater = el.querySelector('[data-steamheater]');
  if (heater) heater.addEventListener('click', async () => { await actions.setSteamHeater(!heater.classList.contains('on')); renderSheet(); });
  el.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => { draft[b.dataset.set] = +b.dataset.v; renderSheet(); }));
  el.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => { const [t, v] = b.dataset.preset.split(',').map(Number); draft.targetTemperature = t; draft[draft.byTime ? 'duration' : 'volume'] = v; renderSheet(); }));
  el.querySelectorAll('[data-watermode]').forEach((b) => b.addEventListener('click', () => { draft.byTime = b.dataset.watermode === 'time'; renderSheet(); }));
  el.querySelectorAll('[data-milk]').forEach((b) => b.addEventListener('click', () => { const [ml, t] = b.dataset.milk.split(',').map(Number); draft.ml = ml; draft.targetC = t; renderSheet(); }));
  const fit = el.querySelector('[data-fit]');
  if (fit) fit.addEventListener('click', () => { draft.duration = +fit.dataset.fit; renderSheet(); });
  el.querySelectorAll('[data-f]').forEach((i) => i.addEventListener('input', () => {
    draft[i.dataset.f] = i.value;
    if (i.type === 'date') i.parentElement.querySelector('[data-date-text]').textContent = fmtDate(i.value) || 'Pick a date';
  }));
  el.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    if (opts.slot != null) actions.setQuickSlot(opts.slot, b.dataset.pick);
    actions.selectProfile(b.dataset.pick);
    closeAll();
  }));
  const aiB = el.querySelector('[data-ai-back]');
  if (aiB) aiB.addEventListener('click', () => { const j = draft; j.status = 'cancelled'; aiBack(j); });
  const aiR = el.querySelector('[data-ai-retry]');
  if (aiR) aiR.addEventListener('click', () => { const j = draft; runAi(j.kind, j.kind === 'bag' ? { photos: j.photos } : j.kind === 'link' ? { url: j.url, form: j.form } : { text: j.text, form: j.form }); });
  el.querySelectorAll('[data-nudge-d]').forEach((b) => b.addEventListener('click', () => { draft.v = Math.max(current.kind === 'grindDial' ? -10 : 0, Math.round((draft.v + +b.dataset.nudgeD) * 10) / 10); renderSheet(); }));
  el.querySelectorAll('[data-set-v]').forEach((b) => b.addEventListener('click', () => { draft.v = +b.dataset.setV; renderSheet(); }));
  el.querySelectorAll('[data-rpm]').forEach((b) => b.addEventListener('click', () => { draft.rpm = Math.max(0, (draft.rpm == null ? 1200 : draft.rpm) + +b.dataset.rpm); renderSheet(); }));
  const dreset = el.querySelector('[data-dial-reset]');
  if (dreset) dreset.addEventListener('click', () => { draft.v = draft.orig; renderSheet(); });
  const ddone = el.querySelector('[data-dial-done]');
  if (ddone) ddone.addEventListener('click', () => {
    if (opts.shot && opts.onFix) {
      // corrected from Shot history: the shot itself changes, not the Brew setup
      if (kind === 'grindDial') opts.onFix({ grind: draft.v, rpm: draft.rpm });
      if (kind === 'doseDrum') opts.onFix({ dose: draft.v });
      closeAll();
      return;
    }
    if (kind === 'grindDial') { actions.setGrind(draft.v); if (draft.rpm != null) actions.setGrindRpm(draft.rpm); }
    if (kind === 'doseDrum') actions.setDose(draft.v);
    if (kind === 'yieldDrum') actions.setYield(draft.v);
    closeAll();
  });
  const qi = el.querySelector('[data-q]');
  if (qi) qi.addEventListener('input', () => {
    draft.q = qi.value;
    renderSheet();
    const n = sheet().querySelector('[data-q]');
    n.focus();
    n.setSelectionRange(n.value.length, n.value.length);
  });
  el.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.go, opts)));
  // bag scan
  const link = el.querySelector('[data-link]');
  if (link) link.addEventListener('input', () => { draft.link = link.value; });
  const readLinkBtn = el.querySelector('[data-read-link]');
  if (readLinkBtn) readLinkBtn.addEventListener('click', async () => {
    const url = (draft.link || '').trim();
    if (!url) { link.focus(); return; }
    // say it plainly here, before Gemini (a bad link used to show a raw "Invalid URL" error)
    if (!/^https?:\/\/\S+\.\S+/.test(url)) { draft.linkError = 'That does not look like a web link. Paste the full address, starting with https://'; renderSheet(); return; }
    if (!geminiKey.get()) { openSheet('geminiKey', { then: 'addCoffee' }); return; }
    runAi('link', { url, form: { ...draft } });
  });
  const say = el.querySelector('[data-say]');
  if (say) say.addEventListener('input', () => { draft.said = say.value; });
  const readSay = el.querySelector('[data-read-say]');
  if (readSay) readSay.addEventListener('click', () => {
    const text = (draft.said || '').trim();
    if (!text) { say.focus(); return; }
    if (!geminiKey.get()) { openSheet('geminiKey', { then: 'addCoffee' }); return; }
    runAi('text', { text, form: { ...draft } });
  });
  const goScan = el.querySelector('[data-go-scan]');
  if (goScan) goScan.addEventListener('click', () => (geminiKey.get() ? openSheet('scanCoffee') : openSheet('geminiKey', { then: 'scanCoffee' })));
  const snap = el.querySelector('[data-snap]');
  if (snap) snap.addEventListener('click', () => {
    const img = snapshot(el.querySelector('[data-cam]'));
    if (!img) return;
    draft.photos.push(img);
    draft.error = null;
    renderSheet();
  });
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { draft.photos.splice(+b.dataset.del, 1); renderSheet(); }));
  el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { stopCamera(); stopScanPoll(); draft.mode = b.dataset.mode; draft.error = null; renderSheet(); }));
  const manual = el.querySelector('[data-manual]');
  if (manual) manual.addEventListener('click', () => { stopCamera(); stopScanPoll(); openSheet('addCoffee'); });
  const read = el.querySelector('[data-read]');
  if (read) read.addEventListener('click', () => { stopCamera(); stopScanPoll(); runAi('bag', { photos: draft.photos.slice() }); });
  // Gemini key
  const keySave = el.querySelector('[data-key-save]');
  if (keySave) keySave.addEventListener('click', () => {
    const k = (draft.key || '').trim();
    if (!k) { el.querySelector('[data-f="key"]').focus(); return; }
    geminiKey.set(k);
    if (opts.then) openSheet(opts.then); else openSheet('settings', { tab: 'app' });
  });
  const keyRemove = el.querySelector('[data-key-remove]');
  if (keyRemove) keyRemove.addEventListener('click', () => { geminiKey.set(''); openSheet('settings', { tab: 'app' }); });
  const bd = el.querySelector('[data-bagdone]');
  if (bd) bd.addEventListener('click', async () => { closeAll(); await actions.bagFinished(opts.id); });
  const nb = el.querySelector('[data-confirm-newbag]');
  if (nb) nb.addEventListener('click', async () => {
    if (!(draft.bag > 0)) { toast('Type how many grams are in the bag'); return; }
    closeAll(); await actions.newBag(opts.id, draft.bag);
  });
  const bn = el.querySelector('[data-bagnum]');
  if (bn) bn.addEventListener('input', () => { const v = Math.round(parseFloat(bn.value)); draft.bag = v > 0 ? Math.min(v, 5000) : null; });
  el.querySelectorAll('[data-bagstep]').forEach((b) => b.addEventListener('click', () => { draft.bag = clamp((draft.bag || 0) + 5 * +b.dataset.bagstep, 5, 5000); renderSheet(); }));
  const del = el.querySelector('[data-confirm-delete]');
  if (del) del.addEventListener('click', async () => { closeAll(); await actions.deleteBean(opts.id); });
  const clear = el.querySelector('[data-clear]');
  if (clear) clear.addEventListener('click', () => { actions.setQuickSlot(opts.slot, null); closeAll(); });
  el.querySelectorAll('[data-pref]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.pref, d = +b.dataset.dir;
    const steps = { minGroupTemp: [1, 60, 95], minTankMl: [50, MIN_TANK_FLOOR_ML, 1500], tankOffsetMm: [1, -10, 20], steamEfficiency: [0.05, 0.2, 0.9], scaleLowBattery: [5, 5, 50], autoSaveSecs: [10, 10, 300], bagLowG: [5, 5, 200], preinfusionGoal: [1, 1, 30] };
    const [st, lo, hi] = steps[k];
    savePrefs({ [k]: +clamp(prefs[k] + d * st, lo, hi).toFixed(2) });
    renderSheet();
  }));
  el.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => { savePrefs({ [b.dataset.seg]: b.dataset.v }); renderSheet(); }));
  const fwb = el.querySelector('[data-fwcheck]');
  if (fwb) fwb.addEventListener('click', checkFirmware);
  el.querySelectorAll('[data-dripmode]').forEach((b) => b.addEventListener('click', () => { savePrefs({ dripAuto: b.dataset.dripmode === 'auto' }); renderSheet(); }));
  el.querySelectorAll('[data-tog]').forEach((b) => b.addEventListener('click', () => { savePrefs({ [b.dataset.tog]: !prefs[b.dataset.tog] }); renderSheet(); }));
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { settingsTab = b.dataset.tab; if (settingsTab === 'machine') loadMachineCfg(); else loadVis(); renderSheet(); }));
  const mre = el.querySelector('[data-mreload]');
  if (mre) mre.addEventListener('click', () => { loadMachineCfg(); renderSheet(); });
  const ms = el.querySelector('[data-msleep]');
  if (ms) ms.addEventListener('click', () => {
    const p = machineCfg.p, on = p.userPresenceEnabled && p.sleepTimeoutMinutes > 0;
    machineDo(() => api.setPresence(on ? { userPresenceEnabled: false } : { userPresenceEnabled: true, sleepTimeoutMinutes: p.sleepTimeoutMinutes > 0 ? p.sleepTimeoutMinutes : 30 }));
  });
  const TO = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240];
  el.querySelectorAll('[data-mto]').forEach((b) => b.addEventListener('click', () => {
    const cur = machineCfg.p.sleepTimeoutMinutes, d = +b.dataset.mto;
    const next = d > 0 ? (TO.find((v) => v > cur) || 240) : ([...TO].reverse().find((v) => v < cur) || 5);
    machineCfg.p.sleepTimeoutMinutes = next; renderSheet();
    machineDo(() => api.setPresence({ sleepTimeoutMinutes: next }));
  }));
  el.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => {
    const x = findSched(b.dataset.st); x.time = addMin(x.time, +b.dataset.d); renderSheet();
    machineDo(() => api.updateSchedule(x.id, { time: x.time }));
  }));
  el.querySelectorAll('[data-sday]').forEach((b) => b.addEventListener('click', () => {
    const x = findSched(b.dataset.sday), v = +b.dataset.v;
    let days = x.daysOfWeek && x.daysOfWeek.length ? [...x.daysOfWeek] : [1, 2, 3, 4, 5, 6, 7];
    days = days.includes(v) ? days.filter((d) => d !== v) : [...days, v].sort();
    if (!days.length) return toast('Keep at least one day');
    if (days.length === 7) days = []; // every day
    x.daysOfWeek = days; renderSheet();
    machineDo(() => api.updateSchedule(x.id, { daysOfWeek: days }));
  }));
  el.querySelectorAll('[data-sk]').forEach((b) => b.addEventListener('click', () => {
    const x = findSched(b.dataset.sk); const v = clamp((x.keepAwakeFor || 0) + +b.dataset.d, 0, 720);
    x.keepAwakeFor = v || undefined; renderSheet();
    machineDo(() => api.updateSchedule(x.id, { keepAwakeFor: v || null }));
  }));
  el.querySelectorAll('[data-sen]').forEach((b) => b.addEventListener('click', () => {
    const x = findSched(b.dataset.sen); x.enabled = !x.enabled; renderSheet();
    machineDo(() => api.updateSchedule(x.id, { enabled: x.enabled }));
  }));
  el.querySelectorAll('[data-sdel]').forEach((b) => b.addEventListener('click', () => {
    machineCfg.p.schedules = machineCfg.p.schedules.filter((x) => x.id !== b.dataset.sdel); renderSheet();
    machineDo(() => api.deleteSchedule(b.dataset.sdel));
  }));
  el.querySelectorAll('[data-charge]').forEach((b) => b.addEventListener('click', () => {
    machineCfg.s.chargingMode = b.dataset.charge; renderSheet();
    machineDo(() => api.setSettings({ chargingMode: b.dataset.charge }));
  }));
  el.querySelectorAll('[data-mk]').forEach((b) => b.addEventListener('click', () => openSheet('maintStart', { key: b.dataset.mk })));
  el.querySelectorAll('[data-mdone]').forEach((b) => b.addEventListener('click', () => { markDone(b.dataset.mdone); toast('Marked done'); renderSheet(); }));
  el.querySelectorAll('[data-munit]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.munit, d = maint.data[k], unit = d.unit === 'shots' ? 'litres' : 'shots';
    const it = ITEMS.find((x) => x.key === k);
    setPlan(k, { unit, every: unit === it.unit ? it.every : unit === 'shots' ? 200 : 50 }); renderSheet();
  }));
  el.querySelectorAll('[data-mev]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.mev, d = maint.data[k], st = d.unit === 'shots' ? 10 : 5;
    setPlan(k, { every: clamp(d.every + +b.dataset.d * st, st, 2000) }); renderSheet();
  }));
  const tr = el.querySelector('[data-transport]');
  if (tr) tr.addEventListener('click', () => openSheet('transport'));
  const tst = el.querySelector('[data-tstart]');
  if (tst) tst.addEventListener('click', async () => {
    try { await api.requestState('airPurge'); toast('Transport purge started. Keep the machine on until it finishes.', 6000); closeAll(); }
    catch (e) { toast('The machine did not start it: ' + e.message, 5000); }
  });
  const sr = el.querySelector('[data-share-retry]');
  if (sr) sr.addEventListener('click', () => { Object.assign(draft, { started: false, error: null, manual: false, msg: 'Getting a code…' }); renderSheet(); });
  const nps = el.querySelector('[data-np-scratch]');
  if (nps) nps.addEventListener('click', () => { closeAll(); openNewEditor(); });
  const npq = el.querySelector('[data-np-quick]');
  if (npq) npq.addEventListener('click', () => { closeAll(); openQuick(null, 'pressure'); });
  const npv = el.querySelector('[data-np-vis]');
  if (npv) npv.addEventListener('click', () => openSheet('settings', { tab: 'app', sec: 'VISUALIZER' }));
  const npc = el.querySelector('[data-np-code]');
  if (npc) npc.addEventListener('input', () => {
    draft.code = npc.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    const b = el.querySelector('[data-np-import]'); if (b) b.disabled = draft.busy || draft.code.length !== 4;
  });
  const npi = el.querySelector('[data-np-import]');
  if (npi) npi.addEventListener('click', async () => {
    const d = draft;
    d.busy = true; d.error = null; d.needsVis = false; renderSheet();
    try {
      const r = await importCode(d.code);
      await actions.reloadProfiles();
      selectAfterSave(r.id);
      closeAll();
      toast(`Imported “${r.title || 'profile'}”`);
      set({});
    } catch (e) { d.busy = false; d.error = e.message; d.needsVis = !!e.needsVisualizer; if (draft === d) renderSheet(); }
  });
  const mst = el.querySelector('[data-mstart]');
  if (mst) mst.addEventListener('click', async () => {
    const it = ITEMS.find((x) => x.key === mst.dataset.mstart);
    try { await api.requestState(it.start); toast(`${it.name} started`); closeAll(); }
    catch (e) { toast('The machine did not start it: ' + e.message, 5000); }
  });
  el.querySelectorAll('[data-sw]').forEach((b) => b.addEventListener('click', () => {
    const v = +clamp((machineCfg.s.weightFlowMultiplier || 0) + +b.dataset.sw, -3, 3).toFixed(1) + 0;
    machineCfg.s.weightFlowMultiplier = v; renderSheet();
    machineDo(() => api.setSettings({ weightFlowMultiplier: v }));
  }));
  el.querySelectorAll('[data-refill]').forEach((b) => b.addEventListener('click', () => {
    const v = clamp(Math.round(state.tank.refillMm) + +b.dataset.refill, 3, 70);
    state.tank = { ...state.tank, refillMm: v }; renderSheet();
    machineDo(() => api.setRefillLevel(v));
  }));
  el.querySelectorAll('[data-fc]').forEach((b) => b.addEventListener('click', () => {
    const v = +clamp(+machineCfg.cal.flowMultiplier + +b.dataset.fc, 0.5, 1.5).toFixed(2);
    machineCfg.cal.flowMultiplier = v; renderSheet();
    machineDo(() => api.setCalibration(v).catch((e) => { throw new Error(e.status === 403 || e.status === 401 ? 'Decaid only allows flow calibration from its own settings screen' : e.message); }));
  }));
  const scs = el.querySelector('[data-sc-search]');
  if (scs) scs.addEventListener('click', async () => { const p = searchScales(); renderSheet(); await p; if (current.kind === 'settings') renderSheet(); });
  const scRedraw = (p) => { renderSheet(); p.then(() => { if (current.kind === 'settings') renderSheet(); }); };
  el.querySelectorAll('[data-sc-on]').forEach((b) => b.addEventListener('click', () => scRedraw(connectScale(b.dataset.scOn))));
  el.querySelectorAll('[data-sc-off]').forEach((b) => b.addEventListener('click', () => scRedraw(disconnectScale(b.dataset.scOff))));
  el.querySelectorAll('[data-sc-forget]').forEach((b) => b.addEventListener('click', () => scRedraw(forgetScale(b.dataset.scForget))));
  const von = el.querySelector('[data-vis-on]');
  if (von) von.addEventListener('click', () => visDo(() => api.enablePlugin(VIS, !visCfg.loaded)));
  el.querySelectorAll('[data-vis-tog]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.visTog, cur = k === 'AutoUpload' ? visCfg.s[k] !== false : !!visCfg.s[k];
    visCfg.s[k] = !cur; renderSheet();
    visDo(() => api.setPluginSettings(VIS, { [k]: !cur }));
  }));
  el.querySelectorAll('[data-vis-len]').forEach((b) => b.addEventListener('click', () => {
    const v = clamp((visCfg.s.LengthThreshold != null ? visCfg.s.LengthThreshold : 5) + +b.dataset.visLen * 5, 0, 60);
    visCfg.s.LengthThreshold = v; renderSheet();
    visDo(() => api.setPluginSettings(VIS, { LengthThreshold: v }));
  }));
  const vsave = el.querySelector('[data-vis-save]');
  if (vsave) vsave.addEventListener('click', async () => {
    const user = el.querySelector('[data-vu]').value.trim(), pass = el.querySelector('[data-vp]').value;
    draft.user = user;
    if (!user) { draft.error = 'Enter your Visualizer email or username'; return renderSheet(); }
    const keepPw = !pass && visCfg.s && visCfg.s.Password && visCfg.s.Password.isSet;
    if (!pass && !keepPw) { draft.error = 'Enter your password'; return renderSheet(); }
    draft.checking = true; draft.error = ''; renderSheet();
    try {
      if (pass) {
        const r = await api.pluginCall(VIS, 'verifyCredentials', { username: user, password: pass });
        if (!r || !r.valid) throw new Error('Visualizer did not accept that email and password');
        await api.setPluginSettings(VIS, { Username: user, Password: pass });
        await saveShareLogin(user, pass);
      } else await api.setPluginSettings(VIS, { Username: user });
      toast('Visualizer account saved');
      await loadVis();
      openSheet('settings', { tab: 'app' });
    } catch (e) { draft.checking = false; draft.error = e.message; if (current.kind === 'visLogin') renderSheet(); }
  });
  const sadd = el.querySelector('[data-sadd]');
  if (sadd) sadd.addEventListener('click', () => machineDo(() => api.addSchedule({ time: '07:00', daysOfWeek: [1, 2, 3, 4, 5], enabled: true, keepAwakeFor: 120 })));
  const check = el.querySelector('[data-check]');
  if (check) check.addEventListener('click', async () => { const p = checkForUpdate({ quiet: false }); renderSheet(); await p; refreshSettings(); });
  const inst = el.querySelector('[data-install]');
  if (inst) inst.addEventListener('click', () => { installUpdate(); renderSheet(); });

  const save = el.querySelector('[data-save]');
  if (save) save.addEventListener('click', async () => {
    if (kind === 'flush') await actions.saveFlush({ targetTemperature: draft.targetTemperature, flow: draft.flow, duration: draft.duration });
    if (kind === 'water') await actions.saveHotWater({ targetTemperature: draft.targetTemperature, volume: draft.volume, flow: draft.flow, byTime: draft.byTime, duration: draft.duration });
    if (kind === 'steam') {
      savePrefs({ milk: { ml: draft.ml, startC: draft.startC, targetC: draft.targetC } });
      await actions.saveSteam({ targetTemperature: draft.targetTemperature, duration: draft.duration, flow: draft.flow });
    }
    if (kind === 'tag') {
      if (!draft.name.trim()) { el.querySelector('[data-f="name"]').focus(); return; }
      const id = await actions.saveTag(opts.tagId, draft.name, draft.color);
      backToCoffee(id);
      return;
    }
    if (kind === 'addCoffee' || kind === 'editCoffee') {
      if (!draft.name.trim()) { el.querySelector('[data-f="name"]').focus(); return; }
      const data = { ...draft };
      if (kind === 'addCoffee') await actions.addBean(data);
      else await actions.editBean(opts.id, data);
    }
    closeAll();
  });
}
