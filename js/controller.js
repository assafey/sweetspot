// App logic: talks to Decaid, records shots, and exposes actions to the views.

import { api, connect, startDemo } from './api.js';
import { loadGoals, evaluate, pauseTime } from './goals.js';
import { closeAll } from './ui/overlays.js';
import { state, prefs, set, emit, savePrefs } from './store.js';
import { tankMl } from './tank.js';
import { toast, debounce, daysSince, round, clamp, tdeg } from './util.js';
import { startUpdater } from './updater.js';
import { startScaleWatch } from './scales.js';
import { onSteamSnapshot } from './ui/steamlive.js';
import { loadMaint, countShot, countWater, markDone } from './maint.js';
import { loadMaxTimes, maxTimeFor } from './maxtime.js';
import { dripCorrection, makeSettler, applySavedYield } from './drip.js';
import { cleanTags, newTagId } from './tags.js';
import { bagLeft } from './bag.js';

const KIND_TO_STATE = { flush: 'flush', water: 'hotWater', steam: 'steam' };
const STATE_TO_KIND = { flush: 'flush', hotWater: 'water', steam: 'steam', steamRinse: 'steam' };

// ---------------- boot ----------------

// Tell Decaid someone is using the tablet, so the machine's auto-sleep timer
// restarts on every touch (at most once a minute).
let lastBeat = 0;
document.addEventListener('pointerdown', () => {
  if (Date.now() - lastBeat < 60000 || !api.heartbeat) return;
  lastBeat = Date.now();
  api.heartbeat().catch(() => {});
}, { capture: true, passive: true });

export async function boot() {
  if (state.connection === 'demo') return; // user chose the demo while we were retrying
  const mode = await connect();
  if (state.connection === 'demo') return;
  if (mode === 'offline') {
    set({ connection: 'offline' });
    setTimeout(boot, 3000);
    return;
  }
  set({ connection: mode });
  subscribeStreams();
  await Promise.allSettled([loadWorkflow(), loadBeans(), loadProfiles(), loadQuickProfiles(), loadPreviousShot(), loadMaxTimes(), loadVisStatus()]);
  api.waterLevels().then(onWater).catch(() => {});
  loadMachineInfo();
  startUpdater();
  startScaleWatch();
}

export function useDemo() {
  startDemo();
  set({ connection: 'demo' });
  subscribeStreams();
  Promise.allSettled([loadWorkflow(), loadBeans(), loadProfiles(), loadQuickProfiles(), loadPreviousShot(), loadMaxTimes(), loadVisStatus()]);
}

function subscribeStreams() {
  api.onMachine(onMachine);
  api.onScale(onScale);
  api.onWaterLevels(onWater);
  api.onAppEvents((f) => {
    if ((f.event === 'workflow.snapshot' || f.event === 'workflow.updated') && f.data && f.data.workflow) {
      state.workflow = f.data.workflow;
      emit();
    }
  });
}

// ---------------- data ----------------

async function loadMachineInfo() {
  try { const info = await api.machineInfo(); state.ghc = !!(info && info.GHC); emit(); } catch { /* unknown */ }
}

async function loadWorkflow() {
  state.workflow = await api.getWorkflow();
  emit();
}

// newest shot made with this coffee (any of its roast batches)
async function lastShotOf(b) {
  let r = await api.listShots(`beanId=${encodeURIComponent(b.id)}&limit=1`).catch(() => null);
  let s = r && r.items && r.items[0];
  if (!s && b.name) {
    r = await api.listShots(`coffeeName=${encodeURIComponent(b.name)}&limit=1`).catch(() => null);
    s = r && r.items && r.items[0];
  }
  return s || null;
}

// The newest shot of this coffee made with this profile (by title), or null.
async function lastShotOfProfile(b, title) {
  const q = b.id ? `beanId=${encodeURIComponent(b.id)}` : `coffeeName=${encodeURIComponent(b.name || '')}`;
  const r = await api.listShots(`${q}&limit=40`).catch(() => null);
  return ((r && r.items) || []).find((x) => x.workflow && x.workflow.profile && x.workflow.profile.title === title) || null;
}

// Grams left in each coffee's current bag: its bag weight minus the doses of the shots made from that bag.
export async function loadBagLeft() {
  const out = {};
  const bs = await api.storeGet('bags').catch(() => null);
  state.bagStart = bs && typeof bs === 'object' ? bs : {};
  await Promise.all(state.beans.filter((b) => b.batch && +b.batch.weight > 0).map(async (b) => {
    const r = await api.listShots(`beanId=${encodeURIComponent(b.id)}&limit=500`).catch(() => null);
    const st = state.bagStart[b.id];
    const rec = st && st.batchId === b.batch.id ? st : null;
    if (r) { out[b.id] = rec && rec.finished ? 0 : bagLeft(b.batch, r.items || [], rec && rec.since, rec && rec.start); }
  }));
  if (JSON.stringify(out) !== JSON.stringify(state.bagLeft)) { state.bagLeft = out; emit(); }
}

export async function loadLastShots() {
  loadBagLeft();
  const pairs = await Promise.all(state.beans.slice(0, 40).map(async (b) => [b.id, await lastShotOf(b).catch(() => null)]));
  state.lastByBean = Object.fromEntries(pairs);
  const ng = await api.storeGet('nextGrind').catch(() => null);
  state.nextGrind = ng && typeof ng === 'object' ? ng : {};
  const gr = await api.storeGet('grindRpm').catch(() => null);
  state.grindRpm = gr && typeof gr === 'object' ? gr : {};
  emit();
}

export async function loadBeans() {
  const beans = await api.listBeans();
  const withBatch = await Promise.all((beans || []).map(async (b) => {
    let batch = null;
    try {
      const list = await api.listBatches(b.id);
      // newest roast first
      batch = (list || []).slice().sort((a, c) => new Date(c.roastDate || 0) - new Date(a.roastDate || 0))[0] || null;
    } catch { /* no batches */ }
    return { ...b, batch, ageDays: daysSince(batch && batch.roastDate) };
  }));
  state.beans = withBatch;
  loadLastShots();
  // nothing is pre-selected: every shot starts with choosing the coffee
  if (state.selectedBeanId && !withBatch.some((b) => b.id === state.selectedBeanId)) state.selectedBeanId = null;
  emit();
}

