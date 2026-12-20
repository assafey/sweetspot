import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanTags, tagOf, newTagId, TAG_COLORS } from '../../js/tags.js';

test('cleanTags accepts nothing, junk and good data', () => {
  assert.deepEqual(cleanTags(null), { tags: [], owners: {} });
  assert.deepEqual(cleanTags({ tags: 'x', owners: 5 }), { tags: [], owners: {} });
  const v = cleanTags({ tags: [{ id: 'a', name: 'Dana', color: 'nope' }, { id: '', name: 'x' }], owners: { b1: 'a', b2: 'gone' } });
  assert.deepEqual(v.tags, [{ id: 'a', name: 'Dana', color: TAG_COLORS[0] }]);
  assert.deepEqual(v.owners, { b1: 'a' });
});

test('tagOf finds the tag of a coffee, or null', () => {
  const d = cleanTags({ tags: [{ id: 'a', name: 'Dana', color: 'rose' }], owners: { b1: 'a' } });
  assert.equal(tagOf(d, 'b1').name, 'Dana');
  assert.equal(tagOf(d, 'b2'), null);
});

test('newTagId makes different ids', () => {
  assert.notEqual(newTagId(), newTagId());
});
