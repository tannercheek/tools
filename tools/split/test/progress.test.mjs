import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  liftCards, liftCard, filterLifts, miniBars, chartScale, chartGeometry, nearestDot, dotsFit, chartLabel, gridLabel,
  snapScale, lineGeometry, monthSpan, rangeStart, chartPoints,
  newBests, sessionNewBests, roundE1rm, formatE1rm, BAR_COUNT,
} from '../js/progress.js';
import { sessionBests, sourceLine } from '../js/e1rm.js';
import { MUSCLES } from '../js/library.js';
import { RANGE_LABEL, RANGE_OPTIONS } from '../js/ui/progress.js';

// Local-time timestamps, so dates don't shift with the machine's timezone.
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
const NOW = at(2026, 11, 27);

const close = (actual, expected, msg) => assert.ok(Math.abs(actual - expected) < 1e-9, `${msg ?? ''} ${actual} ≈ ${expected}`);

function set(id, values, done = true) {
  return {
    id, target: { weight: null, reps: 5, seconds: null, distance: null, amrap: false },
    weight: null, unit: 'lb', reps: null, seconds: null, distance: null,
    effort: null, done, doneAt: done ? at(2026, 1, 1) : null, ...values,
  };
}
function entry(id, exerciseId, sets, extra = {}) {
  return { id, exerciseId, group: null, why: '', sets, ...extra };
}
function session(id, date, entries, { finished = true } = {}) {
  return { id, routineId: 'r1', workoutId: 'w1', name: '', startedAt: date, finishedAt: finished ? date : null, entries };
}

const SQUAT = { id: 'Barbell_Squat', name: 'Barbell squat', kind: 'weighted', equipment: 'barbell', region: 'lower' };
const BENCH = { id: 'Barbell_Bench_Press', name: 'Bench press', kind: 'weighted', equipment: 'barbell', region: 'upper' };
const ROW = { id: 'Bent_Over_Barbell_Row', name: 'Barbell row', kind: 'weighted', equipment: 'barbell', region: 'upper' };
const PULLUP = { id: 'Pullups', name: 'Pull-up', kind: 'bodyweight', equipment: 'bodyweight', region: 'upper' };
const PLANK = { id: 'Plank', name: 'Plank', kind: 'timed', equipment: 'bodyweight', region: 'upper' };
const LIBRARY = new Map([SQUAT, BENCH, ROW, PULLUP, PLANK].map((e) => [e.id, e]));
const exerciseOf = (id) => LIBRARY.get(id);

// The hand calculation (PLAN 2.5 "done when"), Epley w × (1 + r/30):
//   Squat  Sep 10  225 × 5  → 225 × 35/30 = 262.5
//          Sep 17  235 × 5  → 235 × 35/30 = 274.1667   ← best
//          Sep 24  245 × 3  → 245 × 33/30 = 269.5
//   Bench  Sep 12  185 × 5  → 185 × 35/30 = 215.8333
//                  175 × 8  → 175 × 38/30 = 221.6667   ← that session's best
//          Sep 26  195 × 5  → 195 × 35/30 = 227.5      ← best, a PR
//                  (shown 228; up 228 − 222 = 6)
const HISTORY = [
  session('s1', at(2026, 9, 10), [
    entry('e1', SQUAT.id, [set('a', { weight: 225, reps: 5 }), set('b', { weight: 215, reps: 5 })]),
    entry('e2', PULLUP.id, [set('c', { weight: null, reps: 8 })]),
  ]),
  session('s2', at(2026, 9, 12), [
    entry('e3', BENCH.id, [set('d', { weight: 185, reps: 5 }), set('e', { weight: 175, reps: 8 })]),
    entry('e4', PLANK.id, [set('f', { seconds: 45, reps: null })]),
  ]),
  session('s3', at(2026, 9, 17), [entry('e5', SQUAT.id, [set('g', { weight: 235, reps: 5 })])]),
  session('s4', at(2026, 9, 24), [entry('e6', SQUAT.id, [set('h', { weight: 245, reps: 3 })])]),
  session('s5', at(2026, 9, 26), [entry('e7', BENCH.id, [set('i', { weight: 195, reps: 5 })])]),
];

// ── Lift cards ──────────────────────────────────────────────────────