// A favorite whose profile is gone (deleted, or re-created under a new id) must not take up a slot:
// the screens only show live profiles, so a hidden dead id made "+ Add profile" write past slot 6.
function pruneFavorites() {
  if (!state.profiles.length) return;
  const live = state.quickProfiles.filter((id) => state.profiles.some((p) => p.id === id));
  if (live.length !== state.quickProfiles.length) state.quickProfiles = live;
}

async function loadProfiles() {
  state.profiles = (await api.listProfiles()) || [];
  state.hiddenProfiles = (await api.listProfiles('hidden').catch(() => null)) || [];
  pruneFavorites();
  emit();
}

async function loadCoffeeTags() {
  state.coffeeTags = cleanTags(await api.storeGet('coffeeTags').catch(() => null));
}

async function saveCoffeeTags() {
  emit();
  try { await api.storeSet('coffeeTags', state.coffeeTags); } catch { toast('Could not save the tags'); }
}

async function loadQuickProfiles() {
  await loadCoffeeTags();
  await loadGoals();
  await loadMaint();
  const ids = await api.storeGet('quickProfiles').catch(() => null);
  state.quickProfiles = Array.isArray(ids) ? ids.slice(0, 6) : state.profiles.slice(0, 5).map((p) => p.id);
  pruneFavorites();
  emit();
}

// The most recent finished shot becomes the dashed overlay on the brew chart.
async function loadPreviousShot(skipId) {
  try {
    const list = await api.listShots('limit=3');
    const item = (list.items || []).find((s) => s.id !== skipId);
    if (!item) return;
    const shot = await api.getShot(item.id);
    state.previousShot = shotToSeries(shot);
    emit();
  } catch { /* no history yet */ }
}

// The shot starts when water starts to flow (preinfusion or pouring), like the
// scale's timer. Decaid also records the seconds before, while the machine heats
// the water and tares the scale ("preparingForShot"): those are not shot time.
const FLOWING = new Set(['preinfusion', 'pouring']);

export function shotToSeries(shot) {
  const all = (shot && shot.measurements) || [];
  const start = all.findIndex((x) => FLOWING.has(x.machine.state && x.machine.state.substate));
  const ms = start > 0 ? all.slice(start) : all;
  if (!ms.length) return null;
  const t0 = new Date(ms[0].machine.timestamp).getTime();
  const samples = ms.map((x) => ({
    t: (new Date(x.machine.timestamp).getTime() - t0) / 1000,
    pressure: x.machine.pressure,
    flow: x.machine.flow,
    temp: x.machine.mixTemperature,
    weight: x.scale ? x.scale.weight : null,
    cupFlow: x.scale ? x.scale.weightFlow : null,
    substate: x.machine.state && x.machine.state.substate, frame: x.machine.profileFrame,
  }));
  const mt = metrics(samples, shot.workflow && shot.workflow.context);
  // Decaid stops recording when the machine leaves the shot, but drips keep falling: the yield saved
  // with the shot (after the scale settled) is the real one.
  applySavedYield(mt, shot.annotations);
  return { id: shot.id, timestamp: shot.timestamp, samples, profileData: shot.workflow && shot.workflow.profile, metrics: mt };
}

// ---------------- live streams ----------------

let lastState = 'idle';
let prevMachineState = null, cycleStart = 0;
function onMachine(s) {
  const m = state.machine;
  m.state = s.state ? s.state.state : m.state;
  m.substate = s.state ? s.state.substate : m.substate;
  m.pressure = s.pressure ?? 0;
  m.flow = s.flow ?? 0;
  m.mixTemp = s.mixTemperature ?? m.mixTemp;
  m.groupTemp = s.groupTemperature ?? m.groupTemp;
  m.targetGroupTemp = s.targetGroupTemperature || m.targetGroupTemp;
  m.steamTemp = s.steamTemperature ?? m.steamTemp;
  m.profileFrame = s.profileFrame ?? 0;
  state.running = STATE_TO_KIND[m.state] || null;
  countWater(m);
  onSteamSnapshot(m);
  // a finished cleaning / descale cycle resets its reminder
  // (only if it ran at least a minute, so a cancelled start doesn't count)
  if (m.state !== prevMachineState) {
    const ran = cycleStart && Date.now() - cycleStart > 60000;
    if (prevMachineState === 'cleaning' && ran) markDone('backflush');
    if (prevMachineState === 'descaling' && ran) markDone('descale');
    cycleStart = m.state === 'cleaning' || m.state === 'descaling' ? Date.now() : 0;
  }
  prevMachineState = m.state;

  if (m.state === 'espresso' && lastState !== 'espresso') {
    // The group head can't be locked. On Brew, and on Brew setup once the
    // coffee and profile are ready, the shot just runs (setup jumps to Brew).
    // Anywhere else, or with setup unfinished, it is stopped straight away.
    if (state.view === 'brew' || (state.view === 'setup' && readiness().ok)) startShot(); else abortShot();
  }
  if (state.shot && m.state === 'espresso') { recordSample(); checkMaxTime(); }
  if (m.state !== 'espresso' && lastState === 'espresso' && state.shot) finishShot();
  lastState = m.state;
  emit();
}

const weightBuf = [];
function onScale(msg) {
  if ('status' in msg) {
    state.scale.connected = msg.status === 'connected';
    if (!state.scale.connected) state.scale.weightFlow = 0;
    emit();
    return;
  }
  if (!('weight' in msg)) return;
  state.scale.connected = true;
  state.scale.weight = msg.weight;
  // cup flow = slope of weight over the last ~1.2 s (least squares)
  const t = Date.now() / 1000;
  weightBuf.push([t, msg.weight]);
  while (weightBuf.length && t - weightBuf[0][0] > 1.2) weightBuf.shift();
  if (weightBuf.length > 3) {
    const n = weightBuf.length;
    const mt = weightBuf.reduce((a, p) => a + p[0], 0) / n, mw = weightBuf.reduce((a, p) => a + p[1], 0) / n;
    let num = 0, den = 0;
    for (const [x, y] of weightBuf) { num += (x - mt) * (y - mw); den += (x - mt) ** 2; }
    state.scale.weightFlow = den > 0 ? Math.max(0, num / den) : 0;
  }
  emit();
}

function onWater(msg) {
  if (!msg || msg.currentLevel == null) return;
  state.tank = { mm: msg.currentLevel, // under 1 mm the sensor sees no water (an empty or removed tank): 0 ml, not the correction's ~136 ml
    ml: msg.currentLevel < 1 ? 0 : tankMl(msg.currentLevel, prefs.tankOffsetMm), refillMm: msg.refillLevel };
  emit();
}

