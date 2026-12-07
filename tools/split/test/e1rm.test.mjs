import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  epley, isEligible, setEstimate, sessionBests, bestE1rm, bestOf, sourceLine,
  repMaxTable, calculate, MAX_REPS, TOO_MANY_REPS,
} from '../js/e1rm.js';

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
function session(id, date, entries, { routineId = 'r1', finished = true } = {}) {
  return {
    id, routineId, workoutId: routineId ? 'w1' : null, name: '',
    startedAt: date, finishedAt: finished ? date : null, entries,
  };
}

const SQUAT = { id: 'Barbell_Squat', name: 'Barbell squat', kind: 'weighted', equipment: 'barbell', region: 'lower' };
const BENCH = { id: 'Barbell_Bench_Press', name: 'Bench press', kind: 'weighted', equipment: 'barbell', region: 'upper' };

// ── Formula ─────────────────────────────────────────────────────────

test('Epley: w × (1 + r/30)', () => {
  close(epley(225, 5), 262.5);
  close(epley(200, 5), 200 * (1 + 5 / 30));
  close(epley(100, 10), 100 * (1 + 10 / 30));
  close(epley(102.5, 3), 102.5 * 1.1);
  close(epley(60, 8), 76); // kg works the same: the formula has no unit
});

test('Epley: 1 rep is the weight itself, not w × 31/30', () => {
  assert.equal(epley(225, 1), 225);
  assert.equal(epley(61.25, 1), 61.25);
  close(epley(225, 2), 240); // 2 reps does use the formula
});

test('Epley: 12 reps estimate, 13 don\'t', () => {
  assert.equal(MAX_REPS, 12);
  close(epley(100, 12), 140);
  assert.equal(epley(100, 13), null);
  assert.equal(epley(100, 20), null);
});

test('Epley: no estimate without a positive weight or whole reps from 1', () => {
  for (const [w, r] of [[0, 5], [-10, 5], [null, 5], [undefined, 5], [NaN, 5], [100, 0], [100, -1], [100, 2.5], [100, null], [100, '5']]) {
    assert.equal(epley(w, r), null, `${w} × ${r}`);
  }
});

// ── Eligibility ─────────────────────────────────────────────────────

test('eligible: weighted, done, weight > 0, 1–12 reps', () => {
  assert.equal(isEligible(set('a', { weight: 225, reps: 5 }), 'weighted'), true);
  assert.equal(isEligible(set('a', { weight: 225, reps: 1 }), 'weighted'), true);
  assert.equal(isEligible(set('a', { weight: 100, unit: 'kg', reps: 12 }), 'weighted'), true);
});

test('eligible: AMRAP sets count, and effort is ignored', () => {
  const amrap = set('a', { weight: 135, reps: 9, target: { weight: 135, reps: 5, amrap: true } });
  assert.equal(isEligible(amrap, 'weighted'), true);
  const rpe = set('a', { weight: 135, reps: 5, effort: { scale: 'rpe', value: 10 } });
  assert.equal(isEligible(rpe, 'weighted'), true);
});

test('not eligible: not done, skipped, no weight, 0 weight, 0 or 13+ reps', () => {
  assert.equal(isEligible(set('a', { weight: 225, reps: 5 }, false), 'weighted'), false);
  assert.equal(isEligible(set('a', { weight: 225, reps: 5, skipped: true }, false), 'weighted'), false);
  assert.equal(isEligible(set('a', { weight: null, reps: 5 }), 'weighted'), false);
  assert.equal(isEligible(set('a', { weight: 0, reps: 5 }), 'weighted'), false);
  assert.equal(isEligible(set('a', { weight: 225, reps: 0 }), 'weighted'), false);
  assert.equal(isEligible(set('a', { weight: 225, reps: null }), 'weighted'), false);
  assert.equal(isEligible(set('a', { weight: 225, reps: 13 }), 'weighted'), false);
});

