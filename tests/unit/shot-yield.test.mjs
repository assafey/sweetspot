// The yield of a stored shot: drips after the recording ends are in the saved actualYield
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySavedYield } from '../../js/drip.js';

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
