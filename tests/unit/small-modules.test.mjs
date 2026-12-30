// goals, steam, maintenance, max time, prefs/store, util, tank, profile chart, drums
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../../js/api.js';
import { state, prefs, savePrefs, set, subscribe, emit } from '../../js/store.js';
import * as goals from '../../js/goals.js';
import { steamCurve, steamStopDue } from '../../js/steam.js';
import * as maint from '../../js/maint.js';
import { loadMaxTimes, maxTimeFor, setMaxTime } from '../../js/maxtime.js';
import { esc, fx, clamp, round, daysSince, debounce, backButton, icon } from '../../js/util.js';
import { tankMl } from '../../js/tank.js';
import { profileChart, BANDS, LEGEND } from '../../js/ui/pchart.js';
import { drawDrum } from '../../js/ui/dials.js';
import { timeline } from '../../js/profilemodel.js';
import { byTitle, step } from './helpers.mjs';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const saved = {};
beforeEach(() => {
  api.storeGet = async (k) => saved[k] ?? null;
  api.storeSet = async (k, v) => { saved[k] = JSON.parse(JSON.stringify(v)); return v; };
});

test('goals: defaults from the profile, overrides, consistency and reset', async () => {
  const gentle = byTitle(/Gentle/);
  state.workflow = { context: { targetYield: 36 } };
  const d = goals.defaultGoals(gentle, 36);
  assert.equal(d.preinfusion, 8); // the same for every profile
  assert.equal(goals.defaultGoals(byTitle(/Rao/), 0).preinfusion, 8);
  assert.ok(d.cupFlow > 0.8 && d.cupFlow <= 5 && d.time === 28);
  const rao = goals.defaultGoals(byTitle(/Rao/), 0);
  assert.ok(rao.cupFlow > 3);
  assert.equal(goals.defaultGoals({ steps: [] }, 0).preinfusion, 8);
  prefs.preinfusionGoal = 12; // Settings → Brewing
  assert.equal(goals.defaultGoals(gentle, 36).preinfusion, 12);
  prefs.preinfusionGoal = 8;
  assert.equal(goals.expectedPeak(gentle), 6);
  assert.equal(goals.expectedPeak(byTitle(/D-Flow/)), 8.5);
  assert.equal(goals.expectedPeak({ steps: [step({ pump: 'flow', flow: '2' })] }), null);

  state.goals = {};
  goals.setGoal(gentle, 'time', 30);
  goals.setGoal(null, 'time', 30); // no title: ignored
  assert.ok(goals.hasOverrides(gentle));
  assert.ok(goals.isOverride(gentle, 'time'));
  assert.ok(!goals.isOverride(gentle, 'cupFlow'));
  const g = goals.goalsFor(gentle);
  assert.equal(g.time, 30);
  assert.equal(g.cupFlow, 1.6, 'cup flow follows yield over the pour time (30 s less the 8 s preinfusion)');
  await tick(700);
  assert.ok(saved.goals['Gentle and sweet']);
  goals.resetGoals(gentle);
  assert.ok(!goals.hasOverrides(gentle));
  saved.goals = { X: { time: 20 } };
  await goals.loadGoals();
  assert.deepEqual(state.goals, { X: { time: 20 } });
  api.storeGet = async () => { throw new Error('offline'); };
  await goals.loadGoals();
  assert.deepEqual(state.goals, {});
});

