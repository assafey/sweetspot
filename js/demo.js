// Simulated DE1 + scale with the same interface as the live client in api.js.
// Used with ?demo, so the skin can be designed and tested without a machine.

const lerp = (pts, t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const [t0, v0] = pts[i - 1], [t1, v1] = pts[i];
      return v0 + (v1 - v0) * (t - t0) / (t1 - t0);
    }
  }
  return pts[pts.length - 1][1];
};

// Rough GAS Balance shape: flow preinfusion, then ~7.5 bar.
const P = [[0, 0], [2, .3], [4, 1], [6, 1.7], [7, 3], [8, 5.5], [9, 7.4], [10, 7.7], [15, 7.5], [40, 7.5]];
const F = [[0, 0], [1, 4], [2, 5.6], [4, 6.2], [6, 6.5], [7, 6.4], [8, 5], [9, 3], [10, 2], [12, 1.3], [15, 1.6], [20, 2.4], [40, 2.8]];
const W = [[0, 0], [7, 0], [8, .6], [9, 1.3], [10, 1.6], [11, 1.9], [12, 1.4], [15, 1.5], [20, 2.4], [40, 2.7]];
const T = [[0, 90], [.3, 83], [2, 83], [5, 86], [8, 88], [10, 89], [40, 89.5]];

const uuid = () => Math.random().toString(36).slice(2, 10);
const daysAgo = (d) => new Date(Date.now() - d * 86400000).toISOString();

function profile(title, steps) {
  return { version: '2', title, author: 'Decent', beverage_type: 'espresso', target_weight: 36, target_volume: 0, tank_temperature: 0, steps };
}
const step = (name, pump, value, seconds, transition = 'fast', temperature = 90) =>
  ({ name, pump, [pump]: value, seconds, transition, temperature, sensor: 'coffee' });

const PROFILES = [
  profile('GAS Single', [step('Preinfusion', 'flow', 6, 8), step('Pour', 'pressure', 8, 30, 'smooth')]),
  profile('GAS Balance', [step('Preinfusion', 'flow', 6, 8), step('Preinfusion cont', 'pressure', 2, 8), step('Ramp up', 'pressure', 7.5, 4, 'smooth'), step('Infusion', 'pressure', 7.5, 10), step('Decline', 'pressure', 5.5, 10, 'smooth'), step('Hold', 'flow', 2, 20)]),
  profile('Londinium', [step('Fill', 'flow', 8, 4), step('Soak', 'pressure', 3, 10), step('Lever', 'pressure', 9, 4, 'smooth'), step('Decline', 'pressure', 5, 25, 'smooth')]),
  profile('Bitterless', [step('Preinfusion', 'flow', 4, 10), step('Pour', 'flow', 2.2, 30)]),
  profile('Adaptive v2', [step('Preinfusion', 'flow', 7, 6), step('Rise', 'pressure', 9, 4, 'smooth'), step('Adapt', 'flow', 2, 30, 'smooth')]),
  profile('Blooming espresso', [step('Fill', 'flow', 4, 6), step('Bloom', 'flow', 0, 30), step('Pour', 'pressure', 9, 30, 'smooth')]),
].map((p, i) => ({ id: `profile:demo${i}`, profile: p, visibility: 'visible' }));

