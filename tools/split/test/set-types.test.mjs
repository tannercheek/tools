import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeIds, createSet } from '../js/model.js';
import {
  dropWeight, lastOfType, startingParts, withType, losesParts, addPart, editPart, removePart, fillDrops,
  followMainWeight, hasBlankDrop, DEFAULT_MYO, stagesText, setWord, partCount,
} from '../js/set-types.js';
import {
  startSession, startEmptySession, addExercise, addSet, editSet, tickSet, untickSet, skipSet, unskipSet,
  finishSession, missingValue, changeSetType, addSetPart, editSetPart, removeSetPart, setSetParts, setOrder, nextSet,
  setCounts, setsLeft, sessionSummary,
} from '../js/session.js';
import { historyFor, nextTarget, resolveRule } from '../js/targets.js';
import { bestE1rm } from '../js/e1rm.js';
import { sessionSets, plannedWeeklySets, zoneVolume } from '../js/muscles.js';
import { updateSlot } from '../js/plan.js';
import { restAfterTick } from '../js/timers.js';

// A predictable UUID source: 00000001-…, 00000002-…, …
function fixedIds() {
  let n = 0;
  return makeIds(() => {
    n += 1;
    return `${n.toString(16).padStart(8, '0')}-aaaa-4bbb-8ccc-dddddddddddd`;
  });
}

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString();
const NOW = at(2026, 12, 1, 17, 30);
const LB = { units: 'lb', effort: 'off' };
const KG = { units: 'kg', effort: 'off' };

const squat = {
  id: 'Barbell_Squat', name: 'Squat', kind: 'weighted', equipment: 'barbell', region: 'lower',
  muscles: { primary: ['quadriceps'], secondary: ['glutes'] },
};
const bench = {
  id: 'Bench', name: 'Bench press', kind: 'weighted', equipment: 'barbell', region: 'upper',
  muscles: { primary: ['chest'], secondary: ['triceps'] },
};
const chin = {
  id: 'Chin-Up', name: 'Chin-up', kind: 'bodyweight', equipment: 'bodyweight', region: 'upper',
  muscles: { primary: ['lats'], secondary: ['biceps'] },
};
const plank = {
  id: 'Plank', name: 'Plank', kind: 'timed', equipment: 'bodyweight', region: 'upper',
  muscles: { primary: ['abdominals'], secondary: [] },
};
const exercises = new Map([squat, bench, chin, plank].map((e) => [e.id, e]));

const slot = (id, exerciseId, extra = {}) => ({
  id, exerciseId, group: null, sets: 3, reps: 5, increment: null, rule: null, rest: null, ...extra,
});
const routineWith = (slots, id = 'r1', rule = 'repeat') => ({
  id, name: 'Routine', active: true, rule, workouts: [{ id: `${id}-w`, name: 'A', slots }],
});
const startOn = (r, { sessions = [], settings = LB, ids = fixedIds(), now = NOW } = {}) =>
  startSession({ ids, now, routine: r, workout: r.workouts[0], exercises, sessions, settings });

// Log every set as it stands and finish.
function logAll(s, now) {
  for (const e of s.entries) for (const set of e.sets) s = tickSet(s, e.id, set.id, now);
  return finishSession(s, now);
}

// Parts as [weight, unit, reps], ids left out.
const shape = (parts) => parts.map((p) => [p.weight, p.unit, p.reps]);

// A copy with every set Normal: what the session would be without parts.
const strip = (s) => ({
  ...s,
  entries: s.entries.map((e) => ({ ...e, sets: e.sets.map(({ type, parts, ...rest }) => rest) })),
});

// ── dropWeight ──────────────────────────────────────────────────────

test('dropWeight: 20% lighter, rounded down to 5 lb / 2.5 kg, never below one step or above the one before', () => {
  assert.equal(dropWeight(95, 'lb'), 75);     // 76
  assert.equal(dropWeight(75, 'lb'), 60);
  assert.equal(dropWeight(100, 'lb'), 80);
  assert.equal(dropWeight(10, 'lb'), 5);      // 8
  assert.equal(dropWeight(5, 'lb'), 5);       // 4 → one step
  assert.equal(dropWeight(2.5, 'lb'), 2.5);   // never heavier than the one before
  assert.equal(dropWeight(0, 'lb'), 0);
  assert.equal(dropWeight(60, 'kg'), 47.5);   // 48
  assert.equal(dropWeight(100, 'kg'), 80);
  assert.equal(dropWeight(80, 'kg'), 62.5);   // 64
  assert.equal(dropWeight(2.5, 'kg'), 2.5);
  assert.equal(dropWeight(null, 'lb'), null);
});

// ── Starting parts (SPEC §4) ────────────────────────────────────────

const mainSet = (values) => createSet(fixedIds(), { unit: 'lb', ...values });

test('startingParts, no history: 2 drops each 20% lighter with the main reps, in lb and kg', () => {
  const ids = fixedIds();
  assert.deepEqual(shape(startingParts('drop', { set: mainSet({ weight: 95, reps: 8 }), ids })), [[75, 'lb', 8], [60, 'lb', 8]]);
  assert.deepEqual(shape(startingParts('drop', { set: mainSet({ weight: 100, unit: 'kg', reps: 10 }), ids })), [[80, 'kg', 10], [62.5, 'kg', 10]]);
  // Light weights stop at one step.
  assert.deepEqual(shape(startingParts('drop', { set: mainSet({ weight: 10, reps: 12 }), ids })), [[5, 'lb', 12], [5, 'lb', 12]]);
  // Ids come from the helper, one per part.
  const parts = startingParts('drop', { set: mainSet({ weight: 95, reps: 8 }), ids: fixedIds() });
  assert.deepEqual(parts.map((p) => p.id), ['00000001', '00000002']);
});

test('startingParts, no history: bodyweight drops are blank with no added weight, else drop the added weight', () => {
  const ids = fixedIds();
  assert.deepEqual(shape(startingParts('drop', { set: mainSet({ weight: null, reps: 8 }), ids })), [[null, 'lb', 8], [null, 'lb', 8]]);
  assert.deepEqual(shape(startingParts('drop', { set: mainSet({ weight: 0, reps: 8 }), ids })), [[null, 'lb', 8], [null, 'lb', 8]]);
  assert.deepEqual(shape(startingParts('drop', { set: mainSet({ weight: 25, reps: 8 }), ids })), [[20, 'lb', 8], [15, 'lb', 8]]);
});