// ---------------- shot recording ----------------

let abortedAt = 0;
async function abortShot() {
  abortedAt = Date.now();
  try { await api.requestState('idle'); } catch { /* machine may already be stopping */ }
  toast(state.view === 'setup'
    ? 'Shot stopped. Choose the coffee and profile, tap Continue to brew, then start from the group head.'
    : 'Shot stopped. Start the next shot from the Brew screen.', 7000);
  // Decaid may have recorded the few aborted seconds as a shot; remove that
  // record, but only if it is that short stub.
  setTimeout(async () => {
    try {
      const latest = ((await api.listShots('limit=1')).items || [])[0];
      if (!latest || new Date(latest.timestamp).getTime() < abortedAt - 5000) return;
      const shot = await api.getShot(latest.id);
      const ms = (shot && shot.measurements) || [];
      const secs = ms.length > 1 ? (new Date(ms[ms.length - 1].machine.timestamp) - new Date(ms[0].machine.timestamp)) / 1000 : 0;
      if (secs < 8) await api.deleteShot(latest.id);
    } catch { /* leave it */ }
  }, 4000);
}

function startShot() {
  closeAll(); // the brew screen stays as it is until the shot ends
  // the clock starts with the flow (see recordSample), not with the button
  state.shot = { startedAt: Date.now(), flowAt: null, baseWeight: 0, samples: [] };
  state.view = 'brew';
}

// Stop the shot when the profile's "never longer than" time is up.
function checkMaxTime() {
  const s = state.shot;
  if (s.stoppedForTime) return;
  const prof = state.workflow && state.workflow.profile;
  const max = maxTimeFor(prof && prof.title);
  if (!max || !s.flowAt || (Date.now() - s.flowAt) / 1000 < max) return;
  s.stoppedForTime = true;
  api.requestState('idle').catch(() => {});
  toast(`Stopped at ${max} s, the time limit for ${prof.title}`, 6000);
}

function recordSample() {
  const s = state.shot, m = state.machine;
  if (!s.flowAt) {
    // Before the flow the machine heats the water and Decaid tares the scale:
    // nothing to record yet. The shot (and its weight) starts at the first flow.
    if (!FLOWING.has(m.substate)) return;
    s.flowAt = Date.now();
    // Decaid has tared the scale by now; if it couldn't, count from what is on it
    s.baseWeight = state.scale.connected && state.scale.weight > 1 ? state.scale.weight : 0;
  }
  s.samples.push({
    t: (Date.now() - s.flowAt) / 1000,
    pressure: m.pressure, flow: m.flow, temp: m.mixTemp,
    weight: state.scale.connected ? state.scale.weight - s.baseWeight : null,
    cupFlow: state.scale.connected ? state.scale.weightFlow : null,
    substate: m.substate, frame: m.profileFrame,
  });
}

function finishShot() {
  const shot = state.shot;
  state.shot = null;
  if (!shot || shot.samples.length < 10) return;
  const ctx = (state.workflow && state.workflow.context) || {};
  const stoppedForTime = !!shot.stoppedForTime, baseWeight = shot.baseWeight || 0;
  const finished = { id: null, rpm: rpmNow(), samples: shot.samples, metrics: metrics(shot.samples, ctx), context: { ...ctx }, profile: state.workflow && state.workflow.profile && state.workflow.profile.title, profileData: state.workflow && state.workflow.profile };
  const prev = state.previousShot;
  state.lastShot = { ...finished, previous: prev };
  countShot();
  finished.settled = settleYield(finished, baseWeight);
  if (prefs.dripAuto) autoDrip(finished, stoppedForTime, baseWeight);
  // the suggested grind has been used now
  if (state.selectedBeanId && state.nextGrind[state.selectedBeanId] != null) {
    const ng = { ...state.nextGrind }; delete ng[state.selectedBeanId]; state.nextGrind = ng;
    api.storeSet('nextGrind', ng).catch(() => {});
  }
  state.taste = { rating: 0, balance: 0, body: 2, notes: '', ...goalScore(finished) };
  loadVisStatus();
  if (prefs.skipTaste) {
    // Settings → App → Brewing → Skip the Taste screen
    setTimeout(() => actions.saveNoRating(), 0);
  } else state.view = 'taste';
  // Decaid stores the shot itself; find its id so tasting notes can be attached.
  setTimeout(async () => {
    try {
      const list = await api.listShots('limit=1');
      const latest = list.items && list.items[0];
      if (latest && state.lastShot && state.lastShot.samples === finished.samples) state.lastShot.id = latest.id;
      state.previousShot = finished; // next shot's dashed overlay
      emit();
    } catch { /* keep going without an id */ }
  }, 1500);
}

// Settings → Machine → Calibration → Stop early for drips → Automatic:
// after a weight-stopped shot, move Decaid's multiplier toward zero overshoot.
// The drips keep falling after the machine leaves the shot, so watch the scale for a few more
// seconds (the cup may be lifted off sooner). The Taste screen and the saved shot show what is really in the cup.
// Resolves to the settled yield, or null when the scale was touched.
async function settleYield(shot, baseWeight) {
  let yieldG = shot.metrics && shot.metrics.yield;
  if (yieldG == null || !state.scale.connected) return yieldG;
  const settle = makeSettler(yieldG);
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (!state.scale.connected) break;
    const r = settle(state.scale.weight - baseWeight);
    if (r.state === 'bad') return null;
    yieldG = r.yieldG;
    if (r.state === 'done') break;
  }
  if (yieldG > shot.metrics.yield) {
    shot.metrics.yield = yieldG;
    if (shot.metrics.dose) shot.metrics.ratio = yieldG / shot.metrics.dose;
    if (state.lastShot && state.lastShot.samples === shot.samples) emit();
  }
  return yieldG;
}

async function autoDrip(shot, stoppedForTime, baseWeight) {
  try {
    const yieldG = await shot.settled;
    if (yieldG == null) return; // the scale was touched: learn nothing from this shot
    const cfg = await api.getSettings();
    const r = dripCorrection({ samples: shot.samples, yieldG, target: shot.context.targetYield, current: cfg.weightFlowMultiplier, stoppedForTime });
    if (!r) return;
    if (r.next !== cfg.weightFlowMultiplier) await api.setSettings({ weightFlowMultiplier: r.next });
    savePrefs({ dripLast: { over: +r.over.toFixed(1), mult: r.next } });
    if (r.next !== cfg.weightFlowMultiplier) toast(`Drip stop adjusted to ${r.next.toFixed(1)} s`);
  } catch { /* leave the setting as it is */ }
}

