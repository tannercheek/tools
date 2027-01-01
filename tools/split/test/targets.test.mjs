import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  historyFor, nextTarget, shortDate, whyParts, setResult, entryResult, plannedSets, workWeight, sameWeight, incrementFor,
  resolveRule, deloadReps, hasEffortTarget, effortTargetFor, effortRepRange, tracksWeight,
  UNPLANNED_SETS, DEFAULT_INCREMENT, DELOAD_AFTER_MISSES, DOUBLE_JUMP_REPS, ADD_TIME, ADD_REPS, KIND_RULES, DEFAULT_EFFORT_TARGET,
} from '../js/targets.js';

// Local-time timestamps, so dates don't shift with the machine's timezone.
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();

const LB = { units: 'lb' };
const KG = { units: 'kg' };

const squat = { id: 'Barbell_Squat', name: 'Squat', kind: 'weighted', equipment: 'barbell', region: 'lower' };
const pushup = { id: 'Pushups', name: 'Push-up', kind: 'bodyweight', equipment: 'bodyweight', region: 'upper' };
const plank = { id: 'Plank', name: 'Plank', kind: 'timed', equipment: 'bodyweight', region: 'upper' };
const run = { id: 'Running', name: 'Run', kind: 'cardio', equipment: null, region: 'lower', cardioShow: 'pace' };

function set(values, done = true) {
  return {
    id: 'x', target: {}, weight: null, unit: 'lb', reps: null, seconds: null, distance: null,
    effort: null, done, doneAt: done ? at(2026, 1, 1) : null, ...values,
  };
}
function entry(exerciseId, sets, extra = {}) {
  return { id: `e-${exerciseId}`, exerciseId, group: null, why: '', sets, ...extra };
}
function session(id, routineId, date, entries, finished = true) {
  return {
    id, routineId, workoutId: routineId ? 'w1' : null, name: '',
    startedAt: date, finishedAt: finished ? date : null, entries,
  };
}
const slot = (extra) => ({ id: 's1', exerciseId: 'Barbell_Squat', group: null, sets: 3, increment: null, rule: null, rest: null, ...extra });
const blank = { weight: null, reps: null, seconds: null, distance: null, amrap: false };

// ── shortDate ───────────────────────────────────────────────────────

test('shortDate: "MMM D" from the local date', () => {
  assert.equal(shortDate(at(2026, 9, 26)), 'Sep 26');
  assert.equal(shortDate(at(2026, 1, 1, 0)), 'Jan 1');
  assert.equal(shortDate(at(2026, 12, 31, 23)), 'Dec 31');
});

// ── historyFor ──────────────────────────────────────────────────────

const sq = (w, r) => entry('Barbell_Squat', [set({ weight: w, reps: r })]);

test('historyFor: newest first, by start date', () => {
  const sessions = [
    session('old', 'r1', at(2026, 9, 20), [sq(135, 5)]),
    session('new', 'r1', at(2026, 9, 26), [sq(145, 5)]),
    session('mid', 'r1', at(2026, 9, 23), [sq(140, 5)]),
  ];
  const h = historyFor({ sessions, exerciseId: 'Barbell_Squat', routineId: 'r1' });
  assert.deepEqual(h.map((x) => x.sessionId), ['new', 'mid', 'old']);
  assert.equal(h[0].date, at(2026, 9, 26));
  assert.equal(h[0].entry.sets[0].weight, 145);
});

test('historyFor: only this routine when a routine is given', () => {
  const sessions = [
    session('a', 'r1', at(2026, 9, 20), [sq(135, 5)]),
    session('b', 'r2', at(2026, 9, 26), [sq(200, 5)]),
    session('c', null, at(2026, 9, 27), [sq(210, 5)]),
  ];
  assert.deepEqual(historyFor({ sessions, exerciseId: 'Barbell_Squat', routineId: 'r1' }).map((x) => x.sessionId), ['a']);
});

test('historyFor: anywhere when routineId is null (empty session)', () => {
  const sessions = [
    session('a', 'r1', at(2026, 9, 20), [sq(135, 5)]),
    session('b', 'r2', at(2026, 9, 26), [sq(200, 5)]),
    session('c', null, at(2026, 9, 24), [sq(210, 5)]),
  ];
  assert.deepEqual(historyFor({ sessions, exerciseId: 'Barbell_Squat', routineId: null }).map((x) => x.sessionId), ['b', 'c', 'a']);
});

test('historyFor: skips skipped entries, entries with no done sets, and unfinished sessions', () => {
  const sessions = [
    session('kept', 'r1', at(2026, 9, 20), [sq(135, 5)]),
    session('skipped', 'r1', at(2026, 9, 22), [entry('Barbell_Squat', [], { skipped: true })]),
    session('undone', 'r1', at(2026, 9, 24), [entry('Barbell_Squat', [set({ weight: 150, reps: 5 }, false)])]),
    session('active', 'r1', at(2026, 9, 26), [sq(155, 5)], false),
    session('other', 'r1', at(2026, 9, 25), [entry('Plank', [set({ seconds: 60 })])]),
  ];
  assert.deepEqual(historyFor({ sessions, exerciseId: 'Barbell_Squat', routineId: 'r1' }).map((x) => x.sessionId), ['kept']);
});

test('historyFor: the same exercise twice in one session lists the later entry first', () => {
  const first = { ...sq(135, 5), id: 'e1' };
  const second = { ...sq(115, 8), id: 'e2' };
  const sessions = [session('a', 'r1', at(2026, 9, 20), [first, second])];
  assert.deepEqual(historyFor({ sessions, exerciseId: 'Barbell_Squat', routineId: 'r1' }).map((x) => x.entry.id), ['e2', 'e1']);
});

// ── nextTarget: first time ──────────────────────────────────────────

test('first time, weighted with a start weight: the slot values, "your start weight"', () => {
  const t = nextTarget({ slot: slot({ reps: 5, startWeight: 95, startUnit: 'lb' }), exercise: squat, history: [], settings: LB });
  assert.equal(t.why, 'First time · your start weight');
  assert.equal(t.sets.length, 3);
  for (const s of t.sets) assert.deepEqual(s, { ...blank, weight: 95, reps: 5 });
});

test('first time, weighted with no start weight: blank weight, "enter a weight"', () => {
  const t = nextTarget({ slot: slot({ reps: 5 }), exercise: squat, history: [], settings: LB });
  assert.equal(t.why, 'First time · enter a weight');
  for (const s of t.sets) assert.deepEqual(s, { ...blank, reps: 5 });
});

test('first time, bodyweight: reps, optional added weight', () => {
  const plain = nextTarget({ slot: slot({ sets: 2, reps: 10 }), exercise: pushup, history: [], settings: LB });
  assert.equal(plain.why, 'First time');
  assert.deepEqual(plain.sets, [{ ...blank, reps: 10 }, { ...blank, reps: 10 }]);

  const weighted = nextTarget({ slot: slot({ sets: 1, reps: 8, startWeight: 25, startUnit: 'lb' }), exercise: pushup, history: [], settings: LB });
  assert.equal(weighted.why, 'First time · your start weight');
  assert.deepEqual(weighted.sets, [{ ...blank, weight: 25, reps: 8 }]);
});

test('first time, timed: seconds, optional weight', () => {
  const t = nextTarget({ slot: slot({ seconds: 45 }), exercise: plank, history: [], settings: LB });
  assert.equal(t.why, 'First time');
  for (const s of t.sets) assert.deepEqual(s, { ...blank, seconds: 45 });
});

test('first time: a start weight in the other unit converts, rounded to 0.5', () => {
  const kgSlot = slot({ sets: 1, reps: 5, startWeight: 60, startUnit: 'kg' });
  assert.equal(nextTarget({ slot: kgSlot, exercise: squat, history: [], settings: LB }).sets[0].weight, 132.5); // 132.28 lb
  const lbSlot = slot({ sets: 1, reps: 5, startWeight: 135, startUnit: 'lb' });
  assert.equal(nextTarget({ slot: lbSlot, exercise: squat, history: [], settings: KG }).sets[0].weight, 61); // 61.23 kg
});

test('first time: a start weight in the current unit is kept exactly', () => {
  const t = nextTarget({ slot: slot({ sets: 1, reps: 5, startWeight: 61.25, startUnit: 'kg' }), exercise: squat, history: [], settings: KG });
  assert.equal(t.sets[0].weight, 61.25);
  assert.equal(t.why, 'First time · your start weight');
});

test('first time, cardio: the slot time, distance blank', () => {
  const t = nextTarget({ slot: slot({ sets: 1, seconds: 1200, startWeight: 50, startUnit: 'kg' }), exercise: run, history: [], settings: KG });
  assert.equal(t.why, 'First time');
  assert.deepEqual(t.sets, [{ ...blank, seconds: 1200 }]);
});

test('first time with no slot (added in a session): one blank set', () => {
  assert.equal(UNPLANNED_SETS, 1);
  const t = nextTarget({ slot: null, exercise: squat, history: [], settings: LB });
  assert.equal(t.why, 'First time · enter a weight');
  assert.deepEqual(t.sets, [blank]);
});

// ── nextTarget: Repeat ──────────────────────────────────────────────

const hist = (sessions, exerciseId = 'Barbell_Squat', routineId = 'r1') => historyFor({ sessions, exerciseId, routineId });

test('Repeat: last time, set by set, "Same as last time · Sep 26"', () => {
  const sessions = [
    session('a', 'r1', at(2026, 9, 26), [entry('Barbell_Squat', [
      set({ weight: 135, reps: 5 }), set({ weight: 135, reps: 5 }), set({ weight: 135, reps: 4 }),
    ])]),
  ];
  const t = nextTarget({ slot: slot({ reps: 5, startWeight: 95, startUnit: 'lb' }), exercise: squat, history: hist(sessions), settings: LB });
  assert.equal(t.why, 'Same as last time · Sep 26');
  assert.deepEqual(t.sets.map((s) => [s.weight, s.reps]), [[135, 5], [135, 5], [135, 4]]);
  assert.deepEqual(t.sets[0], { ...blank, weight: 135, reps: 5 });
});

test('Repeat: the newest entry wins', () => {
  const sessions = [
    session('a', 'r1', at(2026, 9, 22), [sq(125, 5)]),
    session('b', 'r1', at(2026, 9, 26), [sq(135, 5)]),
  ];
  const t = nextTarget({ slot: slot({ sets: 1 }), exercise: squat, history: hist(sessions), settings: LB });
  assert.equal(t.sets[0].weight, 135);
  assert.equal(t.why, 'Same as last time · Sep 26');
});

test('Repeat: the slot sets the count; extra sets repeat the last one, fewer are cut', () => {
  const sessions = [session('a', 'r1', at(2026, 9, 26), [entry('Barbell_Squat', [
    set({ weight: 135, reps: 5 }), set({ weight: 140, reps: 3 }),
  ])])];
  const four = nextTarget({ slot: slot({ sets: 4 }), exercise: squat, history: hist(sessions), settings: LB });
  assert.deepEqual(four.sets.map((s) => [s.weight, s.reps]), [[135, 5], [140, 3], [140, 3], [140, 3]]);
  const one = nextTarget({ slot: slot({ sets: 1 }), exercise: squat, history: hist(sessions), settings: LB });
  assert.deepEqual(one.sets.map((s) => [s.weight, s.reps]), [[135, 5]]);
});

test('Repeat with no slot: last time\'s set count', () => {
  const sessions = [session('a', 'r1', at(2026, 9, 26), [entry('Barbell_Squat', [
    set({ weight: 135, reps: 5 }), set({ weight: 135, reps: 5 }),
  ])])];
  const t = nextTarget({ slot: null, exercise: squat, history: hist(sessions), settings: LB });
  assert.equal(t.sets.length, 2);
});

test('Repeat: a blank weight last time stays blank', () => {
  const sessions = [session('a', 'r1', at(2026, 9, 26), [sq(null, 5)])];
  const t = nextTarget({ slot: slot({ sets: 1 }), exercise: squat, history: hist(sessions), settings: LB });
  assert.deepEqual(t.sets, [{ ...blank, reps: 5 }]);
  assert.equal(t.why, 'Same as last time · Sep 26');
});

test('Repeat: skipped entries are passed over for the last one done', () => {
  const sessions = [
    session('a', 'r1', at(2026, 9, 22), [sq(125, 5)]),
    session('b', 'r1', at(2026, 9, 26), [entry('Barbell_Squat', [], { skipped: true })]),
  ];
  const t = nextTarget({ slot: slot({ sets: 1 }), exercise: squat, history: hist(sessions), settings: LB });
  assert.equal(t.sets[0].weight, 125);
  assert.equal(t.why, 'Same as last time · Sep 22');
});

test('Repeat: only skipped entries means first time', () => {
  const sessions = [session('b', 'r1', at(2026, 9, 26), [entry('Barbell_Squat', [], { skipped: true })])];
  const t = nextTarget({ slot: slot({ sets: 1, startWeight: 95, startUnit: 'lb' }), exercise: squat, history: hist(sessions), settings: LB });
  assert.equal(t.why, 'First time · your start weight');
});

test('Repeat: a hand-built history with a skipped entry first still works', () => {
  const history = [
    { sessionId: 'b', date: at(2026, 9, 26), entry: entry('Barbell_Squat', [], { skipped: true }) },
    { sessionId: 'a', date: at(2026, 9, 22), entry: sq(125, 5) },
  ];
  const t = nextTarget({ slot: slot({ sets: 1 }), exercise: squat, history, settings: LB });
  assert.equal(t.why, 'Same as last time · Sep 22');
});

test('Repeat: another routine\'s history does not leak in', () => {
  const sessions = [session('x', 'r2', at(2026, 9, 26), [sq(225, 5)])];
  const t = nextTarget({ slot: slot({ sets: 1, startWeight: 95, startUnit: 'lb' }), exercise: squat, history: hist(sessions, 'Barbell_Squat', 'r1'), settings: LB });
  assert.equal(t.why, 'First time · your start weight');
  assert.equal(t.sets[0].weight, 95);
});

test('Repeat in an empty session: the last time anywhere', () => {
  const sessions = [
    session('x', 'r2', at(2026, 9, 24), [sq(225, 5)]),
    session('y', null, at(2026, 9, 26), [sq(185, 5)]),
  ];
  const t = nextTarget({ slot: null, exercise: squat, history: hist(sessions, 'Barbell_Squat', null), settings: LB });
  assert.equal(t.sets[0].weight, 185);
  assert.equal(t.why, 'Same as last time · Sep 26');
});

test('Repeat: weights convert to the current unit, rounded to 0.5', () => {
  const sessions = [session('a', 'r1', at(2026, 9, 26), [entry('Barbell_Squat', [set({ weight: 60, unit: 'kg', reps: 5 })])])];
  const lb = nextTarget({ slot: slot({ sets: 1 }), exercise: squat, history: hist(sessions), settings: LB });
  assert.equal(lb.sets[0].weight, 132.5); // 60 kg = 132.28 lb
  const kg = nextTarget({ slot: slot({ sets: 1 }), exercise: squat, history: hist(sessions), settings: KG });
  assert.equal(kg.sets[0].weight, 60);
});