test('goals: evaluate and the dial-in hint in every direction', () => {
  const p = byTitle(/Gentle/);
  state.goals = {};
  state.workflow = { context: { targetYield: 36 } };
  const g = goals.goalsFor(p);
  const ok = { preinfusion: g.preinfusion, time: g.time, yield: 36, firstDrops: g.preinfusion, peak: 6 };
  ok.time = 28; // inside the default 25-30 s window
  assert.equal(g.time, 28);
  assert.deepEqual(goals.TIME_WINDOW, [25, 30]);
  const win = (t) => goals.evaluate({ ...ok, time: t }, p).find((r) => r.key === 'time').status;
  assert.deepEqual([win(24), win(25), win(30), win(31)], ['low', 'ok', 'ok', 'high']);
  // a time goal the user set for the profile replaces the window (±3 s)
  state.goals = { [p.title]: { time: 40 } };
  assert.deepEqual([goals.evaluate({ ...ok, time: 28 }, p).find((r) => r.key === 'time').status, goals.evaluate({ ...ok, time: 41 }, p).find((r) => r.key === 'time').status], ['low', 'ok']);
  state.goals = {};
  const on = goals.dialIn(ok, p, { grinderSetting: '1.4' });
  assert.match(on.title, /On target/);
  const fast = goals.dialIn({ ...ok, time: ok.time - 12, preinfusion: 4, peak: 3 }, p, { grinderSetting: '1.4' });
  assert.match(fast.title, /grind finer → 1.2/);
  const slow = goals.dialIn({ ...ok, time: ok.time + 4, peak: 9 }, p, { grinderSetting: '1.4' });
  assert.match(slow.title, /coarser → 1\.[56]/);
  const noGrind = goals.dialIn({ ...ok, time: ok.time + 20 }, p, {});
  assert.equal(noGrind.grind, null);
  const mixed = goals.dialIn({ ...ok, preinfusion: g.preinfusion + 8, peak: 3 }, p, {});
  assert.match(mixed.title, /Mixed signals|grind/);
  const sour = goals.dialIn(ok, p, { grinderSetting: '2' }, -1);
  assert.match(sour.title, /sour: grind a touch finer/);
  const bitter = goals.dialIn(ok, p, { grinderSetting: '2' }, 1);
  assert.match(bitter.title, /bitter/);
  const none = goals.dialIn({}, p, {});
  assert.match(none.title, /Rate the shot/);
  const tasteOnly = goals.dialIn({}, p, {}, 1);
  assert.match(tasteOnly.title, /^Tastes bitter/);
  assert.deepEqual(goals.actuals(null), {});
  assert.equal(goals.evaluate({ time: 30 }, { steps: [] }).find((r) => r.key === 'peak').status, 'na');
});

test('steam: milk curve reaches the target and draws', () => {
  const c = steamCurve({ flow: 1.5, targetTemperature: 150, duration: 40, ml: 250, startC: 4, targetC: 60 });
  assert.ok(c.hitTime > 5 && c.hitTime < 60);
  assert.ok(c.endTemp > 4);
  assert.match(c.svg(40), /timer/);
  assert.match(c.svg(0), /manual/);
  const slow = steamCurve({ flow: 0.2, targetTemperature: 95, duration: 0, ml: 600, startC: 4, targetC: 90, efficiency: 0.2 });
  assert.equal(slow.hitTime, null);
});

test('maintenance: counting shots and water, due items, plans, done', async () => {
  saved.maintenance = { descale: { litres: 200, every: 200 } };
  await maint.loadMaint();
  maint.countShot();
  maint.countWater({ state: 'idle', flow: 0 });
  await tick(20);
  maint.countWater({ state: 'espresso', flow: 4 });
  maint.countWater({ state: 'espresso', flow: 4 });
  assert.ok(maint.progress('descale').due);
  assert.ok(maint.dueItems().some((i) => i.key === 'descale'));
  assert.equal(maint.fmtUsed(maint.progress('backflush')), '1 of 100 shots');
  assert.match(maint.fmtUsed(maint.progress('filter')), /of 50 L$/);
  maint.setPlan('filter', { every: 80 });
  assert.equal(maint.progress('filter').every, 80);
  maint.markDone('descale');
  assert.equal(maint.progress('descale').used, 0);
  assert.ok(maint.progress('descale').last);
  api.storeGet = async () => { throw new Error('x'); };
  await maint.loadMaint();
  assert.equal(maint.progress('backflush').used, 0);
});

test('max shot time per profile: set, rename, remove, reload', async () => {
  saved.maxTime = { A: 30 };
  await loadMaxTimes();
  assert.equal(maxTimeFor('A'), 30);
  assert.equal(maxTimeFor(''), null);
  await setMaxTime('B', 40, 'A');
  assert.equal(maxTimeFor('A'), null);
  assert.equal(maxTimeFor('B'), 40);
  await setMaxTime('B', 40); // no change: nothing saved
  await setMaxTime('B', 0);
  assert.equal(maxTimeFor('B'), null);
  api.storeGet = async () => 'junk';
  await loadMaxTimes();
  assert.equal(maxTimeFor('B'), null);
});