// Visualizer (Decaid's visualizer.reaplugin): is it on and signed in, and
// does it upload every shot by itself?
const VIS = 'visualizer.reaplugin';
export async function loadVisStatus() {
  let v = { connected: false, auto: false };
  try {
    const list = await api.listPlugins();
    const p = (Array.isArray(list) ? list : []).find((x) => x.id === VIS);
    if (p && (p.loaded || p.autoLoad)) {
      const st = await api.pluginSettings(VIS);
      const signed = !!(st && st.Username && (!st.Password || st.Password.isSet !== false));
      v = { connected: signed, auto: signed && st.AutoUpload !== false };
    }
  } catch { /* leave it off */ }
  state.vis = v;
  emit();
  return v;
}
const visIdOf = (s) => { const x = (s && s.annotations && s.annotations.extras) || {}; return x.visualizerId != null ? String(x.visualizerId) : x.visualizer && x.visualizer.shot_id != null ? String(x.visualizer.shot_id) : null; };

// the id Decaid gave the last shot (it is looked up a moment after the shot ends)
async function lastShotId() {
  for (let i = 0; i < 10; i++) {
    if (state.lastShot && state.lastShot.id) return state.lastShot.id;
    await new Promise((r) => setTimeout(r, 700));
  }
  return state.lastShot && state.lastShot.id;
}

// After a save with auto upload on: wait for the plugin to mark the shot as
// uploaded (it stores the Visualizer id on the shot), then say so.
async function watchVisualizer(id) {
  if (!id || !(await loadVisStatus()).auto) return;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, i ? 3000 : 1500));
    try { const vid = visIdOf(await api.getShot(id)); if (vid) { if (state.lastShot && state.lastShot.id === id) state.lastShot.visualizerId = vid; toast('Uploaded to Visualizer ✓', 3500); return; } } catch { /* keep trying */ }
  }
  toast('Not uploaded to Visualizer yet. Check the account in Settings → App → Visualizer.', 5000);
}

// Upload one stored shot now (for when auto upload is off). Returns the Visualizer id.
export async function uploadShot(id) {
  const r = await api.pluginCall(VIS, 'upload', { shotId: id });
  const vid = r && (r.visualizer_id || r.visualizerId || r.id);
  if (!vid) throw new Error((r && (r.detail || r.error)) || 'Visualizer did not answer');
  return String(vid);
}

const rpmNow = () => (state.selectedBeanId ? state.grindRpm[state.selectedBeanId] : undefined) ?? undefined;

// Keep the grinder speed of the shot on the shot, even when it is saved without a rating
async function annotateRpm(id, shot) {
  if (!shot) return;
  await shot.settled;
  const actualYield = shot.metrics && shot.metrics.yield ? +shot.metrics.yield.toFixed(1) : undefined;
  if (shot.rpm == null) { if (actualYield) await api.updateShot(id, { annotations: { actualYield } }); return; }
  let extras = {};
  try { const cur = await api.getShot(id); extras = (cur && cur.annotations && cur.annotations.extras) || {}; } catch { /* write ours only */ }
  await api.updateShot(id, { annotations: { actualYield, extras: { ...extras, sweetspot: { ...(extras.sweetspot || {}), rpm: shot.rpm } } } });
}

async function annotate(id, t, shot) {
  await shot.settled;
  // keep what others stored in extras (the Visualizer plugin keeps its id there)
  let extras = {};
  try { const cur = await api.getShot(id); extras = (cur && cur.annotations && cur.annotations.extras) || {}; } catch { /* write ours only */ }
  await api.updateShot(id, {
    annotations: {
      enjoyment: t.rating ? t.rating * 2 : undefined, // Decaid uses 0–10
      espressoNotes: t.notes || undefined,
      actualYield: shot.metrics && shot.metrics.yield ? +shot.metrics.yield.toFixed(1) : undefined,
      extras: { ...extras, sweetspot: { balance: t.balance, body: t.body, rpm: shot.rpm !== undefined ? shot.rpm : rpmNow() } },
    },
  });
}

// A starting rating from the goals: 5 when every measured goal is met, one
// less for each one missed. Only pre-selected on the Taste screen; nothing is
// saved until the user taps Save.
function goalScore(shot) {
  try {
    const rows = evaluate(shot.metrics, shot.profileData).filter((r) => r.status !== 'na' && !r.advisory);
    if (!rows.length) return {};
    const missed = rows.filter((r) => r.status !== 'ok').length;
    return { rating: Math.max(1, 5 - missed), auto: true, met: rows.length - missed, measured: rows.length };
  } catch { return {}; }
}

export function metrics(samples, ctx = {}) {
  if (!samples || !samples.length) return null;
  // the shot's time ends when the pour stops, not when the machine leaves the shot
  const poured = samples.filter((x) => x.substate !== 'pouringDone');
  const last = poured.length ? poured[poured.length - 1] : samples[samples.length - 1];
  const weights = samples.filter((x) => x.weight != null);
  const yieldG = weights.length ? Math.max(...weights.map((x) => x.weight)) : null;
  const peak = Math.max(...samples.map((x) => x.pressure || 0));
  const pour = samples.find((x) => x.substate === 'pouring');
  const drops = weights.find((x) => x.weight > 0.5);
  const dose = ctx.targetDoseWeight || null;
  return {
    time: last.t,
    yield: yieldG,
    ratio: dose && yieldG ? yieldG / dose : null,
    peak,
    pause: pauseTime(samples),
    // With a scale the preinfusion lasts until the first 0.5 g is in the cup; without one, until the machine
    // itself moves on from its preinfusion steps.
    preinfusion: drops ? drops.t : pour ? pour.t : null,
    preSource: drops ? 'cup' : 'machine',
    firstDrops: drops ? drops.t : null,
    dose,
  };
}

// ---------------- actions ----------------

