// Split — where a dragged item lands (SPEC §3 Plan, DESIGN §8 Plan [16]
// [20]). Pure: js/ui/sortable.js measures the items and moves them; this
// works out the places. An item's place is its index in the list.
//
// boxes: the items' boxes before anything moved, in list order, as
//        { left, top, width, height }. Cards fill a grid row by row, so the
//        layout can be read from them; nobody has to say what it is.

const right = (box) => box.left + box.width;
const bottom = (box) => box.top + box.height;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

// How many columns the items are laid out in: the first row runs on for as
// long as each item starts to the right of the one before.
export function columnCount(boxes) {
  let n = 1;
  while (n < boxes.length && boxes[n].left > boxes[n - 1].left) n += 1;
  return n;
}

// A drag of (dx, dy), kept within the list. In one column that leaves no
// room sideways, so a row only moves up and down.
export function clampMove(boxes, from, dx, dy) {
  const box = boxes[from];
  return {
    dx: clamp(dx, Math.min(...boxes.map((b) => b.left)) - box.left, Math.max(...boxes.map(right)) - right(box)),
    dy: clamp(dy, Math.min(...boxes.map((b) => b.top)) - box.top, Math.max(...boxes.map(bottom)) - bottom(box)),
  };
}

// The place an item takes once it has moved by (dx, dy).
//   One column: a neighbour gives way once the item's leading edge passes
//   its middle, so the ends are always reachable, whatever the heights.
//   A grid: the place whose centre is nearest the item's own. A tie goes to
//   the place it came from, else the earlier one. Empty places at the end of
//   the last row count as the last place.
export function placeAt(boxes, from, dx, dy) {
  const box = boxes[from];
  const last = boxes.length - 1;
  const columns = columnCount(boxes);
  let to = from;
  if (columns === 1) {
    const middle = (b) => b.top + b.height / 2;
    while (to < last && bottom(box) + dy > middle(boxes[to + 1])) to += 1;
    if (to > from) return to;
    while (to > 0 && box.top + dy < middle(boxes[to - 1])) to -= 1;
    return to;
  }
  const places = [...boxes];
  while (places.length % columns !== 0) {
    const { left, width } = boxes[places.length % columns];
    places.push({ ...boxes[last], left, width });
  }
  const away = (b) => Math.hypot(
    b.left + b.width / 2 - (box.left + box.width / 2 + dx),
    b.top + b.height / 2 - (box.top + box.height / 2 + dy),
  );
  places.forEach((b, i) => { if (away(b) < away(places[to])) to = i; });
  return Math.min(to, last);
}

// How far each item slides, as { dx, dy }, to make room for the one going
// from → to. The moved item's own entry is zero: it follows the pointer.
//   One column: by its height and the gap, into exactly the place it
//   leaves, whatever the heights. A grid: into the next or previous item's
//   place, which can be at the other end of another row.
export function slides(boxes, from, to) {
  const oneColumn = columnCount(boxes) === 1;
  const gap = oneColumn && boxes.length > 1 ? boxes[1].top - bottom(boxes[0]) : 0;
  return boxes.map((box, i) => {
    const step = i > from && i <= to ? -1 : i < from && i >= to ? 1 : 0;
    if (step === 0) return { dx: 0, dy: 0 };
    if (oneColumn) return { dx: 0, dy: step * (boxes[from].height + gap) };
    return { dx: boxes[i + step].left - box.left, dy: boxes[i + step].top - box.top };
  });
}

// The place an arrow key moves an item to: `from` when it's already at that
// end, or null when the key does nothing in this layout.
//   One column: up and down, one place. A grid: left and right, one place
//   (on to the next or previous row at a row's end); up and down, one row.
//   Down into a last row that stops short of this column takes its end.
export function placeForKey(key, { from, count, columns }) {
  const sideways = { ArrowLeft: -1, ArrowRight: 1 }[key];
  const rows = { ArrowUp: -1, ArrowDown: 1 }[key];
  if (sideways) return columns === 1 ? null : clamp(from + sideways, 0, count - 1);
  if (!rows) return null;
  const to = from + rows * columns;
  if (to < 0) return from;
  if (to < count) return to;
  const rowOf = (i) => Math.floor(i / columns);
  return rowOf(from) < rowOf(count - 1) ? count - 1 : from;
}

// The list with the item at `from` moved to `to`.
export function movedTo(list, from, to) {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
