import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  cardioWeeks, cardioCards, cardioDetail, CARDIO_WEEKS,
  rateText, rateUnit, rateGeometry, rateChartLabel, weekBars, barAxis, weekLabel, rateSourceLine,
} from '../js/cardio.js';

// A fixed timezone with clock changes, as in calendar.test.mjs. In 2026 New
// York's clocks go forward on Mar 8 and back on Nov 1.
process.env.TZ = 'America/New_York';

// Local time → ISO timestamp.
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString();

// A Tuesday: this week is Nov 29 – Dec 5, and the first week starts Oct 11.
const TODAY = '2026-12-01';

const cardio = (id, name, cardioShow, extra = {}) =>
  ({ id, name, kind: 'cardio', equipment: null, region: 'lower', muscles: { primary: ['quadriceps'], secondary: [] }, cardioShow, ...extra });
const RUN = cardio('run', 'Run', 'pace');
const BIKE = cardio('bike', 'Bike', 'speed');
const TREAD = cardio('tread', 'Treadmill walk', 'pace');
const SWIM = cardio('c-swim', 'Swim', 'pace', { custom: true, hidden: true });
const SQUAT = { id: 'squat', name: 'Squat', kind: 'weighted', equipment: 'barbell', region: 'lower', muscles: { primary: ['quadriceps'], secondary: [] } };
const known = new Map([RUN, BIKE, TREAD, SWIM, SQUAT].map((e) => [e.id, e]));
const exerciseOf = (id) => known.get(id);

let n = 0;
const set = ({ seconds = null, distance = null, unit = 'lb', done = true, weight = null, reps = null } = {}) => ({
  id: `x${++n}`, target: {}, weight, unit, reps, seconds, distance, effort: null, done, doneAt: done ? 'x' : null,
});
const entry = (exerciseId, sets, extra = {}) => ({ id: `e${++n}`, exerciseId, group: null, why: '', sets, ...extra });
const session = (startedAt, entries, { finishedAt = startedAt, id = `s${++n}` } = {}) =>
  ({ id, routineId: null, workoutId: null, name: '', startedAt, finishedAt, entries });
// A run of `minutes` and `distance` (mi unless unit says kg).
const runOn = (startedAt, minutes, distance, { unit = 'lb', exerciseId = 'run', id } = {}) =>
  session(startedAt, [entry(exerciseId, [set({ seconds: minutes * 60, distance, unit })])], { id });

const weeks = (sessions, today = TODAY) => cardioWeeks({ sessions, today, exerciseOf });
const cards = (sessions, units = 'lb', today = TODAY) => cardioCards({ sessions, today, exerciseOf, units });
const detail = (sessions, exercise = RUN, units = 'lb', today = TODAY) => cardioDetail({ sessions, today, exercise, units });
const close = (actual, expected, msg) => assert.ok(Math.abs(actual - expected) < 1e-6, `${msg ?? ''} ${actual} ≠ ${expected}`);

// ── No cardio, one session ──────────────────────────────────────────

test('no cardio: 8 empty Sunday-first weeks, no cards, an empty detail', () => {
  const w = weeks([session(at(2026, 12, 1), [entry('squat', [set({ weight: 100, reps: 5 })])])]);
  assert.equal(w.weeks.length, CARDIO_WEEKS);
  assert.deepEqual(w.weeks.map((x) => x.start), [
    '2026-10-11', '2026-10-18', '2026-10-25', '2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29',
  ]);
  assert.ok(w.weeks.every((x) => x.seconds === 0 && x.sessions === 0));
  assert.deepEqual(w.thisWeek, { seconds: 0, sessions: 0 });
  assert.deepEqual(cards([]), []);
  assert.deepEqual(detail([]), {
    sessions: 0, points: [], weeks: w.weeks.map(({ start }) => ({ start, distance: 0 })),
    bests: { distance: null, time: null, fastest: null }, distanceUnit: 'mi',
  });
});