test('not eligible: bodyweight, timed and cardio, even with weight', () => {
  const s = set('a', { weight: 45, reps: 8, seconds: 30 });
  for (const kind of ['bodyweight', 'timed', 'cardio']) assert.equal(isEligible(s, kind), false, kind);
});

test('setEstimate converts the other unit as displayed (to 0.5) before the formula', () => {
  // 100 kg = 220.46 lb → shown as 220.5 → 220.5 × 35/30
  const est = setEstimate(set('a', { weight: 100, unit: 'kg', reps: 5 }), 'weighted', 'lb');
  assert.equal(est.weight, 220.5);
  close(est.e1rm, 257.25);
  // The same unit is used as stored.
  const kg = setEstimate(set('a', { weight: 61.25, unit: 'kg', reps: 1 }), 'weighted', 'kg');
  assert.deepEqual(kg, { e1rm: 61.25, weight: 61.25, reps: 1 });
  assert.equal(setEstimate(set('a', { weight: 225, reps: 13 }), 'weighted', 'lb'), null);
});

// ── Per session and best ────────────────────────────────────────────

const history = [
  session('s3', at(2026, 9, 26), [
    entry('e3', SQUAT.id, [set('x1', { weight: 230, reps: 5 }), set('x2', { weight: 230, reps: 3 })]),
  ]),
  session('s1', at(2026, 9, 20), [
    entry('e1', SQUAT.id, [set('a1', { weight: 215, reps: 5 }), set('a2', { weight: 215, reps: 5 })]),
  ]),
  session('s2', at(2026, 9, 24), [
    // Two entries of the squat in one session: the best of both counts.
    entry('e2a', SQUAT.id, [set('b1', { weight: 225, reps: 5 })]),
    entry('e2b', BENCH.id, [set('b2', { weight: 185, reps: 5 })]),
    entry('e2c', SQUAT.id, [set('b3', { weight: 245, reps: 13 }), set('b4', { weight: 200, reps: 8 })]),
  ], { routineId: null }), // an empty session counts too
];

test('sessionBests: one point per finished session, oldest first, its best eligible set', () => {
  const points = sessionBests({ sessions: history, exercise: SQUAT, units: 'lb' });
  assert.deepEqual(points.map((p) => p.sessionId), ['s1', 's2', 's3']);
  assert.deepEqual(points.map((p) => p.setId), ['a1', 'b1', 'x1']);
  close(points[0].e1rm, 215 * 35 / 30);
  close(points[1].e1rm, 262.5); // 225 × 5 beats 200 × 8 (253.3); 245 × 13 has no estimate
  assert.equal(points[1].entryId, 'e2a');
  assert.equal(points[1].date, at(2026, 9, 24));
  assert.deepEqual({ weight: points[2].weight, reps: points[2].reps }, { weight: 230, reps: 5 });
});

test('sessionBests: sessions in progress, skipped entries, other exercises and sessions with nothing eligible are left out', () => {
  const sessions = [
    ...history,
    session('live', at(2026, 9, 28), [entry('e9', SQUAT.id, [set('l1', { weight: 300, reps: 5 })])], { finished: false }),
    session('skip', at(2026, 9, 29), [entry('e8', SQUAT.id, [], { skipped: true })]),
    session('high', at(2026, 9, 30), [entry('e7', SQUAT.id, [set('h1', { weight: 135, reps: 15 })])]),
    session('bench', at(2026, 10, 1), [entry('e6', BENCH.id, [set('c1', { weight: 185, reps: 5 })])]),
  ];
  const points = sessionBests({ sessions, exercise: SQUAT, units: 'lb' });
  assert.deepEqual(points.map((p) => p.sessionId), ['s1', 's2', 's3']);
  assert.deepEqual(sessionBests({ sessions: [], exercise: SQUAT, units: 'lb' }), []);
});

