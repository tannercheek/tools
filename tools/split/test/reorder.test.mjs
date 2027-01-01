import { test } from 'node:test';
import assert from 'node:assert/strict';

import { clampMove, columnCount, movedTo, placeAt, placeForKey, slides } from '../js/reorder.js';

// Rows of the given heights, a gap of 8 apart, as Plan's lists are.
function rows(...heights) {
  let top = 100;
  return heights.map((height) => {
    const box = { left: 16, top, width: 358, height };
    top += height + 8;
    return box;
  });
}

// Cards two across, 175 × 130 with a gap of 8, as at 390px.
const grid = (n, { height = 130 } = {}) => Array.from({ length: n }, (_, i) => ({
  left: 16 + (i % 2) * 183, top: 100 + Math.floor(i / 2) * (height + 8), width: 175, height,
}));

// The move that puts the item at `from` exactly on `to`'s place.
const onto = (boxes, from, to) => [boxes[to].left - boxes[from].left, boxes[to].top - boxes[from].top];

test('columnCount: reads one or two columns from where the items are', () => {
  assert.equal(columnCount(rows(56)), 1);
  assert.equal(columnCount(rows(56, 56, 56)), 1);
  assert.equal(columnCount(grid(1)), 1);
  for (const n of [2, 3, 4, 5, 8]) assert.equal(columnCount(grid(n)), 2, `${n} cards`);
});

test('clampMove: one column only moves up and down, within the list', () => {
  const list = rows(56, 56, 56);
  assert.deepEqual(clampMove(list, 1, 90, 20), { dx: 0, dy: 20 });
  assert.deepEqual(clampMove(list, 1, 0, 500), { dx: 0, dy: 64 });
  assert.deepEqual(clampMove(list, 1, 0, -500), { dx: 0, dy: -64 });
});

test('clampMove: a grid moves both ways, within the list', () => {
  const cards = grid(5);
  assert.deepEqual(clampMove(cards, 0, 50, 60), { dx: 50, dy: 60 });
  assert.deepEqual(clampMove(cards, 0, -50, -60), { dx: 0, dy: 0 });
  assert.deepEqual(clampMove(cards, 0, 900, 900), { dx: 183, dy: 276 });
  assert.deepEqual(clampMove(cards, 4, 900, 900), { dx: 183, dy: 0 }, 'the empty place beside a lone last card');
});

test('placeAt, one column: a neighbour gives way once the leading edge passes its middle', () => {
  const list = rows(56, 56, 56);
  // Row 0's bottom is 156; row 1's middle is 192 and row 2's is 256.
  assert.equal(placeAt(list, 0, 0, 0), 0);
  assert.equal(placeAt(list, 0, 0, 36), 0, 'exactly on the middle stays');
  assert.equal(placeAt(list, 0, 0, 37), 1);
  assert.equal(placeAt(list, 0, 0, 101), 2);
  assert.equal(placeAt(list, 2, 0, -37), 1);
  assert.equal(placeAt(list, 2, 0, -128), 0);
});

test('placeAt, one column: both ends can be reached, whatever the heights', () => {
  for (const list of [rows(40, 200), rows(200, 40), rows(137, 65, 137, 65)]) {
    const last = list.length - 1;
    assert.equal(placeAt(list, 0, 0, clampMove(list, 0, 0, 9999).dy), last);
    assert.equal(placeAt(list, last, 0, clampMove(list, last, 0, -9999).dy), 0);
  }
});

test('placeAt, two columns: every place can be reached from every other', () => {
  for (const n of [2, 3, 5, 8]) {
    const cards = grid(n);
    for (let from = 0; from < n; from += 1) {
      for (let to = 0; to < n; to += 1) {
        assert.equal(placeAt(cards, from, ...onto(cards, from, to)), to, `${n} cards, ${from} to ${to}`);
      }
    }
  }
});

test('placeAt, two columns: the nearest centre wins, and a tie stays where it was', () => {
  const cards = grid(4);
  assert.equal(placeAt(cards, 0, 91, 0), 0);
  assert.equal(placeAt(cards, 0, 91.5, 0), 0, 'halfway: a tie');
  assert.equal(placeAt(cards, 0, 92, 0), 1);
  assert.equal(placeAt(cards, 0, 0, 70), 2);
  assert.equal(placeAt(cards, 0, 92, 70), 3, 'diagonally');
});