// The flow is strictly Coffee → Brew → Taste → (next shot) Coffee.
export const actions = {
  continueToBrew() {
    if (state.view === 'setup' && readiness().ok) set({ view: 'brew' });
  },
  // Brew → back to Coffee is allowed only before the shot starts.
  backToCoffee() {
    if (state.view === 'brew' && !state.shot) set({ view: 'setup' });
  },
  // Leaving Taste starts a new shot: coffee and profile must be chosen again.
  nextShot() {
    set({ view: 'setup', selectedBeanId: null, selectedProfileId: null, yieldFromProfile: null, recipe: null, filled: {} });
    loadLastShots();
  },

  async tare() {
    try {
      await api.tare();
      // Tare also zeroes the scale's own timer. Some scales have none: that is fine.
      await api.resetScaleTimer().catch(() => {});
      toast('Scale tared');
    }
    catch (e) { toast(e.status === 404 ? 'No scale connected' : e.status === 400 ? 'Tare is blocked during a shot' : 'Could not tare: ' + e.message); }
  },

  // Single tap on Flush / Hot water / Steam: start it, or stop it if running.
  // A DE1 with a group head controller (GHC) only starts these from the group
  // head; the tablet can stop them but not start them.
  async toggle(kind) {
    const target = KIND_TO_STATE[kind];
    const running = state.machine.state === target || (kind === 'steam' && state.machine.state === 'steamRinse');
    try {
      if (running) { await api.requestState('idle'); return; }
      if (kind === 'steam' && state.workflow && state.workflow.steamSettings && state.workflow.steamSettings.targetTemperature === 0) { toast('Steam is disabled because the steam heater is off. Turn it on in Settings → Machine → Steam.', 6000); return; }
      const before = state.machine.state;
      await api.requestState(target);
      // If the machine did not change state, it was not allowed to start from here.
      setTimeout(() => {
        if (state.machine.state === before && state.machine.state !== target) {
          toast(state.ghc
            ? `Start ${kind === 'water' ? 'hot water' : kind} from the group head. With a group head controller the tablet can stop it but not start it.`
            : `The machine did not start ${kind === 'water' ? 'hot water' : kind} (it is ${state.machine.state}).`, 6000);
        }
      }, 1500);
    } catch (e) { toast('Machine refused: ' + e.message); }
  },

  async sleep() {
    try { await api.requestState('sleeping'); toast('Machine going to sleep'); } catch (e) { toast(e.message); }
  },

  // Choosing a coffee loads the recipe of its last shot (profile, grind, dose,
  // yield). A coffee with no shots yet starts empty: the user sets all of it.
  async selectBean(id) {
    const b = state.beans.find((x) => x.id === id);
    if (!b) return;
    const coffee = { coffeeName: b.name, coffeeRoaster: b.roaster, beanBatchId: b.batch ? b.batch.id : undefined };
    set({ selectedBeanId: id, selectedProfileId: null, yieldFromProfile: null, recipe: { kind: 'loading' }, filled: {} });
    let last = state.lastByBean[id];
    try { last = await lastShotOf(b) || null; state.lastByBean = { ...state.lastByBean, [id]: last }; } catch { /* use what we had */ }
    if (state.selectedBeanId !== id) return; // user picked another coffee meanwhile
    loadLastInfo(id, last);
    return applyRecipe(b, coffee, last);
  },
};

// Shot history: fix what was set before a shot (grind, dose, grinder speed) when it was not written down right.
// It changes the shot itself on the machine. Brew setup's grind advice reads the coffee's last shot, so that is updated too.
export async function fixShotSetup(shot, fix) {
  const old = (shot.workflow && shot.workflow.context) || {};
  const context = {};
  if (fix.grind != null) context.grinderSetting = (Math.round(fix.grind * 10) / 10).toFixed(1);
  if (fix.dose != null) context.targetDoseWeight = Math.round(fix.dose * 10) / 10;
  const extras = (shot.annotations && shot.annotations.extras) || {};
  const rpm = fix.rpm != null ? Math.max(0, Math.round(+fix.rpm)) : null;
  const patch = {};
  if (Object.keys(context).length) patch.workflow = { context };
  if (rpm != null) patch.annotations = { extras: { ...extras, sweetspot: { ...(extras.sweetspot || {}), rpm } } };
  if (!Object.keys(patch).length) return shot;
  await api.updateShot(shot.id, patch);
  if (context.targetDoseWeight != null) loadBagLeft();
  const fixed = {
    ...shot,
    workflow: { ...(shot.workflow || {}), context: { ...old, ...context } },
    annotations: patch.annotations ? { ...(shot.annotations || {}), ...patch.annotations } : shot.annotations,
  };
  // The advice on Brew setup: the coffee's last shot is this one
  const beanId = Object.keys(state.lastByBean).find((k) => state.lastByBean[k] && state.lastByBean[k].id === shot.id);
  if (beanId) {
    state.lastByBean = { ...state.lastByBean, [beanId]: { ...state.lastByBean[beanId], workflow: fixed.workflow, annotations: fixed.annotations } };
    // the form still holds the old last-shot values (not changed by the user, no "use next" hint): carry the fix over
    if (state.selectedBeanId === beanId && state.recipe && state.recipe.kind === 'last') {
      const cur = ctxOf(), patchCtx = {};
      if (context.grinderSetting != null && String(cur.grinderSetting) === String(old.grinderSetting) && !state.recipe.nextGrind) patchCtx.grinderSetting = context.grinderSetting;
      if (context.targetDoseWeight != null && +cur.targetDoseWeight === +old.targetDoseWeight) patchCtx.targetDoseWeight = context.targetDoseWeight;
      if (Object.keys(patchCtx).length) patchContext(patchCtx);
    }
    emit();
  }
  return fixed;
}

// The numbers of the coffee's last shot (time, yield) for Brew setup: the grind advice and the last-shot panel.
async function loadLastInfo(beanId, last) {
  if (!last || !last.id) return;
  if (state.lastInfo && state.lastInfo.shotId === last.id) return;
  try {
    const full = await api.getShot(last.id);
    const sh = shotToSeries(full);
    state.lastInfo = { beanId, shotId: last.id, metrics: sh ? sh.metrics : null };
    emit();
  } catch { /* no numbers: the panel shows dashes and there is no advice */ }
}

