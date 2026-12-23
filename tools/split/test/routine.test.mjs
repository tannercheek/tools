import { test } from 'node:test';
import assert from 'node:assert/strict';

import { nextWorkout, finishedSessionsOf, todayRows, startableWorkouts } from '../js/routine.js';

// Local-time timestamps, so dates don't shift with the machine's timezone.
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();

const routine = {
  id: 'r1', name: 'Greyskull', active: true, rule: 'repeat',
  workouts: [
    { id: 'wA', name: 'A', slots: [] },
    { id: 'wB', name: 'B', slots: [] },
    { id: 'wC', name: 'C', slots: [] },
  ],
};

// A finished session of a routine workout, finished an hour after it started.
function done(id, routineId, workoutId, y, m, d) {
  return { id, routineId, workoutId, name: '', startedAt: at(y, m, d, 12), finishedAt: at(y, m, d, 13), entries: [] };
}

test('nextWorkout: the first workout when none has been finished', () => {
  assert.equal(nextWorkout(routine, []).id, 'wA');
});

test('nextWorkout: the one after the last finished', () => {
  assert.equal(nextWorkout(routine, [done('s1', 'r1', 'wA', 2026, 9, 24)]).id, 'wB');
  assert.equal(nextWorkout(routine, [done('s1', 'r1', 'wB', 2026, 9, 24)]).id, 'wC');
});

test('nextWorkout: wraps round after the last workout', () => {
  assert.equal(nextWorkout(routine, [done('s1', 'r1', 'wC', 2026, 9, 24)]).id, 'wA');
});

test('nextWorkout: goes by finish time, not list order', () => {
  const sessions = [
    done('s2', 'r1', 'wB', 2026, 9, 26), // newest
    done('s0', 'r1', 'wC', 2026, 9, 20),
    done('s1', 'r1', 'wA', 2026, 9, 24),
  ];
  assert.equal(nextWorkout(routine, sessions).id, 'wC');
  assert.equal(nextWorkout(routine, [...sessions].reverse()).id, 'wC');
});

test('nextWorkout: a repeated workout (picked out of order) still sets the next one', () => {
  const sessions = [
    done('s1', 'r1', 'wA', 2026, 9, 22),
    done('s2', 'r1', 'wB', 2026, 9, 24),
    done('s3', 'r1', 'wB', 2026, 9, 26), // did B again
  ];
  assert.equal(nextWorkout(routine, sessions).id, 'wC');
});

test('nextWorkout: ignores other routines and empty sessions', () => {
  const sessions = [
    done('s1', 'r1', 'wA', 2026, 9, 22),
    done('s2', 'r2', 'wX', 2026, 9, 24),
    done('s3', null, null, 2026, 9, 26),
  ];
  assert.equal(nextWorkout(routine, sessions).id, 'wB');
});

test('nextWorkout: ignores a session that has not finished', () => {
  const inProgress = { ...done('s2', 'r1', 'wB', 2026, 9, 26), finishedAt: null };
  assert.equal(nextWorkout(routine, [done('s1', 'r1', 'wA', 2026, 9, 24), inProgress]).id, 'wB');
});

test('nextWorkout: a deleted workout is passed over for the newest that still exists', () => {
  const sessions = [
    done('s1', 'r1', 'wA', 2026, 9, 24),
    done('s2', 'r1', 'gone', 2026, 9, 26),
  ];
  assert.equal(nextWorkout(routine, sessions).id, 'wB');
  assert.equal(nextWorkout(routine, [done('s2', 'r1', 'gone', 2026, 9, 26)]).id, 'wA');
});

test('nextWorkout: a single-workout routine always comes back to it', () => {
  const one = { ...routine, workouts: [routine.workouts[0]] };
  assert.equal(nextWorkout(one, [done('s1', 'r1', 'wA', 2026, 9, 24)]).id, 'wA');
});

test('nextWorkout: null for a routine with no workouts', () => {
  assert.equal(nextWorkout({ ...routine, workouts: [] }, []), null);
});

