import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { makeIds } from '../js/model.js';
import {
  EQUIPMENT, MUSCLES, LOWER_MUSCLES, NO_FILTERS,
  muscleLabel, equipmentLabel, regionFor, exerciseSubline,
  mergeLibrary, exerciseIndex, matchesQuery, matchesEquipment, matchesMuscle,
  filterLibrary, filterOptions, toggleEquipment, filtersShowing,
  customExerciseErrors, createCustomExercise, isExerciseUsed, removeCustomExercise,
  exerciseDetails, MECHANIC_LABELS, FORCE_LABELS,
} from '../js/library.js';
import * as build from '../scripts/build-library.mjs';

// A predictable UUID source: 00000001-…, 00000002-…, …
function fixedIds() {
  let n = 0;
  return makeIds(() => {
    n += 1;
    return `${n.toString(16).padStart(8, '0')}-aaaa-4bbb-8ccc-dddddddddddd`;
  });
}

const ex = (id, name, equipment, primary, extra = {}) => ({
  id, name, kind: 'weighted', equipment, region: regionFor(primary[0]),
  muscles: { primary, secondary: [] }, ...extra,
});

const bench = ex('Barbell_Bench_Press', 'Bench Press', 'barbell', ['chest']);
const dbBench = ex('Dumbbell_Bench_Press', 'Dumbbell Bench Press', 'dumbbell', ['chest']);
const squat = ex('Barbell_Squat', 'Back Squat', 'barbell', ['quadriceps']);
const gobl = ex('Goblet_Squat', 'Goblet Squat', 'kettlebell', ['quadriceps', 'glutes']);
const curl = ex('Dumbbell_Curl', 'Dumbbell Curl', 'dumbbell', ['biceps']);
const pullUp = ex('Pullups', 'Pull-Up', 'bodyweight', ['lats'], { kind: 'bodyweight' });
const shrug = ex('Neck_Thing', 'Neck Curl', 'other', ['neck']);
const BUILT_IN = [bench, dbBench, squat, gobl, curl, pullUp, shrug];

const myRow = ex('c-11111111', 'Seal row', 'machine', ['middle back'], { custom: true });
const gone = ex('c-22222222', 'Old press', 'barbell', ['shoulders'], { custom: true, hidden: true });
const bare = ex('c-33333333', 'Towel hold', null, ['forearms'], { custom: true });
const CUSTOM = [myRow, gone, bare];

const names = (list) => list.map((e) => e.name);
const filters = (f) => ({ ...NO_FILTERS, ...f });

// ── Constants stay in step with the build script ────────────────────

test('equipment, muscles and lower muscles match scripts/build-library.mjs', () => {
  assert.deepEqual([...EQUIPMENT].sort(), [...build.EQUIPMENT].sort());
  assert.deepEqual([...MUSCLES].sort(), [...build.MUSCLES].sort());
  assert.deepEqual([...LOWER_MUSCLES].sort(), [...build.LOWER_MUSCLES].sort());
  for (const m of MUSCLES) assert.equal(regionFor(m), build.regionFor([m]), m);
});

test('every equipment value has a label; muscles are capitalised', () => {
  for (const e of EQUIPMENT) assert.ok(equipmentLabel(e), e);
  assert.equal(equipmentLabel('bands'), 'Band');
  assert.equal(equipmentLabel('ez bar'), 'EZ bar');
  assert.equal(equipmentLabel(null), '');
  assert.equal(muscleLabel('lower back'), 'Lower back');
});

test('sub line: primary muscles · equipment', () => {
  assert.equal(exerciseSubline(bench), 'Chest · Barbell');
  assert.equal(exerciseSubline(gobl), 'Quadriceps, Glutes · Kettlebell');
  assert.equal(exerciseSubline(bare), 'Forearms');
});

// ── Merge ───────────────────────────────────────────────────────────

