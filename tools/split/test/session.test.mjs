import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeIds } from '../js/model.js';
import {
  startSession, startEmptySession, addExercise, removeExercise,
  addSet, removeSet, tickSet, untickSet, editSet, isValidEffort,
  blocksOf, setOrder, nextSet, finishSession, monthOf, setCounts, elapsedSeconds,
  setPosition, entryDone, targetShape, editSetValues, addRound, sessionSummary,
  skipSet, unskipSet, setsLeft, cardioTarget, logCardio, canLogAsDone, cardioActivities, previousDay,
  EFFORT_VALUES, effortScale, entryEffortScale, formatEffort, effortDefault, logSet, missingValue,
  moveEntry, canMoveEntry, supersetEntryWithNext, canSupersetEntryWithNext, ungroupEntry, changeSetType,
} from '../js/session.js';
import { endsRound, restAfterTick, restPhase } from '../js/timers.js';
import { setResult } from '../js/targets.js';
import { nextWorkout } from '../js/routine.js';
import { localDate } from '../js/retention.js';

// A fixed timezone with clock changes, as in calendar.test.mjs. In 2026 New
// York's clocks go forward on Mar 8 and back on Nov 1.
process.env.TZ = 'America/New_York';

// A predictable UUID source: 00000001-…, 00000002-…, …
function fixedIds() {
  let n = 0;
  return makeIds(() => {
    n += 1;
    return `${n.toString(16).padStart(8, '0')}-aaaa-4bbb-8ccc-dddddddddddd`;
  });
}

// Local-time timestamps, so dates don't shift with the machine's timezone.
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString();
const NOW = at(2026, 11, 22, 17, 30);
const LB = { units: 'lb' };

const squat = { id: 'Barbell_Squat', name: 'Squat', kind: 'weighted', equipment: 'barbell', region: 'lower' };
const chin = { id: 'Chin-Up', name: 'Chin-up', kind: 'bodyweight', equipment: 'bodyweight', region: 'upper' };
const dip = { id: 'Dips', name: 'Dip', kind: 'bodyweight', equipment: 'bodyweight', region: 'upper' };
const plank = { id: 'Plank', name: 'Plank', kind: 'timed', equipment: 'bodyweight', region: 'upper' };
const exercises = new Map([squat, chin, dip, plank].map((e) => [e.id, e]));

const routine = {
  id: 'r1', name: 'Upper/Lower', active: true, rule: 'repeat',
  workouts: [{
    id: 'w1', name: 'Upper A',
    slots: [
      { id: 'sl1', exerciseId: 'Barbell_Squat', group: null, sets: 3, reps: 5, startWeight: 95, startUnit: 'lb', increment: null, rule: null, rest: null },
      { id: 'sl2', exerciseId: 'Chin-Up', group: 'g-1', sets: 3, reps: 8, increment: null, rule: null, rest: null },
      { id: 'sl3', exerciseId: 'Dips', group: 'g-1', sets: 3, reps: 10, increment: null, rule: null, rest: null },
    ],
  }],
};
const workout = routine.workouts[0];

const start = (sessions = [], ids = fixedIds()) =>
  startSession({ ids, now: NOW, routine, workout, exercises, sessions, settings: LB });

// A logged set, as it sits in a finished session.
const logged = (values) => ({
  id: 'x', target: {}, weight: null, unit: 'lb', reps: null, seconds: null, distance: null,
  effort: null, done: true, doneAt: at(2026, 9, 26), ...values,
});
const pastSession = (id, routineId, date, entries) => ({
  id, routineId, workoutId: routineId ? 'w1' : null, name: '', startedAt: date, finishedAt: date, entries,
});

// ── Start ───────────────────────────────────────────────────────────

test('startSession: one entry per slot, groups kept, ids from the helper', () => {
  const s = start();
  assert.equal(s.name, 'Upper A');
  assert.equal(s.routineId, 'r1');
  assert.equal(s.workoutId, 'w1');
  assert.equal(s.startedAt, NOW);
  assert.equal(s.finishedAt, null);
  assert.deepEqual(s.entries.map((e) => e.exerciseId), ['Barbell_Squat', 'Chin-Up', 'Dips']);
  assert.deepEqual(s.entries.map((e) => e.group), [null, 'g-1', 'g-1']);
  for (const e of s.entries) assert.match(e.id, /^[0-9a-f]{8}$/);
  const allIds = [s.id, ...s.entries.flatMap((e) => [e.id, ...e.sets.map((x) => x.id)])];
  assert.equal(new Set(allIds).size, allIds.length);
});

test('startSession: sets are pre-filled from the target, with a snapshot, not done', () => {
  const [sq] = start().entries;
  assert.equal(sq.why, 'First time · your start weight');
  assert.equal(sq.sets.length, 3);
  for (const set of sq.sets) {
    assert.deepEqual(set.target, { weight: 95, reps: 5, seconds: null, distance: null, amrap: false });
    assert.equal(set.weight, 95);
    assert.equal(set.unit, 'lb');
    assert.equal(set.reps, 5);
    assert.equal(set.effort, null);
    assert.equal(set.done, false);
    assert.equal(set.doneAt, null);
  }
});

test('startSession: targets repeat this routine\'s last session', () => {
  const sessions = [
    pastSession('p1', 'r1', at(2026, 9, 26), [{ id: 'pe', exerciseId: 'Barbell_Squat', group: null, why: '', sets: [logged({ weight: 135, reps: 5 })] }]),
    pastSession('p2', 'r2', at(2026, 9, 28), [{ id: 'pf', exerciseId: 'Barbell_Squat', group: null, why: '', sets: [logged({ weight: 225, reps: 5 })] }]),
  ];
  const [sq] = start(sessions).entries;
  assert.equal(sq.why, 'Same as last time · Sep 26');
  assert.deepEqual(sq.sets.map((x) => [x.weight, x.target.weight]), [[135, 135], [135, 135], [135, 135]]);
});

test('startSession: an unknown exercise is an error', () => {
  const bad = { ...workout, slots: [{ ...workout.slots[0], exerciseId: 'Nope' }] };
  assert.throws(() => startSession({ ids: fixedIds(), now: NOW, routine, workout: bad, exercises, sessions: [], settings: LB }), /Unknown exercise/);
});

// ── Rules (SPEC §5) ─────────────────────────────────────────────────

// One squat workout under a rule, and a way to log it like the app does:
// start it, type each set's reps, tick every set, finish.
const ruleRoutine = (rule, slot = {}) => ({
  id: 'rg', name: 'GSLP', active: true, rule,
  workouts: [{
    id: 'wg', name: 'A',
    slots: [{ id: 'sg', exerciseId: 'Barbell_Squat', group: null, sets: 3, reps: 5, startWeight: 95, startUnit: 'lb', increment: null, rule: null, rest: null, ...slot }],
  }],
});
function logWorkout(r, sessions, date, reps, ids) {
  let s = startSession({ ids, now: date, routine: r, workout: r.workouts[0], exercises, sessions, settings: LB });
  const [entry] = s.entries;
  entry.sets.forEach((set, i) => {
    s = editSet(s, entry.id, set.id, { reps: reps[i] });
    s = tickSet(s, entry.id, set.id, date);
  });
  return finishSession(s, date);
}
const targets = (session) => session.entries[0].sets.map((x) => [x.weight, x.reps, x.target.amrap]);

test('startSession: a Greyskull routine across three sessions, with a miss → reset', () => {
  const ids = fixedIds();
  const gs = ruleRoutine('greyskull');
  const next = (sessions) => startSession({ ids, now: NOW, routine: gs, workout: gs.workouts[0], exercises, sessions, settings: LB });

  // First time: the start weight, the last set AMRAP.
  let s = next([]);
  assert.equal(s.entries[0].why, 'First time · your start weight');
  assert.deepEqual(targets(s), [[95, 5, false], [95, 5, false], [95, 5, true]]);

  const one = logWorkout(gs, [], at(2026, 9, 21), [5, 5, 8], ids);
  s = next([one]);
  assert.equal(s.entries[0].why, '+5 · AMRAP 8 on Sep 21');
  assert.deepEqual(targets(s), [[100, 5, false], [100, 5, false], [100, 5, true]]);

  const two = logWorkout(gs, [one], at(2026, 9, 23), [5, 5, 11], ids);
  s = next([one, two]);
  assert.equal(s.entries[0].why, '+10 · AMRAP 11 on Sep 23, double jump');
  assert.deepEqual(targets(s), [[110, 5, false], [110, 5, false], [110, 5, true]]);

  const three = logWorkout(gs, [one, two], at(2026, 9, 25), [5, 4, 6], ids);
  s = next([one, two, three]);
  assert.equal(s.entries[0].why, 'Reset −10% · missed set 2 on Sep 25');
  assert.deepEqual(targets(s), [[95, 5, false], [95, 5, false], [95, 5, true]]);
});

test('startSession: a Double slot gets per-set targets', () => {
  const ids = fixedIds();
  const r = ruleRoutine('linear', { rule: 'double', repMin: 8, repMax: 12 });
  const first = startSession({ ids, now: NOW, routine: r, workout: r.workouts[0], exercises, sessions: [], settings: LB });
  assert.deepEqual(first.entries[0].sets.map((x) => x.reps), [8, 8, 8]);

  const past = logWorkout(r, [], at(2026, 9, 26), [12, 10, 9], ids);
  const s = startSession({ ids, now: NOW, routine: r, workout: r.workouts[0], exercises, sessions: [past], settings: LB });
  assert.equal(s.entries[0].why, 'Same weight · got 12/10/9, all sets need 12');
  assert.deepEqual(s.entries[0].sets.map((x) => [x.weight, x.reps, x.target.reps]), [[95, 12, 12], [95, 11, 11], [95, 10, 10]]);
});

test('startSession: the routine rule, a slot override, and bodyweight always on Add reps', () => {
  const ids = fixedIds();
  const r = {
    ...routine,
    rule: 'linear',
    workouts: [{ ...workout, slots: [workout.slots[0], { ...workout.slots[1], group: null }] }],
  };
  const past = pastSession('p', 'r1', at(2026, 9, 26), [
    { id: 'pe', exerciseId: 'Barbell_Squat', group: null, why: '', sets: [1, 2, 3].map(() => logged({ weight: 135, reps: 5, target: { reps: 5 } })) },
    { id: 'pf', exerciseId: 'Chin-Up', group: null, why: '', sets: [1, 2, 3].map(() => logged({ reps: 8, target: { reps: 8 } })) },
  ]);
  const [sq, ch] = startSession({ ids, now: NOW, routine: r, workout: r.workouts[0], exercises, sessions: [past], settings: LB }).entries;
  assert.equal(sq.why, '+5 · hit 3×5 on Sep 26');
  assert.deepEqual(sq.sets.map((x) => x.weight), [140, 140, 140]);
  assert.equal(ch.why, '+1 · hit 3×8 on Sep 26');
  assert.deepEqual(ch.sets.map((x) => x.reps), [9, 9, 9]);

  const repeatSlot = { ...r, workouts: [{ ...r.workouts[0], slots: [{ ...workout.slots[0], rule: 'repeat' }] }] };
  const [same] = startSession({ ids, now: NOW, routine: repeatSlot, workout: repeatSlot.workouts[0], exercises, sessions: [past], settings: LB }).entries;
  assert.equal(same.why, 'Same as last time · Sep 26');
});

test('addExercise: the session\'s routine sets the rule; an empty session repeats', () => {
  const ids = fixedIds();
  const r = { ...routine, rule: 'linear' };
  const past = pastSession('p', 'r1', at(2026, 9, 26), [
    { id: 'pe', exerciseId: 'Barbell_Squat', group: null, why: '', sets: [1, 2].map(() => logged({ weight: 135, reps: 5, target: { reps: 5 } })) },
  ]);
  const inRoutine = addExercise(startSession({ ids, now: NOW, routine: r, workout: { ...workout, slots: [] }, exercises, sessions: [], settings: LB }), {
    ids, exercise: squat, routine: r, sessions: [past], settings: LB,
  });
  assert.equal(inRoutine.entries[0].why, '+5 · hit 2×5 on Sep 26');
  assert.deepEqual(inRoutine.entries[0].sets.map((x) => [x.weight, x.reps]), [[140, 5], [140, 5]]);

  // Another routine passed in, or none, leaves the rule at Repeat.
  const empty = addExercise(startEmptySession({ ids, now: NOW }), { ids, exercise: squat, routine: r, sessions: [past], settings: LB });
  assert.equal(empty.entries[0].why, 'Same as last time · Sep 26');
});

