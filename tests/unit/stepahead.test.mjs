import test from 'node:test';
import assert from 'node:assert/strict';
import { createStepAhead, slope, LEAD } from '../../js/stepahead.js';

const steps = [
  { name: 'fill', exit: { type: 'pressure', condition: 'over', value: 4 }, weight: 0 },
  { name: 'soak', exit: { type: 'flow', condition: 'under', value: '1.5' }, weight: '0' },
  { name: 'cup', weight: 1 },
  { name: 'pour' },
];
const snap = (o) => ({ frame: 0, pressure: 0, flow: 0, weight: null, cupFlow: 0, ...o });
// feed 10 Hz samples from fn(i), return the index where it first said "go" (or -1)
function run(frame, fn, n = 40, sa = createStepAhead()) {
  for (let i = 0; i < n; i++) if (sa.feed(i * 100, snap({ frame, ...fn(i) }), steps)) return i;
  return -1;
}

test('slope: per second, and null with too little data', () => {
  assert.equal(slope([[0, 1], [100, 2]], 100), null);
  assert.ok(Math.abs(slope([[0, 0], [100, 1], [200, 2], [300, 3]], 300) - 10) < 1e-9);
});

test('pressure rising fast skips before the exit pressure, and only once', () => {
  const sa = createStepAhead();
  // 2 bar/s from 0: reaches 4 bar at i = 20; LEAD 0.5 s = 1 bar early => ~3 bar (i = 15)
  const at = run(0, (i) => ({ pressure: i * 0.2 }), 40, sa);
  assert.ok(at >= 14 && at <= 17, `fired at ${at}`);
  assert.equal(at < 20, true);
  for (let i = at + 1; i < 40; i++) assert.equal(sa.feed(i * 100, snap({ frame: 0, pressure: i * 0.2 }), steps), false);
});

test('a slow rise does not skip early, a steady value never does', () => {
  assert.equal(run(0, (i) => ({ pressure: 3 + i * 0.001 })), -1);
  assert.equal(run(0, () => ({ pressure: 3.9 })), -1);
});

test('pressure falling the wrong way does not skip an "over" exit', () => {
  assert.equal(run(0, (i) => ({ pressure: 5 - i * 0.1 })), -1);
});

test('flow under: skips while the flow is falling towards the exit', () => {
  const at = run(1, (i) => ({ flow: 3 - i * 0.1 }));
  // 1 ml/s per s; exit 1.5: crosses at i = 15; skip up to 0.5 ml/s early
  assert.ok(at >= 10 && at < 15, `fired at ${at}`);
});

test('cup weight: uses the weight rate, with the exit weight as a number or text', () => {
  const at = run(2, (i) => ({ weight: i * 0.1, cupFlow: 1 }));
  assert.ok(at >= 4 && at < 10, `fired at ${at}`); // 1 g at i = 10, 0.5 s early => about i = 5
  assert.equal(run(2, () => ({ weight: 0.2, cupFlow: 0 })), -1); // no drip, no lead
  assert.equal(run(2, (i) => ({ weight: null, cupFlow: 1 })), -1); // no scale
});

test('never skips the last step, and waits after a step started', () => {
  assert.equal(run(3, (i) => ({ pressure: i, weight: 9, cupFlow: 5 })), -1);
  const sa = createStepAhead();
  // a step that begins already within the lead: wait for the first readings (0.6 s)
  const first = run(0, (i) => ({ pressure: 3 + i * 0.1 }), 40, sa);
  assert.ok(first >= 6, `fired at ${first}`);
});

test('a new step starts the rates again, and reset allows the next shot', () => {
  const sa = createStepAhead();
  assert.ok(run(0, (i) => ({ pressure: i * 0.2 }), 40, sa) >= 0);
  assert.equal(sa.feed(5000, snap({ frame: 1, flow: 3 }), steps), false);
  sa.reset();
  assert.ok(run(0, (i) => ({ pressure: i * 0.2 }), 40, sa) >= 0);
});

test('the lead is a short time', () => assert.ok(LEAD > 0 && LEAD <= 1));
