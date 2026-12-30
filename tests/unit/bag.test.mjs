import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bagLeft, bagLevel, bagHtml } from '../../js/bag.js';

const shot = (batch, dose) => ({ workflow: { context: { beanBatchId: batch, targetDoseWeight: dose } } });

test('bagLeft: bag weight minus the doses of this bag only', () => {
  const batch = { id: 'b', weight: 250 };
  assert.equal(bagLeft(batch, [shot('b', 18), shot('b', 17.5), shot('other', 20), { workflow: {} }]), 214.5);
  assert.equal(bagLeft(batch, []), 250);
});

test('bagLeft: no bag weight means nothing to show, and it never goes below 0', () => {
  assert.equal(bagLeft(null, []), null);
  assert.equal(bagLeft({ id: 'b' }, []), null);
  assert.equal(bagLeft({ id: 'b', weight: 20 }, [shot('b', 18), shot('b', 18)]), 0);
});

test('bagLevel and bagHtml: ok, low below the threshold, empty at 0', () => {
  assert.equal(bagLevel(212, 40), 'ok');
  assert.equal(bagLevel(40, 40), 'ok');
  assert.equal(bagLevel(39.9, 40), 'low');
  assert.equal(bagLevel(0, 40), 'empty');
  assert.match(bagHtml(31, 250, 40), /bagleft low.*31 g left · almost out/);
  assert.match(bagHtml(0, 250, 40), /bagleft empty.*Bag finished/);
  assert.match(bagHtml(212, 250, 40), /bagleft ok.*212 g left/);
});