test('hand calculation: squat and bench e1RM, source set, date and change', () => {
  const cards = liftCards({ sessions: HISTORY, exerciseOf, units: 'lb' });
  assert.deepEqual(cards.map((c) => c.exercise.id), [BENCH.id, SQUAT.id], 'weighted only, most recent first');

  const [bench, squat] = cards;
  close(squat.best.e1rm, 235 * 35 / 30);
  assert.equal(formatE1rm(squat.best.e1rm), '274');
  assert.equal(sourceLine(squat.best, 'lb', NOW), 'from 235 × 5 · Sep 17');
  assert.equal(squat.best.date, at(2026, 9, 17));
  close(squat.latest.e1rm, 269.5);
  assert.equal(squat.pr, false, '269.5 is below 274.17');
  assert.equal(squat.change, null);
  assert.deepEqual(squat.points.map((p) => p.sessionId), ['s1', 's3', 's4']);

  close(bench.best.e1rm, 227.5);
  assert.equal(formatE1rm(bench.best.e1rm), '228');
  assert.equal(sourceLine(bench.best, 'lb', NOW), 'from 195 × 5 · Sep 26');
  assert.equal(bench.pr, true);
  assert.equal(bench.change, 6);
});

test('a session\'s best set wins over its others (175 × 8 beats 185 × 5)', () => {
  const bench = liftCards({ sessions: HISTORY, exerciseOf, units: 'lb' })[0];
  close(bench.points[0].e1rm, 175 * 38 / 30);
  assert.equal(bench.points[0].setId, 'e');
});

test('liftCards: skips non-weighted, unknown, unfinished and no-estimate exercises', () => {
  const sessions = [
    ...HISTORY,
    session('x1', at(2026, 10, 1), [entry('x', 'Not_In_Library', [set('x1', { weight: 100, reps: 5 })])]),
    session('x2', at(2026, 10, 2), [entry('y', ROW.id, [set('y1', { weight: 95, reps: 15 })])]),
    session('x3', at(2026, 10, 3), [entry('z', ROW.id, [set('z1', { weight: 95, reps: 5 })])], { finished: false }),
  ];
  const ids = liftCards({ sessions, exerciseOf, units: 'lb' }).map((c) => c.exercise.id);
  assert.deepEqual(ids, [BENCH.id, SQUAT.id]);
});

test('liftCards: same latest date sorts by name; none → empty', () => {
  const day = at(2026, 10, 5);
  const sessions = [session('a', day, [
    entry('1', SQUAT.id, [set('1a', { weight: 100, reps: 5 })]),
    entry('2', ROW.id, [set('2a', { weight: 100, reps: 5 })]),
  ])];
  assert.deepEqual(liftCards({ sessions, exerciseOf, units: 'lb' }).map((c) => c.exercise.name), ['Barbell row', 'Barbell squat']);
  assert.deepEqual(liftCards({ sessions: [], exerciseOf, units: 'lb' }), []);
});

test('liftCards in kg: sets logged in lb convert (rounded to 0.5) before the formula', () => {
  const sessions = [session('k', at(2026, 10, 1), [entry('k1', SQUAT.id, [set('k1a', { weight: 225, reps: 5 })])])];
  const [card] = liftCards({ sessions, exerciseOf, units: 'kg' });
  // 225 lb = 102.06 kg → 102 kg shown; 102 × 35/30 = 119
  assert.equal(card.best.weight, 102);
  close(card.best.e1rm, 119);
  assert.equal(sourceLine(card.best, 'kg'), 'from 102 × 5');
});

test('PR: the latest session beats every earlier one; first time and a tie are not PRs', () => {
  const p = (e1rm, d) => ({ e1rm, date: at(2026, 9, d) });
  assert.equal(liftCard(SQUAT, [p(200, 1)]).pr, false, 'first session ever');
  assert.equal(liftCard(SQUAT, [p(200, 1), p(200, 2)]).pr, false, 'a tie');
  assert.equal(liftCard(SQUAT, [p(210, 1), p(200, 2), p(205, 3)]).pr, false, 'up on last time but under the best');
  const pr = liftCard(SQUAT, [p(200, 1), p(210, 2), p(221.6, 3)]);
  assert.equal(pr.pr, true);
  assert.equal(pr.change, 222 - 210);
  assert.equal(pr.best, pr.latest);
});

