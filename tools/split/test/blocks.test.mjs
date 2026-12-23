// blocks.js is shared by the workout editor (plan.js, slots) and a session
// (session.js, entries). Its rules are tested through both:
// plan.test.mjs (moveSlotIn, supersetWithNextIn, ungroupIn, removeSlot) and
// session.test.mjs (blocksOf, moveEntry, supersetEntryWithNext, ungroupEntry).
// This file checks what's shared and what neither covers.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import * as blocks from '../js/blocks.js';
import * as plan from '../js/plan.js';
import * as session from '../js/session.js';

// 'a:g' is an item with id a in group g; 'b' has no group.
const items = (...specs) => specs.map((spec) => {
  const [id, group = null] = spec.split(':');
  return { id, group };
});
const shape = (list) => list.map((x) => (x.group ? `${x.id}:${x.group}` : x.id));

test('plan.js and session.js use the same helpers, not copies', () => {
  assert.equal(plan.moveSlotIn, blocks.moveIn);
  assert.equal(plan.canMoveSlot, blocks.canMoveIn);
  assert.equal(plan.supersetWithNextIn, blocks.supersetWithNextIn);
  assert.equal(plan.canSupersetWithNext, blocks.canSupersetWithNextIn);
  assert.equal(plan.ungroupIn, blocks.ungroupIn);
  assert.equal(session.blocksOf, blocks.blocksOf);
});

test('blocksOf: the same group apart is two blocks; a missing group is lone', () => {
  const list = [...items('a:g', 'b', 'c:g'), { id: 'd' }, { id: 'e' }];
  assert.deepEqual(blocks.blocksOf(list).map((b) => b.map((x) => x.id)), [['a'], ['b'], ['c'], ['d'], ['e']]);
});

test('A missing group reads as none: items without one move and superset as lone items', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(blocks.moveIn(list, 'a', 1).map((x) => x.id), ['b', 'a', 'c']);
  assert.equal(blocks.canSupersetWithNextIn(list, 'a'), true);
  assert.deepEqual(shape(blocks.supersetWithNextIn(list, 'b', { group: () => 'g-1' })), ['a', 'b:g-1', 'c:g-1']);
  assert.equal(blocks.ungroupIn(list, 'a'), list);
});

test('dropLoneGroups: the same list when every group has a partner', () => {
  const kept = items('a:g', 'b:g', 'c');
  assert.equal(blocks.dropLoneGroups(kept), kept);
  assert.deepEqual(shape(blocks.dropLoneGroups(items('a:g', 'b', 'c:h', 'd:h'))), ['a', 'b', 'c:h', 'd:h']);
});
