// Split — blocks: any list of items carrying a `group` (a workout's slots,
// a session's entries) seen as supersets and lone items (SPEC §2
// Superset, §9: the same group on adjacent items is a superset).
// Pure: no DOM, storage, clock or randomness. New group ids come in through
// an `ids` helper (model.makeIds).
//
// Every function returns a new list and leaves the one passed in untouched.
// When nothing would change (an unknown id, a move past the end) it returns
// the same list, so callers can skip the save. plan.js uses these for slots
// and session.js for entries, so the workout editor and a session follow
// the same rules.

// Items split into blocks: adjacent items sharing a group form one
// superset block; every other item is a block of its own.
export function blocksOf(items) {
  const blocks = [];
  for (const item of items) {
    const prev = blocks.at(-1);
    if (item.group && prev && prev[0].group === item.group) prev.push(item);
    else blocks.push([item]);
  }
  return blocks;
}

// Move an item up (delta −1) or down (+1):
// - inside a superset, it swaps places with the next item in that superset;
// - otherwise its whole block (the superset it leads or ends, or the item
//   alone) swaps with the neighbouring block, so a lone item hops over a
//   superset instead of landing inside it.
// Use ungroupIn to take an item out of a superset.
export function moveIn(items, id, delta) {
  const i = items.findIndex((x) => x.id === id);
  if (i === -1) return items;
  const item = items[i];
  const neighbour = items[i + delta];
  if (item.group && neighbour?.group === item.group) {
    return items.with(i, neighbour).with(i + delta, item);
  }
  const blocks = blocksOf(items);
  const b = blocks.findIndex((block) => block.includes(item));
  const other = b + delta;
  if (other < 0 || other >= blocks.length) return items;
  return blocks.with(b, blocks[other]).with(other, blocks[b]).flat();
}

export function canMoveIn(items, id, delta) {
  return moveIn(items, id, delta) !== items;
}

// Whether an item can be supersetted with the one after it: there is one,
// and it isn't already in the same superset.
export function canSupersetWithNextIn(items, id) {
  const i = items.findIndex((x) => x.id === id);
  if (i === -1 || i === items.length - 1) return false;
  return !items[i].group || items[i].group !== items[i + 1].group;
}

// Join an item and the next one into one superset. Either may already be
// in one; both supersets merge, keeping the first group id there is (or a
// new one from ids.group()).
export function supersetWithNextIn(items, id, ids) {
  if (!canSupersetWithNextIn(items, id)) return items;
  const i = items.findIndex((x) => x.id === id);
  const blocks = blocksOf(items);
  const b = blocks.findIndex((block) => block.includes(items[i]));
  const group = items[i].group || items[i + 1].group || ids.group();
  const joining = new Set([...blocks[b], ...blocks[b + 1]]);
  return items.map((x) => (joining.has(x) && x.group !== group ? { ...x, group } : x));
}

// Ungroup the superset this item is in: every item in it stands alone again.
export function ungroupIn(items, id) {
  const item = items.find((x) => x.id === id);
  if (!item || !item.group) return items;
  const block = blocksOf(items).find((b) => b.includes(item));
  return items.map((x) => (block.includes(x) ? { ...x, group: null } : x));
}

// Clear the group on any item that no longer has a partner beside it.
export function dropLoneGroups(items) {
  const lone = new Set(blocksOf(items).filter((b) => b.length === 1 && b[0].group).map((b) => b[0]));
  return lone.size === 0 ? items : items.map((x) => (lone.has(x) ? { ...x, group: null } : x));
}