test('PR change: rounded difference of the numbers shown; null when it rounds to nothing', () => {
  const p = (e1rm, d) => ({ e1rm, date: at(2026, 9, d) });
  const tiny = liftCard(SQUAT, [p(262.6, 1), p(262.9, 2)]);
  assert.equal(tiny.pr, true, 'still a new best');
  assert.equal(tiny.change, null, '263 → 263');
  assert.equal(liftCard(SQUAT, [p(262.4, 1), p(262.5, 2)]).change, 1, '262 → 263');
});

test('roundE1rm / formatE1rm: whole numbers, .5 rounds up', () => {
  assert.equal(roundE1rm(262.5), 263);
  assert.equal(roundE1rm(274.1667), 274);
  assert.equal(formatE1rm(215.8333), '216');
  assert.equal(formatE1rm(119), '119');
});

// ── Lift filter ─────────────────────────────────────────────────────

// Lift cards from real sessions, newest first. `lifts` is [id, primary,
// secondary?] in that order, each logged one day before the last.
function cardsFor(...lifts) {
  const known = new Map(lifts.map(([id, primary, secondary = []]) =>
    [id, { id, name: id, kind: 'weighted', equipment: null, region: 'upper', muscles: { primary, secondary } }]));
  const sessions = lifts.map(([id], i) =>
    session(`s-${id}`, at(2026, 10, 28 - i), [entry(`e-${id}`, id, [set(`x-${id}`, { weight: 100, reps: 5 })])]));
  return liftCards({ sessions, exerciseOf: (id) => known.get(id), units: 'lb' });
}
const names = (cards) => cards.map((c) => c.exercise.id);
const counts = (result) => result.muscles.map((m) => [m.id, m.count]);

const MIXED = () => cardsFor(
  ['row', ['middle back'], ['biceps', 'lats']],
  ['bench', ['chest'], ['shoulders', 'triceps']],
  ['squat', ['quadriceps'], ['glutes']],
  ['fly', ['chest']],
);

test('filterLifts: All keeps every card, with each primary muscle and its count in Library order', () => {
  const cards = MIXED();
  const r = filterLifts(cards);
  assert.deepEqual(r.cards, cards);
  assert.equal(r.muscle, null);
  assert.equal(r.all, 4);
  assert.equal(r.showChips, true);
  assert.deepEqual(counts(r), [['chest', 2], ['middle back', 1], ['quadriceps', 1]], 'no secondary muscles');
  assert.deepEqual(r.muscles.map((m) => m.id), MUSCLES.filter((m) => r.muscles.some((o) => o.id === m)));
  assert.ok(r.muscles.every((m) => !m.selected));
});

test('filterLifts: a muscle keeps its cards in the same order, and every count stays', () => {
  const cards = MIXED();
  const r = filterLifts(cards, 'chest');
  assert.deepEqual(names(r.cards), ['bench', 'fly']);
  assert.equal(r.cards[0], cards[1], 'the same card objects');
  assert.equal(r.muscle, 'chest');
  assert.equal(r.all, 4);
  assert.deepEqual(counts(r), counts(filterLifts(cards)));
  assert.deepEqual(r.muscles.filter((m) => m.selected).map((m) => m.id), ['chest']);
  assert.deepEqual(names(cards), ['row', 'bench', 'squat', 'fly'], 'the input is unchanged');
});

test('filterLifts: an exercise with several primary muscles is under each, but once in All', () => {
  const cards = cardsFor(
    ['deadlift', ['glutes', 'hamstrings', 'glutes']],
    ['curl', ['hamstrings']],
    ['thrust', ['glutes'], ['hamstrings']],
  );
  const r = filterLifts(cards);
  assert.equal(r.all, 3);
  assert.deepEqual(counts(r), [['glutes', 2], ['hamstrings', 2]], 'a repeated muscle counts once');
  assert.deepEqual(names(filterLifts(cards, 'glutes').cards), ['deadlift', 'thrust']);
  assert.deepEqual(names(filterLifts(cards, 'hamstrings').cards), ['deadlift', 'curl']);
});

