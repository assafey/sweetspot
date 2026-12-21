// Quick profiles: the simple Pressure and Flow profiles of the Decent app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankQuick, switchKind, parseQuick, profileKind, withEditor, quickSteps, toQuickProfile, quickCurve } from '../../js/quickmodel.js';
import { realProfiles, byTitle, step, profile } from './helpers.mjs';

test('the real "Gentle and sweet" is a Quick pressure profile', () => {
  const m = parseQuick(byTitle(/Gentle/));
  assert.equal(m.kind, 'pressure');
  assert.deepEqual(m.pre, { secs: 20, flow: 8, exitP: 4 });          // the 2 s temperature boost and the preinfusion merge
  assert.deepEqual(m.hold, { secs: 16, level: 6, limit: 4 });         // forced rise (3 s) + rise and hold (13 s)
  assert.deepEqual(m.decline, { secs: 30, to: 4 });
  assert.equal(m.weight, 36);
  assert.deepEqual(m.temps, [88, 88, 88]);
});

test('every other built-in profile is a Steps profile', () => {
  for (const p of realProfiles()) assert.equal(profileKind(p), /Gentle/.test(p.title) ? 'quick' : 'steps', p.title);
  assert.equal(profileKind({ type: 'advanced', steps: [step({})] }), 'steps');
  assert.equal(profileKind({ type: 'pressure', steps: [] }), 'steps');
  assert.equal(profileKind(null), 'steps');
});

test('a profile read and written again keeps its phases', () => {
  for (const kind of ['pressure', 'flow']) {
    const m = { ...blankQuick(kind), title: 'T', temps: [90, 91, 92], weight: 40 };
    const p = toQuickProfile(m);
    assert.equal(p.type, kind);
    assert.deepEqual(parseQuick(p), m);
  }
  const m = parseQuick(byTitle(/Gentle/));
  assert.deepEqual(parseQuick(toQuickProfile(m, byTitle(/Gentle/))), m);
});

test('a pressure profile makes the steps the Decent app makes', () => {
  const m = { ...blankQuick('pressure'), hold: { secs: 16, level: 6, limit: 4 } };
  const s = quickSteps(m);
  assert.deepEqual(s.map((x) => x.name), ['preinfusion', 'forced rise', 'rise and hold', 'decline']);
  assert.deepEqual(s.map((x) => x.pump), ['flow', 'pressure', 'pressure', 'pressure']);
  assert.deepEqual(s.map((x) => x.seconds), [20, 3, 13, 30]);
  assert.equal(s[0].exit.condition, 'over');
  assert.equal(s[1].limiter.value, 4);
  assert.equal(s[3].transition, 'smooth');
  assert.equal(quickSteps({ ...m, hold: { secs: 3, level: 6, limit: 0 } }).map((x) => x.name).join(), 'preinfusion,rise and hold,decline');
});

test('a flow profile holds a flow and limits the pressure', () => {
  const s = quickSteps(blankQuick('flow'));
  assert.deepEqual(s.map((x) => x.pump), ['flow', 'flow', 'flow']);
  assert.equal(s[1].limiter.value, 8.6);
  assert.equal(s[2].transition, 'smooth');
});

test('phases set to 0 seconds are left out, and an empty profile still has a step', () => {
  const m = { ...blankQuick('pressure'), pre: { secs: 0, flow: 8, exitP: 4 }, decline: { secs: 0, to: 4 } };
  assert.equal(quickSteps(m).length, 2);
  const e = { ...m, hold: { ...m.hold, secs: 0 } };
  assert.equal(quickSteps(e).length, 1);
  assert.equal(parseQuick(toQuickProfile(e)), null, 'nothing to edit: opens in the Steps editor');
});

test('profiles that do not fit open in Steps', () => {
  const odd = profile('Odd', [step({ pump: 'flow', flow: '4', exit: { type: 'pressure', condition: 'over', value: '3' } }), step({ pump: 'pressure' }), step({ pump: 'pressure' }), step({})], { type: 'pressure' });
  assert.equal(parseQuick(odd), null);
  const rise = profile('Rise only', [step({ name: 'forced rise', pump: 'pressure' }), step({ pump: 'flow', transition: 'smooth' })], { type: 'pressure' });
  assert.equal(parseQuick(rise), null);
  assert.ok(parseQuick(profile('Flow', [step({ pump: 'flow', flow: '2', transition: 'fast' })], { type: 'flow' })));
});

test('switching between Pressure and Flow keeps times, temperatures and weight', () => {
  const m = { ...blankQuick('pressure'), temps: [90, 91, 92], weight: 40, hold: { secs: 12, level: 6, limit: 4 }, decline: { secs: 20, to: 3 } };
  const f = switchKind(m, 'flow');
  assert.equal(f.kind, 'flow'); assert.equal(f.hold.secs, 12); assert.equal(f.decline.secs, 20); assert.deepEqual(f.temps, [90, 91, 92]); assert.equal(f.weight, 40);
  assert.equal(f.hold.level, 2.2);
  assert.equal(switchKind(f, 'flow'), f);
});

test('the curve has a piece for each phase', () => {
  const c = quickCurve(blankQuick('pressure'));
  assert.deepEqual(c.segs.map((s) => s.phase), [0, 1, 2]);
  assert.equal(c.total, 66);
  assert.equal(quickCurve(blankQuick('flow')).segs[0].pts[0][1], 4);
  assert.equal(quickCurve({ ...blankQuick('pressure'), pre: { secs: 0, flow: 1, exitP: 1 }, hold: { secs: 0, level: 6, limit: 0 }, decline: { secs: 0, to: 4 } }).total, 20);
});

test('a profile from Decaid has no type: the shape of its steps decides', () => {
  const strip = (p) => { const { type, ...rest } = p; return rest; };
  assert.equal(profileKind(strip(byTitle(/Gentle/))), 'quick');
  assert.equal(parseQuick(strip(byTitle(/Gentle/))).kind, 'pressure');
  const flow = strip(toQuickProfile({ ...blankQuick('flow'), title: 'F' }));
  assert.equal(parseQuick(flow).kind, 'flow');
  assert.equal(profileKind(strip(byTitle(/D-Flow/))), 'steps');
  assert.equal(profileKind(strip(byTitle(/Rao/))), 'steps');
  assert.equal(profileKind(byTitle(/Rao/)), 'steps');
});

test('the editor saved in the record metadata wins over the shape', () => {
  const g = byTitle(/Gentle/);
  assert.equal(profileKind(g, { editor: 'steps' }), 'steps');
  assert.equal(profileKind(g, { editor: 'quick' }), 'quick');
  assert.equal(profileKind(g, {}), 'quick');
  assert.equal(profileKind(byTitle(/Rao/), { editor: 'quick' }), 'steps'); // a shape that doesn't fit never opens in Quick
  assert.deepEqual(withEditor({ metadata: { tags: ['x'] } }, 'quick'), { tags: ['x'], editor: 'quick' });
  assert.deepEqual(withEditor(null, 'steps'), { editor: 'steps' });
});