test('sessionBests: a tie within a session keeps the first set', () => {
  const s = session('t', at(2026, 9, 1), [
    entry('e', SQUAT.id, [set('first', { weight: 200, reps: 3 }), set('second', { weight: 200, reps: 3 })]),
  ]);
  assert.equal(sessionBests({ sessions: [s], exercise: SQUAT, units: 'lb' })[0].setId, 'first');
});

test('bestE1rm: the highest across all routines and empty sessions, with its source set and date', () => {
  const best = bestE1rm({ sessions: history, exercise: SQUAT, units: 'lb' });
  assert.equal(best.sessionId, 's3');
  assert.equal(best.setId, 'x1');
  assert.equal(best.weight, 230);
  assert.equal(best.reps, 5);
  assert.equal(best.date, at(2026, 9, 26));
  close(best.e1rm, 230 * 35 / 30);
});

test('bestE1rm: an empty session can hold the best', () => {
  const sessions = history.filter((s) => s.id !== 's3');
  assert.equal(bestE1rm({ sessions, exercise: SQUAT, units: 'lb' }).sessionId, 's2');
});

test('bestE1rm: a later tie isn\'t a new best, so the earlier session is the source', () => {
  const sessions = [
    session('later', at(2026, 10, 5), [entry('e2', SQUAT.id, [set('b', { weight: 240, reps: 2 })])]),   // 256
    session('earlier', at(2026, 10, 1), [entry('e1', SQUAT.id, [set('a', { weight: 256, reps: 1 })])]), // 256
  ];
  assert.equal(bestE1rm({ sessions, exercise: SQUAT, units: 'lb' }).sessionId, 'earlier');
});

test('bestE1rm: null with no eligible sets', () => {
  assert.equal(bestE1rm({ sessions: [], exercise: SQUAT, units: 'lb' }), null);
  assert.equal(bestE1rm({ sessions: history, exercise: { ...BENCH, id: 'nothing' }, units: 'lb' }), null);
  const plank = { id: 'Plank', kind: 'timed' };
  const s = session('p', at(2026, 9, 1), [entry('e', 'Plank', [set('a', { weight: 25, reps: 5, seconds: 60 })])]);
  assert.equal(bestE1rm({ sessions: [s], exercise: plank, units: 'lb' }), null);
});

test('bestE1rm: sets in both units compare in the display unit', () => {
  const sessions = [
    session('lb', at(2026, 9, 1), [entry('e1', SQUAT.id, [set('a', { weight: 220, reps: 5 })])]),             // 256.67
    session('kg', at(2026, 9, 8), [entry('e2', SQUAT.id, [set('b', { weight: 100, unit: 'kg', reps: 5 })])]), // 220.5 lb → 257.25
  ];
  const lb = bestE1rm({ sessions, exercise: SQUAT, units: 'lb' });
  assert.equal(lb.sessionId, 'kg');
  assert.equal(lb.weight, 220.5);
  // In kg: 220 lb → 100 kg (99.79 to 0.5) → 116.67; 100 kg → 116.67: a tie, so the first wins.
  const kg = bestE1rm({ sessions, exercise: SQUAT, units: 'kg' });
  assert.equal(kg.sessionId, 'lb');
  assert.equal(kg.weight, 100);
});

test('bestOf: the highest point, first wins a tie, null for none', () => {
  assert.equal(bestOf([]), null);
  assert.equal(bestOf([{ id: 1, e1rm: 100 }, { id: 2, e1rm: 120 }, { id: 3, e1rm: 120 }]).id, 2);
});

// ── Source line ─────────────────────────────────────────────────────

test('sourceLine: "from 225 × 5 · Sep 24", with the date as DESIGN writes it', () => {
  const best = { weight: 225, reps: 5, date: at(2026, 9, 24) };
  assert.equal(sourceLine(best, 'lb', NOW), 'from 225 × 5 · Sep 24');
  assert.equal(sourceLine({ ...best, date: at(2025, 9, 24) }, 'lb', NOW), 'from 225 × 5 · Sep 24, 2025');
  assert.equal(sourceLine({ ...best, date: NOW }, 'lb', NOW), 'from 225 × 5 · Today');
});

