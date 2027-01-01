import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SCHEMA, KINDS, RULES, ACCENTS, withCurrentAccent, ID_LENGTH, EFFORT_VALUES, isEffortTarget,
  shortId, makeIds, defaultSettings, emptyConfig,
  createRoutine, createSoloRoutine, createWorkout, createSlot, createSession, createEntry, createSet,
} from '../js/model.js';

// A predictable UUID source: 00000001-…, 00000002-…, …
function fixedUuids() {
  let n = 0;
  return () => {
    n += 1;
    return `${n.toString(16).padStart(8, '0')}-aaaa-4bbb-8ccc-dddddddddddd`;
  };
}
const fixedIds = () => makeIds(fixedUuids());

const STARTED = '2026-11-22T17:30:00.000Z';

// ── Ids ─────────────────────────────────────────────────────────────

const BAD_EFFORT_TARGETS = [
  null, 8, 'rpe', [], {}, { scale: 'rpe' }, { scale: 'off', value: 8 }, { scale: 'rpe', value: '8' },
  { scale: 'rpe', value: 5.5 }, { scale: 'rpe', value: 8.25 }, { scale: 'rpe', value: 10.5 },
  { scale: 'rir', value: -1 }, { scale: 'rir', value: 1.5 }, { scale: 'rir', value: 6 },
];

test('shortId keeps the first 8 hex digits of a UUID', () => {
  assert.equal(ID_LENGTH, 8);
  assert.equal(shortId('3F9A1C2E-7B4D-4E8F-9A0B-1C2D3E4F5A6B'), '3f9a1c2e');
  assert.equal(shortId('3f9a1c2e7b4d4e8f9a0b1c2d3e4f5a6b'), '3f9a1c2e');
});

test('shortId rejects things that are not UUIDs', () => {
  for (const v of ['', 'xyz', '1234', 'not-a-uuid-at-all', undefined]) {
    assert.throws(() => shortId(v), /Not a UUID/, String(v));
  }
});

test('makeIds with an injected source gives predictable ids and prefixes', () => {
  const ids = fixedIds();
  assert.equal(ids.id(), '00000001');
  assert.equal(ids.custom(), 'c-00000002');
  assert.equal(ids.group(), 'g-00000003');
  assert.equal(ids.id(), '00000004');
});

test('makeIds with the default source gives fresh 8-hex-digit ids', () => {
  const ids = makeIds();
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const id = ids.id();
    assert.match(id, /^[0-9a-f]{8}$/);
    seen.add(id);
  }
  assert.equal(seen.size, 200);
  assert.match(ids.custom(), /^c-[0-9a-f]{8}$/);
  assert.match(ids.group(), /^g-[0-9a-f]{8}$/);
});

test('makeIds falls back to getRandomValues where randomUUID is missing', () => {
  const real = globalThis.crypto;
  const fake = { getRandomValues: (a) => real.getRandomValues(a) };
  Object.defineProperty(globalThis, 'crypto', { value: fake, configurable: true });
  try {
    assert.match(makeIds().id(), /^[0-9a-f]{8}$/);
  } finally {
    Object.defineProperty(globalThis, 'crypto', { value: real, configurable: true });
  }
});

// ── Settings and config ─────────────────────────────────────────────

test('schema is 1', () => {
  assert.equal(SCHEMA, 1);
});

test('defaultSettings match the SPEC §3 defaults', () => {
  assert.deepEqual(defaultSettings(), {
    units: 'lb',
    effort: 'off',
    theme: 'system',
    accent: 'blue',
    equipment: [],
    keepHistory: null,
    defaultRest: 120,
    keepAwake: true,
  });
  assert.deepEqual(ACCENTS, ['blue', 'violet', 'pink', 'ocean', 'orange', 'black']);
});