test('placeAt, a last row with one card: into it and out of it', () => {
  const cards = grid(5);
  assert.equal(placeAt(cards, 1, ...onto(cards, 1, 4)), 4, 'from the other column');
  assert.equal(placeAt(cards, 4, ...onto(cards, 4, 3)), 3);
  assert.equal(placeAt(cards, 4, 183, 0), 4, 'the empty place beside it is still the last');
  assert.equal(placeAt(cards, 1, 0, 276), 4, 'dropped in the empty place, from straight above');
  assert.equal(placeAt(cards, 3, 0, 138), 4);
});

test('slides, one column: neighbours move by the dragged row\'s height and the gap', () => {
  const list = rows(137, 65, 100);
  assert.deepEqual(slides(list, 0, 2), [{ dx: 0, dy: 0 }, { dx: 0, dy: -145 }, { dx: 0, dy: -145 }]);
  assert.deepEqual(slides(list, 2, 1), [{ dx: 0, dy: 0 }, { dx: 0, dy: 108 }, { dx: 0, dy: 0 }]);
  assert.deepEqual(slides(list, 1, 1), list.map(() => ({ dx: 0, dy: 0 })));
});

test('slides, two columns: cards move one place, across rows where the grid turns', () => {
  const cards = grid(5);
  const still = { dx: 0, dy: 0 };
  assert.deepEqual(slides(cards, 0, 2), [still, { dx: -183, dy: 0 }, { dx: 183, dy: -138 }, still, still]);
  assert.deepEqual(slides(cards, 4, 2), [still, still, { dx: 183, dy: 0 }, { dx: -183, dy: 138 }, still]);
});

test('slides and movedTo agree: each card slides to the place it will have', () => {
  const cards = grid(5);
  for (let from = 0; from < 5; from += 1) {
    for (let to = 0; to < 5; to += 1) {
      const order = movedTo([0, 1, 2, 3, 4], from, to);
      slides(cards, from, to).forEach(({ dx, dy }, i) => {
        if (i === from) return;
        const place = cards[order.indexOf(i)];
        assert.deepEqual([cards[i].left + dx, cards[i].top + dy], [place.left, place.top]);
      });
    }
  }
});

test('placeForKey, one column: up and down one place, left and right do nothing', () => {
  const at = (key, from) => placeForKey(key, { from, count: 4, columns: 1 });
  assert.equal(at('ArrowUp', 2), 1);
  assert.equal(at('ArrowDown', 2), 3);
  assert.equal(at('ArrowUp', 0), 0);
  assert.equal(at('ArrowDown', 3), 3);
  assert.equal(at('ArrowLeft', 2), null);
  assert.equal(at('ArrowRight', 2), null);
  assert.equal(at('Enter', 2), null);
});

test('placeForKey, two columns: left and right one place, up and down one row', () => {
  const at = (key, from, count = 5) => placeForKey(key, { from, count, columns: 2 });
  assert.equal(at('ArrowRight', 0), 1);
  assert.equal(at('ArrowRight', 1), 2, 'on to the next row');
  assert.equal(at('ArrowLeft', 2), 1, 'back to the row before');
  assert.equal(at('ArrowLeft', 0), 0);
  assert.equal(at('ArrowRight', 4), 4);
  assert.equal(at('ArrowDown', 1), 3);
  assert.equal(at('ArrowUp', 3), 1);
  assert.equal(at('ArrowUp', 1), 1);
  assert.equal(at('ArrowDown', 2), 4);
  assert.equal(at('ArrowDown', 3), 4, 'a last row that stops short: its end');
  assert.equal(at('ArrowUp', 4), 2);
  assert.equal(at('ArrowDown', 4), 4);
  assert.equal(at('ArrowDown', 3, 4), 3);
  assert.equal(at('Tab', 1), null);
});

test('movedTo: a copy, with everything in between moved along', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(movedTo(ids, 0, 2), ['b', 'c', 'a', 'd', 'e']);
  assert.deepEqual(movedTo(ids, 4, 1), ['a', 'e', 'b', 'c', 'd']);
  assert.deepEqual(ids, ['a', 'b', 'c', 'd', 'e']);
});