test('Repeat: the same unit is kept exactly (no 0.5 rounding)', () => {
  const sessions = [session('a', 'r1', at(2026, 9, 26), [entry('Barbell_Squat', [set({ weight: 61.25, unit: 'kg', reps: 5 })])])];
  const t = nextTarget({ slot: slot({ sets: 1 }), exercise: squat, history: hist(sessions), settings: KG });
  assert.equal(t.sets[0].weight, 61.25);
});

test('Repeat, bodyweight: reps and added weight', () => {
  const sessions = [session('a', 'r1', at(2026, 9, 26), [entry('Pushups', [
    set({ reps: 12 }), set({ reps: 10, weight: 10 }),
  ])])];
  const t = nextTarget({ slot: slot({ sets: 2 }), exercise: pushup, history: hist(sessions, 'Pushups'), settings: LB });
  assert.deepEqual(t.sets, [{ ...blank, reps: 12 }, { ...blank, reps: 10, weight: 10 }]);
});

test('Repeat, timed: seconds and optional weight', () => {
  const sessions = [session('a', 'r1', at(2026, 9, 26), [entry('Plank', [set({ seconds: 50 }), set({ seconds: 40, weight: 25 })])])];
  const t = nextTarget({ slot: slot({ sets: 2 }), exercise: plank, history: hist(sessions, 'Plank'), settings: LB });
  assert.deepEqual(t.sets, [{ ...blank, seconds: 50 }, { ...blank, seconds: 40, weight: 25 }]);
});

test('Repeat, cardio: time and last time\'s distance', () => {
  const sessions = [session('a', 'r1', at(2026, 9, 26), [entry('Running', [set({ seconds: 1500, distance: 3.1, unit: 'lb' })])])];
  const t = nextTarget({ slot: slot({ sets: 1, seconds: 1200 }), exercise: run, history: hist(sessions, 'Running'), settings: LB });
  assert.deepEqual(t.sets, [{ ...blank, seconds: 1500, distance: 3.1 }]);
  assert.equal(t.why, 'Same as last time · Sep 26');
});

test('Repeat, cardio: distance converts mi ↔ km with the units, to 2 decimals', () => {
  const sessions = [session('a', 'r1', at(2026, 9, 26), [entry('Running', [set({ seconds: 1800, distance: 5, unit: 'kg' })])])];
  const t = nextTarget({ slot: slot({ sets: 1 }), exercise: run, history: hist(sessions, 'Running'), settings: LB });
  assert.equal(t.sets[0].distance, 3.11); // 5 km = 3.107 mi
  assert.equal(t.sets[0].weight, null);
});

test('nextTarget: each rule works only for the kinds that can use it; Repeat works for all', () => {
  assert.deepEqual(KIND_RULES, {
    weighted: ['repeat', 'linear', 'greyskull', 'double', 'effort'],
    bodyweight: ['reps', 'effort'],
    timed: ['repeat', 'time'],
    cardio: ['repeat', 'time'],
  });
  const tries = (rule, exercise) => () =>
    nextTarget({ slot: slot({ reps: 5, seconds: 45 }), exercise, rule, history: [], settings: LB });
  assert.throws(tries('double', pushup), /Rule "double" is for weighted exercises, not bodyweight/);
  assert.throws(tries('double', plank), /weighted/);
  for (const exercise of [squat, pushup]) assert.throws(tries('time', exercise), /Rule "time" is for timed or cardio exercises/);
  for (const exercise of [squat, plank, run]) assert.throws(tries('reps', exercise), /Rule "reps" is for bodyweight exercises/);
  for (const exercise of [squat, pushup, plank, run]) assert.doesNotThrow(tries('repeat', exercise));
  assert.doesNotThrow(tries('double', squat));
  assert.doesNotThrow(tries('time', plank));
  assert.doesNotThrow(tries('time', run));
  assert.doesNotThrow(tries('reps', pushup));
  assert.throws(tries('wave', squat), /Unknown rule "wave"/);
});

test('nextTarget: Linear and Greyskull are for weighted exercises only', () => {
  for (const rule of ['linear', 'greyskull']) {
    for (const exercise of [pushup, plank, run]) {
      assert.throws(() => nextTarget({ slot: slot({}), exercise, rule, history: [], settings: LB }), /weighted/);
    }
  }
});

// ── Hit and miss (SPEC §4) ──────────────────────────────────────────

test('setResult: null until done; reps decide weighted and bodyweight', () => {
  const target = { weight: 95, reps: 5, seconds: null, distance: null, amrap: false };
  const done = (values) => ({ target, done: true, ...values });
  assert.equal(setResult({ target, done: false, reps: 5 }, 'weighted'), null);
  assert.equal(setResult(done({ reps: 5 }), 'weighted'), 'hit');
  assert.equal(setResult(done({ reps: 6 }), 'weighted'), 'hit');
  assert.equal(setResult(done({ reps: 4 }), 'weighted'), 'missed');
  assert.equal(setResult(done({ reps: null }), 'bodyweight'), 'missed');
  assert.equal(setResult(done({ reps: 4, weight: 135 }), 'bodyweight'), 'missed', 'weight never makes up for reps');
  assert.equal(setResult(done({ reps: 5, weight: 45 }), 'weighted'), 'hit', 'a lighter weight is still a hit on reps (SPEC §4)');
  assert.equal(setResult({ target: { ...target, amrap: true }, done: true, reps: 9 }, 'weighted'), 'hit', 'AMRAP target is its minimum');
  assert.equal(setResult({ target: { ...target, amrap: true }, done: true, reps: 4 }, 'weighted'), 'missed', 'AMRAP under its minimum');
});

test('setResult: a blank target is a hit', () => {
  assert.equal(setResult({ target: { reps: null }, done: true, reps: 3 }, 'weighted'), 'hit');
  assert.equal(setResult({ target: {}, done: true, reps: null }, 'bodyweight'), 'hit');
});

test('setResult: timed uses seconds; cardio uses distance when targeted, else seconds', () => {
  assert.equal(setResult({ target: { seconds: 45 }, done: true, seconds: 45 }, 'timed'), 'hit');
  assert.equal(setResult({ target: { seconds: 45 }, done: true, seconds: 40 }, 'timed'), 'missed');
  assert.equal(setResult({ target: { seconds: 1200, distance: 3 }, done: true, seconds: 900, distance: 3.1 }, 'cardio'), 'hit');
  assert.equal(setResult({ target: { seconds: 1200, distance: 3 }, done: true, seconds: 1500, distance: 2.9 }, 'cardio'), 'missed');
  assert.equal(setResult({ target: { seconds: 1200, distance: null }, done: true, seconds: 1200, distance: 2 }, 'cardio'), 'hit');
  assert.equal(setResult({ target: { seconds: 1200, distance: null }, done: true, seconds: 1100 }, 'cardio'), 'missed');
});

// One exercise as it's saved after Finish: done sets at `weight` (a number,
// or one per set) with these reps, each aiming for `target` reps. With
// amrap, the last set was the AMRAP one.
function lift(weight, reps, { id = 'Barbell_Squat', unit = 'lb', target = 5, amrap = false } = {}) {
  const weights = Array.isArray(weight) ? weight : reps.map(() => weight);
  return entry(id, reps.map((r, i) => set({
    weight: weights[i], unit, reps: r,
    target: { weight: weights[i], reps: target, seconds: null, distance: null, amrap: amrap && i === reps.length - 1 },
  })));
}
const skippedEntry = (id = 'Barbell_Squat') => entry(id, [], { skipped: true });

test('entryResult: hit when the planned sets are done and every done set hit', () => {
  assert.deepEqual(entryResult(lift(225, [5, 5, 5]), 'weighted', 3).missed, []);
  assert.equal(entryResult(lift(225, [5, 5, 5]), 'weighted', 3).hit, true);
  assert.equal(entryResult(lift(225, [5, 6, 9]), 'weighted', 3).hit, true, 'more reps than the target is a hit');
  assert.equal(entryResult(lift(225, [5, 5, 5, 5]), 'weighted', 3).hit, true, 'an extra set that hit');
  assert.equal(entryResult(lift(225, [5, 5, 7], { amrap: true }), 'weighted', 3).hit, true);
});

test('entryResult: missed sets by number, planned sets not done included', () => {
  assert.deepEqual(entryResult(lift(225, [5, 5, 4]), 'weighted', 3), { hit: false, done: lift(225, [5, 5, 4]).sets, missed: [3] });
  assert.deepEqual(entryResult(lift(225, [5, 3, 5]), 'weighted', 3).missed, [2]);
  assert.deepEqual(entryResult(lift(225, [5, 5]), 'weighted', 3).missed, [3], 'only 2 of 3 done');
  assert.deepEqual(entryResult(lift(225, [4, 5]), 'weighted', 4).missed, [1, 3, 4]);
  assert.deepEqual(entryResult(lift(225, [5, 5, 5, 4]), 'weighted', 3).missed, [4], 'an extra set that missed');
  assert.deepEqual(entryResult(lift(225, [5, 5, 4], { amrap: true }), 'weighted', 3).missed, [3], 'AMRAP under its minimum');
});

test('entryResult: with no plan, only the done sets count; no done sets is never a hit', () => {
  assert.equal(entryResult(lift(225, [5, 5]), 'weighted').hit, true);
  assert.deepEqual(entryResult(lift(225, [5, 4]), 'weighted', null).missed, [2]);
  const notDone = entry('Barbell_Squat', [set({ weight: 225, reps: 5 }, false)]);
  assert.equal(entryResult(notDone, 'weighted').hit, false);
  assert.deepEqual(entryResult(notDone, 'weighted', 1).missed, [1]);
});

// ── Weights and increments ──────────────────────────────────────────

test('workWeight: the heaviest done set, in the current unit', () => {
  assert.equal(workWeight(lift([135, 140, 140], [5, 5, 5]), 'lb'), 140);
  assert.equal(workWeight(lift([140, 135], [5, 5]), 'lb'), 140);
  const withUndone = entry('Barbell_Squat', [set({ weight: 135, reps: 5 }), set({ weight: 185, reps: 5 }, false)]);
  assert.equal(workWeight(withUndone, 'lb'), 135, 'a set not done doesn\'t count');
  assert.equal(workWeight(lift(100, [5], { unit: 'kg' }), 'lb'), 220.5, '220.46 rounded to 0.5');
  assert.equal(workWeight(lift(61.25, [5], { unit: 'kg' }), 'kg'), 61.25, 'same unit kept exactly');
  assert.equal(workWeight(lift([null, 135], [5, 5]), 'lb'), 135);
  assert.equal(workWeight(lift(null, [5, 5]), 'lb'), null);
});

test('sameWeight: equal numbers in one unit; blank is never the same', () => {
  assert.equal(sameWeight(220.5, 220.5), true);
  assert.equal(sameWeight(0.1 + 0.2, 0.3), true);
  assert.equal(sameWeight(220, 220.5), false);
  assert.equal(sameWeight(null, 220), false);
  assert.equal(sameWeight(null, null), false);
});

const bench = { id: 'Barbell_Bench_Press', name: 'Bench press', kind: 'weighted', equipment: 'barbell', region: 'upper' };
const curl = { id: 'Dumbbell_Curl', name: 'Curl', kind: 'weighted', equipment: 'dumbbell', region: 'upper' };

test('incrementFor: by region and unit (SPEC §5)', () => {
  assert.deepEqual(DEFAULT_INCREMENT, { upper: { lb: 2.5, kg: 1.25 }, lower: { lb: 5, kg: 2.5 } });
  assert.equal(incrementFor(slot({}), bench, 'lb'), 2.5);
  assert.equal(incrementFor(slot({}), squat, 'lb'), 5);
  assert.equal(incrementFor(slot({}), bench, 'kg'), 1.25);
  assert.equal(incrementFor(slot({}), squat, 'kg'), 2.5);
  assert.equal(incrementFor(null, squat, 'lb'), 5, 'no slot: the default');
  assert.equal(incrementFor(slot({}), { ...curl, region: undefined }, 'lb'), 2.5, 'no region: the smaller upper jump');
});

test('incrementFor: the slot\'s increment overrides, in its own unit', () => {
  assert.equal(incrementFor(slot({ increment: 10, incrementUnit: 'lb' }), squat, 'lb'), 10);
  assert.equal(incrementFor(slot({ increment: 5, incrementUnit: 'kg' }), bench, 'kg'), 5);
  assert.equal(incrementFor(slot({ increment: 1.25, incrementUnit: 'kg' }), bench, 'kg'), 1.25, 'same unit kept exactly');
  assert.equal(incrementFor(slot({ increment: null }), bench, 'lb'), 2.5);
  assert.equal(incrementFor(slot({ increment: 0, incrementUnit: 'lb' }), bench, 'lb'), 2.5, 'a zero increment falls back to the default');
});

test('incrementFor: an increment in the other unit snaps to 2.5 lb / 1.25 kg (SPEC §5)', () => {
  assert.equal(incrementFor(slot({ increment: 5, incrementUnit: 'lb' }), squat, 'kg'), 2.5); // 2.27 kg
  assert.equal(incrementFor(slot({ increment: 10, incrementUnit: 'lb' }), squat, 'kg'), 5); // 4.54 kg
  assert.equal(incrementFor(slot({ increment: 2.5, incrementUnit: 'kg' }), squat, 'lb'), 5); // 5.51 lb
  assert.equal(incrementFor(slot({ increment: 1.25, incrementUnit: 'kg' }), bench, 'lb'), 2.5); // 2.76 lb
  assert.equal(incrementFor(slot({ increment: 0.1, incrementUnit: 'lb' }), bench, 'kg'), 1.25, 'never less than one step');
});

test('incrementFor: an increment with no unit is read in the current unit', () => {
  assert.equal(incrementFor(slot({ increment: 10 }), squat, 'lb'), 10);
  assert.equal(incrementFor(slot({ increment: 10 }), squat, 'kg'), 10);
});

test('Linear: a slot increment in the other unit converts before adding', () => {
  const t = linear(logged(lift(100, [5, 5, 5], { unit: 'kg' })), { increment: 10, incrementUnit: 'lb' }, { settings: KG });
  assert.equal(t.why, '+5 · hit 3×5 on Sep 26'); // 10 lb = 4.54 kg → 5
  assert.deepEqual(weights(t), [105, 105, 105]);
});

// ── Linear ──────────────────────────────────────────────────────────

// Entries two days apart in routine r1, oldest first and the newest on
// Sep 26, as the history nextTarget gets (newest first).
function logged(...entries) {
  const n = entries.length;
  const sessions = entries.map((e, i) => session(`s${i}`, 'r1', at(2026, 9, 26 - 2 * (n - 1 - i)), [e]));
  return historyFor({ sessions, exerciseId: entries.find((e) => !e.skipped)?.exerciseId ?? 'Barbell_Squat', routineId: 'r1' });
}
const linear = (history, extra = {}, { settings = LB, exercise = squat } = {}) =>
  nextTarget({ slot: slot({ reps: 5, ...extra }), exercise, rule: 'linear', history, settings });
