// Split — what the Stats screen and the summary's New bests show
// (SPEC §3 Stats, §6; DESIGN §7.15–7.16, §8): a lift card per weighted
// exercise, filtering the cards by muscle, their mini history bars, the
// e1RM chart's scale and geometry, and which exercises a finished session
// set a new best on. Pure: no DOM, storage, clock or randomness. The
// estimates themselves come from js/e1rm.js; nothing here is stored
// (SPEC §1.3).

import { sessionBests, bestOf, bestE1rm } from './e1rm.js';
import { MUSCLES, matchesMuscle } from './library.js';
import { WEIGHT_STEP, MONTHS_SHORT, formatWeight } from './units.js';

// Mini bars: the last 7 sessions, scaled from 90% of the lowest to the
// highest (DESIGN §7.15).
export const BAR_COUNT = 7;
export const BAR_FLOOR = 0.9;

// Floating-point slack when comparing two estimates (as in e1rm.js).
const EPS = 1e-9;

// e1RM is an estimate, so it's shown as a whole number: "263 lb" for
// 225 × 5 (262.5). The same rounding is used for the change on a card, so
// "↑ 10" is always the difference of the two numbers shown.
export const roundE1rm = (value) => Math.round(value);
export const formatE1rm = (value) => String(roundE1rm(value));

// ── Lift cards ──────────────────────────────────────────────────────

// One card per weighted exercise with at least one eligible set in the
// finished sessions, most recently trained first (ties by name).
//   sessions:   finished sessions (kept history, SPEC §9)
//   exerciseOf: id → exercise, or null/undefined for one it doesn't know
//   units:      the display unit
// Each card is liftCard()'s shape.
export function liftCards({ sessions, exerciseOf, units }) {
  const ids = new Set();
  for (const s of sessions) {
    if (!s?.finishedAt) continue;
    for (const e of s.entries ?? []) ids.add(e.exerciseId);
  }
  const cards = [];
  for (const id of ids) {
    const exercise = exerciseOf(id);
    if (exercise?.kind !== 'weighted') continue;
    const points = sessionBests({ sessions, exercise, units });
    if (points.length > 0) cards.push(liftCard(exercise, points));
  }
  return cards.sort((a, b) =>
    Date.parse(b.latest.date) - Date.parse(a.latest.date)
    || a.exercise.name.localeCompare(b.exercise.name));
}

// A card from an exercise's curve points (oldest first, at least one).
//   { exercise, points, best, latest, pr, change, bars }
// - best:   the highest point (SPEC §6: shown with its date)
// - latest: the newest point
// - pr:     the newest session beat every earlier one. The first session
//           ever isn't a PR: there was no best for it to go up from.
// - change: on a PR, how much the shown e1RM went up (whole numbers), or
//           null when it isn't a PR or rounds to no change
export function liftCard(exercise, points) {
  const latest = points.at(-1);
  const earlier = bestOf(points.slice(0, -1));
  const pr = earlier !== null && latest.e1rm > earlier.e1rm + EPS;
  const diff = pr ? roundE1rm(latest.e1rm) - roundE1rm(earlier.e1rm) : 0;
  return {
    exercise,
    points,
    best: bestOf(points),
    latest,
    pr,
    change: diff > 0 ? diff : null,
    bars: miniBars(points, { pr }),
  };
}

// The lift cards for one primary muscle, and the chips to choose it with
// (DESIGN §7.15). Card order doesn't change.
//   cards:  liftCards()'s result
//   chosen: a muscle, or null for All
//   { cards, muscle, all, muscles: [{ id, count, selected }], showChips }
// - muscle:    the one used. It's null (All) when the chosen muscle has no
//              cards, or when the chips are hidden, so a choice that can't
//              be seen never hides a card.
// - all:       the "All" chip's count: every card, once
// - muscles:   each primary muscle with cards, in the Library's order. A
//              card counts under each of its primary muscles.
// - showChips: false when there's only one muscle (or none)
export function filterLifts(cards, chosen = null) {
  const options = MUSCLES
    .map((id) => ({ id, count: cards.filter((c) => matchesMuscle(c.exercise, id)).length }))
    .filter((o) => o.count > 0);
  const showChips = options.length > 1;
  const muscle = showChips && options.some((o) => o.id === chosen) ? chosen : null;
  return {
    cards: cards.filter((c) => matchesMuscle(c.exercise, muscle)),
    muscle,
    all: cards.length,
    muscles: options.map((o) => ({ ...o, selected: o.id === muscle })),
    showChips,
  };
}