test('startingParts, no history: 3 myo-rep parts of 5 reps, with no weight of their own', () => {
  for (const values of [{ weight: 95, reps: 12 }, { weight: null, reps: 8 }, { weight: 40, unit: 'kg', reps: 15 }]) {
    const parts = startingParts('myo', { set: mainSet(values), ids: fixedIds() });
    assert.deepEqual(shape(parts), Array(DEFAULT_MYO.parts).fill([null, null, DEFAULT_MYO.reps]));
  }
});

test('startingParts from history: the last set\'s parts with new ids, weights in the set\'s unit', () => {
  const lastDrop = {
    type: 'drop', done: true,
    parts: [{ id: 'old1', weight: 70, unit: 'lb', reps: 6 }, { id: 'old2', weight: 50, unit: 'lb', reps: 6 }, { id: 'old3', weight: 30, unit: 'lb', reps: 5 }],
  };
  const lb = startingParts('drop', { set: mainSet({ weight: 95, reps: 8 }), last: lastDrop, ids: fixedIds() });
  assert.deepEqual(shape(lb), [[70, 'lb', 6], [50, 'lb', 6], [30, 'lb', 5]]);
  assert.deepEqual(lb.map((p) => p.id), ['00000001', '00000002', '00000003']);
  // In kg: converted and rounded to 0.5 like a target (31.75 → 32, 22.68 → 22.5, 13.61 → 13.5).
  const kg = startingParts('drop', { set: mainSet({ weight: 43, unit: 'kg', reps: 8 }), last: lastDrop, ids: fixedIds() });
  assert.deepEqual(shape(kg), [[32, 'kg', 6], [22.5, 'kg', 6], [13.5, 'kg', 5]]);

  const lastMyo = { type: 'myo', done: true, parts: [5, 4, 3, 3].map((reps, i) => ({ id: `m${i}`, weight: null, unit: null, reps })) };
  assert.deepEqual(shape(startingParts('myo', { set: mainSet({ weight: 95, reps: 12 }), last: lastMyo, ids: fixedIds() })),
    [[null, null, 5], [null, null, 4], [null, null, 3], [null, null, 3]]);
});

test('startingParts from history: blank drops (bodyweight last time) fill from a main weight now', () => {
  const last = { type: 'drop', done: true, parts: [{ id: 'a', weight: null, unit: 'lb', reps: 6 }, { id: 'b', weight: null, unit: 'lb', reps: 4 }] };
  assert.deepEqual(shape(startingParts('drop', { set: mainSet({ weight: 25, reps: 8 }), last, ids: fixedIds() })), [[20, 'lb', 6], [15, 'lb', 4]]);
  assert.deepEqual(shape(startingParts('drop', { set: mainSet({ weight: null, reps: 8 }), last, ids: fixedIds() })), [[null, 'lb', 6], [null, 'lb', 4]]);
});

test('lastOfType: the newest set of that type, the last one in its session', () => {
  const typed = (id, type) => ({ id, done: true, type, parts: [{ id: `${id}p`, weight: null, unit: null, reps: 5 }] });
  const history = [
    { entry: { sets: [{ id: 'n1', done: true }] } },                         // newest: no typed set
    { entry: { sets: [typed('a', 'myo'), typed('b', 'drop'), typed('c', 'myo'), { id: 'd', done: true }] } },
    { entry: { sets: [typed('e', 'drop')] } },
  ];
  assert.equal(lastOfType(history, 'myo').id, 'c');
  assert.equal(lastOfType(history, 'drop').id, 'b');
  assert.equal(lastOfType(history.slice(0, 1), 'drop'), null);
  assert.equal(lastOfType([], 'myo'), null);
});

// ── Changing type and editing parts ─────────────────────────────────

const dropSet = () => withType(mainSet({ weight: 95, reps: 8 }), 'drop', startingParts('drop', { set: mainSet({ weight: 95, reps: 8 }), ids: fixedIds() }));

test('withType: back to Normal drops type and parts; a type needs 1–8 parts', () => {
  const set = dropSet();
  assert.equal(set.type, 'drop');
  const normal = withType(set, null);
  assert.equal('type' in normal, false);
  assert.equal('parts' in normal, false);
  assert.deepEqual(normal, mainSet({ weight: 95, reps: 8 }));
  assert.equal(withType(normal, null), normal);
  assert.throws(() => withType(normal, 'drop', []), /1–8 parts/);
  assert.throws(() => withType(normal, 'drop', Array(9).fill({ id: 'x', weight: 5, unit: 'lb', reps: 5 })), /1–8 parts/);
  assert.throws(() => withType(normal, 'rest-pause', [{ id: 'x' }]), /Unknown set type/);
});

test('losesParts: only a typed set changing to another type (Normal included)', () => {
  const set = dropSet();
  assert.equal(losesParts(set, 'myo'), true);
  assert.equal(losesParts(set, null), true);
  assert.equal(losesParts(set, 'drop'), false);
  assert.equal(losesParts(mainSet({}), 'drop'), false);
});

test('addPart: a drop 20% lighter than the last with its reps, a mini-set with its reps; up to 8', () => {
  // Ids that don't clash with dropSet()'s own (00000001, 00000002).
  let n = 100;
  const ids = makeIds(() => `${(n++).toString(16).padStart(8, '0')}-aaaa-4bbb-8ccc-dddddddddddd`);
  let set = dropSet();                                   // 75, 60
  set = addPart(set, ids);
  assert.deepEqual(shape(set.parts).at(-1), [45, 'lb', 8]);   // 48 → 45
  for (let i = 0; i < 10; i++) set = addPart(set, ids);
  assert.equal(set.parts.length, 8);
  assert.equal(addPart(set, ids), set);
  assert.deepEqual(new Set(set.parts.map((p) => p.id)).size, 8);

  let myo = withType(mainSet({ weight: 95, reps: 12 }), 'myo', [{ id: 'm1', weight: null, unit: null, reps: 4 }]);
  myo = addPart(myo, ids);
  assert.deepEqual(shape(myo.parts), [[null, null, 4], [null, null, 4]]);
  const normal = mainSet({});
  assert.equal(addPart(normal, ids), normal);
});