const weights = (t) => t.sets.map((s) => s.weight);

test('Linear, first time: the start weight on every set, no AMRAP', () => {
  const t = linear([], { startWeight: 95, startUnit: 'lb' });
  assert.equal(t.why, 'First time · your start weight');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, weight: 95, reps: 5 })));
  const none = linear([]);
  assert.equal(none.why, 'First time · enter a weight');
  assert.deepEqual(weights(none), [null, null, null]);
});

test('Linear, hit: + the region\'s increment, "+5 · hit 3×5 on Sep 26"', () => {
  const t = linear(logged(lift(225, [5, 5, 5])));
  assert.equal(t.why, '+5 · hit 3×5 on Sep 26');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, weight: 230, reps: 5 })));
  const upper = linear(logged(lift(135, [5, 5, 5], { id: bench.id })), {}, { exercise: bench });
  assert.equal(upper.why, '+2.5 · hit 3×5 on Sep 26');
  assert.deepEqual(weights(upper), [137.5, 137.5, 137.5]);
});

test('Linear, hit in kg: lower + 2.5, upper + 1.25', () => {
  const lower = linear(logged(lift(100, [5, 5, 5], { unit: 'kg' })), {}, { settings: KG });
  assert.equal(lower.why, '+2.5 · hit 3×5 on Sep 26');
  assert.deepEqual(weights(lower), [102.5, 102.5, 102.5]);
  const upper = linear(logged(lift(60, [5, 5, 5], { id: bench.id, unit: 'kg' })), {}, { settings: KG, exercise: bench });
  assert.equal(upper.why, '+1.25 · hit 3×5 on Sep 26');
  assert.deepEqual(weights(upper), [61.25, 61.25, 61.25]);
});

test('Linear: the slot\'s increment overrides the region\'s', () => {
  const t = linear(logged(lift(225, [5, 5, 5])), { increment: 10, incrementUnit: 'lb' });
  assert.equal(t.why, '+10 · hit 3×5 on Sep 26');
  assert.deepEqual(weights(t), [235, 235, 235]);
});

test('Linear: more reps than the target, or an extra set, is still a hit', () => {
  assert.equal(linear(logged(lift(225, [5, 5, 8]))).why, '+5 · hit 3×5 on Sep 26');
  const extra = linear(logged(lift(225, [5, 5, 5, 5])));
  assert.equal(extra.why, '+5 · hit 4×5 on Sep 26');
  assert.equal(extra.sets.length, 3, 'the slot still sets the count');
});

test('Linear, miss: same weight, "Same · missed set 3 on Sep 26 (1 of 3)"', () => {
  const t = linear(logged(lift(225, [5, 5, 4])));
  assert.equal(t.why, 'Same · missed set 3 on Sep 26 (1 of 3)');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, weight: 225, reps: 5 })));
});

test('Linear, second miss in a row: "Same · missed set 3 on Sep 26 (2 of 3)"', () => {
  const t = linear(logged(lift(225, [5, 5, 4]), lift(225, [5, 5, 4])));
  assert.equal(t.why, 'Same · missed set 3 on Sep 26 (2 of 3)');
  assert.deepEqual(weights(t), [225, 225, 225]);
});

test('Linear: fewer sets than planned is a miss', () => {
  assert.equal(linear(logged(lift(225, [5, 5]))).why, 'Same · missed set 3 on Sep 26 (1 of 3)');
  assert.equal(linear(logged(lift(225, [5, 5, 5, 4]))).why, 'Same · missed set 4 on Sep 26 (1 of 3)', 'an extra set that missed');
});

test('Linear: several missed sets are all named', () => {
  assert.equal(linear(logged(lift(225, [5, 3, 3]))).why, 'Same · missed sets 2 and 3 on Sep 26 (1 of 3)');
  assert.equal(linear(logged(lift(225, [4, 4, 4]))).why, 'Same · missed sets 1, 2 and 3 on Sep 26 (1 of 3)');
  assert.equal(linear(logged(lift(225, [5, 4])), { sets: 4 }).why, 'Same · missed sets 2, 3 and 4 on Sep 26 (1 of 3)');
});

test('Linear, third miss in a row at one weight: "Deload −10% · 3 misses at 225"', () => {
  assert.equal(DELOAD_AFTER_MISSES, 3);
  const miss = () => lift(225, [5, 5, 4]);
  const t = linear(logged(miss(), miss(), miss()));
  assert.equal(t.why, 'Deload −10% · 3 misses at 225');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, weight: 200, reps: 5 }))); // 202.5 rounded down
});

test('Linear: lifting the old weight again after a deload and missing deloads again', () => {
  const miss = () => lift(225, [5, 5, 4]);
  const t = linear(logged(miss(), miss(), miss(), miss()));
  assert.equal(t.why, 'Deload −10% · 4 misses at 225');
  assert.deepEqual(weights(t), [200, 200, 200]);
});

test('Linear: misses at another weight, or before a hit, don\'t count towards a deload', () => {
  const at220 = linear(logged(lift(220, [5, 5, 4]), lift(225, [5, 5, 4]), lift(225, [5, 5, 4])));
  assert.equal(at220.why, 'Same · missed set 3 on Sep 26 (2 of 3)');
  const afterHit = linear(logged(lift(225, [5, 5, 4]), lift(225, [5, 5, 5]), lift(225, [5, 5, 4]), lift(225, [5, 5, 4])));
  assert.equal(afterHit.why, 'Same · missed set 3 on Sep 26 (2 of 3)');
  // After a deload, the run starts again at the new weight.
  const afterDeload = linear(logged(lift(225, [4, 4, 4]), lift(225, [4, 4, 4]), lift(225, [4, 4, 4]), lift(200, [5, 5, 4])));
  assert.equal(afterDeload.why, 'Same · missed set 3 on Sep 26 (1 of 3)');
  assert.deepEqual(weights(afterDeload), [200, 200, 200]);
});

test('Linear: skipped sessions aren\'t attempts, so they don\'t break a run of misses', () => {
  const miss = () => lift(225, [5, 5, 4]);
  const t = linear(logged(miss(), skippedEntry(), miss(), skippedEntry(), miss()));
  assert.equal(t.why, 'Deload −10% · 3 misses at 225');
  // A hand-built history that still holds a skipped entry gives the same.
  const handBuilt = [{ sessionId: 'x', date: at(2026, 9, 28), entry: skippedEntry() }, ...logged(miss(), miss(), miss())];
  assert.equal(linear(handBuilt).why, 'Deload −10% · 3 misses at 225');
});

test('Linear: skipped entries are passed over for the last attempt; only skipped means first time', () => {
  const t = linear(logged(lift(225, [5, 5, 5]), skippedEntry()));
  assert.equal(t.why, '+5 · hit 3×5 on Sep 24');
  assert.deepEqual(weights(t), [230, 230, 230]);
  const first = linear(logged(skippedEntry(), skippedEntry()), { startWeight: 95, startUnit: 'lb' });
  assert.equal(first.why, 'First time · your start weight');
  assert.deepEqual(weights(first), [95, 95, 95]);
});

test('Linear deloads round down to 5 lb / 2.5 kg', () => {
  const misses = (w, opts) => logged(lift(w, [5, 5, 4], opts), lift(w, [5, 5, 4], opts), lift(w, [5, 5, 4], opts));
  assert.deepEqual(weights(linear(misses(137.5))), [120, 120, 120]); // 123.75
  const kg = linear(misses(61.25, { id: bench.id, unit: 'kg' }), {}, { settings: KG, exercise: bench });
  assert.deepEqual(weights(kg), [55, 55, 55]); // 55.125
  assert.equal(kg.why, 'Deload −10% · 3 misses at 61.25');
  assert.deepEqual(weights(linear(misses(20, { id: curl.id }), {}, { exercise: curl })), [15, 15, 15]); // 18
  const toBar = linear(misses(50));
  assert.deepEqual(weights(toBar), [45, 45, 45], 'down to the empty bar, no further');
  assert.equal(toBar.why, 'Deload −10% · 3 misses at 50');
});

test('Linear deload stopped by its floor: "Same · can\'t go below 45"', () => {
  const misses = (w, opts) => logged(lift(w, [5, 5, 4], opts), lift(w, [5, 5, 4], opts), lift(w, [5, 5, 4], opts));
  const bar = linear(misses(45));
  assert.equal(bar.why, 'Same · can\'t go below 45');
  assert.deepEqual(weights(bar), [45, 45, 45]);
  assert.equal(linear(misses(20, { unit: 'kg' }), {}, { settings: KG }).why, 'Same · can\'t go below 20');
  const db = linear(misses(5, { id: curl.id }), {}, { exercise: curl });
  assert.equal(db.why, 'Same · can\'t go below 5');
  assert.deepEqual(weights(db), [5, 5, 5]);
  assert.equal(linear(misses(2.5, { id: curl.id, unit: 'kg' }), {}, { settings: KG, exercise: curl }).why, 'Same · can\'t go below 2.5');
});

test('Linear compares weights in the current unit, rounded to 0.5 (SPEC §5)', () => {
  const kgMiss = () => lift(100, [5, 5, 4], { unit: 'kg' });
  // 100 kg reads 220.5 lb, so a miss at 220.5 lb is the third at that weight.
  const lb = linear(logged(kgMiss(), kgMiss(), lift(220.5, [5, 5, 4])));
  assert.equal(lb.why, 'Deload −10% · 3 misses at 220.5');
  assert.deepEqual(weights(lb), [195, 195, 195]); // 198.45
  const kg = linear(logged(kgMiss(), kgMiss(), lift(220.5, [5, 5, 4])), {}, { settings: KG });
  assert.equal(kg.why, 'Deload −10% · 3 misses at 100'); // 220.5 lb = 100.02 kg
  assert.deepEqual(weights(kg), [90, 90, 90]);
  // 220 lb isn't 100 kg.
  assert.equal(linear(logged(kgMiss(), kgMiss(), lift(220, [5, 5, 4]))).why, 'Same · missed set 3 on Sep 26 (1 of 3)');
});

test('Linear: a weight logged in the other unit is converted before adding', () => {
  const t = linear(logged(lift(60, [5, 5, 5], { unit: 'kg' })));
  assert.deepEqual(weights(t), [137.5, 137.5, 137.5]); // 60 kg = 132.5 lb, + 5
  assert.equal(t.why, '+5 · hit 3×5 on Sep 26');
});

test('Linear builds on the weight actually lifted, the heaviest set (SPEC §5)', () => {
  const changed = entry('Barbell_Squat', [1, 2, 3].map(() => set({ weight: 140, reps: 5, target: { weight: 135, reps: 5, amrap: false } })));
  assert.deepEqual(weights(linear(logged(changed))), [145, 145, 145]);
  assert.deepEqual(weights(linear(logged(lift([135, 140, 140], [5, 5, 5])))), [145, 145, 145]);
  assert.deepEqual(weights(linear(logged(lift([135, 135, 140], [5, 5, 4])))), [140, 140, 140], 'a miss stays at the heaviest');
});

test('Linear with no slot: last time\'s sets and reps at the new weight', () => {
  // Added in a session: the targets had no reps, so last time's reps stand in.
  const history = logged(lift(135, [8, 8, 8], { target: null }));
  const t = nextTarget({ slot: null, exercise: squat, rule: 'linear', history, settings: LB });
  assert.equal(t.why, '+5 · hit 3×8 on Sep 26');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, weight: 140, reps: 8 })));
  const first = nextTarget({ slot: null, exercise: squat, rule: 'linear', history: [], settings: LB });
  assert.deepEqual(first, { sets: [blank], why: 'First time · enter a weight' });
});

test('Linear: no weight logged last time leaves the weight blank', () => {
  const t = linear(logged(lift(null, [5, 5, 5])));
  assert.equal(t.why, 'Same as last time · Sep 26');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, reps: 5 })));
});

test('Linear: weights add without floating-point noise', () => {
  const t = linear(logged(lift(61.3, [5, 5, 5], { id: bench.id, unit: 'kg' })), {}, { settings: KG, exercise: bench });
  assert.deepEqual(weights(t), [62.55, 62.55, 62.55]);
});

// ── Greyskull LP ────────────────────────────────────────────────────

const greyskull = (history, extra = {}, { settings = LB, exercise = squat } = {}) =>
  nextTarget({ slot: slot({ reps: 5, ...extra }), exercise, rule: 'greyskull', history, settings });
const amrapLift = (w, reps, opts = {}) => lift(w, reps, { amrap: true, ...opts });

test('Greyskull, first time: 2 × 5 + 1 × 5+ at the start weight', () => {
  const t = greyskull([], { startWeight: 95, startUnit: 'lb' });
  assert.equal(t.why, 'First time · your start weight');
  assert.deepEqual(t.sets, [
    { ...blank, weight: 95, reps: 5 },
    { ...blank, weight: 95, reps: 5 },
    { ...blank, weight: 95, reps: 5, amrap: true },
  ]);
  assert.deepEqual(greyskull([], { sets: 1 }).sets, [{ ...blank, reps: 5, amrap: true }], 'one set: it\'s the AMRAP');
  assert.equal(greyskull([]).why, 'First time · enter a weight');
});

test('Greyskull, hit: + increment, "+5 · AMRAP 7 on Sep 26"', () => {
  const t = greyskull(logged(amrapLift(225, [5, 5, 7])));
  assert.equal(t.why, '+5 · AMRAP 7 on Sep 26');
  assert.deepEqual(t.sets, [
    { ...blank, weight: 230, reps: 5 },
    { ...blank, weight: 230, reps: 5 },
    { ...blank, weight: 230, reps: 5, amrap: true },
  ]);
});

test('Greyskull: AMRAP ≥ 10 jumps twice, "+10 · AMRAP 11 on Sep 26, double jump"', () => {
  assert.equal(DOUBLE_JUMP_REPS, 10);
  const t = greyskull(logged(amrapLift(225, [5, 5, 11])));
  assert.equal(t.why, '+10 · AMRAP 11 on Sep 26, double jump');
  assert.deepEqual(weights(t), [235, 235, 235]);
  const ten = greyskull(logged(amrapLift(225, [5, 5, 10])));
  assert.equal(ten.why, '+10 · AMRAP 10 on Sep 26, double jump');
  assert.deepEqual(weights(ten), [235, 235, 235]);
  const nine = greyskull(logged(amrapLift(225, [5, 5, 9])));
  assert.equal(nine.why, '+5 · AMRAP 9 on Sep 26');
  assert.deepEqual(weights(nine), [230, 230, 230]);
});