// ── Planned sets (SPEC §4) ──────────────────────────────────────────

test('startSession: each entry saves its slot\'s set count as planned', () => {
  const sets = [3, 4, 1];
  const w = { ...workout, slots: workout.slots.map((sl, i) => ({ ...sl, sets: sets[i] })) };
  const s = startSession({ ids: fixedIds(), now: NOW, routine, workout: w, exercises, sessions: [], settings: LB });
  assert.deepEqual(s.entries.map((e) => e.planned), [3, 4, 1]);
});

test('startSession: a slot with no sets saves no planned count', () => {
  const w = { ...workout, slots: [{ ...workout.slots[0], sets: 0 }] };
  const s = startSession({ ids: fixedIds(), now: NOW, routine, workout: w, exercises, sessions: [], settings: LB });
  assert.equal('planned' in s.entries[0], false);
});

test('planned: adding, removing and skipping sets leaves it alone, and Finish keeps it', () => {
  const ids = fixedIds();
  let s = start([], ids);
  const [sq, ch, dp] = s.entries;
  s = addSet(s, sq.id, { ids, unit: 'lb' });
  s = removeSet(s, ch.id, ch.sets[2].id);
  s = addRound(s, [ch.id, dp.id], { ids, unit: 'lb' });
  s = removeSet(s, dp.id, dp.sets[0].id);
  s = skipSet(s, sq.id, sq.sets[1].id);
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  assert.deepEqual(s.entries.map((e) => e.planned), [3, 3, 3]);
  const done = finishSession(s, NOW);
  assert.equal(done.entries[0].sets.length, 1);
  assert.deepEqual(done.entries.map((e) => e.planned), [3, 3, 3]);
});

test('planned: an exercise added mid-session doesn\'t have it', () => {
  const ids = fixedIds();
  const past = pastSession('p', 'r1', at(2026, 9, 26), [
    { id: 'pe', exerciseId: 'Barbell_Squat', group: null, why: '', planned: 3, sets: [logged({ weight: 135, reps: 5 })] },
  ]);
  const inRoutine = addExercise(start([], ids), { ids, exercise: squat, routine, sessions: [past], settings: LB });
  assert.equal('planned' in inRoutine.entries.at(-1), false);
  const empty = addExercise(startEmptySession({ ids, now: NOW }), { ids, exercise: squat, sessions: [past], settings: LB });
  assert.equal('planned' in empty.entries[0], false);
});

test('planned: a perfect 3 × 5, then a 4-set plan, goes up, not down', () => {
  for (const [rule, why] of [['linear', '+5 · hit 3×5 on Sep 26'], ['greyskull', '+5 · AMRAP 5 on Sep 26']]) {
    const ids = fixedIds();
    const past = logWorkout(ruleRoutine(rule), [], at(2026, 9, 26), [5, 5, 5], ids);
    const four = ruleRoutine(rule, { sets: 4 });
    const s = startSession({ ids, now: NOW, routine: four, workout: four.workouts[0], exercises, sessions: [past], settings: LB });
    assert.equal(s.entries[0].why, why);
    assert.deepEqual(s.entries[0].sets.map((x) => x.weight), [100, 100, 100, 100]);
    assert.equal(s.entries[0].planned, 4);
  }
});

test('startEmptySession: no routine, no workout, no entries', () => {
  const s = startEmptySession({ ids: fixedIds(), now: NOW, name: 'Run' });
  assert.deepEqual(s, { id: '00000001', routineId: null, workoutId: null, name: 'Run', startedAt: NOW, finishedAt: null, entries: [] });
});

// ── Exercises ───────────────────────────────────────────────────────

test('addExercise in an empty session: targets from the last time anywhere', () => {
  const ids = fixedIds();
  const sessions = [pastSession('p', 'r2', at(2026, 9, 26), [{ id: 'pe', exerciseId: 'Barbell_Squat', group: null, why: '', sets: [logged({ weight: 185, reps: 3 }), logged({ weight: 185, reps: 3 })] }])];
  const s = addExercise(startEmptySession({ ids, now: NOW }), { ids, exercise: squat, sessions, settings: LB });
  assert.equal(s.entries.length, 1);
  const [e] = s.entries;
  assert.equal(e.group, null);
  assert.equal(e.why, 'Same as last time · Sep 26');
  assert.deepEqual(e.sets.map((x) => [x.weight, x.reps]), [[185, 3], [185, 3]]);
});

test('addExercise in a routine session: only that routine\'s history', () => {
  const ids = fixedIds();
  const sessions = [pastSession('p', 'r2', at(2026, 9, 26), [{ id: 'pe', exerciseId: 'Plank', group: null, why: '', sets: [logged({ seconds: 60 })] }])];
  const s = addExercise(start([], ids), { ids, exercise: plank, sessions, settings: LB });
  const e = s.entries.at(-1);
  assert.equal(e.exerciseId, 'Plank');
  assert.equal(e.why, 'First time');
  assert.equal(e.sets.length, 1);
});

test('removeExercise: removes it; a superset left with one exercise is ungrouped', () => {
  const s = start();
  const [, chinEntry, dipEntry] = s.entries;
  const out = removeExercise(s, dipEntry.id);
  assert.deepEqual(out.entries.map((e) => e.exerciseId), ['Barbell_Squat', 'Chin-Up']);
  assert.equal(out.entries[1].id, chinEntry.id);
  assert.equal(out.entries[1].group, null);
  assert.equal(s.entries.length, 3, 'input untouched');
});

test('removeExercise: a superset of three keeps its group when one goes', () => {
  const ids = fixedIds();
  const tri = { ...workout, slots: [...workout.slots.slice(1), { ...workout.slots[0], id: 'sl4', group: 'g-1' }] };
  const s = startSession({ ids, now: NOW, routine, workout: tri, exercises, sessions: [], settings: LB });
  const out = removeExercise(s, s.entries[0].id);
  assert.deepEqual(out.entries.map((e) => e.group), ['g-1', 'g-1']);
});

test('removeExercise: an unknown entry is an error', () => {
  assert.throws(() => removeExercise(start(), 'nope'), /No exercise/);
});

// ── Order and supersets in a session (step 15.5) ────────────────────

// Exercise ids and groups in order, e.g. ['Barbell_Squat', 'Chin-Up:g-1'].
const order = (s) => s.entries.map((e) => (e.group ? `${e.exerciseId}:${e.group}` : e.exerciseId));
// The next set as "Chin-Up·2" (exercise and set number), or null.
const nextOf = (s) => {
  const next = nextSet(s);
  if (!next) return null;
  const entry = s.entries.find((e) => e.id === next.entryId);
  return `${entry.exerciseId}·${entry.sets.findIndex((x) => x.id === next.setId) + 1}`;
};
// An empty workout with these exercises added, in order, three sets each
// (an exercise added with no history starts with one).
const emptyWith = (list, ids = fixedIds()) => list.reduce((acc, exercise) => {
  let next = addExercise(acc, { ids, exercise, sessions: [], settings: LB });
  const entryId = next.entries.at(-1).id;
  while (next.entries.at(-1).sets.length < 3) next = addSet(next, entryId, { ids, unit: 'lb' });
  return next;
}, startEmptySession({ ids, now: NOW }));
const entryOf = (s, exerciseId) => s.entries.find((e) => e.exerciseId === exerciseId);
const logNth = (s, exerciseId, n) => {
  const e = entryOf(s, exerciseId);
  return logSet(s, e.id, e.sets[n - 1].id, NOW);
};

test('moveEntry: a lone exercise hops over a superset as a block', () => {
  const s = start();                                   // squat, [chin, dip]
  const squatId = s.entries[0].id;
  assert.deepEqual(order(moveEntry(s, squatId, 1)), ['Chin-Up:g-1', 'Dips:g-1', 'Barbell_Squat']);
  // At the superset's edge, the whole superset moves.
  assert.deepEqual(order(moveEntry(s, s.entries[1].id, -1)), ['Chin-Up:g-1', 'Dips:g-1', 'Barbell_Squat']);
  assert.deepEqual(order(s), ['Barbell_Squat', 'Chin-Up:g-1', 'Dips:g-1'], 'input untouched');
});

test('moveEntry: inside a superset, exercises swap within it', () => {
  const s = start();
  assert.deepEqual(order(moveEntry(s, s.entries[2].id, -1)), ['Barbell_Squat', 'Dips:g-1', 'Chin-Up:g-1']);
  assert.deepEqual(order(moveEntry(s, s.entries[1].id, 1)), ['Barbell_Squat', 'Dips:g-1', 'Chin-Up:g-1']);
});

test('moveEntry / canMoveEntry: nothing moves past the ends; an unknown id changes nothing', () => {
  const s = start();
  assert.equal(moveEntry(s, s.entries[0].id, -1), s);
  assert.equal(moveEntry(s, s.entries[2].id, 1), s);
  assert.equal(moveEntry(s, 'nope', 1), s);
  assert.equal(canMoveEntry(s, s.entries[0].id, -1), false);
  assert.equal(canMoveEntry(s, s.entries[0].id, 1), true);
  assert.equal(canMoveEntry(s, s.entries[1].id, -1), true, 'the superset moves above squat');
  assert.equal(canMoveEntry(s, s.entries[2].id, 1), false);
  assert.equal(canMoveEntry(s, 'nope', 1), false);
});

test('supersetEntryWithNext: two lone exercises get a new group from ids.group()', () => {
  const s = emptyWith([squat, plank, chin]);
  const out = supersetEntryWithNext(s, s.entries[0].id, { ids: fixedIds() });
  assert.deepEqual(order(out), ['Barbell_Squat:g-00000001', 'Plank:g-00000001', 'Chin-Up']);
  assert.deepEqual(order(s), ['Barbell_Squat', 'Plank', 'Chin-Up'], 'input untouched');
});

test('supersetEntryWithNext: a lone exercise joins the superset after it, and the other way round', () => {
  const s = start();                                   // squat, [chin, dip]
  assert.deepEqual(order(supersetEntryWithNext(s, s.entries[0].id, { ids: fixedIds() })),
    ['Barbell_Squat:g-1', 'Chin-Up:g-1', 'Dips:g-1']);
  const t = moveEntry(s, s.entries[0].id, 1);          // [chin, dip], squat
  assert.deepEqual(order(supersetEntryWithNext(t, t.entries[1].id, { ids: fixedIds() })),
    ['Chin-Up:g-1', 'Dips:g-1', 'Barbell_Squat:g-1']);
});

test('supersetEntryWithNext: two supersets merge, keeping the first group id', () => {
  const groups = fixedIds();
  let s = emptyWith([squat, plank, chin, dip]);
  s = supersetEntryWithNext(s, s.entries[0].id, { ids: groups });
  s = supersetEntryWithNext(s, s.entries[2].id, { ids: groups });
  assert.deepEqual(order(s), ['Barbell_Squat:g-00000001', 'Plank:g-00000001', 'Chin-Up:g-00000002', 'Dips:g-00000002']);
  s = supersetEntryWithNext(s, s.entries[1].id, { ids: groups });
  assert.deepEqual(order(s), ['Barbell_Squat:g-00000001', 'Plank:g-00000001', 'Chin-Up:g-00000001', 'Dips:g-00000001']);
});

test('canSupersetEntryWithNext: not for the last exercise, one already with the next, or an unknown id', () => {
  const s = start();
  assert.equal(canSupersetEntryWithNext(s, s.entries[0].id), true);
  assert.equal(canSupersetEntryWithNext(s, s.entries[1].id), false);
  assert.equal(canSupersetEntryWithNext(s, s.entries[2].id), false);
  assert.equal(canSupersetEntryWithNext(s, 'nope'), false);
  assert.equal(supersetEntryWithNext(s, s.entries[1].id, { ids: fixedIds() }), s);
});

test('ungroupEntry: every exercise in the superset stands alone; a lone one changes nothing', () => {
  const s = start();
  assert.deepEqual(order(ungroupEntry(s, s.entries[2].id)), ['Barbell_Squat', 'Chin-Up', 'Dips']);
  assert.equal(ungroupEntry(s, s.entries[0].id), s);
  assert.equal(ungroupEntry(s, 'nope'), s);
});