test('filterLifts: unknown and non-weighted exercises have no card, so they add no count', () => {
  const weighted = { ...BENCH, muscles: { primary: ['chest'], secondary: [] } };
  const squat = { ...SQUAT, muscles: { primary: ['quadriceps'], secondary: [] } };
  const pullup = { ...PULLUP, muscles: { primary: ['lats'], secondary: [] } };
  const known = new Map([weighted, squat, pullup].map((e) => [e.id, e]));
  const sessions = [
    ...HISTORY,
    session('x1', at(2026, 10, 1), [entry('x', 'Not_In_Library', [set('x1', { weight: 100, reps: 5 })])]),
  ];
  const r = filterLifts(liftCards({ sessions, exerciseOf: (id) => known.get(id), units: 'lb' }));
  assert.equal(r.all, 2);
  assert.deepEqual(counts(r), [['chest', 1], ['quadriceps', 1]]);
});

test('filterLifts: a chosen muscle with no cards left goes back to All', () => {
  const before = filterLifts(MIXED(), 'quadriceps');
  assert.deepEqual(names(before.cards), ['squat']);
  // The squat session is deleted.
  const left = MIXED().filter((c) => c.exercise.id !== 'squat');
  const after = filterLifts(left, 'quadriceps');
  assert.equal(after.muscle, null);
  assert.deepEqual(after.cards, left);
  assert.deepEqual(counts(after), [['chest', 2], ['middle back', 1]]);
  assert.ok(after.muscles.every((m) => !m.selected));
  // A secondary muscle, or one that isn't a muscle, never had cards.
  assert.equal(filterLifts(left, 'triceps').muscle, null);
  assert.equal(filterLifts(left, 'nope').muscle, null);
});

test('filterLifts: one muscle or none hides the chips and uses All', () => {
  const chest = cardsFor(['bench', ['chest'], ['triceps']], ['fly', ['chest']]);
  const one = filterLifts(chest, 'chest');
  assert.equal(one.showChips, false);
  assert.equal(one.muscle, null, 'so a lift for another muscle isn\'t hidden when it\'s logged');
  assert.deepEqual(names(one.cards), ['bench', 'fly']);
  assert.deepEqual(filterLifts([], 'chest'), { cards: [], muscle: null, all: 0, muscles: [], showChips: false });
});

// ── Mini bars ───────────────────────────────────────────────────────

test('miniBars: the last 7 points, scaled from 90% of the lowest to the highest', () => {
  const points = [100, 300, 200, 220, 240, 260, 250, 230, 280].map((e1rm, i) => ({ e1rm, date: at(2026, 9, i + 1) }));
  const bars = miniBars(points);
  assert.equal(BAR_COUNT, 7);
  assert.deepEqual(bars.map((b) => b.e1rm), [200, 220, 240, 260, 250, 230, 280]);
  // base = 200 × 0.9 = 180; span 280 − 180 = 100
  close(bars[0].height, 0.2);
  close(bars[1].height, 0.4);
  close(bars[6].height, 1);
  assert.deepEqual(bars.map((b) => b.latest), [false, false, false, false, false, false, true]);
  assert.ok(bars.every((b) => b.pr === false));
});

test('miniBars: all equal or one point → full height; PR marks only the latest', () => {
  const same = miniBars([{ e1rm: 200 }, { e1rm: 200 }, { e1rm: 200 }]);
  assert.deepEqual(same.map((b) => b.height), [1, 1, 1]);
  assert.deepEqual(miniBars([{ e1rm: 150 }]).map((b) => b.height), [1]);
  const pr = miniBars([{ e1rm: 200 }, { e1rm: 210 }], { pr: true });
  assert.deepEqual(pr.map((b) => b.pr), [false, true]);
  assert.deepEqual(miniBars([]), []);
});

test('lift card bars come from its points, PR included', () => {
  const bench = liftCards({ sessions: HISTORY, exerciseOf, units: 'lb' })[0];
  assert.equal(bench.bars.length, 2);
  assert.equal(bench.bars[1].pr, true);
  // base = 221.67 × 0.9 = 199.5; 221.67 → (221.67 − 199.5) / (227.5 − 199.5)
  close(bench.bars[0].height, (175 * 38 / 30 - 175 * 38 / 30 * 0.9) / (227.5 - 175 * 38 / 30 * 0.9));
});