test('one session: this week, its card and its detail', () => {
  const s = runOn(at(2026, 12, 1, 7), 30, 3, { id: 'r1' });
  assert.deepEqual(weeks([s]).thisWeek, { seconds: 1800, sessions: 1 });

  const [card] = cards([s]);
  assert.equal(card.exercise, RUN);
  assert.equal(card.metric, 'distance');
  assert.equal(card.thisWeek, 3);
  assert.deepEqual(card.bars, [0, 0, 0, 0, 0, 0, 0, 3]);
  assert.deepEqual(card.latest, { show: 'pace', value: 600, date: s.startedAt });
  assert.equal(card.lastDone, s.startedAt);
  assert.equal(card.distanceUnit, 'mi');

  const d = detail([s]);
  assert.deepEqual(d.points, [{ sessionId: 'r1', date: s.startedAt, seconds: 1800, distance: 3, show: 'pace', value: 600 }]);
  assert.equal(d.weeks.at(-1).distance, 3);
  assert.deepEqual(d.bests, {
    distance: { value: 3, date: s.startedAt, sessionId: 'r1' },
    time: { value: 1800, date: s.startedAt, sessionId: 'r1' },
    fastest: { show: 'pace', value: 600, distance: 3, date: s.startedAt, sessionId: 'r1' },
  });
});

// ── Several activities and sessions ─────────────────────────────────

test('two activities in one week: time and sessions add up, distance never does', () => {
  const run = runOn(at(2026, 12, 1, 7), 30, 3);
  const ride = runOn(at(2026, 11, 30, 18), 30, 10, { exerciseId: 'bike' });
  const w = weeks([run, ride]);
  assert.deepEqual(w.thisWeek, { seconds: 3600, sessions: 2 });
  assert.equal('distance' in w.weeks.at(-1), false, 'no distance across activities');

  const [first, second] = cards([run, ride]);
  assert.deepEqual([first.exercise.name, second.exercise.name], ['Run', 'Bike'], 'most recently done first');
  assert.deepEqual([first.thisWeek, second.thisWeek], [3, 10]);
  assert.deepEqual(second.latest, { show: 'speed', value: 20, date: ride.startedAt }, '10 mi in 30:00 is 20 mph');
});

test('a mixed lift-and-run session counts once, with only its cardio time', () => {
  const mixed = session(at(2026, 11, 30), [
    entry('squat', [set({ weight: 185, reps: 5 }), set({ weight: 185, reps: 5 })]),
    entry('run', [set({ seconds: 900, distance: 1.5 })]),
    entry('bike', [set({ seconds: 600, distance: 3 })]),
  ]);
  assert.deepEqual(weeks([mixed]).thisWeek, { seconds: 1500, sessions: 1 });
  assert.deepEqual(cards([mixed]).map((c) => c.exercise.name), ['Bike', 'Run'], 'same session: by name');
});

test('a session\'s sets of one exercise add up, across entries too', () => {
  const s = session(at(2026, 11, 30), [
    entry('run', [set({ seconds: 600, distance: 1 }), set({ seconds: 660, distance: 1 })]),
    entry('run', [set({ seconds: 540, distance: 1 })]),
  ], { id: 'intervals' });
  const d = detail([s]);
  assert.equal(d.points.length, 1);
  assert.deepEqual([d.points[0].seconds, d.points[0].distance, d.points[0].value], [1800, 3, 600]);
  assert.equal(cards([s])[0].thisWeek, 3);
});

// ── Week edges ──────────────────────────────────────────────────────

test('the Sunday boundary at local midnight', () => {
  const sat = runOn(at(2026, 11, 28, 23, 59), 30, 3); // already Sunday in UTC
  const sun = runOn(at(2026, 11, 29, 0, 1), 20, 2);
  assert.equal(sat.startedAt.slice(0, 10), '2026-11-29');
  const w = weeks([sat, sun]);
  assert.deepEqual(w.weeks.at(-2), { start: '2026-11-22', seconds: 1800, sessions: 1 });
  assert.deepEqual(w.weeks.at(-1), { start: '2026-11-29', seconds: 1200, sessions: 1 });
  assert.deepEqual(cards([sat, sun])[0].bars.slice(-2), [3, 2]);
});

test('the first week shown is in, the day before it and future days are out', () => {
  const first = runOn(at(2026, 10, 11, 0, 5), 10, 1);
  const before = runOn(at(2026, 10, 10, 23, 55), 10, 1);
  const future = runOn(at(2026, 12, 3), 10, 1);
  const w = weeks([first, before, future]);
  assert.equal(w.weeks[0].seconds, 600);
  assert.equal(w.weeks.reduce((sum, x) => sum + x.seconds, 0), 600);
  assert.deepEqual(w.thisWeek, { seconds: 0, sessions: 0 });
  assert.equal(cards([first, before, future])[0].thisWeek, 0);
});

