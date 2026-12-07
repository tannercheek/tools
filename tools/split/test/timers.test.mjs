import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  REST_STEP, COUNT_IN, GO_SECONDS, restEnd, startRest, restRemaining, restOver, adjustRest, skipRest,
  restPhase, restLength, restAfterTick, endsRound, startWork, workState, stopWork, stopHold, holdTarget,
} from '../js/timers.js';

// Fixed UTC instants; timers only compare instants, so the timezone doesn't matter.
const T0 = '2026-11-22T17:30:00.000Z';
const after = (seconds) => new Date(Date.parse(T0) + seconds * 1000).toISOString();

const set = (id, extra = {}) => ({ id, weight: 95, unit: 'lb', reps: 5, done: false, ...extra });
const entry = (id, group, sets) => ({ id, exerciseId: id, group, sets });
const session = (entries = []) => ({
  id: 's1', routineId: null, workoutId: null, name: 'Test', startedAt: T0, finishedAt: null, entries,
});

// Saved and loaded again, as the store does across a reload.
const reload = (s) => JSON.parse(JSON.stringify(s));

// ── Rest ────────────────────────────────────────────────────────────

test('restEnd is the tick time plus the length', () => {
  assert.equal(restEnd(T0, 120), after(120));
  assert.equal(restEnd(T0, 0), T0);
});

test('startRest stores the start and end and leaves the session passed in alone', () => {
  const s = session();
  const r = startRest(s, T0, 90);
  assert.deepEqual(r.timers, { restStartedAt: T0, restEndsAt: after(90), workStartedAt: null, workSetId: null });
  assert.equal(s.timers, undefined);
});

test('startRest replaces a running rest and keeps a running hold', () => {
  const s = startWork(startRest(session(), T0, 120), T0, 'a');
  const r = startRest(s, after(30), 60);
  assert.equal(r.timers.restStartedAt, after(30));
  assert.equal(r.timers.restEndsAt, after(90));
  assert.equal(r.timers.workStartedAt, s.timers.workStartedAt);
  assert.equal(r.timers.workSetId, 'a');
});

test('restRemaining counts down in whole seconds, rounding up', () => {
  const s = startRest(session(), T0, 120);
  assert.equal(restRemaining(s, T0), 120);
  assert.equal(restRemaining(s, after(0.4)), 120);
  assert.equal(restRemaining(s, after(1)), 119);
  assert.equal(restRemaining(s, after(119.9)), 1);
  assert.equal(restRemaining(s, after(120)), 0);
});

test('restRemaining is never negative and null with no rest', () => {
  const s = startRest(session(), T0, 60);
  assert.equal(restRemaining(s, after(500)), 0);
  assert.equal(restRemaining(session(), T0), null);
  assert.equal(restRemaining(skipRest(s), T0), null);
});

test('restOver is true only at zero', () => {
  const s = startRest(session(), T0, 60);
  assert.equal(restOver(s, after(59)), false);
  assert.equal(restOver(s, after(60)), true);
  assert.equal(restOver(s, after(61)), true);
  assert.equal(restOver(session(), T0), false);
});

test('+15 and −15 move the end', () => {
  const s = startRest(session(), T0, 120);
  const plus = adjustRest(s, after(10), REST_STEP);
  assert.equal(plus.timers.restStartedAt, T0);
  assert.equal(plus.timers.restEndsAt, after(135));
  assert.equal(restRemaining(plus, after(10)), 125);
  const minus = adjustRest(s, after(10), -REST_STEP);
  assert.equal(minus.timers.restEndsAt, after(105));
  assert.equal(restRemaining(minus, after(10)), 95);
});

test('−15 with less than 15 s left ends the rest, not before now', () => {
  const s = startRest(session(), T0, 60);
  const r = adjustRest(s, after(50), -REST_STEP);
  assert.equal(r.timers.restEndsAt, after(50));
  assert.equal(restRemaining(r, after(50)), 0);
});

test('+15 after the rest is over stays over', () => {
  const s = startRest(session(), T0, 60);
  const r = adjustRest(s, after(100), REST_STEP);
  assert.equal(restRemaining(r, after(100)), 0);
});

test('adjustRest with no rest running changes nothing', () => {
  const s = session();
  assert.equal(adjustRest(s, T0, REST_STEP), s);
});