test('sourceLine: without now it\'s just the set; weights keep their decimals', () => {
  assert.equal(sourceLine({ weight: 205, reps: 5, date: at(2026, 9, 24) }, 'lb'), 'from 205 × 5');
  assert.equal(sourceLine({ weight: 102.5, reps: 3, date: at(2026, 9, 24) }, 'lb'), 'from 102.5 × 3');
  assert.equal(sourceLine({ weight: 61.25, reps: 1, date: at(2026, 9, 24) }, 'kg'), 'from 61.25 × 1');
});

// ── Rep-max table ───────────────────────────────────────────────────

test('repMaxTable: 12 rows, e1RM / (1 + r/30) rounded down to 5 lb', () => {
  const rows = repMaxTable(300, 'lb');
  assert.deepEqual(rows.map((r) => r.reps), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(rows.map((r) => r.weight), [
    300, // 1 rep: the e1RM itself
    280, // 281.25
    270, // 272.73
    260, // 264.71
    255, // 257.14
    250, // exactly 250: stays
    240, // 243.24
    235, // 236.84
    230, // 230.77
    225, // exactly 225: stays
    215, // 219.51
    210, // 214.29
  ]);
});

test('repMaxTable: kg rounds down to 2.5', () => {
  const rows = repMaxTable(100, 'kg');
  assert.equal(rows[0].weight, 100);   // 1 rep
  assert.equal(rows[4].weight, 85);    // 5: 85.71
  assert.equal(rows[7].weight, 77.5);  // 8: 78.95
  assert.equal(rows[9].weight, 75);    // 10: exactly 75
  assert.equal(rows[11].weight, 70);   // 12: 71.43
});

test('repMaxTable: the 1-rep row rounds down too, and the source set reads back', () => {
  // 205 × 5 → 239.17: the 1-rep row is 235, the 5-rep row is 205 again.
  const rows = repMaxTable(epley(205, 5), 'lb');
  assert.equal(rows[0].weight, 235);
  assert.equal(rows[4].weight, 205);
  // 225 × 5 → 262.5: row 5 is exactly 225, not 220 from float noise.
  assert.equal(repMaxTable(epley(225, 5), 'lb')[4].weight, 225);
  // 100 kg × 8 → 126.67: row 8 is 100.
  assert.equal(repMaxTable(epley(100, 8), 'kg')[7].weight, 100);
});

test('repMaxTable: % of 1RM from the formula, to the nearest whole number', () => {
  assert.deepEqual(repMaxTable(300, 'lb').map((r) => r.percent), [100, 94, 91, 88, 86, 83, 81, 79, 77, 75, 73, 71]);
});

// ── Calculator ──────────────────────────────────────────────────────

test('calculate: weight × reps → e1RM', () => {
  assert.deepEqual(calculate(225, 5), { e1rm: 262.5, message: null });
  assert.deepEqual(calculate(225, 1), { e1rm: 225, message: null });
  close(calculate(100, 12).e1rm, 140);
});

test('calculate: above 12 reps → "Too many reps to estimate."', () => {
  assert.equal(TOO_MANY_REPS, 'Too many reps to estimate.');
  assert.deepEqual(calculate(100, 13), { e1rm: null, message: TOO_MANY_REPS });
  assert.deepEqual(calculate(null, 20), { e1rm: null, message: TOO_MANY_REPS });
});

test('calculate: blank or 0 weight or reps shows nothing yet', () => {
  for (const [w, r] of [[null, 5], [0, 5], [225, null], [225, 0]]) {
    assert.deepEqual(calculate(w, r), { e1rm: null, message: null }, `${w} × ${r}`);
  }
});