async function applyRecipe(b, coffee, last, again = false) {
  const id = b.id;
  {
    const wf = last && last.workflow, lc = (wf && wf.context) || {};
    if (!wf || !wf.profile) {
      // new coffee: assume nothing
      state.recipe = { kind: 'new' };
      state.workflow = { ...(state.workflow || {}), context: { ...ctxOf(), ...coffee, grinderSetting: '', targetDoseWeight: 0, targetYield: 0 } };
      emit(); pushContext();
      return;
    }
    const match = state.profiles.find((p) => p.profile && p.profile.title === wf.profile.title);
    const grind = !again && state.nextGrind[id] != null ? state.nextGrind[id] : lc.grinderSetting;
    const context = { ...ctxOf(), ...coffee, grinderSetting: grind != null ? String(grind) : '', targetDoseWeight: lc.targetDoseWeight || 0, targetYield: lc.targetYield || 0 };
    state.selectedProfileId = match ? match.id : 'last-shot';
    state.yieldFromProfile = +wf.profile.target_weight || null;
    state.recipe = { kind: 'last', again, date: last.timestamp, profileTitle: wf.profile.title, nextGrind: !again && state.nextGrind[id] != null };
    state.filled = { grind: true, dose: true, yield: true };
    state.workflow = { ...(state.workflow || {}), profile: wf.profile, context };
    emit();
    try { state.workflow = await api.updateWorkflow({ profile: wf.profile, context }); emit(); }
    catch (e) { toast('Could not load the last recipe: ' + e.message); }
  }
}

