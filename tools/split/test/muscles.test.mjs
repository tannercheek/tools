import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  RANGE_DAYS, lastDays, sessionsInRange, averageDays, sessionSets, routineSets, weeklySets,
  plannedWeeklySets, activePlannedWeeklySets, ZONES, OVER_SETS, zoneOf, zoneVolume, zoneCounts,
  levelOf, levelRanges, legendItems, muscleVolume, dailySets, FORCES, lastWorkout,
} from '../js/muscles.js';
import { MUSCLES, exerciseIndex, removeCustomExercise } from '../js/library.js';
import { finishSession } from '../js/session.js';
import {
  addSlots, updateSlot, removeSlot, addWorkout, duplicateWorkout, deleteWorkout, setRoutinePerWeek,
} from '../js/plan.js';
import { makeIds } from '../js/model.js';
import { stripLabel, lastWorkoutLabel } from '../js/ui/muscles.js';

// A fixed timezone with clock changes, so the midnight and clock-change
// tests mean the same on every machine. Each test file runs in its own
// process, so this doesn't reach the others. In 2026 New York's clocks go
// forward on Mar 8 and back on Nov 1.
process.env.TZ = 'America/New_York';

// Local time → ISO timestamp.
const at = (y, m, d, h = 12, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s).toISOString();
const TODAY = '2026-11-28';

const exercise = (id, kind, primary, secondary = [], extra = {}) =>
  ({ id, name: id, kind, equipment: null, region: 'upper', muscles: { primary, secondary }, ...extra });

const BENCH = exercise('bench', 'weighted', ['chest'], ['shoulders', 'triceps']);
const PUSHUP = exercise('pushup', 'bodyweight', ['chest'], ['triceps']);
const PLANK = exercise('plank', 'timed', ['abdominals']);
const RUN = exercise('run', 'cardio', ['quadriceps'], ['calves', 'hamstrings'], { cardioShow: 'pace' });
const CURL = exercise('c-curl', 'weighted', ['biceps'], ['forearms'], { custom: true });

const lookup = (builtIn, custom = []) => {
  const index = exerciseIndex(builtIn, custom);
  return (id) => index.get(id);
};
const exerciseOf = lookup([BENCH, PUSHUP, PLANK, RUN], [CURL]);

let n = 0;
const set = (done = true) => ({ id: `set${n++}`, done, doneAt: done ? at(2026, 11, 1) : null });
const sets = (count, done = true) => Array.from({ length: count }, () => set(done));
const entry = (exerciseId, entrySets, extra = {}) =>
  ({ id: `e${n++}`, exerciseId, group: null, why: '', sets: entrySets, ...extra });
const session = (startedAt, entries, extra = {}) =>
  ({ id: `s${n++}`, routineId: null, workoutId: null, name: '', startedAt, finishedAt: startedAt, entries, ...extra });
const slot = (exerciseId, count, extra = {}) =>
  ({ id: `slot${n++}`, exerciseId, group: null, sets: count, increment: null, rule: null, rest: null, ...extra });

// All 17 muscles at 0, apart from the given ones.
const counts = (some = {}) => ({ ...Object.fromEntries(MUSCLES.map((m) => [m, 0])), ...some });

// ── Counting sessions ───────────────────────────────────────────────

test('a primary muscle counts 1 per set and a secondary 0.5, for all 17 muscles', () => {
  const result = sessionSets([session(at(2026, 11, 28), [entry('bench', sets(3))])], exerciseOf);
  assert.deepEqual(result, counts({ chest: 3, shoulders: 1.5, triceps: 1.5 }));
  assert.equal(Object.keys(result).length, 17);
});

test('sets add up across exercises and sessions', () => {
  const list = [
    session(at(2026, 11, 28), [entry('bench', sets(3)), entry('pushup', sets(2))]),
    session(at(2026, 11, 26), [entry('bench', sets(1)), entry('plank', sets(3))]),
  ];
  assert.deepEqual(sessionSets(list, exerciseOf),
    counts({ chest: 6, shoulders: 2, triceps: 3, abdominals: 3 }));
});

test('cardio sets count like any other', () => {
  assert.deepEqual(sessionSets([session(at(2026, 11, 28), [entry('run', sets(1))])], exerciseOf),
    counts({ quadriceps: 1, calves: 0.5, hamstrings: 0.5 }));
});

test('only done sets count, and skipped entries don\'t', () => {
  const list = [session(at(2026, 11, 28), [
    entry('bench', [...sets(2), ...sets(1, false)]),
    entry('plank', [], { skipped: true }),
    entry('run', sets(1), { skipped: true }), // never saved like this, but skipped still wins
  ])];
  assert.deepEqual(sessionSets(list, exerciseOf), counts({ chest: 2, shoulders: 1, triceps: 1 }));
});

test('sessions in progress and deleted (null) sessions are left out', () => {
  const list = [
    session(at(2026, 11, 28), [entry('bench', sets(3))], { finishedAt: null }),
    null,
    session(at(2026, 11, 28), [entry('plank', sets(1))]),
  ];
  assert.deepEqual(sessionSets(list, exerciseOf), counts({ abdominals: 1 }));
  for (const range of Object.keys(RANGE_DAYS)) {
    assert.deepEqual(sessionsInRange(list, range, TODAY), [list[2]], range);
  }
});

test('a muscle listed as both primary and secondary, or twice, counts once, as primary', () => {
  const both = lookup([exercise('both', 'weighted', ['glutes', 'glutes'], ['glutes', 'hamstrings', 'hamstrings'])]);
  assert.deepEqual(sessionSets([session(at(2026, 11, 28), [entry('both', sets(3))])], both),
    counts({ glutes: 3, hamstrings: 1.5 }));
});

test('unknown exercises and unknown muscle names are passed over', () => {
  const odd = lookup([exercise('odd', 'weighted', ['chest', 'wings'], ['toString']), { id: 'bare', name: 'Bare' }]);
  const list = [session(at(2026, 11, 28), [
    entry('gone', sets(3)), entry('bare', sets(3)), entry('odd', sets(2)),
  ])];
  assert.deepEqual(sessionSets(list, odd), counts({ chest: 2 }));
});

test('a hidden custom exercise still counts, in sessions and in a plan', () => {
  const custom = removeCustomExercise([CURL], 'c-curl', true);
  assert.equal(custom[0].hidden, true);
  const withHidden = lookup([], custom);
  const expected = counts({ biceps: 3, forearms: 1.5 });
  assert.deepEqual(sessionSets([session(at(2026, 11, 28), [entry('c-curl', sets(3))])], withHidden), expected);
  assert.deepEqual(routineSets({ workouts: [{ slots: [slot('c-curl', 3)] }] }, withHidden), expected);
});

// ── Counting a planned rotation ─────────────────────────────────────

test('a planned rotation counts every workout once, supersets and cardio included', () => {
  const routine = {
    id: 'r1', name: 'Mix', active: false, rule: 'linear',
    workouts: [
      { id: 'w1', name: 'A', slots: [slot('bench', 3, { group: 'g-1' }), slot('c-curl', 3, { group: 'g-1' })] },
      { id: 'w2', name: 'B', slots: [slot('bench', 2), slot('run', 1), slot('gone', 5)] },
      { id: 'w3', name: 'C', slots: [] },
    ],
  };
  assert.deepEqual(routineSets(routine, exerciseOf), counts({
    chest: 5, shoulders: 2.5, triceps: 2.5, biceps: 3, forearms: 1.5,
    quadriceps: 1, calves: 0.5, hamstrings: 0.5,
  }));
});

test('a routine with no workouts plans nothing', () => {
  assert.deepEqual(routineSets({ workouts: [] }, exerciseOf), counts());
});