export function createDemo() {
  const listeners = { machine: new Set(), scale: new Set(), water: new Set(), app: new Set() };
  const devs = [{ id: 'sc1', name: 'Felicita Arc', type: 'scale', state: 'connected' }, { id: 'sc2', name: 'Decent Scale', type: 'scale', state: 'disconnected' }];
  const vis = { loaded: false, pw: '', s: { AutoUpload: true, LengthThreshold: 5, BackSync: false } };
  const cal = { flow: 1.0 };
  const dset = { chargingMode: 'longevity', weightFlowMultiplier: 1.0 };
  const presence = { userPresenceEnabled: true, sleepTimeoutMinutes: 30, keepAwakeUntil: null, schedules: [{ id: 'w1', time: '07:00', daysOfWeek: [1, 2, 3, 4, 5], enabled: true, keepAwakeFor: 120 }] };
  const store = new Map([['quickProfiles', PROFILES.slice(0, 5).map((p) => p.id)]]);
  const beans = [
    { id: 'b1', name: 'Ethiopia Guji Hambela', roaster: 'Local roastery', processing: 'washed', roastLevel: 'light', roastDays: 12 },
    { id: 'b2', name: 'Colombia El Paraíso', roaster: 'Local roastery', processing: 'thermal shock', roastLevel: 'medium', roastDays: 20 },
    { id: 'b3', name: 'Brazil Cerrado', roaster: 'Local roastery', processing: 'natural', roastLevel: 'medium-dark', roastDays: 9 },
  ];
  const batches = Object.fromEntries(beans.map((b) => [b.id, [{ id: 'batch-' + b.id, beanId: b.id, roastDate: daysAgo(b.roastDays), roastLevel: b.roastLevel }]]));
  let workflow = {
    id: 'wf', name: 'Sweetspot',
    profile: PROFILES[1].profile,
    context: { targetDoseWeight: 18, targetYield: 36.5, grinderSetting: '1.4', coffeeName: beans[0].name, coffeeRoaster: beans[0].roaster, beanBatchId: 'batch-b1' },
    steamSettings: { targetTemperature: 160, duration: 40, flow: 1.5 },
    hotWaterData: { targetTemperature: 40, volume: 10, duration: 30, flow: 4 },
    rinseData: { targetTemperature: 90, duration: 10, flow: 6 },
  };
  const shots = [];
  const m = { state: 'idle', substate: 'idle', pressure: 0, flow: 0, group: 78, steamT: 150 };
  let weight = 0, tankMm = 12, run = null; // run: { kind, t0, until }

  // one finished shot for the "previous shot" overlay
  shots.push(makeShot(22, -3600));
  // the demo's history: one earlier shot of the first coffee
  shots[0].workflow = { ...shots[0].workflow, context: { ...shots[0].workflow.context, coffeeName: 'Ethiopia Guji Hambela', grinderSetting: '1.4', targetDoseWeight: 18, targetYield: 40 } };
  shots[0].timestamp = new Date(Date.now() - 2 * 86400000).toISOString();

  function makeShot(seconds, offsetS = 0) {
    const t0 = Date.now() + offsetS * 1000;
    const measurements = [];
    let w = 0;
    for (let t = 0; t <= seconds; t += 0.2) {
      w += lerp(W, t) * 0.2;
      measurements.push({
        machine: { timestamp: new Date(t0 + t * 1000).toISOString(), state: { state: 'espresso', substate: t < 7 ? 'preinfusion' : 'pouring' }, pressure: lerp(P, t), flow: lerp(F, t), mixTemperature: lerp(T, t), groupTemperature: lerp(T, t) + .3 },
        scale: { timestamp: new Date(t0 + t * 1000).toISOString(), weight: w, weightFlow: lerp(W, t) },
      });
    }
    return { id: 'shot-' + uuid(), timestamp: new Date(t0).toISOString(), measurements, workflow: structuredClone(workflow), annotations: {} };
  }

  const emit = (set, msg) => set.forEach((fn) => fn(msg));

  setInterval(() => {
    const now = Date.now();
    let mix = m.group - 1.5;
    if (run && run.kind === 'espresso') {
      const t = (now - run.t0) / 1000;
      m.state = 'espresso';
      m.substate = t < 7 ? 'preinfusion' : 'pouring';
      m.pressure = lerp(P, t) + (Math.random() - .5) * .08;
      m.flow = lerp(F, t) + (Math.random() - .5) * .08;
      mix = lerp(T, t);
      weight += lerp(W, t) * 0.1;
      run.samples.push({ t, pressure: m.pressure, flow: m.flow, mix, weight });
      if (weight >= (workflow.context.targetYield || 36) - 0.4 || t > 45) {
        const shot = makeShot(t);
        shots.unshift(shot);
        run = null;
        m.state = 'idle'; m.substate = 'idle'; m.pressure = 0; m.flow = 0;
        tankMm = Math.max(0, tankMm - 1.6);
      }
    } else if (run && now < run.until) {
      m.state = run.kind; m.substate = 'pouring';
      m.flow = run.kind === 'flush' ? workflow.rinseData.flow : run.kind === 'hotWater' ? workflow.hotWaterData.flow : workflow.steamSettings.flow;
      m.pressure = run.kind === 'steam' ? 1.8 : .4;
      if (run.kind === 'hotWater') weight += m.flow * 0.1;
    } else if (run) {
      tankMm = Math.max(0, tankMm - (run.kind === 'steam' ? .5 : 1));
      run = null; m.state = 'idle'; m.substate = 'idle'; m.pressure = 0; m.flow = 0;
    }
    if (m.group < 90) m.group = Math.min(90, m.group + 0.03);
    emit(listeners.machine, {
      timestamp: new Date().toISOString(), state: { state: m.state, substate: m.substate },
      flow: m.flow, pressure: m.pressure, targetFlow: 0, targetPressure: 0,
      mixTemperature: mix, groupTemperature: m.group, targetMixTemperature: 90, targetGroupTemperature: 90,
      profileFrame: 0, steamTemperature: m.steamT,
    });
    emit(listeners.scale, { timestamp: new Date().toISOString(), weight: weight + (Math.random() - .5) * .02, batteryLevel: 80 });
  }, 100);
  setInterval(() => emit(listeners.water, { currentLevel: tankMm, refillLevel: 8 }), 1000);

  const sub = (set, fn, first) => { set.add(fn); if (first) setTimeout(() => fn(first()), 50); return { close: () => set.delete(fn) }; };
  const ok = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 60));

  return {
    mode: 'demo',
    machineState: () => ok({ state: { state: m.state, substate: m.substate } }),
    machineInfo: () => ok({ model: 'DE1XL', GHC: true, version: 'demo' }),
    requestState: (s) => {
      if (s === 'idle') { run = null; m.state = 'idle'; m.substate = 'idle'; m.pressure = 0; m.flow = 0; return ok({}); }
      if (s === 'espresso') { weight = 0; run = { kind: 'espresso', t0: Date.now(), samples: [] }; return ok({}); }
      const secs = s === 'flush' ? workflow.rinseData.duration : s === 'hotWater' ? workflow.hotWaterData.volume / workflow.hotWaterData.flow : workflow.steamSettings.duration || 60;
      run = { kind: s, t0: Date.now(), until: Date.now() + secs * 1000 };
      return ok({});
    },
    waterLevels: () => ok({ currentLevel: tankMm, refillLevel: 8 }),
    tare: () => { weight = 0; return ok({}); },
    getWorkflow: () => ok(workflow),
    updateWorkflow: (patch) => {
      const old = workflow;
      workflow = { ...old, ...patch };
      for (const k of ['context', 'steamSettings', 'hotWaterData', 'rinseData']) if (patch[k]) workflow[k] = { ...old[k], ...patch[k] };
      listeners.app.forEach((fn) => fn({ event: 'workflow.updated', data: { workflow } }));
      return ok(workflow);
    },
    listBeans: () => ok(beans.map(({ roastDays, roastLevel, ...b }) => b)),
    listBatches: (id) => ok(batches[id] || []),
    createBean: (b) => { const nb = { id: 'b' + uuid(), ...b }; beans.push({ ...nb, roastDays: 0 }); return ok(nb); },
    updateBean: (id, p) => { const b = beans.find((x) => x.id === id); Object.assign(b, p); return ok(b); },
    updateBatch: (id, p) => { const b = Object.values(batches).flat().find((x) => x.id === id); Object.assign(b, p); return ok(b); },
    deleteBean: (id) => { const i = beans.findIndex((x) => x.id === id); if (i >= 0) beans.splice(i, 1); delete batches[id]; return ok({}); },
    createBatch: (id, b) => { const nb = { id: 'batch-' + uuid(), beanId: id, ...b }; (batches[id] = batches[id] || []).push(nb); return ok(nb); },
    listProfiles: () => ok(PROFILES.map((r) => ({ isDefault: !String(r.id).startsWith('pp'), ...r }))),
    createProfile: (b) => { const r = { id: 'pp' + uuid(), profile: b.profile, parentId: b.parentId, isDefault: false }; PROFILES.push(r); return ok(r); },
    updateProfile: (id, b) => { const r = PROFILES.find((x) => x.id === id); r.profile = b.profile; return ok(r); },
    deleteProfile: (id) => { const i = PROFILES.findIndex((x) => x.id === id); if (i >= 0) PROFILES.splice(i, 1); return ok({}); },
    listShots: (q = '') => {
      const qp = new URLSearchParams(q);
      const bean = qp.get('beanId') && beans.find((b) => b.id === qp.get('beanId'));
      const name = bean ? bean.name : qp.get('coffeeName');
      const items = shots.filter((x) => !name || (x.workflow.context || {}).coffeeName === name).map(({ measurements, ...x }) => x);
      return ok({ items: items.slice(0, +qp.get('limit') || 20), total: items.length });
    },
    getShot: (id) => {
      const s = shots.find((x) => x.id === id);
      // demo Visualizer: "uploads" a few seconds after the shot when upload is on and signed in
      if (s && vis.loaded && vis.pw && Date.now() - new Date(s.timestamp) > 3000) s.annotations = { ...s.annotations, extras: { ...((s.annotations || {}).extras || {}), visualizerId: 'demo-' + s.id.slice(-6) } };
      return ok(s);
    },
    deleteShot: (id) => { const i = shots.findIndex((s) => s.id === id); if (i >= 0) shots.splice(i, 1); return ok({}); },
    updateShot: (id, patch) => { const s = shots.find((x) => x.id === id); if (s) s.annotations = { ...s.annotations, ...(patch.annotations || {}) }; return ok(s); },
    getSettings: () => ok({ ...dset, chargingState: { mode: dset.chargingMode, batteryPercent: 52, usbChargerOn: false } }),
    setSettings: (p) => { Object.assign(dset, p); return ok(dset); },
    listDevices: () => ok(devs.map((d) => ({ ...d }))),
    scanDevices: () => new Promise((r) => setTimeout(() => { if (!devs.some((d) => d.id === 'sc3')) devs.push({ id: 'sc3', name: 'Acaia Lunar', type: 'scale', state: 'discovered' }); r(devs.map((d) => ({ ...d }))); }, 2500)),
    connectDevice: (id) => { devs.forEach((d) => { if (d.state === 'connected') d.state = 'disconnected'; }); const d = devs.find((x) => x.id === id); d.state = 'connected'; return ok({}); },
    disconnectDevice: (id) => { const d = devs.find((x) => x.id === id); if (d) d.state = 'disconnected'; return ok({}); },
    forgetDevice: (id) => { const i = devs.findIndex((x) => x.id === id); if (i >= 0) devs.splice(i, 1); return ok({}); },
    scaleInfo: () => ok({ batteryLevel: 64 }),
    setBrightness: () => ok({}),
    getCalibration: () => ok({ flowMultiplier: cal.flow }),
    setCalibration: (v) => { cal.flow = v; return ok({}); },
    listPlugins: () => ok([{ id: 'visualizer.reaplugin', name: 'Visualizer upload', loaded: vis.loaded, autoLoad: vis.loaded }]),
    pluginSettings: () => ok({ ...vis.s, Password: { isSet: !!vis.pw } }),
    setPluginSettings: (id, p) => { if ('Password' in p) { vis.pw = p.Password; delete p.Password; } Object.assign(vis.s, p); return ok(vis.s); },
    enablePlugin: (id, on) => { vis.loaded = on; return ok({}); },
    pluginCall: (id, ep, body) => ok(ep === 'verifyCredentials' ? { valid: !!(body.username && body.password && body.password.length > 3) } : ep === 'upload' ? { visualizer_id: 'demo-' + uuid() } : {}),
    heartbeat: () => ok({ timeout: presence.userPresenceEnabled ? presence.sleepTimeoutMinutes * 60 : -1 }),
    getPresence: () => ok({ ...presence, schedules: presence.schedules.map((x) => ({ ...x })) }),
    setPresence: (p) => { Object.assign(presence, p); return ok(presence); },
    addSchedule: (x) => { const s = { id: 'w' + Date.now(), enabled: true, daysOfWeek: [], ...x }; presence.schedules.push(s); return ok(s); },
    updateSchedule: (id, p) => { const s = presence.schedules.find((y) => y.id === id); Object.assign(s, p); if (p.keepAwakeFor === 0) delete s.keepAwakeFor; return ok(s); },
    deleteSchedule: (id) => { presence.schedules = presence.schedules.filter((y) => y.id !== id); return ok({}); },
    storeGet: (k) => ok(store.has(k) ? store.get(k) : null),
    storeSet: (k, v) => { store.set(k, v); return ok(v); },
    onMachine: (fn) => sub(listeners.machine, fn),
    onScale: (fn) => sub(listeners.scale, fn, () => ({ status: 'connected' })),
    onWaterLevels: (fn) => sub(listeners.water, fn, () => ({ currentLevel: tankMm, refillLevel: 8 })),
    onAppEvents: (fn) => sub(listeners.app, fn, () => ({ event: 'workflow.snapshot', data: { workflow } })),
    // demo only: the real machine starts shots from the group head
    simulateShot: () => { weight = 0; run = { kind: 'espresso', t0: Date.now(), samples: [] }; },
  };
}