test('Greyskull double jump: twice the increment, in either unit', () => {
  const upper = greyskull(logged(amrapLift(135, [5, 5, 12], { id: bench.id })), {}, { exercise: bench });
  assert.equal(upper.why, '+5 · AMRAP 12 on Sep 26, double jump');
  assert.deepEqual(weights(upper), [140, 140, 140]);
  const lowerKg = greyskull(logged(amrapLift(100, [5, 5, 10], { unit: 'kg' })), {}, { settings: KG });
  assert.equal(lowerKg.why, '+5 · AMRAP 10 on Sep 26, double jump');
  assert.deepEqual(weights(lowerKg), [105, 105, 105]);
  const upperKg = greyskull(logged(amrapLift(60, [5, 5, 10], { id: bench.id, unit: 'kg' })), {}, { settings: KG, exercise: bench });
  assert.equal(upperKg.why, '+2.5 · AMRAP 10 on Sep 26, double jump');
  assert.deepEqual(weights(upperKg), [62.5, 62.5, 62.5]);
  const own = greyskull(logged(amrapLift(225, [5, 5, 10])), { increment: 10, incrementUnit: 'lb' });
  assert.equal(own.why, '+20 · AMRAP 10 on Sep 26, double jump');
  assert.deepEqual(weights(own), [245, 245, 245]);
});

test('Greyskull, AMRAP under its minimum: reset −10% straight away, "Reset −10% · AMRAP 4 on Sep 26"', () => {
  const t = greyskull(logged(amrapLift(225, [5, 5, 4])));
  assert.equal(t.why, 'Reset −10% · AMRAP 4 on Sep 26');
  assert.deepEqual(t.sets, [
    { ...blank, weight: 200, reps: 5 },
    { ...blank, weight: 200, reps: 5 },
    { ...blank, weight: 200, reps: 5, amrap: true },
  ]);
});

test('Greyskull: a missed set before the AMRAP resets, even with a big AMRAP', () => {
  const t = greyskull(logged(amrapLift(225, [5, 4, 8])));
  assert.equal(t.why, 'Reset −10% · missed set 2 on Sep 26');
  assert.deepEqual(weights(t), [200, 200, 200]);
  const big = greyskull(logged(amrapLift(225, [5, 4, 12])));
  assert.equal(big.why, 'Reset −10% · missed set 2 on Sep 26', 'missed reps never add load');
  assert.deepEqual(weights(big), [200, 200, 200]);
  assert.equal(greyskull(logged(amrapLift(225, [4, 5, 3]))).why, 'Reset −10% · missed sets 1 and 3 on Sep 26');
});

test('Greyskull: an AMRAP set not done is a miss', () => {
  // Finish dropped the AMRAP set, so only the first two were saved.
  const t = greyskull(logged(lift(225, [5, 5])));
  assert.equal(t.why, 'Reset −10% · missed set 3 on Sep 26');
  assert.deepEqual(weights(t), [200, 200, 200]);
});

test('Greyskull resets round down and stop at the floor', () => {
  const reset = greyskull(logged(amrapLift(137.5, [5, 5, 3])));
  assert.equal(reset.why, 'Reset −10% · AMRAP 3 on Sep 26');
  assert.deepEqual(weights(reset), [120, 120, 120]); // 123.75
  const kg = greyskull(logged(amrapLift(61.25, [5, 5, 3], { id: bench.id, unit: 'kg' })), {}, { settings: KG, exercise: bench });
  assert.deepEqual(weights(kg), [55, 55, 55]); // 55.125
  const bar = greyskull(logged(amrapLift(45, [5, 5, 3])));
  assert.equal(bar.why, 'Same · can\'t go below 45');
  assert.deepEqual(weights(bar), [45, 45, 45]);
  assert.equal(greyskull(logged(amrapLift(20, [5, 5, 3], { unit: 'kg' })), {}, { settings: KG }).why, 'Same · can\'t go below 20');
  assert.equal(greyskull(logged(amrapLift(5, [5, 5, 3], { id: curl.id })), {}, { exercise: curl }).why, 'Same · can\'t go below 5');
});

test('Greyskull with no AMRAP last time (the slot was on another rule): one jump, never two', () => {
  const t = greyskull(logged(lift(225, [5, 5, 12])));
  assert.equal(t.why, '+5 · hit 3×5 on Sep 26');
  assert.deepEqual(weights(t), [230, 230, 230]);
  assert.equal(t.sets[2].amrap, true, 'this time the last set is AMRAP');
});

test('Greyskull: skipped entries are passed over', () => {
  const t = greyskull(logged(amrapLift(225, [5, 5, 7]), skippedEntry()));
  assert.equal(t.why, '+5 · AMRAP 7 on Sep 24');
  assert.deepEqual(weights(t), [230, 230, 230]);
  assert.equal(greyskull(logged(skippedEntry()), { startWeight: 95, startUnit: 'lb' }).why, 'First time · your start weight');
});

test('Greyskull: a weight logged in the other unit is converted first', () => {
  const t = greyskull(logged(amrapLift(100, [5, 5, 6], { unit: 'kg' })));
  assert.equal(t.why, '+5 · AMRAP 6 on Sep 26');
  assert.deepEqual(weights(t), [225.5, 225.5, 225.5]); // 100 kg = 220.5 lb, + 5
});

test('Greyskull: only the last attempt decides; earlier misses don\'t add up', () => {
  const t = greyskull(logged(amrapLift(225, [5, 5, 3]), amrapLift(200, [5, 5, 6])));
  assert.equal(t.why, '+5 · AMRAP 6 on Sep 26');
  assert.deepEqual(weights(t), [205, 205, 205]);
});

// ── Double progression ──────────────────────────────────────────────

// A 3 × 8–12 bench slot by default.
const double = (history, extra = {}, { settings = LB, exercise = bench } = {}) =>
  nextTarget({ slot: slot({ repMin: 8, repMax: 12, ...extra }), exercise, rule: 'double', history, settings });
const press = (w, reps, opts = {}) => lift(w, reps, { id: bench.id, target: 8, ...opts });
const repsOf = (t) => t.sets.map((s) => s.reps);

test('Double, first time: N × the bottom of the range at the start weight', () => {
  const t = double([], { startWeight: 95, startUnit: 'lb' });
  assert.equal(t.why, 'First time · your start weight');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, weight: 95, reps: 8 })));
  const none = double([]);
  assert.equal(none.why, 'First time · enter a weight');
  assert.deepEqual(none.sets, [1, 2, 3].map(() => ({ ...blank, reps: 8 })));
});

test('Double, not every set at the top: same weight, each set last time + 1 capped at the top, "Same weight · got 12/11/10, all sets need 12"', () => {
  const t = double(logged(press(135, [12, 11, 10])));
  assert.equal(t.why, 'Same weight · got 12/11/10, all sets need 12');
  assert.deepEqual(t.sets, [
    { ...blank, weight: 135, reps: 12 },
    { ...blank, weight: 135, reps: 12 },
    { ...blank, weight: 135, reps: 11 },
  ]);
});

test('Double: "3×10" when every set got the same; below the bottom still aims for last time + 1', () => {
  const same = double(logged(press(135, [10, 10, 10])));
  assert.equal(same.why, 'Same weight · got 3×10, all sets need 12');
  assert.deepEqual(repsOf(same), [11, 11, 11]);
  const low = double(logged(press(135, [8, 7, 6])));
  assert.equal(low.why, 'Same weight · got 8/7/6, all sets need 12');
  assert.deepEqual(repsOf(low), [9, 8, 7]);
  assert.deepEqual(weights(low), [135, 135, 135]);
});

test('Double, every set at the top: + increment, reps back to the bottom, "+2.5 · hit 3×12 on Sep 26"', () => {
  const t = double(logged(press(135, [12, 12, 12])));
  assert.equal(t.why, '+2.5 · hit 3×12 on Sep 26');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, weight: 137.5, reps: 8 })));
  const over = double(logged(press(135, [14, 13, 12])));
  assert.equal(over.why, '+2.5 · hit 3×12 on Sep 26', 'above the top counts as the top');
  assert.deepEqual(weights(over), [137.5, 137.5, 137.5]);
  const lower = double(logged(lift(225, [12, 12, 12])), {}, { exercise: squat });
  assert.equal(lower.why, '+5 · hit 3×12 on Sep 26');
  assert.deepEqual(weights(lower), [230, 230, 230]);
});

test('Double: kg increments and the slot\'s own increment', () => {
  const kg = double(logged(press(60, [12, 12, 12], { unit: 'kg' })), {}, { settings: KG });
  assert.equal(kg.why, '+1.25 · hit 3×12 on Sep 26');
  assert.deepEqual(weights(kg), [61.25, 61.25, 61.25]);
  const kgLower = double(logged(lift(100, [12, 12, 12], { unit: 'kg' })), {}, { settings: KG, exercise: squat });
  assert.equal(kgLower.why, '+2.5 · hit 3×12 on Sep 26');
  assert.deepEqual(weights(kgLower), [102.5, 102.5, 102.5]);
  const own = double(logged(press(135, [12, 12, 12])), { increment: 5, incrementUnit: 'lb' });
  assert.equal(own.why, '+5 · hit 3×12 on Sep 26');
  assert.deepEqual(weights(own), [140, 140, 140]);
});

test('Double: missed reps never add load; every planned set has to reach the top', () => {
  const one = double(logged(press(135, [12, 12, 11])));
  assert.equal(one.why, 'Same weight · got 12/12/11, all sets need 12');
  assert.deepEqual(weights(one), [135, 135, 135]);
  assert.deepEqual(repsOf(one), [12, 12, 12]);
  const short = double(logged(press(135, [12, 12])));
  assert.equal(short.why, 'Same weight · got 12/12/–, all sets need 12', 'a planned set not done');
  assert.deepEqual(short.sets, [1, 2, 3].map(() => ({ ...blank, weight: 135, reps: 12 })));
  const extra = double(logged(press(135, [12, 12, 12, 10])));
  assert.equal(extra.why, 'Same weight · got 12/12/12/10, all sets need 12', 'an extra set below the top');
  assert.deepEqual(repsOf(extra), [12, 12, 12], 'the slot still sets the count');
});

test('Double: 3 sessions at one weight without total reps rising deload −10%, reps to the bottom', () => {
  const t = double(logged(press(135, [10, 9, 8]), press(135, [10, 9, 8]), press(135, [9, 9, 8])));
  assert.equal(t.why, 'Deload −10% · 3 sessions at 135 without more reps');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, weight: 120, reps: 8 }))); // 121.5 rounded down
});

test('Double: total reps rising starts the count again; it has to beat the best so far', () => {
  // 27 → 28 → 28: two sessions since the best.
  const rose = double(logged(press(135, [10, 9, 8]), press(135, [10, 10, 8]), press(135, [10, 10, 8])));
  assert.equal(rose.why, 'Same weight · got 10/10/8, all sets need 12');
  assert.deepEqual(repsOf(rose), [11, 11, 9]);
  // 27 → 28 → 27 → 28: matching the best isn't rising.
  const matched = double(logged(press(135, [10, 9, 8]), press(135, [10, 10, 8]), press(135, [10, 9, 8]), press(135, [10, 10, 8])));
  assert.equal(matched.why, 'Deload −10% · 3 sessions at 135 without more reps');
  // 27 → 25 → 26: up on last time, but not on the best.
  const dipped = double(logged(press(135, [10, 9, 8]), press(135, [9, 8, 8]), press(135, [9, 9, 8])));
  assert.equal(dipped.why, 'Deload −10% · 3 sessions at 135 without more reps');
  // Two sessions aren't enough.
  const two = double(logged(press(135, [10, 9, 8]), press(135, [10, 9, 8])));
  assert.equal(two.why, 'Same weight · got 10/9/8, all sets need 12');
});

test('Double: another weight ends the run; skipped sessions don\'t', () => {
  const moved = double(logged(press(130, [10, 9, 8]), press(135, [10, 9, 8]), press(135, [10, 9, 8])));
  assert.equal(moved.why, 'Same weight · got 10/9/8, all sets need 12');
  const skips = double(logged(
    press(135, [10, 9, 8]), skippedEntry(bench.id), press(135, [10, 9, 8]), skippedEntry(bench.id), press(135, [10, 9, 8]),
  ));
  assert.equal(skips.why, 'Deload −10% · 3 sessions at 135 without more reps');
  // After a deload, the count starts again at the new weight.
  const after = double(logged(press(135, [10, 9, 8]), press(135, [10, 9, 8]), press(135, [10, 9, 8]), press(120, [9, 8, 8])));
  assert.equal(after.why, 'Same weight · got 9/8/8, all sets need 12');
  assert.deepEqual(weights(after), [120, 120, 120]);
});

test('Double compares weights in the current unit, rounded to 0.5 (SPEC §5)', () => {
  const kgStall = () => lift(100, [10, 9, 8], { unit: 'kg', target: 8 });
  // 100 kg reads 220.5 lb, so a third stalled session at 220.5 lb deloads.
  const t = double(logged(kgStall(), kgStall(), lift(220.5, [10, 9, 8], { target: 8 })), {}, { exercise: squat });
  assert.equal(t.why, 'Deload −10% · 3 sessions at 220.5 without more reps');
  assert.deepEqual(weights(t), [195, 195, 195]); // 198.45
});

test('Double deload stopped by its floor keeps the weight; reps still go back to the bottom', () => {
  const stall = (w, opts) => logged(press(w, [10, 9, 8], opts), press(w, [10, 9, 8], opts), press(w, [10, 9, 8], opts));
  const bar = double(stall(45));
  assert.equal(bar.why, 'Same · can\'t go below 45');
  assert.deepEqual(bar.sets, [1, 2, 3].map(() => ({ ...blank, weight: 45, reps: 8 })));
  const db = double(stall(5, { id: curl.id }), {}, { exercise: curl });
  assert.equal(db.why, 'Same · can\'t go below 5');
  assert.deepEqual(weights(db), [5, 5, 5]);
});

test('Double builds on the weight actually lifted, the heaviest set, in the current unit', () => {
  assert.deepEqual(weights(double(logged(press([130, 135, 135], [12, 12, 12])))), [137.5, 137.5, 137.5]);
  assert.deepEqual(weights(double(logged(press([130, 135, 135], [12, 11, 10])))), [135, 135, 135]);
  const kg = double(logged(press(60, [12, 12, 12], { unit: 'kg' })));
  assert.deepEqual(weights(kg), [135, 135, 135]); // 60 kg = 132.5 lb, + 2.5
});

test('Double with no rep range: the slot\'s reps are both ends', () => {
  const plain = (history) => nextTarget({ slot: slot({ reps: 5 }), exercise: bench, rule: 'double', history, settings: LB });
  assert.deepEqual(repsOf(plain([])), [5, 5, 5]);
  const top = plain(logged(press(135, [5, 5, 5])));
  assert.equal(top.why, '+2.5 · hit 3×5 on Sep 26');
  assert.deepEqual(top.sets, [1, 2, 3].map(() => ({ ...blank, weight: 137.5, reps: 5 })));
  const miss = plain(logged(press(135, [5, 5, 4])));
  assert.equal(miss.why, 'Same weight · got 5/5/4, all sets need 5');
  assert.deepEqual(repsOf(miss), [5, 5, 5]);
});

