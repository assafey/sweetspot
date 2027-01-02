// The yield of a stored shot: drips after the recording ends are in the saved actualYield
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySavedYield, trustedYield } from '../../js/drip.js';

test('history shows the settled yield saved with the shot', () => {
  const m = applySavedYield({ yield: 28.3, dose: 14, ratio: 28.3 / 14 }, { actualYield: 31 });
  assert.equal(m.yield, 31);
  assert.ok(Math.abs(m.ratio - 31 / 14) < 1e-9);
});

test('without a saved yield, or a smaller one, the recorded weight stays', () => {
  assert.equal(applySavedYield({ yield: 28.3 }, {}).yield, 28.3);
  assert.equal(applySavedYield({ yield: 28.3 }, undefined).yield, 28.3);
  assert.equal(applySavedYield({ yield: 28.3 }, { actualYield: 20 }).yield, 28.3);
  assert.equal(applySavedYield(null, { actualYield: 20 }), null);
});

test('a saved yield far above the recording is not trusted (an old wrong value)', () => {
  assert.equal(applySavedYield({ yield: 40 }, { actualYield: 64.5 }).yield, 40);
});

test('a hand or knock on the scale after the shot does not count as coffee', () => {
  const run = (...w) => w.map((weight, i) => ({ t: i * 0.5, weight, substate: i < 12 ? 'pouring' : 'pouringDone' }));
  assert.equal(trustedYield(run(0, 1, 2, 3)), 3);
  assert.equal(trustedYield(run(0, 2, 5, 8, 12, 16, 20, 24, 28, 32, 36, 40, 41, 64.5, 64.5)), 41);
  assert.equal(trustedYield([{ t: 0, weight: null }]), null);
  assert.equal(trustedYield([]), null);
});