test('merge: built-in + custom, hidden left out, sorted by name', () => {
  const merged = mergeLibrary(BUILT_IN, CUSTOM);
  assert.equal(merged.length, BUILT_IN.length + 2);
  assert.ok(!merged.includes(gone));
  assert.deepEqual(names(merged), [
    'Back Squat', 'Bench Press', 'Dumbbell Bench Press', 'Dumbbell Curl', 'Goblet Squat',
    'Neck Curl', 'Pull-Up', 'Seal row', 'Towel hold',
  ]);
});

test('merge sorts ignoring case and doesn\'t change its inputs', () => {
  const built = [ex('b', 'bench', 'barbell', ['chest']), ex('a', 'Arnold Press', 'dumbbell', ['shoulders'])];
  const copy = structuredClone(built);
  assert.deepEqual(names(mergeLibrary(built, [ex('c-1', 'Ab wheel', null, ['abdominals'], { custom: true })])),
    ['Ab wheel', 'Arnold Press', 'bench']);
  assert.deepEqual(built, copy);
});

test('exercise index keeps hidden exercises, so history can show their names', () => {
  const index = exerciseIndex(BUILT_IN, CUSTOM);
  assert.equal(index.get('c-22222222').name, 'Old press');
  assert.equal(index.get('Barbell_Squat'), squat);
  assert.equal(index.size, BUILT_IN.length + CUSTOM.length);
});

// ── Search ──────────────────────────────────────────────────────────

test('search: empty query matches everything', () => {
  assert.ok(matchesQuery(bench, ''));
  assert.ok(matchesQuery(bench, '   '));
});

test('search: case-insensitive, every word anywhere in the name', () => {
  assert.ok(matchesQuery(dbBench, 'BENCH'));
  assert.ok(matchesQuery(dbBench, 'press dumb'));
  assert.ok(!matchesQuery(bench, 'dumbbell bench'));
});

test('search: punctuation and spacing don\'t matter', () => {
  assert.ok(matchesQuery(pullUp, 'pull up'));
  assert.ok(matchesQuery(pullUp, 'pullup'));
  assert.ok(matchesQuery(pullUp, 'pull-up'));
  assert.ok(matchesQuery(ex('x', 'Crème Press', 'other', ['chest']), 'creme'));
  assert.ok(!matchesQuery(pullUp, 'push'));
});

// ── Filters ─────────────────────────────────────────────────────────

test('equipment filter: empty means any; several pieces are OR\'d', () => {
  assert.ok(matchesEquipment(bench, []));
  assert.ok(matchesEquipment(bench, ['dumbbell', 'barbell']));
  assert.ok(!matchesEquipment(bench, ['dumbbell']));
});

test('equipment filter: an exercise with no equipment always passes', () => {
  assert.ok(matchesEquipment(bare, ['barbell']));
});

test('muscle filter: primary muscles only; null means all', () => {
  assert.ok(matchesMuscle(gobl, 'glutes'));
  assert.ok(matchesMuscle(gobl, null));
  assert.ok(!matchesMuscle(bench, 'triceps'));
});

test('filterLibrary combines search, equipment and muscle', () => {
  const lib = mergeLibrary(BUILT_IN, CUSTOM);
  assert.equal(filterLibrary(lib).length, lib.length);
  assert.deepEqual(names(filterLibrary(lib, filters({ equipment: ['barbell'] }))),
    ['Back Squat', 'Bench Press', 'Towel hold']);
  assert.deepEqual(names(filterLibrary(lib, filters({ equipment: ['barbell', 'dumbbell'], muscle: 'chest' }))),
    ['Bench Press', 'Dumbbell Bench Press']);
  assert.deepEqual(names(filterLibrary(lib, filters({ query: 'squat', muscle: 'glutes' }))), ['Goblet Squat']);
  assert.deepEqual(filterLibrary(lib, filters({ query: 'zzz' })), []);
});

// ── Filter options with counts ──────────────────────────────────────

const counts = (options) => Object.fromEntries(options.map((o) => [o.id, o.count]));