test('Order and supersets: an empty session changes nothing', () => {
  const s = startEmptySession({ ids: fixedIds(), now: NOW });
  assert.equal(moveEntry(s, 'nope', 1), s);
  assert.equal(canMoveEntry(s, 'nope', -1), false);
  assert.equal(supersetEntryWithNext(s, 'nope', { ids: fixedIds() }), s);
  assert.equal(canSupersetEntryWithNext(s, 'nope'), false);
  assert.equal(ungroupEntry(s, 'nope'), s);
});

test('Superset in an empty workout: logging alternates and rest starts only after A2', () => {
  let s = emptyWith([squat, plank]);
  s = supersetEntryWithNext(s, s.entries[0].id, { ids: fixedIds() });
  assert.equal(nextOf(s), 'Barbell_Squat·1');
  s = logNth(s, 'Barbell_Squat', 1);
  assert.equal(nextOf(s), 'Plank·1');
  assert.equal(endsRound(s, entryOf(s, 'Barbell_Squat').id, entryOf(s, 'Barbell_Squat').sets[0].id), false, 'A1 doesn\'t rest');
  s = logNth(s, 'Plank', 1);
  assert.equal(endsRound(s, entryOf(s, 'Plank').id, entryOf(s, 'Plank').sets[0].id), true, 'A2 ends the round');
  assert.equal(nextOf(s), 'Barbell_Squat·2');
});

test('Order and supersets with logged sets: they stay logged and nextSet follows the new rounds', () => {
  let s = emptyWith([squat, plank]);
  s = logNth(s, 'Barbell_Squat', 1);
  assert.equal(nextOf(s), 'Barbell_Squat·2');
  // Superset after a set: round 1 goes on to A2.
  s = supersetEntryWithNext(s, s.entries[0].id, { ids: fixedIds() });
  assert.equal(nextOf(s), 'Plank·1');
  assert.equal(entryOf(s, 'Barbell_Squat').sets[0].done, true);
  s = logNth(s, 'Plank', 1);
  s = logNth(s, 'Barbell_Squat', 2);
  assert.equal(nextOf(s), 'Plank·2');
  // Ungroup mid-round: carry on from the next set not logged, in the new order.
  const apart = ungroupEntry(s, s.entries[0].id);
  assert.equal(nextOf(apart), 'Barbell_Squat·3');
  assert.deepEqual(apart.entries.map((e) => e.sets.map((x) => Boolean(x.done))),
    [[true, true, false], [true, false, false]]);
  // Move plank first: its sets come first.
  assert.equal(nextOf(moveEntry(apart, entryOf(apart, 'Plank').id, -1)), 'Plank·2');
  // Inside the superset, swapping A1 and A2 changes which goes first in a round.
  assert.equal(nextOf(moveEntry(logNth(s, 'Plank', 2), entryOf(s, 'Plank').id, -1)), 'Plank·3');
});

test('Order and supersets: a running rest isn\'t cancelled', () => {
  let s = logNth(start(), 'Barbell_Squat', 1);
  const squatEntry = entryOf(s, 'Barbell_Squat');
  s = restAfterTick(s, squatEntry.id, squatEntry.sets[0].id, NOW, { settings: { defaultRest: 90 } });
  const later = new Date(Date.parse(NOW) + 30_000).toISOString();
  assert.ok(restPhase(s, later), 'resting');
  for (const out of [
    moveEntry(s, squatEntry.id, 1),
    supersetEntryWithNext(s, squatEntry.id, { ids: fixedIds() }),
    ungroupEntry(s, s.entries[1].id),
  ]) {
    assert.notEqual(out, s);
    assert.deepEqual(out.timers, s.timers);
    assert.deepEqual(restPhase(out, later), restPhase(s, later));
  }
});

test('Order and supersets: the plan in config is never changed; Finish keeps the groups', () => {
  const before = structuredClone(routine);
  let s = start();
  s = moveEntry(s, s.entries[0].id, 1);
  s = ungroupEntry(s, s.entries[0].id);
  s = supersetEntryWithNext(s, s.entries[1].id, { ids: fixedIds() });
  assert.deepEqual(routine, before);
  assert.deepEqual(order(s), ['Chin-Up', 'Dips:g-00000001', 'Barbell_Squat:g-00000001']);
  s = logNth(logNth(s, 'Dips', 1), 'Barbell_Squat', 1);
  const done = finishSession(s, NOW);
  assert.deepEqual(done.entries.map((e) => e.group), [null, 'g-00000001', 'g-00000001']);
  assert.deepEqual(blocksOf(done.entries).map((b) => b.length), [1, 2]);
});

// ── Sets ────────────────────────────────────────────────────────────

test('addSet: copies the last set\'s target and values, not done, new id', () => {
  const ids = fixedIds();
  let s = start([], ids);
  const e = s.entries[0];
  s = editSet(s, e.id, e.sets[2].id, { weight: 100, effort: { scale: 'rir', value: 2 } });
  s = tickSet(s, e.id, e.sets[2].id, NOW);
  s = addSet(s, e.id, { ids, unit: 'lb' });
  const sets = s.entries[0].sets;
  assert.equal(sets.length, 4);
  const added = sets[3];
  assert.notEqual(added.id, sets[2].id);
  assert.deepEqual(added.target, sets[2].target);
  assert.equal(added.weight, 100);
  assert.equal(added.reps, 5);
  assert.equal(added.unit, 'lb');
  assert.equal(added.effort, null);
  assert.equal(added.done, false);
});

test('addSet: an exercise with no sets gets a blank set in the given unit', () => {
  const ids = fixedIds();
  let s = start([], ids);
  const e = s.entries[0];
  for (const set of e.sets) s = removeSet(s, e.id, set.id);
  assert.equal(s.entries[0].sets.length, 0);
  s = addSet(s, e.id, { ids, unit: 'kg' });
  const [set] = s.entries[0].sets;
  assert.equal(set.unit, 'kg');
  assert.equal(set.weight, null);
  assert.equal(set.done, false);
});

test('removeSet: removes just that set; unknown ids are errors', () => {
  const s = start();
  const e = s.entries[0];
  const out = removeSet(s, e.id, e.sets[1].id);
  assert.deepEqual(out.entries[0].sets.map((x) => x.id), [e.sets[0].id, e.sets[2].id]);
  assert.throws(() => removeSet(s, e.id, 'nope'), /No set/);
  assert.throws(() => removeSet(s, 'nope', e.sets[0].id), /No exercise/);
});

test('tickSet / untickSet: done with the time given, and back', () => {
  const s = start();
  const e = s.entries[0];
  const ticked = tickSet(s, e.id, e.sets[0].id, NOW);
  assert.equal(ticked.entries[0].sets[0].done, true);
  assert.equal(ticked.entries[0].sets[0].doneAt, NOW);
  assert.equal(ticked.entries[0].sets[0].weight, 95, 'keeps the values shown');
  assert.equal(s.entries[0].sets[0].done, false, 'input untouched');
  const unticked = untickSet(ticked, e.id, e.sets[0].id);
  assert.equal(unticked.entries[0].sets[0].done, false);
  assert.equal(unticked.entries[0].sets[0].doneAt, null);
});

test('editSet: changes values before or after ticking; the target snapshot stays', () => {
  const s = start();
  const e = s.entries[0];
  let out = editSet(s, e.id, e.sets[0].id, { weight: 60, unit: 'kg', reps: 4 });
  out = tickSet(out, e.id, e.sets[0].id, NOW);
  out = editSet(out, e.id, e.sets[0].id, { reps: 3 });
  const set = out.entries[0].sets[0];
  assert.deepEqual([set.weight, set.unit, set.reps, set.done], [60, 'kg', 3, true]);
  assert.equal(set.target.weight, 95);
});