const actions2 = {

  async reloadProfiles() { await loadProfiles(); },

  clearBean() { set({ selectedBeanId: null, selectedProfileId: null, yieldFromProfile: null, recipe: null, filled: {} }); },

  // dial-in helper: use this grind the next time this coffee is chosen
  async setNextGrind(v) {
    const id = state.selectedBeanId;
    if (!id) return;
    state.nextGrind = { ...state.nextGrind, [id]: +(+v).toFixed(1) };
    emit();
    api.storeSet('nextGrind', state.nextGrind).catch(() => {});
  },

  // "New bag": the count starts again from now, at the full bag weight. Undo puts the old start back.
  async newBag(beanId, grams) {
    const b = state.beans.find((x) => x.id === beanId);
    if (!b || !b.batch || !(+b.batch.weight > 0)) return;
    const prev = state.bagStart[beanId];
    const save = async (rec) => {
      const o = { ...state.bagStart };
      if (rec) o[beanId] = rec; else delete o[beanId];
      state.bagStart = o;
      await api.storeSet('bags', o).catch((e) => toast('Could not save the new bag: ' + e.message));
      await loadBagLeft();
    };
    const start = grams > 0 ? Math.round(grams) : Math.round(+b.batch.weight);
    await save({ batchId: b.batch.id, since: new Date().toISOString(), start });
    toast(`New bag started · ${start} g`, 6000, { label: 'Undo', fn: () => save(prev) });
  },

  // "Bag finished": marks the bag as empty by hand, until New bag. Undo puts the old state back.
  async bagFinished(beanId) {
    const b = state.beans.find((x) => x.id === beanId);
    if (!b || !b.batch || !(+b.batch.weight > 0)) return;
    const prev = state.bagStart[beanId];
    const save = async (rec) => {
      const o = { ...state.bagStart };
      if (rec) o[beanId] = rec; else delete o[beanId];
      state.bagStart = o;
      await api.storeSet('bags', o).catch((e) => toast('Could not save: ' + e.message));
      await loadBagLeft();
    };
    await save({ ...(prev && prev.batchId === b.batch.id ? prev : {}), batchId: b.batch.id, finished: true });
    toast(`${b.name} marked as finished`, 6000, { label: 'Undo', fn: () => save(prev) });
  },

  setGrindRpm(v) {
    const id = state.selectedBeanId;
    if (!id) return;
    state.grindRpm = { ...state.grindRpm, [id]: Math.max(0, Math.round(+v)) };
    emit();
    api.storeSet('grindRpm', state.grindRpm).catch(() => {});
  },

  // Tags are optional: a coffee has one tag or none.
  async setBeanTag(beanId, tagId) {
    const o = { ...state.coffeeTags.owners };
    if (tagId && state.coffeeTags.tags.some((t) => t.id === tagId)) o[beanId] = tagId; else delete o[beanId];
    if (JSON.stringify(o) === JSON.stringify(state.coffeeTags.owners)) return;
    state.coffeeTags = { ...state.coffeeTags, owners: o };
    await saveCoffeeTags();
  },

  // Creates a tag (id null) or changes one; returns its id.
  async saveTag(id, name, color) {
    const tags = state.coffeeTags.tags.slice();
    const i = tags.findIndex((t) => t.id === id);
    const tag = { id: i >= 0 ? id : newTagId(), name: name.trim(), color };
    if (i >= 0) tags[i] = tag; else tags.push(tag);
    state.coffeeTags = { ...state.coffeeTags, tags };
    await saveCoffeeTags();
    return tag.id;
  },

  async deleteTag(id) {
    const owners = Object.fromEntries(Object.entries(state.coffeeTags.owners).filter(([, t]) => t !== id));
    state.coffeeTags = { tags: state.coffeeTags.tags.filter((t) => t.id !== id), owners };
    await saveCoffeeTags();
  },

  async addBean(form) {
    try {
      const bean = await api.createBean(beanFields(form));
      const batch = batchFields(form);
      if (Object.keys(batch).length) await api.createBatch(bean.id, batch);
      await actions.setBeanTag(bean.id, form.tagId);
      await loadBeans();
      actions.selectBean(bean.id);
      toast('Coffee added');
    } catch (e) { toast('Could not add coffee: ' + e.message); }
  },

  async editBean(id, form) {
    const b = state.beans.find((x) => x.id === id);
    if (!b) return;
    try {
      await api.updateBean(id, beanFields(form, true));
      const batch = batchFields(form);
      if (b.batch && Object.keys(batch).length) await api.updateBatch(b.batch.id, batch);
      else if (!b.batch && Object.keys(batch).length) await api.createBatch(id, batch);
      await actions.setBeanTag(id, form.tagId);
      await loadBeans();
      if (state.selectedBeanId === id) actions.selectBean(id); // keep the machine's coffee name in step
      toast('Coffee updated');
    } catch (e) { toast('Could not update the coffee: ' + e.message); }
  },

  async deleteBean(id) {
    try {
      await api.deleteBean(id);
      if (state.selectedBeanId === id) state.selectedBeanId = null;
      await actions.setBeanTag(id, null);
      await loadBeans();
      toast('Coffee deleted');
    } catch (e) { toast('Could not delete the coffee: ' + e.message); }
  },

  nudge(field, dir) {
    const ctx = ctxOf();
    if (field === 'grind') {
      const cur = parseFloat(ctx.grinderSetting);
      const next = round((Number.isFinite(cur) ? cur : 0) + dir * 0.1, 0.1);
      patchContext({ grinderSetting: next.toFixed(1) });
    } else if (field === 'dose') {
      patchContext({ targetDoseWeight: round(clamp((ctx.targetDoseWeight || 18) + dir * 0.1, 5, 30), 0.1) });
    } else if (field === 'yield') {
      patchContext({ targetYield: round(clamp((ctx.targetYield || 36) + dir * 0.5, 0, 120), 0.1) });
    }
  },

  // exact values from the grind dial / dose and yield drums
  setGrind(v) { patchContext({ grinderSetting: round(clamp(v, -10, 100), 0.1).toFixed(1) }); }, // can go below 0
  setDose(v) { patchContext({ targetDoseWeight: round(clamp(v, 0, 40), 0.1) }); },
  setYield(v) { patchContext({ targetYield: round(clamp(v, 0, 150), 0.1) }); },

  resetYieldToProfile() {
    if (state.yieldFromProfile) patchContext({ targetYield: state.yieldFromProfile });
  },

  setRatio(r) {
    const dose = ctxOf().targetDoseWeight || 18;
    patchContext({ targetYield: round(dose * r, 0.1) });
  },

  doseFromScale() {
    if (!state.scale.connected) return toast('No scale connected');
    patchContext({ targetDoseWeight: round(state.scale.weight, 0.1) });
  },

  async selectProfile(id) {
    const p = state.profiles.find((x) => x.id === id);
    if (!p) return;
    state.selectedProfileId = id;
    // The target yield starts from the profile's own target weight; the user can
    // change it on the Coffee screen. Decaid stops the shot at the workflow's
    // targetYield, so that value is what counts, whatever the profile says.
    const profileYield = +p.profile.target_weight || 0;
    state.yieldFromProfile = profileYield || null;
    const context = { ...ctxOf() };
    if (profileYield > 0) { context.targetYield = profileYield; state.filled.yield = true; }
    if (typeof context.targetYield !== 'number') context.targetYield = 0;
    // Grind, dose and yield follow the last shot of this coffee with this profile.
    // No such shot: keep the current grind and dose, and the yield from the profile.
    const bean = state.selectedBeanId && state.beans.find((x) => x.id === state.selectedBeanId);
    if (bean) {
      const prev = await lastShotOfProfile(bean, p.profile.title);
      if (state.selectedProfileId !== id) return; // user chose another profile meanwhile
      const lc = (prev && prev.workflow && prev.workflow.context) || null;
      if (lc) {
        const ng = state.nextGrind[bean.id];
        const grind = ng != null ? ng : lc.grinderSetting;
        if (grind != null && grind !== '') { context.grinderSetting = String(grind); state.filled.grind = true; }
        if (lc.targetDoseWeight) { context.targetDoseWeight = lc.targetDoseWeight; state.filled.dose = true; }
        if (lc.targetYield) { context.targetYield = lc.targetYield; state.filled.yield = true; }
        const rpm = prev.annotations && prev.annotations.extras && prev.annotations.extras.sweetspot && prev.annotations.extras.sweetspot.rpm;
        if (rpm) { state.grindRpm = { ...state.grindRpm, [bean.id]: rpm }; api.storeSet('grindRpm', state.grindRpm).catch(() => {}); }
        state.recipe = { kind: 'last', again: false, date: prev.timestamp, profileTitle: p.profile.title, nextGrind: ng != null };
      }
    }
    state.workflow = { ...(state.workflow || {}), profile: p.profile, context };
    emit();
    try { state.workflow = await api.updateWorkflow({ profile: p.profile, context }); emit(); }
    catch (e) { toast('Could not load profile: ' + e.message); }
  },

  // Decaid names a profile by a hash of its content, so saving an edit gives it a new id and the old one is gone.
  // Whatever pointed at the old id (a favorite slot, the shot's profile) must follow it.
  async remapProfileId(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return;
    if (state.selectedProfileId === oldId) state.selectedProfileId = newId;
    if (!state.quickProfiles.includes(oldId)) return;
    state.quickProfiles = state.quickProfiles.map((id) => (id === oldId ? newId : id)).filter((id, i, a) => a.indexOf(id) === i);
    emit();
    try { await api.storeSet('quickProfiles', state.quickProfiles); } catch (e) { toast('Could not save favorites'); }
  },

  // Decaid keeps its own copy of the profile in the workflow, and that copy is what the machine runs.
  // After an edit is saved, send the new version there too when the edited profile is the one loaded.
  // Only the profile goes: grind, dose and yield stay as they are. Returns false (with a toast) when it failed.
  async syncWorkflowProfile(oldId, oldTitle, rec) {
    if (!rec || !rec.profile) return true;
    const wfp = state.workflow && state.workflow.profile;
    const loaded = state.selectedProfileId === oldId || state.selectedProfileId === rec.id || (wfp && wfp.title === oldTitle);
    if (!loaded) return true;
    state.workflow = { ...(state.workflow || {}), profile: rec.profile };
    emit();
    try { state.workflow = await api.updateWorkflow({ profile: rec.profile }); emit(); return true; }
    catch (e) { toast('Saved, but the machine still has the old profile: ' + e.message + '. Tap the profile again to load it.', 6000); return false; }
  },

  async setQuickSlot(index, profileId) {
    pruneFavorites();
    const q = state.quickProfiles.slice();
    if (profileId) q[index] = profileId; else q.splice(index, 1);
    state.quickProfiles = q.filter(Boolean).slice(0, 6);
    emit();
    try { await api.storeSet('quickProfiles', state.quickProfiles); } catch (e) { toast('Could not save favorites'); }
  },

  // Drag a favorite to a new place: it is inserted there and the others shift along.
  async moveQuickSlot(from, to) {
    pruneFavorites();
    const q = state.quickProfiles.slice();
    if (from === to || from < 0 || to < 0 || from >= q.length || to >= q.length) return;
    q.splice(to, 0, q.splice(from, 1)[0]);
    state.quickProfiles = q;
    emit();
    try { await api.storeSet('quickProfiles', state.quickProfiles); } catch (e) { toast('Could not save favorites'); }
  },

  // settings sheets
  async saveFlush({ targetTemperature, flow, duration }) {
    await saveWorkflow({ rinseData: { ...((state.workflow || {}).rinseData || {}), targetTemperature, flow, duration } }, 'Flush settings saved');
  },
  // The machine stops hot water at the volume or the time, whichever comes first, so the one
  // we don't use is set to a backstop that never gets there first (the time is one byte: max 255).
  async saveHotWater({ targetTemperature, volume, flow, byTime = false, duration = 20 }) {
    savePrefs({ waterMode: byTime ? 'time' : 'volume', waterVolume: volume });
    const send = byTime ? { volume: 500, duration } : { volume, duration: Math.min(255, Math.ceil(volume / flow * 1.5) + 5) };
    await saveWorkflow({ hotWaterData: { ...((state.workflow || {}).hotWaterData || {}), targetTemperature, flow, ...send } }, 'Hot water settings saved');
  },
  // the steam heater is on when its set point is above 0 (Decaid writes 0 °C to the machine to switch it off)
  async setSteamHeater(on) {
    const ss = (state.workflow && state.workflow.steamSettings) || {};
    if (on) await saveWorkflow({ steamSettings: { ...ss, targetTemperature: prefs.steamTempOn || 150 } }, 'Steam heater on');
    else {
      if (ss.targetTemperature) savePrefs({ steamTempOn: ss.targetTemperature });
      await saveWorkflow({ steamSettings: { ...ss, targetTemperature: 0 } }, 'Steam heater off');
    }
  },
  async saveSteam({ targetTemperature, duration, flow }) {
    await saveWorkflow({ steamSettings: { targetTemperature, duration, flow } }, 'Steam settings saved');
  },

  // Save with rating: store the rating and notes on the shot (Decaid has
  // already stored the shot itself). With auto upload on, the plugin sends it.
  async saveTaste() {
    const shot = state.lastShot;
    const t = state.taste || {};
    const id = shot && (shot.id || await lastShotId());
    if (id) {
      try {
        await annotate(id, t, shot);
        toast('Shot saved with rating');
        if (!shot.visualizerId) watchVisualizer(id);
      } catch (e) { toast('Could not save the rating: ' + e.message); }
    } else {
      toast('The machine has not stored this shot yet, so the rating was not saved');
    }
    actions.nextShot();
  },

  // Save without rating: keep the shot as Decaid stored it, no score or notes.
  async saveNoRating() {
    const shot = state.lastShot;
    toast('Shot saved without rating');
    actions.nextShot();
    const id = shot && (shot.id || await lastShotId());
    if (id) await annotateRpm(id, shot).catch(() => {});
    if (id && !shot.visualizerId) watchVisualizer(id);
  },

  // Upload button on the Taste screen (auto upload off): save the rating
  // first so it goes along, then upload.
  async uploadLastShot() {
    const shot = state.lastShot;
    if (!shot || shot.uploading) return;
    shot.uploading = true; emit();
    try {
      const id = shot.id || await lastShotId();
      if (!id) throw new Error('the machine has not stored this shot yet');
      await annotate(id, state.taste || {}, shot);
      shot.visualizerId = await uploadShot(id);
      toast('Uploaded to Visualizer ✓', 3500);
    } catch (e) { toast('Could not upload: ' + e.message, 6000); }
    shot.uploading = false; emit();
  },

  loadVisStatus,
};
Object.assign(actions, actions2);

