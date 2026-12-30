// Split — drag to reorder (SPEC §3 Plan, DESIGN §8 Plan [16]), after Daily
// Flow's enableSortable: a grip on each row, the row follows the pointer,
// the other rows slide out of its way as it passes their middle, and the
// order is handed over once, on release, and only if it changed.
//
// Rows are found by data-id, never by index. The helper only reports an
// order: what it means (reorderRoutines, …) is the caller's business, and
// the caller's save re-renders the list.
//
// sortable(listEl, { handle, onDrop, nameOf })
//   listEl:  the <ul>; its <li data-id> children are the rows
//   handle:  selector for a row's grip, a real <button>
//   onDrop:  (orderedIds) => void
//   nameOf:  (id) => the row's name, for the keyboard's announcement
//
// Pointer: a press on the grip starts a drag; anywhere else on the row
// behaves as before (scroll, open, switch). Escape or pointercancel puts
// the rows back and reports nothing. Near the top or bottom of the visible
// page, the page scrolls so a long list can still be reordered.
//
// Keyboard: ArrowUp / ArrowDown on a grip move its row one place and
// announce "Upper/Lower, 2 of 4". The grip keeps its focus key, so focus
// comes back to it after the re-render.

import { announce } from './components.js';

const rowsOf = (listEl) => [...listEl.children].filter((li) => li.dataset.id);
const idsOf = (rows) => rows.map((li) => li.dataset.id);

// A length token in px (the edge zone and the scroll step come from tokens,
// never from numbers here).
function tokenPx(el, name) {
  return parseFloat(getComputedStyle(el).getPropertyValue(name)) || 0;
}

export function sortable(listEl, { handle, onDrop, nameOf = (id) => id } = {}) {
  listEl.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const grip = e.target.closest(handle);
    const row = grip?.closest('li');
    if (!row || row.parentElement !== listEl) return;
    e.preventDefault();
    const ids = idsOf(rowsOf(listEl));
    const from = ids.indexOf(row.dataset.id);
    const to = from + (e.key === 'ArrowUp' ? -1 : 1);
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    announce(`${nameOf(row.dataset.id)}, ${to + 1} of ${ids.length}`);
    onDrop(ids);
  });

  listEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const grip = e.target.closest(handle);
    const row = grip?.closest('li');
    if (!row || row.parentElement !== listEl) return;
    const rows = rowsOf(listEl);
    if (rows.length < 2) return;
    e.preventDefault();
    drag({ e, grip, row, rows, listEl, onDrop });
  });
}

function drag({ e, grip, row, rows, listEl, onDrop }) {
  const from = rows.indexOf(row);
  // Page coordinates, so scrolling mid-drag doesn't move the targets.
  const tops = rows.map((r) => r.getBoundingClientRect().top + window.scrollY);
  const heights = rows.map((r) => r.getBoundingClientRect().height);
  const mids = tops.map((t, i) => t + heights[i] / 2);
  const height = heights[from];
  // The rows are keys, a gap apart: a neighbour moves by the dragged row's
  // height and that gap, into exactly the place it leaves.
  const shift = height + (tops[1] - tops[0] - heights[0]);
  const minDy = tops[0] - tops[from];
  const maxDy = tops.at(-1) + heights.at(-1) - (tops[from] + height);
  const startY = e.clientY + window.scrollY;
  let lastClientY = e.clientY;
  let to = from;
  let dyNow = 0;
  let frame = 0;

  const edge = tokenPx(listEl, '--tap-min');
  const step = tokenPx(listEl, '--space-2');
  const bottomLimit = () => document.querySelector('.tabbar')?.getBoundingClientRect().top ?? window.innerHeight;

  listEl.classList.add('sortable--active');
  row.classList.add('sortable__row--lifted', 'sortable__row--dragging');
  try { grip.setPointerCapture(e.pointerId); } catch { /* capture is a nicety */ }

  function place() {
    const dy = Math.min(maxDy, Math.max(minDy, lastClientY + window.scrollY - startY));
    dyNow = dy;
    row.style.transform = `translateY(${dy}px)`;
    // A neighbour gives way once the dragged row's leading edge passes its
    // middle, so the ends are always reachable, whatever the rows' heights.
    const top = tops[from] + dy;
    const bottom = top + height;
    to = from;
    while (to < rows.length - 1 && bottom > mids[to + 1]) to += 1;
    while (to > 0 && top < mids[to - 1]) to -= 1;
    rows.forEach((r, k) => {
      if (r === row) return;
      const off = (k > from && k <= to) ? -shift : (k < from && k >= to) ? shift : 0;
      r.style.transform = off ? `translateY(${off}px)` : '';
    });
  }

  // While the pointer sits in an edge zone, scroll a step each frame; the
  // closer to the edge, the faster.
  function autoScroll() {
    frame = 0;
    const top = lastClientY;
    const bottom = bottomLimit() - lastClientY;
    let by = 0;
    if (top < edge) by = -step * (1 + (edge - top) / edge);
    else if (bottom < edge) by = step * (1 + (edge - bottom) / edge);
    if (!by) return;
    const before = window.scrollY;
    window.scrollBy(0, by);
    if (window.scrollY === before) return;
    place();
    frame = requestAnimationFrame(autoScroll);
  }

  function onMove(ev) {
    if (ev.pointerId !== e.pointerId) return;
    lastClientY = ev.clientY;
    place();
    if (!frame) frame = requestAnimationFrame(autoScroll);
  }

  function finish(keep) {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    try { grip.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    row.classList.remove('sortable__row--dragging');

    if (keep && to !== from) {
      // Put the row in its place without animating, so nothing jumps while
      // the save re-renders the list.
      listEl.classList.add('sortable--settling');
      const ids = idsOf(rows);
      ids.splice(to, 0, ...ids.splice(from, 1));
      for (const r of rows) r.style.transform = '';
      const anchor = rows.filter((r) => r !== row)[to] ?? null;
      listEl.insertBefore(row, anchor);
      row.classList.remove('sortable__row--lifted');
      listEl.classList.remove('sortable--active');
      requestAnimationFrame(() => listEl.classList.remove('sortable--settling'));
      onDrop(ids);
      return;
    }
    // Cancelled or dropped where it started: everything slides back.
    for (const r of rows) r.style.transform = '';
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      row.classList.remove('sortable__row--lifted');
      listEl.classList.remove('sortable--active');
    };
    if (dyNow === 0) { settle(); return; }
    // The row stays lifted until it's back, so it slides over its
    // neighbours, not under them. transitionend can be skipped (a
    // re-render, a hidden tab), so the slide's duration is the backstop.
    row.addEventListener('transitionend', settle, { once: true });
    setTimeout(settle, tokenPx(listEl, '--dur-move') * 2);
  }

  function onUp(ev) { if (ev.pointerId === e.pointerId) finish(true); }
  function onCancel(ev) { if (ev.pointerId === e.pointerId) finish(false); }
  function onKey(ev) {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    finish(false);
  }

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onKey, true);
}
