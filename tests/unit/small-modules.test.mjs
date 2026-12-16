// goals, steam, maintenance, max time, prefs/store, util, tank, profile chart, drums
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../../js/api.js';
import { state, prefs, savePrefs, set, subscribe, emit } from '../../js/store.js';
import * as goals from '../../js/goals.js';
import { steamCurve } from '../../js/steam.js';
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
  assert.equal(d.preinfusion, 20);
  assert.ok(d.cupFlow > 0.8 && d.cupFlow < 4);
  const rao = goals.defaultGoals(byTitle(/Rao/), 0);
  assert.ok(rao.cupFlow > 3);
  assert.equal(goals.defaultGoals({ steps: [] }, 0).preinfusion, 8);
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
  assert.equal(g.cupFlow, 3.6, 'cup flow follows yield over the pour time');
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
  ok.time = ok.firstDrops + 36 / g.cupFlow;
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