test('editing a routine changes its rotation; with no planned sets nothing is trained', () => {
  const planned = (routines) => routineSets(routines[0], exerciseOf);
  const empty = [{
    id: 'r1', name: 'Mix', active: true, rule: 'linear', workouts: [{ id: 'w1', name: 'A', slots: [] }],
  }];
  assert.deepEqual(muscleVolume(planned(empty)).trained, []);

  const bench = slot('bench', 3);
  const added = addSlots(empty, 'r1', 'w1', [bench]);
  assert.deepEqual(planned(added), counts({ chest: 3, shoulders: 1.5, triceps: 1.5 }));
  const more = updateSlot(added, 'r1', 'w1', bench.id, { sets: 5 });
  assert.deepEqual(planned(more), counts({ chest: 5, shoulders: 2.5, triceps: 2.5 }));
  const removed = removeSlot(more, 'r1', 'w1', bench.id);
  assert.deepEqual(muscleVolume(planned(removed)).trained, []);
});

// ── Leaving out cardio ──────────────────────────────────────────────

test('cardio: false leaves out cardio sets, and only those, in a mixed session', () => {
  const list = [session(at(2026, 11, 28), [
    entry('bench', sets(3)), entry('run', sets(2)), entry('plank', sets(1)), entry('pushup', sets(1)),
    entry('gone', sets(4)),
  ])];
  const strength = { chest: 4, shoulders: 1.5, triceps: 2, abdominals: 1 };
  assert.deepEqual(sessionSets(list, exerciseOf, { cardio: false }), counts(strength));
  // The summary's count is unchanged: cardio is in unless it's left out.
  const all = counts({ ...strength, quadriceps: 2, calves: 1, hamstrings: 1 });
  assert.deepEqual(sessionSets(list, exerciseOf), all);
  assert.deepEqual(sessionSets(list, exerciseOf, { cardio: true }), all);
});

test('cardio: false leaves out cardio in a planned rotation too', () => {
  const routine = { workouts: [
    { slots: [slot('bench', 3), slot('run', 1)] },
    { slots: [slot('run', 2), slot('gone', 5)] },
  ] };
  assert.deepEqual(routineSets(routine, exerciseOf, { cardio: false }),
    counts({ chest: 3, shoulders: 1.5, triceps: 1.5 }));
  assert.deepEqual(routineSets(routine, exerciseOf),
    counts({ chest: 3, shoulders: 1.5, triceps: 1.5, quadriceps: 3, calves: 1.5, hamstrings: 1.5 }));
});

// ── A session as Finish saves it (the summary's bars) ───────────────

test('a just-finished session counts only its done sets', () => {
  const active = session(at(2026, 11, 28), [
    entry('bench', [...sets(2), ...sets(1, false)]),
    entry('plank', sets(3, false)),
    entry('run', sets(1)),
  ], { finishedAt: null });
  const done = finishSession(active, at(2026, 11, 28, 13));
  assert.deepEqual(sessionSets([done], exerciseOf),
    counts({ chest: 2, shoulders: 1, triceps: 1, quadriceps: 1, calves: 0.5, hamstrings: 0.5 }));
});

test('a session finished with no done sets trains nothing', () => {
  const active = session(at(2026, 11, 28), [entry('bench', sets(3, false))], { finishedAt: null });
  const done = finishSession(active, at(2026, 11, 28, 13));
  assert.deepEqual(muscleVolume(sessionSets([done], exerciseOf)).trained, []);
});

// ── Windows ─────────────────────────────────────────────────────────

const inRange = (startedAt, range, today) =>
  sessionsInRange([session(startedAt, [])], range, today).length === 1;

test('lastDays: today and the days before it, oldest first', () => {
  assert.deepEqual(lastDays(TODAY, 7), [
    '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28',
  ]);
  const month = lastDays(TODAY, 30);
  assert.equal(month.length, 30);
  assert.equal(month[0], '2026-10-30');
  assert.equal(month.at(-1), TODAY);
});