test('skipRest clears the rest and keeps a running hold', () => {
  const s = startWork(startRest(session(), T0, 120), T0, 'a');
  const r = skipRest(s);
  assert.equal(r.timers.restEndsAt, null);
  assert.equal(r.timers.restStartedAt, null);
  assert.equal(r.timers.workStartedAt, s.timers.workStartedAt);
  assert.equal(r.timers.workSetId, 'a');
  assert.equal(skipRest(session()).timers, undefined);
});

test('a rest after a reload partway through picks up from its timestamp', () => {
  const s = reload(startRest(session(), T0, 120));
  assert.equal(restRemaining(s, after(45)), 75);
  const r = reload(adjustRest(s, after(45), REST_STEP));
  assert.equal(restRemaining(r, after(100)), 35);
  assert.equal(restOver(r, after(135)), true);
});

// ── Rest phase (the dock's countdown and bar) ──────────────────────

test('restPhase counts down with the bar emptying from full', () => {
  const s = startRest(session(), T0, 120);
  assert.deepEqual(restPhase(s, T0), { phase: 'rest', remaining: 120, fraction: 1 });
  assert.deepEqual(restPhase(s, after(30)), { phase: 'rest', remaining: 90, fraction: 0.75 });
  assert.deepEqual(restPhase(s, after(119.5)), { phase: 'rest', remaining: 1, fraction: 0.5 / 120 });
});

test('restPhase shows Go at zero for GO_SECONDS, then nothing', () => {
  const s = startRest(session(), T0, 60);
  const go = { phase: 'go', remaining: 0, fraction: 0 };
  assert.deepEqual(restPhase(s, after(60)), go);
  assert.deepEqual(restPhase(s, after(60 + GO_SECONDS - 0.1)), go);
  assert.equal(restPhase(s, after(60 + GO_SECONDS)), null);
  assert.equal(restPhase(s, after(500)), null);
});

test('restPhase is null with no rest or after Skip', () => {
  assert.equal(restPhase(session(), T0), null);
  assert.equal(restPhase(skipRest(startRest(session(), T0, 60)), T0), null);
});

test('+15 and −15 change the bar\'s total: end − start', () => {
  const s = startRest(session(), T0, 120);
  // +15 at 30 s in: 105 left of 135.
  const plus = adjustRest(s, after(30), REST_STEP);
  assert.equal(restPhase(plus, after(30)).fraction, 105 / 135);
  // +15 straight away keeps the bar full.
  assert.equal(restPhase(adjustRest(s, T0, REST_STEP), T0).fraction, 1);
  // −15 at 30 s in: 75 left of 105.
  const minus = adjustRest(s, after(30), -REST_STEP);
  assert.equal(restPhase(minus, after(30)).fraction, 75 / 105);
});

test('the bar is right after a reload partway through', () => {
  const s = reload(adjustRest(startRest(session(), T0, 120), after(20), REST_STEP));
  assert.deepEqual(restPhase(reload(s), after(75)), { phase: 'rest', remaining: 60, fraction: 60 / 135 });
});

test('a rest saved without restStartedAt shows a full bar', () => {
  const s = { ...session(), timers: { restEndsAt: after(60), workStartedAt: null } };
  assert.deepEqual(restPhase(s, after(10)), { phase: 'rest', remaining: 50, fraction: 1 });
});

// ── Rest length and when it starts ─────────────────────────────────

const routines = [{
  id: 'r1', name: 'R', active: true, rule: 'repeat', workouts: [{
    id: 'w1', name: 'A', slots: [
      { id: 'sl1', exerciseId: 'squat', group: null, sets: 3, rest: 180 },
      { id: 'sl2', exerciseId: 'row', group: null, sets: 3, rest: null },
    ],
  }],
}];
const plan = { routines, settings: { defaultRest: 90 } };
const planned = (entries) => ({ ...session(entries), routineId: 'r1', workoutId: 'w1' });
const ex = (id, exerciseId, group, sets) => ({ id, exerciseId, group, sets });

test('restLength: the slot\'s rest, else the default', () => {
  const s = planned([ex('e1', 'squat', null, [set('a')]), ex('e2', 'row', null, [set('b')]), ex('e3', 'curl', null, [set('c')])]);
  assert.equal(restLength(s, 'e1', plan), 180);
  assert.equal(restLength(s, 'e2', plan), 90);   // slot rest null
  assert.equal(restLength(s, 'e3', plan), 90);   // added mid-session, not in the workout
});