test('editPart: drop weight, unit and reps; myo reps only; the same set when equal', () => {
  const set = dropSet();
  const [first] = set.parts;
  const edited = editPart(set, first.id, { weight: 70, reps: 6 });
  assert.deepEqual(shape(edited.parts), [[70, 'lb', 6], [60, 'lb', 8]]);
  assert.equal(set.parts[0].weight, 75, 'the set passed in is untouched');
  assert.equal(editPart(set, first.id, { weight: 75 }), set);
  assert.deepEqual(shape(editPart(set, first.id, { weight: null }).parts)[0], [null, 'lb', 8]);
  assert.throws(() => editPart(set, first.id, { weight: -5 }), /at least 0/);
  assert.throws(() => editPart(set, first.id, { unit: 'st' }), /Unknown unit/);
  assert.throws(() => editPart(set, 'nope', { reps: 5 }), /No part/);

  const myo = withType(mainSet({ weight: 95 }), 'myo', [{ id: 'm1', weight: null, unit: null, reps: 5 }]);
  assert.equal(editPart(myo, 'm1', { reps: 3 }).parts[0].reps, 3);
  assert.throws(() => editPart(myo, 'm1', { weight: 50 }), /Can't edit "weight" on a myo part/);
});

test('removePart: removes one; the last one stays (change to Normal instead)', () => {
  const set = dropSet();
  const one = removePart(set, set.parts[0].id);
  assert.deepEqual(shape(one.parts), [[60, 'lb', 8]]);
  assert.equal(removePart(one, one.parts[0].id), one);
});

test('fillDrops: blank drops fill from the main weight, chained from any part that has one', () => {
  const blank = withType(mainSet({ weight: null, reps: 8 }), 'drop', [
    { id: 'a', weight: null, unit: 'lb', reps: 8 }, { id: 'b', weight: null, unit: 'lb', reps: 8 }, { id: 'c', weight: null, unit: 'lb', reps: 8 },
  ]);
  assert.equal(fillDrops(blank), blank, 'nothing to fill from yet');
  assert.equal(hasBlankDrop(blank), true);
  const filled = fillDrops({ ...blank, weight: 100 });
  assert.deepEqual(shape(filled.parts), [[80, 'lb', 8], [60, 'lb', 8], [45, 'lb', 8]]);
  assert.equal(hasBlankDrop(filled), false);
  // A part with a weight keeps it, and the next blank one follows it.
  const partly = { ...blank, weight: 100, parts: blank.parts.with(1, { ...blank.parts[1], weight: 70 }) };
  assert.deepEqual(shape(fillDrops(partly).parts), [[80, 'lb', 8], [70, 'lb', 8], [55, 'lb', 8]]);
  // A blank part in the other unit works in its own unit.
  const mixed = { ...blank, weight: 100, unit: 'lb', parts: [{ id: 'a', weight: null, unit: 'kg', reps: 8 }] };
  assert.deepEqual(shape(fillDrops(mixed).parts), [[35, 'kg', 8]]);   // 100 lb = 45.5 kg → 36.4 → 35
  // Bodyweight with no added weight keeps blank drops; Normal and myo sets come back as they are.
  assert.equal(fillDrops({ ...blank, weight: 0 }).parts, blank.parts);
  const normal = mainSet({ weight: 100 });
  assert.equal(fillDrops(normal), normal);
});

// ── Session start (the slot's set type) ─────────────────────────────

test('startSession: a drop set on the last set only, from the main set\'s pre-filled values', () => {
  const r = routineWith([slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'drop', setTypeOn: 'last' })]);
  const [e] = startOn(r).entries;
  assert.deepEqual(e.sets.map((s) => s.type ?? 'normal'), ['normal', 'normal', 'drop']);
  assert.equal('parts' in e.sets[0], false);
  assert.deepEqual(shape(e.sets[2].parts), [[75, 'lb', 5], [60, 'lb', 5]]);
  // The main set is still the plan's set.
  assert.deepEqual([e.sets[2].weight, e.sets[2].reps, e.sets[2].target.weight, e.sets[2].target.reps], [95, 5, 95, 5]);
});

test('startSession: all sets typed; myo-reps on a bodyweight exercise; kg', () => {
  const r = routineWith([
    slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'drop', setTypeOn: 'all' }),
    slot('s2', 'Chin-Up', { reps: 8, setType: 'myo', setTypeOn: 'all' }),
  ]);
  const [sq, ch] = startOn(r, { settings: KG }).entries;
  assert.deepEqual(sq.sets.map((s) => s.type), ['drop', 'drop', 'drop']);
  // 95 lb shows as 43 kg; drops 34.4 → 32.5, 26 → 25.
  for (const set of sq.sets) assert.deepEqual(shape(set.parts), [[32.5, 'kg', 5], [25, 'kg', 5]]);
  assert.deepEqual(ch.sets.map((s) => s.type), ['myo', 'myo', 'myo']);
  for (const set of ch.sets) assert.deepEqual(shape(set.parts), [[null, null, 5], [null, null, 5], [null, null, 5]]);
  // Every part id is new and unique.
  const ids = [...sq.sets, ...ch.sets].flatMap((s) => s.parts.map((p) => p.id));
  assert.equal(new Set(ids).size, ids.length);
});

test('startSession: a slot\'s set type is ignored on timed and cardio exercises', () => {
  const r = routineWith([slot('s1', 'Plank', { reps: undefined, seconds: 45, setType: 'drop', setTypeOn: 'all' })]);
  for (const set of startOn(r).entries[0].sets) assert.equal('type' in set, false);
});

test('startSession: typed sets start from the last set of that type in this routine\'s history', () => {
  const ids = fixedIds();
  const r = routineWith([slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'drop' })]);
  let s = startOn(r, { ids, now: at(2026, 11, 20) });
  const [e] = s.entries;
  const last = e.sets[2];
  s = editSetPart(s, e.id, last.id, last.parts[0].id, { weight: 70, reps: 6 });
  s = addSetPart(s, e.id, last.id, { ids });
  const done = logAll(s, at(2026, 11, 20));
  assert.deepEqual(shape(done.entries[0].sets[2].parts), [[70, 'lb', 6], [60, 'lb', 5], [45, 'lb', 5]]);

  const [next] = startOn(r, { sessions: [done], ids }).entries;
  assert.deepEqual(shape(next.sets[2].parts), [[70, 'lb', 6], [60, 'lb', 5], [45, 'lb', 5]]);
  // In kg, converted like a target.
  const [kg] = startOn(r, { sessions: [done], ids, settings: KG }).entries;
  assert.deepEqual(shape(kg.sets[2].parts), [[32, 'kg', 6], [27, 'kg', 5], [20.5, 'kg', 5]]);
  // Another routine's history doesn't count; it starts from the defaults.
  const other = routineWith([slot('s9', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'drop' })], 'r2');
  assert.deepEqual(shape(startOn(other, { sessions: [done], ids }).entries[0].sets[2].parts), [[75, 'lb', 5], [60, 'lb', 5]]);
  // Myo-reps has no myo history yet: the defaults.
  const myo = routineWith([slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'myo' })]);
  assert.deepEqual(shape(startOn(myo, { sessions: [done], ids }).entries[0].sets[2].parts), Array(3).fill([null, null, 5]));
});