test('finishedSessionsOf does not reorder the list it is given', () => {
  const sessions = [done('s1', 'r1', 'wA', 2026, 9, 24), done('s2', 'r1', 'wB', 2026, 9, 26)];
  assert.deepEqual(finishedSessionsOf('r1', sessions).map((s) => s.id), ['s2', 's1']);
  assert.deepEqual(sessions.map((s) => s.id), ['s1', 's2']);
});

// ── todayRows ───────────────────────────────────────────────────────

const other = {
  id: 'r2', name: 'Run base', active: true, rule: 'repeat',
  workouts: [{ id: 'wR', name: 'Easy run', slots: [] }],
};
const off = { ...other, id: 'r3', name: 'Old plan', active: false };
const empty = { ...other, id: 'r4', name: 'New plan', workouts: [] };

const order = (row) => row.workouts.map((w) => w.workout.id);
const lasts = (row) => row.workouts.map((w) => w.last?.id ?? null);

test('todayRows: active routines only, in Plan order', () => {
  const rows = todayRows([off, routine, other], []);
  assert.deepEqual(rows.map((r) => r.routine.id), ['r1', 'r2']);
  assert.deepEqual(todayRows([off], []), []);
});

test('todayRows: nothing finished → routine order, no last sessions', () => {
  const [row] = todayRows([routine], [done('s9', 'r2', 'wR', 2026, 9, 25)]);
  assert.deepEqual(order(row), ['wA', 'wB', 'wC']);
  assert.deepEqual(lasts(row), [null, null, null]);
});

test('todayRows: after a middle workout, the next one leads and the one done is last', () => {
  const [row] = todayRows([routine], [done('s1', 'r1', 'wB', 2026, 9, 24)]);
  assert.deepEqual(order(row), ['wC', 'wA', 'wB']);
});

test('todayRows: after the last workout, it wraps round to the first', () => {
  const [row] = todayRows([routine], [done('s1', 'r1', 'wC', 2026, 9, 24)]);
  assert.deepEqual(order(row), ['wA', 'wB', 'wC']);
});

test('todayRows: a deleted workout\'s session is passed over for the newest that still exists', () => {
  const sessions = [
    done('s1', 'r1', 'wA', 2026, 9, 24),
    done('s2', 'r1', 'gone', 2026, 9, 26),
  ];
  assert.deepEqual(order(todayRows([routine], sessions)[0]), ['wB', 'wC', 'wA']);
  assert.deepEqual(order(todayRows([routine], [sessions[1]])[0]), ['wA', 'wB', 'wC']);
});

test('todayRows: each workout carries its own newest finished session', () => {
  const sessions = [
    done('s1', 'r1', 'wA', 2026, 9, 20),
    done('s2', 'r1', 'wB', 2026, 9, 22),
    done('s3', 'r1', 'wA', 2026, 9, 24), // A again: newer than s1
    done('s4', 'r2', 'wC', 2026, 9, 26), // another routine, same workout id
    { ...done('s5', 'r1', 'wC', 2026, 9, 27), finishedAt: null }, // in progress
  ];
  const [row] = todayRows([routine], sessions);
  assert.deepEqual(order(row), ['wB', 'wC', 'wA']);
  assert.deepEqual(lasts(row), ['s2', null, 's3']);
});

test('todayRows: each routine rotates on its own sessions', () => {
  const sessions = [
    done('s1', 'r1', 'wA', 2026, 9, 24),
    done('s2', 'r2', 'wR', 2026, 9, 25),
  ];
  const [a, b] = todayRows([routine, other], sessions);
  assert.deepEqual(order(a), ['wB', 'wC', 'wA']);
  assert.deepEqual(lasts(a), [null, null, 's1']);
  assert.deepEqual(order(b), ['wR']);
  assert.deepEqual(lasts(b), ['s2']);
});

test('todayRows: a routine with no workouts still gets a row, with no workouts', () => {
  const [row] = todayRows([empty], []);
  assert.equal(row.routine.id, 'r4');
  assert.deepEqual(row.workouts, []);
});

test('todayRows does not reorder the routine\'s own workouts', () => {
  todayRows([routine], [done('s1', 'r1', 'wA', 2026, 9, 24)]);
  assert.deepEqual(routine.workouts.map((w) => w.id), ['wA', 'wB', 'wC']);
});