test('restLength: an empty session or a deleted workout uses the default', () => {
  const empty = session([ex('e1', 'squat', null, [set('a')])]);
  assert.equal(restLength(empty, 'e1', plan), 90);
  const gone = { ...planned([ex('e1', 'squat', null, [set('a')])]), workoutId: 'deleted' };
  assert.equal(restLength(gone, 'e1', plan), 90);
});

test('restLength falls back to 120 s with no default saved', () => {
  const s = session([ex('e1', 'squat', null, [set('a')])]);
  assert.equal(restLength(s, 'e1', { routines, settings: {} }), 120);
  assert.equal(restLength(s, 'e1'), 120);
});

test('restAfterTick starts the slot\'s rest at the tick', () => {
  const s = planned([ex('e1', 'squat', null, [set('a', { done: true }), set('b')])]);
  const r = restAfterTick(s, 'e1', 'a', T0, plan);
  assert.deepEqual(r.timers, { restStartedAt: T0, restEndsAt: after(180), workStartedAt: null, workSetId: null });
});

test('restAfterTick: a superset rests only after its last exercise', () => {
  const s = planned([
    ex('e1', 'row', 'g-1', [set('a1', { done: true }), set('a2')]),
    ex('e2', 'squat', 'g-1', [set('b1'), set('b2')]),
  ]);
  assert.equal(restAfterTick(s, 'e1', 'a1', T0, plan).timers, undefined);
  const both = { ...s, entries: [s.entries[0], ex('e2', 'squat', 'g-1', [set('b1', { done: true }), set('b2')])] };
  // The rest is the length of the exercise that ended the round.
  assert.equal(restAfterTick(both, 'e2', 'b1', T0, plan).timers.restEndsAt, after(180));
});

test('restAfterTick: no rest after the workout\'s last set', () => {
  const s = planned([ex('e1', 'squat', null, [set('a', { done: true }), set('b', { done: true })])]);
  assert.equal(restAfterTick(s, 'e1', 'b', T0, plan).timers, undefined);
  // A rest still running from the set before stops.
  const running = startRest(s, after(-30), 180);
  assert.equal(restAfterTick(running, 'e1', 'b', T0, plan).timers.restEndsAt, null);
});

test('restAfterTick: the last open set skipped counts as no set left', () => {
  const s = planned([ex('e1', 'squat', null, [set('a', { done: true }), set('b', { skipped: true })])]);
  assert.equal(restAfterTick(s, 'e1', 'a', T0, plan).timers, undefined);
});

test('restAfterTick: ticking A1 stops a rest still running', () => {
  const s = planned([
    ex('e1', 'row', 'g-1', [set('a1', { done: true }), set('a2', { done: true })]),
    ex('e2', 'squat', 'g-1', [set('b1', { done: true }), set('b2')]),
  ]);
  const running = startRest(s, after(-10), 180);
  assert.equal(restAfterTick(running, 'e1', 'a2', T0, plan).timers.restEndsAt, null);
});

test('restAfterTick then a reload: the countdown carries on', () => {
  const s = planned([ex('e1', 'squat', null, [set('a', { done: true }), set('b')])]);
  const r = reload(restAfterTick(s, 'e1', 'a', T0, plan));
  assert.deepEqual(restPhase(r, after(60)), { phase: 'rest', remaining: 120, fraction: 120 / 180 });
});

// ── Rest Off (0) ────────────────────────────────────────────────────

const OFF = { settings: { defaultRest: 0 } };
const slotRests = (squat, row) => [{
  ...routines[0],
  workouts: [{
    ...routines[0].workouts[0],
    slots: routines[0].workouts[0].slots.map((s) => ({ ...s, rest: s.exerciseId === 'squat' ? squat : row })),
  }],
}];

// No rest showing, no Go (which is what beeps), then or later.
function assertNoRest(s) {
  assert.equal(s.timers?.restStartedAt ?? null, null);
  assert.equal(s.timers?.restEndsAt ?? null, null);
  for (const t of [0, 0.1, 1, GO_SECONDS, 60]) assert.equal(restPhase(s, after(t)), null, `${t} s later`);
}