test('options with no filters: every option that has exercises, with counts', () => {
  const lib = mergeLibrary(BUILT_IN, CUSTOM);
  const o = filterOptions(lib);
  assert.equal(o.all, lib.length);
  assert.deepEqual(counts(o.equipment), { barbell: 2, dumbbell: 2, machine: 1, bodyweight: 1, kettlebell: 1, other: 1 });
  assert.deepEqual(counts(o.muscles), {
    biceps: 1, chest: 2, forearms: 1, glutes: 1, lats: 1, 'middle back': 1, neck: 1, quadriceps: 2,
  });
  assert.ok(o.equipment.every((x) => !x.selected));
});

test('options keep chip order: equipment as EQUIPMENT, muscles alphabetical', () => {
  const o = filterOptions(mergeLibrary(BUILT_IN, CUSTOM));
  assert.deepEqual(o.equipment.map((x) => x.id), ['barbell', 'dumbbell', 'machine', 'bodyweight', 'kettlebell', 'other']);
  assert.deepEqual(o.muscles.map((x) => x.id), [...o.muscles.map((x) => x.id)].sort());
});

test('choosing equipment hides muscle options with no results', () => {
  const o = filterOptions(mergeLibrary(BUILT_IN, []), filters({ equipment: ['barbell'] }));
  assert.deepEqual(counts(o.muscles), { chest: 1, quadriceps: 1 });
  assert.equal(o.all, 2);
  // Equipment counts ignore the equipment selection itself.
  assert.deepEqual(counts(o.equipment), { barbell: 2, dumbbell: 2, bodyweight: 1, kettlebell: 1, other: 1 });
  assert.deepEqual(o.equipment.filter((x) => x.selected).map((x) => x.id), ['barbell']);
});

test('choosing a muscle hides equipment options with no results', () => {
  const o = filterOptions(mergeLibrary(BUILT_IN, []), filters({ muscle: 'chest' }));
  assert.deepEqual(counts(o.equipment), { barbell: 1, dumbbell: 1 });
  // The muscle counts ignore the muscle selection itself.
  assert.equal(o.muscles.length, 6);
  assert.deepEqual(o.muscles.filter((x) => x.selected).map((x) => x.id), ['chest']);
});

test('a selected option with no results stays, so it can be turned off', () => {
  const lib = mergeLibrary(BUILT_IN, []);
  const o = filterOptions(lib, filters({ equipment: ['dumbbell'], muscle: 'quadriceps' }));
  assert.deepEqual(o.muscles.find((x) => x.id === 'quadriceps'), { id: 'quadriceps', count: 0, selected: true });
  const e = filterOptions(lib, filters({ equipment: ['kettlebell'], muscle: 'chest' }));
  assert.deepEqual(e.equipment.find((x) => x.id === 'kettlebell'), { id: 'kettlebell', count: 0, selected: true });
});

test('search narrows the counts too', () => {
  const o = filterOptions(mergeLibrary(BUILT_IN, CUSTOM), filters({ query: 'curl' }));
  assert.equal(o.all, 2);
  assert.deepEqual(counts(o.muscles), { biceps: 1, neck: 1 });
  assert.deepEqual(counts(o.equipment), { dumbbell: 1, other: 1 });
});

test('an exercise with two primary muscles counts once under each, once in All', () => {
  const o = filterOptions([gobl]);
  assert.equal(o.all, 1);
  assert.deepEqual(counts(o.muscles), { glutes: 1, quadriceps: 1 });
});

test('no equipment: counted under All and its muscle, not under any equipment chip', () => {
  const o = filterOptions([bare], filters({ equipment: ['barbell'] }));
  assert.equal(o.all, 1);
  assert.deepEqual(counts(o.muscles), { forearms: 1 });
  assert.deepEqual(counts(o.equipment), { barbell: 0 });
});

test('options against the real library: barbell leaves out muscles no barbell lift trains', () => {
  const library = JSON.parse(readFileSync(new URL('../data/library.json', import.meta.url), 'utf8'));
  const any = filterOptions(library);
  const barbell = filterOptions(library, filters({ equipment: ['barbell'] }));
  assert.equal(any.all, library.length);
  assert.ok(barbell.muscles.length < any.muscles.length);
  for (const { id, count } of barbell.muscles) {
    assert.equal(count, filterLibrary(library, filters({ equipment: ['barbell'], muscle: id })).length, id);
    assert.ok(count > 0);
  }
});