// ── Skip and Make next (nextOverride) ───────────────────────────────

// The routine with a chosen next workout, chosen at `when`.
const choose = (r, workoutId, when) => ({ ...r, nextOverride: { workoutId, at: when } });
// The workout after the next one in the current rotation: what Skip picks.
const skipTarget = (r, sessions) => order(todayRows([r], sessions)[0])[1];

test('nextOverride: a choice newer than the last finish leads, then routine order after it', () => {
  const sessions = [done('s1', 'r1', 'wA', 2026, 9, 24)]; // next would be B
  const r = choose(routine, 'wC', at(2026, 9, 25));
  assert.equal(nextWorkout(r, sessions).id, 'wC');
  assert.deepEqual(order(todayRows([r], sessions)[0]), ['wC', 'wA', 'wB']);
});

test('nextOverride: a session finished after the choice goes back to the usual rotation', () => {
  const r = choose(routine, 'wC', at(2026, 9, 25));
  // Did A after choosing C: the rotation carries on from A, the choice is ignored.
  const sessions = [done('s1', 'r1', 'wA', 2026, 9, 24), done('s2', 'r1', 'wA', 2026, 9, 26)];
  assert.deepEqual(order(todayRows([r], sessions)[0]), ['wB', 'wC', 'wA']);
  // Did the chosen workout: same, it moves on from C.
  const didC = [done('s1', 'r1', 'wA', 2026, 9, 24), done('s2', 'r1', 'wC', 2026, 9, 26)];
  assert.deepEqual(order(todayRows([r], didC)[0]), ['wA', 'wB', 'wC']);
});

test('nextOverride: a choice at the same moment as the last finish no longer applies', () => {
  const sessions = [done('s1', 'r1', 'wA', 2026, 9, 24)];
  const r = choose(routine, 'wC', sessions[0].finishedAt);
  assert.equal(nextWorkout(r, sessions).id, 'wB');
});

test('nextOverride: applies with no sessions yet', () => {
  assert.deepEqual(order(todayRows([choose(routine, 'wB', at(2026, 9, 25))], [])[0]), ['wB', 'wC', 'wA']);
});

test('nextOverride: a session in progress or in another routine does not end the choice', () => {
  const r = choose(routine, 'wC', at(2026, 9, 25));
  const sessions = [
    done('s1', 'r1', 'wA', 2026, 9, 24),
    { ...done('s2', 'r1', 'wB', 2026, 9, 26), finishedAt: null },
    done('s3', 'r2', 'wR', 2026, 9, 26),
  ];
  assert.equal(nextWorkout(r, sessions).id, 'wC');
});

test('nextOverride: a deleted workout falls back to the usual rotation', () => {
  const sessions = [done('s1', 'r1', 'wA', 2026, 9, 24)];
  assert.equal(nextWorkout(choose(routine, 'gone', at(2026, 9, 25)), sessions).id, 'wB');
  assert.equal(nextWorkout(choose(routine, 'gone', at(2026, 9, 25)), []).id, 'wA');
});

test('nextOverride: last finished session decides even when its workout was deleted', () => {
  // The newest finish (of a deleted workout) is after the choice, so the
  // choice is over; the rotation then passes over the deleted workout.
  const r = choose(routine, 'wC', at(2026, 9, 25));
  const sessions = [done('s1', 'r1', 'wA', 2026, 9, 24), done('s2', 'r1', 'gone', 2026, 9, 26)];
  assert.equal(nextWorkout(r, sessions).id, 'wB');
});

test('nextOverride: Skip moves Next to the following card and wraps round', () => {
  const sessions = [done('s1', 'r1', 'wB', 2026, 9, 24)]; // next is C
  const skipped = choose(routine, skipTarget(routine, sessions), at(2026, 9, 25));
  assert.deepEqual(order(todayRows([skipped], sessions)[0]), ['wA', 'wB', 'wC']);
  // Skip again, a minute later: A → B.
  const twice = choose(skipped, skipTarget(skipped, sessions), at(2026, 9, 25, 13));
  assert.deepEqual(order(todayRows([twice], sessions)[0]), ['wB', 'wC', 'wA']);
});