test('rest Off: restLength keeps 0, and only null or missing uses the default', () => {
  const s = planned([ex('e1', 'squat', null, [set('a')]), ex('e2', 'row', null, [set('b')]), ex('e3', 'curl', null, [set('c')])]);
  const slotOff = { routines: slotRests(0, null), settings: { defaultRest: 120 } };
  assert.equal(restLength(s, 'e1', slotOff), 0);
  assert.equal(restLength(s, 'e2', slotOff), 120);
  const defaultOff = { routines: slotRests(180, null), ...OFF };
  assert.equal(restLength(s, 'e1', defaultOff), 180);
  assert.equal(restLength(s, 'e2', defaultOff), 0);
  assert.equal(restLength(s, 'e3', defaultOff), 0, 'added mid-session');
  assert.equal(restLength(session(s.entries), 'e1', defaultOff), 0, 'an empty session');
});

test('rest Off by default: a tick starts no rest, and never Go', () => {
  const s = planned([ex('e1', 'row', null, [set('a', { done: true }), set('b')])]);
  const r = restAfterTick(s, 'e1', 'a', T0, { routines, ...OFF });
  assert.equal(r, s, 'nothing to change');
  assertNoRest(r);
  const empty = session([ex('e1', 'squat', null, [set('a', { done: true }), set('b')])]);
  assertNoRest(restAfterTick(empty, 'e1', 'a', T0, OFF));
});

test('rest Off on a slot with a 2:00 default: only that exercise skips its rest', () => {
  const p = { routines: slotRests(0, null), settings: { defaultRest: 120 } };
  const s = planned([
    ex('e1', 'squat', null, [set('a', { done: true }), set('b')]),
    ex('e2', 'row', null, [set('c', { done: true }), set('d')]),
  ]);
  assertNoRest(restAfterTick(s, 'e1', 'a', T0, p));
  assert.equal(restAfterTick(s, 'e2', 'c', T0, p).timers.restEndsAt, after(120));
});

test('a slot with its own rest still rests when the default is Off', () => {
  const s = planned([ex('e1', 'squat', null, [set('a', { done: true }), set('b')])]);
  const r = restAfterTick(s, 'e1', 'a', T0, { routines: slotRests(180, null), ...OFF });
  assert.equal(r.timers.restStartedAt, T0);
  assert.equal(r.timers.restEndsAt, after(180));
});

test('rest Off in a superset: the exercise that ends the round decides', () => {
  const s = planned([
    ex('e1', 'squat', 'g-1', [set('a1', { done: true }), set('a2')]),
    ex('e2', 'row', 'g-1', [set('b1', { done: true }), set('b2')]),
  ]);
  const settings = { defaultRest: 120 };
  assertNoRest(restAfterTick(s, 'e2', 'b1', T0, { routines: slotRests(180, 0), settings }));
  assert.equal(restAfterTick(s, 'e2', 'b1', T0, { routines: slotRests(0, 90), settings }).timers.restEndsAt, after(90));
  // Mid-round there's no rest either way.
  const open = { ...s, entries: [s.entries[0], ex('e2', 'row', 'g-1', [set('b1'), set('b2')])] };
  assertNoRest(restAfterTick(open, 'e1', 'a1', T0, { routines: slotRests(180, 0), settings }));
});

test('rest Off: a tick stops a rest running or just over, with no Go', () => {
  const s = planned([ex('e1', 'row', null, [set('a', { done: true }), set('b')])]);
  const p = { routines, ...OFF };
  for (const running of [startRest(s, after(-30), 180), startRest(s, after(-121), 120)]) {
    assert.notEqual(restPhase(running, T0), null, 'showing Rest or Go before the tick');
    const r = restAfterTick(running, 'e1', 'a', T0, p);
    assertNoRest(r);
    assertNoRest(reload(r));
    assert.ok(running.timers.restEndsAt, 'input untouched');
  }
});

test('rest Off: a tick leaves a running hold alone', () => {
  const s = planned([ex('e1', 'row', null, [set('a', { done: true }), set('b')])]);
  const running = startWork(startRest(s, after(-30), 180), after(-10), 'b');
  const r = restAfterTick(running, 'e1', 'a', T0, { routines, ...OFF });
  assertNoRest(r);
  assert.equal(r.timers.workStartedAt, running.timers.workStartedAt);
  assert.equal(r.timers.workSetId, 'b');
});

// ── Superset rounds ─────────────────────────────────────────────────