test('New Year sits inside a week', () => {
  const today = '2027-01-02'; // a Saturday: Dec 27 – Jan 2
  const w = weeks([
    runOn(at(2026, 12, 26), 10, 1),
    runOn(at(2026, 12, 31, 23, 59), 20, 2), // 2027 in UTC
    runOn(at(2027, 1, 1, 0, 1), 30, 3),
  ], today);
  assert.equal(w.weeks.at(-1).start, '2026-12-27');
  assert.deepEqual(w.thisWeek, { seconds: 3000, sessions: 2 });
  assert.deepEqual(w.weeks.at(-2), { start: '2026-12-20', seconds: 600, sessions: 1 });
});

test('weeks across a clock change still start on Sundays', () => {
  const w = weeks([runOn(at(2026, 11, 1, 1, 30), 30, 3)], '2026-11-03');
  assert.deepEqual(w.weeks.slice(-2).map((x) => x.start), ['2026-10-25', '2026-11-01']);
  assert.equal(w.thisWeek.seconds, 1800, 'the day the clocks go back is in its week');
});

// ── Units and missing values ────────────────────────────────────────

test('mixed mi and km convert to the current unit', () => {
  const s = session(at(2026, 11, 30), [entry('run', [
    set({ seconds: 1500, distance: 5, unit: 'kg' }),
    set({ seconds: 1200, distance: 2, unit: 'lb' }),
  ])]);
  close(cards([s], 'lb')[0].thisWeek, 5 / 1.609344 + 2, 'mi');
  const km = cards([s], 'kg')[0];
  close(km.thisWeek, 5 + 2 * 1.609344, 'km');
  assert.equal(km.distanceUnit, 'km');
  close(detail([s], RUN, 'kg').points[0].value, 2700 / (5 + 2 * 1.609344), 'pace per km');
});

test('sets with no distance add time but don\'t slow the pace; ones with no time don\'t speed it up', () => {
  const s = session(at(2026, 11, 30), [entry('run', [
    set({ seconds: 1200, distance: 3 }),
    set({ seconds: 600 }),
    set({ distance: 1 }),
  ])]);
  const d = detail([s]);
  assert.deepEqual([d.points[0].seconds, d.points[0].distance, d.points[0].value], [1800, 4, 400]);
  assert.equal(d.bests.time.value, 1800);
  assert.equal(weeks([s]).thisWeek.seconds, 1800);
});

test('an activity with no distances shows time, with no pace and no distance bests', () => {
  const s = runOn(at(2026, 11, 30), 40, null, { exerciseId: 'tread' });
  const [card] = cards([s]);
  assert.equal(card.metric, 'time');
  assert.equal(card.thisWeek, 2400);
  assert.equal(card.latest, null);
  const d = detail([s], TREAD);
  assert.deepEqual(d.points, []);
  assert.equal(d.bests.distance, null);
  assert.equal(d.bests.fastest, null);
  assert.equal(d.bests.time.value, 2400);
});

test('one distance anywhere in kept history makes the card show distance', () => {
  const old = runOn(at(2026, 6, 1), 30, 2, { exerciseId: 'tread' });
  const now = runOn(at(2026, 11, 30), 40, null, { exerciseId: 'tread' });
  const [card] = cards([old, now]);
  assert.equal(card.metric, 'distance');
  assert.equal(card.thisWeek, 0);
  assert.deepEqual(card.latest, { show: 'pace', value: 900, date: old.startedAt }, 'the newest session with a distance');
});

// ── What counts ─────────────────────────────────────────────────────

test('skipped entries, sets not done and unfinished sessions don\'t count', () => {
  const sessions = [
    session(at(2026, 11, 30), [entry('run', [], { skipped: true })]),
    // Finish never leaves done sets on a skipped entry, but an import could.
    session(at(2026, 11, 30), [entry('run', [set({ seconds: 600, distance: 1 })], { skipped: true })]),
    session(at(2026, 11, 30), [entry('run', [set({ seconds: 600, distance: 1, done: false })])]),
    session(at(2026, 11, 30), [entry('run', [set({ seconds: 600, distance: 1 })])], { finishedAt: null }),
  ];
  assert.deepEqual(weeks(sessions).thisWeek, { seconds: 0, sessions: 0 });
  assert.deepEqual(cards(sessions), []);
  assert.deepEqual(detail(sessions).points, []);
});

test('unknown exercises are left out; hidden custom ones still count', () => {
  const sessions = [
    runOn(at(2026, 11, 30, 8), 30, 3, { exerciseId: 'mystery' }),
    runOn(at(2026, 11, 30, 18), 20, 0.5, { exerciseId: 'c-swim' }),
  ];
  assert.deepEqual(weeks(sessions).thisWeek, { seconds: 1200, sessions: 1 });
  assert.deepEqual(cards(sessions).map((c) => c.exercise.name), ['Swim']);
  assert.equal(detail(sessions, SWIM).points.length, 1);
});