// ── Chart ───────────────────────────────────────────────────────────

test('chartScale: snaps out to the weight step with an even number of steps', () => {
  assert.deepEqual(chartScale([185, 231], 'lb'), { lo: 185, hi: 235, grid: [235, 210, 185] });
  assert.deepEqual(chartScale([186, 229], 'lb'), { lo: 185, hi: 235, grid: [235, 210, 185] }, '9 steps → 10');
  assert.deepEqual(chartScale([231], 'lb'), { lo: 230, hi: 240, grid: [240, 235, 230] });
  assert.deepEqual(chartScale([230, 230], 'lb'), { lo: 225, hi: 235, grid: [235, 230, 225] });
  assert.deepEqual(chartScale([101, 119], 'kg'), { lo: 100, hi: 120, grid: [120, 110, 100] });
  assert.deepEqual(chartScale([101, 116], 'kg'), { lo: 100, hi: 120, grid: [120, 110, 100] }, '7 steps → 8');
  assert.equal(gridLabel(117.5, 'kg'), '117.5');
  assert.equal(gridLabel(210, 'lb'), '210');
});

test('chartGeometry: points by date inside the box, gridlines top to bottom', () => {
  const points = [
    { e1rm: 185, date: at(2026, 9, 1) },
    { e1rm: 210, date: at(2026, 9, 11) },
    { e1rm: 235, date: at(2026, 10, 1) },
  ];
  const geo = chartGeometry(points, { width: 300, height: 180, units: 'lb', top: 20, bottom: 24, side: 6 });
  assert.equal(geo.plotTop, 20);
  assert.equal(geo.plotBottom, 156);
  assert.deepEqual(geo.grid, [{ value: 235, y: 20 }, { value: 210, y: 88 }, { value: 185, y: 156 }]);
  assert.equal(geo.dots[0].x, 6);
  assert.equal(geo.dots[2].x, 294);
  assert.equal(geo.dots[0].y, 156);
  assert.equal(geo.dots[2].y, 20);
  // Sep 1 → Sep 11 is 10 of 30 days: a third of the way across.
  close(geo.dots[1].x, Math.round((6 + 288 * (10 * 86400000) / (Date.parse(points[2].date) - Date.parse(points[0].date))) * 10) / 10);
  assert.equal(geo.dots[1].y, 88);
  assert.equal(geo.path, `M6 156 L${geo.dots[1].x} 88 L294 20`);
  assert.equal(geo.dots[1].point, points[1]);
});

test('chartGeometry: one point sits in the middle', () => {
  const geo = chartGeometry([{ e1rm: 231, date: at(2026, 9, 1) }], { width: 300, height: 180, units: 'lb', top: 20, bottom: 24, side: 6 });
  assert.equal(geo.dots[0].x, 150);
  assert.equal(geo.path, `M150 ${geo.dots[0].y}`);
});

test('nearestDot: the dot closest in x; none → −1', () => {
  const dots = [{ x: 10 }, { x: 100 }, { x: 200 }];
  assert.equal(nearestDot(dots, 0), 0);
  assert.equal(nearestDot(dots, 60), 1);
  assert.equal(nearestDot(dots, 160), 2);
  assert.equal(nearestDot(dots, 999), 2);
  assert.equal(nearestDot([], 50), -1);
});

test('dotsFit: every neighbour at least the gap apart; one or no dots always fit', () => {
  assert.equal(dotsFit([{ x: 0 }, { x: 14 }, { x: 40 }], 14), true);
  assert.equal(dotsFit([{ x: 0 }, { x: 30 }, { x: 43.9 }], 14), false);
  assert.equal(dotsFit([{ x: 5 }], 14), true);
  assert.equal(dotsFit([], 14), true);
});

// ── Chart range (phase 14) ──────────────────────────────────────────

test('rangeStart: the same day 3 or 12 months back; All has none', () => {
  assert.equal(rangeStart('3m', at(2026, 12, 6)), '2026-09-06');
  assert.equal(rangeStart('1y', at(2026, 12, 6)), '2025-12-06');
  assert.equal(rangeStart('3m', at(2026, 2, 10)), '2025-11-10', 'across a year');
  assert.equal(rangeStart('all', at(2026, 12, 6)), null);
  assert.throws(() => rangeStart('6m', at(2026, 12, 6)), /Unknown chart range/);
});