test('an exercise on its own ends its round on every tick', () => {
  const s = session([entry('e1', null, [set('a'), set('b'), set('c')])]);
  assert.equal(endsRound(s, 'e1', 'a'), true);
  assert.equal(endsRound(s, 'e1', 'c'), true);
});

test('a superset ends its round only on the last exercise', () => {
  const s = session([
    entry('e1', 'g-1', [set('a1'), set('a2')]),
    entry('e2', 'g-1', [set('b1'), set('b2')]),
  ]);
  assert.equal(endsRound(s, 'e1', 'a1'), false);
  const ticked = { ...s, entries: [{ ...s.entries[0], sets: [set('a1', { done: true }), set('a2')] }, s.entries[1]] };
  assert.equal(endsRound(ticked, 'e2', 'b1'), true);
});

test('endsRound gives the same answer before and after the tick', () => {
  const before = session([
    entry('e1', 'g-1', [set('a1', { done: true })]),
    entry('e2', 'g-1', [set('b1')]),
  ]);
  const afterTick = { ...before, entries: [before.entries[0], entry('e2', 'g-1', [set('b1', { done: true })])] };
  assert.equal(endsRound(before, 'e2', 'b1'), true);
  assert.equal(endsRound(afterTick, 'e2', 'b1'), true);
});

test('a three-way superset waits for all three', () => {
  const s = session([
    entry('e1', 'g-1', [set('a1', { done: true })]),
    entry('e2', 'g-1', [set('b1')]),
    entry('e3', 'g-1', [set('c1')]),
  ]);
  assert.equal(endsRound(s, 'e2', 'b1'), false);
  assert.equal(endsRound(s, 'e3', 'c1'), false);
});

test('ticked out of order, the round ends on whichever set is last', () => {
  const s = session([
    entry('e1', 'g-1', [set('a1')]),
    entry('e2', 'g-1', [set('b1', { done: true })]),
  ]);
  assert.equal(endsRound(s, 'e1', 'a1'), true);
});

test('a skipped set in the round counts as finished', () => {
  const s = session([
    entry('e1', 'g-1', [set('a1')]),
    entry('e2', 'g-1', [set('b1', { skipped: true })]),
  ]);
  assert.equal(endsRound(s, 'e1', 'a1'), true);
});

test('an exercise with fewer sets drops out of later rounds', () => {
  const s = session([
    entry('e1', 'g-1', [set('a1', { done: true }), set('a2'), set('a3')]),
    entry('e2', 'g-1', [set('b1', { done: true }), set('b2')]),
  ]);
  assert.equal(endsRound(s, 'e1', 'a2'), false);   // b2 still open
  assert.equal(endsRound(s, 'e1', 'a3'), true);    // round 3 is a3 alone
});

test('only the same superset counts: neighbouring exercises are ignored', () => {
  const s = session([
    entry('e0', null, [set('x1')]),
    entry('e1', 'g-1', [set('a1', { done: true })]),
    entry('e2', 'g-1', [set('b1')]),
    entry('e3', 'g-2', [set('c1')]),
  ]);
  assert.equal(endsRound(s, 'e2', 'b1'), true);
});

test('endsRound throws on an unknown exercise or set', () => {
  const s = session([entry('e1', null, [set('a')])]);
  assert.throws(() => endsRound(s, 'nope', 'a'), /No exercise/);
  assert.throws(() => endsRound(s, 'e1', 'nope'), /No set/);
});

// ── Work timer ──────────────────────────────────────────────────────

// A plank: three timed sets with 45 s targets, no weight.
const hold = (id, extra = {}) => ({
  id, target: { weight: null, reps: null, seconds: 45, distance: null, amrap: false },
  weight: null, unit: 'lb', reps: null, seconds: 45, distance: null, effort: null, done: false, ...extra,
});
const plank = () => session([entry('p', null, [hold('a'), hold('b'), hold('c')])]);

test('startWork sets the start after a 3-second count-in, for one set', () => {
  assert.equal(COUNT_IN, 3);
  const s = startWork(plank(), T0, 'b');
  assert.deepEqual(s.timers, { restStartedAt: null, restEndsAt: null, workStartedAt: after(3), workSetId: 'b' });
});

test('startWork replaces a running hold', () => {
  const s = startWork(startWork(plank(), T0, 'a'), after(20), 'b');
  assert.deepEqual(workState(s, after(20)), { phase: 'countIn', count: 3, entryId: 'p', setId: 'b' });
});