test('withCurrentAccent: each accent that is gone becomes the one that replaced it', () => {
  for (const [old, now] of [['aqua', 'ocean'], ['white', 'black'], ['lime', 'blue'], ['sand', 'blue']]) {
    const settings = { units: 'kg', accent: old };
    assert.deepEqual(withCurrentAccent(settings), { units: 'kg', accent: now }, old);
    assert.equal(settings.accent, old, 'the settings passed in are not changed');
  }
});

test('withCurrentAccent: a current accent, an unknown one or no settings is left alone', () => {
  for (const accent of [...ACCENTS, 'green', 'Aqua', 'constructor', '', null, 3, ['aqua'], undefined]) {
    const settings = { accent };
    assert.equal(withCurrentAccent(settings), settings, String(accent));
  }
  for (const settings of [undefined, null, {}, 'aqua']) assert.equal(withCurrentAccent(settings), settings);
});

test('defaultSettings returns a fresh object each time', () => {
  const a = defaultSettings();
  a.units = 'kg';
  a.equipment.push('barbell');
  assert.equal(defaultSettings().units, 'lb');
  assert.deepEqual(defaultSettings().equipment, []);
});

test('emptyConfig is an empty split doc with schema 1', () => {
  assert.deepEqual(emptyConfig(), {
    schema: 1,
    settings: defaultSettings(),
    routines: [],
    customExercises: [],
    logMonths: [],
  });
  const a = emptyConfig();
  a.routines.push('x');
  a.logMonths.push('2026-11');
  assert.deepEqual(emptyConfig().routines, []);
  assert.deepEqual(emptyConfig().logMonths, []);
});

// ── Plan factories ──────────────────────────────────────────────────

test('createRoutine: active, Repeat and no workouts by default', () => {
  assert.deepEqual(createRoutine(fixedIds(), { name: 'Greyskull' }), {
    id: '00000001', name: 'Greyskull', active: true, rule: 'repeat', perWeek: null, workouts: [],
  });
});

test('createRoutine takes workouts per week: 1–14, or null to follow the workouts', () => {
  for (const ok of [null, 1, 6, 14]) assert.equal(createRoutine(fixedIds(), { perWeek: ok }).perWeek, ok);
  for (const bad of [0, 15, -1, 2.5, '3', NaN, true]) {
    assert.throws(() => createRoutine(fixedIds(), { perWeek: bad }), /Not a number of workouts per week/);
  }
});

test('createRoutine takes a rule and rejects unknown ones', () => {
  const r = createRoutine(fixedIds(), { name: 'GSLP', rule: 'greyskull', active: false });
  assert.equal(r.rule, 'greyskull');
  assert.equal(r.active, false);
  for (const rule of RULES) assert.doesNotThrow(() => createRoutine(fixedIds(), { rule }));
  assert.throws(() => createRoutine(fixedIds(), { rule: 'wave' }), /Unknown rule "wave"/);
});

test('createWorkout: id, name, empty slots', () => {
  assert.deepEqual(createWorkout(fixedIds(), { name: 'Upper A' }), {
    id: '00000001', name: 'Upper A', slots: [],
  });
});

test('factories copy list arguments rather than sharing them', () => {
  const slots = [];
  const w = createWorkout(fixedIds(), { name: 'A', slots });
  w.slots.push('x');
  assert.deepEqual(slots, []);
  const r1 = createRoutine(fixedIds());
  const r2 = createRoutine(fixedIds());
  r1.workouts.push('x');
  assert.deepEqual(r2.workouts, []);
});

test('createSlot: 3 sets, no group, overrides null, optional fields absent', () => {
  assert.deepEqual(createSlot(fixedIds(), { exerciseId: 'Barbell_Squat' }), {
    id: '00000001', exerciseId: 'Barbell_Squat', group: null, sets: 3,
    increment: null, rule: null, rest: null,
  });
});

