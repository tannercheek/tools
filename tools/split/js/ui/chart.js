// Split — the Stats line chart (DESIGN §7.16): the e1RM curve on a lift's
// detail and the pace or speed curve on a cardio detail, with the range
// control above either (phase 14). It only draws;
// the scale, positions and words come from the caller's pure module
// (js/progress.js, js/cardio.js).

import { chartPoints, dotsFit, nearestDot } from '../progress.js';
import { dayLabel } from '../units.js';
import { h, svg, card, segmented } from './components.js';

// A token's value in px, read from where the chart is.
const px = (el, name) => parseFloat(getComputedStyle(el).getPropertyValue(name)) || 0;

// The line chart, drawn to the box's width (and its CSS height) once it's
// laid out, and again when the width changes. No preserveAspectRatio
// tricks: the viewBox is the box, so text never stretches.
//   points:    oldest first, each with a `date` (ISO)
//   ariaLabel: the summary a screen reader hears
//   geometry:  ({ width, height, top, bottom, side }) → lineGeometry()'s shape
//   gridText:  a gridline's value → its label
//   scrubText: a point → [value (tabular), rest (unit and date)]
//   now:       ISO timestamp, for "Today" / "Yesterday" under the line
export function lineChart({ points, ariaLabel, geometry, gridText, scrubText, now }) {
  const box = h('div', { class: 'chart' });
  const el = svg('svg', { class: 'chart__svg', role: 'img', 'aria-label': ariaLabel });
  box.append(el);
  let width = 0;
  let geo = null;
  let scrub = null;

  function draw() {
    const w = Math.floor(box.clientWidth);
    const ht = Math.floor(box.clientHeight);
    if (!w || !ht || w === width) return;
    width = w;
    const micro = px(box, '--fs-micro');
    const gap = px(box, '--space-1');
    const pointR = px(box, '--chart-point-r');
    const ring = px(box, '--chart-line-w');
    geo = geometry({
      width: w,
      height: ht,
      top: micro + px(box, '--space-2'),
      bottom: micro + px(box, '--space-3'),
      side: pointR + ring,
    });
    const last = geo.dots.at(-1);
    const first = geo.dots[0];
    const dates = geo.dots.length === 1
      ? [svg('text', { class: 'chart__axis', x: w / 2, y: ht - gap, 'text-anchor': 'middle' }, dayLabel(first.point.date, now))]
      : [
        svg('text', { class: 'chart__axis', x: 0, y: ht - gap, 'text-anchor': 'start' }, dayLabel(first.point.date, now)),
        svg('text', { class: 'chart__axis', x: w, y: ht - gap, 'text-anchor': 'end' }, dayLabel(last.point.date, now)),
      ];
    scrub = scrubber(geo, scrubText, w, { gap, pad: px(box, '--space-2'), radius: px(box, '--radius-check'), pointR });
    // An open circle per session when they fit without overlapping (they
    // may touch) [13]; otherwise only the latest, which is filled. A
    // circle's outer width is its diameter plus the ring.
    const open = dotsFit(geo.dots, 2 * pointR + ring)
      ? geo.dots.slice(0, -1).map((d) => svg('circle', { class: 'chart__dot', cx: d.x, cy: d.y, r: pointR }))
      : [];
    el.setAttribute('viewBox', `0 0 ${w} ${ht}`);
    el.setAttribute('width', w);
    el.setAttribute('height', ht);
    // Gridlines, then the line, then the labels (knocked out of the line,
    // so they stay readable where it crosses them), then the points on top.
    el.replaceChildren(
      ...geo.grid.map((g) => svg('line', { class: 'chart__grid', x1: 0, x2: w, y1: g.y, y2: g.y })),
      svg('path', { class: 'chart__line', d: geo.path }),
      ...geo.grid.map((g) => svg('text', { class: 'chart__axis', x: w, y: g.y - gap, 'text-anchor': 'end' }, gridText(g.value))),
      ...dates,
      ...open,
      svg('circle', { class: 'chart__point', cx: last.x, cy: last.y, r: pointR }),
      scrub.group);
  }

  // Touch-drag (or hover) scrubbing: a rule at the nearest session, with
  // its value above it. Vertical swipes still scroll the page (CSS
  // touch-action: pan-y).
  const move = (e) => {
    if (!geo) return;
    const x = e.clientX - el.getBoundingClientRect().left;
    scrub.show(nearestDot(geo.dots, x));
  };
  el.addEventListener('pointerdown', (e) => {
    try { el.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    move(e);
  });
  el.addEventListener('pointermove', move);
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    el.addEventListener(type, (e) => { if (type !== 'pointerup' || e.pointerType !== 'mouse') scrub?.hide(); });
  }

  if (typeof ResizeObserver === 'function') new ResizeObserver(draw).observe(box);
  return box;
}