test('Double falls back to Repeat with no range to aim for or no weight to build on', () => {
  const history = logged(press(135, [10, 9, 8]));
  const noSlot = nextTarget({ slot: null, exercise: bench, rule: 'double', history, settings: LB });
  assert.equal(noSlot.why, 'Same as last time · Sep 26');
  assert.deepEqual(noSlot.sets.map((s) => [s.weight, s.reps]), [[135, 10], [135, 9], [135, 8]]);
  const noReps = nextTarget({ slot: slot({}), exercise: bench, rule: 'double', history, settings: LB });
  assert.equal(noReps.why, 'Same as last time · Sep 26');
  const noWeight = double(logged(press(null, [10, 9, 8])));
  assert.equal(noWeight.why, 'Same as last time · Sep 26');
  assert.deepEqual(noWeight.sets.map((s) => [s.weight, s.reps]), [[null, 10], [null, 9], [null, 8]]);
  const first = nextTarget({ slot: null, exercise: bench, rule: 'double', history: [], settings: LB });
  assert.deepEqual(first, { sets: [blank], why: 'First time · enter a weight' });
});

test('Double: skipped entries are passed over; only skipped means first time', () => {
  const t = double(logged(press(135, [12, 12, 12]), skippedEntry(bench.id)));
  assert.equal(t.why, '+2.5 · hit 3×12 on Sep 24');
  assert.deepEqual(weights(t), [137.5, 137.5, 137.5]);
  assert.equal(double(logged(skippedEntry(bench.id)), { startWeight: 95, startUnit: 'lb' }).why, 'First time · your start weight');
});

// ── Add time ────────────────────────────────────────────────────────

// A timed (or cardio) exercise as saved: one done set per time, each aiming
// for `target` seconds (one for all, or one per set).
function timedLift(seconds, { id = 'Plank', target = 45, weight = null, unit = 'lb', distance = null } = {}) {
  const targets = Array.isArray(target) ? target : seconds.map(() => target);
  return entry(id, seconds.map((s, i) => set({
    seconds: s, weight, unit, distance,
    target: { weight, reps: null, seconds: targets[i], distance: null, amrap: false },
  })));
}
const runLog = (seconds, opts = {}) => timedLift(seconds, { id: run.id, target: 1200, ...opts });
// A 3 × 45 s plank slot, and a 1 × 20 min run slot.
const addTime = (history, extra = {}, { settings = LB, exercise = plank } = {}) =>
  nextTarget({ slot: slot({ seconds: 45, ...extra }), exercise, rule: 'time', history, settings });
const addRun = (history, extra = {}) => addTime(history, { sets: 1, seconds: 1200, ...extra }, { exercise: run });
const secondsOf = (t) => t.sets.map((s) => s.seconds);

test('Add time, first time: the slot\'s seconds (timed) or minutes (cardio)', () => {
  const t = addTime([]);
  assert.equal(t.why, 'First time');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, seconds: 45 })));
  const loaded = addTime([], { startWeight: 25, startUnit: 'lb' });
  assert.equal(loaded.why, 'First time · your start weight');
  assert.deepEqual(loaded.sets[0], { ...blank, weight: 25, seconds: 45 });
  const r = addRun([]);
  assert.equal(r.why, 'First time');
  assert.deepEqual(r.sets, [{ ...blank, seconds: 1200 }]);
});

test('Add time, timed hit: + 5 s every set, "+5 s · held 3×45 s"', () => {
  assert.deepEqual(ADD_TIME, { timed: 5, cardio: 60 });
  const t = addTime(logged(timedLift([45, 45, 45])));
  assert.equal(t.why, '+5 s · held 3×45 s');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, seconds: 50 })));
});

test('Add time builds on the targets, carries each set\'s weight, and keeps per-set targets', () => {
  const longer = addTime(logged(timedLift([60, 50, 45])));
  assert.equal(longer.why, '+5 s · held 3×45 s');
  assert.deepEqual(secondsOf(longer), [50, 50, 50], 'holding past the target adds 5 s to the target');
  const loaded = addTime(logged(timedLift([45, 45, 45], { weight: 25 })));
  assert.deepEqual(loaded.sets, [1, 2, 3].map(() => ({ ...blank, weight: 25, seconds: 50 })));
  const kg = addTime(logged(timedLift([45, 45, 45], { weight: 10, unit: 'kg' })));
  assert.deepEqual(weights(kg), [22, 22, 22]); // 10 kg = 22.05 lb
  const mixed = addTime(logged(timedLift([50, 45, 45], { target: [50, 45, 45] })));
  assert.equal(mixed.why, '+5 s · held 50/45/45 s');
  assert.deepEqual(secondsOf(mixed), [55, 50, 50]);
  const one = addTime(logged(timedLift([60], { target: 60 })), { sets: 1 });
  assert.equal(one.why, '+5 s · held 60 s');
  assert.deepEqual(secondsOf(one), [65]);
});

test('Add time, cardio hit: + 60 s, distance blank, "+60 s · hit 20:00"', () => {
  const t = addRun(logged(runLog([1200], { distance: 3.1 })));
  assert.equal(t.why, '+60 s · hit 20:00');
  assert.deepEqual(t.sets, [{ ...blank, seconds: 1260 }]);
  const two = addTime(logged(runLog([600, 600], { target: 600 })), { sets: 2, seconds: 600 }, { exercise: run });
  assert.equal(two.why, '+60 s · hit 2×10:00');
  assert.deepEqual(secondsOf(two), [660, 660]);
});

test('Add time, miss: same targets, "Same · missed set 3 on Sep 26 (1 of 3)"', () => {
  const t = addTime(logged(timedLift([45, 45, 40])));
  assert.equal(t.why, 'Same · missed set 3 on Sep 26 (1 of 3)');
  assert.deepEqual(secondsOf(t), [45, 45, 45]);
  assert.equal(addTime(logged(timedLift([45, 45]))).why, 'Same · missed set 3 on Sep 26 (1 of 3)', 'only 2 of 3 done');
  assert.equal(addTime(logged(timedLift([45, 40, 45]), timedLift([45, 45, 40]))).why, 'Same · missed set 3 on Sep 26 (2 of 3)');
  const r = addRun(logged(runLog([1100])));
  assert.equal(r.why, 'Same · missed set 1 on Sep 26 (1 of 3)');
  assert.deepEqual(r.sets, [{ ...blank, seconds: 1200 }]);
});

test('Add time, third miss in a row: −10% time, "Deload −10% · 3 misses at 45 s"', () => {
  const miss = () => timedLift([45, 45, 40]);
  const t = addTime(logged(miss(), miss(), miss()));
  assert.equal(t.why, 'Deload −10% · 3 misses at 45 s');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, seconds: 40 }))); // 40.5 rounded down
  const runMiss = () => runLog([1100]);
  const r = addRun(logged(runMiss(), runMiss(), runMiss()));
  assert.equal(r.why, 'Deload −10% · 3 misses at 20:00');
  assert.deepEqual(r.sets, [{ ...blank, seconds: 1080 }]);
});

test('Add time deloads round down to 5 s and stop at 5 s', () => {
  const misses = (target) => logged(...[1, 2, 3].map(() => timedLift([target, target, target - 1], { target })));
  const odd = addTime(misses(47));
  assert.equal(odd.why, 'Deload −10% · 3 misses at 47 s');
  assert.deepEqual(secondsOf(odd), [40, 40, 40]); // 42.3
  assert.deepEqual(secondsOf(addTime(misses(30))), [25, 25, 25]); // 27
  assert.deepEqual(secondsOf(addTime(misses(10))), [5, 5, 5]); // 9
  const floor = addTime(misses(5));
  assert.equal(floor.why, 'Same · can\'t go below 5 s');
  assert.deepEqual(secondsOf(floor), [5, 5, 5]);
});

test('Add time: a hit or another target ends a run of misses; skipped sessions don\'t', () => {
  const miss = (target = 45) => timedLift([target, target, target - 5], { target });
  assert.equal(addTime(logged(miss(), timedLift([45, 45, 45]), miss(), miss())).why, 'Same · missed set 3 on Sep 26 (2 of 3)');
  assert.equal(addTime(logged(miss(50), miss(), miss())).why, 'Same · missed set 3 on Sep 26 (2 of 3)');
  const skips = addTime(logged(miss(), skippedEntry('Plank'), miss(), skippedEntry('Plank'), miss()));
  assert.equal(skips.why, 'Deload −10% · 3 misses at 45 s');
  // After a deload, the run starts again at the new target.
  assert.equal(addTime(logged(miss(), miss(), miss(), miss(40))).why, 'Same · missed set 3 on Sep 26 (1 of 3)');
});

test('Add time: skipped entries are passed over; only skipped means first time', () => {
  const t = addTime(logged(timedLift([45, 45, 45]), skippedEntry('Plank')));
  assert.equal(t.why, '+5 s · held 3×45 s');
  assert.deepEqual(secondsOf(t), [50, 50, 50]);
  assert.equal(addTime(logged(skippedEntry('Plank'))).why, 'First time');
});

// ── Add reps ────────────────────────────────────────────────────────

// Push-ups as saved: one done set per reps value, each aiming for `target`
// reps (one for all, or one per set).
function bwLift(reps, { target = 10, weight = null, unit = 'lb' } = {}) {
  const targets = Array.isArray(target) ? target : reps.map(() => target);
  return entry('Pushups', reps.map((r, i) => set({
    reps: r, weight, unit,
    target: { weight, reps: targets[i], seconds: null, distance: null, amrap: false },
  })));
}
// A 3 × 10 push-up slot.
const addReps = (history, extra = {}) =>
  nextTarget({ slot: slot({ reps: 10, ...extra }), exercise: pushup, rule: 'reps', history, settings: LB });

test('Add reps, first time: the slot\'s reps, optional added weight', () => {
  const t = addReps([]);
  assert.equal(t.why, 'First time');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, reps: 10 })));
  const loaded = addReps([], { startWeight: 25, startUnit: 'lb' });
  assert.equal(loaded.why, 'First time · your start weight');
  assert.deepEqual(loaded.sets[0], { ...blank, weight: 25, reps: 10 });
});

test('Add reps, hit: + 1 rep every set, "+1 · hit 3×10 on Sep 26"', () => {
  assert.equal(ADD_REPS, 1);
  const t = addReps(logged(bwLift([10, 10, 10])));
  assert.equal(t.why, '+1 · hit 3×10 on Sep 26');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, reps: 11 })));
  const more = addReps(logged(bwLift([15, 12, 10])));
  assert.equal(more.why, '+1 · hit 3×10 on Sep 26');
  assert.deepEqual(repsOf(more), [11, 11, 11], 'one rep on the target, not on what was done');
  const loaded = addReps(logged(bwLift([10, 10, 10], { weight: 25 })));
  assert.deepEqual(loaded.sets, [1, 2, 3].map(() => ({ ...blank, weight: 25, reps: 11 })));
  const mixed = addReps(logged(bwLift([12, 10, 9], { target: [12, 10, 9] })));
  assert.equal(mixed.why, '+1 · hit 12/10/9 on Sep 26');
  assert.deepEqual(repsOf(mixed), [13, 11, 10]);
});

test('Add reps, miss: same reps, "Same · missed set 3 on Sep 26 (1 of 3)"', () => {
  const t = addReps(logged(bwLift([10, 10, 8])));
  assert.equal(t.why, 'Same · missed set 3 on Sep 26 (1 of 3)');
  assert.deepEqual(repsOf(t), [10, 10, 10]);
  assert.equal(addReps(logged(bwLift([10, 8, 10]), bwLift([10, 10, 8]))).why, 'Same · missed set 3 on Sep 26 (2 of 3)');
});

test('Add reps, third miss in a row: −10% reps, "Deload −10% · 3 misses at 10 reps"', () => {
  const miss = (target = 10) => bwLift([target, target, target - 1], { target });
  const t = addReps(logged(miss(), miss(), miss()));
  assert.equal(t.why, 'Deload −10% · 3 misses at 10 reps');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, reps: 9 })));
  assert.deepEqual(repsOf(addReps(logged(miss(12), miss(12), miss(12)))), [10, 10, 10]); // 10.8 rounded down
  assert.deepEqual(repsOf(addReps(logged(miss(20), miss(20), miss(20)))), [18, 18, 18]);
  // After a deload, the run starts again at the new target.
  assert.equal(addReps(logged(miss(), miss(), miss(), miss(9))).why, 'Same · missed set 3 on Sep 26 (1 of 3)');
});

test('deloadReps: −10% rounded down, at least one rep fewer, never below 1', () => {
  assert.equal(deloadReps(12), 10); // 10.8
  assert.equal(deloadReps(10), 9);
  assert.equal(deloadReps(20), 18);
  assert.equal(deloadReps(5), 4); // 4.5
  assert.equal(deloadReps(3), 2); // 2.7
  assert.equal(deloadReps(2), 1);
  assert.equal(deloadReps(1), 1);
});

test('Add reps deload stopped at 1 rep: "Same · can\'t go below 1 rep"', () => {
  const ones = addReps(logged(...[1, 2, 3].map(() => bwLift([1, 1, 0], { target: 1 }))));
  assert.equal(ones.why, 'Same · can\'t go below 1 rep');
  assert.deepEqual(repsOf(ones), [1, 1, 1]);
  const twos = addReps(logged(...[1, 2, 3].map(() => bwLift([2, 2, 1], { target: 2 }))));
  assert.equal(twos.why, 'Deload −10% · 3 misses at 2 reps');
  assert.deepEqual(repsOf(twos), [1, 1, 1]);
});

test('Add reps: skipped entries are passed over and don\'t break a run of misses', () => {
  const t = addReps(logged(bwLift([10, 10, 10]), skippedEntry('Pushups')));
  assert.equal(t.why, '+1 · hit 3×10 on Sep 24');
  const miss = () => bwLift([10, 10, 9]);
  assert.equal(addReps(logged(miss(), skippedEntry('Pushups'), miss(), miss())).why, 'Deload −10% · 3 misses at 10 reps');
  assert.equal(addReps(logged(skippedEntry('Pushups'))).why, 'First time');
});

// ── Planned sets: changing a slot's set count (SPEC §4) ─────────────

// An entry that saved its set count when its session started.
const planned = (n, e) => ({ ...e, planned: n });

test('plannedSets: the entry\'s own count, else the slot\'s, else none', () => {
  const old = lift(225, [5, 5, 5]);
  assert.equal(plannedSets(planned(3, old), slot({ sets: 4 })), 3);
  assert.equal(plannedSets(planned(3, old), null), 3);
  assert.equal(plannedSets(old, slot({ sets: 4 })), 4);
  assert.equal(plannedSets(old), null);
});