// ── Changing type in a session ──────────────────────────────────────

test('changeSetType: Normal → drop → myo → Normal; same session when unchanged; weighted and bodyweight only', () => {
  const ids = fixedIds();
  const r = routineWith([slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb' }), slot('s2', 'Plank', { reps: undefined, seconds: 45 })]);
  let s = startOn(r, { ids });
  const [e, p] = s.entries;
  const id = e.sets[1].id;
  s = changeSetType(s, e.id, id, 'drop', { ids, kind: 'weighted' });
  assert.deepEqual(shape(s.entries[0].sets[1].parts), [[75, 'lb', 5], [60, 'lb', 5]]);
  assert.equal(changeSetType(s, e.id, id, 'drop', { ids, kind: 'weighted' }), s);
  s = changeSetType(s, e.id, id, 'myo', { ids, kind: 'weighted' });
  assert.deepEqual(shape(s.entries[0].sets[1].parts), Array(3).fill([null, null, 5]));
  s = changeSetType(s, e.id, id, null, { ids, kind: 'weighted' });
  assert.equal('type' in s.entries[0].sets[1], false);
  assert.equal('parts' in s.entries[0].sets[1], false);
  assert.equal(changeSetType(s, e.id, id, null, { ids, kind: 'weighted' }), s);
  assert.throws(() => changeSetType(s, p.id, p.sets[0].id, 'drop', { ids, kind: 'timed' }), /can't be a drop set/);
});

test('changeSetType: starts from the last set of that type, in this routine or anywhere for an empty session', () => {
  const ids = fixedIds();
  const r = routineWith([slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'myo' })]);
  let past = startOn(r, { ids, now: at(2026, 11, 20) });
  const pe = past.entries[0];
  past = editSetPart(past, pe.id, pe.sets[2].id, pe.sets[2].parts[2].id, { reps: 2 });
  past = logAll(past, at(2026, 11, 20));

  let s = startOn(routineWith([slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb' })]), { ids });
  const [e] = s.entries;
  s = changeSetType(s, e.id, e.sets[0].id, 'myo', { ids, kind: 'weighted', sessions: [past] });
  assert.deepEqual(shape(s.entries[0].sets[0].parts).map((x) => x[2]), [5, 5, 2]);

  let empty = startEmptySession({ ids, now: NOW });
  empty = addExercise(empty, { ids, exercise: squat, sessions: [past], settings: LB });
  const [x] = empty.entries;
  empty = changeSetType(empty, x.id, x.sets[0].id, 'myo', { ids, kind: 'weighted', sessions: [past] });
  assert.deepEqual(shape(empty.entries[0].sets[0].parts).map((y) => y[2]), [5, 5, 2]);
});

// ── Blank weights ───────────────────────────────────────────────────

test('Blank drop weights fill once the main weight is set; until then Log asks for the weight', () => {
  const r = routineWith([slot('s1', 'Barbell_Squat', { setType: 'drop' })]);   // no start weight
  let s = startOn(r);
  const [e] = s.entries;
  const last = e.sets[2];
  assert.deepEqual(shape(last.parts), [[null, 'lb', 5], [null, 'lb', 5]]);
  assert.equal(missingValue(last, 'weighted'), 'weight');
  s = editSet(s, e.id, last.id, { weight: 100 });
  const filled = s.entries[0].sets[2];
  assert.deepEqual(shape(filled.parts), [[80, 'lb', 5], [60, 'lb', 5]]);
  assert.equal(missingValue(filled, 'weighted'), null);
  // A new main weight moves the drops by the same amount (phase 15).
  s = editSet(s, e.id, last.id, { weight: 120 });
  assert.deepEqual(shape(s.entries[0].sets[2].parts), [[100, 'lb', 5], [80, 'lb', 5]]);
  // A drop cleared by hand asks again.
  s = editSetPart(s, e.id, last.id, filled.parts[1].id, { weight: null });
  assert.equal(missingValue(s.entries[0].sets[2], 'weighted'), 'weight');
});

test('Bodyweight drops can stay blank: Log doesn\'t ask; added weight fills them', () => {
  const r = routineWith([slot('s1', 'Chin-Up', { reps: 8, setType: 'drop' })]);
  let s = startOn(r);
  const [e] = s.entries;
  const last = e.sets[2];
  assert.deepEqual(shape(last.parts), [[null, 'lb', 8], [null, 'lb', 8]]);
  assert.equal(missingValue(last, 'bodyweight'), null);
  s = editSet(s, e.id, last.id, { weight: 25 });
  assert.deepEqual(shape(s.entries[0].sets[2].parts), [[20, 'lb', 8], [15, 'lb', 8]]);
});

// ── Drops follow the main weight (step 15.6) ────────────────────────

// A drop set in lb (or `unit`) with drops at these weights, 8 reps each.
const mainDrops = (weight, drops, unit = 'lb') => ({
  id: 'x', weight, unit, reps: 5, type: 'drop',
  parts: drops.map((w, i) => ({ id: `p${i}`, weight: w, unit, reps: 8 })),
});
// The set with a new main weight (and unit), as editSet passes it.
const moved = (set, weight, unit = set.unit) => followMainWeight(set, { ...set, weight, unit });
const drops = (set) => set.parts.map((p) => [p.weight, p.unit]);

test('followMainWeight: each drop moves by the same amount, down or up', () => {
  const set = mainDrops(100, [80, 60]);
  assert.deepEqual(drops(moved(set, 60)), [[40, 'lb'], [20, 'lb']]);
  assert.deepEqual(drops(moved(set, 140)), [[120, 'lb'], [100, 'lb']]);
  // Drops from history keep their own gaps, not the 20% default.
  assert.deepEqual(drops(moved(mainDrops(135, [115, 95]), 155)), [[135, 'lb'], [115, 'lb']]);
  assert.equal(set.parts[0].weight, 80, 'input untouched');
});

test('followMainWeight: +5 then −5 puts the drops back', () => {
  const set = mainDrops(135, [115, 95]);
  const up = moved(set, 140);
  assert.deepEqual(drops(moved(up, 135)), drops(set));
  const kg = mainDrops(61.25, [50, 40], 'kg');
  assert.deepEqual(drops(moved(moved(kg, 63.75), 61.25)), drops(kg));
});

test('followMainWeight: a drop never goes below one step or above the stage before it', () => {
  assert.deepEqual(drops(moved(mainDrops(100, [80, 60]), 20)), [[5, 'lb'], [5, 'lb']]);
  // A 2 kg dumbbell: the step (2.5) would be heavier than the main set.
  assert.deepEqual(drops(moved(mainDrops(40, [32.5, 25], 'kg'), 2)), [[2, 'kg'], [2, 'kg']]);
});

test('followMainWeight: a new unit converts the drops, then keeps the gaps', () => {
  // 100 lb shows as 45.5 kg, 80 as 36.5 and 60 as 27: 45 kg is 0.5 lighter.
  assert.deepEqual(drops(moved(mainDrops(100, [80, 60]), 45, 'kg')), [[36, 'kg'], [26.5, 'kg']]);
});

test('followMainWeight: back to bodyweight clears the drops; added weight fills them again', () => {
  const set = mainDrops(20, [10, 5]);
  const bw = moved(set, null);
  assert.deepEqual(drops(bw), [[null, 'lb'], [null, 'lb']]);
  assert.equal(moved(bw, 0).parts, bw.parts, 'already blank: unchanged');
  assert.deepEqual(drops(moved(bw, 20)), [[15, 'lb'], [10, 'lb']]);
});

test('followMainWeight: from no main weight, drops with a weight keep it and blanks fill', () => {
  assert.deepEqual(drops(moved(mainDrops(null, [80, null]), 100)), [[80, 'lb'], [60, 'lb']]);
});

test('followMainWeight: the same weight, Normal sets and myo-reps change nothing', () => {
  const set = mainDrops(100, [80, 60]);
  assert.equal(moved(set, 100).parts, set.parts);
  const normal = { id: 'n', weight: 100, unit: 'lb', reps: 5 };
  const after = { ...normal, weight: 120 };
  assert.equal(followMainWeight(normal, after), after);
  const myo = { id: 'm', weight: 100, unit: 'lb', reps: 12, type: 'myo', parts: [{ id: 'p', weight: null, unit: null, reps: 5 }] };
  const myoAfter = { ...myo, weight: 120 };
  assert.equal(followMainWeight(myo, myoAfter), myoAfter);
});

test('A drop set\'s main weight edited in a session moves its drops', () => {
  const r = routineWith([slot('s1', 'Barbell_Squat', { startWeight: 100, startUnit: 'lb', setType: 'drop' })]);
  let s = startOn(r);
  const [e] = s.entries;
  const last = e.sets[2];
  assert.deepEqual(shape(last.parts), [[80, 'lb', 5], [60, 'lb', 5]]);
  s = editSet(s, e.id, last.id, { weight: 60, unit: 'lb' });
  assert.deepEqual(shape(s.entries[0].sets[2].parts), [[40, 'lb', 5], [20, 'lb', 5]]);
});

test('Apply to later sets fills each later drop set\'s blanks', async () => {
  const { editSetValues } = await import('../js/session.js');
  const r = routineWith([slot('s1', 'Barbell_Squat', { setType: 'drop', setTypeOn: 'all' })]);
  let s = startOn(r);
  const [e] = s.entries;
  s = editSetValues(s, e.id, e.sets[0].id, { weight: 100 }, { later: true });
  for (const set of s.entries[0].sets) assert.deepEqual(shape(set.parts), [[80, 'lb', 5], [60, 'lb', 5]]);
});

// ── Add set, supersets, skip, unlog, Finish ─────────────────────────

test('Add set after a typed set adds a Normal set', () => {
  const ids = fixedIds();
  const r = routineWith([slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'drop' })]);
  let s = startOn(r, { ids });
  s = addSet(s, s.entries[0].id, { ids, unit: 'lb' });
  const added = s.entries[0].sets.at(-1);
  assert.equal('type' in added, false);
  assert.equal('parts' in added, false);
  assert.deepEqual([added.weight, added.reps], [95, 5]);
});

test('Supersets: typed sets keep the round order, and a set\'s parts never become sets of their own', () => {
  const r = routineWith([
    slot('s1', 'Barbell_Squat', { group: 'g-1', startWeight: 95, startUnit: 'lb', setType: 'drop', setTypeOn: 'all' }),
    slot('s2', 'Chin-Up', { group: 'g-1', reps: 8, setType: 'myo' }),
  ]);
  const s = startOn(r);
  assert.deepEqual(setOrder(s), setOrder(strip(s)));
  assert.equal(setOrder(s).length, 6);
  assert.deepEqual(nextSet(s), nextSet(strip(s)));
  assert.deepEqual(setCounts(s), { done: 0, total: 6 });
  // Rest only after the round's last exercise, as for Normal sets.
  const plan = { routines: [r], settings: { ...LB, defaultRest: 90 } };
  const [a1, a2] = s.entries;
  assert.equal(restAfterTick(tickSet(s, a1.id, a1.sets[0].id, NOW), a1.id, a1.sets[0].id, NOW, plan).timers?.restEndsAt ?? null, null);
  const roundDone = tickSet(tickSet(s, a1.id, a1.sets[0].id, NOW), a2.id, a2.sets[0].id, NOW);
  assert.ok(restAfterTick(roundDone, a2.id, a2.sets[0].id, NOW, plan).timers.restEndsAt);
});

test('Skip, unskip and unlog keep a set\'s type and parts; Finish keeps done typed sets and drops the rest', () => {
  const r = routineWith([slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'drop', setTypeOn: 'all' })]);
  let s = startOn(r);
  const [e] = s.entries;
  const [one, two, three] = e.sets;
  s = skipSet(s, e.id, one.id);
  assert.deepEqual(s.entries[0].sets[0].parts, one.parts);
  s = unskipSet(s, e.id, one.id);
  s = tickSet(s, e.id, one.id, NOW);
  s = untickSet(s, e.id, one.id);
  assert.deepEqual(s.entries[0].sets[0].parts, one.parts);
  assert.equal(s.entries[0].sets[0].type, 'drop');
  s = tickSet(s, e.id, one.id, NOW);
  s = tickSet(s, e.id, two.id, NOW);
  s = skipSet(s, e.id, three.id);
  assert.equal(setsLeft(s), 0);
  const done = finishSession(s, NOW);
  assert.deepEqual(done.entries[0].sets.map((x) => [x.id, x.type, shape(x.parts)]),
    [[one.id, 'drop', [[75, 'lb', 5], [60, 'lb', 5]]], [two.id, 'drop', [[75, 'lb', 5], [60, 'lb', 5]]]]);
  for (const set of done.entries[0].sets) assert.equal('skipped' in set, false);
});