test('store: set/emit/subscribe and saved preferences', async () => {
  let seen = 0;
  subscribe(() => { seen += 1; });
  set({ view: 'setup' }); emit(); emit();
  await tick(5);
  assert.ok(seen >= 1);
  savePrefs({ minTankMl: 250 });
  assert.equal(JSON.parse(localStorage.getItem('sweetspot.prefs.v1')).minTankMl, 250);
  assert.equal(prefs.minTankMl, 250);
  savePrefs({ minTankMl: 50 });
  assert.equal(prefs.minTankMl, 200, 'minimum water never goes below 200 ml');
  savePrefs({ minTankMl: 300 });
});

test('util helpers', async () => {
  assert.equal(esc('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  assert.equal(esc(null), '');
  assert.equal(fx(1.234), '1.2');
  assert.equal(fx(null), '–');
  assert.equal(fx(-0.01), '0.0');
  assert.equal(fx(2, 0), '2');
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(round(1.26, 0.5), 1.5);
  assert.equal(daysSince(null), null);
  assert.equal(daysSince(new Date(Date.now() - 3 * 86400000).toISOString()), 3);
  assert.equal(daysSince(new Date(Date.now() + 86400000 * 3).toISOString()), null);
  let calls = 0;
  const d = debounce(() => { calls += 1; }, 5);
  d(); d(); d();
  await tick(20);
  assert.equal(calls, 1);
  assert.match(backButton('data-x', 'Back to brew setup'), /data-x.*Back to brew setup/s);
  assert.ok(icon.menu.startsWith('<svg'));
});

test('tank correction defaults to 5 mm, also for prefs saved with the old 0', async () => {
  localStorage.setItem('sweetspot.prefs.v1', JSON.stringify({ tankOffsetMm: 0 }));
  const a = await import('../../js/store.js?old0');
  assert.equal(a.prefs.tankOffsetMm, 5);
  localStorage.setItem('sweetspot.prefs.v1', JSON.stringify({ tankOffsetMm: 3 }));
  const b = await import('../../js/store.js?old3');
  assert.equal(b.prefs.tankOffsetMm, 3, 'a value the user chose is kept');
  localStorage.setItem('sweetspot.prefs.v1', JSON.stringify({ tankOffsetMm: 0, tankOffsetV2: true }));
  const c = await import('../../js/store.js?zero');
  assert.equal(c.prefs.tankOffsetMm, 0, 'an explicit 0 after the move is kept');
  localStorage.removeItem('sweetspot.prefs.v1');
});

test('tank: millimetres to millilitres with the correction', () => {
  assert.equal(tankMl(null), null);
  assert.ok(tankMl(10) < tankMl(30));
  assert.equal(tankMl(10, 5), tankMl(15));
  assert.ok(tankMl(1000) > 1000);
  assert.equal(tankMl(-5), 0);
});

test('profile chart: bands, one connected line, caps, highlight, empty', () => {
  const t = byTitle(/TurboBloom/);
  const svg = profileChart(timeline(t.steps, ['Fill', 'Fill', 'Pause', 'Pour', 'Pour', 'Pour']), 600, 220, 'Pause');
  assert.match(svg, /<svg/);
  assert.match(svg, /Pause/);
  assert.match(svg, /stroke-dasharray="3 4"/, 'grey riser where control switches');
  assert.match(svg, new RegExp(BANDS.Pour));
  assert.match(profileChart([], 10, 10), /<svg width="10"/);
  assert.match(LEGEND, /pressure/);
});

test('drums: marks, labels, tags, markers, minimum', () => {
  const host = { clientHeight: 520, innerHTML: '' };
  drawDrum(host, 1.4, { ppu: 64, min: -10, marker: { value: 1.4, text: 'before', color: '#F5A524' }, tag: (n) => `1:${n}` });
  assert.match(host.innerHTML, /before/);
  assert.match(host.innerHTML, /1:1/);
  drawDrum(host, 0.2, { marker: { value: 30, text: 'far', color: '#fff' } });
  assert.doesNotMatch(host.innerHTML, /far/);
  assert.doesNotMatch(host.innerHTML, />-1</, 'nothing below the minimum');
  drawDrum({ innerHTML: '' }, 18);
});

test('temperature unit: °C stays, °F converts, nothing else changes', async () => {
  const { tv, tdeg, tunit, useF } = await import('../../js/util.js');
  savePrefs({ tempUnit: 'C' });
  assert.equal(tdeg(90), '90°'); assert.equal(tunit(), '°C'); assert.equal(useF(), false);
  savePrefs({ tempUnit: 'F' });
  assert.equal(tv(100), 212); assert.equal(tdeg(90), '194°'); assert.equal(tdeg(92.5, 1), '198.5°'); assert.equal(tunit(), '°F');
  savePrefs({ tempUnit: 'C' });
});

test('chart: step marks come from the profile frame changing', async () => {
  const { stepMarks } = await import('../../js/ui/chart.js');
  const steps = [{ name: 'fill' }, { name: 'hold' }, {}];
  const s = [{ t: 0, frame: 0 }, { t: 1, frame: 0 }, { t: 2, frame: 1 }, { t: 3, frame: 1 }, { t: 4, frame: 2 }];
  assert.deepEqual(stepMarks(s, steps), [{ t: 2, name: 'hold' }, { t: 4, name: 'Step 3' }]);
  assert.deepEqual(stepMarks([{ t: 0 }, { t: 1 }], steps), [], 'old shots without frames have no marks');
  assert.deepEqual(stepMarks(s, null), []);
});

test('screen saver: modes, images and clean-up', async () => {
  const { startSaver, IMAGES, BRIGHTNESS } = await import('../../js/saver.js');
  const mk = () => {
    const nodes = {};
    const el = { innerHTML: '', querySelector(sel) { const k = /data-saver="(\w+)"/.exec(sel); const n = k && this.innerHTML.includes(`data-saver="${k[1]}"`) ? (nodes[k[1]] = nodes[k[1]] || { textContent: '', classList: { add() {}, remove() {} }, addEventListener() {} }) : null; return n; } };
    return el;
  };
  assert.equal(IMAGES.length, 5);
  assert.equal(BRIGHTNESS.off, 0);
  const off = mk(); startSaver(off, 'off')();
  assert.match(off.innerHTML, /Sleeping/);
  const clock = mk(); const stopClock = startSaver(clock, 'clock'); assert.match(clock.innerHTML, /bigclock/); stopClock();
  const pic = mk(); const stop = startSaver(pic, 'paintings', { clock: false }); assert.match(pic.innerHTML, /saverimgs/); assert.doesNotMatch(pic.innerHTML, /saverclock/); stop();
  const pic2 = mk(); startSaver(pic2, 'paintings', { clock: true })(); assert.match(pic2.innerHTML, /saverclock/);
});

test('api: profile visibility and the firmware check', async () => {
  const { fakeFetch } = await import('./helpers.mjs');
  const f = fakeFetch((url) => (url.includes('firmware') ? { status: 200, body: { status: 'available' } } : []));
  const real = globalThis.fetch; globalThis.fetch = f;
  try {
    await api.listProfiles('hidden');
    await api.setProfileVisibility('a b', 'hidden');
    await api.checkFirmware();
    await api.firmware();
  } finally { globalThis.fetch = real; }
  const urls = f.calls.map((c) => c.init.method + ' ' + c.url.replace(/^.*\/api/, '/api'));
  assert.ok(urls.includes('GET /api/v1/profiles?visibility=hidden'));
  assert.ok(urls.includes('PUT /api/v1/profiles/a%20b/visibility'));
  assert.ok(urls.includes('POST /api/v1/machine/firmware/check'));
  assert.ok(urls.includes('GET /api/v1/machine/firmware'));
  assert.deepEqual(JSON.parse(f.calls[1].init.body), { visibility: 'hidden' });
});

test('screen saver: paintings rotate every minute and a broken image is hidden', async (t) => {
  const { startSaver, IMAGES, CHANGE_MS } = await import('../../js/saver.js');
  t.mock.timers.enable({ apis: ['setInterval'] });
  const layer = () => { const o = { src: '', on: false, handlers: {}, addEventListener(e, fn) { o.handlers[e] = fn; }, classList: { add() { o.on = true; }, remove() { o.on = false; } } }; return o; };
  const els = { a: layer(), b: layer() };
  const el = { innerHTML: '', querySelector: (sel) => { const k = /data-saver="(\w+)"/.exec(sel)[1]; return els[k] || null; } };
  const stop = startSaver(el, 'paintings', { clock: false });
  const first = els.a.src;
  assert.ok(IMAGES.includes(first));
  t.mock.timers.tick(CHANGE_MS);
  assert.ok(IMAGES.includes(els.b.src) && els.b.src !== first, 'the next painting is on the other layer');
  assert.equal(els.b.on, true); assert.equal(els.a.on, false);
  els.b.handlers.error();
  assert.equal(els.b.on, false, 'a missing image fades out instead of showing a broken icon');
  stop();
});

test('screen saver themes: folders, probing and the fallback', async () => {
  const { THEMES, imagesFor, themeToUse, probeThemes, knownThemes } = await import('../../js/saver.js');
  assert.deepEqual(THEMES.map((t) => t.key), ['vangogh', 'ukiyoe', 'deco']);
  assert.equal(imagesFor('deco')[2], 'css/saver/deco/saver-3.jpg');
  assert.equal(imagesFor('nonsense')[0], 'css/saver/vangogh/saver-1.jpg', 'an unknown theme falls back to the first');
  assert.deepEqual(await probeThemes(), [], 'no browser, nothing found');
  assert.equal(themeToUse('deco'), 'deco', 'before anything is known the choice stands');
  const real = globalThis.Image;
  globalThis.Image = class { set src(v) { setTimeout(() => (/vangogh|deco/.test(v) ? this.onload() : this.onerror()), 0); } };
  try {
    assert.deepEqual(await probeThemes(), ['vangogh', 'deco']);
    assert.deepEqual(knownThemes(), ['vangogh', 'deco']);
    assert.equal(themeToUse('ukiyoe'), 'vangogh', 'a theme without images is replaced by one that has them');
    assert.equal(themeToUse('deco'), 'deco');
  } finally { globalThis.Image = real; await probeThemes(); }
});

test('steam: stops itself at the set time instead of waiting for the machine', () => {
  assert.equal(steamStopDue(24, 25, false), false);
  assert.equal(steamStopDue(24.8, 25, false), true);
  assert.equal(steamStopDue(27, 25, false), true);
  assert.equal(steamStopDue(27, 25, true), false);   // asked once only
  assert.equal(steamStopDue(99, 0, false), false);   // no limit: manual
});

import { dripCorrection } from '../../js/drip.js';
{
  const shot = (over, flow = 2, o = {}) => ({ samples: Array.from({ length: 6 }, () => ({ substate: 'pouring', cupFlow: flow })), yieldG: 36 + over, target: 36, current: 1.0, ...o });
  test('drip: overshoot raises the multiplier by part of the correction', () => {
    const r = dripCorrection(shot(2)); // 2 g over at 2 g/s = 1 s, half of it
    assert.equal(r.over, 2); assert.equal(r.next, 1.3); // capped at +0.3
    assert.equal(dripCorrection(shot(0.8)).next, 1.2);
  });
  test('drip: undershoot lowers it, close enough leaves it', () => {
    assert.equal(dripCorrection(shot(-0.8)).next, 0.8);
    assert.equal(dripCorrection(shot(0.2)).next, 1.0);
  });
  test('drip: ignores time stops, manual stops, slow flow; stays in −3 to 3', () => {
    assert.equal(dripCorrection(shot(2, 2, { stoppedForTime: true })), null);
    assert.equal(dripCorrection(shot(-10)), null);
    assert.equal(dripCorrection(shot(2, 0.2)).next, 1.0);
    assert.equal(dripCorrection(shot(2, 2, { current: 3 })).next, 3);
    assert.equal(dripCorrection(shot(-2, 2, { current: -3 })).next, -3);
    assert.equal(dripCorrection(shot(-2, 2, { current: 0 })).next, -0.3); // below 0 is allowed: stop after the target
    assert.ok(!Object.is(dripCorrection(shot(0.8, 2, { current: -0.4 })).next, -0));
    assert.equal(dripCorrection(shot(2, 2, { target: 0 })), null);
  });
}

import { makeSettler } from '../../js/drip.js';
test('drip settler: follows the drips and stops when the weight stops rising', () => {
  const f = makeSettler(38);
  assert.deepEqual(f(38.4), { state: 'more', yieldG: 38.4 });
  f(38.6);
  let r; for (let i = 0; i < 6; i++) r = f(38.6);
  assert.deepEqual(r, { state: 'done', yieldG: 38.6 });
});
test('drip settler: a cup lifted off ends it, a knock or hand on the scale is bad', () => {
  const lifted = makeSettler(38); lifted(38.5);
  assert.deepEqual(lifted(0), { state: 'done', yieldG: 38.5 });
  assert.equal(makeSettler(38)(45.4).state, 'bad');            // 7 g more than the shot recorded
  const knock = makeSettler(38); knock(38.5); assert.equal(knock(40).state, 'bad'); // 1.5 g in 250 ms
  const slow = makeSettler(38); let r = null;
  for (let w = 38.9; w < 44 && !r; w += 0.9) { const x = slow(w); if (x.state === 'bad') r = x; }
  assert.equal(r.state, 'bad');                                // creeping past 5 g extra
});

test('goals: a pause after the preinfusion widens the time window by 65%', () => {
  const mk = (rows) => rows.map(([t, pressure, flow, substate]) => ({ t, pressure, flow, substate }));
  // preinfusion 0-7 s (low pressure there does not count), a soak 9-15 s with no flow, then the pour
  const soak = mk([[0, 0.2, 4, 'preinfusion'], [7, 3, 4, 'pouring'], [9, 2, 0.1, 'pouring'], [15, 2, 0.1, 'pouring'], [16, 8, 2, 'pouring'], [28, 8, 2, 'pouringDone']]);
  assert.equal(goals.pauseTime(soak), 8);
  assert.deepEqual(goals.timeWindow(6), [29, 34]);
  // a choked puck: low flow at high pressure is not a pause
  const choke = mk([[0, 3, 4, 'preinfusion'], [7, 3, 4, 'pouring'], [10, 9, 0.2, 'pouring'], [25, 9, 0.2, 'pouring'], [28, 9, 0.2, 'pouringDone']]);
  assert.equal(goals.pauseTime(choke), 0);
  assert.equal(goals.pauseTime(mk([[0, 1, 1, 'preinfusion']])), 0);
  const p = byTitle(/Gentle/);
  state.goals = {};
  const row = (t, pause) => goals.evaluate({ time: t, pause, preinfusion: 5, yield: 36, firstDrops: 8, peak: 6 }, p).find((r) => r.key === 'time');
  assert.equal(row(33, 6).status, 'ok');
  assert.equal(goals.goalText(row(33, 6)), '29–34');
  assert.equal(row(33, 0).status, 'high');
});

test('goals: a preinfusion measured to the cup does not steer the advice unless the goal is the user\'s own', () => {
  const p = byTitle(/Gentle/);
  state.goals = {};
  // the machine moved on at 2 s, the first 0.5 g landed at 16 s
  const m = { preinfusion: 16, preSource: 'cup', firstDrops: 16, time: 28, yield: 36, peak: 6, pause: 0 };
  const pre = (mm) => goals.evaluate(mm, p).find((r) => r.key === 'preinfusion');
  assert.equal(pre(m).advisory, true);
  assert.equal(pre({ ...m, preSource: 'machine' }).advisory, false);
  // far from the goal, yet it does not vote for a grind change
  const ctx = { grinderSetting: '1.4' };
  assert.deepEqual(goals.dialIn({ ...m, preinfusion: 40 }, p, ctx).grind, goals.dialIn({ ...m, preinfusion: 16 }, p, ctx).grind);
  assert.ok(!/preinfusion/.test(goals.dialIn({ ...m, preinfusion: 40 }, p, ctx).text));
  // a goal the user set themselves does count
  state.goals = { [p.title]: { preinfusion: 14 } };
  assert.equal(pre(m).advisory, false);
  state.goals = {};
});