test('Linear: a perfect 3×5, then a 4-set plan, goes up', () => {
  const t = linear(logged(planned(3, lift(225, [5, 5, 5]))), { sets: 4 });
  assert.equal(t.why, '+5 · hit 3×5 on Sep 26');
  assert.deepEqual(weights(t), [230, 230, 230, 230], 'the slot sets the next count');
});

test('Linear: lowering the count doesn\'t turn a miss into a hit', () => {
  const short = linear(logged(planned(4, lift(225, [5, 5, 5]))), { sets: 3 });
  assert.equal(short.why, 'Same · missed set 4 on Sep 26 (1 of 3)');
  assert.deepEqual(weights(short), [225, 225, 225]);
  const hit = linear(logged(planned(4, lift(225, [5, 5, 5, 5]))), { sets: 3 });
  assert.equal(hit.why, '+5 · hit 4×5 on Sep 26');
  assert.deepEqual(weights(hit), [230, 230, 230]);
});

test('Linear: a real missed set is still a miss after the count goes up', () => {
  const low = linear(logged(planned(3, lift(225, [5, 5, 4]))), { sets: 4 });
  assert.equal(low.why, 'Same · missed set 3 on Sep 26 (1 of 3)', 'only the set that missed, not set 4');
  assert.deepEqual(weights(low), [225, 225, 225, 225]);
  const notDone = linear(logged(planned(3, lift(225, [5, 5]))), { sets: 4 });
  assert.equal(notDone.why, 'Same · missed set 3 on Sep 26 (1 of 3)');
});

test('Linear: a streak across a change judges each entry by its own count', () => {
  // A hit at 3 sets ends the run, though the plan now has 4.
  const afterHit = linear(logged(
    planned(3, lift(225, [5, 5, 4])), planned(3, lift(225, [5, 5, 5])),
    planned(4, lift(225, [5, 5, 5, 4])), planned(4, lift(225, [5, 5, 5, 4])),
  ), { sets: 4 });
  assert.equal(afterHit.why, 'Same · missed set 4 on Sep 26 (2 of 3)');
  assert.deepEqual(weights(afterHit), [225, 225, 225, 225]);
  // Misses on both sides of the change add up, whichever way it went.
  const raised = linear(logged(
    planned(3, lift(225, [5, 5])), planned(3, lift(225, [5, 5, 4])), planned(4, lift(225, [5, 5, 5])),
  ), { sets: 4 });
  assert.equal(raised.why, 'Deload −10% · 3 misses at 225');
  assert.deepEqual(weights(raised), [200, 200, 200, 200]);
  const lowered = linear(logged(
    planned(4, lift(225, [5, 5, 5])), planned(4, lift(225, [5, 5, 5])), planned(3, lift(225, [5, 5, 4])),
  ), { sets: 3 });
  assert.equal(lowered.why, 'Deload −10% · 3 misses at 225');
});

test('Planned sets: old entries use the slot\'s current count, also beside newer ones', () => {
  assert.equal(linear(logged(lift(225, [5, 5, 5])), { sets: 4 }).why, 'Same · missed set 4 on Sep 26 (1 of 3)');
  assert.equal(linear(logged(lift(225, [5, 5, 5])), { sets: 3 }).why, '+5 · hit 3×5 on Sep 26');
  const mixed = linear(logged(lift(225, [5, 5, 5]), planned(3, lift(225, [5, 5, 4]))), { sets: 4 });
  assert.equal(mixed.why, 'Same · missed set 3 on Sep 26 (2 of 3)', 'the old entry is short of 4');
});

test('Planned sets: with no slot, an entry that has a count is judged by it', () => {
  const next = (e) => nextTarget({ exercise: squat, rule: 'linear', history: logged(e), settings: LB });
  const t = next(planned(3, lift(225, [5, 5])));
  assert.equal(t.why, 'Same · missed set 3 on Sep 26 (1 of 3)');
  assert.deepEqual(weights(t), [225, 225], 'last time\'s count still comes next');
  assert.equal(next(lift(225, [5, 5])).why, '+5 · hit 2×5 on Sep 26');
});

test('Greyskull: raising or lowering the count never changes how last time went', () => {
  const raised = greyskull(logged(planned(3, amrapLift(225, [5, 5, 7]))), { sets: 4 });
  assert.equal(raised.why, '+5 · AMRAP 7 on Sep 26');
  assert.deepEqual(raised.sets.map((s) => [s.weight, s.amrap]), [[230, false], [230, false], [230, false], [230, true]]);
  const jump = greyskull(logged(planned(3, amrapLift(225, [5, 5, 11]))), { sets: 4 });
  assert.equal(jump.why, '+10 · AMRAP 11 on Sep 26, double jump');
  const amrapMiss = greyskull(logged(planned(3, amrapLift(225, [5, 5, 4]))), { sets: 4 });
  assert.equal(amrapMiss.why, 'Reset −10% · AMRAP 4 on Sep 26', 'a real miss still resets');
  const lowered = greyskull(logged(planned(4, lift(225, [5, 5, 5]))), { sets: 3 });
  assert.equal(lowered.why, 'Reset −10% · missed set 4 on Sep 26');
  assert.deepEqual(lowered.sets.map((s) => [s.weight, s.amrap]), [[200, false], [200, false], [200, true]]);
});

test('Double: the top check and why line use the count planned last time', () => {
  const raised = double(logged(planned(3, press(135, [12, 12, 12]))), { sets: 4 });
  assert.equal(raised.why, '+2.5 · hit 3×12 on Sep 26');
  assert.deepEqual(raised.sets, [1, 2, 3, 4].map(() => ({ ...blank, weight: 137.5, reps: 8 })));
  const same = double(logged(planned(3, press(135, [10, 10, 10]))), { sets: 4 });
  assert.equal(same.why, 'Same weight · got 3×10, all sets need 12', 'no "–" for the new set');
  assert.deepEqual(repsOf(same), [11, 11, 11, 11]);
  const missed = double(logged(planned(3, press(135, [12, 12]))), { sets: 4 });
  assert.equal(missed.why, 'Same weight · got 12/12/–, all sets need 12');
  const lowered = double(logged(planned(4, press(135, [12, 12, 12]))), { sets: 3 });
  assert.equal(lowered.why, 'Same weight · got 12/12/12/–, all sets need 12');
  assert.deepEqual(weights(lowered), [135, 135, 135]);
  const old = double(logged(press(135, [12, 12, 12])), { sets: 4 });
  assert.equal(old.why, 'Same weight · got 12/12/12/–, all sets need 12', 'no saved count: the slot\'s');
});

test('Double: a change in planned sets starts the stall count again', () => {
  // Lowered: the total falls (40 → 30 → 33), but reps per set went up.
  const lowered = double(logged(
    planned(4, press(135, [10, 10, 10, 10])), planned(3, press(135, [10, 10, 10])), planned(3, press(135, [11, 11, 11])),
  ), { sets: 3 });
  assert.equal(lowered.why, 'Same weight · got 3×11, all sets need 12');
  assert.deepEqual(lowered.sets, [1, 2, 3].map(() => ({ ...blank, weight: 135, reps: 12 })));
  // Sessions before the change don't count, whichever way it went.
  const flat3 = () => planned(3, press(135, [10, 10, 10]));
  const flat4 = () => planned(4, press(135, [10, 10, 10, 10]));
  assert.equal(double(logged(flat4(), flat4(), flat3(), flat3()), { sets: 3 }).why, 'Same weight · got 3×10, all sets need 12');
  assert.equal(double(logged(flat3(), flat3(), flat4(), flat4()), { sets: 4 }).why, 'Same weight · got 4×10, all sets need 12');
  // Three at the new count still deload.
  const why = 'Deload −10% · 3 sessions at 135 without more reps';
  assert.equal(double(logged(flat4(), flat3(), flat3(), flat3()), { sets: 3 }).why, why);
  assert.equal(double(logged(flat3(), flat4(), flat4(), flat4()), { sets: 4 }).why, why);
});

test('Double: only the counts sessions were planned with can end a stall', () => {
  const why = 'Deload −10% · 3 sessions at 135 without more reps';
  const flat = () => press(135, [10, 10, 10]);
  // Changing the slot alone doesn't; nor does a set more or fewer mid-session.
  const slotOnly = double(logged(planned(3, flat()), planned(3, flat()), planned(3, flat())), { sets: 4 });
  assert.equal(slotOnly.why, why);
  assert.deepEqual(slotOnly.sets, [1, 2, 3, 4].map(() => ({ ...blank, weight: 120, reps: 8 })));
  const short = double(logged(planned(3, flat()), planned(3, press(135, [10, 10])), planned(3, flat())));
  assert.equal(short.why, why);
  // Old entries count as the slot's current sets.
  assert.equal(double(logged(flat(), flat(), planned(3, flat()))).why, why);
  assert.equal(double(logged(flat(), flat(), planned(3, flat())), { sets: 4 }).why, 'Same weight · got 3×10, all sets need 12');
});

test('Add time: raising or lowering the count, and a streak across it', () => {
  const raised = addTime(logged(planned(3, timedLift([45, 45, 45]))), { sets: 4 });
  assert.equal(raised.why, '+5 s · held 3×45 s');
  assert.deepEqual(secondsOf(raised), [50, 50, 50, 50]);
  const lowered = addTime(logged(planned(4, timedLift([45, 45, 45]))), { sets: 3 });
  assert.equal(lowered.why, 'Same · missed set 4 on Sep 26 (1 of 3)');
  assert.deepEqual(secondsOf(lowered), [45, 45, 45]);
  const streak = addTime(logged(
    planned(3, timedLift([45, 45, 45])), planned(4, timedLift([45, 45, 45])), planned(4, timedLift([45, 45, 45, 40])),
  ), { sets: 4 });
  assert.equal(streak.why, 'Same · missed set 4 on Sep 26 (2 of 3)', 'the hit at 3 sets ends the run');
  const cardio = addRun(logged(planned(1, runLog([1200]))), { sets: 2 });
  assert.equal(cardio.why, '+60 s · hit 20:00');
  assert.deepEqual(secondsOf(cardio), [1260, 1260]);
});

test('Add reps: raising or lowering the count, and a streak across it', () => {
  const raised = addReps(logged(planned(3, bwLift([10, 10, 10]))), { sets: 4 });
  assert.equal(raised.why, '+1 · hit 3×10 on Sep 26');
  assert.deepEqual(repsOf(raised), [11, 11, 11, 11]);
  const lowered = addReps(logged(planned(4, bwLift([10, 10, 10]))), { sets: 3 });
  assert.equal(lowered.why, 'Same · missed set 4 on Sep 26 (1 of 3)');
  assert.deepEqual(repsOf(lowered), [10, 10, 10]);
  const streak = addReps(logged(
    planned(3, bwLift([10, 10, 10])), planned(4, bwLift([10, 10, 10])), planned(4, bwLift([10, 10, 10, 9])),
  ), { sets: 4 });
  assert.equal(streak.why, 'Same · missed set 4 on Sep 26 (2 of 3)', 'the hit at 3 sets ends the run');
});

// ── Rule resolution ─────────────────────────────────────────────────

const routine = (rule) => ({ id: 'r1', name: '', active: true, rule, workouts: [] });

test('resolveRule: the slot\'s override, else the routine\'s rule', () => {
  for (const rule of ['repeat', 'linear', 'greyskull', 'double']) {
    assert.equal(resolveRule({ slot: slot({}), routine: routine(rule), exercise: squat }), rule);
  }
  assert.equal(resolveRule({ slot: slot({ rule: 'double' }), routine: routine('linear'), exercise: squat }), 'double');
  assert.equal(resolveRule({ slot: slot({ rule: 'repeat' }), routine: routine('greyskull'), exercise: squat }), 'repeat');
  assert.equal(resolveRule({ slot: null, routine: routine('greyskull'), exercise: squat }), 'greyskull', 'added in a session');
});

test('resolveRule: bodyweight always uses Add reps, whatever the routine or slot says', () => {
  for (const rule of ['repeat', 'linear', 'greyskull', 'double', 'time']) {
    assert.equal(resolveRule({ slot: slot({}), routine: routine(rule), exercise: pushup }), 'reps', rule);
    assert.equal(resolveRule({ slot: slot({ rule }), routine: routine('linear'), exercise: pushup }), 'reps', `slot ${rule}`);
  }
});

test('resolveRule: timed and cardio use Add time or Repeat', () => {
  for (const exercise of [plank, run]) {
    assert.equal(resolveRule({ slot: slot({}), routine: routine('time'), exercise }), 'time');
    assert.equal(resolveRule({ slot: slot({}), routine: routine('repeat'), exercise }), 'repeat');
    for (const rule of ['linear', 'greyskull', 'double']) {
      assert.equal(resolveRule({ slot: slot({}), routine: routine(rule), exercise }), 'repeat', `routine ${rule}`);
    }
    assert.equal(resolveRule({ slot: slot({ rule: 'time' }), routine: routine('linear'), exercise }), 'time');
    assert.equal(resolveRule({ slot: slot({ rule: 'repeat' }), routine: routine('time'), exercise }), 'repeat');
  }
});

test('resolveRule: an override the kind can\'t use falls to the routine\'s rule, then Repeat', () => {
  assert.equal(resolveRule({ slot: slot({ rule: 'time' }), routine: routine('linear'), exercise: squat }), 'linear');
  assert.equal(resolveRule({ slot: slot({ rule: 'linear' }), routine: routine('time'), exercise: plank }), 'time');
  assert.equal(resolveRule({ slot: slot({}), routine: routine('time'), exercise: squat }), 'repeat');
  assert.equal(resolveRule({ slot: slot({ rule: 'double' }), routine: routine('greyskull'), exercise: run }), 'repeat');
});

test('resolveRule: an empty session (no routine) is Repeat for every kind (SPEC §5)', () => {
  for (const exercise of [squat, pushup, plank, run]) {
    assert.equal(resolveRule({ slot: null, routine: null, exercise }), 'repeat', exercise.kind);
  }
});

test('resolveRule: every rule it gives works in nextTarget', () => {
  const rules = ['repeat', 'linear', 'greyskull', 'double', 'time'];
  for (const exercise of [squat, pushup, plank, run]) {
    for (const routineRule of rules) {
      for (const slotRule of [null, ...rules]) {
        const rule = resolveRule({ slot: slot({ rule: slotRule }), routine: routine(routineRule), exercise });
        assert.doesNotThrow(() => nextTarget({ slot: slot({ reps: 5, seconds: 45 }), exercise, rule, history: [], settings: LB }));
      }
    }
  }
});