test('the count-in shows 3 · 2 · 1, one per second', () => {
  const s = startWork(plank(), T0, 'a');
  const count = (n) => ({ phase: 'countIn', count: n, entryId: 'p', setId: 'a' });
  assert.deepEqual(workState(s, T0), count(3));
  assert.deepEqual(workState(s, after(0.9)), count(3));
  assert.deepEqual(workState(s, after(1)), count(2));
  assert.deepEqual(workState(s, after(2)), count(1));
  assert.deepEqual(workState(s, after(2.99)), count(1));
});

test('after the count-in it counts up in whole seconds, past the target', () => {
  const s = startWork(plank(), T0, 'a');
  const held = (n) => ({ phase: 'holding', elapsed: n, entryId: 'p', setId: 'a' });
  assert.deepEqual(workState(s, after(3)), held(0));
  assert.deepEqual(workState(s, after(3.99)), held(0));
  assert.deepEqual(workState(s, after(48)), held(45));
  assert.deepEqual(workState(s, after(63)), held(60));
});

test('workState is null with no hold', () => {
  assert.equal(workState(plank(), T0), null);
});

test('workState is null once the held set is removed, logged or skipped', () => {
  const s = startWork(plank(), T0, 'b');
  const without = { ...s, entries: [entry('p', null, [hold('a'), hold('c')])] };
  assert.equal(workState(without, after(10)), null);
  const logged = { ...s, entries: [entry('p', null, [hold('a'), hold('b', { done: true }), hold('c')])] };
  assert.equal(workState(logged, after(10)), null);
  const skipped = { ...s, entries: [entry('p', null, [hold('a'), hold('b', { skipped: true }), hold('c')])] };
  assert.equal(workState(skipped, after(10)), null);
});

test('a hold saved without its set (workSetId missing) is no hold', () => {
  const s = { ...plank(), timers: { restStartedAt: null, restEndsAt: null, workStartedAt: after(3) } };
  assert.equal(workState(s, after(10)), null);
});

test('holdTarget is the set\'s target, else the time it shows', () => {
  assert.equal(holdTarget(hold('a')), 45);
  assert.equal(holdTarget(hold('a', { target: { seconds: null }, seconds: 30 })), 30);
  assert.equal(holdTarget(hold('a', { target: undefined, seconds: 20 })), 20);
  assert.equal(holdTarget(hold('a', { target: { seconds: null }, seconds: null })), null);
  assert.equal(holdTarget(undefined), null);
  assert.equal(holdTarget(hold('a', { target: { seconds: 0 }, seconds: 0 })), null);
});

test('stopWork returns the seconds held and clears the timer', () => {
  const s = startRest(startWork(plank(), T0, 'a'), T0, 120);
  const { session: stopped, seconds } = stopWork(s, after(50.6));
  assert.equal(seconds, 47);
  assert.equal(stopped.timers.workStartedAt, null);
  assert.equal(stopped.timers.workSetId, null);
  assert.equal(stopped.timers.restEndsAt, s.timers.restEndsAt);
  assert.equal(workState(stopped, after(60)), null);
});

test('stopWork during the count-in gives 0 seconds', () => {
  const s = startWork(plank(), T0, 'a');
  const { session: stopped, seconds } = stopWork(s, after(1.5));
  assert.equal(seconds, 0);
  assert.equal(stopped.timers.workStartedAt, null);
});

test('stopWork with no hold changes nothing', () => {
  const s = plank();
  assert.deepEqual(stopWork(s, T0), { session: s, seconds: null });
});

test('stopWork clears a hold whose set has gone', () => {
  const s = startWork(plank(), T0, 'b');
  const without = { ...s, entries: [entry('p', null, [hold('a'), hold('c')])] };
  const { session: stopped, seconds } = stopWork(without, after(20));
  assert.equal(seconds, null);
  assert.equal(stopped.timers.workStartedAt, null);
  assert.equal(stopped.timers.workSetId, null);
});

test('stopHold fills the set with the seconds held and logs it', () => {
  const s = startWork(plank(), T0, 'a');
  const { session: r, logged } = stopHold(s, after(53.4));
  assert.deepEqual(logged, { entryId: 'p', setId: 'a', seconds: 50 });
  const a = r.entries[0].sets[0];
  assert.equal(a.seconds, 50);
  assert.equal(a.done, true);
  assert.equal(a.doneAt, after(53.4));
  assert.equal(a.target.seconds, 45, 'the target is untouched');
  assert.equal(r.timers.workStartedAt, null);
  assert.equal(r.timers.workSetId, null);
  assert.ok(s.entries[0].sets[0].done === false, 'input untouched');
});

