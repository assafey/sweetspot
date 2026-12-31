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

const at = (days, batch, dose) => ({ timestamp: new Date(Date.now() - days * 86400000).toISOString(), workflow: { context: { beanBatchId: batch, targetDoseWeight: dose } } });

test('bagLeft: shots without a batch id count from the roast date on', () => {
  const batch = { id: 'b', weight: 250, roastDate: new Date(Date.now() - 10 * 86400000).toISOString() };
  assert.equal(bagLeft(batch, [at(2, undefined, 18), at(5, undefined, 18), at(20, undefined, 18), at(3, 'old-batch', 18)]), 214);
});

test('bagLeft: after New bag only the shots from that moment count, whatever their batch id', () => {
  const batch = { id: 'b', weight: 250, roastDate: new Date(Date.now() - 10 * 86400000).toISOString() };
  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  assert.equal(bagLeft(batch, [at(1, 'b', 18), at(2, undefined, 17), at(4, 'b', 18)], since), 215);
  assert.equal(bagLeft(batch, [at(4, 'b', 18)], since), 250);
});

test('bagLeft: New bag can start from what is left in an open bag, without changing the bag weight', () => {
  const batch = { id: 'b', weight: 250, roastDate: new Date(Date.now() - 10 * 86400000).toISOString() };
  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  assert.equal(bagLeft(batch, [at(1, 'b', 18), at(5, 'b', 18)], since, 140), 122);
  assert.equal(bagLeft(batch, [], since, 0), 250, 'no amount entered: the bag weight');
  assert.match(bagHtml(90, 400, 40), /width:23%/, 'the bar is relative to the bag weight');
});

test('bagLeft never goes below 0, however many shots are counted', () => {
  const batch = { id: 'b', weight: 250 };
  const since = new Date(Date.now() - 86400000).toISOString();
  const shots = [at(0.1, 'b', 18), at(0.2, 'b', 18)];
  assert.equal(bagLeft(batch, shots, since, 10), 0);
  assert.equal(bagLeft({ id: 'b', weight: 20 }, shots), 0);
  assert.match(bagHtml(0, 10, 40), /Bag finished/);
});