test('toggleEquipment adds and removes, keeping chip order', () => {
  assert.deepEqual(toggleEquipment([], 'dumbbell'), ['dumbbell']);
  assert.deepEqual(toggleEquipment(['dumbbell'], 'barbell'), ['barbell', 'dumbbell']);
  assert.deepEqual(toggleEquipment(['barbell', 'dumbbell'], 'barbell'), ['dumbbell']);
});

test('filtersShowing clears search and muscle and adds missing equipment', () => {
  const now = filters({ query: 'seal', equipment: ['barbell'], muscle: 'chest' });
  assert.deepEqual(filtersShowing(myRow, now), { query: '', equipment: ['barbell', 'machine'], muscle: null });
  assert.deepEqual(filtersShowing(bench, now), { query: '', equipment: ['barbell'], muscle: null });
  assert.deepEqual(filtersShowing(bare, now), { query: '', equipment: ['barbell'], muscle: null });
  assert.deepEqual(filtersShowing(myRow, NO_FILTERS), { query: '', equipment: [], muscle: null });
  for (const e of [myRow, bench, bare]) {
    assert.ok(filterLibrary([e], filtersShowing(e, now)).length === 1, e.name);
  }
});

// ── Custom exercises ────────────────────────────────────────────────

test('new exercise: name and primary muscle are enough; kind weighted, no equipment', () => {
  const made = createCustomExercise(fixedIds(), { name: '  Seal   row ', primary: 'middle back' });
  assert.deepEqual(made, {
    id: 'c-00000001',
    name: 'Seal row',
    kind: 'weighted',
    equipment: null,
    region: 'upper',
    muscles: { primary: ['middle back'], secondary: [] },
    custom: true,
  });
});

test('new exercise: kind, equipment and region from the muscle', () => {
  const made = createCustomExercise(fixedIds(), { name: 'Sled push', primary: 'quadriceps', kind: 'timed', equipment: 'other' });
  assert.equal(made.kind, 'timed');
  assert.equal(made.equipment, 'other');
  assert.equal(made.region, 'lower');
});

test('new exercise form errors', () => {
  assert.deepEqual(customExerciseErrors({ name: 'Row', primary: 'lats' }), {});
  assert.deepEqual(Object.keys(customExerciseErrors({ name: '  ', primary: null })), ['name', 'primary']);
  assert.ok(customExerciseErrors({ name: 'Row', primary: 'lat' }).primary);
  assert.ok(customExerciseErrors({ name: 'Row', primary: 'lats', kind: 'yoga' }).kind);
  assert.ok(customExerciseErrors({ name: 'Row', primary: 'lats', equipment: 'band' }).equipment);
  assert.throws(() => createCustomExercise(fixedIds(), { name: '', primary: 'lats' }), /Enter a name/);
});

const slot = (exerciseId) => ({ id: 's', exerciseId, group: null, sets: 3, increment: null, rule: null, rest: null });
const session = (exerciseId) => ({ id: 'x', entries: [{ id: 'e', exerciseId, group: null, why: '', sets: [] }] });

test('an exercise is used when a slot, a finished session or the active session has it', () => {
  const routines = [{ id: 'r', name: 'R', active: true, rule: 'repeat', workouts: [{ id: 'w', name: 'W', slots: [slot('c-a')] }] }];
  assert.ok(isExerciseUsed('c-a', { routines }));
  assert.ok(isExerciseUsed('c-b', { sessions: [session('Plank'), session('c-b')] }));
  assert.ok(isExerciseUsed('c-c', { active: session('c-c') }));
  assert.ok(!isExerciseUsed('c-d', { routines, sessions: [session('c-b')], active: session('c-c') }));
  assert.ok(!isExerciseUsed('c-d', {}));
});

test('removing an unused custom exercise deletes it', () => {
  const next = removeCustomExercise(CUSTOM, 'c-11111111', false);
  assert.deepEqual(next.map((e) => e.id), ['c-22222222', 'c-33333333']);
  assert.equal(CUSTOM.length, 3);
});