// ── Only the main set counts ────────────────────────────────────────

test('Parts never change targets, e1RM, set counts, volume, the summary or rest', () => {
  const ids = fixedIds();
  const r = routineWith([
    slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'drop', setTypeOn: 'all' }),
    slot('s2', 'Chin-Up', { reps: 8, setType: 'myo', setTypeOn: 'all' }),
  ], 'r1', 'linear');
  let s = startOn(r, { ids, now: at(2026, 11, 20) });
  // Heavy, long parts: if anything read them, the numbers would move.
  for (const e of s.entries) {
    for (const set of e.sets) {
      for (let i = 0; i < 4; i++) s = addSetPart(s, e.id, set.id, { ids });
      for (const part of s.entries.find((x) => x.id === e.id).sets.find((x) => x.id === set.id).parts) {
        s = editSetPart(s, e.id, set.id, part.id, e.exerciseId === 'Chin-Up' ? { reps: 30 } : { weight: 500, reps: 30 });
      }
    }
  }
  const plan = { routines: [r], settings: { ...LB, defaultRest: 90 } };
  const [sq] = s.entries;
  const tickedWith = restAfterTick(tickSet(s, sq.id, sq.sets[0].id, NOW), sq.id, sq.sets[0].id, NOW, plan);
  const tickedWithout = restAfterTick(tickSet(strip(s), sq.id, sq.sets[0].id, NOW), sq.id, sq.sets[0].id, NOW, plan);
  assert.deepEqual(tickedWith.timers, tickedWithout.timers);
  assert.deepEqual(setCounts(s), setCounts(strip(s)));
  assert.deepEqual(sessionSummary(s, NOW, exercises), sessionSummary(strip(s), NOW, exercises));

  const done = logAll(s, at(2026, 11, 20));
  const plain = strip(done);
  assert.equal(done.entries[0].sets[0].parts.length, 6);
  const exerciseOf = (id) => exercises.get(id);
  assert.deepEqual(sessionSets([done], exerciseOf), sessionSets([plain], exerciseOf));
  assert.deepEqual(bestE1rm({ sessions: [done], exercise: squat, units: 'lb' }), bestE1rm({ sessions: [plain], exercise: squat, units: 'lb' }));
  for (const exercise of [squat, chin]) {
    const sl = r.workouts[0].slots.find((x) => x.exerciseId === exercise.id);
    const rule = resolveRule({ slot: sl, routine: r, exercise });
    const target = (sessions) => nextTarget({
      slot: sl, exercise, rule, settings: LB, history: historyFor({ sessions, exerciseId: exercise.id, routineId: r.id }),
    });
    assert.deepEqual(target([done]), target([plain]), exercise.name);
  }
  // And the next session's main sets come out the same.
  const mains = (x) => x.entries.map((e) => e.sets.map((set) => [set.weight, set.reps, set.target]));
  assert.deepEqual(mains(startOn(r, { sessions: [done] })), mains(startOn(r, { sessions: [plain] })));
});