test('resolveRule: Effort target on the routine or the slot, weighted and bodyweight', () => {
  for (const exercise of [squat, pushup]) {
    assert.equal(resolveRule({ slot: slot({}), routine: routine('effort'), exercise }), 'effort', `${exercise.kind}, routine`);
    assert.equal(resolveRule({ slot: slot({ rule: 'effort' }), routine: routine('linear'), exercise }), 'effort', `${exercise.kind}, slot`);
    assert.equal(resolveRule({ slot: null, routine: routine('effort'), exercise }), 'effort', `${exercise.kind}, added in a session`);
    assert.equal(resolveRule({ slot: null, routine: null, exercise }), 'repeat', `${exercise.kind}, empty session`);
  }
  assert.equal(resolveRule({ slot: slot({ rule: 'linear' }), routine: routine('effort'), exercise: squat }), 'linear');
  // Bodyweight can't use Linear, so that override is passed over.
  assert.equal(resolveRule({ slot: slot({ rule: 'linear' }), routine: routine('effort'), exercise: pushup }), 'effort');
});

test('resolveRule: under Effort target, timed and cardio use their slot\'s allowed rule, else Repeat', () => {
  for (const exercise of [plank, run]) {
    assert.equal(resolveRule({ slot: slot({}), routine: routine('effort'), exercise }), 'repeat');
    assert.equal(resolveRule({ slot: slot({ rule: 'effort' }), routine: routine('effort'), exercise }), 'repeat');
    assert.equal(resolveRule({ slot: slot({ rule: 'time' }), routine: routine('effort'), exercise }), 'time');
    assert.equal(resolveRule({ slot: null, routine: routine('effort'), exercise }), 'repeat');
    assert.throws(() => nextTarget({ slot: slot({}), exercise, rule: 'effort', settings: LB }),
      /Rule "effort" is for weighted or bodyweight exercises/);
  }
});

// ── Effort target ───────────────────────────────────────────────────

const rpe = (value) => ({ scale: 'rpe', value });
const rir = (value) => ({ scale: 'rir', value });

// An entry as saved under Effort target. Each set: [weight, reps, effort].
function effortLift(sets, { id = 'Barbell_Squat', unit = 'lb', target = rpe(8), planned } = {}) {
  return entry(id, sets.map(([weight, reps, effort = null]) => set({
    weight, unit, reps, effort, target: { ...blank, effort: target },
  })), planned === undefined ? {} : { planned });
}
const effortNext = (history, extra = {}, { exercise = squat, settings = LB } = {}) =>
  nextTarget({ slot: slot({ reps: 5, ...extra }), exercise, rule: 'effort', history, settings });

test('effortTargetFor: the slot\'s own, else 2 RIR when Settings uses RIR, otherwise RPE 8', () => {
  assert.deepEqual(DEFAULT_EFFORT_TARGET, { rir: rir(2), rpe: rpe(8) });
  for (const [effort, expected] of [['off', rpe(8)], ['rpe', rpe(8)], ['rir', rir(2)], [undefined, rpe(8)]]) {
    const settings = { units: 'lb', effort };
    assert.deepEqual(effortTargetFor(slot({}), settings), expected, `${effort}`);
    assert.deepEqual(effortTargetFor(null, settings), expected, `${effort}, no slot`);
    assert.deepEqual(effortTargetFor(slot({ effortTarget: rir(0) }), settings), rir(0), `${effort}, the slot's own`);
    assert.deepEqual(effortNext([], {}, { settings }).sets.map((s) => s.effort), [expected, expected, expected]);
  }
});

test('Effort target, first time: effort is the only target; the slot\'s start values pre-fill', () => {
  const t = effortNext([], { startWeight: 95, startUnit: 'lb', effortTarget: rpe(9) });
  assert.equal(t.why, 'First time · your start weight');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, effort: rpe(9) })));
  assert.deepEqual(t.prefill, [1, 2, 3].map(() => ({ weight: 95, reps: 5 })));

  const none = effortNext([]);
  assert.equal(none.why, 'First time · enter a weight');
  assert.deepEqual(none.prefill[0], { weight: null, reps: 5 });

  const bw = effortNext([], { reps: 8 }, { exercise: pushup });
  assert.equal(bw.why, 'First time');
  assert.deepEqual(bw.sets[0], { ...blank, effort: rpe(8) });
  assert.deepEqual(bw.prefill[0], { weight: null, reps: 8 });
  const added = effortNext([], { reps: 8, startWeight: 25, startUnit: 'lb' }, { exercise: pushup });
  assert.equal(added.why, 'First time · your start weight');
  assert.deepEqual(added.prefill[0], { weight: 25, reps: 8 });
});

test('Effort target: last time pre-fills set by set, "Last time 185×5 at RPE 9 · Sep 26"', () => {
  const t = effortNext(logged(effortLift([[175, 6, rpe(8)], [185, 5, rpe(9)]])));
  assert.equal(t.why, 'Last time 185×5 at RPE 9 · Sep 26');
  assert.deepEqual(t.prefill, [{ weight: 175, reps: 6 }, { weight: 185, reps: 5 }, { weight: 185, reps: 5 }],
    'an extra set follows the last one');
  assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, effort: rpe(8) })));
  assert.equal(effortNext(logged(effortLift([[175, 6], [185, 5]])), { sets: 1 }).prefill.length, 1);
});

test('Effort target: no effort logged leaves it out, "Last time 185×5 · Sep 26"', () => {
  assert.equal(effortNext(logged(effortLift([[185, 5]]))).why, 'Last time 185×5 · Sep 26');
});

test('Effort target, bodyweight: "Last time 8 reps at 2 RIR · Sep 26"', () => {
  const bw = (sets) => effortNext(logged(effortLift(sets, { id: pushup.id, target: rir(2) })), {}, { exercise: pushup });
  const t = bw([[null, 8, rir(2)]]);
  assert.equal(t.why, 'Last time 8 reps at 2 RIR · Sep 26');
  assert.deepEqual(t.prefill[0], { weight: null, reps: 8 });
  assert.equal(bw([[null, 1]]).why, 'Last time 1 rep · Sep 26');
  // The heaviest set is the one with the most added weight.
  const added = bw([[25, 6, rir(1)], [null, 12, rir(3)]]);
  assert.equal(added.why, 'Last time 6 reps at 1 RIR · Sep 26');
  assert.deepEqual(added.prefill.slice(0, 2), [{ weight: 25, reps: 6 }, { weight: null, reps: 12 }]);
});

test('Effort target why line: the heaviest done set, the last if tied, with its own effort and scale', () => {
  const why = (sets) => effortNext(logged(effortLift(sets))).why;
  assert.equal(why([[185, 5, rpe(9)], [165, 8, rpe(10)]]), 'Last time 185×5 at RPE 9 · Sep 26');
  assert.equal(why([[185, 5, rpe(8)], [185, 4, rpe(9.5)]]), 'Last time 185×4 at RPE 9.5 · Sep 26');
  assert.equal(why([[185, 5, rpe(8)], [185, 4]]), 'Last time 185×4 · Sep 26', 'another set\'s effort isn\'t used');
  assert.equal(why([[185, 5, rir(0)]]), 'Last time 185×5 at 0 RIR · Sep 26', 'logged in RIR, aiming for RPE');
  assert.equal(why([[185, 5, rir(5)]]), 'Last time 185×5 at 5+ RIR · Sep 26');
  const undone = effortLift([[185, 5, rpe(8)]]);
  undone.sets.push(set({ weight: 300, reps: 1, target: { ...blank, effort: rpe(8) } }, false));
  assert.equal(effortNext(logged(undone)).why, 'Last time 185×5 at RPE 8 · Sep 26', 'a set not done doesn\'t count');
});

test('Effort target why line: values that weren\'t logged are left out', () => {
  const why = (sets) => effortNext(logged(effortLift(sets))).why;
  assert.equal(why([[185, null, rpe(8)]]), 'Last time 185 at RPE 8 · Sep 26');
  assert.equal(why([[null, 5]]), 'Last time 5 reps · Sep 26');
  assert.equal(why([[null, null]]), 'Last time · Sep 26');
});

test('Effort target: last time under another rule still pre-fills', () => {
  const t = effortNext(logged(lift(225, [5, 5, 3])));
  assert.equal(t.why, 'Last time 225×3 · Sep 26');
  assert.deepEqual(t.prefill.map((p) => p.reps), [5, 5, 3]);
  assert.deepEqual(t.sets[0], { ...blank, effort: rpe(8) });
});

test('Effort target: weights convert to the current unit, first time and last time', () => {
  const kg = effortNext(logged(effortLift([[100, 5, rpe(8)]], { unit: 'kg' })));
  assert.equal(kg.why, 'Last time 220.5×5 at RPE 8 · Sep 26');
  assert.deepEqual(kg.prefill[0], { weight: 220.5, reps: 5 });
  const same = effortNext(logged(effortLift([[61.25, 5]], { unit: 'kg' })), {}, { settings: KG });
  assert.equal(same.why, 'Last time 61.25×5 · Sep 26');
  assert.equal(effortNext([], { startWeight: 60, startUnit: 'kg' }).prefill[0].weight, 132.5);
  // Sets in both units: 100 kg is heavier than 215 lb.
  const mixed = effortLift([[100, 5], [215, 3]]);
  mixed.sets[0].unit = 'kg';
  assert.equal(effortNext(logged(mixed)).why, 'Last time 220.5×5 · Sep 26');
});

test('Effort target: never changes weight or reps, whatever effort was logged', () => {
  const efforts = [null, rpe(6), rpe(10), rir(0), rir(5)];
  for (const effort of efforts) {
    const entries = [1, 2, 3, 4].map(() => effortLift([[185, 5, effort], [185, 2, effort]]));
    assert.deepEqual(effortNext(logged(...entries), { sets: 2 }).prefill, [{ weight: 185, reps: 5 }, { weight: 185, reps: 2 }]);
  }
});

test('Effort target with no slot: last time\'s set count and the default target', () => {
  const next = (history, effort) => nextTarget({ exercise: squat, rule: 'effort', history, settings: { units: 'lb', effort } });
  const t = next(logged(effortLift([[185, 5], [165, 8]], { target: rpe(9) })), 'rir');
  assert.deepEqual(t.sets, [1, 2].map(() => ({ ...blank, effort: rir(2) })));
  assert.deepEqual(t.prefill, [{ weight: 185, reps: 5 }, { weight: 165, reps: 8 }]);
  const first = next([], 'off');
  assert.equal(first.why, 'First time · enter a weight');
  assert.deepEqual(first.sets, [{ ...blank, effort: rpe(8) }]);
  assert.deepEqual(first.prefill, [{ weight: null, reps: null }]);
});

test('Effort target: skipped entries are passed over; only skipped means first time', () => {
  assert.equal(effortNext(logged(effortLift([[185, 5]]), skippedEntry())).why, 'Last time 185×5 · Sep 24');
  assert.equal(effortNext([{ sessionId: 's', date: at(2026, 9, 26), entry: skippedEntry() }]).why, 'First time · enter a weight');
});

test('Only Effort target returns prefill or an effort on its targets', () => {
  for (const [exercise, rules] of [[squat, KIND_RULES.weighted], [pushup, KIND_RULES.bodyweight]]) {
    const last = effortLift([[185, 5, rpe(9)]], { id: exercise.id });
    for (const rule of rules.filter((r) => r !== 'effort')) {
      for (const history of [[], logged(last)]) {
        const t = nextTarget({ slot: slot({ reps: 5 }), exercise, rule, history, settings: LB });
        assert.equal('prefill' in t, false, rule);
        for (const s of t.sets) assert.equal('effort' in s, false, rule);
      }
    }
  }
});

test('Effort targets are never hit or missed, whatever was logged', () => {
  for (const kind of ['weighted', 'bodyweight']) {
    for (const effort of [null, rpe(6), rpe(10), rir(0)]) {
      for (const reps of [null, 0, 1, 20]) {
        const s = { done: true, reps, effort, target: { ...blank, effort: rpe(8) } };
        assert.equal(setResult(s, kind), 'done');
        assert.equal(setResult({ ...s, target: { ...s.target, reps: 5 } }, kind), 'done', 'even beside a rep target');
        assert.equal(setResult({ ...s, done: false }, kind), null);
      }
    }
  }
  const short = effortLift([[185, 1, rpe(10)]]);
  assert.deepEqual(entryResult(short, 'weighted', 3), { hit: false, done: short.sets, missed: [] });
  assert.equal(hasEffortTarget(short), true);
  assert.equal(hasEffortTarget(lift(185, [5])), false);
  assert.equal(hasEffortTarget(entry('x', [set({ effort: rpe(8) })])), false, 'a logged effort isn\'t a target');
});

// ── After Effort target ─────────────────────────────────────────────

const AFTER = 'Same as last time · Sep 26';

test('Effort target → Repeat: last weight and reps', () => {
  const t = nextTarget({ slot: slot({ sets: 2, reps: 5 }), exercise: squat, rule: 'repeat', history: logged(effortLift([[185, 4, rpe(10)], [165, 8]])), settings: LB });
  assert.equal(t.why, AFTER);
  assert.deepEqual(t.sets, [{ ...blank, weight: 185, reps: 4 }, { ...blank, weight: 165, reps: 8 }]);
});

test('Effort target → Linear: the last weight (the heaviest), the plan\'s reps; no jump and no miss', () => {
  for (const sets of [[[185, 12, rpe(6)]], [[185, 1, rpe(10)], [165, 8]], [[185, 5], [185, 5], [185, 5]]]) {
    const t = linear(logged(effortLift(sets, { planned: 3 })));
    assert.equal(t.why, AFTER);
    assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, weight: 185, reps: 5 })));
  }
  const kg = linear(logged(effortLift([[100, 3]], { unit: 'kg' })));
  assert.deepEqual(weights(kg), [220.5, 220.5, 220.5]);
});

test('Effort target → Greyskull: the last weight, the plan\'s reps, the last set AMRAP; no reset or double jump', () => {
  for (const reps of [1, 15]) {
    const t = nextTarget({ slot: slot({ reps: 5 }), exercise: squat, rule: 'greyskull', history: logged(effortLift([[185, reps]])), settings: LB });
    assert.equal(t.why, AFTER);
    assert.deepEqual(t.sets, [false, false, true].map((amrap) => ({ ...blank, weight: 185, reps: 5, amrap })));
  }
});

test('Effort target → Double: the last weight, reps at the bottom of the plan\'s range', () => {
  for (const reps of [3, 10, 15]) {
    const t = double(logged(effortLift([[135, reps], [135, reps], [135, reps]], { id: bench.id })));
    assert.equal(t.why, AFTER);
    assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, weight: 135, reps: 8 })));
  }
});

test('Effort target → Add reps: the last reps and added weight, set by set', () => {
  const t = addReps(logged(effortLift([[25, 12, rir(0)], [null, 6]], { id: pushup.id })));
  assert.equal(t.why, AFTER);
  assert.deepEqual(t.sets, [
    { ...blank, weight: 25, reps: 12 }, { ...blank, reps: 6 }, { ...blank, reps: 6 },
  ]);
});

test('Effort target → another rule with no slot: each set repeats its own weight and reps', () => {
  const history = logged(effortLift([[185, 5], [165, 8]]));
  for (const rule of ['repeat', 'linear', 'greyskull', 'double']) {
    const t = nextTarget({ exercise: squat, rule, history, settings: LB });
    assert.equal(t.why, AFTER, rule);
    assert.deepEqual(t.sets.map((s) => [s.weight, s.reps]), [[185, 5], [165, 8]], rule);
    assert.deepEqual(t.sets.map((s) => s.amrap), [false, rule === 'greyskull'], rule);
  }
});