test('removing a used custom exercise hides it; its name stays', () => {
  const next = removeCustomExercise(CUSTOM, 'c-11111111', true);
  assert.equal(next.length, 3);
  assert.deepEqual(next[0], { ...myRow, hidden: true });
  assert.ok(!mergeLibrary(BUILT_IN, next).some((e) => e.id === 'c-11111111'));
  assert.equal(exerciseIndex(BUILT_IN, next).get('c-11111111').name, 'Seal row');
  assert.equal(myRow.hidden, undefined);
});

test('removing an exercise that isn\'t custom throws', () => {
  assert.throws(() => removeCustomExercise(CUSTOM, 'Barbell_Squat', false), /No custom exercise/);
});

// ── Exercise details (step 12.7) ────────────────────────────────────

const libraryFile = JSON.parse(readFileSync(new URL('../data/library.json', import.meta.url), 'utf8'));
const fromLibrary = (id) => libraryFile.find((e) => e.id === id);

test('exerciseDetails: a library exercise: muscles alphabetical, then equipment, mechanic, force', () => {
  // Back Squat: quadriceps; calves, glutes, hamstrings, lower back; barbell, compound, push.
  assert.deepEqual(exerciseDetails(fromLibrary('Barbell_Squat')), {
    primary: ['quadriceps'],
    secondary: ['calves', 'glutes', 'hamstrings', 'lower back'],
    facts: ['Barbell', 'Compound', 'Push'],
  });
  // Several primaries, out of order in the source pick, come back sorted.
  assert.deepEqual(exerciseDetails(fromLibrary('Running_Treadmill')).primary, ['calves', 'hamstrings', 'quadriceps']);
});

test('exerciseDetails: a custom exercise shows its muscle and equipment only', () => {
  const custom = createCustomExercise(fixedIds(), { name: 'Seal row', primary: 'middle back', equipment: 'machine' });
  assert.deepEqual(exerciseDetails(custom), { primary: ['middle back'], secondary: [], facts: ['Machine'] });
});

test('exerciseDetails: no secondary muscles gives an empty list', () => {
  assert.deepEqual(exerciseDetails(bench).secondary, []);
  assert.deepEqual(exerciseDetails({ ...bench, muscles: { primary: ['chest'] } }).secondary, []);
});

test('exerciseDetails: a muscle listed as both counts as primary only; duplicates go', () => {
  const both = ex('X', 'X', 'cable', ['triceps', 'chest', 'chest'], {
    muscles: { primary: ['triceps', 'chest', 'chest'], secondary: ['shoulders', 'chest', 'shoulders'] },
  });
  assert.deepEqual(exerciseDetails(both), { primary: ['chest', 'triceps'], secondary: ['shoulders'], facts: ['Cable'] });
});

test('exerciseDetails: no facts when it has no equipment, mechanic or force', () => {
  assert.deepEqual(exerciseDetails(bare).facts, []);
  // Unknown values aren't shown either.
  assert.deepEqual(exerciseDetails({ ...bare, equipment: 'rope', mechanic: 'hybrid', force: 'constructor' }).facts, []);
});

test('exerciseDetails: only some facts, still in order', () => {
  assert.deepEqual(exerciseDetails({ ...bare, force: 'static' }).facts, ['Static']);
  assert.deepEqual(exerciseDetails({ ...bench, mechanic: 'isolation' }).facts, ['Barbell', 'Isolation']);
});

test('exerciseDetails: an exercise with no muscles (an unknown id) gives empty lists', () => {
  assert.deepEqual(exerciseDetails({ id: 'Gone', name: 'Gone', kind: 'weighted' }), { primary: [], secondary: [], facts: [] });
});

test('exerciseDetails labels every mechanic and force the build script keeps', () => {
  assert.deepEqual(Object.keys(MECHANIC_LABELS), build.MECHANICS);
  assert.deepEqual(Object.keys(FORCE_LABELS), build.FORCES);
});

test('exerciseDetails leaves the exercise alone', () => {
  const squat = fromLibrary('Barbell_Squat');
  const copy = structuredClone(squat);
  exerciseDetails(squat);
  assert.deepEqual(squat, copy);
});