test('stopHold logs a short hold as held, so it reads as missed', () => {
  const { session: r } = stopHold(startWork(plank(), T0, 'a'), after(33));
  assert.equal(r.entries[0].sets[0].seconds, 30);
  assert.equal(r.entries[0].sets[0].done, true);
});

test('stopHold holds a set out of order and leaves the others alone', () => {
  const { session: r } = stopHold(startWork(plank(), T0, 'c'), after(48));
  assert.deepEqual(r.entries[0].sets.map((x) => [x.done, x.seconds]), [[false, 45], [false, 45], [true, 45]]);
});

test('stopHold logs with the effort passed, or keeps the set\'s own', () => {
  const s = startWork(plank(), T0, 'a');
  const effort = { scale: 'rir', value: 2 };
  assert.deepEqual(stopHold(s, after(48), { effort }).session.entries[0].sets[0].effort, effort);
  assert.equal(stopHold(s, after(48)).session.entries[0].sets[0].effort, null);
});

test('stopHold starts the rest as a tick does', () => {
  const s = startWork(plank(), T0, 'a');
  const { session: r } = stopHold(s, after(48), { plan: { settings: { defaultRest: 60 } } });
  assert.equal(r.timers.restStartedAt, after(48));
  assert.equal(r.timers.restEndsAt, after(108));
});

test('stopHold with rest Off logs the hold and starts no rest, stopping one already running', () => {
  for (const s of [startWork(plank(), T0, 'a'), startRest(startWork(plank(), T0, 'a'), T0, 120)]) {
    const { session: r, logged } = stopHold(s, after(48), { plan: OFF });
    assert.deepEqual(logged, { entryId: 'p', setId: 'a', seconds: 45 });
    assert.equal(r.entries[0].sets[0].done, true);
    assert.equal(r.timers.workStartedAt, null);
    assert.equal(r.timers.restStartedAt, null);
    assertNoRest(r);
  }
});

test('stopHold on the last set: no rest, so the dock can Finish', () => {
  const s = session([entry('p', null, [hold('a', { done: true }), hold('b')])]);
  const { session: r } = stopHold(startRest(startWork(s, T0, 'b'), T0, 120), after(48));
  assert.equal(r.entries[0].sets[1].done, true);
  assert.equal(r.timers.restEndsAt, null);
});

test('stopHold before a whole second is held cancels without logging', () => {
  const s = startRest(startWork(plank(), T0, 'a'), T0, 120);
  for (const at of [after(1.5), after(3.5)]) {
    const { session: r, logged } = stopHold(s, at);
    assert.equal(logged, null);
    assert.equal(r.entries[0].sets[0].done, false);
    assert.equal(r.entries[0].sets[0].seconds, 45);
    assert.equal(r.timers.workStartedAt, null);
    assert.equal(r.timers.restEndsAt, s.timers.restEndsAt, 'a rest running carries on');
  }
});

test('stopHold with no hold changes nothing', () => {
  const s = plank();
  assert.deepEqual(stopHold(s, T0), { session: s, logged: null });
});

test('a hold after a reload partway through carries on from its timestamp', () => {
  const inCountIn = reload(startWork(plank(), T0, 'b'));
  assert.deepEqual(workState(inCountIn, after(2)), { phase: 'countIn', count: 1, entryId: 'p', setId: 'b' });
  assert.deepEqual(workState(inCountIn, after(33)), { phase: 'holding', elapsed: 30, entryId: 'p', setId: 'b' });
  assert.equal(stopWork(reload(inCountIn), after(48)).seconds, 45);
  const { session: r, logged } = stopHold(reload(inCountIn), after(51));
  assert.deepEqual(logged, { entryId: 'p', setId: 'b', seconds: 48 });
  assert.equal(r.entries[0].sets[1].seconds, 48);
});

test('rest and hold timers survive a reload together', () => {
  const s = reload(startWork(startRest(plank(), T0, 120), after(10), 'a'));
  assert.equal(restRemaining(s, after(70)), 50);
  assert.deepEqual(workState(s, after(70)), { phase: 'holding', elapsed: 57, entryId: 'p', setId: 'a' });
});