test('rangeStart: a day the earlier month lacks clamps to its last day', () => {
  assert.equal(rangeStart('3m', at(2026, 5, 31)), '2026-02-28');
  assert.equal(rangeStart('3m', at(2028, 5, 31)), '2028-02-29', 'leap year');
  assert.equal(rangeStart('1y', at(2028, 2, 29)), '2027-02-28');
  assert.equal(rangeStart('3m', at(2026, 12, 31)), '2026-09-30');
});

test('chartPoints: the first day is in, the day before is out, by local date', () => {
  const now = at(2026, 12, 6, 9);
  const p = (y, m, d, h) => ({ e1rm: 100, date: at(y, m, d, h) });
  const before = p(2026, 9, 5, 23);
  const first = p(2026, 9, 6, 0);
  const late = p(2026, 12, 6, 20);
  const points = [p(2025, 12, 5, 12), p(2025, 12, 6, 6), before, first, late];
  assert.deepEqual(chartPoints(points, '3m', now), [first, late]);
  assert.deepEqual(chartPoints(points, '1y', now), points.slice(1));
  assert.equal(chartPoints(points, 'all', now), points, 'All keeps the same list');
});

test('chartPoints: a range with no sessions is empty', () => {
  const old = [{ e1rm: 100, date: at(2026, 1, 10) }, { e1rm: 105, date: at(2026, 2, 10) }];
  assert.deepEqual(chartPoints(old, '3m', at(2026, 12, 6)), []);
  assert.equal(chartPoints(old, '1y', at(2026, 12, 6)).length, 2);
  assert.deepEqual(chartPoints([], '1y', at(2026, 12, 6)), []);
});

test('chartLabel: range and months, as DESIGN §7.16 words it', () => {
  const p = (e1rm, y, m) => ({ e1rm, date: at(y, m, 15) });
  assert.equal(chartLabel([p(185, 2026, 6), p(230.6, 2026, 11)], 'lb'), 'Estimated 1RM, 185 to 231 lb, Jun to Nov');
  assert.equal(chartLabel([p(231, 2026, 11)], 'lb'), 'Estimated 1RM, 231 lb, Nov');
  assert.equal(chartLabel([p(100, 2025, 11), p(110, 2026, 2)], 'kg'), 'Estimated 1RM, 100 to 110 kg, Nov 2025 to Feb 2026');
});

// ── New bests ───────────────────────────────────────────────────────

test('newBests: exercises this session raised, in workout order, with the set it came from', () => {
  const today = session('t', at(2026, 10, 1), [
    entry('t1', BENCH.id, [set('t1a', { weight: 205, reps: 5 })]),   // 239.17 > 227.5 → new best
    entry('t2', SQUAT.id, [set('t2a', { weight: 235, reps: 5 })]),   // 274.17 = best → not new
    entry('t3', PULLUP.id, [set('t3a', { reps: 12 })]),               // not weighted
    entry('t4', ROW.id, [set('t4a', { weight: 135, reps: 8 })]),     // first time → nothing went up
  ]);
  const bests = newBests({ before: HISTORY, session: today, exerciseOf, units: 'lb' });
  assert.deepEqual(bests.map((b) => b.exercise.id), [BENCH.id]);
  close(bests[0].best.e1rm, 205 * 35 / 30);
  assert.equal(formatE1rm(bests[0].best.e1rm), '239');
  assert.equal(sourceLine(bests[0].best, 'lb'), 'from 205 × 5');
  close(bests[0].previous.e1rm, 227.5);
});

test('newBests: an exercise in two entries is listed once; the session itself is left out of "before"', () => {
  const today = session('t', at(2026, 10, 1), [
    entry('t1', SQUAT.id, [set('t1a', { weight: 240, reps: 5 })]),
    entry('t2', SQUAT.id, [set('t2a', { weight: 250, reps: 5 })]),
  ]);
  const bests = newBests({ before: [...HISTORY, today], session: today, exerciseOf, units: 'lb' });
  assert.equal(bests.length, 1);
  assert.equal(bests[0].best.setId, 't2a');
});