// ── Display (step 9.2) ──────────────────────────────────────────────

test('partCount: "2 drops", "1 mini-set"', () => {
  assert.equal(partCount('drop', 2), '2 drops');
  assert.equal(partCount('drop', 1), '1 drop');
  assert.equal(partCount('myo', 3), '3 mini-sets');
  assert.equal(partCount('myo', 1), '1 mini-set');
});

// ── Stages (step 12.1) ──────────────────────────────────────────────

const dropOf = (main, parts) => withType(mainSet(main), 'drop', parts.map(([weight, reps, unit = 'lb'], i) => ({ id: `p${i}`, weight, unit, reps })));
const myoOf = (main, reps) => withType(mainSet(main), 'myo', reps.map((r, i) => ({ id: `m${i}`, weight: null, unit: null, reps: r })));

test('stagesText: a weighted drop set lists the main set first, then each drop', () => {
  const drop = dropOf({ weight: 95, reps: 5 }, [[75, 8], [60, 8]]);
  assert.deepEqual(stagesText(drop, 'weighted', 'lb'), {
    stages: ['95 × 5', '75 × 8', '60 × 8'],
    main: { load: '95', reps: '5' },
    spoken: 'Drop set: 95 pounds, 5 reps; then 75 pounds, 8 reps; then 60 pounds, 8 reps',
  });
  // In kg: converted and rounded to 0.5 (95 lb = 43 kg, 75 lb = 34, 60 lb = 27.2 → 27).
  assert.deepEqual(stagesText(drop, 'weighted', 'kg').stages, ['43 × 5', '34 × 8', '27 × 8']);
  assert.equal(stagesText(drop, 'weighted', 'kg').spoken,
    'Drop set: 43 kilograms, 5 reps; then 34 kilograms, 8 reps; then 27 kilograms, 8 reps');
});

test('stagesText: a part in the other unit shows in the display unit', () => {
  // Main set in lb; a drop saved in kg (20 kg = 44.1 lb → 44).
  const mixed = dropOf({ weight: 95, reps: 5 }, [[75, 8], [20, 8, 'kg']]);
  assert.deepEqual(stagesText(mixed, 'weighted', 'lb').stages, ['95 × 5', '75 × 8', '44 × 8']);
  // And the other way round: shown in kg, the kg part as it is.
  assert.deepEqual(stagesText(mixed, 'weighted', 'kg').stages, ['43 × 5', '34 × 8', '20 × 8']);
});

test('stagesText: a blank weight or rep count is "—", main set and parts alike', () => {
  const blank = dropOf({ reps: null }, [[null, null], [60, 8]]);
  assert.deepEqual(stagesText(blank, 'weighted', 'lb'), {
    stages: ['— × —', '— × —', '60 × 8'],
    main: { load: '—', reps: '—' },
    spoken: 'Drop set: no weight, no reps; then no weight, no reps; then 60 pounds, 8 reps',
  });
  // A blank main weight with a weight on the drops (Log asks for it first).
  assert.deepEqual(stagesText(dropOf({ reps: 5 }, [[75, 8]]), 'weighted', 'lb').main, { load: '—', reps: '5' });
});