// The mini history bars: the last BAR_COUNT points, oldest first.
//   [{ e1rm, height, latest, pr }]   height: 0–1 of the bars' box
// Heights run from 90% of the lowest (0) to the highest (1), so small
// changes show; with every value the same, every bar is full. Only the
// newest bar is `latest`, and it's `pr` when the card is.
export function miniBars(points, { pr = false, count = BAR_COUNT } = {}) {
  const recent = points.slice(-count);
  if (recent.length === 0) return [];
  const values = recent.map((p) => p.e1rm);
  const max = Math.max(...values);
  const base = Math.min(...values) * BAR_FLOOR;
  return recent.map((p, i) => {
    const latest = i === recent.length - 1;
    return {
      e1rm: p.e1rm,
      height: max - base > EPS ? (p.e1rm - base) / (max - base) : 1,
      latest,
      pr: latest && pr,
    };
  });
}

// ── e1RM chart (DESIGN §7.16) ───────────────────────────────────────

// The y range and its three gridlines, top first. The range snaps out to
// the unit's weight step (5 lb / 2.5 kg) and spans an even number of
// steps, so the middle line is a step too. One value (or all the same)
// gets a step either side.
//   { lo, hi, grid: [hi, mid, lo] }
export function chartScale(values, units) {
  return snapScale(values, WEIGHT_STEP[units]);
}

// chartScale() for any step (the cardio chart's 15 s or 0.5).
export function snapScale(values, step) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  let lo = Math.floor(min / step + EPS) * step;
  let hi = Math.ceil(max / step - EPS) * step;
  if (hi - lo < step - EPS) { lo -= step; hi += step; }
  if (Math.round((hi - lo) / step) % 2 === 1) hi += step;
  return { lo: clean(lo), hi: clean(hi), grid: [hi, (lo + hi) / 2, lo].map(clean) };
}

// Floating-point noise off a step multiple (0.1 × 3 → 0.3).
const clean = (n) => Number(n.toPrecision(12));

// Where everything goes in a chart `width` × `height` px. `top` and
// `bottom` are kept clear for the top gridline's label and the dates;
// `side` keeps the end points (and their stroke) inside the box. Points
// sit by date, so gaps between sessions show; a single point is centred.
//   { dots: [{ x, y, point }], path, grid: [{ value, y }], plotTop, plotBottom }
// path is the line's `d`, coordinates to 0.1 px.
export function chartGeometry(points, { width, height, units, top = 0, bottom = 0, side = 0 }) {
  return lineGeometry(points, {
    value: (p) => p.e1rm, scale: chartScale(points.map((p) => p.e1rm), units), width, height, top, bottom, side,
  });
}

// chartGeometry() for any value and scale. flip: lower values at the top
// (pace, where lower is faster); grid stays top first.
export function lineGeometry(points, { value, scale, flip = false, width, height, top = 0, bottom = 0, side = 0 }) {
  const { lo, hi, grid } = scale;
  const plotTop = top;
  const plotBottom = height - bottom;
  const share = (v) => (v - lo) / (hi - lo);
  const y = (v) => (flip
    ? plotTop + share(v) * (plotBottom - plotTop)
    : plotBottom - share(v) * (plotBottom - plotTop));
  const times = points.map((p) => Date.parse(p.date));
  const t0 = times[0];
  const span = times.at(-1) - t0;
  const x = (t) => (span > 0 ? side + ((t - t0) / span) * (width - 2 * side) : width / 2);
  const dots = points.map((point, i) => ({ x: tenth(x(times[i])), y: tenth(y(value(point))), point }));
  return {
    dots,
    path: dots.map((d, i) => `${i === 0 ? 'M' : 'L'}${d.x} ${d.y}`).join(' '),
    grid: (flip ? [...grid].reverse() : grid).map((v) => ({ value: v, y: tenth(y(v)) })),
    plotTop,
    plotBottom,
  };
}

const tenth = (n) => Math.round(n * 10) / 10;

// The dot nearest to x (for touch-drag scrubbing): its index, or -1.
export function nearestDot(dots, x) {
  let best = -1;
  let distance = Infinity;
  dots.forEach((d, i) => {
    const dx = Math.abs(d.x - x);
    if (dx < distance) { distance = dx; best = i; }
  });
  return best;
}