test('Effort target → another rule: after that first session, the rule judges as usual', () => {
  const before = effortLift([[225, 1, rpe(10)]], { planned: 3 });
  assert.equal(linear(logged(before, lift(225, [5, 5, 5]))).why, '+5 · hit 3×5 on Sep 26');
  assert.equal(linear(logged(before, lift(225, [5, 5, 4]))).why, 'Same · missed set 3 on Sep 26 (1 of 3)');
  assert.equal(double(logged(effortLift([[135, 12]], { id: bench.id }), press(135, [12, 12, 12]))).why,
    '+2.5 · hit 3×12 on Sep 26');
  assert.equal(addReps(logged(effortLift([[null, 3]], { id: pushup.id }), bwLift([10, 10, 10]))).why,
    '+1 · hit 3×10 on Sep 26');
});

test('Streaks stop at an entry with an effort target', () => {
  const miss = () => lift(225, [5, 5, 4]);
  const between = effortLift([[225, 4, rpe(10)], [225, 4], [225, 4]], { planned: 3 });
  assert.equal(linear(logged(miss(), miss(), miss())).why, 'Deload −10% · 3 misses at 225');
  assert.equal(linear(logged(miss(), miss(), between, miss())).why, 'Same · missed set 3 on Sep 26 (1 of 3)');
  assert.equal(linear(logged(miss(), between, miss(), miss())).why, 'Same · missed set 3 on Sep 26 (2 of 3)');

  const stall = () => press(135, [10, 10, 10]);
  const heavy = effortLift([[135, 10], [135, 10], [135, 10]], { id: bench.id, planned: 3 });
  assert.match(double(logged(stall(), stall(), stall())).why, /^Deload/);
  assert.equal(double(logged(stall(), heavy, stall(), stall())).why, 'Same weight · got 3×10, all sets need 12');

  const short = () => bwLift([10, 10, 8]);
  // Its done sets' reps match the target the misses are compared at.
  const bw = effortLift([[null, 10], [null, 10], [null, 10]], { id: pushup.id, planned: 3 });
  assert.match(addReps(logged(short(), short(), short())).why, /^Deload/);
  assert.equal(addReps(logged(short(), bw, short(), short())).why, 'Same · missed set 3 on Sep 26 (2 of 3)');
});

// ── Effort target: rep range and no weight (phase 19) ───────────────

const RANGE = { repMin: 15, repMax: 20 };
const OFF = { noWeight: true };
const START = { startWeight: 30, startUnit: 'lb' };
// Effort target on a curl: [reps, effort] per set, logged without a weight.
const reps8 = (sets, extra = {}) => {
  const e = effortLift(sets.map(([reps, effort]) => [null, reps, effort]), { id: curl.id });
  return { ...e, noWeight: true, ...extra };
};
const curlNext = (history, extra = {}, settings = LB) => effortNext(history, extra, { exercise: curl, settings });

test('effortRepRange: only a slot with both ends; never its start reps', () => {
  assert.deepEqual(effortRepRange(slot(RANGE)), { min: 15, max: 20 });
  assert.deepEqual(effortRepRange(slot({ ...RANGE, reps: 5 })), { min: 15, max: 20 });
  assert.deepEqual(effortRepRange(slot({ repMin: 8, repMax: 8 })), { min: 8, max: 8 });
  for (const none of [{}, { reps: 5 }, { repMin: 15 }, { repMax: 20, reps: 5 }, { repMin: null, repMax: null },
    { repMin: 20, repMax: 15 }, { repMin: 0, repMax: 5 }]) {
    assert.equal(effortRepRange(slot(none)), null, JSON.stringify(none));
  }
  assert.equal(effortRepRange(null), null);
});

test('tracksWeight: off only for a weighted exercise under Effort target whose slot says so', () => {
  assert.equal(tracksWeight({ slot: slot(OFF), rule: 'effort', exercise: curl }), false);
  assert.equal(tracksWeight({ slot: slot({}), rule: 'effort', exercise: curl }), true);
  assert.equal(tracksWeight({ slot: null, rule: 'effort', exercise: curl }), true, 'added in a session');
  assert.equal(tracksWeight({ rule: 'effort', exercise: curl }), true);
  assert.equal(tracksWeight({ slot: slot(OFF), rule: 'effort', exercise: pushup }), true);
  for (const rule of ['repeat', 'linear', 'greyskull', 'double']) {
    assert.equal(tracksWeight({ slot: slot(OFF), rule, exercise: curl }), true, rule);
  }
});

test('Effort target with neither option: no rep range on the target, start reps only pre-fill', () => {
  for (const exercise of [curl, pushup]) {
    for (const history of [[], logged(effortLift([[30, 18, rpe(8)]], { id: exercise.id }))]) {
      const t = effortNext(history, { ...START, reps: 12 }, { exercise });
      assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, effort: rpe(8) })));
      assert.deepEqual(t.prefill[0], { weight: 30, reps: history.length ? 18 : 12 });
    }
  }
});

test('Rep range alone: on every target beside the effort, with reps null; weighted and bodyweight', () => {
  const target = { ...blank, effort: rpe(8), ...RANGE };
  for (const exercise of [curl, pushup]) {
    const first = effortNext([], { ...RANGE, ...START }, { exercise });
    assert.equal(first.why, 'First time · your start weight');
    assert.deepEqual(first.sets, [target, target, target]);
    assert.deepEqual(first.prefill, [1, 2, 3].map(() => ({ weight: 30, reps: 15 })), 'the bottom, not the start reps');

    const next = effortNext(logged(effortLift([[30, 22], [30, 18], [30, 11, rpe(8)]], { id: exercise.id })), { ...RANGE, ...START }, { exercise });
    assert.deepEqual(next.sets, [target, target, target]);
    assert.deepEqual(next.prefill.map((p) => p.reps), [22, 18, 11], 'last time\'s reps, in the range or not');
    assert.deepEqual(next.prefill.map((p) => p.weight), [30, 30, 30]);
  }
  assert.equal(curlNext([], RANGE).why, 'First time · enter a weight');
});

test('A rep range is never hit or missed', () => {
  for (const reps of [1, 15, 20, 40, null]) {
    const s = set({ reps, target: { ...blank, effort: rpe(8), ...RANGE } });
    assert.equal(setResult(s, 'weighted'), 'done');
    assert.deepEqual(entryResult(entry(curl.id, [s]), 'weighted', 3).missed, []);
  }
});

test('A range left from Double progression counts under Effort target', () => {
  const t = curlNext(logged(press(30, [12, 12, 12])).map((h) => ({ ...h, entry: { ...h.entry, exerciseId: curl.id } })), { repMin: 8, repMax: 12 });
  assert.deepEqual([t.sets[0].repMin, t.sets[0].repMax, t.sets[0].reps], [8, 12, null]);
  assert.deepEqual(t.prefill[0], { weight: 30, reps: 12 });
});

test('No weight alone: blank pre-fill and "First time", whatever the start weight', () => {
  for (const extra of [OFF, { ...OFF, ...START }]) {
    const t = curlNext([], extra);
    assert.equal(t.why, 'First time');
    assert.deepEqual(t.sets, [1, 2, 3].map(() => ({ ...blank, effort: rpe(8) })));
    assert.deepEqual(t.prefill, [1, 2, 3].map(() => ({ weight: null, reps: 5 })));
  }
});

test('Both together: "Last time 18 reps at RPE 8 · Sep 26"', () => {
  const both = { ...OFF, ...RANGE, ...START };
  const first = curlNext([], both);
  assert.equal(first.why, 'First time');
  assert.deepEqual(first.prefill[0], { weight: null, reps: 15 });

  const t = curlNext(logged(reps8([[20, rpe(7)], [19, rpe(8)], [18, rpe(8)]])), both);
  assert.equal(t.why, 'Last time 18 reps at RPE 8 · Sep 26');
  assert.deepEqual(t.sets[0], { ...blank, effort: rpe(8), ...RANGE });
  assert.deepEqual(t.prefill, [20, 19, 18].map((reps) => ({ weight: null, reps })));
});

test('Weight turned off after a time with one: no weight pre-fills or shows in the why line', () => {
  const t = curlNext(logged(effortLift([[35, 12, rpe(9)], [30, 18, rpe(8)]], { id: curl.id })), { ...OFF, sets: 2 });
  assert.equal(t.why, 'Last time 18 reps at RPE 8 · Sep 26', 'the last done set, not the heaviest');
  assert.deepEqual(t.prefill, [{ weight: null, reps: 12 }, { weight: null, reps: 18 }]);
});

test('Weight turned back on: each set uses the start weight, blank without one, never 0', () => {
  const history = logged(reps8([[20, rpe(8)], [18, rpe(8)]]));
  const t = curlNext(history, START);
  assert.equal(t.why, 'Last time 18 reps at RPE 8 · Sep 26');
  assert.deepEqual(t.prefill, [20, 18, 18].map((reps) => ({ weight: 30, reps })));
  assert.deepEqual(curlNext(history).prefill.map((p) => p.weight), [null, null, null]);
  assert.equal(curlNext(history, START, KG).prefill[0].weight, 13.5, 'converted like any start weight');   // 13.6 kg
  // Only the last time counts: an older weight isn't dug up.
  const older = logged(effortLift([[50, 10]], { id: curl.id }), reps8([[18]]));
  assert.equal(curlNext(older, START).prefill[0].weight, 30);
  // No slot (added in a session): nothing to start from.
  const added = nextTarget({ exercise: curl, rule: 'effort', history, settings: LB });
  assert.deepEqual(added.prefill, [{ weight: null, reps: 20 }, { weight: null, reps: 18 }]);
});

test('A weight missing for any other reason isn\'t filled from the start weight', () => {
  const t = curlNext(logged(effortLift([[null, 10]], { id: curl.id })), START);
  assert.equal(t.prefill[0].weight, null);
});

test('No weight → every other weighted rule: the start weight, or blank without one', () => {
  const history = logged(reps8([[20, rpe(8)], [18, rpe(8)], [17, rpe(8)]]));
  // noWeight stays on the slot, ignored under these rules.
  const next = (rule, extra) => nextTarget({ slot: slot({ reps: 5, repMin: 8, repMax: 12, ...OFF, ...extra }), exercise: curl, rule, history, settings: LB });
  for (const [rule, reps] of [['repeat', [20, 18, 17]], ['linear', [5, 5, 5]], ['greyskull', [5, 5, 5]], ['double', [8, 8, 8]]]) {
    for (const [extra, weight] of [[START, 30], [{}, null]]) {
      const t = next(rule, extra);
      assert.equal(t.why, AFTER, rule);
      assert.deepEqual(weights(t), [weight, weight, weight], `${rule}, start ${weight}`);
      assert.deepEqual(repsOf(t), reps, rule);
      assert.deepEqual(t.sets.map((s) => s.amrap), [false, false, rule === 'greyskull'], rule);
      assert.equal('repMin' in t.sets[0], false, rule);
    }
    // With no planned reps, each set keeps its own reps at the start weight.
    const open = next(rule, { ...START, reps: undefined, repMin: undefined, repMax: undefined });
    assert.deepEqual(open.sets.map((s) => [s.weight, s.reps]), [[30, 20], [30, 18], [30, 17]], rule);
  }
});

test('noWeight under another rule changes nothing, first time included', () => {
  for (const rule of ['repeat', 'linear', 'greyskull', 'double']) {
    for (const history of [[], logged(lift(30, [5, 5, 5], { id: curl.id }))]) {
      const next = (extra) => nextTarget({ slot: slot({ reps: 5, ...START, ...extra }), exercise: curl, rule, history, settings: LB });
      assert.deepEqual(next(OFF), next({}), rule);
    }
  }
});

// ── whyParts ────────────────────────────────────────────────────────

test('whyParts: a leading change is split off with its direction', () => {
  assert.deepEqual(whyParts('+5 · hit 3×5 on Sep 26'), { delta: '+5', tone: 'up', rest: ' · hit 3×5 on Sep 26' });
  assert.deepEqual(whyParts('+10 · AMRAP 11 on Sep 26, double jump'), { delta: '+10', tone: 'up', rest: ' · AMRAP 11 on Sep 26, double jump' });
  assert.deepEqual(whyParts('+5 s · held 3×45 s'), { delta: '+5 s', tone: 'up', rest: ' · held 3×45 s' });
  assert.deepEqual(whyParts('+2.5 · hit'), { delta: '+2.5', tone: 'up', rest: ' · hit' });
  assert.deepEqual(whyParts('+1.25 · hit 3×5 on Sep 26'), { delta: '+1.25', tone: 'up', rest: ' · hit 3×5 on Sep 26' });
  assert.deepEqual(whyParts('+60 s · hit 20:00'), { delta: '+60 s', tone: 'up', rest: ' · hit 20:00' });
  assert.deepEqual(whyParts('+1 · hit 3×10 on Sep 26'), { delta: '+1', tone: 'up', rest: ' · hit 3×10 on Sep 26' });
  assert.deepEqual(whyParts('±0 · held'), { delta: '±0', tone: 'hold', rest: ' · held' });
  assert.deepEqual(whyParts('−10% · 3 misses'), { delta: '−10%', tone: 'down', rest: ' · 3 misses' });
});

// PLAN 17.3: the drop is dark red, and the engine always names it.
test('whyParts: a named drop is the change', () => {
  assert.deepEqual(whyParts('Deload −10% · 3 misses at 225'), { delta: 'Deload −10%', tone: 'down', rest: ' · 3 misses at 225' });
  assert.deepEqual(whyParts('Reset −10% · AMRAP 4 on Sep 26'), { delta: 'Reset −10%', tone: 'down', rest: ' · AMRAP 4 on Sep 26' });
});

test('whyParts: Effort target lines stay whole', () => {
  for (const why of ['Last time 185×5 at RPE 9 · Sep 26', 'Last time 8 reps at 2 RIR · Sep 26', 'Last time 18 reps at RPE 8 · Sep 26']) {
    assert.deepEqual(whyParts(why), { delta: null, tone: null, rest: why });
  }
});

test('whyParts: lines that start with words stay whole', () => {
  for (const why of [
    'Same as last time · Sep 26', 'First time · your start weight', 'First time · enter a weight', 'First time',
    'Same · can\'t go below 45', 'Same weight · got 12/11/10, all sets need 12',
    'Same · can\'t go below 5 s', 'Same · can\'t go below 1 rep',
  ]) {
    assert.deepEqual(whyParts(why), { delta: null, tone: null, rest: why });
  }
  assert.deepEqual(whyParts(''), { delta: null, tone: null, rest: '' });
  assert.deepEqual(whyParts(undefined), { delta: null, tone: null, rest: '' });
});