test('stagesText: a bodyweight drop set reads BW, or +weight with added weight', () => {
  // No added weight: blank and 0 both read as bodyweight.
  const bw = dropOf({ weight: null, reps: 8 }, [[null, 6], [0, 4]]);
  assert.deepEqual(stagesText(bw, 'bodyweight', 'lb'), {
    stages: ['BW × 8', 'BW × 6', 'BW × 4'],
    main: { load: 'BW', reps: '8' },
    spoken: 'Drop set: bodyweight, 8 reps; then bodyweight, 6 reps; then bodyweight, 4 reps',
  });
  // Added weight, with a + on every stage that has some.
  const added = dropOf({ weight: 20, reps: 8 }, [[10, 8], [null, 6]]);
  assert.deepEqual(stagesText(added, 'bodyweight', 'lb'), {
    stages: ['+20 × 8', '+10 × 8', 'BW × 6'],
    main: { load: '+20', reps: '8' },
    spoken: 'Drop set: plus 20 pounds, 8 reps; then plus 10 pounds, 8 reps; then bodyweight, 6 reps',
  });
  // In kg: 20 lb = 9 kg, 10 lb = 4.5 kg.
  assert.deepEqual(stagesText(added, 'bodyweight', 'kg').stages, ['+9 × 8', '+4.5 × 8', 'BW × 6']);
});

test('stagesText: myo-reps list the main weight and reps, then each mini-set\'s reps', () => {
  const myo = myoOf({ weight: 95, reps: 12 }, [5, 4, 3]);
  assert.deepEqual(stagesText(myo, 'weighted', 'lb'), {
    stages: ['95 × 12', '5', '4', '3'],
    main: { load: '95', reps: '12' },
    spoken: 'Myo-reps: 95 pounds, 12 reps; then 5 reps; then 4 reps; then 3 reps',
  });
  // Bodyweight, and a blank mini-set.
  const bw = myoOf({ weight: null, reps: 10 }, [5, null]);
  assert.deepEqual(stagesText(bw, 'bodyweight', 'lb'), {
    stages: ['BW × 10', '5', '—'],
    main: { load: 'BW', reps: '10' },
    spoken: 'Myo-reps: bodyweight, 10 reps; then 5 reps; then no reps',
  });
});

test('stagesText: 8 parts make 9 stages, and 102.5 stays whole; a Normal set is null', () => {
  const eight = dropOf({ weight: 102.5, reps: 12 }, Array.from({ length: 8 }, () => [102.5, 12]));
  const { stages, main } = stagesText(eight, 'weighted', 'lb');
  assert.equal(stages.length, 9);
  assert.ok(stages.every((s) => s === '102.5 × 12'));
  assert.deepEqual(main, { load: '102.5', reps: '12' });
  assert.equal(stagesText(mainSet({ weight: 95, reps: 5 }), 'weighted', 'lb'), null);
  assert.equal(stagesText(mainSet({}), 'bodyweight', 'kg'), null);
});

test('stagesText, no weight (phase 19): every stage is its reps only, and no weight is read out', () => {
  const off = { noWeight: true };
  const drop = dropOf({ reps: 18 }, [[null, 12], [null, null]]);
  assert.deepEqual(stagesText(drop, 'weighted', 'lb', off), {
    stages: ['18', '12', '—'],
    main: { load: null, reps: '18' },
    spoken: 'Drop set: 18 reps; then 12 reps; then no reps',
  });
  assert.deepEqual(stagesText(myoOf({ reps: 18 }, [5, 4]), 'weighted', 'kg', off), {
    stages: ['18', '5', '4'],
    main: { load: null, reps: '18' },
    spoken: 'Myo-reps: 18 reps; then 5 reps; then 4 reps',
  });
  // The option decides, not a blank weight.
  assert.equal(stagesText(drop, 'weighted', 'lb').stages[0], '— × 18');
  assert.equal(stagesText(dropOf({ weight: 95, reps: 5 }, [[75, 8]]), 'weighted', 'lb', off).stages.join(' · '), '5 · 8');
});

test('stagesText: the main stage is the first stage', () => {
  for (const [set, kind] of [
    [dropSet(), 'weighted'], [dropOf({ weight: 20, reps: 8 }, [[10, 8]]), 'bodyweight'], [myoOf({ weight: 95, reps: 12 }, [5]), 'weighted'],
  ]) {
    const { stages, main } = stagesText(set, kind, 'lb');
    assert.equal(stages[0], `${main.load} × ${main.reps}`);
  }
});

test('setWord: "Set", or the type\'s name', () => {
  assert.equal(setWord(mainSet({})), 'Set');
  assert.equal(setWord(dropSet()), 'Drop set');
  assert.equal(setWord(myoOf({ weight: 95, reps: 12 }, [5])), 'Myo-reps');
  // Back to Normal reads "Set" again.
  assert.equal(setWord(withType(dropSet(), null)), 'Set');
});

test('setSetParts: saves the Value sheet\'s parts; same session when unchanged; never on a Normal set', () => {
  const r = routineWith([slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'drop' })]);
  const s = startOn(r);
  const [e] = s.entries;
  const set = e.sets[2];
  const parts = [{ ...set.parts[0], weight: 70 }, { id: 'new1', weight: 50, unit: 'lb', reps: 6 }, set.parts[1]];
  const next = setSetParts(s, e.id, set.id, parts);
  assert.deepEqual(shape(next.entries[0].sets[2].parts), [[70, 'lb', 5], [50, 'lb', 6], [60, 'lb', 5]]);
  assert.equal(next.entries[0].sets[2].type, 'drop');
  assert.equal(setSetParts(s, e.id, set.id, set.parts.map((p) => ({ ...p }))), s);
  assert.throws(() => setSetParts(s, e.id, e.sets[0].id, parts), /Normal set has no parts/);
  assert.throws(() => setSetParts(s, e.id, set.id, []), /1–8 parts/);
});

// ── Plan (step 9.3) ─────────────────────────────────────────────────

// The same routine with every slot Normal.
const normalPlan = (r) => ({
  ...r,
  workouts: r.workouts.map((w) => ({ ...w, slots: w.slots.map(({ setType, setTypeOn, ...rest }) => rest) })),
});