test('newBests: none with nothing done or no earlier history', () => {
  const missed = session('t', at(2026, 10, 1), [entry('t1', BENCH.id, [], { skipped: true })]);
  assert.deepEqual(newBests({ before: HISTORY, session: missed, exerciseOf, units: 'lb' }), []);
  const first = session('t', at(2026, 10, 1), [entry('t1', BENCH.id, [set('a', { weight: 300, reps: 1 })])]);
  assert.deepEqual(newBests({ before: [], session: first, exerciseOf, units: 'lb' }), []);
});

test('newBests agree with the lift card after saving (the summary\'s PR is the card\'s PR)', () => {
  const today = session('t', at(2026, 10, 1), [entry('t1', BENCH.id, [set('t1a', { weight: 205, reps: 5 })])]);
  const [bench] = liftCards({ sessions: [...HISTORY, today], exerciseOf, units: 'lb' });
  assert.equal(bench.pr, true);
  assert.deepEqual(sessionBests({ sessions: [today], exercise: BENCH, units: 'lb' })[0], bench.latest);
});

// ── Stats' range control (DESIGN §7.17 [11]) ──

test('the range control reads Week / Month / All under one label, "Sets per week"', () => {
  assert.equal(RANGE_LABEL, 'Sets per week');
  assert.deepEqual(RANGE_OPTIONS.map((o) => [o.value, o.label]), [['week', 'Week'], ['month', 'Month'], ['all', 'All']]);
});

test('each range segment keeps its full wording for screen readers, starting with what it shows', () => {
  assert.deepEqual(RANGE_OPTIONS.map((o) => o.name), [
    'Week, last 7 days', 'Month, 30-day average', 'All, all-time average',
  ]);
  for (const o of RANGE_OPTIONS) assert.ok(o.name.startsWith(`${o.label}, `), o.name);
});

// ── Shared chart maths (used by the cardio chart, step 11.8) ────────

test('snapScale: any step, without floating-point noise', () => {
  assert.deepEqual(snapScale([312, 348], 15), { lo: 300, hi: 360, grid: [360, 330, 300] });
  assert.deepEqual(snapScale([10.1, 10.4], 0.5), { lo: 10, hi: 11, grid: [11, 10.5, 10] });
  assert.deepEqual(snapScale([0.3], 0.1), { lo: 0.2, hi: 0.4, grid: [0.4, 0.3, 0.2] });
});

test('lineGeometry: flip puts the lowest value at the top and keeps the grid top first', () => {
  const points = [{ date: '2026-11-01T12:00:00Z', v: 300 }, { date: '2026-11-11T12:00:00Z', v: 330 }];
  const scale = { lo: 300, hi: 360, grid: [360, 330, 300] };
  const up = lineGeometry(points, { value: (p) => p.v, scale, width: 100, height: 60 });
  const flipped = lineGeometry(points, { value: (p) => p.v, scale, flip: true, width: 100, height: 60 });
  assert.deepEqual(up.dots.map((d) => d.y), [60, 30]);
  assert.deepEqual(flipped.dots.map((d) => d.y), [0, 30]);
  assert.deepEqual(flipped.grid, [{ value: 300, y: 0 }, { value: 330, y: 30 }, { value: 360, y: 60 }]);
});

test('monthSpan: one month, a span, and years when they differ', () => {
  const p = (date) => ({ date });
  assert.equal(monthSpan([p('2026-11-02T12:00:00Z'), p('2026-11-20T12:00:00Z')]), 'Nov');
  assert.equal(monthSpan([p('2026-06-02T12:00:00Z'), p('2026-11-20T12:00:00Z')]), 'Jun to Nov');
  assert.equal(monthSpan([p('2025-11-02T12:00:00Z'), p('2026-02-20T12:00:00Z')]), 'Nov 2025 to Feb 2026');
});

// ── New bests for a logged session: Train's Last workout (step 15.8) ──