// Whether every session can have its own open circle (DESIGN §7.16 [13]):
// true when no two neighbouring dots are closer than `gap` in x, so the
// circles never overlap. With fewer than two dots there's nothing to crowd.
export function dotsFit(dots, gap) {
  return dots.every((d, i) => i === 0 || d.x - dots[i - 1].x >= gap);
}

// ── Chart range (SPEC §3 Stats, phase 14) ───────────────────────────

// How many months back each range reaches; All has no start.
export const CHART_RANGES = Object.freeze({ '3m': 3, '1y': 12, all: null });

// The first local date a range keeps, 'YYYY-MM-DD': the same day `months`
// back from now's local date, clamped to that month's last day (3 months
// back from May 31 is Feb 28). null for All.
export function rangeStart(range, now) {
  if (!(range in CHART_RANGES)) throw new Error(`Unknown chart range "${range}"`);
  const months = CHART_RANGES[range];
  if (months === null) return null;
  const d = new Date(now);
  const first = new Date(d.getFullYear(), d.getMonth() - months, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return ymd(first.getFullYear(), first.getMonth() + 1, Math.min(d.getDate(), lastDay));
}

// The chart points inside a range, by each point's local start date, in
// their order. All keeps every point.
export function chartPoints(points, range, now) {
  const start = rangeStart(range, now);
  if (start === null) return points;
  return points.filter((p) => {
    const d = new Date(p.date);
    return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()) >= start;
  });
}

const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;

// The chart's aria-label (DESIGN §7.16): "Estimated 1RM, 185 to 231 lb,
// Jun to Nov". One value: "231 lb"; one month: "Nov". When the first and
// last points are in different years, each month gets its year.
export function chartLabel(points, units) {
  const values = points.map((p) => roundE1rm(p.e1rm));
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const weight = lo === hi ? `${lo} ${units}` : `${lo} to ${hi} ${units}`;
  return `Estimated 1RM, ${weight}, ${monthSpan(points)}`;
}

// The months a chart's points cover, for its label: "Jun to Nov", "Nov",
// or "Nov 2025 to Feb 2026" across years.
export function monthSpan(points) {
  const first = new Date(points[0].date);
  const last = new Date(points.at(-1).date);
  const years = first.getFullYear() !== last.getFullYear();
  const month = (d) => `${MONTHS_SHORT[d.getMonth()]}${years ? ` ${d.getFullYear()}` : ''}`;
  const sameMonth = !years && first.getMonth() === last.getMonth();
  return sameMonth ? month(first) : `${month(first)} to ${month(last)}`;
}

// A gridline's label: the weight as DESIGN §12.3 writes it ("185", "117.5").
export const gridLabel = (value, units) => formatWeight(value, units);

// ── New bests in the session summary (SPEC §6) ──────────────────────

// The exercises whose best e1RM this finished session raised, in workout
// order: its best eligible set beats the best of every other kept session.
// An exercise with no earlier estimate isn't listed (nothing went up).
//   before:     the finished sessions before this one (it's skipped if
//               it's among them)
//   session:    the session just finished (finishSession's result)
//   exerciseOf: id → exercise
//   [{ exercise, best, previous }]   best / previous: e1rm.js points
export function newBests({ before, session, exerciseOf, units }) {
  const others = before.filter((s) => s?.id !== session.id);
  const out = [];
  const seen = new Set();
  for (const entry of session.entries ?? []) {
    if (seen.has(entry.exerciseId)) continue;
    seen.add(entry.exerciseId);
    const exercise = exerciseOf(entry.exerciseId);
    if (exercise?.kind !== 'weighted') continue;
    const best = bestOf(sessionBests({ sessions: [session], exercise, units }));
    if (!best) continue;
    const previous = bestE1rm({ sessions: others, exercise, units });
    if (previous && best.e1rm > previous.e1rm + EPS) out.push({ exercise, best, previous });
  }
  return out;
}

// New bests for a session already in the log (Train's Last workout sheet,
// phase 15): newBests against only the sessions that started before it,
// so it reads as the summary did when the session finished. A later
// session that beat it doesn't take its PR away.
//   sessions: the logged sessions (this one may be among them)
export function sessionNewBests({ session, sessions, exerciseOf, units }) {
  const started = Date.parse(session.startedAt);
  const before = sessions.filter((s) => s && s.id !== session.id && Date.parse(s.startedAt) < started);
  return newBests({ before, session, exerciseOf, units });
}
