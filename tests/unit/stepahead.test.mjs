import test from 'node:test';
import assert from 'node:assert/strict';
import { createStepAhead, slope, LEAD_START, LEAD_MIN, LEAD_MAX } from '../../js/stepahead.js';

const steps = [
  { name: 'fill', exit: { type: 'pressure', condition: 'over', value: 4 }, weight: 0 },
  { name: 'soak', exit: { type: 'flow', condition: 'under', value: '1.5' }, weight: '0' },
  { name: 'cup', weight: 1 },
  { name: 'pour' },
];
const snap = (o) => ({ frame: 0, pressure: 0, flow: 0, weight: null, ...o });
// machine readings at 10 Hz from fn(i); returns the index where it first said go (or -1)
function run(frame, fn, n = 40, sa = createStepAhead()) {
  for (let i = 0; i < n; i++) if (sa.feed(i * 100, snap({ frame, ...fn(i) }), steps).go) return i;
  return -1;
}

test('slope: per second, and null with too little data', () => {
  assert.equal(slope([[0, 1], [100, 2]], 100), null);
  assert.ok(Math.abs(slope([[0, 0], [100, 1], [200, 2], [300, 3]], 300) - 10) < 1e-9);
});

test('pressure rising fast skips before the exit pressure, and only once', () => {
  const sa = createStepAhead();
  // 2 bar/s from 0 reaches 4 bar at i = 20; the lead is 0.6 s = 1.2 bar early
  const at = run(0, (i) => ({ pressure: i * 0.2 }), 40, sa);
  assert.ok(at >= 12 && at <= 16, `fired at ${at}`);
  for (let i = at + 1; i < 40; i++) assert.equal(sa.feed(i * 100, snap({ frame: 0, pressure: i * 0.2 }), steps).go, false);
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
  assert.ok(at >= 8 && at < 15, `fired at ${at}`);
});

test('cup weight: measured from the scale readings themselves, as they arrive', () => {
  const sa = createStepAhead();
  sa.feed(0, snap({ frame: 2 }), steps); // the machine says: step 3
  let at = -1;
  // the scale sends every 100 ms, the machine reading is not needed: 3 g/s, 1 g at 333 ms
  for (let i = 1; i < 30 && at < 0; i++) if (sa.feed(700 + i * 100, snap({ frame: 2, weight: i * 0.3 }), steps, 'scale').go) at = i;
  assert.ok(at > 0 && at <= 3, `fired at reading ${at}`); // 0.6 s * 3 g/s = 1.8 g ahead: right away
  // no drip, no lead; no scale, no weight exit
  const b = createStepAhead(); b.feed(0, snap({ frame: 2 }), steps);
  for (let i = 1; i < 20; i++) assert.equal(b.feed(700 + i * 100, snap({ frame: 2, weight: 0.2 }), steps, 'scale').go, false);
  const c = createStepAhead(); c.feed(0, snap({ frame: 2 }), steps);
  for (let i = 1; i < 20; i++) assert.equal(c.feed(700 + i * 100, snap({ frame: 2, weight: null }), steps, 'scale').go, false);
});

test('never skips the last step, and waits after a step started', () => {
  assert.equal(run(3, (i) => ({ pressure: i, weight: 9 })), -1);
  const first = run(0, (i) => ({ pressure: 3 + i * 0.1 }));
  assert.ok(first >= 6, `fired at ${first}`);
});

test('the lead follows the delay measured after our own skip, within limits', () => {
  const sa = createStepAhead();
  let went = -1;
  for (let i = 0; i < 40 && went < 0; i++) if (sa.feed(i * 100, snap({ frame: 0, pressure: i * 0.2 }), steps).go) went = i;
  // the machine reports step 2 one second after the order
  const r = sa.feed(went * 100 + 1000, snap({ frame: 1, pressure: 5 }), steps);
  assert.ok(r.learned > LEAD_START && r.learned < 1.0, `learned ${r.learned}`);
  assert.equal(sa.lead, r.learned);
  // a step change we did not cause (late, or by Decaid) teaches nothing
  const s2 = createStepAhead(); s2.feed(0, snap({ frame: 0 }), steps);
  assert.equal(s2.feed(9000, snap({ frame: 1 }), steps).learned, null);
  // limits
  assert.equal(createStepAhead(99).lead, LEAD_MAX);
  assert.equal(createStepAhead(0).lead, LEAD_MIN);
  assert.equal(createStepAhead(NaN).lead, LEAD_START);
});

test('a new step starts the rates again, and reset allows the next shot', () => {
  const sa = createStepAhead();
  assert.ok(run(0, (i) => ({ pressure: i * 0.2 }), 40, sa) >= 0);
  assert.equal(sa.feed(5000, snap({ frame: 1, flow: 3 }), steps).go, false);
  sa.reset();
  assert.ok(run(0, (i) => ({ pressure: i * 0.2 }), 40, sa) >= 0);
});