test('sessionNewBests: a PR set in that session, against the sessions before it', () => {
  // Bench 205 × 5 (239.17) on Oct 1 beat Sep 26's 195 × 5 (227.5).
  const oct1 = session('t', at(2026, 10, 1), [entry('t1', BENCH.id, [set('t1a', { weight: 205, reps: 5 })])]);
  const bests = sessionNewBests({ session: oct1, sessions: [...HISTORY, oct1], exerciseOf, units: 'lb' });
  assert.deepEqual(bests.map((b) => b.exercise.id), [BENCH.id]);
  close(bests[0].best.e1rm, 205 * 35 / 30);
  close(bests[0].previous.e1rm, 227.5);
  // A later session that beat it doesn't take the PR away.
  const oct8 = session('u', at(2026, 10, 8), [entry('u1', BENCH.id, [set('u1a', { weight: 225, reps: 5 })])]);
  assert.deepEqual(
    sessionNewBests({ session: oct1, sessions: [...HISTORY, oct1, oct8], exerciseOf, units: 'lb' }).map((b) => b.exercise.id),
    [BENCH.id],
  );
});

test('sessionNewBests: a tie with the best before is not a PR', () => {
  // Squat 235 × 5 = 274.17, Sep 17's best.
  const tie = session('t', at(2026, 10, 1), [entry('t1', SQUAT.id, [set('t1a', { weight: 235, reps: 5 })])]);
  assert.deepEqual(sessionNewBests({ session: tie, sessions: [...HISTORY, tie], exerciseOf, units: 'lb' }), []);
});

test('sessionNewBests: an earlier session that beat it means no PR', () => {
  // Sep 24's squat (269.5) wasn't a PR: Sep 17 (274.17) came before it.
  const sep24 = HISTORY.find((s) => s.id === 's4');
  assert.deepEqual(sessionNewBests({ session: sep24, sessions: HISTORY, exerciseOf, units: 'lb' }), []);
  // Sep 17 was, over Sep 10, even with Sep 24 after it in the log.
  const sep17 = HISTORY.find((s) => s.id === 's3');
  assert.deepEqual(sessionNewBests({ session: sep17, sessions: HISTORY, exerciseOf, units: 'lb' }).map((b) => b.exercise.id), [SQUAT.id]);
  // The first time an exercise is done, nothing went up.
  const sep10 = HISTORY.find((s) => s.id === 's1');
  assert.deepEqual(sessionNewBests({ session: sep10, sessions: HISTORY, exerciseOf, units: 'lb' }), []);
});

test('sessionNewBests matches the summary\'s newBests at the time it finished', () => {
  const oct1 = session('t', at(2026, 10, 1), [
    entry('t1', BENCH.id, [set('t1a', { weight: 205, reps: 5 })]),
    entry('t2', SQUAT.id, [set('t2a', { weight: 250, reps: 5 })]),
  ]);
  const atFinish = newBests({ before: HISTORY, session: oct1, exerciseOf, units: 'lb' });
  const later = sessionNewBests({ session: oct1, sessions: [...HISTORY, oct1], exerciseOf, units: 'lb' });
  assert.deepEqual(later.map((b) => [b.exercise.id, b.best.e1rm]), atFinish.map((b) => [b.exercise.id, b.best.e1rm]));
});

test('newBests: sets with no weight are skipped, in the session and before it (phase 19)', () => {
  const exercise = { id: 'curl', name: 'Curl', kind: 'weighted', equipment: 'dumbbell', region: 'upper' };
  const logged = (id, day, weight, reps) => {
    const when = new Date(2026, 10, day, 12).toISOString();
    return {
      id, routineId: 'r1', workoutId: 'w1', name: '', startedAt: when, finishedAt: when,
      entries: [{
        id: `${id}-e`, exerciseId: 'curl', group: null, why: '', ...(weight === null && { noWeight: true }),
        sets: [{ id: `${id}-s`, target: {}, weight, unit: 'lb', reps, seconds: null, distance: null, effort: null, done: true, doneAt: when }],
      }],
    };
  };
  const bests = (before, session) => newBests({ before, session, exerciseOf: () => exercise, units: 'lb' });
  const [light, none, heavy] = [logged('a', 1, 30, 10), logged('b', 2, null, 12), logged('c', 3, 35, 10)];
  assert.deepEqual(bests([light], none), []);
  assert.deepEqual(bests([none], heavy), [], 'nothing earlier to beat');
  const [best] = bests([light, none], heavy);
  assert.deepEqual([best.previous.sessionId, best.best.weight], ['a', 35]);
});