// The scrub rule, the session's point filled in, and its label (value
// tabular, unit and date proportional) on a small outlined card
// [13] above the plot, over the gridline labels. Kept inside the chart's
// width.
function scrubber(geo, scrubText, width, { gap, pad, radius, pointR }) {
  const line = svg('line', { class: 'chart__rule', y1: geo.plotTop, y2: geo.plotBottom });
  const dot = svg('circle', { class: 'chart__point', r: pointR });
  const value = svg('tspan', { class: 'chart__value-num' });
  const rest = svg('tspan', { class: 'chart__value-unit' });
  const text = svg('text', { class: 'chart__value', y: geo.plotTop - gap, 'text-anchor': 'middle' }, value, rest);
  const tip = svg('rect', { class: 'chart__tip', rx: radius, ry: radius });
  const group = svg('g', { class: 'chart__scrub', visibility: 'hidden', 'aria-hidden': 'true' }, line, dot, tip, text);
  return {
    group,
    show(i) {
      const d = geo.dots[i];
      if (!d) return;
      line.setAttribute('x1', d.x);
      line.setAttribute('x2', d.x);
      dot.setAttribute('cx', d.x);
      dot.setAttribute('cy', d.y);
      [value.textContent, rest.textContent] = scrubText(d.point);
      group.setAttribute('visibility', 'visible');
      text.setAttribute('x', d.x);
      const box = text.getBBox();
      const half = box.width / 2 + pad;
      const x = Math.min(Math.max(d.x, half), width - half);
      text.setAttribute('x', x);
      tip.setAttribute('x', x - half);
      tip.setAttribute('y', box.y - gap);
      tip.setAttribute('width', half * 2);
      tip.setAttribute('height', box.height + gap * 2);
    },
    hide() { group.setAttribute('visibility', 'hidden'); },
  };
}

// ── Chart range (SPEC §3 Stats, phase 14; DESIGN §8 Stats) ──────────

// The ranges (progress.js CHART_RANGES), each with its segment's
// accessible name (it starts with the label, for voice control) and the
// line an empty range shows in the chart card.
export const CHART_RANGE_OPTIONS = Object.freeze([
  { value: '3m', label: '3M', name: '3M, last 3 months', empty: 'No sessions in the last 3 months' },
  { value: '1y', label: '1Y', name: '1Y, last 12 months', empty: 'No sessions in the last 12 months' },
  { value: 'all', label: 'All', name: 'All, all kept history', empty: 'No sessions yet' },
]);

// One choice for every curve, a lift's or a cardio activity's. Kept until
// the app reloads; never saved.
let chosenRange = 'all';

// The 3M / 1Y / All control over a curve, then its card. Only the curve
// follows the range: draw(points in range) makes it, so its scale, dates
// and label come from what's left. A range with no sessions keeps the
// card's height and says so in one line, and the control stays above it
// so it can be switched out of.
//   points: oldest first, each with a `date` (ISO)
//   draw:   points → the lineChart() for them
export function rangedChart({ points, now, rerender, draw }) {
  const option = CHART_RANGE_OPTIONS.find((o) => o.value === chosenRange);
  const shown = chartPoints(points, chosenRange, now);
  const range = segmented({
    label: 'Range',
    options: CHART_RANGE_OPTIONS,
    value: chosenRange,
    visibleLabel: false,
    slides: true,
    focusKey: 'chart-range',
    onChange: (value) => { chosenRange = value; rerender?.(); },
  });
  const body = shown.length === 0 ? h('p', { class: 'chart chart--empty' }, option.empty) : draw(shown);
  return h('div', { class: 'stack' }, range, card({ className: 'chart-card' }, body));
}