// ── Bests ───────────────────────────────────────────────────────────

test('bests: longest distance, longest time and fastest pace, from different sessions', () => {
  const sessions = [
    runOn(at(2026, 11, 1), 50, 5, { id: 'far' }),    // 10:00 /mi
    runOn(at(2026, 11, 8), 60, 4, { id: 'long' }),   // 15:00 /mi
    runOn(at(2026, 11, 15), 16, 2, { id: 'quick' }), // 8:00 /mi
  ];
  const { bests } = detail(sessions);
  assert.equal(bests.distance.sessionId, 'far');
  assert.equal(bests.time.sessionId, 'long');
  assert.deepEqual([bests.fastest.sessionId, bests.fastest.value, bests.fastest.distance], ['quick', 480, 2]);
});

test('bests: the earliest session wins a tie, also across units', () => {
  const sessions = [
    runOn(at(2026, 11, 1), 30, 3, { id: 'first' }),
    runOn(at(2026, 11, 8), 30, 3, { id: 'second' }),
    runOn(at(2026, 11, 15), 30, 3 * 1.609344, { unit: 'kg', id: 'third' }),
  ];
  const { bests } = detail(sessions);
  assert.equal(bests.distance.sessionId, 'first');
  assert.equal(bests.time.sessionId, 'first');
  assert.equal(bests.fastest.sessionId, 'first');
});

test('bests: fastest speed is the highest', () => {
  const sessions = [
    runOn(at(2026, 11, 1), 60, 15, { exerciseId: 'bike', id: 'slow' }),
    runOn(at(2026, 11, 8), 30, 10, { exerciseId: 'bike', id: 'fast' }),
    runOn(at(2026, 11, 15), 30, 10, { exerciseId: 'bike', id: 'tie' }),
  ];
  const { bests, points } = detail(sessions, BIKE);
  assert.deepEqual(points.map((p) => p.value), [15, 20, 20]);
  assert.deepEqual([bests.fastest.show, bests.fastest.value, bests.fastest.sessionId], ['speed', 20, 'fast']);
  assert.equal(bests.distance.sessionId, 'slow');
});

test('detail: sessions counts every session with this activity, with or without a distance', () => {
  const d = detail([
    runOn(at(2026, 11, 20), 30, 3),
    session(at(2026, 11, 22), [entry('run', [set({ seconds: 1200 })])]),
    runOn(at(2026, 11, 24), 20, 2, { exerciseId: 'bike' }),
  ]);
  assert.equal(d.sessions, 2);
  assert.equal(d.points.length, 1);
});

// ── Drawing helpers (step 11.8) ─────────────────────────────────────

test('rateText and rateUnit: pace as m:ss per unit, speed to 1 decimal', () => {
  assert.equal(rateText('pace', 312), '5:12');
  assert.equal(rateText('speed', 10), '10.0');
  assert.equal(rateText('speed', 24.04), '24.0');
  assert.equal(rateUnit('pace', 'km'), '/km');
  assert.equal(rateUnit('pace', 'mi'), '/mi');
  assert.equal(rateUnit('speed', 'km'), 'km/h');
  assert.equal(rateUnit('speed', 'mi'), 'mph');
});

const pt = (date, show, value) => ({ sessionId: date, date, seconds: 1800, distance: 5, show, value });

test('rateGeometry: pace is flipped (faster on top), snapped to 15 s with an even number of steps', () => {
  const points = [pt(at(2026, 11, 1), 'pace', 348), pt(at(2026, 11, 29), 'pace', 312)];
  const g = rateGeometry(points, { width: 300, height: 200 });
  // 312–348 → 300–360: four 15 s steps, middle 330.
  assert.deepEqual(g.grid.map((x) => x.value), [300, 330, 360], 'top line is the fastest');
  assert.deepEqual(g.grid.map((x) => x.y), [0, 100, 200]);
  assert.ok(g.dots[1].y < g.dots[0].y, 'the faster, later run sits higher');
  assert.equal(g.dots[0].x, 0);
  assert.equal(g.dots[1].x, 300);
});