test('createSlot keeps the optional target fields it is given', () => {
  const ids = fixedIds();
  assert.deepEqual(
    createSlot(ids, { exerciseId: 'Barbell_Squat', sets: 5, reps: 5, startWeight: 135, startUnit: 'lb' }),
    { id: '00000001', exerciseId: 'Barbell_Squat', group: null, sets: 5, reps: 5, startWeight: 135, startUnit: 'lb',
      increment: null, rule: null, rest: null },
  );
  assert.deepEqual(
    createSlot(ids, { exerciseId: 'Dumbbell_Bench_Press', repMin: 8, repMax: 12, group: 'g-00000009' }),
    { id: '00000002', exerciseId: 'Dumbbell_Bench_Press', group: 'g-00000009', sets: 3, repMin: 8, repMax: 12,
      increment: null, rule: null, rest: null },
  );
  const plank = createSlot(ids, { exerciseId: 'Plank', seconds: 45 });
  assert.equal(plank.seconds, 45);
  assert.equal('reps' in plank, false);
});

test('createSlot: a start weight comes with its unit, and the unit only with a weight', () => {
  assert.equal(createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', startWeight: 60, startUnit: 'kg' }).startUnit, 'kg');
  assert.throws(() => createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', startWeight: 135 }), /needs a unit/);
  assert.throws(() => createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', startWeight: 135, startUnit: 'st' }), /needs a unit/);
  assert.throws(() => createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', startUnit: 'lb' }), /only goes with a startWeight/);
  assert.equal('startUnit' in createSlot(fixedIds(), { exerciseId: 'Plank', seconds: 45 }), false);
});

test('createSlot: an increment comes with its unit, and the unit only with an increment', () => {
  assert.deepEqual(createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', increment: 10, incrementUnit: 'lb' }), {
    id: '00000001', exerciseId: 'Barbell_Squat', group: null, sets: 3,
    increment: 10, incrementUnit: 'lb', rule: null, rest: null,
  });
  assert.equal(createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', increment: 2.5, incrementUnit: 'kg' }).incrementUnit, 'kg');
  assert.throws(() => createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', increment: 5 }), /increment needs a unit/);
  assert.throws(() => createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', increment: 5, incrementUnit: 'st' }), /increment needs a unit/);
  assert.throws(() => createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', incrementUnit: 'lb' }), /only goes with an increment/);
  assert.equal('incrementUnit' in createSlot(fixedIds(), { exerciseId: 'Barbell_Squat' }), false);
});

test('createSlot needs an exerciseId and a known rule override', () => {
  assert.throws(() => createSlot(fixedIds(), {}), /needs an exerciseId/);
  assert.throws(() => createSlot(fixedIds(), { exerciseId: 'Plank', rule: 'wave' }), /Unknown rule/);
  assert.equal(createSlot(fixedIds(), { exerciseId: 'Plank', rule: 'time' }).rule, 'time');
});

test('isEffortTarget: RIR 0–5 whole or RPE 6–10 in halves, never blank', () => {
  for (const scale of ['rir', 'rpe']) {
    for (const value of EFFORT_VALUES[scale]) assert.equal(isEffortTarget({ scale, value }), true);
  }
  for (const bad of BAD_EFFORT_TARGETS) assert.equal(isEffortTarget(bad), false, JSON.stringify(bad));
  assert.equal(isEffortTarget(undefined), false);
});

test('createSlot: an effort target only when given, and only a valid one', () => {
  const effortTarget = { scale: 'rir', value: 2 };
  const slot = createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', rule: 'effort', effortTarget });
  assert.equal(slot.rule, 'effort');
  assert.deepEqual(slot.effortTarget, effortTarget);
  assert.equal('effortTarget' in createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', rule: 'effort' }), false);
  for (const bad of BAD_EFFORT_TARGETS) {
    assert.throws(() => createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', effortTarget: bad }), /Not a valid effort target/);
  }
});

test('createSet: an effort on the target only when given, and only a valid one', () => {
  const effort = { scale: 'rpe', value: 8.5 };
  assert.deepEqual(createSet(fixedIds(), { target: { effort } }).target,
    { weight: null, reps: null, seconds: null, distance: null, amrap: false, effort });
  assert.equal('effort' in createSet(fixedIds()).target, false);
  for (const bad of BAD_EFFORT_TARGETS) {
    assert.throws(() => createSet(fixedIds(), { target: { effort: bad } }), /Not a valid effort target/);
  }
});

test('noWeight, on a slot or an entry: true or no key (phase 19)', () => {
  for (const make of [createSlot, createEntry]) {
    assert.equal(make(fixedIds(), { exerciseId: 'x', noWeight: true }).noWeight, true);
    assert.equal('noWeight' in make(fixedIds(), { exerciseId: 'x' }), false);
    for (const bad of [false, null, 1]) assert.throws(() => make(fixedIds(), { exerciseId: 'x', noWeight: bad }), /noWeight is true or missing/);
  }
});

test('createSet: a target rep range needs both ends, in order, beside an effort (phase 19)', () => {
  const effort = { scale: 'rpe', value: 8 };
  const { target } = createSet(fixedIds(), { target: { effort, repMin: 15, repMax: 20 } });
  assert.deepEqual([target.repMin, target.repMax, target.reps], [15, 20, null]);
  assert.throws(() => createSet(fixedIds(), { target: { repMin: 15, repMax: 20 } }), /only goes with an effort target/);
  for (const bad of [{ repMin: 15 }, { repMax: 20 }, { repMin: 20, repMax: 15 }, { repMin: 0, repMax: 5 }, { repMin: 8.5, repMax: 12 }]) {
    assert.throws(() => createSet(fixedIds(), { target: { effort, ...bad } }), /Not a valid rep range/);
  }
});

// ── Log factories ───────────────────────────────────────────────────

test('createSession: from a workout, not finished, no timers', () => {
  const s = createSession(fixedIds(), {
    name: 'Upper A', routineId: 'r1', workoutId: 'w1', startedAt: STARTED,
  });
  assert.deepEqual(s, {
    id: '00000001', routineId: 'r1', workoutId: 'w1', name: 'Upper A',
    startedAt: STARTED, finishedAt: null, entries: [],
  });
  assert.equal('timers' in s, false);
});

test('createSession: an empty session has no routine or workout', () => {
  const s = createSession(fixedIds(), { name: 'Workout', startedAt: '2026-11-22T09:00:00-05:00' });
  assert.equal(s.routineId, null);
  assert.equal(s.workoutId, null);
});

test('createSession needs an ISO startedAt', () => {
  for (const startedAt of [undefined, '', 'yesterday', '2026-11-22', 1763832600000, '2026-13-45T00:00:00Z']) {
    assert.throws(() => createSession(fixedIds(), { startedAt }), /startedAt/, String(startedAt));
  }
});

test('createEntry: id, exercise, group, why, sets; not skipped', () => {
  const e = createEntry(fixedIds(), { exerciseId: 'Barbell_Squat', why: 'First time · your start weight' });
  assert.deepEqual(e, {
    id: '00000001', exerciseId: 'Barbell_Squat', group: null,
    why: 'First time · your start weight', sets: [],
  });
  assert.equal('skipped' in e, false);
  assert.equal('planned' in e, false, 'no key without a plan');
  assert.equal(createEntry(fixedIds(), { exerciseId: 'Barbell_Squat', planned: 3 }).planned, 3);
  assert.throws(() => createEntry(fixedIds(), {}), /needs an exerciseId/);
});

test('createSet: blank and not done by default', () => {
  assert.deepEqual(createSet(fixedIds()), {
    id: '00000001',
    target: { weight: null, reps: null, seconds: null, distance: null, amrap: false },
    weight: null, unit: null, reps: null, seconds: null, distance: null, effort: null,
    done: false, doneAt: null,
  });
});

test('createSet merges a partial target and keeps the values given', () => {
  const set = createSet(fixedIds(), {
    target: { weight: 135, reps: 5, amrap: true },
    weight: 135, unit: 'lb', reps: 5,
  });
  assert.deepEqual(set.target, { weight: 135, reps: 5, seconds: null, distance: null, amrap: true });
  assert.equal(set.weight, 135);
  assert.equal(set.unit, 'lb');
  assert.equal(set.reps, 5);
  assert.equal(set.done, false);
});

test('createSet: a cardio set and an effort value', () => {
  const run = createSet(fixedIds(), { target: { seconds: 1200, distance: 5 }, unit: 'kg', seconds: 1200, distance: 5 });
  assert.equal(run.distance, 5);
  assert.deepEqual(run.target, { weight: null, reps: null, seconds: 1200, distance: 5, amrap: false });
  const rir = createSet(fixedIds(), { effort: { scale: 'rir', value: 2 } });
  assert.deepEqual(rir.effort, { scale: 'rir', value: 2 });
});

test('createSet rejects an unknown unit', () => {
  assert.throws(() => createSet(fixedIds(), { unit: 'lbs' }), /Unknown unit "lbs"/);
});

test('kinds match SPEC §2', () => {
  assert.deepEqual([...KINDS], ['weighted', 'bodyweight', 'timed', 'cardio']);
});

// ── Set types (phase 9) ─────────────────────────────────────────────

test('createSlot: a set type comes with setTypeOn (last unless given); Normal has neither key', () => {
  const plain = createSlot(fixedIds(), { exerciseId: 'Barbell_Squat' });
  assert.equal('setType' in plain, false);
  assert.equal('setTypeOn' in plain, false);
  const drop = createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', setType: 'drop' });
  assert.deepEqual([drop.setType, drop.setTypeOn], ['drop', 'last']);
  const myo = createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', setType: 'myo', setTypeOn: 'all' });
  assert.deepEqual([myo.setType, myo.setTypeOn], ['myo', 'all']);
  assert.throws(() => createSlot(fixedIds(), { exerciseId: 'x', setType: 'cluster' }), /Unknown set type/);
  assert.throws(() => createSlot(fixedIds(), { exerciseId: 'x', setTypeOn: 'all' }), /only goes with a setType/);
  assert.throws(() => createSlot(fixedIds(), { exerciseId: 'x', setType: 'drop', setTypeOn: 'first' }), /Unknown setTypeOn/);
});

test('createSet: a type and 1–8 parts go together; Normal has neither key', () => {
  const plain = createSet(fixedIds(), { unit: 'lb' });
  assert.equal('type' in plain, false);
  assert.equal('parts' in plain, false);
  const parts = [{ id: 'p1', weight: 75, unit: 'lb', reps: 8 }];
  const drop = createSet(fixedIds(), { unit: 'lb', weight: 95, type: 'drop', parts });
  assert.equal(drop.type, 'drop');
  assert.deepEqual(drop.parts, parts);
  assert.notEqual(drop.parts[0], parts[0], 'parts are copied');
  assert.throws(() => createSet(fixedIds(), { type: 'drop' }), /go together/);
  assert.throws(() => createSet(fixedIds(), { parts }), /go together/);
  assert.throws(() => createSet(fixedIds(), { type: 'drop', parts: [] }), /1–8 parts/);
  assert.throws(() => createSet(fixedIds(), { type: 'drop', parts: Array(9).fill(parts[0]) }), /1–8 parts/);
  assert.throws(() => createSet(fixedIds(), { type: 'giant', parts }), /Unknown set type/);
});

// ── Solo workouts (phase 15) ────────────────────────────────────────

test('createSoloRoutine: solo, never active, Repeat, no name, perWeek or next choice', () => {
  assert.deepEqual(createSoloRoutine(fixedIds()), {
    id: '00000001', name: '', active: false, rule: 'repeat', perWeek: null, workouts: [], solo: true,
  });
});