test('lastDays crosses New Year and a leap day', () => {
  assert.deepEqual(lastDays('2027-01-02', 4), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(lastDays('2028-03-01', 3), ['2028-02-28', '2028-02-29', '2028-03-01']);
});

test('a bad date or range throws', () => {
  for (const bad of ['', '2026-11', at(2026, 11, 28), null, undefined]) {
    assert.throws(() => lastDays(bad, 7), /Not a date/, String(bad));
  }
  for (const bad of ['year', 'toString', undefined]) {
    assert.throws(() => sessionsInRange([], bad, TODAY), /Unknown range/, String(bad));
  }
});

test('7 days: the first day is in and the day before is out, at local midnight', () => {
  assert.equal(inRange(at(2026, 11, 22, 0, 0, 0), 'week', TODAY), true);
  assert.equal(inRange(at(2026, 11, 21, 23, 59, 59), 'week', TODAY), false);
});

test('30 days: the first day is in and the day before is out, at local midnight', () => {
  assert.equal(inRange(at(2026, 10, 30, 0, 0, 0), 'month', TODAY), true);
  assert.equal(inRange(at(2026, 10, 29, 23, 59, 59), 'month', TODAY), false);
});

test('all of today is in; tomorrow is only in all time', () => {
  for (const range of ['week', 'month', 'all']) {
    assert.equal(inRange(at(2026, 11, 28, 0, 0, 0), range, TODAY), true, range);
    assert.equal(inRange(at(2026, 11, 28, 23, 59, 59), range, TODAY), true, range);
  }
  assert.equal(inRange(at(2026, 11, 29, 0, 0, 0), 'week', TODAY), false);
  assert.equal(inRange(at(2026, 11, 29, 0, 0, 0), 'month', TODAY), false);
  assert.equal(inRange(at(2026, 11, 29, 0, 0, 0), 'all', TODAY), true);
});

test('all time takes every finished session, however old', () => {
  assert.equal(inRange(at(2019, 1, 1), 'all', TODAY), true);
  assert.equal(inRange(at(2019, 1, 1), 'month', TODAY), false);
});

test('the local date decides, not the UTC one', () => {
  // 04:30 UTC on Nov 22 is 23:30 on Nov 21 in New York.
  assert.equal(inRange('2026-11-22T04:30:00.000Z', 'week', TODAY), false);
  // 04:30 UTC on Nov 29 is 23:30 on Nov 28.
  assert.equal(inRange('2026-11-29T04:30:00.000Z', 'week', TODAY), true);
});

test('a session that runs past midnight belongs to the day it started', () => {
  const late = session(at(2026, 11, 21, 23, 30), [], { finishedAt: at(2026, 11, 22, 0, 30) });
  assert.deepEqual(sessionsInRange([late], 'week', TODAY), []);
});

test('a clock change in the window doesn\'t move its first day', () => {
  // The timezone took effect: these two days are 25 and 23 hours long.
  const hours = (m, d) => (new Date(2026, m - 1, d + 1) - new Date(2026, m - 1, d)) / 3600000;
  assert.equal(hours(11, 1), 25);
  assert.equal(hours(3, 8), 23);

  // Back an hour on Nov 1: 6 × 24 h before Nov 5's midnight is 01:00 on Oct 30.
  assert.equal(inRange(at(2026, 10, 30, 0, 0, 0), 'week', '2026-11-05'), true);
  assert.equal(inRange(at(2026, 10, 29, 23, 59, 59), 'week', '2026-11-05'), false);
  // Forward an hour on Mar 8: 6 × 24 h before Mar 10's midnight is 23:00 on Mar 3.
  assert.equal(inRange(at(2026, 3, 4, 0, 0, 0), 'week', '2026-03-10'), true);
  assert.equal(inRange(at(2026, 3, 3, 23, 30), 'week', '2026-03-10'), false);

  assert.deepEqual(lastDays('2026-11-02', 3), ['2026-10-31', '2026-11-01', '2026-11-02']);
  assert.deepEqual(lastDays('2026-03-09', 3), ['2026-03-07', '2026-03-08', '2026-03-09']);
});

// ── Weekly sets ─────────────────────────────────────────────────────

// Noon, `ago` days before TODAY.
const daysAgo = (ago) => at(2026, 11, 28 - ago);
const weekly = (list, range, today = TODAY) => weeklySets(list, range, today, exerciseOf);
const days = (list, today = TODAY) =>
  Object.keys(RANGE_DAYS).map((range) => averageDays(list, range, today));

test('the days averaged over, for 1, 7, 10, 30 and 100 days of history', () => {
  // A history of 1 day is one session today; of 7 days, one 6 days ago.
  for (const [history, expected] of [
    [1, [7, 7, 7]], [7, [7, 7, 7]], [8, [7, 8, 8]], [10, [7, 10, 10]],
    [30, [7, 30, 30]], [31, [7, 30, 31]], [100, [7, 30, 100]],
  ]) {
    assert.deepEqual(days([session(daysAgo(history - 1), [])]), expected, `${history} days`);
  }
});

test('the days start at the first finished session, in any order and whatever it trained', () => {
  const list = [
    session(daysAgo(3), [entry('bench', sets(3))]),
    session(daysAgo(19), [entry('run', sets(1))]),
    session(daysAgo(9), [entry('bench', sets(3))]),
    session(daysAgo(60), [entry('bench', sets(3))], { finishedAt: null }), // in progress
    null,
  ];
  assert.deepEqual(days(list), [7, 20, 20]);
});

test('the days use local dates and aren\'t moved by midnight or a clock change', () => {
  assert.deepEqual(days([session(at(2026, 11, 19, 0, 0, 0), [])]), [7, 10, 10]);
  assert.deepEqual(days([session(at(2026, 11, 18, 23, 59, 59), [])]), [7, 11, 11]);
  // 04:30 UTC on Nov 19 is 23:30 on Nov 18 in New York.
  assert.deepEqual(days([session('2026-11-19T04:30:00.000Z', [])]), [7, 11, 11]);
  // Over Nov 1 (25 hours) and Mar 8 (23 hours), at both ends of the day.
  for (const hour of [0, 23]) {
    assert.deepEqual(days([session(at(2026, 10, 27, hour, 30), [])], '2026-11-05'), [7, 10, 10]);
    assert.deepEqual(days([session(at(2026, 3, 1, hour, 30), [])], '2026-03-10'), [7, 10, 10]);
  }
});

test('a bad date or range throws for the days and the weekly sets', () => {
  assert.throws(() => averageDays([], 'week', '2026-11'), /Not a date/);
  assert.throws(() => weekly([], 'all', null), /Not a date/);
  for (const bad of ['year', 'toString', undefined]) {
    assert.throws(() => averageDays([], bad, TODAY), /Unknown range/, String(bad));
    assert.throws(() => weekly([], bad), /Unknown range/, String(bad));
  }
});

test('Week is the 7-day total, however long the history', () => {
  const list = [
    session(daysAgo(0), [entry('bench', sets(9))]),
    session(daysAgo(6), [entry('bench', sets(5))]),
    session(daysAgo(7), [entry('bench', sets(8))]), // the day before the window
    session(daysAgo(99), [entry('bench', sets(8))]),
  ];
  assert.deepEqual(weekly(list, 'week'), counts({ chest: 14, shoulders: 7, triceps: 7 }));
});

test('Month and All time average over 1, 7, 10, 30 and 100 days of history', () => {
  // 20 sets today and 10 on the first day; a history of 1 day has all 30 today.
  // Chest is 30 × 7 ÷ days. By 100 days, Month has only today's 20.
  for (const [history, month, all] of [
    [1, 30, 30], // ÷ 7
    [7, 30, 30],
    [10, 21, 21],
    [30, 7, 7],
    [100, 5, 2], // 20 × 7 ÷ 30 = 4.67; 30 × 7 ÷ 100 = 2.1
  ]) {
    const list = [
      session(daysAgo(0), [entry('pushup', sets(20))]),
      session(daysAgo(history - 1), [entry('pushup', sets(10))]),
    ];
    assert.equal(weekly(list, 'month').chest, month, `Month, ${history} days`);
    assert.equal(weekly(list, 'all').chest, all, `All time, ${history} days`);
  }
});

test('a training break counts towards the average', () => {
  // 20 sets on the first of 21 days, then nothing until 22 sets today.
  const list = [
    session(daysAgo(20), [entry('plank', sets(20))]),
    session(daysAgo(0), [entry('plank', sets(22))]),
  ];
  assert.equal(weekly(list, 'week').abdominals, 22);
  assert.equal(weekly(list, 'month').abdominals, 14); // 42 × 7 ÷ 21
  assert.equal(weekly(list, 'all').abdominals, 14);
  // A break that's still going: nothing this week, or in 30 days.
  const stopped = [session(daysAgo(69), [entry('plank', sets(20))])];
  assert.equal(weekly(stopped, 'week').abdominals, 0);
  assert.equal(weekly(stopped, 'month').abdominals, 0);
  assert.equal(weekly(stopped, 'all').abdominals, 2); // 20 × 7 ÷ 70
});

test('Month still averages over 30 days when its first sets came late in them', () => {
  const list = [
    session(daysAgo(40), [entry('bench', sets(1))]),
    session(daysAgo(1), [entry('plank', sets(30))]),
  ];
  assert.equal(weekly(list, 'month').abdominals, 7);
  assert.equal(weekly(list, 'month').chest, 0);
});

test('weekly sets round to the nearest whole set, ties up', () => {
  const average = (count, history) => weekly([
    session(daysAgo(history - 1), [entry('plank', sets(count))]),
  ], 'all').abdominals;
  assert.equal(average(2, 28), 1); // 0.5, a tie
  assert.equal(average(6, 28), 2); // 1.5, a tie
  assert.equal(average(10, 28), 3); // 2.5, a tie
  assert.equal(average(4, 28), 1); // exact
  assert.equal(average(10, 30), 2); // 2.33
  assert.equal(average(11, 30), 3); // 2.57
  // Every total over every length, against whole-number arithmetic.
  for (let history = 7; history <= 120; history++) {
    for (const count of [1, 4, 23]) {
      // The whole set nearest to 7 × count ÷ history, ties up, at least 1.
      const whole = Math.max(1, Math.floor((14 * count + history) / (2 * history)));
      assert.equal(average(count, history), whole, `${count} sets over ${history} days`);
    }
  }
});

test('a secondary muscle\'s half sets round to whole sets a week too', () => {
  // 3 sets of bench: chest 3, shoulders and triceps 1.5 → 2.
  assert.deepEqual(weekly([session(daysAgo(0), [entry('bench', sets(3))])], 'week'),
    counts({ chest: 3, shoulders: 2, triceps: 2 }));
  // 1 set: 0.5 → 1.
  assert.deepEqual(weekly([session(daysAgo(0), [entry('bench', sets(1))])], 'week'),
    counts({ chest: 1, shoulders: 1, triceps: 1 }));
});

test('rounding comes before the zone, and can carry a count over an edge', () => {
  const average = (count, history) => zoneVolume(weekly([
    session(daysAgo(history - 1), [entry('plank', sets(count))]),
  ], 'all')).trained[0];
  // [sets, days, rounded, zone]
  for (const [count, history, rounded, zone] of [
    [2, 28, 1, 'maintain'], //   0.5 → 1
    [6, 28, 2, 'maintain'], //   1.5 → 2
    [21, 28, 5, 'maintain'], //  5.25 → 5
    [22, 28, 6, 'grow'], //      5.5 → 6
    [45, 28, 11, 'grow'], //     11.25 → 11
    [46, 28, 12, 'focus'], //    11.5 → 12
    [50, 30, 12, 'focus'], //    11.67 → 12
  ]) {
    const result = average(count, history);
    assert.deepEqual([result.sets, result.zone], [rounded, zone], `${count} sets over ${history} days`);
  }
  // 20.5 → 21 is over; 20.25 → 20 isn't.
  assert.deepEqual([average(82, 28).sets, average(82, 28).over], [21, true]);
  assert.deepEqual([average(81, 28).sets, average(81, 28).over], [20, false]);
});

test('anything trained is at least one set a week; anything else stays 0', () => {
  const list = [session(daysAgo(99), [entry('bench', sets(1))])];
  // 0.07 and 0.035 a week.
  assert.deepEqual(weekly(list, 'all'), counts({ chest: 1, shoulders: 1, triceps: 1 }));
  assert.deepEqual(weekly(list, 'month'), counts());
  assert.equal(zoneVolume(weekly(list, 'all')).open, 'maintain');
});

test('no history: every weekly count is 0, over 7 days', () => {
  assert.deepEqual(days([]), [7, 7, 7]);
  for (const range of Object.keys(RANGE_DAYS)) {
    assert.deepEqual(weekly([], range), counts(), range);
  }
});

test('a future-dated session is only in All time, and never shortens the days', () => {
  const future = session(daysAgo(-5), [entry('plank', sets(6))]);
  assert.deepEqual(days([future]), [7, 7, 7]);
  assert.equal(weekly([future], 'week').abdominals, 0);
  assert.equal(weekly([future], 'month').abdominals, 0);
  assert.equal(weekly([future], 'all').abdominals, 6);

  const list = [future, session(daysAgo(13), [entry('plank', sets(6))])];
  assert.deepEqual(days(list), [7, 14, 14]);
  assert.equal(weekly(list, 'month').abdominals, 3); // 6 × 7 ÷ 14
  assert.equal(weekly(list, 'all').abdominals, 6); // 12 × 7 ÷ 14
});

test('weekly sets leave out cardio and unknown exercises', () => {
  const mixed = [session(daysAgo(0), [entry('bench', sets(4)), entry('run', sets(2)), entry('gone', sets(3))])];
  const cardioOnly = [session(daysAgo(0), [entry('run', sets(2))])];
  const unknownOnly = [session(daysAgo(0), [entry('gone', sets(2))])];
  for (const range of Object.keys(RANGE_DAYS)) {
    assert.deepEqual(weekly(mixed, range), counts({ chest: 4, shoulders: 2, triceps: 2 }), range);
    for (const list of [cardioOnly, unknownOnly]) {
      const volume = zoneVolume(weekly(list, range));
      assert.deepEqual(volume.trained, [], range);
      assert.deepEqual(volume.untrained, [...MUSCLES], range);
      assert.equal(volume.open, null, range);
    }
  }
});

// ── Planned weekly sets ─────────────────────────────────────────────

// A routine with one workout per list of slots.
const planned = (perWeek, ...workouts) => ({
  id: 'r1', name: 'Plan', active: true, rule: 'linear', perWeek,
  workouts: workouts.map((slots, i) => ({ id: `w${i + 1}`, name: `W${i + 1}`, slots })),
});

test('planned: 3 workouts done 6 times a week count twice', () => {
  const routine = planned(6, [slot('bench', 3)], [slot('plank', 4)], [slot('c-curl', 3)]);
  assert.deepEqual(plannedWeeklySets(routine, exerciseOf), counts({
    chest: 6, shoulders: 3, triceps: 3, abdominals: 8, biceps: 6, forearms: 3,
  }));
});

test('planned: 4 workouts done 3 times a week count three quarters, to the nearest whole', () => {
  const routine = planned(3, [slot('bench', 4)], [slot('plank', 2)], [slot('bench', 4)], [slot('c-curl', 3)]);
  // chest 8 → 6; shoulders and triceps 4 → 3; abs 2 → 1.5 → 2 (a tie
  // rounds up); biceps 3 → 2.25 → 2; forearms 1.5 → 1.125 → 1
  assert.deepEqual(plannedWeeklySets(routine, exerciseOf), counts({
    chest: 6, shoulders: 3, triceps: 3, abdominals: 2, biceps: 2, forearms: 1,
  }));
});

test('planned: 1 workout done twice a week counts twice', () => {
  assert.deepEqual(plannedWeeklySets(planned(2, [slot('bench', 3)]), exerciseOf),
    counts({ chest: 6, shoulders: 3, triceps: 3 }));
});

test('planned: an empty workout still counts as one of the workouts', () => {
  const routine = planned(2, [slot('bench', 4)], []);
  assert.deepEqual(plannedWeeklySets(routine, exerciseOf), counts({ chest: 4, shoulders: 2, triceps: 2 }));
  assert.deepEqual(plannedWeeklySets({ ...routine, perWeek: 1 }, exerciseOf),
    counts({ chest: 2, shoulders: 1, triceps: 1 }));
});

test('planned: no workouts, or only empty ones, plan nothing, whatever the number', () => {
  for (const perWeek of [null, undefined, 1, 14]) {
    assert.deepEqual(plannedWeeklySets(planned(perWeek), exerciseOf), counts());
    assert.deepEqual(plannedWeeklySets(planned(perWeek, [], []), exerciseOf), counts());
  }
});

test('planned: null or missing follows the workouts as they change, so it\'s one rotation', () => {
  let n = 0;
  const ids = makeIds(() => `${(n += 1).toString(16).padStart(8, '0')}-aaaa-4bbb-8ccc-dddddddddddd`);
  const chest = (routines) => plannedWeeklySets(routines[0], exerciseOf).chest;
  for (const perWeek of [null, undefined]) {
    let routines = [planned(perWeek, [slot('bench', 4)], [slot('plank', 3)])];
    assert.equal(chest(routines), 4);
    routines = duplicateWorkout(routines, 'r1', 'w1', ids);
    assert.equal(chest(routines), 8, 'three workouts, three a week');
    routines = addWorkout(routines, 'r1', { id: 'w9', name: 'Rest', slots: [] });
    assert.equal(chest(routines), 8, 'an empty one adds a day and a workout');
    routines = deleteWorkout(routines, 'r1', 'w1');
    assert.equal(chest(routines), 4);

    // With its own number, another workout spreads the same days thinner.
    routines = setRoutinePerWeek(routines, 'r1', 3);
    assert.equal(chest(routines), 4);
    routines = addWorkout(routines, 'r1', { id: 'w10', name: 'More', slots: [] });
    assert.equal(chest(routines), 3);
  }
});

test('planned: cardio and unknown exercises are left out, so a cardio-only plan trains nothing', () => {
  assert.deepEqual(plannedWeeklySets(planned(4, [slot('bench', 2), slot('run', 3)], [slot('gone', 5)]), exerciseOf),
    counts({ chest: 4, shoulders: 2, triceps: 2 }));
  const cardio = zoneVolume(plannedWeeklySets(planned(5, [slot('run', 3)]), exerciseOf));
  assert.deepEqual(cardio.trained, []);
  assert.equal(cardio.open, null);
});

test('planned: rounding comes before the zone, and anything planned is at least one set', () => {
  // 46 sets over 8 workouts, twice a week: 11.5 → 12, Focus.
  const eight = (...first) => planned(2, first, [], [], [], [], [], [], []);
  const [chest] = zoneVolume(plannedWeeklySets(eight(slot('bench', 20), slot('bench', 20), slot('bench', 6)), exerciseOf)).trained;
  assert.deepEqual([chest.sets, chest.zone], [12, 'focus']);
  // 0.5 sets a rotation, over 8 workouts: 0.125 → 1, Maintain.
  assert.equal(plannedWeeklySets(eight(slot('c-curl', 1)), exerciseOf).forearms, 1);
});

test('planned: editing a slot changes the week', () => {
  const bench = slot('bench', 3);
  const routines = [planned(4, [bench], [])];
  const more = updateSlot(routines, 'r1', 'w1', bench.id, { sets: 6 });
  assert.equal(plannedWeeklySets(routines[0], exerciseOf).chest, 6);
  assert.equal(plannedWeeklySets(more[0], exerciseOf).chest, 12);
});

// ── Train's planned week: every active routine ─────────────────────

// A routine like planned(), with its own id and active flag.
const routineOf = (id, active, perWeek, ...workouts) => ({ ...planned(perWeek, ...workouts), id, active });
const activeWeek = (...routines) => activePlannedWeeklySets(routines, exerciseOf);

test('active planned week: one routine equals its plannedWeeklySets', () => {
  for (const routine of [
    planned(6, [slot('bench', 3)], [slot('plank', 4)], [slot('c-curl', 3)]),
    planned(3, [slot('bench', 4)], [slot('plank', 2)], [slot('bench', 4)], [slot('c-curl', 3)]),
    planned(2, [slot('bench', 4)], []),
    planned(null, [slot('pushup', 5), slot('run', 2)], [slot('gone', 3)]),
    planned(2, [slot('c-curl', 1)], [], [], [], [], [], [], []),
  ]) {
    assert.deepEqual(activeWeek(routine), plannedWeeklySets(routine, exerciseOf));
  }
});

test('active planned week: two routines add up', () => {
  // Bench 3 a rotation, twice a week over 2 workouts: chest 3, the others 1.5.
  // Push-ups 4 over 2 workouts, once a week: chest 2, triceps 1.
  const lifts = routineOf('r1', true, 2, [slot('bench', 3)], []);
  const home = routineOf('r2', true, 1, [slot('pushup', 4)], [slot('plank', 3)]);
  // chest 3 + 2; shoulders 1.5 → 2; triceps 1.5 + 1 = 2.5 → 3; abs 1.5 → 2
  assert.deepEqual(activeWeek(lifts, home), counts({ chest: 5, shoulders: 2, triceps: 3, abdominals: 2 }));
  // Order makes no difference.
  assert.deepEqual(activeWeek(home, lifts), activeWeek(lifts, home));
});

test('active planned week: rounds once, so a tie that only appears in the sum rounds up', () => {
  // 7 plank sets over 3 workouts once a week is 2.33 (2 on its own); over 6
  // workouts it's 1.17 (1 on its own). Together they're 3.5 exactly → 4.
  const three = routineOf('r1', true, 1, [slot('plank', 7)], [], []);
  const six = routineOf('r2', true, 1, [slot('plank', 7)], [], [], [], [], []);
  assert.equal(plannedWeeklySets(three, exerciseOf).abdominals, 2);
  assert.equal(plannedWeeklySets(six, exerciseOf).abdominals, 1);
  assert.equal(activeWeek(three, six).abdominals, 4);
  // Three or four routines over 2, 3 and 5 workouts.
  const two = routineOf('r3', true, 1, [slot('plank', 1)], []); // 0.5
  const thirds = routineOf('r4', true, 1, [slot('plank', 1)], [slot('plank', 1)], []); // 0.67
  const five = routineOf('r5', true, 1, [slot('plank', 1)], [], [], [], []); // 0.2
  assert.equal(activeWeek(two, thirds).abdominals, 1); // 7/6 = 1.17
  assert.equal(activeWeek(two, thirds, five).abdominals, 1); // 41/30 = 1.37
  assert.equal(activeWeek(two, thirds, three).abdominals, 4); // 0.5 + 0.67 + 2.33 = 3.5
});

test('active planned week: inactive, cardio-only and empty routines add nothing', () => {
  const lifts = routineOf('r1', true, 2, [slot('bench', 3)], []);
  const off = routineOf('r2', false, 3, [slot('bench', 9)], [slot('plank', 9)]);
  const cardio = routineOf('r3', true, 5, [slot('run', 3)]);
  const empty = routineOf('r4', true, null);
  const emptyWithDays = routineOf('r5', true, 4);
  const alone = activeWeek(lifts);
  assert.deepEqual(activeWeek(lifts, off), alone);
  assert.deepEqual(activeWeek(cardio, lifts, empty), alone);
  assert.deepEqual(activeWeek(lifts, emptyWithDays), alone);
  // With only those, nothing is planned, so there's no strip.
  for (const list of [[off], [cardio], [empty], [off, cardio, empty, emptyWithDays], []]) {
    assert.deepEqual(activePlannedWeeklySets(list, exerciseOf), counts());
    assert.deepEqual(zoneVolume(activePlannedWeeklySets(list, exerciseOf)).trained, []);
  }
});

test('active planned week: turning a routine off or on changes it', () => {
  const lifts = routineOf('r1', true, 2, [slot('bench', 3)], []);
  const home = routineOf('r2', true, 1, [slot('plank', 4)], []);
  assert.equal(activeWeek(lifts, home).abdominals, 2);
  assert.equal(activeWeek(lifts, { ...home, active: false }).abdominals, 0);
  assert.equal(activeWeek({ ...lifts, active: false }, home).chest, 0);
});

test('active planned week: perWeek set, and null following the workouts', () => {
  let n = 0;
  const ids = makeIds(() => `${(n += 1).toString(16).padStart(8, '0')}-aaaa-4bbb-8ccc-dddddddddddd`);
  const lifts = routineOf('r1', true, 4, [slot('bench', 3)], []); // chest 6
  let routines = [lifts, routineOf('r2', true, null, [slot('plank', 3)], [])];
  const week = () => activePlannedWeeklySets(routines, exerciseOf);
  // null: one rotation a week, so abs 3.
  assert.deepEqual([week().chest, week().abdominals], [6, 3]);
  // Another workout still means one rotation a week.
  routines = addWorkout(routines, 'r2', { id: 'w9', name: 'More', slots: [] });
  assert.deepEqual([week().chest, week().abdominals], [6, 3]);
  routines = duplicateWorkout(routines, 'r2', 'w1', ids);
  assert.deepEqual([week().chest, week().abdominals], [6, 6]);
  // Its own number spreads the same rotation (6 plank sets over 4 workouts)
  // over fewer or more days; the other routine doesn't change.
  routines = setRoutinePerWeek(routines, 'r2', 2);
  assert.equal(week().abdominals, 3); // 6 × 2 ÷ 4
  routines = setRoutinePerWeek(routines, 'r2', 5);
  assert.equal(week().abdominals, 8); // 6 × 5 ÷ 4 = 7.5 → 8
  assert.equal(week().chest, 6);
});

test('zone counts: Focus, Grow, Maintain, then Untrained, adding up to 17', () => {
  const some = zoneCounts(zoneVolume(counts({ chest: 14, lats: 6, biceps: 11, calves: 1 })));
  assert.deepEqual(some, [
    { zone: 'focus', level: 3, count: 1 },
    { zone: 'grow', level: 2, count: 2 },
    { zone: 'maintain', level: 1, count: 1 },
    { zone: 'untrained', level: 0, count: 13 },
  ]);
  assert.deepEqual(zoneCounts(zoneVolume(counts())).map((z) => z.count), [0, 0, 0, 17]);
});

test('the strip\'s label says the numbers are muscles', () => {
  const label = (focus, grow, maintain, untrained) => stripLabel([
    { zone: 'focus', count: focus }, { zone: 'grow', count: grow },
    { zone: 'maintain', count: maintain }, { zone: 'untrained', count: untrained },
  ]);
  assert.equal(label(2, 5, 4, 6), '2 muscles in Focus, 5 in Grow, 4 in Maintain, 6 untrained. Show sets');
  assert.equal(label(1, 0, 3, 13), '1 muscle in Focus, 0 in Grow, 3 in Maintain, 13 untrained. Show sets');
  assert.equal(label(0, 0, 1, 16), '0 muscles in Focus, 0 in Grow, 1 in Maintain, 16 untrained. Show sets');
});

// ── Zones ───────────────────────────────────────────────────────────

test('zones: every edge, with over above 20', () => {
  assert.equal(OVER_SETS, 20);
  for (const [sets, zone, level, over] of [
    [0, 'untrained', 0, false],
    [1, 'maintain', 1, false],
    [5, 'maintain', 1, false],
    [6, 'grow', 2, false],
    [11, 'grow', 2, false],
    [12, 'focus', 3, false],
    [20, 'focus', 3, false],
    [21, 'focus', 3, true],
  ]) {
    assert.deepEqual(zoneOf(sets), { zone, level, over }, `${sets} sets`);
  }
});

test('the zones\' ranges and zoneOf agree on every whole set', () => {
  for (let sets = 0; sets <= 40; sets += 1) {
    const inside = ZONES.filter((z) => sets >= z.min && sets <= z.max);
    assert.deepEqual(inside.map(({ zone, level }) => [zone, level]),
      [[zoneOf(sets).zone, zoneOf(sets).level]], `${sets} sets`);
  }
});

test('the zones\' legend shows all four in whole sets, and Focus has no top', () => {
  assert.deepEqual(legendItems(ZONES), [
    { zone: 'untrained', level: 0, text: '0' },
    { zone: 'maintain', level: 1, text: '1–5' },
    { zone: 'grow', level: 2, text: '6–11' },
    { zone: 'focus', level: 3, text: '12+' },
  ]);
});

test('zone results: the views\' shape, plus each muscle\'s zone and over', () => {
  const weeklyCounts = counts({ chest: 25, triceps: 12, shoulders: 6, neck: 1 });
  const volume = zoneVolume(weeklyCounts);
  assert.deepEqual(volume.muscles.map((m) => m.muscle), [...MUSCLES]);
  const of = (muscle) => volume.muscles.find((m) => m.muscle === muscle);
  // Shares are of the most-worked muscle in every zone.
  assert.deepEqual(of('chest'), { muscle: 'chest', sets: 25, share: 1, level: 3, zone: 'focus', over: true });
  assert.deepEqual(of('triceps'),
    { muscle: 'triceps', sets: 12, share: 12 / 25, level: 3, zone: 'focus', over: false });
  assert.deepEqual(of('shoulders'),
    { muscle: 'shoulders', sets: 6, share: 6 / 25, level: 2, zone: 'grow', over: false });
  assert.deepEqual(of('neck'), { muscle: 'neck', sets: 1, share: 1 / 25, level: 1, zone: 'maintain', over: false });
  assert.deepEqual(of('lats'), { muscle: 'lats', sets: 0, share: 0, level: 0, zone: 'untrained', over: false });
  assert.equal(volume.ranges, ZONES);

  // Everything a view reads from muscleVolume is here too, in the same order.
  const relative = muscleVolume(weeklyCounts);
  for (const key of Object.keys(relative)) assert.ok(key in volume, key);
  assert.deepEqual(volume.untrained, relative.untrained);
  assert.deepEqual(volume.trained.map((m) => m.muscle), relative.trained.map((m) => m.muscle));
});

test('zones list their muscles highest zone first, then most sets, ties alphabetical', () => {
  const { zones, trained, untrained } = zoneVolume(counts({
    triceps: 14, chest: 14, lats: 21, biceps: 3, neck: 3, abdominals: 5,
  }));
  assert.deepEqual(zones.map(({ zone, level, muscles }) => [zone, level, muscles.map((m) => m.muscle)]), [
    ['focus', 3, ['lats', 'chest', 'triceps']],
    ['grow', 2, []],
    ['maintain', 1, ['abdominals', 'biceps', 'neck']],
  ]);
  // The zones are trained, cut up: the same entries in the same order.
  assert.deepEqual(zones.flatMap((z) => z.muscles), trained);
  assert.equal(trained.length + untrained.length, 17);
});

test('muscles that tie only after rounding are alphabetical', () => {
  // Over 30 days, abdominals' 21 sets are 4.9 a week, so 5. Biceps' 22 are
  // 5.13, also 5, so they tie and abdominals is first. 19 are 4.43 (4) and
  // 24 are 5.6 (6), so those don't tie.
  const list = (curls) => [session(daysAgo(29), [entry('c-curl', sets(curls)), entry('plank', sets(21))])];
  const order = (curls) => zoneVolume(weekly(list(curls), 'all')).trained
    .slice(0, 2).map((m) => [m.muscle, m.sets]);
  assert.deepEqual(order(22), [['abdominals', 5], ['biceps', 5]]);
  assert.deepEqual(order(19), [['abdominals', 5], ['biceps', 4]]);
  assert.deepEqual(order(24), [['biceps', 6], ['abdominals', 5]]);
});

test('the zone to open: the highest with muscles', () => {
  const open = (some) => zoneVolume(counts(some)).open;
  assert.equal(open({ chest: 14, lats: 8, neck: 1 }), 'focus');
  assert.equal(open({ lats: 8, neck: 1 }), 'grow');
  assert.equal(open({ neck: 1 }), 'maintain');
  assert.equal(open({}), null);
});

test('the zone to open: the chosen one while it has muscles, else the highest', () => {
  const open = (some, chosen) => zoneVolume(counts(some), chosen).open;
  const some = { chest: 14, neck: 1 };
  assert.equal(open(some, 'maintain'), 'maintain');
  assert.equal(open(some, 'focus'), 'focus');
  assert.equal(open(some, 'grow'), 'focus'); // empty
  // Untrained muscles have their own card, so it never opens.
  for (const other of ['untrained', 'toString', null, undefined]) {
    assert.equal(open(some, other), 'focus', String(other));
  }
  assert.equal(open({}, 'grow'), null);
});

// ── Relative levels ─────────────────────────────────────────────────

test('levels: exactly ⅓ is 1 and exactly ⅔ is 2; one set more is the next level', () => {
  for (const [sets, level] of [[0, 0], [1, 1], [4, 1], [5, 2], [8, 2], [9, 3], [12, 3]]) {
    assert.equal(levelOf(sets, 12), level, `${sets} of 12`);
  }
});

test('levels stay exact at ⅓ and ⅔ for every most-worked count', () => {
  for (let third = 1; third <= 100; third += 1) {
    const most = third * 3;
    assert.equal(levelOf(third, most), 1, `⅓ of ${most}`);
    assert.equal(levelOf(third + 1, most), 2, `just over ⅓ of ${most}`);
    assert.equal(levelOf(third * 2, most), 2, `⅔ of ${most}`);
    assert.equal(levelOf(third * 2 + 1, most), 3, `just over ⅔ of ${most}`);
  }
});

test('level ranges: the limits for each level, in whole sets', () => {
  const ranges = (most) => levelRanges(most).map(({ min, max }) => [min, max]);
  assert.deepEqual(levelRanges(12).map((r) => r.level), [0, 1, 2, 3]);
  assert.deepEqual(ranges(12), [[0, 0], [1, 4], [5, 8], [9, 12]]);
  assert.deepEqual(ranges(10), [[0, 0], [1, 3], [4, 6], [7, 10]]);
  assert.deepEqual(ranges(3), [[0, 0], [1, 1], [2, 2], [3, 3]]);
});

test('level ranges: a level no count can reach is null', () => {
  const ranges = (most) => levelRanges(most).map(({ min, max }) => [min, max]);
  assert.deepEqual(ranges(2), [[0, 0], [null, null], [1, 1], [2, 2]]);
  assert.deepEqual(ranges(1), [[0, 0], [null, null], [null, null], [1, 1]]);
  assert.deepEqual(ranges(0), [[0, 0], [null, null], [null, null], [null, null]]);
});

test('level ranges and levels agree on every whole set', () => {
  for (let most = 1; most <= 40; most += 1) {
    const ranges = levelRanges(most);
    for (let sets = 0; sets <= most; sets += 1) {
      const inside = ranges.filter((r) => r.min !== null && sets >= r.min && sets <= r.max);
      assert.deepEqual(inside.map((r) => r.level), [levelOf(sets, most)], `${sets} of ${most}`);
    }
  }
});

test('legend: each level with its range in whole sets, a single count on its own', () => {
  assert.deepEqual(legendItems(levelRanges(12)), [
    { level: 0, text: '0' },
    { level: 1, text: '1–4' },
    { level: 2, text: '5–8' },
    { level: 3, text: '9–12' },
  ]);
  assert.deepEqual(legendItems(levelRanges(3)).map((i) => i.text), ['0', '1', '2', '3']);
  assert.deepEqual(legendItems(levelRanges(422)).map((i) => i.text),
    ['0', '1–140', '141–281', '282–422']);
});

test('legend: a level no count can reach is left out, for a top count of 1 and 2', () => {
  assert.deepEqual(legendItems(levelRanges(1)),
    [{ level: 0, text: '0' }, { level: 3, text: '1' }]);
  assert.deepEqual(legendItems(levelRanges(2)),
    [{ level: 0, text: '0' }, { level: 2, text: '1' }, { level: 3, text: '2' }]);
});

// ── Volume ──────────────────────────────────────────────────────────

test('volume: sets, share and level for all 17, with the untrained ones named', () => {
  const { muscles, untrained, ranges } = muscleVolume(counts({ chest: 12, triceps: 8, shoulders: 4, neck: 0.5 }));
  assert.deepEqual(muscles.map((m) => m.muscle), [...MUSCLES]);
  const of = (muscle) => muscles.find((m) => m.muscle === muscle);
  assert.deepEqual(of('chest'), { muscle: 'chest', sets: 12, share: 1, level: 3 });
  assert.deepEqual(of('triceps'), { muscle: 'triceps', sets: 8, share: 8 / 12, level: 2 });
  assert.deepEqual(of('shoulders'), { muscle: 'shoulders', sets: 4, share: 4 / 12, level: 1 });
  // Half a set rounds up to 1 before its share and level.
  assert.deepEqual(of('neck'), { muscle: 'neck', sets: 1, share: 1 / 12, level: 1 });
  assert.deepEqual(of('lats'), { muscle: 'lats', sets: 0, share: 0, level: 0 });
  assert.deepEqual(untrained, [
    'abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'forearms', 'glutes',
    'hamstrings', 'lats', 'lower back', 'middle back', 'quadriceps', 'traps',
  ]);
  assert.deepEqual(ranges, levelRanges(12));
});

test('trained muscles: most sets first, ties alphabetical, with no untrained ones', () => {
  const { muscles, trained, untrained } = muscleVolume(counts({
    triceps: 6, chest: 12.5, neck: 0.5, biceps: 6, 'lower back': 10, lats: 6,
  }));
  assert.deepEqual(trained.map((m) => [m.muscle, m.sets]), [
    ['chest', 13], ['lower back', 10], ['biceps', 6], ['lats', 6], ['triceps', 6], ['neck', 1],
  ]);
  // The same entries as in muscles, which stays alphabetical.
  assert.ok(trained.every((m) => muscles.includes(m)));
  assert.deepEqual(muscles.map((m) => m.muscle), [...MUSCLES]);
  // Every muscle is in exactly one of the two lists.
  assert.deepEqual([...trained.map((m) => m.muscle), ...untrained].sort(), [...MUSCLES]);
});

test('summary: one set of bench shows its secondary muscles as 1, with a legend for a top count of 1', () => {
  const done = session(at(2026, 11, 28), [entry('bench', sets(1))]);
  const { trained, ranges } = muscleVolume(sessionSets([done], exerciseOf));
  assert.deepEqual(trained.map(({ muscle, sets, share, level }) => [muscle, sets, share, level]), [
    ['chest', 1, 1, 3], ['shoulders', 1, 1, 3], ['triceps', 1, 1, 3],
  ]);
  assert.deepEqual(legendItems(ranges), [{ level: 0, text: '0' }, { level: 3, text: '1' }]);
});

test('summary: levels, shares and the legend use the rounded counts', () => {
  // Unrounded, triceps' 1.5 is exactly ⅓ of chest's 4.5 (level 1). Rounded,
  // it's 2 of 5 (level 2).
  const { muscles, ranges } = muscleVolume(counts({ chest: 4.5, triceps: 1.5 }));
  const of = (muscle) => muscles.find((m) => m.muscle === muscle);
  assert.deepEqual(of('chest'), { muscle: 'chest', sets: 5, share: 1, level: 3 });
  assert.deepEqual(of('triceps'), { muscle: 'triceps', sets: 2, share: 2 / 5, level: 2 });
  assert.deepEqual(ranges, levelRanges(5));
  assert.deepEqual(legendItems(ranges).map((i) => i.text), ['0', '1', '2–3', '4–5']);
  // No count the summary shows is a half.
  const mixed = session(at(2026, 11, 28), [entry('bench', sets(3)), entry('run', sets(1)), entry('c-curl', sets(3))]);
  const shown = muscleVolume(sessionSets([mixed], exerciseOf));
  assert.ok(shown.muscles.every((m) => Number.isInteger(m.sets)), 'whole sets only');
  assert.ok(shown.ranges.every((r) => r.min === null || (Number.isInteger(r.min) && Number.isInteger(r.max))));
});

test('no data: every muscle is untrained, with share and level 0', () => {
  for (const empty of [sessionSets([], exerciseOf), routineSets({ workouts: [] }, exerciseOf)]) {
    const { muscles, trained, untrained, ranges } = muscleVolume(empty);
    assert.deepEqual(trained, []);
    assert.equal(muscles.length, 17);
    assert.ok(muscles.every((m) => m.sets === 0 && m.share === 0 && m.level === 0));
    assert.deepEqual(untrained, [...MUSCLES]);
    assert.deepEqual(ranges, levelRanges(0));
  }
});

test('every muscle trained: nothing is untrained', () => {
  const all = muscleVolume(Object.fromEntries(MUSCLES.map((m) => [m, 2])));
  assert.deepEqual(all.untrained, []);
  assert.ok(all.muscles.every((m) => m.share === 1 && m.level === 3));
});

// ── Per day ─────────────────────────────────────────────────────────

test('sets per day: each on its local date, two sessions in a day together', () => {
  const list = [
    session(at(2026, 11, 21, 23, 59), [entry('bench', sets(5))]), // the day before the window
    session(at(2026, 11, 22, 0, 0), [entry('bench', sets(3))]),
    session(at(2026, 11, 25, 7), [entry('pushup', sets(1))]),
    session(at(2026, 11, 25, 23, 30), [entry('bench', sets(2))]),
    session(at(2026, 11, 28, 9), [entry('run', sets(1))]),
    session(at(2026, 11, 28, 10), [entry('bench', sets(4))], { finishedAt: null }),
  ];
  const { days, muscles } = dailySets(list, TODAY, exerciseOf);
  assert.deepEqual(days, lastDays(TODAY, 7));
  assert.deepEqual(muscles.map((m) => m.muscle), [...MUSCLES]);
  const of = (muscle) => muscles.find((m) => m.muscle === muscle);
  assert.deepEqual(of('chest'), { muscle: 'chest', days: [3, 0, 0, 3, 0, 0, 0], total: 6 });
  assert.deepEqual(of('triceps'), { muscle: 'triceps', days: [1.5, 0, 0, 1.5, 0, 0, 0], total: 3 });
  assert.deepEqual(of('shoulders'), { muscle: 'shoulders', days: [1.5, 0, 0, 1, 0, 0, 0], total: 2.5 });
  assert.deepEqual(of('calves'), { muscle: 'calves', days: [0, 0, 0, 0, 0, 0, 0.5], total: 0.5 });
  assert.deepEqual(of('neck'), { muscle: 'neck', days: [0, 0, 0, 0, 0, 0, 0], total: 0 });
});

test('each muscle\'s days add up to its week total, across a clock change too', () => {
  const ids = ['bench', 'pushup', 'plank', 'run', 'c-curl', 'gone'];
  for (const [y, m, d, today] of [[2026, 11, 28, TODAY], [2026, 11, 5, '2026-11-05'], [2026, 3, 10, '2026-03-10']]) {
    // Ten days of sessions at each end of the day, so some fall outside the window.
    const list = Array.from({ length: 10 }, (_, i) => [
      session(at(y, m, d - i, 0, 0), [entry(ids[i % ids.length], sets(1 + (i % 3)))]),
      session(at(y, m, d - i, 23, 59), [entry(ids[(i + 1) % ids.length], sets(1 + (i % 4)))]),
    ]).flat();
    const week = sessionSets(sessionsInRange(list, 'week', today), exerciseOf);
    const { muscles } = dailySets(list, today, exerciseOf);
    for (const { muscle, days, total } of muscles) {
      assert.equal(days.length, 7);
      assert.equal(days.reduce((a, b) => a + b, 0), total, `${today} ${muscle}`);
      assert.equal(total, week[muscle], `${today} ${muscle}`);
    }
    assert.ok(muscles.some((x) => x.total > 0));
  }
});

// ── Purity ──────────────────────────────────────────────────────────

test('nothing passed in is changed', () => {
  const list = [session(at(2026, 11, 28), [entry('bench', sets(3)), entry('run', sets(1))])];
  const routine = { workouts: [{ slots: [slot('bench', 3)] }] };
  const before = structuredClone({ list, routine });
  muscleVolume(sessionSets(sessionsInRange(list, 'month', TODAY), exerciseOf));
  muscleVolume(routineSets(routine, exerciseOf));
  dailySets(list, TODAY, exerciseOf);
  const weeklyCounts = Object.freeze(weeklySets(list, 'all', TODAY, exerciseOf));
  zoneCounts(zoneVolume(weeklyCounts, 'grow'));
  plannedWeeklySets(routine, exerciseOf);
  assert.deepEqual({ list, routine }, before);
});

// ── Last workout ────────────────────────────────────────────────────

const ROW = exercise('row', 'weighted', ['middle back'], ['biceps'], { force: 'pull' });
const PRESS = exercise('press', 'weighted', ['shoulders'], ['triceps'], { force: 'push' });
const HOLD = exercise('hold', 'timed', ['abdominals'], [], { force: 'static' });
const forceOf = lookup([
  { ...BENCH, force: 'push' }, { ...PUSHUP, force: 'push' }, ROW, PRESS, HOLD, { ...RUN, force: 'push' },
], [CURL]);

test('last workout: the finished session that started last, whatever order they come in', () => {
  const older = session(at(2026, 11, 26), [entry('row', sets(3))]);
  const newest = session(at(2026, 11, 27, 18), [entry('bench', sets(3))]);
  const result = lastWorkout([newest, older], forceOf);
  assert.equal(result.session, newest);
  assert.deepEqual(result.sets, counts({ chest: 3, shoulders: 1.5, triceps: 1.5 }));
  assert.equal(lastWorkout([older, newest], forceOf).session, newest);
});

test('last workout: cardio-only, skipped-only and unfinished sessions are passed over', () => {
  const lift = session(at(2026, 11, 25), [entry('press', sets(2))]);
  const list = [
    lift,
    session(at(2026, 11, 26), [entry('run', sets(1))]),
    session(at(2026, 11, 27), [entry('bench', [], { skipped: true }), entry('row', sets(2, false))]),
    session(at(2026, 11, 28), [entry('bench', sets(3))], { finishedAt: null }),
    null,
  ];
  assert.equal(lastWorkout(list, forceOf).session, lift);
});

test('last workout: its cardio adds no sets and no force', () => {
  const list = [session(at(2026, 11, 28), [entry('run', sets(1)), entry('row', sets(2))])];
  const { sets: result, forces } = lastWorkout(list, forceOf);
  assert.deepEqual(result, counts({ 'middle back': 2, biceps: 1 }));
  assert.deepEqual(forces, [{ force: 'pull', count: 1 }]);
});

test('last workout: forces count exercises, in push, pull, static order, zeros left out', () => {
  const list = [session(at(2026, 11, 28), [
    entry('hold', sets(1)), entry('row', sets(4)), entry('bench', sets(3)), entry('press', sets(2)),
    entry('pushup', sets(1, false)), // no done set
    entry('c-curl', sets(3)), // custom: no force
  ])];
  assert.deepEqual(FORCES, ['push', 'pull', 'static']);
  assert.deepEqual(lastWorkout(list, forceOf).forces, [
    { force: 'push', count: 2 }, { force: 'pull', count: 1 }, { force: 'static', count: 1 },
  ]);
});

test('last workout: an exercise this device doesn\'t know still counts as strength', () => {
  const unknown = session(at(2026, 11, 28), [entry('gone', sets(3))]);
  const result = lastWorkout([session(at(2026, 11, 27), [entry('bench', sets(1))]), unknown], forceOf);
  assert.equal(result.session, unknown);
  assert.deepEqual(result.sets, counts());
  assert.deepEqual(result.forces, []);
});

test('last workout: null with no sessions', () => {
  assert.equal(lastWorkout([], forceOf), null);
});

test('last workout label: name and day, forces, most sets, then the action', () => {
  const top = [{ muscle: 'chest', sets: 8 }, { muscle: 'triceps', sets: 5 }];
  assert.equal(
    lastWorkoutLabel({ name: 'Upper A', day: 'Yesterday', forces: [{ force: 'push', count: 2 }, { force: 'pull', count: 1 }], top }),
    'Upper A, yesterday. 2 push, 1 pull. Most sets: chest 8, triceps 5. Show sets');
  assert.equal(lastWorkoutLabel({ name: 'Workout', day: 'Nov 20', forces: [], top: [] }), 'Workout, nov 20. Show sets');
});

// ── Solo workouts (phase 15) ────────────────────────────────────────

test('active planned week: Solo workouts add nothing, even if stored active', () => {
  const lifts = routineOf('r1', true, 2, [slot('bench', 3)], []);
  const solo = { ...routineOf('rS', false, null, [slot('bench', 5)], [slot('plank', 4)]), solo: true };
  assert.deepEqual(activeWeek(lifts, solo), activeWeek(lifts));
  assert.deepEqual(activeWeek(lifts, { ...solo, active: true }), activeWeek(lifts));
  assert.deepEqual(activeWeek({ ...solo, active: true }), counts());
});