test('rateGeometry: speed is the usual way up, snapped to 0.5', () => {
  const points = [pt(at(2026, 11, 1), 'speed', 18.3), pt(at(2026, 11, 29), 'speed', 24.1)];
  const g = rateGeometry(points, { width: 300, height: 200 });
  // 18.3–24.1 → 18–24.5: 13 steps → 14, so 18–25, middle 21.5.
  assert.deepEqual(g.grid.map((x) => x.value), [25, 21.5, 18]);
  assert.deepEqual(g.grid.map((x) => x.y), [0, 100, 200]);
  assert.ok(g.dots[1].y < g.dots[0].y, 'the faster ride sits higher');
});

test('rateGeometry: one point is centred, with a step either side', () => {
  const g = rateGeometry([pt(at(2026, 11, 29), 'pace', 300)], { width: 300, height: 200 });
  assert.deepEqual(g.grid.map((x) => x.value), [285, 300, 315]);
  assert.deepEqual([g.dots[0].x, g.dots[0].y], [150, 100]);
});

test('rateChartLabel: fastest pace first, units spelled out, months covered', () => {
  const pace = [pt(at(2026, 9, 3), 'pace', 348), pt(at(2026, 11, 29), 'pace', 312)];
  assert.equal(rateChartLabel(pace, 'km'), 'Pace, 5:12 to 5:48 per km, Sep to Nov');
  assert.equal(rateChartLabel(pace, 'mi'), 'Pace, 5:12 to 5:48 per mile, Sep to Nov');
  const speedPts = [pt(at(2026, 9, 3), 'speed', 24), pt(at(2026, 11, 29), 'speed', 18.5)];
  assert.equal(rateChartLabel(speedPts, 'km'), 'Speed, 18.5 to 24.0 km/h, Sep to Nov');
  assert.equal(rateChartLabel(speedPts, 'mi'), 'Speed, 18.5 to 24.0 mph, Sep to Nov');
  assert.equal(rateChartLabel([pt(at(2026, 11, 2), 'pace', 312), pt(at(2026, 11, 29), 'pace', 312.2)], 'km'),
    'Pace, 5:12 per km, Nov', 'the same value as shown reads once');
  assert.equal(rateChartLabel([pt(at(2025, 12, 20), 'pace', 330), pt(at(2026, 1, 3), 'pace', 312)], 'km'),
    'Pace, 5:12 to 5:30 per km, Dec 2025 to Jan 2026');
});

test('weekBars: a share of the highest week from zero; empty weeks are 0', () => {
  assert.deepEqual(weekBars([0, 2, 0, 4, 1, 0, 0, 8]), [0, 0.25, 0, 0.5, 0.125, 0, 0, 1]);
  assert.deepEqual(weekBars([0, 0, 0]), [0, 0, 0]);
  assert.deepEqual(weekBars([3, 3]), [1, 1]);
  assert.deepEqual(weekBars([5, 10], 20), [0.25, 0.5], 'against the axis top');
});

test('barAxis: the top rounds up to 1, 2 or 5 × a power of ten', () => {
  assert.deepEqual(barAxis(12.4), { top: 20, grid: [20, 10, 0] });
  assert.deepEqual(barAxis(20), { top: 20, grid: [20, 10, 0] });
  assert.deepEqual(barAxis(21.1), { top: 50, grid: [50, 25, 0] });
  assert.deepEqual(barAxis(3.2), { top: 5, grid: [5, 2.5, 0] });
  assert.deepEqual(barAxis(1), { top: 1, grid: [1, 0.5, 0] });
  assert.deepEqual(barAxis(0.3), { top: 0.5, grid: [0.5, 0.25, 0] });
  assert.deepEqual(barAxis(55), { top: 100, grid: [100, 50, 0] });
  assert.deepEqual(barAxis(0), { top: 1, grid: [1, 0.5, 0] }, 'nothing logged in the 8 weeks');
});

test('weekLabel: "Oct 12", with the year outside today\'s year', () => {
  assert.equal(weekLabel('2026-10-11', TODAY), 'Oct 11');
  assert.equal(weekLabel('2025-12-28', '2026-01-02'), 'Dec 28, 2025');
});

test('rateSourceLine: distance and time of the session, then its day', () => {
  const p = { ...pt(at(2026, 11, 28, 7), 'pace', 312), distance: 5, seconds: 1560 };
  assert.equal(rateSourceLine(p, 'km', at(2026, 12, 1)), '5 km in 26:00 · Nov 28');
  assert.equal(rateSourceLine({ ...p, distance: 13.109 }, 'mi', at(2026, 11, 28, 20)), '13.11 mi in 26:00 · Today');
});