// Coffee form → Decaid bean / batch. `clear` sends nulls so an edit can empty a field.
const list = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
function beanFields(f, clear = false) {
  const v = (x) => (x && String(x).trim()) || (clear ? null : undefined);
  const alt = String(f.altitude || '').match(/\d+/g);
  return {
    name: f.name.trim(),
    roaster: (f.roaster || '').trim() || 'Unknown',
    processing: v(f.processing), country: v(f.country), region: v(f.region), producer: v(f.producer), notes: v(f.notes),
    variety: list(f.variety).length ? list(f.variety) : (clear ? [] : undefined),
    altitude: alt ? alt.slice(0, 2).map(Number) : (clear ? [] : undefined),
    decaf: f.decaf || undefined,
  };
}
function batchFields(f) {
  const out = {};
  if (f.roastDate) out.roastDate = new Date(f.roastDate).toISOString();
  if (f.roastLevel) out.roastLevel = f.roastLevel.trim();
  if (+f.weight > 0) out.weight = +f.weight;
  return out;
}

function ctxOf() { return (state.workflow && state.workflow.context) || {}; }

// Sends the whole context (not just the changed fields), so nothing depends on
// whether the gateway merges or replaces it. targetYield must be a number.
const pushContext = debounce(async () => {
  const context = { ...ctxOf() };
  if (typeof context.targetYield !== 'number') context.targetYield = 0;
  try { state.workflow = await api.updateWorkflow({ context }); emit(); }
  catch (e) { toast('Could not update the machine: ' + e.message); }
}, 400);

function patchContext(patch) {
  // anything the user sets counts as set for a new coffee
  if ('grinderSetting' in patch) state.filled.grind = true;
  if ('targetDoseWeight' in patch) state.filled.dose = true;
  if ('targetYield' in patch) state.filled.yield = true;
  // update the screen now, send to the machine shortly after (steppers get tapped fast)
  state.workflow = { ...(state.workflow || {}), context: { ...ctxOf(), ...patch } };
  emit();
  pushContext();
}

async function saveWorkflow(patch, okMsg) {
  try { state.workflow = await api.updateWorkflow(patch); emit(); toast(okMsg); }
  catch (e) { toast('Could not save: ' + e.message); }
}

// Readiness check for "Continue to brew".
export function readiness() {
  const reasons = [];
  if (!state.selectedBeanId) reasons.push('choose a coffee');
  if (!state.selectedProfileId) reasons.push('choose a profile');
  if (state.recipe && state.recipe.kind === 'loading') reasons.push('loading the last recipe');
  if (state.selectedBeanId && state.recipe && state.recipe.kind === 'new') {
    const f = state.filled, miss = [!f.grind && 'grind', !f.dose && 'dose', !f.yield && 'target yield'].filter(Boolean);
    if (miss.length) reasons.push('set ' + miss.join(', '));
  }
  const g = state.machine.groupTemp, tank = state.tank.ml;
  if (!(g >= prefs.minGroupTemp)) reasons.push(`group head below ${tdeg(prefs.minGroupTemp)}`);
  if (tank != null && tank < prefs.minTankMl) reasons.push(`water below ${prefs.minTankMl} ml`);
  if (prefs.requireScale && !state.scale.connected) reasons.push('scale not connected');
  if (['sleeping', 'booting', 'error', 'needsWater'].includes(state.machine.state)) reasons.push(`machine is ${state.machine.state}`);
  return { ok: reasons.length === 0, reasons };
}