test('nextOverride: a one-workout routine stays on its workout', () => {
  const one = { ...routine, workouts: [routine.workouts[0]] };
  const r = choose(one, 'wA', at(2026, 9, 25));
  assert.deepEqual(order(todayRows([r], [done('s1', 'r1', 'wA', 2026, 9, 24)])[0]), ['wA']);
});

test('nextOverride: each workout keeps its own last session', () => {
  const sessions = [done('s1', 'r1', 'wA', 2026, 9, 24)];
  const [row] = todayRows([choose(routine, 'wC', at(2026, 9, 25))], sessions);
  assert.deepEqual(lasts(row), [null, 's1', null]);
});

// ── startableWorkouts ───────────────────────────────────────────────

const groups = (list) => list.map((g) => g.routine.id);
// A solo container as phase 15.10 will store it (SPEC §9 solo).
const solo = {
  id: 'rS', name: '', solo: true, active: false, rule: 'repeat', perWeek: null,
  workouts: [{ id: 'wS1', name: 'Arms', slots: [] }, { id: 'wS2', name: 'Core', slots: [] }],
};

test('startableWorkouts: no routines → nothing', () => {
  assert.deepEqual(startableWorkouts([], []), []);
});

test('startableWorkouts: every routine with workouts, in Plan order, inactive ones included', () => {
  assert.deepEqual(groups(startableWorkouts([other, off, routine], [])), ['r2', 'r3', 'r1']);
  assert.deepEqual(groups(startableWorkouts([off], [])), ['r3']);
});

test('startableWorkouts: a routine with no workouts is left out', () => {
  assert.deepEqual(groups(startableWorkouts([empty, routine], [])), ['r1']);
  assert.deepEqual(startableWorkouts([empty], []), []);
});

test('startableWorkouts: solo workouts first, wherever the container sits', () => {
  assert.deepEqual(groups(startableWorkouts([routine, off, solo], [])), ['rS', 'r1', 'r3']);
  assert.deepEqual(groups(startableWorkouts([routine, { ...solo, workouts: [] }], [])), ['r1']);
});

test('startableWorkouts: workouts in routine order, not rotation order', () => {
  const [group] = startableWorkouts([routine], [done('s1', 'r1', 'wA', 2026, 9, 24)]);
  assert.deepEqual(order(group), ['wA', 'wB', 'wC']);
  assert.equal(group.routine, routine);
});

test('startableWorkouts: each workout carries its own newest finished session in its routine', () => {
  const sessions = [
    done('s1', 'r1', 'wA', 2026, 9, 20),
    done('s2', 'r1', 'wA', 2026, 9, 24), // newer A
    done('s3', 'r1', 'wC', 2026, 9, 22),
    done('s4', 'r2', 'wB', 2026, 9, 26), // another routine's session, same workout id
    { ...done('s5', 'r1', 'wB', 2026, 9, 27), finishedAt: null }, // in progress
  ];
  const [group] = startableWorkouts([routine], sessions);
  assert.deepEqual(lasts(group), ['s2', null, 's3']);
});

test('startableWorkouts: an inactive routine still gets its last sessions', () => {
  const [group] = startableWorkouts([off], [done('s1', 'r3', 'wR', 2026, 9, 24)]);
  assert.deepEqual(lasts(group), ['s1']);
});

// ── Solo workouts (phase 15) ────────────────────────────────────────

test('todayRows: Solo workouts never get a row, even if stored active', () => {
  assert.deepEqual(todayRows([routine, solo], []).map((r) => r.routine.id), ['r1']);
  assert.deepEqual(todayRows([{ ...solo, active: true }, routine], []).map((r) => r.routine.id), ['r1']);
  assert.deepEqual(todayRows([solo], []), []);
});

test('a solo session doesn\'t move a routine\'s rotation', () => {
  const sessions = [done('s1', 'r1', 'wA', 2026, 9, 22), done('s2', 'rS', 'wS1', 2026, 9, 24)];
  const [row] = todayRows([routine, solo], sessions);
  assert.deepEqual(order(row), ['wB', 'wC', 'wA']);
});