test('A typed plan starts typed and matches the same plan with Normal sets: set counts, zones, targets', () => {
  const typed = routineWith([
    slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'drop', setTypeOn: 'all' }),
    slot('s2', 'Chin-Up', { reps: 8, setType: 'myo', setTypeOn: 'last' }),
    slot('s3', 'Bench', { startWeight: 135, startUnit: 'lb', setType: 'myo', setTypeOn: 'all' }),
    slot('s4', 'Plank', { reps: undefined, seconds: 45 }),
  ], 'r1', 'linear');
  const normal = normalPlan(typed);
  const exerciseOf = (id) => exercises.get(id);
  assert.deepEqual(plannedWeeklySets(typed, exerciseOf), plannedWeeklySets(normal, exerciseOf));
  assert.deepEqual(zoneVolume(plannedWeeklySets(typed, exerciseOf)), zoneVolume(plannedWeeklySets(normal, exerciseOf)));

  const day1 = at(2026, 11, 20);
  const a = startOn(typed, { now: day1 });
  const b = startOn(normal, { now: day1 });
  assert.deepEqual(a.entries.map((e) => e.sets.map((set) => set.type ?? 'normal')), [
    ['drop', 'drop', 'drop'], ['normal', 'normal', 'myo'], ['myo', 'myo', 'myo'], ['normal', 'normal', 'normal'],
  ]);
  assert.ok(b.entries.every((e) => e.sets.every((set) => !('type' in set) && !('parts' in set))));
  assert.deepEqual(setCounts(a), setCounts(b));
  const mains = (x) => x.entries.map((e) => [e.exerciseId, e.planned, e.why, e.sets.map((set) => [set.weight, set.unit, set.reps, set.seconds, set.target])]);
  assert.deepEqual(mains(a), mains(b));

  // After a logged session each, the next targets and why lines still match.
  const doneA = logAll(a, at(2026, 11, 20, 13));
  const doneB = logAll(b, at(2026, 11, 20, 13));
  assert.deepEqual(mains(startOn(typed, { sessions: [doneA] })), mains(startOn(normal, { sessions: [doneB] })));
});

test('Changing a slot\'s set type changes only later sessions, not one in progress or history', () => {
  const r = routineWith([slot('s1', 'Barbell_Squat', { startWeight: 95, startUnit: 'lb', setType: 'drop', setTypeOn: 'all' })]);
  const done = logAll(startOn(r, { now: at(2026, 11, 20) }), at(2026, 11, 20, 13));
  const active = startOn(r, { sessions: [done] });
  const [doneBefore, activeBefore] = [structuredClone(done), structuredClone(active)];

  let routines = [r];
  routines = updateSlot(routines, 'r1', 'r1-w', 's1', { setType: 'myo', setTypeOn: 'last' });
  assert.deepEqual(routines[0].workouts[0].slots[0].setType, 'myo');
  assert.deepEqual(done, doneBefore);
  assert.deepEqual(active, activeBefore);
  assert.equal(r.workouts[0].slots[0].setType, 'drop', 'the plan passed in is untouched');
  // The session in progress keeps its drop sets and goes on as it was.
  const [e] = active.entries;
  assert.deepEqual(e.sets.map((set) => set.type), ['drop', 'drop', 'drop']);

  // The next start follows the plan: myo-reps on the last set, then Normal.
  const next = startOn(routines[0], { sessions: [done] });
  assert.deepEqual(next.entries[0].sets.map((set) => set.type ?? 'normal'), ['normal', 'normal', 'myo']);
  routines = updateSlot(routines, 'r1', 'r1-w', 's1', { setType: null });
  assert.equal('setTypeOn' in routines[0].workouts[0].slots[0], false);
  assert.ok(startOn(routines[0], { sessions: [done] }).entries[0].sets.every((set) => !('type' in set)));
  assert.deepEqual(done, doneBefore);
});

// ── No weight (SPEC §4–5, phase 19) ─────────────────────────────────

const effortSlot = (extra = {}) => slot('s1', 'Bench', {
  rule: 'effort', effortTarget: { scale: 'rpe', value: 8 }, startWeight: 100, startUnit: 'lb', setType: 'drop', ...extra,
});
const typedSet = (s) => s.entries[0].sets[2];

test('No weight: drops start with reps only and log; the start weight doesn\'t fill them', () => {
  const s = startOn(routineWith([effortSlot({ noWeight: true })]));
  assert.deepEqual(shape(typedSet(s).parts), [[null, 'lb', 5], [null, 'lb', 5]]);
  assert.equal(missingValue(typedSet(s), 'weighted', s.entries[0]), null);
});

test('No weight: last time\'s drops keep their reps but lose their weights, and the reverse fills them', () => {
  const ids = fixedIds();
  const on = routineWith([effortSlot()]);
  const off = routineWith([effortSlot({ noWeight: true })]);
  const withWeight = logAll(startOn(on, { ids }), at(2026, 11, 20));
  assert.deepEqual(shape(typedSet(withWeight).parts), [[80, 'lb', 5], [60, 'lb', 5]]);
  const without = startOn(off, { ids, sessions: [withWeight] });
  assert.equal(typedSet(without).weight, null);
  assert.deepEqual(shape(typedSet(without).parts), [[null, 'lb', 5], [null, 'lb', 5]]);

  const again = startOn(on, { ids, sessions: [logAll(without, at(2026, 11, 22))] });
  assert.equal(typedSet(again).weight, 100);
  assert.deepEqual(shape(typedSet(again).parts), [[80, 'lb', 5], [60, 'lb', 5]]);
});

test('No weight: a set changed to a drop set mid-session gets no weights, from history or defaults', () => {
  const ids = fixedIds();
  const past = logAll(startOn(routineWith([effortSlot()]), { ids }), at(2026, 11, 20));
  for (const sessions of [[], [past]]) {
    let s = startOn(routineWith([effortSlot({ noWeight: true, setType: undefined })]), { ids, sessions });
    const [e] = s.entries;
    s = changeSetType(s, e.id, e.sets[0].id, 'drop', { ids, kind: 'weighted', sessions });
    s = addSetPart(s, e.id, e.sets[0].id, { ids });
    const [first] = s.entries[0].sets;
    assert.deepEqual(first.parts.map((p) => p.weight), [null, null, null]);
    assert.equal(missingValue(first, 'weighted', s.entries[0]), null);
  }
});

test('No weight: myo-reps start as usual and log', () => {
  const s = startOn(routineWith([effortSlot({ noWeight: true, setType: 'myo' })]));
  assert.deepEqual(shape(typedSet(s).parts), [[null, null, 5], [null, null, 5], [null, null, 5]]);
  assert.equal(missingValue(typedSet(s), 'weighted', s.entries[0]), null);
});

test('No weight: no e1RM, but the muscle map counts the sets', () => {
  const past = logAll(startOn(routineWith([effortSlot({ noWeight: true })])), at(2026, 11, 20));
  assert.equal(bestE1rm({ sessions: [past], exercise: bench, units: 'lb' }), null);
  const counts = sessionSets([past], (id) => exercises.get(id));
  assert.deepEqual([counts.chest, counts.triceps], [3, 1.5]);
});