test('editSet: refuses other fields, unknown units and bad effort', () => {
  const s = start();
  const e = s.entries[0];
  const id = e.sets[0].id;
  assert.throws(() => editSet(s, e.id, id, { done: true }), /Can't edit "done"/);
  assert.throws(() => editSet(s, e.id, id, { target: {} }), /Can't edit "target"/);
  assert.throws(() => editSet(s, e.id, id, { unit: 'st' }), /Unknown unit/);
  assert.throws(() => editSet(s, e.id, id, { effort: { scale: 'rir', value: 6 } }), /valid effort/);
});

test('isValidEffort: null, RIR 0–5 whole, RPE 6–10 in halves', () => {
  for (const ok of [null, { scale: 'rir', value: 0 }, { scale: 'rir', value: 5 }, { scale: 'rpe', value: 6 }, { scale: 'rpe', value: 8.5 }, { scale: 'rpe', value: 10 }]) {
    assert.equal(isValidEffort(ok), true, JSON.stringify(ok));
  }
  for (const bad of [undefined, 3, {}, { scale: 'rir', value: -1 }, { scale: 'rir', value: 2.5 }, { scale: 'rir', value: 6 },
    { scale: 'rpe', value: 5.5 }, { scale: 'rpe', value: 7.25 }, { scale: 'rpe', value: 10.5 }, { scale: 'rpe' }, { scale: 'x', value: 1 }]) {
    assert.equal(isValidEffort(bad), false, JSON.stringify(bad));
  }
});

// ── Order ───────────────────────────────────────────────────────────

test('blocksOf: adjacent items with the same group form one block', () => {
  const items = [
    { id: 1, group: null }, { id: 2, group: 'g-a' }, { id: 3, group: 'g-a' },
    { id: 4, group: 'g-b' }, { id: 5, group: 'g-b' }, { id: 6, group: null }, { id: 7, group: null },
  ];
  assert.deepEqual(blocksOf(items).map((b) => b.map((x) => x.id)), [[1], [2, 3], [4, 5], [6], [7]]);
  assert.deepEqual(blocksOf([]), []);
});

// Readable order labels: "<exerciseId>·<set number>".
function labels(session) {
  const byId = new Map(session.entries.map((e) => [e.id, e]));
  return setOrder(session).map(({ entryId, setId }) => {
    const e = byId.get(entryId);
    return `${e.exerciseId}·${e.sets.findIndex((x) => x.id === setId) + 1}`;
  });
}

test('setOrder: plain exercises in order, supersets in rounds', () => {
  assert.deepEqual(labels(start()), [
    'Barbell_Squat·1', 'Barbell_Squat·2', 'Barbell_Squat·3',
    'Chin-Up·1', 'Dips·1', 'Chin-Up·2', 'Dips·2', 'Chin-Up·3', 'Dips·3',
  ]);
});

test('setOrder: an exercise with fewer sets drops out of later rounds', () => {
  const ids = fixedIds();
  let s = start([], ids);
  const chinEntry = s.entries[1];
  s = removeSet(s, chinEntry.id, chinEntry.sets[2].id);
  s = addSet(s, s.entries[2].id, { ids, unit: 'lb' });
  assert.deepEqual(labels(s).slice(3), ['Chin-Up·1', 'Dips·1', 'Chin-Up·2', 'Dips·2', 'Dips·3', 'Dips·4']);
});

test('nextSet: the first set not done, in round order; null when all are done', () => {
  let s = start();
  const [sq, ch, dp] = s.entries;
  assert.deepEqual(nextSet(s), { entryId: sq.id, setId: sq.sets[0].id });
  for (const set of sq.sets) s = tickSet(s, sq.id, set.id, NOW);
  assert.deepEqual(nextSet(s), { entryId: ch.id, setId: ch.sets[0].id });
  s = tickSet(s, ch.id, ch.sets[0].id, NOW);
  assert.deepEqual(nextSet(s), { entryId: dp.id, setId: dp.sets[0].id }, 'A2 round 1 after A1 round 1');
  s = tickSet(s, dp.id, dp.sets[0].id, NOW);
  assert.deepEqual(nextSet(s), { entryId: ch.id, setId: ch.sets[1].id }, 'then A1 round 2');
  for (const e of s.entries) for (const set of e.sets) s = tickSet(s, e.id, set.id, NOW);
  assert.equal(nextSet(s), null);
});

test('nextSet: sets ticked out of order are passed over, and unticking brings one back', () => {
  let s = start();
  const [sq] = s.entries;
  s = tickSet(s, sq.id, sq.sets[1].id, NOW);
  assert.equal(nextSet(s).setId, sq.sets[0].id);
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  assert.equal(nextSet(s).setId, sq.sets[2].id);
  s = untickSet(s, sq.id, sq.sets[0].id);
  assert.equal(nextSet(s).setId, sq.sets[0].id);
});

// ── Skipped sets (step 1.12b) ───────────────────────────────────────

test('skipSet / unskipSet: skipped and back, with no skipped key left over', () => {
  const s = start();
  const [sq] = s.entries;
  const skipped = skipSet(s, sq.id, sq.sets[1].id);
  assert.equal(skipped.entries[0].sets[1].skipped, true);
  assert.equal(skipped.entries[0].sets[1].done, false);
  assert.equal(s.entries[0].sets[1].skipped, undefined, 'input untouched');
  const back = unskipSet(skipped, sq.id, sq.sets[1].id);
  assert.equal(Object.hasOwn(back.entries[0].sets[1], 'skipped'), false);
  assert.deepEqual(back.entries[0].sets[1], s.entries[0].sets[1]);
  assert.throws(() => skipSet(s, sq.id, 'nope'), /No set/);
  assert.throws(() => unskipSet(s, 'nope', sq.sets[0].id), /No exercise/);
});

test('skipSet on a done set clears done and doneAt; ticking a skipped set unskips it', () => {
  let s = start();
  const [sq] = s.entries;
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  s = skipSet(s, sq.id, sq.sets[0].id);
  const set = s.entries[0].sets[0];
  assert.equal(set.skipped, true);
  assert.equal(set.done, false);
  assert.equal(set.doneAt, null);
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  assert.equal(s.entries[0].sets[0].done, true);
  assert.equal(Object.hasOwn(s.entries[0].sets[0], 'skipped'), false, 'never both');
});

test('nextSet: skipped sets are passed over, in rounds too; unskipping brings one back', () => {
  let s = start();
  const [sq, ch, dp] = s.entries;
  s = skipSet(s, sq.id, sq.sets[0].id);
  assert.equal(nextSet(s).setId, sq.sets[1].id);
  s = tickSet(s, sq.id, sq.sets[1].id, NOW);
  s = skipSet(s, sq.id, sq.sets[2].id);
  assert.equal(nextSet(s).setId, ch.sets[0].id, 'past a skipped last set to the next exercise');
  s = skipSet(s, ch.id, ch.sets[0].id);
  assert.equal(nextSet(s).setId, dp.sets[0].id, 'A2 round 1 after a skipped A1 round 1');
  s = unskipSet(s, sq.id, sq.sets[0].id);
  assert.equal(nextSet(s).setId, sq.sets[0].id);
});

test('nextSet: null when every set is done or skipped', () => {
  let s = start();
  s.entries.forEach((e, i) => e.sets.forEach((set) => {
    s = i === 0 ? tickSet(s, e.id, set.id, NOW) : skipSet(s, e.id, set.id);
  }));
  assert.equal(nextSet(s), null);
});

test('setsLeft: sets neither done nor skipped', () => {
  let s = start();
  assert.equal(setsLeft(s), 9);
  const [sq, ch] = s.entries;
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  s = skipSet(s, sq.id, sq.sets[1].id);
  s = skipSet(s, ch.id, ch.sets[0].id);
  assert.equal(setsLeft(s), 6);
  assert.deepEqual(setCounts(s), { done: 1, total: 9 }, 'skipped sets stay in the total, not in done');
  for (const e of s.entries) for (const set of e.sets) if (!set.done) s = skipSet(s, e.id, set.id);
  assert.equal(setsLeft(s), 0, 'nothing left: Finish doesn\'t ask');
  assert.equal(setsLeft(startEmptySession({ ids: fixedIds(), now: NOW })), 0);
});

test('entryDone: true once every set is done or skipped', () => {
  let s = start();
  const [sq] = s.entries;
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  s = skipSet(s, sq.id, sq.sets[1].id);
  assert.equal(entryDone(s.entries[0]), false);
  s = skipSet(s, sq.id, sq.sets[2].id);
  assert.equal(entryDone(s.entries[0]), true);
});

test('finishSession: drops skipped sets; no saved set has skipped', () => {
  let s = start();
  const [sq, ch] = s.entries;
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  s = skipSet(s, sq.id, sq.sets[1].id);
  s = tickSet(s, sq.id, sq.sets[2].id, NOW);
  for (const set of ch.sets) s = skipSet(s, ch.id, set.id);
  const out = finishSession(s, NOW);
  assert.deepEqual(out.entries[0].sets.map((x) => x.id), [sq.sets[0].id, sq.sets[2].id]);
  assert.equal(out.entries[1].skipped, true, 'an exercise with every set skipped is a skipped entry');
  assert.deepEqual(out.entries[1].sets, []);
  const saved = out.entries.flatMap((e) => e.sets);
  assert.ok(saved.every((x) => !Object.hasOwn(x, 'skipped')));
});

test('sessionSummary: skipped sets still count as not done', () => {
  let s = start();
  const [sq] = s.entries;
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  s = skipSet(s, sq.id, sq.sets[1].id);
  const out = sessionSummary(s, NOW, exercises);
  assert.equal(out.done, 1);
  assert.equal(out.planned, 9);
  assert.equal(out.notDone, 8);
});

test('nextSet: null for an empty session', () => {
  assert.equal(nextSet(startEmptySession({ ids: fixedIds(), now: NOW })), null);
});

// ── Finish ──────────────────────────────────────────────────────────

test('finishSession: drops unticked sets, marks empty entries skipped, sets finishedAt', () => {
  let s = start();
  const [sq, ch] = s.entries;
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  s = tickSet(s, sq.id, sq.sets[2].id, NOW);
  s = tickSet(s, ch.id, ch.sets[0].id, NOW);
  const end = at(2026, 11, 22, 18, 25);
  const out = finishSession(s, end);
  assert.equal(out.finishedAt, end);
  assert.deepEqual(out.entries[0].sets.map((x) => x.id), [sq.sets[0].id, sq.sets[2].id]);
  assert.equal(out.entries[0].skipped, undefined);
  assert.equal(out.entries[1].sets.length, 1);
  assert.equal(out.entries[2].skipped, true);
  assert.deepEqual(out.entries[2].sets, []);
  assert.equal(out.entries[2].why, s.entries[2].why, 'keeps the rest of the entry');
  assert.equal(s.finishedAt, null, 'input untouched');
  assert.equal(s.entries[0].sets.length, 3, 'input untouched');
});

test('finishSession: a session with nothing done keeps every entry, all skipped', () => {
  const out = finishSession(start(), NOW);
  assert.equal(out.entries.length, 3);
  assert.ok(out.entries.every((e) => e.skipped && e.sets.length === 0));
});

test('finishSession: drops timers (active session only, SPEC §9)', () => {
  let s = start();
  const [sq] = s.entries;
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  s = { ...s, timers: { restStartedAt: NOW, restEndsAt: at(2026, 11, 22, 18, 2), workStartedAt: NOW, workSetId: 'x' } };
  const out = finishSession(s, at(2026, 11, 22, 18, 25));
  assert.equal('timers' in out, false);
  assert.ok(s.timers, 'input untouched');
  assert.equal('timers' in finishSession(start(), NOW), false, 'a session that never had timers');
});

test('monthOf: the local month of the start time', () => {
  assert.equal(monthOf({ startedAt: at(2026, 11, 22) }), '2026-11');
  assert.equal(monthOf({ startedAt: at(2026, 1, 1, 0, 0) }), '2026-01');
  assert.equal(monthOf({ startedAt: at(2026, 9, 30, 23, 59) }), '2026-09');
  assert.equal(monthOf({ startedAt: at(2026, 12, 31, 23, 59) }), '2026-12');
});

// ── Train's banner ──────────────────────────────────────────────────

test('setCounts: done sets over every planned set', () => {
  let s = start();
  assert.deepEqual(setCounts(s), { done: 0, total: 9 });
  const [e] = s.entries;
  s = tickSet(s, e.id, e.sets[0].id, NOW);
  s = tickSet(s, e.id, e.sets[1].id, NOW);
  assert.deepEqual(setCounts(s), { done: 2, total: 9 });
  assert.deepEqual(setCounts(startEmptySession({ ids: fixedIds(), now: NOW })), { done: 0, total: 0 });
});

test('elapsedSeconds: whole seconds since the start, never negative', () => {
  const s = start();
  assert.equal(elapsedSeconds(s, NOW), 0);
  assert.equal(elapsedSeconds(s, new Date(Date.parse(NOW) + 38 * 60_000 + 12_900).toISOString()), 2292);
  assert.equal(elapsedSeconds(s, at(2026, 11, 22, 17, 0)), 0);
});

// ── Position, results and the summary (step 1.12) ───────────────────

test('setPosition: set number and count; supersets also give their rounds', () => {
  const ids = fixedIds();
  let s = start([], ids);
  const [sq, ch, dp] = s.entries;
  assert.deepEqual(setPosition(s, sq.id, sq.sets[2].id), { number: 3, of: 3, superset: false, rounds: 3 });
  assert.deepEqual(setPosition(s, ch.id, ch.sets[1].id), { number: 2, of: 3, superset: true, rounds: 3 });
  s = addSet(s, dp.id, { ids, unit: 'lb' });
  assert.deepEqual(setPosition(s, ch.id, ch.sets[0].id), { number: 1, of: 3, superset: true, rounds: 4 },
    'rounds follow the longest exercise in the superset');
  assert.throws(() => setPosition(s, sq.id, 'nope'), /No set/);
});

test('entryDone: every set done; an exercise with no sets is not', () => {
  let s = start();
  const [sq] = s.entries;
  assert.equal(entryDone(sq), false);
  for (const set of sq.sets.slice(0, 2)) s = tickSet(s, sq.id, set.id, NOW);
  assert.equal(entryDone(s.entries[0]), false);
  s = tickSet(s, sq.id, sq.sets[2].id, NOW);
  assert.equal(entryDone(s.entries[0]), true);
  assert.equal(entryDone({ sets: [] }), false);
});

test('targetShape: set count, the first target weight, each set\'s target reps', () => {
  const [sq] = start().entries;
  assert.deepEqual(targetShape(sq), { sets: 3, weight: 95, seconds: null, distance: null, reps: [5, 5, 5], effort: null, repRange: null });
  const mixed = { sets: [{ target: { weight: 100, reps: 5 } }, { target: { weight: 95, reps: 4 } }] };
  assert.deepEqual(targetShape(mixed), { sets: 2, weight: 100, seconds: null, distance: null, reps: [5, 4], effort: null, repRange: null });
  assert.deepEqual(targetShape({ sets: [] }), { sets: 0, weight: null, seconds: null, distance: null, reps: [], effort: null, repRange: null });
});

test('targetShape: the target, not values edited in the session', () => {
  let s = start();
  const [sq] = s.entries;
  s = editSet(s, sq.id, sq.sets[0].id, { weight: 105, reps: 3 });
  assert.deepEqual(targetShape(s.entries[0]), { sets: 3, weight: 95, seconds: null, distance: null, reps: [5, 5, 5], effort: null, repRange: null });
});

test('editSetValues: one set only without later', () => {
  let s = start();
  const [sq] = s.entries;
  s = editSetValues(s, sq.id, sq.sets[0].id, { weight: 100, unit: 'lb', reps: 4 });
  assert.deepEqual(s.entries[0].sets.map((x) => [x.weight, x.reps]), [[100, 4], [95, 5], [95, 5]]);
});

test('editSetValues with later: the weight goes to later sets not done; reps stay put', () => {
  let s = start();
  const [sq] = s.entries;
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  s = tickSet(s, sq.id, sq.sets[2].id, NOW);
  s = editSetValues(s, sq.id, sq.sets[1].id, { weight: 100, unit: 'kg', reps: 3 }, { later: true });
  const after = s.entries[0].sets;
  assert.deepEqual(after.map((x) => [x.weight, x.unit, x.reps]), [
    [95, 'lb', 5], // earlier: untouched
    [100, 'kg', 3], // this set
    [95, 'lb', 5], // later but already done: untouched
  ]);
  s = untickSet(s, sq.id, sq.sets[2].id);
  s = editSetValues(s, sq.id, sq.sets[0].id, { weight: 110 }, { later: true });
  assert.deepEqual(s.entries[0].sets.map((x) => [x.weight, x.unit]), [[110, 'lb'], [110, 'kg'], [110, 'lb']],
    'without a unit change, each later set keeps its unit');
});

test('editSetValues with later: a reps-only change touches one set', () => {
  let s = start();
  const [sq] = s.entries;
  s = editSetValues(s, sq.id, sq.sets[0].id, { reps: 3 }, { later: true });
  assert.deepEqual(s.entries[0].sets.map((x) => x.reps), [3, 5, 5]);
});

// Step 15.6: every kind with a weight, and what never carries.
const changeSetTypeFor = (s, entryId, setId, ids) =>
  changeSetType(s, entryId, setId, 'drop', { ids, kind: 'weighted', sessions: [] });
const weights = (s, i = 0) => s.entries[i].sets.map((x) => [x.weight, x.unit]);

test('editSetValues with later: bodyweight added weight carries, and so does clearing it to BW', () => {
  let s = emptyWith([chin]);
  const [e] = s.entries;
  s = editSetValues(s, e.id, e.sets[0].id, { weight: 20, unit: 'lb' }, { later: true });
  assert.deepEqual(weights(s), [[20, 'lb'], [20, 'lb'], [20, 'lb']]);
  s = editSetValues(s, e.id, e.sets[1].id, { weight: null, unit: 'lb' }, { later: true });
  assert.deepEqual(weights(s), [[20, 'lb'], [null, 'lb'], [null, 'lb']], 'blank added weight carries');
});

test('editSetValues with later: a timed set\'s weight carries; its time doesn\'t', () => {
  let s = emptyWith([plank]);
  const [e] = s.entries;
  s = editSetValues(s, e.id, e.sets[0].id, { weight: 25, unit: 'lb', seconds: 50 }, { later: true });
  assert.deepEqual(weights(s), [[25, 'lb'], [25, 'lb'], [25, 'lb']]);
  assert.deepEqual(s.entries[0].sets.map((x) => x.seconds), [50, null, null]);
});

test('editSetValues with later: a skipped later set takes the weight and stays skipped', () => {
  let s = start();
  const [sq] = s.entries;
  s = skipSet(s, sq.id, sq.sets[2].id);
  s = editSetValues(s, sq.id, sq.sets[0].id, { weight: 100, unit: 'lb' }, { later: true });
  assert.deepEqual(weights(s), [[100, 'lb'], [100, 'lb'], [100, 'lb']]);
  assert.equal(s.entries[0].sets[2].skipped, true);
});

test('editSetValues with later: later drop sets\' drops keep their gaps; reps stay put', () => {
  const ids = fixedIds();
  let s = start([], ids);
  const [sq] = s.entries;
  for (const set of sq.sets.slice(1)) s = changeSetTypeFor(s, sq.id, set.id, ids);
  assert.deepEqual(s.entries[0].sets[1].parts.map((p) => p.weight), [75, 60]);
  s = editSetValues(s, sq.id, sq.sets[0].id, { weight: 115, unit: 'lb', reps: 3 }, { later: true });
  for (const set of s.entries[0].sets.slice(1)) {
    assert.deepEqual([set.weight, set.reps, set.parts.map((p) => p.weight)], [115, 5, [95, 80]]);
  }
  // A typed set edited itself carries only its main weight to the sets after it.
  s = editSetValues(s, sq.id, sq.sets[1].id, { weight: 95, unit: 'lb' }, { later: true });
  assert.deepEqual(s.entries[0].sets.map((x) => [x.weight, x.parts?.map((p) => p.weight) ?? null]),
    [[115, null], [95, [75, 60]], [95, [75, 60]]]);
});

test('editSetValues with later: cardio has no weight, and its time and distance don\'t carry', () => {
  let s = emptyWith([run]);
  const [e] = s.entries;
  s = editSetValues(s, e.id, e.sets[0].id, { seconds: 1500, distance: 5, unit: 'kg' }, { later: true });
  assert.deepEqual(s.entries[0].sets.map((x) => [x.seconds, x.distance]), [[1500, 5], [null, null], [null, null]]);
});

test('addRound: one set on each exercise of the superset, others untouched', () => {
  const ids = fixedIds();
  let s = start([], ids);
  const [sq, ch, dp] = s.entries;
  s = addRound(s, [ch.id, dp.id], { ids, unit: 'lb' });
  assert.deepEqual(s.entries.map((e) => e.sets.length), [3, 4, 4]);
  assert.deepEqual(s.entries[1].sets[3].target, ch.sets[2].target);
  assert.equal(s.entries[0], sq, 'the exercise outside the superset is the same object');
});

test('sessionSummary: duration, done over planned, missed and not done', () => {
  let s = start();
  const [sq, ch] = s.entries;
  s = tickSet(s, sq.id, sq.sets[0].id, NOW);
  s = editSet(s, sq.id, sq.sets[1].id, { reps: 4 });
  s = tickSet(s, sq.id, sq.sets[1].id, NOW);
  s = tickSet(s, ch.id, ch.sets[0].id, NOW);
  const later = new Date(Date.parse(NOW) + (52 * 60 + 10) * 1000).toISOString();
  assert.deepEqual(sessionSummary(s, later, exercises), {
    seconds: 52 * 60 + 10, done: 3, planned: 9, missed: 1, notDone: 6,
  });
});

test('sessionSummary: an empty session', () => {
  const s = startEmptySession({ ids: fixedIds(), now: NOW });
  assert.deepEqual(sessionSummary(s, NOW, exercises), { seconds: 0, done: 0, planned: 0, missed: 0, notDone: 0 });
});

// ── Effort, timed and cardio (step 1.13) ────────────────────────────

const run = { id: 'Running', name: 'Run', kind: 'cardio', equipment: null, region: 'lower', cardioShow: 'pace' };

test('EFFORT_VALUES: RIR 0–5 and RPE 6–10 in halves, all valid', () => {
  assert.deepEqual(EFFORT_VALUES.rir, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(EFFORT_VALUES.rpe, [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]);
  for (const scale of ['rir', 'rpe']) {
    for (const value of EFFORT_VALUES[scale]) assert.ok(isValidEffort({ scale, value }));
  }
});

test('effortScale: the setting for every kind but cardio; null when off', () => {
  assert.equal(effortScale('rir', 'weighted'), 'rir');
  assert.equal(effortScale('rpe', 'bodyweight'), 'rpe');
  assert.equal(effortScale('rpe', 'timed'), 'rpe');
  assert.equal(effortScale('rir', 'cardio'), null);
  assert.equal(effortScale('off', 'weighted'), null);
  assert.equal(effortScale(undefined, 'weighted'), null);
});

test('formatEffort: RIR 5 is "5+", halves keep their decimal, none is blank', () => {
  assert.equal(formatEffort({ scale: 'rir', value: 5 }), '5+');
  assert.equal(formatEffort({ scale: 'rir', value: 0 }), '0');
  assert.equal(formatEffort({ scale: 'rpe', value: 8.5 }), '8.5');
  assert.equal(formatEffort({ scale: 'rpe', value: 10 }), '10');
  assert.equal(formatEffort(null), '');
});

test('logSet: ticks with the effort given, or keeps the set\'s own', () => {
  let s = start();
  const e = s.entries[0];
  const [a, b, c] = e.sets.map((x) => x.id);
  s = logSet(s, e.id, a, NOW, { effort: { scale: 'rir', value: 2 } });
  assert.deepEqual(s.entries[0].sets[0].effort, { scale: 'rir', value: 2 });
  assert.equal(s.entries[0].sets[0].done, true);
  assert.equal(s.entries[0].sets[0].doneAt, NOW);

  s = editSet(s, e.id, b, { effort: { scale: 'rpe', value: 8 } });
  s = logSet(s, e.id, b, NOW);
  assert.deepEqual(s.entries[0].sets[1].effort, { scale: 'rpe', value: 8 });

  s = editSet(s, e.id, c, { effort: { scale: 'rir', value: 1 } });
  s = logSet(s, e.id, c, NOW, { effort: null });
  assert.equal(s.entries[0].sets[2].effort, null);
  assert.equal(s.entries[0].sets[2].done, true);
  assert.throws(() => logSet(s, e.id, a, NOW, { effort: { scale: 'rir', value: 9 } }), /valid effort/);
});

test('effortDefault: the last effort in this scale for the exercise, this session first', () => {
  let s = start();
  const e = s.entries[0];
  const [a, b, c] = e.sets.map((x) => x.id);
  assert.equal(effortDefault(s, e.id, b, 'rir'), null);
  s = logSet(s, e.id, a, at(2026, 11, 22, 17, 31), { effort: { scale: 'rir', value: 3 } });
  s = logSet(s, e.id, c, at(2026, 11, 22, 17, 33), { effort: { scale: 'rir', value: 1 } });
  s = logSet(s, e.id, b, at(2026, 11, 22, 17, 32), { effort: { scale: 'rir', value: 2 } });
  // By time logged, not by row: set 3 went in last.
  assert.deepEqual(effortDefault(s, e.id, b, 'rir'), { scale: 'rir', value: 1 });
  // Another scale doesn't carry over.
  assert.equal(effortDefault(s, e.id, b, 'rpe'), null);
  assert.equal(effortDefault(s, e.id, b, 'off'), null);
});

test('effortDefault: falls back to history from any routine, newest first, same scale only', () => {
  const older = pastSession('p1', 'r1', at(2026, 9, 20), [
    { id: 'pe1', exerciseId: 'Barbell_Squat', group: null, why: '', sets: [logged({ weight: 95, reps: 5, effort: { scale: 'rpe', value: 7.5 } })] },
  ]);
  const newer = pastSession('p2', 'other-routine', at(2026, 9, 26), [
    { id: 'pe2', exerciseId: 'Barbell_Squat', group: null, why: '', sets: [
      logged({ weight: 95, reps: 5, effort: { scale: 'rpe', value: 8 }, doneAt: at(2026, 9, 26, 12, 1) }),
      logged({ weight: 95, reps: 5, effort: { scale: 'rpe', value: 9 }, doneAt: at(2026, 9, 26, 12, 5) }),
      logged({ weight: 95, reps: 5, effort: { scale: 'rir', value: 1 }, doneAt: at(2026, 9, 26, 12, 9) }),
    ] },
  ]);
  const s = start([older, newer]);
  const e = s.entries[0];
  assert.deepEqual(effortDefault(s, e.id, e.sets[0].id, 'rpe', [older, newer]), { scale: 'rpe', value: 9 });
  assert.deepEqual(effortDefault(s, e.id, e.sets[0].id, 'rir', [older, newer]), { scale: 'rir', value: 1 });
  // Another exercise has none.
  const other = s.entries[1];
  assert.equal(effortDefault(s, other.id, other.sets[0].id, 'rpe', [older, newer]), null);
});

// ── Effort targets (SPEC §5) ────────────────────────────────────────

const RPE9 = { scale: 'rpe', value: 9 };
const effortRoutine = (slot = {}) => ruleRoutine('effort', { effortTarget: RPE9, ...slot });
const startOn = (r, sessions = [], settings = LB, ids = fixedIds()) =>
  startSession({ ids, now: NOW, routine: r, workout: r.workouts[0], exercises, sessions, settings });

test('startSession, Effort target: weight and reps pre-fill, and only effort is a target', () => {
  const ids = fixedIds();
  const [first] = startOn(effortRoutine(), [], LB, ids).entries;
  assert.equal(first.why, 'First time · your start weight');
  assert.equal(first.planned, 3);
  for (const set of first.sets) {
    assert.deepEqual(set.target, { weight: null, reps: null, seconds: null, distance: null, amrap: false, effort: RPE9 });
    assert.deepEqual([set.weight, set.unit, set.reps, set.seconds, set.distance], [95, 'lb', 5, null, null]);
    assert.equal(set.effort, null, 'nothing is logged until the set is');
  }

  const past = logWorkout(effortRoutine(), [], at(2026, 9, 26), [5, 4, 1], ids);
  const [next] = startOn(effortRoutine(), [past], LB, ids).entries;
  assert.equal(next.why, 'Last time 95×1 · Sep 26');
  assert.deepEqual(next.sets.map((s) => [s.weight, s.reps, s.target.weight, s.target.reps]),
    [[95, 5, null, null], [95, 4, null, null], [95, 1, null, null]]);
});

test('Effort target: low reps and any effort count as done, never missed', () => {
  let s = startOn(effortRoutine());
  const [e] = s.entries;
  s = editSet(s, e.id, e.sets[0].id, { reps: 1, effort: { scale: 'rpe', value: 10 } });
  for (const set of e.sets) s = tickSet(s, e.id, set.id, NOW);
  const { done, missed } = sessionSummary(s, NOW, exercises);
  assert.deepEqual({ done, missed }, { done: 3, missed: 0 });
});

test('Effort target: an added set copies it; Finish and a unit change keep it', () => {
  const ids = fixedIds();
  let s = startOn(effortRoutine(), [], LB, ids);
  const [e] = s.entries;
  s = addSet(s, e.id, { ids, unit: 'lb' });
  const added = s.entries[0].sets.at(-1);
  assert.deepEqual(added.target.effort, RPE9);
  assert.deepEqual([added.weight, added.reps], [95, 5]);
  s = finishSession(tickSet(s, e.id, added.id, at(2026, 9, 26)), at(2026, 9, 26));
  assert.deepEqual(s.entries[0].sets.map((x) => x.target.effort), [RPE9]);

  const past = { ...s, startedAt: at(2026, 9, 26) };
  const [kg] = startOn(effortRoutine(), [past], { units: 'kg' }, ids).entries;
  assert.equal(kg.why, 'Last time 43×5 · Sep 26');   // 43.09 kg
  assert.deepEqual([kg.sets[0].weight, kg.sets[0].unit], [43, 'kg']);
});

test('Effort target: one workout can mix RPE, RIR, a default and Linear', () => {
  const base = effortRoutine().workouts[0].slots[0];
  const r = {
    ...ruleRoutine('linear'),
    workouts: [{ id: 'wg', name: 'A', slots: [
      { ...base, id: 'a', rule: 'effort' },
      { ...base, id: 'b', exerciseId: 'Chin-Up', rule: 'effort', effortTarget: { scale: 'rir', value: 1 } },
      { ...base, id: 'c', exerciseId: 'Dips', rule: 'effort', effortTarget: undefined },
      { ...base, id: 'd', exerciseId: 'Barbell_Squat', effortTarget: undefined },
      { ...base, id: 'e', exerciseId: 'Plank', rule: 'effort', seconds: 45 },
    ] }],
  };
  const { entries } = startOn(r, [], { units: 'lb', effort: 'rir' });
  assert.deepEqual(entries.map((e) => e.sets[0].target.effort ?? null),
    [RPE9, { scale: 'rir', value: 1 }, { scale: 'rir', value: 2 }, null, null]);
  assert.deepEqual(entries.map((e) => e.sets[0].target.reps), [null, null, null, 5, null]);
  assert.equal(entries[4].sets[0].target.seconds, 45, 'a hold falls back to Repeat');
});

test('addExercise under an Effort target routine: the default target, no plan', () => {
  const ids = fixedIds();
  const r = effortRoutine();
  for (const [effort, expected] of [['off', { scale: 'rpe', value: 8 }], ['rpe', { scale: 'rpe', value: 8 }], ['rir', { scale: 'rir', value: 2 }]]) {
    for (const exercise of [squat, chin]) {
      const settings = { units: 'lb', effort };
      const s = addExercise(startOn(r, [], settings, ids), { ids, exercise, routine: r, sessions: [], settings });
      const added = s.entries.at(-1);
      assert.deepEqual(added.sets.map((x) => x.target.effort), [expected], `${exercise.kind}, ${effort}`);
      assert.equal('planned' in added, false);
    }
  }
});

test('An empty session repeats a set logged with an effort target, without the effort', () => {
  const ids = fixedIds();
  const past = logWorkout(effortRoutine(), [], at(2026, 9, 26), [5, 4, 3], ids);
  const s = addExercise(startEmptySession({ ids, now: NOW }), { ids, exercise: squat, sessions: [past], settings: LB });
  assert.equal(s.entries[0].why, 'Same as last time · Sep 26');
  assert.deepEqual(s.entries[0].sets.map((x) => [x.target.weight, x.target.reps]), [[95, 5], [95, 4], [95, 3]]);
  for (const set of s.entries[0].sets) assert.equal('effort' in set.target, false);
});

test('effortScale: the target\'s scale first, then the setting; never on cardio', () => {
  const target = { effort: RPE9 };
  for (const setting of ['off', 'rir', 'rpe', undefined]) {
    assert.equal(effortScale(setting, 'weighted', target), 'rpe');
    assert.equal(effortScale(setting, 'bodyweight', { effort: { scale: 'rir', value: 2 } }), 'rir');
    assert.equal(effortScale(setting, 'cardio', target), null);
  }
  assert.equal(effortScale('rir', 'weighted', { reps: 5 }), 'rir');
  assert.equal(effortScale('off', 'weighted', { reps: 5 }), null);
});

test('entryEffortScale: an exercise with an effort target uses its scale, even with the setting Off', () => {
  const [rpe] = startOn(effortRoutine()).entries;
  const [rir] = startOn(effortRoutine({ effortTarget: { scale: 'rir', value: 1 } })).entries;
  const [plain] = start().entries;
  for (const setting of ['off', 'rir', 'rpe']) {
    assert.equal(entryEffortScale(setting, 'weighted', rpe), 'rpe', setting);
    assert.equal(entryEffortScale(setting, 'weighted', rir), 'rir', setting);
  }
  // Without one: the setting, as before.
  assert.equal(entryEffortScale('off', 'weighted', plain), null);
  assert.equal(entryEffortScale('rir', 'weighted', plain), 'rir');
  assert.equal(entryEffortScale('rpe', 'cardio', plain), null);
  assert.equal(entryEffortScale('rpe', 'weighted', { sets: [] }), 'rpe');
  assert.equal(entryEffortScale('off', 'weighted', { sets: [] }), null);
  // A set added with no target doesn't hide the others'.
  const mixed = { sets: [{ target: { reps: 5 } }, { target: { effort: RPE9 } }] };
  assert.equal(entryEffortScale('rir', 'weighted', mixed), 'rpe');
});

test('targetShape: the effort target is the hero under Effort target', () => {
  const [e] = startOn(effortRoutine()).entries;
  assert.deepEqual(targetShape(e), { sets: 3, weight: null, seconds: null, distance: null, reps: [null, null, null], effort: RPE9, repRange: null });
});

test('Effort target: one tap logs the pre-filled values at the target effort, with the setting Off', () => {
  let s = startOn(effortRoutine(), [], { units: 'lb', effort: 'off' });
  const [e] = s.entries;
  const [set] = e.sets;
  // What the dock does: the picker's scale, its pre-selection, then Log.
  const scale = entryEffortScale('off', 'weighted', e);
  const effort = effortDefault(s, e.id, set.id, scale, []);
  assert.deepEqual(effort, RPE9);
  s = logSet(s, e.id, set.id, NOW, { effort });
  const logged = s.entries[0].sets[0];
  assert.deepEqual([logged.weight, logged.unit, logged.reps, logged.effort, logged.done], [95, 'lb', 5, RPE9, true]);
  assert.equal(setResult(logged, 'weighted'), 'done');
});

test('effortDefault: starts from the set\'s effort target, in any setting, before anything logged', () => {
  const other = { scale: 'rpe', value: 7 };
  let s = startOn(effortRoutine());
  const [e] = s.entries;
  const [a, b] = e.sets.map((x) => x.id);
  const past = pastSession('p', 'rg', at(2026, 9, 26), [
    { id: 'pe', exerciseId: 'Barbell_Squat', group: null, why: '', sets: [logged({ weight: 95, reps: 5, effort: other })] },
  ]);
  s = logSet(s, e.id, a, NOW, { effort: other });
  for (const scale of ['rpe', 'rir', 'off', null]) {
    assert.deepEqual(effortDefault(s, e.id, b, scale, [past]), RPE9, `${scale}`);
  }
  assert.notEqual(effortDefault(s, e.id, b, 'rpe'), s.entries[0].sets[1].target.effort, 'a copy');
  assert.throws(() => effortDefault(s, e.id, 'nope', 'rpe'), /No set/);
});

test('missingValue: weighted needs a weight; timed and cardio need a time', () => {
  const blank = { weight: null, reps: null, seconds: null, distance: null };
  assert.equal(missingValue(blank, 'weighted'), 'weight');
  assert.equal(missingValue({ ...blank, weight: 95 }, 'weighted'), null);
  assert.equal(missingValue(blank, 'bodyweight'), null);
  assert.equal(missingValue(blank, 'timed'), 'time');
  assert.equal(missingValue({ ...blank, seconds: 45 }, 'timed'), null);
  assert.equal(missingValue(blank, 'cardio'), 'time');
  assert.equal(missingValue({ ...blank, seconds: 1200 }, 'cardio'), null);
});

test('timed: seconds and an optional weight log, edit and finish', () => {
  const ids = fixedIds();
  let s = startEmptySession({ ids, now: NOW });
  s = addExercise(s, { ids, exercise: plank, sessions: [], settings: LB });
  const e = s.entries[0];
  const id = e.sets[0].id;
  s = editSetValues(s, e.id, id, { seconds: 50, weight: 25, unit: 'lb', effort: { scale: 'rir', value: 2 } });
  s = logSet(s, e.id, id, NOW);
  const set = finishSession(s, NOW).entries[0].sets[0];
  assert.equal(set.seconds, 50);
  assert.equal(set.weight, 25);
  assert.equal(set.unit, 'lb');
  assert.deepEqual(set.effort, { scale: 'rir', value: 2 });
  assert.equal(setResult(set, 'timed'), 'hit');
});

test('cardio: time + distance stored with the unit; Repeat carries both', () => {
  const ids = fixedIds();
  let s = startEmptySession({ ids, now: NOW });
  s = addExercise(s, { ids, exercise: run, sessions: [], settings: { units: 'kg' } });
  const e = s.entries[0];
  assert.equal(e.sets[0].unit, 'kg');
  s = editSetValues(s, e.id, e.sets[0].id, { seconds: 1500, distance: 5, unit: 'kg' });
  s = logSet(s, e.id, e.sets[0].id, NOW);
  const done = finishSession(s, NOW);
  const set = done.entries[0].sets[0];
  assert.equal(set.seconds, 1500);
  assert.equal(set.distance, 5);
  assert.equal(set.effort, null);

  // Next time in lb: the target is in miles.
  let next = startEmptySession({ ids, now: NOW });
  next = addExercise(next, { ids, exercise: run, sessions: [done], settings: LB });
  const t = next.entries[0].sets[0].target;
  assert.equal(t.seconds, 1500);
  assert.equal(t.distance, 3.11);
  assert.equal(targetShape(next.entries[0]).distance, 3.11);
});

// ── Cardio sub line on Train (step 11.4) ────────────────────────────

const runRoutine = (rule = 'repeat', slots = [{ id: 'slR', exerciseId: 'Running', group: null, sets: 1, seconds: 1800, increment: null, rule: null, rest: null }]) => ({
  id: 'rR', name: 'Run base', active: true, rule, workouts: [{ id: 'wR', name: 'Easy run', slots }],
});
const withRun = new Map([...exercises, [run.id, run]]);
const cardioOf = (r, sessions = [], settings = LB) =>
  cardioTarget({ routine: r, workout: r.workouts[0], exercises: withRun, sessions, settings });
// A finished run in a routine: 30:00 for `distance` in `unit`'s distance.
const pastRun = (id, routineId, date, { seconds = 1800, distance = 5, unit = 'kg' } = {}) => ({
  id, routineId, workoutId: 'wR', name: '', startedAt: date, finishedAt: date,
  entries: [{ id: `e-${id}`, exerciseId: 'Running', group: null, why: '', sets: [logged({ seconds, distance, unit, target: { seconds: 1800, distance: null } })] }],
});

test('cardioTarget: first time shows the slot\'s time and no distance', () => {
  const t = cardioOf(runRoutine());
  assert.equal(t.exercise, run);
  assert.equal(t.seconds, 1800);
  assert.equal(t.distance, null);
  assert.equal(t.distanceUnit, 'mi');
});

test('cardioTarget: Repeat carries last time\'s time and distance, in the current units', () => {
  const sessions = [pastRun('s1', 'rR', at(2026, 11, 20))];
  assert.deepEqual(
    { ...cardioOf(runRoutine(), sessions, { units: 'kg' }), exercise: null },
    { exercise: null, seconds: 1800, distance: 5, distanceUnit: 'km' },
  );
  const lb = cardioOf(runRoutine(), sessions, LB);
  assert.equal(lb.distance, 3.11);
  assert.equal(lb.distanceUnit, 'mi');
});

test('cardioTarget: Add time shows the next time Start would fill in', () => {
  const sessions = [pastRun('s1', 'rR', at(2026, 11, 20))];
  assert.equal(cardioOf(runRoutine('time'), sessions).seconds, 1860);
});

test('cardioTarget: only this routine\'s history counts', () => {
  const sessions = [pastRun('s1', 'other', at(2026, 11, 20), { seconds: 2400 })];
  assert.equal(cardioOf(runRoutine(), sessions).seconds, 1800);
});

test('cardioTarget: null unless the only exercise is a known cardio one', () => {
  const slotOf = (exerciseId, id = 'x') => ({ id, exerciseId, group: null, sets: 1, seconds: 1800, increment: null, rule: null, rest: null });
  assert.equal(cardioOf(runRoutine('repeat', [])), null, 'no exercises');
  assert.equal(cardioOf(runRoutine('repeat', [slotOf('Running'), slotOf('Plank', 'y')])), null, 'cardio plus another');
  assert.equal(cardioOf(runRoutine('repeat', [slotOf('Running'), slotOf('Running', 'y')])), null, 'two cardio slots');
  assert.equal(cardioOf(runRoutine('repeat', [slotOf('Plank')])), null, 'one timed exercise');
  assert.equal(cardioOf(runRoutine('repeat', [slotOf('Mystery')])), null, 'unknown exercise');
});

test('cardioTarget: a slot with no time gives a blank time', () => {
  const r = runRoutine('repeat', [{ id: 'slR', exerciseId: 'Running', group: null, sets: 1, increment: null, rule: null, rest: null }]);
  assert.equal(cardioOf(r).seconds, null);
});

// ── Cardio logged afterwards (step 11.5) ────────────────────────────

const runWorkout = (id, name = id) => ({ id, name, slots: [{ id: `sl-${id}`, exerciseId: 'Running', group: null, sets: 1, seconds: 1800, increment: null, rule: null, rest: null }] });
const logRun = (opts = {}) => logCardio({
  ids: fixedIds(), now: NOW, date: '2026-11-22', seconds: 1800,
  exercise: run, settings: LB, ...opts,
});
// Log as done for runRoutine()'s workout.
const logRunAsDone = (r, opts = {}) => logRun({ routine: r, workout: r.workouts[0], ...opts });

test('logCardio: today ends at the current clock time and lasts the time entered', () => {
  const s = logRun({ distance: 3.1 });
  assert.equal(s.startedAt, at(2026, 11, 22, 17, 0));
  assert.equal(s.finishedAt, NOW);
  assert.equal(s.routineId, null);
  assert.equal(s.workoutId, null);
  assert.equal(s.name, 'Run');
  assert.equal(s.entries.length, 1);
  const [entry] = s.entries;
  assert.equal(entry.exerciseId, 'Running');
  assert.equal('planned' in entry, false);
  assert.equal(entry.skipped, undefined);
  assert.equal(entry.sets.length, 1);
  const [set] = entry.sets;
  assert.equal(set.done, true);
  assert.equal(set.doneAt, s.finishedAt);
  assert.equal(set.unit, 'lb');
  assert.equal(set.seconds, 1800);
  assert.equal(set.distance, 3.1);
  assert.equal(set.skipped, undefined);
  assert.equal(s.timers, undefined);
  assert.equal(setResult(set, 'cardio'), 'hit', 'a first time with no target is a hit');
  const allIds = [s.id, entry.id, set.id];
  assert.equal(new Set(allIds).size, 3);
});

test('logCardio: yesterday and an older date keep the clock time', () => {
  const y = logRun({ date: '2026-11-21' });
  assert.equal(y.startedAt, at(2026, 11, 21, 17, 0));
  assert.equal(y.finishedAt, at(2026, 11, 21, 17, 30));
  const old = logRun({ date: '2026-09-03', seconds: 3600 });
  assert.equal(old.startedAt, at(2026, 9, 3, 16, 30));
  assert.equal(old.finishedAt, at(2026, 9, 3, 17, 30));
  assert.equal(monthOf(old), '2026-09');
});

test('logCardio: a run longer than the day so far starts at that day\'s midnight', () => {
  const now = at(2026, 11, 22, 0, 20);
  const today = logRun({ now, seconds: 2700 });
  assert.equal(today.startedAt, at(2026, 11, 22, 0, 0));
  assert.equal(today.finishedAt, at(2026, 11, 22, 0, 45));
  const earlier = logRun({ now, date: '2026-11-21', seconds: 2700 });
  assert.equal(earlier.startedAt, at(2026, 11, 21, 0, 0), 'still on the chosen day');
  assert.equal(earlier.finishedAt, at(2026, 11, 21, 0, 45));
});

test('logCardio: a month boundary lands in the chosen day\'s month', () => {
  const now = at(2026, 12, 1, 0, 10);
  const first = logRun({ now, date: '2026-12-01' });
  assert.equal(first.startedAt, at(2026, 12, 1, 0, 0), 'not 23:40 on Nov 30');
  assert.equal(monthOf(first), '2026-12');
  const last = logRun({ now: at(2026, 12, 1, 17, 30), date: '2026-11-30' });
  assert.equal(last.startedAt, at(2026, 11, 30, 17, 0));
  assert.equal(monthOf(last), '2026-11');
  const nye = logRun({ now: at(2027, 1, 1, 0, 10), date: '2026-12-31', seconds: 3600 });
  assert.equal(nye.startedAt, at(2026, 12, 31, 0, 0));
  assert.equal(monthOf(nye), '2026-12');
});

test('logCardio: a clock change keeps the real duration and the chosen day', () => {
  const lasts = (s) => (Date.parse(s.finishedAt) - Date.parse(s.startedAt)) / 1000;

  // Forward on Sunday Mar 8: 2:00 am becomes 3:00 am (a 23-hour day).
  const spring = logRun({ now: at(2026, 3, 8, 3, 30), date: '2026-03-08', seconds: 7200 });
  assert.equal(spring.startedAt, at(2026, 3, 8, 0, 30), 'three clock hours, two real ones');
  assert.equal(spring.finishedAt, at(2026, 3, 8, 3, 30));
  assert.equal(lasts(spring), 7200);
  const springLong = logRun({ now: at(2026, 3, 8, 3, 30), date: '2026-03-08', seconds: 4 * 3600 });
  assert.equal(springLong.startedAt, at(2026, 3, 8, 0, 0), 'starts at midnight');
  assert.equal(springLong.finishedAt, at(2026, 3, 8, 5, 0));
  assert.equal(lasts(springLong), 4 * 3600);

  // 2:30 am doesn't exist on Mar 8, so it reads as 3:30 am: still that day.
  const gap = logRun({ now: at(2026, 3, 9, 2, 30), date: '2026-03-08', seconds: 1800 });
  assert.equal(gap.finishedAt, '2026-03-08T07:30:00.000Z');
  assert.equal(localDate(gap.startedAt), '2026-03-08');
  assert.equal(lasts(gap), 1800);

  // Back on Sunday Nov 1: 2:00 am becomes 1:00 am (a 25-hour day).
  const fall = logRun({ now: at(2026, 11, 1, 3, 0), date: '2026-11-01', seconds: 3 * 3600 });
  assert.equal(fall.startedAt, '2026-11-01T05:00:00.000Z', 'the first 1:00 am');
  assert.equal(fall.finishedAt, at(2026, 11, 1, 3, 0));
  assert.equal(localDate(fall.startedAt), '2026-11-01');
  assert.equal(lasts(fall), 3 * 3600);
  const fallLong = logRun({ now: at(2026, 11, 1, 3, 0), date: '2026-11-01', seconds: 5 * 3600 });
  assert.equal(fallLong.startedAt, at(2026, 11, 1, 0, 0), 'starts at midnight');
  assert.equal(fallLong.finishedAt, at(2026, 11, 1, 4, 0), 'five real hours, four on the clock');
});

test('logCardio: time + distance and time + speed, in mi and km', () => {
  const KG = { units: 'kg' };
  assert.equal(logRun({ distance: 3.1 }).entries[0].sets[0].distance, 3.1);
  const km = logRun({ settings: KG, distance: 5 }).entries[0].sets[0];
  assert.deepEqual([km.unit, km.distance], ['kg', 5]);
  assert.equal(logRun({ speed: 6 }).entries[0].sets[0].distance, 3, '6 mph for 30:00');
  const kmh = logRun({ settings: KG, speed: 10, seconds: 2700 }).entries[0].sets[0];
  assert.deepEqual([kmh.unit, kmh.distance], ['kg', 7.5], '10 km/h for 45:00');
  assert.equal(logRun({ speed: 6.5, seconds: 1234 }).entries[0].sets[0].distance, 2.23, 'rounded as shown');
  assert.equal(logRun().entries[0].sets[0].distance, null, 'time only');
});

test('logCardio without a workout: targets from the last time anywhere, with Repeat', () => {
  const sessions = [pastRun('s1', 'rR', at(2026, 11, 20), { distance: 5, unit: 'kg' })];
  const [entry] = logRun({ sessions, settings: { units: 'kg' }, seconds: 1700, distance: 4.5 }).entries;
  assert.match(entry.why, /^Same as last time · /);
  assert.equal(entry.sets[0].target.distance, 5);
  assert.equal(entry.sets[0].target.seconds, 1800);
  assert.deepEqual([entry.sets[0].seconds, entry.sets[0].distance], [1700, 4.5]);
});

test('logCardio as done: built like a started session, with the routine and workout', () => {
  const r = runRoutine('time');
  const s = logRunAsDone(r, { seconds: 1900, distance: 3.2 });
  assert.equal(s.routineId, 'rR');
  assert.equal(s.workoutId, 'wR');
  assert.equal(s.name, 'Easy run');
  const [entry] = s.entries;
  assert.equal(entry.planned, 1);
  assert.equal(entry.why, 'First time');
  assert.deepEqual(entry.sets[0].target, { weight: null, reps: null, seconds: 1800, distance: null, amrap: false });
  assert.deepEqual([entry.sets[0].seconds, entry.sets[0].distance, entry.sets[0].done], [1900, 3.2, true]);
  const started = startSession({ ids: fixedIds(), now: NOW, routine: r, workout: r.workouts[0], exercises: withRun, sessions: [], settings: LB });
  assert.deepEqual(entry.sets[0].target, started.entries[0].sets[0].target, 'the same target Start gives');
  assert.equal(entry.why, started.entries[0].why);
});

test('logCardio as done: the next target under Add time', () => {
  const r = runRoutine('time');
  const hit = logRunAsDone(r, { date: '2026-11-21', seconds: 1800 });
  assert.equal(cardioOf(r, [hit]).seconds, 1860, 'hit → + 60 s');
  const missed = logRunAsDone(r, { date: '2026-11-21', seconds: 1500 });
  assert.equal(cardioOf(r, [missed]).seconds, 1800, 'miss → same');
});

test('logCardio as done: the next target under Repeat carries time and distance', () => {
  const r = runRoutine('repeat');
  const s = logRunAsDone(r, { date: '2026-11-21', seconds: 1750, distance: 3.2 });
  const next = cardioOf(r, [s]);
  assert.deepEqual([next.seconds, next.distance], [1750, 3.2]);
});

test('logCardio as done: the rotation moves on, but an earlier day doesn\'t jump ahead', () => {
  const r = { id: 'rR', name: 'Run base', active: true, rule: 'repeat', workouts: [runWorkout('wA'), runWorkout('wB'), runWorkout('wC')] };
  const logA = (opts) => logRun({ routine: r, workout: r.workouts[0], ...opts });
  assert.equal(nextWorkout(r, [logA()]).id, 'wB');
  const bToday = { ...pastRun('sB', 'rR', at(2026, 11, 22, 9)), workoutId: 'wB' };
  assert.equal(nextWorkout(r, [bToday, logA({ date: '2026-11-21' })]).id, 'wC', 'B finished after the A logged for yesterday');
});

test('canLogAsDone: one cardio exercise planned as one set', () => {
  const slotOf = (exerciseId, sets = 1, id = 'x') => ({ id, exerciseId, group: null, sets, seconds: 1800, increment: null, rule: null, rest: null });
  const can = (slots) => canLogAsDone({ workout: { id: 'w', name: 'W', slots }, exercises: withRun });
  assert.equal(can([slotOf('Running')]), true);
  assert.equal(can([slotOf('Running', 2)]), false, 'two planned sets');
  assert.equal(can([]), false, 'no exercises');
  assert.equal(can([slotOf('Running'), slotOf('Running', 1, 'y')]), false, 'two slots');
  assert.equal(can([slotOf('Plank')]), false, 'timed');
  assert.equal(can([slotOf('Mystery')]), false, 'unknown');
});

test('logCardio: bad input is an error', () => {
  const r = runRoutine();
  assert.throws(() => logRun({ date: '2026-11-23' }), /future/);
  assert.throws(() => logRun({ date: '2026-02-30' }), /Not a date/);
  assert.throws(() => logRun({ date: '22/11/2026' }), /Not a date/);
  assert.throws(() => logRun({ exercise: plank }), /cardio exercise/);
  assert.throws(() => logRun({ seconds: 0 }), /time/);
  assert.throws(() => logRun({ seconds: 90.5 }), /time/);
  assert.throws(() => logRun({ distance: 3, speed: 6 }), /not both/);
  assert.throws(() => logRun({ routine: r }), /both the routine and the workout/);
  const twoSets = runRoutine('repeat', [{ ...r.workouts[0].slots[0], sets: 2 }]);
  assert.throws(() => logRunAsDone(twoSets), /one set/);
  const other = { ...run, id: 'Cycling', name: 'Bike' };
  assert.throws(() => logRunAsDone(r, { exercise: other }), /one cardio exercise/);
});

// ── Log cardio sheet helpers (step 11.6) ────────────────────────────

test('cardioActivities: most recently logged first, then by name; hidden custom ones left out', () => {
  const cardio = (id, name, extra = {}) => ({ id, name, kind: 'cardio', equipment: null, region: 'lower', cardioShow: 'pace', ...extra });
  const bike = cardio('Bike', 'Stationary bike', { cardioShow: 'speed' });
  const row = cardio('Row', 'Rowing machine');
  const walk = cardio('Walk', 'Outdoor walk');
  const swim = cardio('c-swim', 'Swim', { custom: true });
  const gone = cardio('c-gone', 'Old activity', { custom: true, hidden: true });
  const all = new Map([squat, run, bike, row, walk, swim, gone].map((e) => [e.id, e]));
  const done = (id, exerciseId, date, { sets = [logged({ seconds: 600 })], finishedAt = date } = {}) => ({
    id, routineId: null, workoutId: null, name: '', startedAt: date, finishedAt,
    entries: [{ id: `e-${id}`, exerciseId, group: null, why: '', sets }],
  });
  const sessions = [
    done('s1', 'Bike', at(2026, 11, 10)),
    done('s2', 'Running', at(2026, 11, 20)),
    done('s3', 'Bike', at(2026, 11, 5)),                       // older than s1: Bike stays at Nov 10
    done('s4', 'Row', at(2026, 11, 21), { sets: [] }),          // skipped: not logged
    done('s5', 'Walk', at(2026, 11, 22), { finishedAt: null }), // in progress: not logged
    done('s6', 'c-gone', at(2026, 11, 22)),
  ];
  const names = (list) => list.map((e) => e.name);
  assert.deepEqual(names(cardioActivities({ exercises: all, sessions })),
    ['Run', 'Stationary bike', 'Outdoor walk', 'Rowing machine', 'Swim']);
  assert.deepEqual(names(cardioActivities({ exercises: all, sessions: [] })),
    ['Outdoor walk', 'Rowing machine', 'Run', 'Stationary bike', 'Swim'], 'nothing logged: by name');
  assert.deepEqual(cardioActivities({ exercises: new Map([[squat.id, squat]]), sessions }), [], 'no cardio');
});

test('previousDay: the local day before, across months, years and a clock change', () => {
  assert.equal(previousDay('2026-11-22'), '2026-11-21');
  assert.equal(previousDay('2026-12-01'), '2026-11-30');
  assert.equal(previousDay('2027-01-01'), '2026-12-31');
  assert.equal(previousDay('2028-03-01'), '2028-02-29');
  assert.equal(previousDay('2026-03-09'), '2026-03-08', 'the day after clocks go forward');
  assert.equal(previousDay('2026-11-02'), '2026-11-01', 'the day after clocks go back');
});

// ── Solo workouts (phase 15) ────────────────────────────────────────

// Two solo workouts with the same squat slot; the container is on Repeat.
const squatSlot = (id) => ({ id, exerciseId: 'Barbell_Squat', group: null, sets: 3, reps: 5, startWeight: 95, startUnit: 'lb', increment: null, rule: null, rest: null });
const soloContainer = {
  id: 'rS', name: '', solo: true, active: false, rule: 'repeat', perWeek: null,
  workouts: [{ id: 'wS1', name: 'Legs', slots: [squatSlot('sS1')] }, { id: 'wS2', name: 'Squat day', slots: [squatSlot('sS2')] }],
};
const squatDone = (id, routineId, workoutId, date, weight) => ({
  id, routineId, workoutId, name: '', startedAt: date, finishedAt: date,
  entries: [{ id: `${id}-e`, exerciseId: 'Barbell_Squat', group: null, why: '', sets: [logged({ weight, reps: 5 })] }],
});
const startSolo = (workoutId, sessions) => startSession({
  ids: fixedIds(), now: NOW, routine: soloContainer, workout: soloContainer.workouts.find((w) => w.id === workoutId),
  exercises, sessions, settings: LB,
});
const squatTargets = (s) => [s.entries[0].why, s.entries[0].sets.map((x) => x.weight)];

test('solo workouts share Repeat targets: the last time in any of them', () => {
  const sessions = [squatDone('p1', 'rS', 'wS1', at(2026, 9, 26), 135)];
  assert.deepEqual(squatTargets(startSolo('wS2', sessions)), ['Same as last time · Sep 26', [135, 135, 135]]);
  assert.deepEqual(squatTargets(startSolo('wS1', sessions)), ['Same as last time · Sep 26', [135, 135, 135]]);
  // Nothing done in Solo workouts yet: the slot's start weight.
  assert.deepEqual(squatTargets(startSolo('wS2', [])), ['First time · your start weight', [95, 95, 95]]);
});

test('solo history and a routine\'s history are kept apart, both ways', () => {
  // A newer routine session doesn't reach Solo workouts.
  const routineNewer = [squatDone('p1', 'rS', 'wS1', at(2026, 9, 24), 135), squatDone('p2', 'r1', 'w1', at(2026, 9, 28), 225)];
  assert.deepEqual(squatTargets(startSolo('wS2', routineNewer)), ['Same as last time · Sep 24', [135, 135, 135]]);
  // A newer solo session doesn't reach the routine.
  const soloNewer = [squatDone('p1', 'r1', 'w1', at(2026, 9, 24), 225), squatDone('p2', 'rS', 'wS1', at(2026, 9, 28), 135)];
  assert.deepEqual(squatTargets(start(soloNewer)), ['Same as last time · Sep 24', [225, 225, 225]]);
  // With only a routine's history, a solo workout starts from its start weight.
  assert.deepEqual(squatTargets(startSolo('wS2', [squatDone('p1', 'r1', 'w1', at(2026, 9, 24), 225)])),
    ['First time · your start weight', [95, 95, 95]]);
});

// ── Effort target: rep range and no weight (SPEC §4–5, phase 19) ────

const noWeightRoutine = (slot = {}) => effortRoutine({ noWeight: true, repMin: 15, repMax: 20, ...slot });

test('startSession, no weight: the entry says so, sets have no weight, and Log takes them in one tap', () => {
  const ids = fixedIds();
  const s = startOn(noWeightRoutine(), [], LB, ids);
  const [e] = s.entries;
  assert.equal(e.noWeight, true);
  assert.equal(e.why, 'First time');
  for (const set of e.sets) {
    assert.deepEqual(set.target, {
      weight: null, reps: null, seconds: null, distance: null, amrap: false, effort: RPE9, repMin: 15, repMax: 20,
    });
    assert.deepEqual([set.weight, set.reps], [null, 15]);
    assert.equal(missingValue(set, 'weighted', e), null);
    assert.equal(missingValue(set, 'weighted'), 'weight', 'it\'s the entry that lets it through');
  }
  const done = finishSession(logSet(s, e.id, e.sets[0].id, NOW, { effort: RPE9 }), NOW);
  assert.equal(done.entries[0].noWeight, true);
  assert.deepEqual([done.entries[0].sets[0].weight, done.entries[0].sets[0].reps], [null, 15]);
});

test('noWeight is only on entries that don\'t track weight', () => {
  assert.equal('noWeight' in startOn(effortRoutine()).entries[0], false);
  assert.equal('noWeight' in startOn(ruleRoutine('linear', { noWeight: true })).entries[0], false);
  assert.equal('noWeight' in startOn(noWeightRoutine({ rule: 'linear' })).entries[0], false);
  assert.equal('noWeight' in startOn(noWeightRoutine({ exerciseId: 'Chin-Up' })).entries[0], false);
  // A weighted exercise that does track it still needs one.
  const [e] = startOn(effortRoutine({ startWeight: undefined, startUnit: undefined })).entries;
  assert.equal(missingValue(e.sets[0], 'weighted', e), 'weight');
});

test('No weight: turning it back on uses the start weight; the logged session doesn\'t change', () => {
  const ids = fixedIds();
  const past = logWorkout(noWeightRoutine(), [], at(2026, 9, 26), [20, 19, 18], ids);
  const copy = structuredClone(past);
  const [on] = startOn(effortRoutine(), [past], LB, ids).entries;
  assert.equal('noWeight' in on, false);
  assert.equal(on.why, 'Last time 18 reps · Sep 26');
  assert.deepEqual(on.sets.map((x) => [x.weight, x.reps]), [[95, 20], [95, 19], [95, 18]]);

  const [none] = startOn(effortRoutine({ startWeight: undefined, startUnit: undefined }), [past], LB, ids).entries;
  assert.deepEqual(none.sets.map((x) => x.weight), [null, null, null]);
  assert.equal(missingValue(none.sets[0], 'weighted', none), 'weight');
  assert.deepEqual(past, copy);
});

test('No weight: an exercise added during a session tracks weight, blank when last time had none', () => {
  const ids = fixedIds();
  const r = noWeightRoutine();
  const past = logWorkout(r, [], at(2026, 9, 26), [20, 19, 18], ids);
  for (const s of [startOn(r, [past], LB, ids), startEmptySession({ ids, now: NOW })]) {
    const added = addExercise(s, { ids, exercise: squat, routine: r, sessions: [past], settings: LB }).entries.at(-1);
    assert.equal('noWeight' in added, false);
    assert.deepEqual(added.sets.map((x) => [x.weight, x.reps]), [[null, 20], [null, 19], [null, 18]]);
    assert.equal(missingValue(added.sets[0], 'weighted', added), 'weight');
  }
});

test('No weight: an added set copies the target, with its rep range and no weight', () => {
  const ids = fixedIds();
  const s = startOn(noWeightRoutine(), [], LB, ids);
  const [e] = addSet(s, s.entries[0].id, { ids, unit: 'lb' }).entries;
  const added = e.sets.at(-1);
  assert.deepEqual([added.target.repMin, added.target.repMax, added.weight], [15, 20, null]);
  assert.equal(missingValue(added, 'weighted', e), null);
});

test('targetShape: the rep range beside an effort target, or null without one (phase 19)', () => {
  const ranged = targetShape(startOn(noWeightRoutine()).entries[0]);
  assert.deepEqual([ranged.sets, ranged.effort, ranged.repRange], [3, RPE9, { min: 15, max: 20 }]);
  assert.deepEqual(ranged.reps, [null, null, null], 'a range is never a rep target');
  assert.equal(targetShape(startOn(effortRoutine({ noWeight: true })).entries[0]).repRange, null);
  // It's the entry's own, whatever the slot says later.
  const logged = logWorkout(noWeightRoutine(), [], at(2026, 9, 26), [18, 17, 16], fixedIds());
  assert.deepEqual(targetShape(logged.entries[0]).repRange, { min: 15, max: 20 });
});
