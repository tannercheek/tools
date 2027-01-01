import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeIds, createRoutine, createWorkout, createSlot, RULES } from '../js/model.js';
import { countLabel } from '../js/ui/plan.js';
import { RULE_LABELS, RULE_LINES } from '../js/ui/rule-sheet.js';
import {
  cleanName, copyName, findRoutine, addRoutine, renameRoutine, setRoutineActive, setRoutineRule, deleteRoutine, moveRoutine,
  workoutsPerWeek, perWeekChoice, setRoutinePerWeek, setNextWorkout, PICKER_RULES,
  findWorkout, addWorkout, renameWorkout, setWorkoutEmoji, duplicateWorkout, deleteWorkout, moveWorkout, reorderWorkouts,
  canMove, moveItem, cardWorkouts, CARD_LINES, cardioWorkout, isSolo, soloRoutine, ensureSolo, planRoutines, canMoveRoutine, reorderRoutines,
  workoutFromSession, savableCounts, savedWorkoutName, saveWorkoutTo,
  SLOT_DEFAULTS, SLOT_LIMITS, slotFields, slotRuleChoices, slotSetType, fitRepRange, repTargetChanges, incrementChanges, restChanges, snapRest, formatRest, parseRest, slotFor, findSlot, addSlots, removeSlot,
  moveSlotIn, canMoveSlot, moveSlot, canSupersetWithNext, supersetWithNextIn, supersetWithNext,
  ungroupIn, ungroup, withSettings, updateSlot, supersetLabels, slotTarget,
} from '../js/plan.js';
import { KINDS } from '../js/model.js';
import { loadStore, localBackend } from '../js/store.js';
import { todayRows, nextWorkout, startableWorkouts } from '../js/routine.js';
import { plannedWeeklySets } from '../js/muscles.js';
import { canLogAsDone, cardioTarget, logCardio, startSession } from '../js/session.js';
import { buildExport, parseImport, importPlan } from '../js/io.js';
import { defaultSettings, SCHEMA } from '../js/model.js';

// A predictable UUID source: 00000001-…, 00000002-…, …
function fixedIds(start = 0) {
  let n = start;
  return makeIds(() => {
    n += 1;
    return `${n.toString(16).padStart(8, '0')}-aaaa-4bbb-8ccc-dddddddddddd`;
  });
}

const slot = (id, exerciseId, group = null) => ({
  id, exerciseId, group, sets: 3, reps: 5, increment: null, rule: null, rest: null,
});

// Two routines: Greyskull (three workouts, B has a superset) and Run base.
function plan() {
  return [
    {
      id: 'r1', name: 'Greyskull', active: true, rule: 'repeat',
      workouts: [
        { id: 'w1', name: 'A', slots: [slot('s1', 'Barbell_Squat')] },
        { id: 'w2', name: 'B', slots: [slot('s2', 'Pullups', 'g-1'), slot('s3', 'Dips', 'g-1'), slot('s4', 'Plank')] },
        { id: 'w3', name: 'C', slots: [] },
      ],
    },
    { id: 'r2', name: 'Run base', active: false, rule: 'repeat', workouts: [] },
  ];
}

// ── Names ──

test('cleanName trims and treats blank as empty', () => {
  assert.equal(cleanName('  Upper A '), 'Upper A');
  assert.equal(cleanName('   '), '');
  assert.equal(cleanName(undefined), '');
  assert.equal(cleanName(null), '');
});

test('copyName adds " copy" to the cleaned name', () => {
  assert.equal(copyName('Upper A'), 'Upper A copy');
  assert.equal(copyName(' Upper A copy '), 'Upper A copy copy');
});

// ── Routines ──

test('findRoutine finds by id, null when missing', () => {
  const routines = plan();
  assert.equal(findRoutine(routines, 'r2').name, 'Run base');
  assert.equal(findRoutine(routines, 'nope'), null);
});

test('addRoutine appends a routine made by the factory, with its name cleaned', () => {
  const routines = plan();
  const made = createRoutine(fixedIds(), { name: '  PPL ' });
  const next = addRoutine(routines, made);
  assert.equal(next.length, 3);
  assert.deepEqual(next[2], { id: '00000001', name: 'PPL', active: true, rule: 'repeat', perWeek: null, workouts: [] });
  assert.equal(routines.length, 2, 'input untouched');
});

test('addRoutine refuses a blank name', () => {
  const routines = plan();
  assert.equal(addRoutine(routines, createRoutine(fixedIds(), { name: '  ' })), routines);
});

test('renameRoutine trims, and ignores blank, unchanged or unknown', () => {
  const routines = plan();
  const next = renameRoutine(routines, 'r1', ' Greyskull LP ');
  assert.equal(findRoutine(next, 'r1').name, 'Greyskull LP');
  assert.equal(findRoutine(routines, 'r1').name, 'Greyskull', 'input untouched');
  assert.equal(next[1], routines[1], 'other routines kept as they were');
  assert.equal(renameRoutine(routines, 'r1', '   '), routines);
  assert.equal(renameRoutine(routines, 'r1', 'Greyskull '), routines);
  assert.equal(renameRoutine(routines, 'nope', 'X'), routines);
});

test('setRoutineActive turns a routine on and off; same array when unchanged', () => {
  const routines = plan();
  const on = setRoutineActive(routines, 'r2', true);
  assert.equal(findRoutine(on, 'r2').active, true);
  assert.equal(findRoutine(routines, 'r2').active, false, 'input untouched');
  const off = setRoutineActive(on, 'r1', false);
  assert.deepEqual(off.map((r) => r.active), [false, true]);
  assert.equal(setRoutineActive(routines, 'r1', true), routines);
  assert.equal(setRoutineActive(routines, 'nope', true), routines);
});

test('deleteRoutine removes one routine and its workouts', () => {
  const routines = plan();
  const next = deleteRoutine(routines, 'r1');
  assert.deepEqual(next.map((r) => r.id), ['r2']);
  assert.equal(routines.length, 2, 'input untouched');
  assert.equal(deleteRoutine(routines, 'nope'), routines);
});

// PLAN 15.2: routine order. Three active routines, so the middle one can go
// either way and Train shows them all.
const threeRoutines = () => [
  ...plan().map((r) => ({ ...r, active: true })),
  { id: 'r3', name: 'Mobility', active: true, rule: 'repeat', workouts: [] },
];

test('moveRoutine moves a routine up or down one place', () => {
  const routines = threeRoutines();
  assert.deepEqual(moveRoutine(routines, 'r2', -1).map((r) => r.id), ['r2', 'r1', 'r3']);
  assert.deepEqual(moveRoutine(routines, 'r2', 1).map((r) => r.id), ['r1', 'r3', 'r2']);
  assert.deepEqual(routines.map((r) => r.id), ['r1', 'r2', 'r3'], 'input untouched');
  assert.equal(moveRoutine(routines, 'r2', 1)[2], routines[1], 'the routine itself is unchanged');
});

test('moveRoutine does nothing at either end or for an unknown id', () => {
  const routines = threeRoutines();
  assert.equal(moveRoutine(routines, 'r1', -1), routines);
  assert.equal(moveRoutine(routines, 'r3', 1), routines);
  assert.equal(moveRoutine(routines, 'nope', -1), routines);
  assert.equal(moveRoutine(routines, 'nope', 1), routines);
  // Move up / Move down are disabled exactly where nothing would happen.
  assert.deepEqual([canMove(routines, 'r1', -1), canMove(routines, 'r1', 1)], [false, true]);
  assert.deepEqual([canMove(routines, 'r3', -1), canMove(routines, 'r3', 1)], [true, false]);
});

test('Train follows a moved routine, and the order survives a save and reload', async () => {
  const routines = moveRoutine(threeRoutines(), 'r3', -1);
  assert.deepEqual(todayRows(routines, []).map((row) => row.routine.id), ['r1', 'r3', 'r2']);

  const items = new Map();
  const storage = { getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => items.set(k, String(v)) };
  const now = () => '2026-12-12T12:00:00.000Z';
  const store = await loadStore({ backend: localBackend(storage), now });
  store.saveConfig({ routines });
  const reloaded = await loadStore({ backend: localBackend(storage), now });
  assert.deepEqual(reloaded.state.config.routines.map((r) => r.id), ['r1', 'r3', 'r2']);
  assert.deepEqual(todayRows(reloaded.state.config.routines, []).map((row) => row.routine.id), ['r1', 'r3', 'r2']);
});

// PLAN 16.1: drag to reorder. The drop hands over the whole new order.
test('reorderRoutines puts the routines in the dropped order', () => {
  const routines = threeRoutines();
  const next = reorderRoutines(routines, ['r3', 'r1', 'r2']);
  assert.deepEqual(next.map((r) => r.id), ['r3', 'r1', 'r2'], 'last to first in one drop');
  assert.equal(next[0], routines[2], 'the routines themselves are unchanged');
  assert.deepEqual(routines.map((r) => r.id), ['r1', 'r2', 'r3'], 'input untouched');
  assert.deepEqual(todayRows(next, []).map((row) => row.routine.id), ['r3', 'r1', 'r2'], 'Train follows');
});

test('reorderRoutines returns the same array for the same order or an empty list', () => {
  const routines = threeRoutines();
  assert.equal(reorderRoutines(routines, ['r1', 'r2', 'r3']), routines);
  const none = [];
  assert.equal(reorderRoutines(none, []), none);
});

test('reorderRoutines leaves Solo workouts where it is', () => {
  const routines = [threeRoutines()[0], soloOf(), ...threeRoutines().slice(1)];
  const next = reorderRoutines(routines, ['r3', 'r2', 'r1']);
  assert.deepEqual(next.map((r) => r.id), ['r3', 'rS', 'r2', 'r1']);
  assert.equal(next[1], routines[1]);
  assert.deepEqual(planRoutines(next).map((r) => r.id), ['r3', 'r2', 'r1']);
  // The container's id is never part of the order.
  assert.equal(reorderRoutines(routines, ['rS', 'r3', 'r2', 'r1']), routines);
  // Only the container: nothing to order.
  const onlySolo = [soloOf()];
  assert.equal(reorderRoutines(onlySolo, []), onlySolo);
});

test('reorderRoutines refuses a missing, unknown or repeated id', () => {
  const routines = threeRoutines();
  assert.equal(reorderRoutines(routines, ['r3', 'r1']), routines, 'missing');
  assert.equal(reorderRoutines(routines, ['r3', 'r1', 'nope']), routines, 'unknown');
  assert.equal(reorderRoutines(routines, ['r3', 'r1', 'r2', 'nope']), routines, 'extra');
  assert.equal(reorderRoutines(routines, ['r3', 'r3', 'r1']), routines, 'repeated');
});

test('a dropped order survives a save, a reload and export → import', async () => {
  const routines = reorderRoutines([...threeRoutines(), soloOf()], ['r2', 'r3', 'r1']);
  const items = new Map();
  const storage = { getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => items.set(k, String(v)) };
  const now = () => '2026-12-14T12:00:00.000Z';
  const store = await loadStore({ backend: localBackend(storage), now });
  store.saveConfig({ routines });
  const reloaded = await loadStore({ backend: localBackend(storage), now });
  assert.deepEqual(reloaded.state.config.routines.map((r) => r.id), ['r2', 'r3', 'r1', 'rS']);

  const parsed = parseImport(JSON.stringify(buildExport(reloaded.state, now())));
  assert.equal(parsed.ok, true, parsed.error);
  assert.deepEqual(importPlan(parsed.data).config.routines.map((r) => r.id), ['r2', 'r3', 'r1', 'rS']);
});

// ── Workouts ──

test('findWorkout finds a workout inside its routine only', () => {
  const routines = plan();
  assert.equal(findWorkout(routines, 'r1', 'w2').name, 'B');
  assert.equal(findWorkout(routines, 'r2', 'w2'), null);
  assert.equal(findWorkout(routines, 'nope', 'w1'), null);
});

test('addWorkout appends to the routine, with its name cleaned', () => {
  const routines = plan();
  const next = addWorkout(routines, 'r2', createWorkout(fixedIds(), { name: ' Easy 5k ' }));
  assert.deepEqual(findRoutine(next, 'r2').workouts, [{ id: '00000001', name: 'Easy 5k', slots: [] }]);
  assert.equal(next[0], routines[0], 'other routines kept as they were');
  assert.equal(findRoutine(routines, 'r2').workouts.length, 0, 'input untouched');

  const more = addWorkout(next, 'r2', createWorkout(fixedIds(1), { name: 'Long run' }));
  assert.deepEqual(findRoutine(more, 'r2').workouts.map((w) => w.name), ['Easy 5k', 'Long run']);
});

test('addWorkout refuses a blank name or an unknown routine', () => {
  const routines = plan();
  assert.equal(addWorkout(routines, 'r1', createWorkout(fixedIds(), { name: '' })), routines);
  assert.equal(addWorkout(routines, 'nope', createWorkout(fixedIds(), { name: 'X' })), routines);
});

test('renameWorkout trims, and ignores blank, unchanged or unknown', () => {
  const routines = plan();
  const next = renameWorkout(routines, 'r1', 'w2', ' Upper B ');
  assert.deepEqual(findRoutine(next, 'r1').workouts.map((w) => w.name), ['A', 'Upper B', 'C']);
  assert.equal(findWorkout(routines, 'r1', 'w2').name, 'B', 'input untouched');
  assert.equal(renameWorkout(routines, 'r1', 'w2', ' '), routines);
  assert.equal(renameWorkout(routines, 'r1', 'w2', 'B'), routines);
  assert.equal(renameWorkout(routines, 'r1', 'nope', 'X'), routines);
  assert.equal(renameWorkout(routines, 'r2', 'w2', 'X'), routines, 'workout in another routine');
});

test('setWorkoutEmoji sets and clears one workout\'s emoji by id', () => {
  const routines = plan();
  const next = setWorkoutEmoji(routines, 'r1', 'w2', '🔥');
  assert.equal(findWorkout(next, 'r1', 'w2').emoji, '🔥');
  assert.equal('emoji' in findWorkout(routines, 'r1', 'w2'), false, 'input untouched');
  assert.equal(findWorkout(next, 'r1', 'w1'), findWorkout(routines, 'r1', 'w1'), 'the others kept as they were');
  // Cleared: the field goes, so the plan reads as if none was ever chosen.
  assert.deepEqual(setWorkoutEmoji(next, 'r1', 'w2', null), routines);
});

test('setWorkoutEmoji: same array when nothing changes, and only takes one emoji', () => {
  const routines = setWorkoutEmoji(plan(), 'r1', 'w2', '🔥');
  assert.equal(setWorkoutEmoji(routines, 'r1', 'w2', '🔥'), routines);
  assert.equal(setWorkoutEmoji(routines, 'r1', 'w1', null), routines);
  assert.equal(setWorkoutEmoji(routines, 'r1', 'nope', '💪'), routines);
  assert.equal(setWorkoutEmoji(routines, 'nope', 'w1', '💪'), routines);
  for (const bad of ['', 'a', '5', '💪🔥', undefined]) assert.throws(() => setWorkoutEmoji(routines, 'r1', 'w1', bad), /Not one emoji/);
});

test('setWorkoutEmoji works in an inactive routine and in Solo workouts', () => {
  for (const extra of [{ active: false }, { active: false, solo: true }]) {
    const routines = plan().map((r) => (r.id === 'r1' ? { ...r, ...extra } : r));
    const next = setWorkoutEmoji(routines, 'r1', 'w2', '🔥');
    assert.equal(findWorkout(next, 'r1', 'w2').emoji, '🔥');
    assert.deepEqual(setWorkoutEmoji(next, 'r1', 'w2', null), routines);
  }
});

test('a name and then an emoji: both are kept', () => {
  const named = renameWorkout(plan(), 'r1', 'w2', 'Leg day');
  const { name, emoji } = findWorkout(setWorkoutEmoji(named, 'r1', 'w2', '🔥'), 'r1', 'w2');
  assert.deepEqual({ name, emoji }, { name: 'Leg day', emoji: '🔥' });
});

test('a duplicate keeps the emoji, and renaming or reordering never changes it', () => {
  const routines = setWorkoutEmoji(plan(), 'r1', 'w1', '👩‍🚀');
  assert.equal(findRoutine(duplicateWorkout(routines, 'r1', 'w1', fixedIds()), 'r1').workouts[1].emoji, '👩‍🚀');
  assert.equal(findWorkout(renameWorkout(routines, 'r1', 'w1', 'Long run'), 'r1', 'w1').emoji, '👩‍🚀');
  assert.equal(findWorkout(moveWorkout(routines, 'r1', 'w1', 1), 'r1', 'w1').emoji, '👩‍🚀');
});

test('duplicateWorkout puts a copy right after the original', () => {
  const routines = plan();
  const next = duplicateWorkout(routines, 'r1', 'w1', fixedIds());
  const ws = findRoutine(next, 'r1').workouts;
  assert.deepEqual(ws.map((w) => w.name), ['A', 'A copy', 'B', 'C']);
  assert.equal(ws[1].id, '00000001');
  assert.deepEqual(ws[1].slots, [{ ...slot('00000002', 'Barbell_Squat') }]);
  assert.equal(findRoutine(routines, 'r1').workouts.length, 3, 'input untouched');
});

test('duplicateWorkout gives every slot a new id and each superset a new group', () => {
  const routines = plan();
  const next = duplicateWorkout(routines, 'r1', 'w2', fixedIds());
  const [, original, copy] = findRoutine(next, 'r1').workouts;
  assert.equal(copy.name, 'B copy');
  assert.equal(copy.id, '00000001');
  assert.deepEqual(copy.slots.map((s) => s.id), ['00000003', '00000004', '00000005']);
  // Both superset slots share one new group; the lone slot stays ungrouped.
  assert.deepEqual(copy.slots.map((s) => s.group), ['g-00000002', 'g-00000002', null]);
  assert.deepEqual(copy.slots.map((s) => s.exerciseId), original.slots.map((s) => s.exerciseId));
  // The rest of each slot's plan is copied as is.
  assert.deepEqual(copy.slots.map(({ id, group, ...rest }) => rest), original.slots.map(({ id, group, ...rest }) => rest));
  // The original is untouched.
  assert.deepEqual(original, plan()[0].workouts[1]);
});

test('duplicateWorkout keeps two supersets apart', () => {
  const ids = fixedIds();
  const routines = [{
    id: 'r', name: 'R', active: true, rule: 'repeat',
    workouts: [{ id: 'w', name: 'W', slots: [slot('a', 'X1', 'g-a'), slot('b', 'X2', 'g-a'), slot('c', 'X3', 'g-b'), slot('d', 'X4', 'g-b')] }],
  }];
  const copy = findRoutine(duplicateWorkout(routines, 'r', 'w', ids), 'r').workouts[1];
  const groups = copy.slots.map((s) => s.group);
  assert.equal(groups[0], groups[1]);
  assert.equal(groups[2], groups[3]);
  assert.notEqual(groups[0], groups[2]);
  assert.ok(groups.every((g) => /^g-[0-9a-f]{8}$/.test(g) && g !== 'g-a' && g !== 'g-b'));
});

test('duplicateWorkout copies slots made by the factory', () => {
  const ids = fixedIds();
  const s = createSlot(ids, { exerciseId: 'Barbell_Squat', reps: 5, startWeight: 135, startUnit: 'lb' });
  const routines = [{ id: 'r', name: 'R', active: true, rule: 'repeat', workouts: [{ id: 'w', name: 'W', slots: [s] }] }];
  const copy = findRoutine(duplicateWorkout(routines, 'r', 'w', fixedIds(10)), 'r').workouts[1];
  assert.deepEqual(copy.slots[0], { ...s, id: '0000000c' });
});

test('duplicateWorkout ignores an unknown workout or routine', () => {
  const routines = plan();
  assert.equal(duplicateWorkout(routines, 'r1', 'nope', fixedIds()), routines);
  assert.equal(duplicateWorkout(routines, 'nope', 'w1', fixedIds()), routines);
});

test('deleteWorkout removes one workout from its routine', () => {
  const routines = plan();
  const next = deleteWorkout(routines, 'r1', 'w2');
  assert.deepEqual(findRoutine(next, 'r1').workouts.map((w) => w.id), ['w1', 'w3']);
  assert.equal(findRoutine(routines, 'r1').workouts.length, 3, 'input untouched');
  assert.equal(deleteWorkout(routines, 'r1', 'nope'), routines);
  assert.equal(deleteWorkout(routines, 'r2', 'w1'), routines, 'workout in another routine');
});

test('moveWorkout swaps with the neighbour above or below', () => {
  const routines = plan();
  const up = moveWorkout(routines, 'r1', 'w2', -1);
  assert.deepEqual(findRoutine(up, 'r1').workouts.map((w) => w.id), ['w2', 'w1', 'w3']);
  const down = moveWorkout(routines, 'r1', 'w2', 1);
  assert.deepEqual(findRoutine(down, 'r1').workouts.map((w) => w.id), ['w1', 'w3', 'w2']);
  assert.deepEqual(findRoutine(routines, 'r1').workouts.map((w) => w.id), ['w1', 'w2', 'w3'], 'input untouched');
});

test('moveWorkout does nothing past either end', () => {
  const routines = plan();
  assert.equal(moveWorkout(routines, 'r1', 'w1', -1), routines);
  assert.equal(moveWorkout(routines, 'r1', 'w3', 1), routines);
  assert.equal(moveWorkout(routines, 'r1', 'nope', 1), routines);
  assert.equal(moveWorkout(routines, 'nope', 'w1', 1), routines);
});

// PLAN 16.2: dragging workouts into order. The drop hands over the order.
test('reorderWorkouts puts a routine\'s workouts in the dropped order', () => {
  const routines = plan();
  const next = reorderWorkouts(routines, 'r1', ['w3', 'w1', 'w2']);
  assert.deepEqual(findRoutine(next, 'r1').workouts.map((w) => w.id), ['w3', 'w1', 'w2'], 'last to first in one drop');
  assert.equal(findRoutine(next, 'r1').workouts[0], routines[0].workouts[2], 'the workouts themselves are unchanged');
  assert.equal(next[1], routines[1], 'other routines kept as they were');
  assert.deepEqual(routines[0].workouts.map((w) => w.id), ['w1', 'w2', 'w3'], 'input untouched');
  assert.deepEqual(Object.keys(findRoutine(next, 'r1')), Object.keys(routines[0]), 'no new fields');
});

test('reorderWorkouts returns the same array for the same order, or an empty routine', () => {
  const routines = plan();
  assert.equal(reorderWorkouts(routines, 'r1', ['w1', 'w2', 'w3']), routines);
  assert.equal(reorderWorkouts(routines, 'r2', []), routines);
});

test('reorderWorkouts refuses an unknown routine and a missing, unknown or repeated id', () => {
  const routines = plan();
  assert.equal(reorderWorkouts(routines, 'nope', ['w3', 'w1', 'w2']), routines, 'unknown routine');
  assert.equal(reorderWorkouts(routines, 'r1', ['w3', 'w1']), routines, 'missing');
  assert.equal(reorderWorkouts(routines, 'r1', ['w3', 'w1', 'nope']), routines, 'unknown');
  assert.equal(reorderWorkouts(routines, 'r1', ['w3', 'w1', 'w2', 'nope']), routines, 'extra');
  assert.equal(reorderWorkouts(routines, 'r1', ['w3', 'w3', 'w1']), routines, 'repeated');
  assert.equal(reorderWorkouts(routines, 'r2', ['w1']), routines, 'another routine\'s workout');
});

test('reorderWorkouts works in Solo workouts, and Start a workout follows', () => {
  const routines = [...plan(), soloOf()];
  const next = reorderWorkouts(routines, 'rS', ['wS2', 'wS1']);
  assert.deepEqual(soloRoutine(next).workouts.map((w) => w.id), ['wS2', 'wS1']);
  assert.equal(next[0], routines[0], 'routines kept as they were');
  const groups = startableWorkouts(next, []);
  assert.equal(groups[0].routine.id, 'rS');
  assert.deepEqual(groups[0].workouts.map(({ workout }) => workout.id), ['wS2', 'wS1']);
});

test('after a reorder, the next workout follows the new order', () => {
  // Greyskull A, B, C with B last finished: C is next. Dropped as B, A, C,
  // the one after B is now A.
  const finished = (workoutId) => ({
    id: 's1', routineId: 'r1', workoutId, name: '', entries: [],
    startedAt: '2026-12-13T12:00:00.000Z', finishedAt: '2026-12-13T13:00:00.000Z',
  });
  const sessions = [finished('w2')];
  assert.equal(nextWorkout(plan()[0], sessions).id, 'w3');
  const next = reorderWorkouts(plan(), 'r1', ['w2', 'w1', 'w3']);
  assert.equal(nextWorkout(findRoutine(next, 'r1'), sessions).id, 'w1');
  // Train's row runs in the new order from there, wrapping round.
  const row = todayRows(next, sessions).find((r) => r.routine.id === 'r1');
  assert.deepEqual(row.workouts.map(({ workout }) => workout.id), ['w1', 'w3', 'w2']);
  // With nothing finished, the new first workout is next.
  assert.equal(nextWorkout(findRoutine(next, 'r1'), []).id, 'w2');
});

test('after a reorder, a chosen next workout stays chosen', () => {
  const sessions = [{
    id: 's1', routineId: 'r1', workoutId: 'w1', name: '', entries: [],
    startedAt: '2026-12-13T12:00:00.000Z', finishedAt: '2026-12-13T13:00:00.000Z',
  }];
  const chosen = setNextWorkout(plan(), 'r1', 'w3', '2026-12-14T09:00:00.000Z');
  const next = reorderWorkouts(chosen, 'r1', ['w3', 'w2', 'w1']);
  assert.deepEqual(findRoutine(next, 'r1').nextOverride, findRoutine(chosen, 'r1').nextOverride);
  assert.equal(nextWorkout(findRoutine(next, 'r1'), sessions).id, 'w3');
  const row = todayRows(next, sessions).find((r) => r.routine.id === 'r1');
  assert.deepEqual(row.workouts.map(({ workout }) => workout.id), ['w3', 'w2', 'w1']);
});

test('a reorder doesn\'t change the planned week', () => {
  const muscles = {
    Barbell_Squat: ['quadriceps'], Pullups: ['lats'], Dips: ['triceps'], Plank: ['abdominals'],
  };
  const exerciseOf = (id) => (muscles[id] ? { id, kind: 'weighted', muscles: { primary: muscles[id], secondary: [] } } : null);
  const before = plannedWeeklySets(plan()[0], exerciseOf);
  const after = plannedWeeklySets(findRoutine(reorderWorkouts(plan(), 'r1', ['w3', 'w2', 'w1']), 'r1'), exerciseOf);
  assert.deepEqual(after, before);
  assert.ok(Object.values(before).some((n) => n > 0), 'the plan has sets to count');
});

test('a reordered routine survives a save, a reload and export → import', async () => {
  const routines = reorderWorkouts([...plan(), soloOf()], 'r1', ['w2', 'w3', 'w1']);
  const items = new Map();
  const storage = { getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => items.set(k, String(v)) };
  const now = () => '2026-12-14T12:00:00.000Z';
  const store = await loadStore({ backend: localBackend(storage), now });
  store.saveConfig({ routines });
  const reloaded = await loadStore({ backend: localBackend(storage), now });
  assert.deepEqual(findRoutine(reloaded.state.config.routines, 'r1').workouts.map((w) => w.id), ['w2', 'w3', 'w1']);
  const parsed = parseImport(JSON.stringify(buildExport(reloaded.state, now())));
  assert.equal(parsed.ok, true, parsed.error);
  assert.deepEqual(findRoutine(importPlan(parsed.data).config.routines, 'r1').workouts.map((w) => w.id), ['w2', 'w3', 'w1']);
});

test('canMove is false at the ends and for unknown ids', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(canMove(list, 'a', -1), false);
  assert.equal(canMove(list, 'a', 1), true);
  assert.equal(canMove(list, 'b', -1), true);
  assert.equal(canMove(list, 'b', 1), true);
  assert.equal(canMove(list, 'c', 1), false);
  assert.equal(canMove(list, 'x', 1), false);
  assert.equal(canMove([{ id: 'a' }], 'a', 1), false);
  assert.equal(canMove([{ id: 'a' }], 'a', -1), false);
});

test('moveItem swaps neighbours without touching the input', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(moveItem(list, 'c', -1).map((x) => x.id), ['a', 'c', 'b']);
  assert.deepEqual(list.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(moveItem(list, 'a', -1), list);
});

test('two routines with several workouts each can be built from empty', () => {
  const ids = fixedIds();
  let routines = [];
  const gs = createRoutine(ids, { name: 'Greyskull' });
  const run = createRoutine(ids, { name: 'Run base' });
  routines = addRoutine(addRoutine(routines, gs), run);
  for (const name of ['A', 'B']) routines = addWorkout(routines, gs.id, createWorkout(ids, { name }));
  for (const name of ['Easy', 'Tempo', 'Long']) routines = addWorkout(routines, run.id, createWorkout(ids, { name }));
  routines = duplicateWorkout(routines, gs.id, findRoutine(routines, gs.id).workouts[0].id, ids);
  routines = setRoutineActive(routines, run.id, false);

  assert.deepEqual(routines.map((r) => [r.name, r.active, r.workouts.map((w) => w.name)]), [
    ['Greyskull', true, ['A', 'A copy', 'B']],
    ['Run base', false, ['Easy', 'Tempo', 'Long']],
  ]);
  const allIds = routines.flatMap((r) => [r.id, ...r.workouts.map((w) => w.id)]);
  assert.equal(new Set(allIds).size, allIds.length, 'every id is unique');
});

// ── Plan screen wording ──

test('countLabel: "No …s", "1 …", "N …s"', () => {
  assert.equal(countLabel(0, 'workout'), 'No workouts');
  assert.equal(countLabel(1, 'workout'), '1 workout');
  assert.equal(countLabel(4, 'workout'), '4 workouts');
  assert.equal(countLabel(1, 'exercise'), '1 exercise');
  assert.equal(countLabel(6, 'exercise'), '6 exercises');
});

test('RULE_LABELS and RULE_LINES cover every rule; labels also name Add reps', () => {
  // Add reps is never picked, but a bodyweight slot's "Same as routine" names it.
  assert.deepEqual(Object.keys(RULE_LABELS).sort(), [...RULES, 'reps'].sort());
  assert.equal(RULE_LABELS.reps, 'Add reps');
  assert.deepEqual(Object.keys(RULE_LINES).sort(), [...RULES].sort());
});

test('setRoutineRule sets one routine\'s rule; same array when unchanged or unknown', () => {
  const routines = plan();
  const next = setRoutineRule(routines, 'r1', 'greyskull');
  assert.equal(next[0].rule, 'greyskull');
  assert.equal(next[1], routines[1]);
  assert.equal(routines[0].rule, 'repeat');
  assert.equal(setRoutineRule(next, 'r1', 'greyskull'), next);
  assert.equal(setRoutineRule(routines, 'nope', 'linear'), routines);
  assert.throws(() => setRoutineRule(routines, 'r1', 'reps'), /Unknown rule/);
});

// ── Workouts per week ──

test('setRoutinePerWeek sets one routine\'s number; same array when unchanged or unknown', () => {
  const routines = plan();
  const next = setRoutinePerWeek(routines, 'r1', 6);
  assert.equal(next[0].perWeek, 6);
  assert.equal(next[1], routines[1]);
  assert.equal('perWeek' in routines[0], false, 'input untouched');
  assert.equal(setRoutinePerWeek(next, 'r1', 6), next);
  assert.equal(setRoutinePerWeek(next, 'r1', null)[0].perWeek, null);
  assert.equal(setRoutinePerWeek(routines, 'nope', 6), routines);
  for (const ok of [1, 14]) assert.equal(setRoutinePerWeek(routines, 'r1', ok)[0].perWeek, ok);
});

test('setRoutinePerWeek: a missing number is already null, so setting null changes nothing', () => {
  const routines = plan();
  assert.equal(setRoutinePerWeek(routines, 'r1', null), routines);
});

test('setRoutinePerWeek refuses anything but null or a whole number from 1 to 14', () => {
  for (const bad of [0, 15, -1, 2.5, '3', undefined, NaN]) {
    assert.throws(() => setRoutinePerWeek(plan(), 'r1', bad), /Not a number of workouts per week/);
  }
});

test('workouts per week follows the number of workouts until it has its own', () => {
  const per = (routines) => workoutsPerWeek(findRoutine(routines, 'r1'));
  let routines = plan();
  assert.equal(per(routines), 3, 'missing follows');
  assert.equal(workoutsPerWeek(findRoutine(routines, 'r2')), 0, 'no workouts');

  routines = setRoutinePerWeek(setRoutinePerWeek(routines, 'r1', 6), 'r1', null);
  assert.equal(per(routines), 3, 'null follows');
  routines = duplicateWorkout(routines, 'r1', 'w1', fixedIds());
  assert.equal(per(routines), 4);
  routines = deleteWorkout(deleteWorkout(routines, 'r1', 'w1'), 'r1', 'w2');
  assert.equal(per(routines), 2);

  routines = setRoutinePerWeek(routines, 'r1', 5);
  routines = addWorkout(routines, 'r1', createWorkout(fixedIds(50), { name: 'D' }));
  assert.equal(per(routines), 5, 'its own number stays');
});

test('perWeekChoice: the number of workouts is no override', () => {
  assert.equal(perWeekChoice(4, 4), null);
  assert.equal(perWeekChoice(3, 4), 3);
  assert.equal(perWeekChoice(1, 0), 1);
});

// ── Skip and Make next ──

test('setNextWorkout saves the chosen workout and when; the input is untouched', () => {
  const routines = plan();
  const now = '2026-12-02T18:30:00.000Z';
  const next = setNextWorkout(routines, 'r1', 'w3', now);
  assert.deepEqual(next[0].nextOverride, { workoutId: 'w3', at: now });
  assert.equal(next[0].workouts, routines[0].workouts, 'workouts kept as they were');
  assert.equal(next[1], routines[1]);
  assert.equal('nextOverride' in routines[0], false, 'input untouched');
});

test('setNextWorkout replaces an earlier choice', () => {
  const first = setNextWorkout(plan(), 'r1', 'w3', '2026-12-02T18:30:00.000Z');
  const second = setNextWorkout(first, 'r1', 'w1', '2026-12-02T18:31:00.000Z');
  assert.deepEqual(second[0].nextOverride, { workoutId: 'w1', at: '2026-12-02T18:31:00.000Z' });
});

test('setNextWorkout: an unknown routine or workout changes nothing', () => {
  const routines = plan();
  const now = '2026-12-02T18:30:00.000Z';
  assert.equal(setNextWorkout(routines, 'nope', 'w1', now), routines);
  assert.equal(setNextWorkout(routines, 'r1', 'nope', now), routines);
  assert.equal(setNextWorkout(routines, 'r2', 'w1', now), routines, 'workout from another routine');
});

// ── Slots ──

const ex = (id, kind) => ({ id, name: id, kind });
const SQUAT = ex('Barbell_Squat', 'weighted');
const PULLUP = ex('Pullups', 'bodyweight');
const PLANK = ex('Plank', 'timed');
const RUN = ex('Running', 'cardio');

// Slots by id and group, for the order/group tests: 'a', 'b:g1', …
const slots = (...specs) => specs.map((spec) => {
  const [id, group] = spec.split(':');
  return slot(id, `ex-${id}`, group ?? null);
});
const shape = (list) => list.map((s) => (s.group ? `${s.id}:${s.group}` : s.id));

test('SLOT_DEFAULTS covers every kind', () => {
  assert.deepEqual(Object.keys(SLOT_DEFAULTS).sort(), [...KINDS].sort());
});

test('slotFields: by kind and the rule the slot uses', () => {
  assert.deepEqual(slotFields('weighted', 'repeat'), ['sets', 'reps', 'startWeight', 'rule', 'rest', 'setType']);
  assert.deepEqual(slotFields('weighted', 'linear'), ['sets', 'reps', 'startWeight', 'rule', 'increment', 'rest', 'setType']);
  assert.deepEqual(slotFields('weighted', 'greyskull'), ['sets', 'reps', 'startWeight', 'rule', 'increment', 'rest', 'setType']);
  assert.deepEqual(slotFields('weighted', 'double'), ['sets', 'repRange', 'startWeight', 'rule', 'increment', 'rest', 'setType']);
  assert.deepEqual(slotFields('bodyweight', 'reps'), ['sets', 'reps', 'startWeight', 'rule', 'rest', 'setType']);
  assert.deepEqual(slotFields('timed', 'time'), ['sets', 'seconds', 'startWeight', 'rule', 'rest']);
  assert.deepEqual(slotFields('cardio', 'repeat'), ['sets', 'minutes', 'rule', 'rest']);
  assert.deepEqual(slotFields(undefined, 'repeat'), slotFields('weighted', 'repeat'));
});

test('slotFields: Effort target has the target and Start reps in place of Reps, and no Increment', () => {
  assert.deepEqual(slotFields('weighted', 'effort'), ['sets', 'effortTarget', 'repTarget', 'startReps', 'trackWeight', 'startWeight', 'rule', 'rest', 'setType']);
  assert.deepEqual(slotFields('bodyweight', 'effort'), ['sets', 'effortTarget', 'repTarget', 'startReps', 'startWeight', 'rule', 'rest', 'setType']);
  // Timed and cardio never use it (targets.resolveRule), so nothing changes.
  assert.deepEqual(slotFields('timed', 'effort'), slotFields('timed', 'repeat'));
  assert.deepEqual(slotFields('cardio', 'effort'), slotFields('cardio', 'repeat'));
});

test('slotFields: Rep target swaps Start reps for the range, and Track weight off hides Start weight (phase 19)', () => {
  const range = { repMin: 15, repMax: 20 };
  const off = { noWeight: true };
  const fields = (kind, rule, extra) => slotFields(kind, rule, { ...slot('s', 'x'), ...extra });
  assert.deepEqual(fields('weighted', 'effort', {}), slotFields('weighted', 'effort'));
  assert.deepEqual(fields('weighted', 'effort', range), ['sets', 'effortTarget', 'repTarget', 'repRange', 'trackWeight', 'startWeight', 'rule', 'rest', 'setType']);
  assert.deepEqual(fields('weighted', 'effort', off), ['sets', 'effortTarget', 'repTarget', 'startReps', 'trackWeight', 'rule', 'rest', 'setType']);
  assert.deepEqual(fields('weighted', 'effort', { ...range, ...off }), ['sets', 'effortTarget', 'repTarget', 'repRange', 'trackWeight', 'rule', 'rest', 'setType']);
  // Bodyweight has no Track weight, and ignores a noWeight left on its slot.
  assert.deepEqual(fields('bodyweight', 'effort', { ...range, ...off }), ['sets', 'effortTarget', 'repTarget', 'repRange', 'startWeight', 'rule', 'rest', 'setType']);
  // Half a range, or a cleared one, isn't a target.
  assert.ok(fields('weighted', 'effort', { repMin: 15 }).includes('startReps'));
  assert.ok(fields('weighted', 'effort', { repMin: null, repMax: null }).includes('startReps'));
  // Every other rule ignores both options.
  for (const rule of ['repeat', 'linear', 'greyskull', 'double']) {
    assert.deepEqual(fields('weighted', rule, { ...range, ...off }), slotFields('weighted', rule), rule);
  }
  for (const kind of ['timed', 'cardio']) assert.deepEqual(fields(kind, 'effort', { ...range, ...off }), slotFields(kind, 'repeat'), kind);
});

test('repTargetChanges: on starts both ends at the start reps, off clears the range (phase 19)', () => {
  const before = createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', reps: 12 });
  const on = repTargetChanges(before, true, SQUAT);
  assert.deepEqual(on, { repMin: 12, repMax: 12 });
  const ranged = withSettings(before, on);
  assert.equal(ranged.reps, 12, 'the start reps stay');
  assert.deepEqual(withSettings(ranged, repTargetChanges(ranged, false, SQUAT)), before);
  // Off with no range is no change.
  assert.equal(withSettings(before, repTargetChanges(before, false, SQUAT)), before);
  // No start reps: the kind's default.
  assert.deepEqual(repTargetChanges({ sets: 3 }, true, PULLUP), { repMin: 8, repMax: 8 });
});

test('slotFields: Set type is last, on weighted and bodyweight only (phase 9)', () => {
  for (const rule of ['repeat', 'linear', 'greyskull', 'double', 'effort']) {
    assert.equal(slotFields('weighted', rule).at(-1), 'setType', rule);
  }
  assert.equal(slotFields('bodyweight', 'reps').at(-1), 'setType');
  assert.equal(slotFields('timed', 'time').includes('setType'), false);
  assert.equal(slotFields('cardio', 'repeat').includes('setType'), false);
});

test('slotSetType: the type a slot starts its sets as; Normal on timed and cardio', () => {
  const s = (extra) => ({ ...slot('s', 'x'), ...extra });
  assert.equal(slotSetType(s({}), SQUAT), null);
  assert.equal(slotSetType(s({ setType: 'drop', setTypeOn: 'last' }), SQUAT), 'drop');
  assert.equal(slotSetType(s({ setType: 'myo', setTypeOn: 'all' }), PULLUP), 'myo');
  // A type left on a timed or cardio slot is ignored, as at Start.
  assert.equal(slotSetType(s({ setType: 'drop', setTypeOn: 'last' }), PLANK), null);
  assert.equal(slotSetType(s({ setType: 'myo', setTypeOn: 'last' }), RUN), null);
  // An exercise that isn't in the library is treated as weighted.
  assert.equal(slotSetType(s({ setType: 'drop', setTypeOn: 'last' }), undefined), 'drop');
});

test('slotRuleChoices: what each kind can use; bodyweight only Effort target', () => {
  assert.deepEqual(slotRuleChoices('weighted'), ['repeat', 'linear', 'greyskull', 'double', 'effort']);
  assert.deepEqual(slotRuleChoices('timed'), ['repeat', 'time']);
  assert.deepEqual(slotRuleChoices('cardio'), ['repeat', 'time']);
  assert.deepEqual(slotRuleChoices('bodyweight'), ['effort']);
});

test('PICKER_RULES: every rule, Effort target last', () => {
  assert.deepEqual(PICKER_RULES, ['repeat', 'linear', 'greyskull', 'double', 'time', 'effort']);
});

test('withSettings: the effort rule and target are set and cleared; the same slot when equal', () => {
  const before = createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', reps: 5 });
  const target = { scale: 'rpe', value: 8 };
  const next = withSettings(before, { rule: 'effort', effortTarget: target });
  assert.equal(next.rule, 'effort');
  assert.deepEqual(next.effortTarget, target);
  assert.notEqual(next.effortTarget, target, 'a copy');
  assert.equal('effortTarget' in before, false);
  assert.equal(withSettings(next, { effortTarget: { scale: 'rpe', value: 8 } }), next);
  assert.deepEqual(withSettings(next, { effortTarget: { scale: 'rir', value: 2 } }).effortTarget, { scale: 'rir', value: 2 });
  const cleared = withSettings(next, { effortTarget: null });
  assert.equal('effortTarget' in cleared, false);
  assert.equal(withSettings(cleared, { effortTarget: null }), cleared);
  for (const bad of [{}, 8, { scale: 'rpe', value: 5 }, { scale: 'rir', value: 2.5 }]) {
    assert.throws(() => withSettings(before, { effortTarget: bad }), /Not a valid effort target/);
  }
});

test('withSettings: noWeight is on or gone, and the start weight stays (phase 19)', () => {
  const before = createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', reps: 5, startWeight: 30, startUnit: 'lb' });
  const off = withSettings(before, { noWeight: true });
  assert.deepEqual(off, { ...before, noWeight: true });
  assert.equal('noWeight' in before, false);
  assert.equal(withSettings(off, { noWeight: true }), off);
  const on = withSettings(off, { noWeight: false });
  assert.deepEqual(on, before);
  assert.equal('noWeight' in on, false);
  assert.equal(withSettings(on, { noWeight: false }), on);
  for (const bad of [null, 1, 'yes', undefined]) assert.throws(() => withSettings(before, { noWeight: bad }), /noWeight must be true or false/);
});

test('withSettings: null for both ends clears the rep range (phase 19)', () => {
  const before = createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', reps: 5 });
  const ranged = withSettings(before, { repMin: 15, repMax: 20 });
  assert.deepEqual([ranged.repMin, ranged.repMax], [15, 20]);
  const cleared = withSettings(ranged, { repMin: null, repMax: null });
  assert.deepEqual(cleared, before);
  assert.equal(withSettings(cleared, { repMin: null, repMax: null }), cleared);
  for (const half of [{ repMin: null }, { repMax: null }, { repMin: null, repMax: 12 }, { repMin: 8, repMax: null }]) {
    assert.throws(() => withSettings(ranged, half), /cleared whole/);
  }
});

test('setRoutineRule takes Effort target', () => {
  assert.equal(setRoutineRule(plan(), 'r1', 'effort')[0].rule, 'effort');
});

test('fitRepRange: the other end follows the one that moved past it', () => {
  assert.deepEqual(fitRepRange({ min: 8, max: 12 }, 'min'), { min: 8, max: 12 });
  assert.deepEqual(fitRepRange({ min: 13, max: 12 }, 'min'), { min: 13, max: 13 });
  assert.deepEqual(fitRepRange({ min: 8, max: 7 }, 'max'), { min: 7, max: 7 });
  assert.deepEqual(fitRepRange({ min: 8, max: 8 }, 'max'), { min: 8, max: 8 });
});

test('incrementChanges: the region default clears the override; anything else is saved in units', () => {
  const upper = { region: 'upper' };
  const lower = { region: 'lower' };
  assert.deepEqual(incrementChanges(5, lower, 'lb'), { increment: null });
  assert.deepEqual(incrementChanges(2.5, upper, 'lb'), { increment: null });
  assert.deepEqual(incrementChanges(1.25, upper, 'kg'), { increment: null });
  assert.deepEqual(incrementChanges(5, upper, 'lb'), { increment: 5, incrementUnit: 'lb' });
  assert.deepEqual(incrementChanges(5, lower, 'kg'), { increment: 5, incrementUnit: 'kg' });
});

test('slotFor: a new slot with its kind\'s defaults', () => {
  const ids = fixedIds();
  assert.deepEqual(slotFor(ids, SQUAT), {
    id: '00000001', exerciseId: 'Barbell_Squat', group: null, sets: 3, reps: 5, increment: null, rule: null, rest: null,
  });
  assert.equal(slotFor(ids, PULLUP).reps, 8);
  const plank = slotFor(ids, PLANK);
  assert.equal(plank.seconds, 45);
  assert.equal('reps' in plank, false);
  const run = slotFor(ids, RUN);
  assert.deepEqual([run.sets, run.seconds], [1, 1200]);
  assert.equal('startWeight' in run, false);
  // An unknown kind (a stale custom exercise) plans as weighted.
  assert.equal(slotFor(ids, { id: 'x' }).reps, 5);
});

test('addSlots appends in the order picked; none picked changes nothing', () => {
  const routines = plan();
  const ids = fixedIds(100);
  const next = addSlots(routines, 'r1', 'w3', [slotFor(ids, SQUAT), slotFor(ids, PLANK)]);
  assert.deepEqual(findWorkout(next, 'r1', 'w3').slots.map((s) => s.exerciseId), ['Barbell_Squat', 'Plank']);
  assert.equal(findWorkout(routines, 'r1', 'w3').slots.length, 0);
  assert.equal(addSlots(routines, 'r1', 'w3', []), routines);
  assert.equal(addSlots(routines, 'r1', 'nope', [slotFor(ids, SQUAT)]), routines);
});

test('findSlot finds by id, null when missing', () => {
  assert.equal(findSlot(plan(), 'r1', 'w2', 's3').exerciseId, 'Dips');
  assert.equal(findSlot(plan(), 'r1', 'w2', 'nope'), null);
});

test('removeSlot: a superset left with one slot stops being one', () => {
  const routines = plan();
  const next = removeSlot(routines, 'r1', 'w2', 's2');
  assert.deepEqual(shape(findWorkout(next, 'r1', 'w2').slots), ['s3', 's4']);
  assert.equal(removeSlot(routines, 'r1', 'w2', 'nope'), routines);
  // A three-slot superset keeps the other two together.
  assert.deepEqual(shape(removeSlot([{ id: 'r', workouts: [{ id: 'w', slots: slots('a:g', 'b:g', 'c:g') }] }], 'r', 'w', 'b')[0].workouts[0].slots), ['a:g', 'c:g']);
});

test('moveSlotIn: lone slots swap with lone neighbours', () => {
  const list = slots('a', 'b', 'c');
  assert.deepEqual(shape(moveSlotIn(list, 'b', -1)), ['b', 'a', 'c']);
  assert.deepEqual(shape(moveSlotIn(list, 'b', 1)), ['a', 'c', 'b']);
  assert.deepEqual(shape(list), ['a', 'b', 'c']);
});

test('moveSlotIn: inside a superset, slots swap within it', () => {
  const list = slots('x', 'a:g', 'b:g', 'c:g');
  assert.deepEqual(shape(moveSlotIn(list, 'b', -1)), ['x', 'b:g', 'a:g', 'c:g']);
  assert.deepEqual(shape(moveSlotIn(list, 'b', 1)), ['x', 'a:g', 'c:g', 'b:g']);
});

test('moveSlotIn: at a superset\'s edge the whole superset moves', () => {
  const list = slots('x', 'a:g', 'b:g', 'y');
  assert.deepEqual(shape(moveSlotIn(list, 'a', -1)), ['a:g', 'b:g', 'x', 'y']);
  assert.deepEqual(shape(moveSlotIn(list, 'b', 1)), ['x', 'y', 'a:g', 'b:g']);
});

test('moveSlotIn: a lone slot hops over a superset, never into it', () => {
  const list = slots('x', 'a:g', 'b:g', 'y');
  assert.deepEqual(shape(moveSlotIn(list, 'x', 1)), ['a:g', 'b:g', 'x', 'y']);
  assert.deepEqual(shape(moveSlotIn(list, 'y', -1)), ['x', 'y', 'a:g', 'b:g']);
  // Two supersets side by side swap whole.
  assert.deepEqual(shape(moveSlotIn(slots('a:g', 'b:g', 'c:h', 'd:h'), 'c', -1)), ['c:h', 'd:h', 'a:g', 'b:g']);
});

test('moveSlotIn / canMoveSlot: nothing moves past the ends', () => {
  const list = slots('a:g', 'b:g', 'c');
  assert.equal(moveSlotIn(list, 'a', -1), list);
  assert.equal(moveSlotIn(list, 'c', 1), list);
  assert.equal(moveSlotIn(list, 'nope', 1), list);
  assert.equal(canMoveSlot(list, 'a', -1), false);
  assert.equal(canMoveSlot(list, 'a', 1), true);   // swaps with b
  assert.equal(canMoveSlot(list, 'b', 1), true);   // the superset moves below c
  assert.equal(canMoveSlot(list, 'c', 1), false);
  assert.equal(canMoveSlot(slots('a:g', 'b:g'), 'b', 1), false);
});

test('moveSlot works through routines and leaves others alone', () => {
  const routines = plan();
  const next = moveSlot(routines, 'r1', 'w2', 's4', -1);
  assert.deepEqual(shape(findWorkout(next, 'r1', 'w2').slots), ['s4', 's2:g-1', 's3:g-1']);
  assert.equal(next[1], routines[1]);
  assert.equal(moveSlot(routines, 'r1', 'w2', 's2', -1), routines);
});

test('supersetWithNext: two lone slots get a new group', () => {
  const ids = fixedIds();
  assert.deepEqual(shape(supersetWithNextIn(slots('a', 'b', 'c'), 'a', ids)), ['a:g-00000001', 'b:g-00000001', 'c']);
});

test('supersetWithNext: the next slot joins an existing superset, and the other way round', () => {
  const ids = fixedIds();
  assert.deepEqual(shape(supersetWithNextIn(slots('a:g', 'b:g', 'c'), 'b', ids)), ['a:g', 'b:g', 'c:g']);
  assert.deepEqual(shape(supersetWithNextIn(slots('a', 'b:h', 'c:h'), 'a', ids)), ['a:h', 'b:h', 'c:h']);
  // Two supersets merge under the first one's group.
  assert.deepEqual(shape(supersetWithNextIn(slots('a:g', 'b:g', 'c:h', 'd:h'), 'b', ids)), ['a:g', 'b:g', 'c:g', 'd:g']);
});

test('canSupersetWithNext: not for the last slot or one already with the next', () => {
  const list = slots('a:g', 'b:g', 'c');
  assert.equal(canSupersetWithNext(list, 'a'), false);
  assert.equal(canSupersetWithNext(list, 'b'), true);
  assert.equal(canSupersetWithNext(list, 'c'), false);
  assert.equal(canSupersetWithNext(list, 'nope'), false);
  assert.equal(supersetWithNextIn(list, 'a', fixedIds()), list);
});

test('supersetWithNext works through routines', () => {
  const next = supersetWithNext(plan(), 'r1', 'w2', 's3', fixedIds());
  assert.deepEqual(shape(findWorkout(next, 'r1', 'w2').slots), ['s2:g-1', 's3:g-1', 's4:g-1']);
});

test('ungroup: every slot in that superset stands alone; others keep theirs', () => {
  const list = slots('a:g', 'b:g', 'c:g', 'd:h', 'e:h');
  assert.deepEqual(shape(ungroupIn(list, 'b')), ['a', 'b', 'c', 'd:h', 'e:h']);
  const lone = slots('a', 'b');
  assert.equal(ungroupIn(lone, 'a'), lone);
  assert.equal(ungroupIn(lone, 'nope'), lone);
  const next = ungroup(plan(), 'r1', 'w2', 's3');
  assert.deepEqual(shape(findWorkout(next, 'r1', 'w2').slots), ['s2', 's3', 's4']);
});

test('withSettings: rest in 15 s steps, 0 for Off, or null for the default', () => {
  const s = slot('s1', 'Barbell_Squat');
  assert.equal(withSettings(s, { rest: 90 }).rest, 90);
  assert.equal(withSettings(withSettings(s, { rest: 90 }), { rest: null }).rest, null);
  assert.equal(withSettings(s, { rest: null }), s, 'already the default → same slot');
  assert.equal(withSettings(s, { rest: 15 }).rest, 15);
  assert.equal(withSettings(s, { rest: 600 }).rest, 600);
  for (const bad of [-15, 1, 10, 14, 100, 615, 22.5]) assert.throws(() => withSettings(s, { rest: bad }), /rest/);
});

test('withSettings: Off (0) and the default (null) are different', () => {
  const s = slot('s1', 'Barbell_Squat');
  const off = withSettings(s, { rest: 0 });
  assert.equal(off.rest, 0);
  assert.notEqual(off, s);
  assert.equal(withSettings(off, { rest: 0 }), off, 'already Off → same slot');
  assert.equal(withSettings(off, { rest: null }).rest, null);
});

test('snapRest: 0 stays Off, else the nearest 15 s step, within 15 s – 10:00', () => {
  assert.equal(snapRest(90), 90);
  assert.equal(snapRest(100), 105);
  assert.equal(snapRest(97), 90);
  assert.equal(snapRest(0), 0);
  for (const short of [1, 5, 7, 8, 14, 15, 22]) assert.equal(snapRest(short), 15, `${short} s`);
  assert.equal(snapRest(23), 30);
  assert.equal(snapRest(3600), 600);
  assert.equal(snapRest(null), null);
});

test('formatRest: Off at 0, else the time', () => {
  assert.equal(formatRest(0), 'Off');
  assert.equal(formatRest(15), '0:15');
  assert.equal(formatRest(120), '2:00');
  assert.equal(formatRest(600), '10:00');
});

test('parseRest: 0 and "Off" are Off, 1–14 s become 15 s', () => {
  for (const text of ['0', '0:00', 'Off', 'off', ' OFF ']) assert.equal(parseRest(text), 0, `"${text}"`);
  for (const text of ['1', '14', '0:01', '0:14']) assert.equal(parseRest(text), 15, `"${text}"`);
  assert.equal(parseRest('100'), 105);
  assert.equal(parseRest('2:00'), 120);
  assert.equal(parseRest('15:00'), 600);
  for (const text of ['', ' ', 'Offf', 'Off 30', '-5', '1:5', null, undefined]) assert.equal(parseRest(text), null, `"${text}"`);
});

test('parseRest reads back every value formatRest shows', () => {
  const { min, max, step } = SLOT_LIMITS.rest;
  assert.equal(min, 0);
  for (let s = min; s <= max; s += step) assert.equal(parseRest(formatRest(s)), s);
});

test('restChanges: the Settings default clears the override', () => {
  assert.deepEqual(restChanges(120, 120), { rest: null });
  assert.deepEqual(restChanges(90, 120), { rest: 90 });
  assert.deepEqual(restChanges(120, 90), { rest: 120 });
  assert.deepEqual(restChanges(0, 120), { rest: 0 }, 'Off under a 2:00 default is the slot\'s own');
  assert.deepEqual(restChanges(0, 0), { rest: null });
  assert.deepEqual(restChanges(90, 0), { rest: 90 }, 'its own rest when the default is Off');
});

test('withSettings: sets, reps and seconds', () => {
  const s = slot('s1', 'Barbell_Squat');
  assert.deepEqual(withSettings(s, { sets: 5, reps: 3 }), { ...s, sets: 5, reps: 3 });
  assert.equal(withSettings({ ...s, seconds: 45 }, { seconds: 60 }).seconds, 60);
  assert.equal(withSettings(s, { sets: 3, reps: 5 }), s, 'no change → same slot');
  assert.equal(withSettings(s, {}), s);
});

test('withSettings: a start weight comes with its unit; null or 0 clears both', () => {
  const s = slot('s1', 'Barbell_Squat');
  const weighted = withSettings(s, { startWeight: 95, startUnit: 'lb' });
  assert.deepEqual([weighted.startWeight, weighted.startUnit], [95, 'lb']);
  const kg = withSettings(weighted, { startWeight: 42.5, startUnit: 'kg' });
  assert.deepEqual([kg.startWeight, kg.startUnit], [42.5, 'kg']);
  for (const cleared of [withSettings(weighted, { startWeight: null }), withSettings(weighted, { startWeight: 0, startUnit: 'lb' })]) {
    assert.equal('startWeight' in cleared, false);
    assert.equal('startUnit' in cleared, false);
  }
  assert.equal(withSettings(s, { startWeight: null }), s, 'nothing to clear → same slot');
  assert.equal(withSettings(weighted, { startWeight: 95, startUnit: 'lb' }), weighted);
});

test('withSettings: refuses values out of range, fractions and unknown fields', () => {
  const s = slot('s1', 'Barbell_Squat');
  assert.throws(() => withSettings(s, { sets: 0 }), /sets must be 1–20/);
  assert.throws(() => withSettings(s, { sets: SLOT_LIMITS.sets.max + 1 }), /sets/);
  assert.throws(() => withSettings(s, { reps: 2.5 }), /whole number/);
  assert.throws(() => withSettings(s, { seconds: 2 }), /seconds must be 5–3600/);
  assert.throws(() => withSettings(s, { startWeight: -5, startUnit: 'lb' }), /startWeight/);
  assert.throws(() => withSettings(s, { startWeight: 95 }), /needs a unit/);
  assert.throws(() => withSettings(s, { notes: 'x' }), /Can't set "notes"/);
});

test('withSettings: a rule override, or null for the routine\'s', () => {
  const s = slot('a', 'x');
  const linear = withSettings(s, { rule: 'linear' });
  assert.equal(linear.rule, 'linear');
  assert.equal(withSettings(linear, { rule: null }).rule, null);
  assert.equal(withSettings(s, { rule: null }), s);
  assert.throws(() => withSettings(s, { rule: 'reps' }), /Unknown rule/);
});

test('withSettings: a rep range in reps\' limits, never upside down', () => {
  const s = slot('a', 'x');
  const ranged = withSettings(s, { repMin: 8, repMax: 12 });
  assert.equal(ranged.repMin, 8);
  assert.equal(ranged.repMax, 12);
  assert.equal(ranged.reps, 5);
  assert.equal(withSettings(ranged, { repMin: 12 }).repMin, 12);
  assert.throws(() => withSettings(ranged, { repMin: 13 }), /above its top/);
  assert.throws(() => withSettings(s, { repMin: 0, repMax: 5 }), /repMin must be 1–100/);
  assert.throws(() => withSettings(s, { repMax: 8.5 }), /whole number/);
});

test('withSettings: an increment comes with its unit, at least one step; null clears both', () => {
  const s = slot('a', 'x');
  const five = withSettings(s, { increment: 5, incrementUnit: 'lb' });
  assert.equal(five.increment, 5);
  assert.equal(five.incrementUnit, 'lb');
  const kg = withSettings(five, { increment: 1.25, incrementUnit: 'kg' });
  assert.deepEqual([kg.increment, kg.incrementUnit], [1.25, 'kg']);
  const cleared = withSettings(five, { increment: null });
  assert.equal(cleared.increment, null);
  assert.equal('incrementUnit' in cleared, false);
  assert.equal(withSettings(s, { increment: null }), s);
  assert.throws(() => withSettings(s, { increment: 5 }), /needs a unit/);
  assert.throws(() => withSettings(s, { increment: 2, incrementUnit: 'lb' }), /increment must be 2.5–100/);
  assert.throws(() => withSettings(s, { increment: 101, incrementUnit: 'lb' }), /increment must be/);
});

test('updateSlot works through routines; no change → same array', () => {
  const routines = plan();
  const next = updateSlot(routines, 'r1', 'w1', 's1', { reps: 3 });
  assert.equal(findSlot(next, 'r1', 'w1', 's1').reps, 3);
  assert.equal(findSlot(routines, 'r1', 'w1', 's1').reps, 5);
  assert.equal(updateSlot(routines, 'r1', 'w1', 's1', { reps: 5 }), routines);
  assert.equal(updateSlot(routines, 'r1', 'w1', 'nope', { reps: 3 }), routines);
});

test('supersetLabels: A1/A2 for the first superset, B1… for the next; lone slots none', () => {
  const labels = supersetLabels(slots('x', 'a:g', 'b:g', 'y', 'c:h', 'd:h', 'e:h'));
  assert.deepEqual([...labels], [['a', 'A1'], ['b', 'A2'], ['c', 'B1'], ['d', 'B2'], ['e', 'B3']]);
  assert.equal(supersetLabels(slots('a', 'b')).size, 0);
});

const text = (parts) => parts.map((p) => {
  if (!p.unit) return p.num;
  return p.unitFirst ? `${p.unit} ${p.num}` : `${p.num} ${p.unit}`;
}).join(' · ');

test('slotTarget: the editor\'s target line by kind', () => {
  const s = (extra) => ({ ...slot('s', 'x'), ...extra });
  assert.equal(text(slotTarget(s({ startWeight: 95, startUnit: 'lb' }), SQUAT, 'lb')), '3 × 5 · 95 lb');
  assert.equal(text(slotTarget(s({}), SQUAT, 'lb')), '3 × 5');
  assert.equal(text(slotTarget(s({ reps: 8, startWeight: 10, startUnit: 'lb' }), PULLUP, 'lb')), '3 × 8 · +10 lb');
  assert.equal(text(slotTarget(s({ reps: undefined, seconds: 45, startWeight: 25, startUnit: 'lb' }), PLANK, 'lb')), '3 × 0:45 · +25 lb');
  assert.equal(text(slotTarget(s({ reps: undefined, sets: 1, seconds: 1200 }), RUN, 'lb')), '20:00');
  assert.equal(text(slotTarget(s({ reps: undefined, sets: 2, seconds: 1200 }), RUN, 'lb')), '2 × 20:00');
  assert.equal(text(slotTarget(s({ reps: undefined }), SQUAT, 'lb')), '3 sets');
  // The weight shows in the current units, converted and rounded to 0.5.
  assert.equal(text(slotTarget(s({ startWeight: 100, startUnit: 'lb' }), SQUAT, 'kg')), '3 × 5 · 45.5 kg');
  assert.equal(text(slotTarget(s({ startWeight: 61.25, startUnit: 'kg' }), SQUAT, 'kg')), '3 × 5 · 61.25 kg');
  // Mono values, units apart.
  assert.deepEqual(slotTarget(s({ startWeight: 95, startUnit: 'lb' }), SQUAT, 'lb'), [{ num: '3 × 5' }, { num: '95', unit: 'lb' }]);
});

test('slotTarget: under Double the reps are the rep range', () => {
  const s = (extra) => ({ ...slot('s', 'x'), ...extra });
  const ranged = s({ repMin: 8, repMax: 12, startWeight: 95, startUnit: 'lb' });
  assert.equal(text(slotTarget(ranged, SQUAT, 'lb', 'double')), '3 × 8–12 · 95 lb');
  // No range: its reps, as a range of one (what Double uses).
  assert.equal(text(slotTarget(s({}), SQUAT, 'lb', 'double')), '3 × 5');
  // Other rules leave a stored range alone.
  assert.equal(text(slotTarget(ranged, SQUAT, 'lb', 'linear')), '3 × 5 · 95 lb');
  assert.equal(text(slotTarget(ranged, SQUAT, 'lb')), '3 × 5 · 95 lb');
});

test('slotTarget: Effort target reads "3 sets · RPE 8", with no reps or start weight', () => {
  const s = (extra) => ({ ...slot('s', 'x'), ...extra });
  const own = s({ startWeight: 95, startUnit: 'lb', effortTarget: { scale: 'rpe', value: 8.5 } });
  assert.equal(text(slotTarget(own, SQUAT, 'lb', 'effort')), '3 sets · RPE 8.5');
  assert.deepEqual(slotTarget(own, SQUAT, 'lb', 'effort'), [{ num: '3 sets' }, { num: '8.5', unit: 'RPE', unitFirst: true }]);
  assert.equal(text(slotTarget(s({ effortTarget: { scale: 'rir', value: 5 } }), PULLUP, 'lb', 'effort', 'rpe')), '3 sets · RIR 5+');
  assert.equal(text(slotTarget(s({ sets: 1 }), SQUAT, 'lb', 'effort')), '1 set · RPE 8');
  // No target of its own: the default for the setting (RPE 8 unless RIR).
  for (const setting of ['off', 'rpe', undefined]) assert.equal(text(slotTarget(s({}), SQUAT, 'lb', 'effort', setting)), '3 sets · RPE 8');
  assert.equal(text(slotTarget(s({}), PULLUP, 'lb', 'effort', 'rir')), '3 sets · RIR 2');
  // A stored target is ignored under other rules.
  assert.equal(text(slotTarget(own, SQUAT, 'lb', 'linear')), '3 × 5 · 95 lb');
  // Timed and cardio don't use it.
  assert.equal(text(slotTarget(s({ reps: undefined, seconds: 45 }), PLANK, 'lb', 'effort')), '3 × 0:45');
});

test('slotTarget: a rep target reads "3 × 15–20 · RPE 8" (phase 19)', () => {
  const s = (extra) => ({ ...slot('s', 'x'), startWeight: 30, startUnit: 'lb', ...extra });
  const range = { repMin: 15, repMax: 20 };
  for (const exercise of [SQUAT, PULLUP]) assert.equal(text(slotTarget(s(range), exercise, 'lb', 'effort')), '3 × 15–20 · RPE 8');
  assert.equal(text(slotTarget(s({ ...range, noWeight: true }), SQUAT, 'lb', 'effort')), '3 × 15–20 · RPE 8');
  assert.equal(text(slotTarget(s({ sets: 1, repMin: 12, repMax: 12 }), SQUAT, 'lb', 'effort')), '1 × 12 · RPE 8');
  // Without one, or with half of one, it's the sets; no weight changes nothing.
  for (const extra of [{}, { noWeight: true }, { repMin: 15 }]) {
    assert.equal(text(slotTarget(s(extra), SQUAT, 'lb', 'effort')), '3 sets · RPE 8');
  }
  // Another rule reads as before, its start weight included.
  assert.equal(text(slotTarget(s({ ...range, noWeight: true }), SQUAT, 'lb', 'linear')), '3 × 5 · 30 lb');
  assert.equal(text(slotTarget(s({ ...range, noWeight: true }), SQUAT, 'lb', 'double')), '3 × 15–20 · 30 lb');
});

// PLAN 19.3 "Done when": a curl set to 3 × 15–20 at RPE 8 with no weight.
test('both options survive a save and reload, and export → import, and start a session with no weight (phase 19)', async () => {
  const items = new Map();
  const storage = { getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => items.set(k, String(v)) };
  const now = () => '2026-12-31T12:00:00.000Z';
  const store = await loadStore({ backend: localBackend(storage), now });
  const before = plan();
  const curl = withSettings(before[0].workouts[0].slots[0], { startWeight: 30, startUnit: 'lb' });
  before[0].workouts[0].slots[0] = curl;
  const changes = { rule: 'effort', effortTarget: { scale: 'rpe', value: 8 }, repMin: 15, repMax: 20, noWeight: true };
  const routines = updateSlot(before, 'r1', 'w1', 's1', changes);
  store.saveConfig({ routines });

  const reloaded = await loadStore({ backend: localBackend(storage), now });
  assert.deepEqual(reloaded.state.config.routines, routines);
  const parsed = parseImport(JSON.stringify(buildExport(reloaded.state, now())));
  assert.equal(parsed.ok, true, parsed.error);
  const imported = importPlan(parsed.data).config.routines;
  assert.deepEqual(imported, routines);

  const start = (list) => startSession({
    ids: fixedIds(900), now: now(), routine: list[0], workout: list[0].workouts[0],
    exercises: new Map([['Barbell_Squat', { ...SQUAT, id: 'Barbell_Squat' }]]), sessions: [], settings: defaultSettings(),
  }).entries[0];
  const entry = start(imported);
  assert.equal(entry.noWeight, true);
  assert.deepEqual(entry.sets.map((x) => [x.weight, x.reps]), [[null, 15], [null, 15], [null, 15]]);
  // Track weight back on: the start weight is still there.
  const on = start(updateSlot(imported, 'r1', 'w1', 's1', { noWeight: false }));
  assert.equal('noWeight' in on, false);
  assert.deepEqual(on.sets.map((x) => x.weight), [30, 30, 30]);
});

// PLAN 1.10 "Done when": a workout with a superset and one exercise of each
// kind saves and reloads exactly.
test('a workout with a superset and every kind survives a save and reload', async () => {
  const items = new Map();
  const storage = { getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => items.set(k, String(v)) };
  const ids = fixedIds();
  const store = await loadStore({ backend: localBackend(storage), now: () => '2026-11-23T12:00:00.000Z' });

  let routines = addRoutine([], createRoutine(ids, { name: 'Hybrid' }));
  const r = routines[0].id;
  routines = addWorkout(routines, r, createWorkout(ids, { name: 'Full A' }));
  const w = routines[0].workouts[0].id;
  routines = addSlots(routines, r, w, [SQUAT, PULLUP, PLANK, RUN].map((e) => slotFor(ids, e)));
  const [squat, pullup, plank, run] = findWorkout(routines, r, w).slots;
  routines = supersetWithNext(routines, r, w, squat.id, ids);
  routines = updateSlot(routines, r, w, squat.id, { sets: 5, startWeight: 135, startUnit: 'lb' });
  routines = updateSlot(routines, r, w, pullup.id, { reps: 10, startWeight: 10, startUnit: 'lb' });
  routines = updateSlot(routines, r, w, plank.id, { seconds: 60 });
  routines = updateSlot(routines, r, w, run.id, { seconds: 30 * 60 });
  routines = moveSlot(routines, r, w, run.id, -1);
  store.saveConfig({ routines });

  const reloaded = await loadStore({ backend: localBackend(storage), now: () => '2026-11-23T12:00:00.000Z' });
  assert.deepEqual(reloaded.state.config.routines, routines);
  const saved = findWorkout(reloaded.state.config.routines, r, w).slots;
  assert.deepEqual(saved.map((s) => s.exerciseId), ['Barbell_Squat', 'Pullups', 'Running', 'Plank']);
  assert.match(saved[0].group, /^g-/);
  assert.deepEqual(saved.map((s) => s.group), [saved[0].group, saved[0].group, null, null]);
  assert.deepEqual([...supersetLabels(saved).values()], ['A1', 'A2']);
  assert.deepEqual([saved[0].sets, saved[0].startWeight, saved[0].startUnit], [5, 135, 'lb']);
  assert.deepEqual([saved[2].sets, saved[2].seconds], [1, 1800]);
  assert.equal(saved[3].seconds, 60);
});

test('withSettings: a set type, with Use on last by default; Normal clears both', () => {
  const before = createSlot(fixedIds(), { exerciseId: 'Barbell_Squat', reps: 5 });
  const drop = withSettings(before, { setType: 'drop' });
  assert.deepEqual([drop.setType, drop.setTypeOn], ['drop', 'last']);
  assert.equal('setType' in before, false, 'the slot passed in is untouched');
  const all = withSettings(drop, { setTypeOn: 'all' });
  assert.equal(all.setTypeOn, 'all');
  // Changing the type keeps Use on.
  assert.deepEqual([withSettings(all, { setType: 'myo' }).setType, withSettings(all, { setType: 'myo' }).setTypeOn], ['myo', 'all']);
  assert.deepEqual(withSettings(before, { setType: 'myo', setTypeOn: 'all' }).setTypeOn, 'all');
  const normal = withSettings(all, { setType: null });
  assert.equal('setType' in normal, false);
  assert.equal('setTypeOn' in normal, false);
  assert.deepEqual(normal, before);
  assert.equal(withSettings(all, { setType: 'drop', setTypeOn: 'all' }), all);
  assert.equal(withSettings(before, { setType: null }), before);
  assert.throws(() => withSettings(before, { setType: 'cluster' }), /Unknown set type/);
  assert.throws(() => withSettings(drop, { setTypeOn: 'first' }), /Unknown setTypeOn/);
  assert.throws(() => withSettings(before, { setTypeOn: 'all' }), /only goes with a set type/);
});

// ── Routine cards (step 20.4b) ──

test('cardWorkouts: every workout in Plan order while they fit, else three and a count', () => {
  const of = (n) => {
    const workouts = Array.from({ length: n }, (_, i) => ({ id: `w${i + 1}` }));
    const { shown, more } = cardWorkouts(workouts);
    return [shown.map((w) => w.id).join(' '), more];
  };
  assert.equal(CARD_LINES, 4);
  assert.deepEqual(of(0), ['', 0]);
  assert.deepEqual(of(1), ['w1', 0]);
  assert.deepEqual(of(4), ['w1 w2 w3 w4', 0]);
  assert.deepEqual(of(5), ['w1 w2 w3', 2]);
  assert.deepEqual(of(8), ['w1 w2 w3', 5]);
});

// ── Add cardio (step 15.7) ──

const JOG = { id: 'Jogging_Treadmill', name: 'Jogging, Treadmill', kind: 'cardio' };
const RUNNING = { id: 'Running', name: 'Run', kind: 'cardio' };

test('cardioWorkout: named after the activity, one cardio slot planned as one set of the time', () => {
  const w = cardioWorkout(fixedIds(), { exercise: RUNNING, seconds: 30 * 60, names: ['Upper', 'Lower'] });
  assert.deepEqual(w, {
    id: '00000002',
    name: 'Run',
    slots: [{
      id: '00000001', exerciseId: 'Running', group: null, sets: 1, seconds: 1800, increment: null, rule: null, rest: null,
    }],
  });
  // The rest of the slot is a new cardio slot's (slotFor): no reps, no start weight.
  const plain = slotFor(fixedIds(), RUNNING);
  assert.deepEqual(Object.keys(w.slots[0]).sort(), Object.keys(plain).sort());
  assert.equal(SLOT_DEFAULTS.cardio.sets, w.slots[0].sets);
  // The name is the exercise's, trimmed; no names given is no clash.
  assert.equal(cardioWorkout(fixedIds(), { exercise: JOG, seconds: 1200 }).name, 'Jogging, Treadmill');
  assert.equal(cardioWorkout(fixedIds(), { exercise: { ...RUNNING, name: '  Run ' }, seconds: 1200 }).name, 'Run');
});

test('cardioWorkout: a taken name gets a copy name, case ignored, until it is free', () => {
  const name = (names) => cardioWorkout(fixedIds(), { exercise: RUNNING, seconds: 1800, names }).name;
  assert.equal(name(['Run']), 'Run copy');
  assert.equal(name(['run ']), 'Run copy');
  assert.equal(name(['Run', 'Run copy']), 'Run copy copy');
  assert.equal(name(['Run copy']), 'Run', 'only the name itself counts as taken');
});

test('cardioWorkout: only a cardio exercise, and whole minutes within the stepper\'s limits', () => {
  const make = (exercise, seconds) => () => cardioWorkout(fixedIds(), { exercise, seconds });
  assert.throws(make({ id: 'Plank', name: 'Plank', kind: 'timed' }, 1800), /cardio exercise/);
  assert.throws(make(undefined, 1800), /cardio exercise/);
  assert.throws(make(RUNNING, 90), /whole minutes/);
  assert.throws(make(RUNNING, 0), /whole minutes/);
  assert.throws(make(RUNNING, (SLOT_LIMITS.minutes.max + 1) * 60), /whole minutes/);
  assert.throws(make(RUNNING, null), /whole minutes/);
  assert.equal(make(RUNNING, SLOT_LIMITS.minutes.min * 60)().slots[0].seconds, 60);
  assert.equal(make(RUNNING, SLOT_LIMITS.minutes.max * 60)().slots[0].seconds, 36000);
});

// A routine with Upper, plus a run added by Add cardio, under `rule`.
function withCardio(rule = 'repeat', seconds = 1800) {
  const ids = fixedIds(500);
  const routine = { ...createRoutine(ids, { name: 'Hybrid' }), id: 'rH', rule };
  let routines = addWorkout([routine], 'rH', { ...createWorkout(ids, { name: 'Upper' }), id: 'wU' });
  const run = cardioWorkout(ids, { exercise: RUNNING, seconds, names: findRoutine(routines, 'rH').workouts.map((w) => w.name) });
  routines = addWorkout(routines, 'rH', run);
  return { routines, run };
}
const CARDIO_EXERCISES = new Map([[RUNNING.id, RUNNING], [SQUAT.id, SQUAT]]);
const LB_SETTINGS = { ...defaultSettings(), units: 'lb' };
const targetOf = (routines, workoutId, sessions = []) => {
  const routine = findRoutine(routines, 'rH');
  return cardioTarget({
    routine, workout: routine.workouts.find((w) => w.id === workoutId), exercises: CARDIO_EXERCISES, sessions, settings: LB_SETTINGS,
  });
};

test('an Add cardio workout goes at the end, reads "Run · 30:00" and offers Log as done', () => {
  const { routines, run } = withCardio();
  assert.deepEqual(findRoutine(routines, 'rH').workouts.map((w) => w.name), ['Upper', 'Run']);
  assert.equal(canLogAsDone({ workout: run, exercises: CARDIO_EXERCISES }), true);
  const t = targetOf(routines, run.id);
  assert.deepEqual([t.exercise.name, t.seconds, t.distance], ['Run', 1800, null]);
  // On Train its card is in the routine's row like any other workout.
  assert.deepEqual(todayRows(routines, [])[0].workouts.map((w) => w.workout.id), ['wU', run.id]);
});

test('adding a second exercise to an Add cardio workout makes it an ordinary workout row', () => {
  const { routines, run } = withCardio();
  const next = addSlots(routines, 'rH', run.id, [slotFor(fixedIds(900), SQUAT)]);
  assert.equal(targetOf(next, run.id), null, 'no cardio line: the row shows "2 exercises"');
  assert.equal(countLabel(findWorkout(next, 'rH', run.id).slots.length, 'exercise'), '2 exercises');
  assert.equal(canLogAsDone({ workout: findWorkout(next, 'rH', run.id), exercises: CARDIO_EXERCISES }), false);
});

test('after Log as done, an Add cardio workout\'s next target follows the routine\'s rule', () => {
  const NOW = '2026-12-13T18:00:00.000Z';
  const logged = (routines, run) => logCardio({
    ids: fixedIds(700), now: NOW, date: '2026-12-13', seconds: 1800, distance: 3.1,
    exercise: RUNNING, routine: findRoutine(routines, 'rH'), workout: run, settings: LB_SETTINGS,
  });
  {
    const { routines, run } = withCardio('time');
    const t = targetOf(routines, run.id, [logged(routines, run)]);
    assert.equal(t.seconds, 1860, 'Add time: a hit adds time');
  }
  {
    const { routines, run } = withCardio('repeat');
    const t = targetOf(routines, run.id, [logged(routines, run)]);
    assert.deepEqual([t.seconds, t.distance], [1800, 3.1], 'Repeat: the same again');
  }
  {
    // Linear doesn't apply to cardio, which falls back as any cardio slot does.
    const { routines, run } = withCardio('linear');
    const t = targetOf(routines, run.id, [logged(routines, run)]);
    const plain = { ...findRoutine(routines, 'rH'), rule: 'repeat' };
    const same = cardioTarget({ routine: plain, workout: run, exercises: CARDIO_EXERCISES, sessions: [logged(routines, run)], settings: LB_SETTINGS });
    assert.equal(t.seconds, same.seconds);
  }
  {
    // Logging it moves the rotation on: Upper is next again.
    const { routines, run } = withCardio();
    assert.equal(todayRows(routines, [logged(routines, run)])[0].workouts[0].workout.id, 'wU');
  }
});

test('an Add cardio workout survives a save and reload, and export → import', async () => {
  const { routines } = withCardio();
  const items = new Map();
  const storage = { getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => items.set(k, String(v)) };
  const now = () => '2026-12-13T12:00:00.000Z';
  const store = await loadStore({ backend: localBackend(storage), now });
  store.saveConfig({ routines });
  const reloaded = await loadStore({ backend: localBackend(storage), now });
  assert.deepEqual(reloaded.state.config.routines, routines);

  const state = {
    config: { schema: SCHEMA, settings: defaultSettings(), routines, customExercises: [], logMonths: [] },
    months: {},
  };
  const result = parseImport(JSON.stringify(buildExport(state, now())));
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(importPlan(result.data).config.routines, routines);
});

// ── Cardio over an hour (step 15.7b) ──

test('withSettings: a cardio slot\'s time is whole minutes up to SLOT_LIMITS.minutes, past an hour', () => {
  const run = slotFor(fixedIds(), RUN);
  const cardio = { kind: 'cardio' };
  for (const minutes of [1, 60, 61, 90, 600]) {
    assert.equal(withSettings(run, { seconds: minutes * 60 }, cardio).seconds, minutes * 60, `${minutes} min`);
  }
  assert.throws(() => withSettings(run, { seconds: 601 * 60 }, cardio), /whole minutes, 1–600/);
  assert.throws(() => withSettings(run, { seconds: 90 * 60 + 30 }, cardio), /whole minutes/);
  assert.throws(() => withSettings(run, { seconds: 0 }, cardio), /whole minutes/);
  assert.throws(() => withSettings(run, { seconds: 1800.5 }, cardio), /whole minutes/);
  // The same time is no change.
  assert.equal(withSettings(run, { seconds: run.seconds }, cardio), run);
});

test('withSettings: a timed slot, or no kind given, keeps the 5–3600 s limits', () => {
  const plank = slotFor(fixedIds(), PLANK);
  assert.throws(() => withSettings(plank, { seconds: 3605 }, { kind: 'timed' }), /seconds must be 5–3600/);
  assert.throws(() => withSettings(plank, { seconds: 90 * 60 }), /seconds must be 5–3600/);
  assert.equal(withSettings(plank, { seconds: 3600 }, { kind: 'timed' }).seconds, 3600);
  // Only seconds changes with the kind: other fields check as before.
  assert.throws(() => withSettings(slotFor(fixedIds(), RUN), { sets: 0 }, { kind: 'cardio' }), /sets must be 1–20/);
});

test('updateSlot: a 90-minute cardio time saves, and reads 1:30:00', () => {
  const { routines, run } = withCardio();
  const next = updateSlot(routines, 'rH', run.id, run.slots[0].id, { seconds: 90 * 60 }, { kind: 'cardio' });
  const saved = findSlot(next, 'rH', run.id, run.slots[0].id);
  assert.equal(saved.seconds, 5400);
  assert.equal(slotTarget(saved, RUNNING, 'lb').map((p) => p.num).join(' · '), '1:30:00');
  assert.equal(targetOf(next, run.id).seconds, 5400);
  assert.throws(() => updateSlot(routines, 'rH', run.id, run.slots[0].id, { seconds: 601 * 60 }, { kind: 'cardio' }), /whole minutes/);
});

test('Add time still adds 60 s to a 90-minute run\'s next target', () => {
  const { routines, run } = withCardio('time', 90 * 60);
  const done = logCardio({
    ids: fixedIds(800), now: '2026-12-13T18:00:00.000Z', date: '2026-12-13', seconds: 5400,
    exercise: RUNNING, routine: findRoutine(routines, 'rH'), workout: run, settings: LB_SETTINGS,
  });
  assert.equal(targetOf(routines, run.id).seconds, 5400, 'first time: the slot\'s time');
  assert.equal(targetOf(routines, run.id, [done]).seconds, 5460);
});

// ── Solo workouts (phase 15) ────────────────────────────────────────

// The container as the app stores it (SPEC §9 solo), with two workouts.
const soloOf = (workouts = [{ id: 'wS1', name: 'Arms', slots: [slot('sS1', 'Curl')] }, { id: 'wS2', name: 'Core', slots: [] }]) => ({
  id: 'rS', name: '', solo: true, active: false, rule: 'repeat', perWeek: null, workouts,
});

test('ensureSolo: none yet → one added at the end, from the factory', () => {
  const routines = plan();
  const next = ensureSolo(routines, fixedIds());
  assert.equal(next.length, 3);
  assert.deepEqual(next.slice(0, 2), routines);
  assert.deepEqual(next[2], { id: '00000001', name: '', active: false, rule: 'repeat', perWeek: null, workouts: [], solo: true });
  assert.equal(routines.length, 2, 'the list given is not changed');
  assert.deepEqual(ensureSolo([], fixedIds()).map((r) => r.solo), [true]);
});

test('ensureSolo: one already → same array, wherever it sits', () => {
  for (const routines of [[...plan(), soloOf()], [soloOf(), ...plan()], [soloOf()]]) {
    assert.equal(ensureSolo(routines, fixedIds()), routines);
  }
});

test('soloRoutine, isSolo and planRoutines', () => {
  const routines = [plan()[0], soloOf(), plan()[1]];
  assert.equal(soloRoutine(routines).id, 'rS');
  assert.equal(soloRoutine(plan()), null);
  assert.equal(isSolo(routines[1]), true);
  assert.equal(isSolo(routines[0]), false);
  assert.equal(isSolo(null), false);
  assert.deepEqual(planRoutines(routines).map((r) => r.id), ['r1', 'r2']);
  assert.deepEqual(planRoutines(plan()).map((r) => r.id), ['r1', 'r2']);
});

test('the container can\'t be renamed, turned on, given a rule, a week, a next workout, or deleted', () => {
  const routines = [...plan(), soloOf()];
  assert.equal(renameRoutine(routines, 'rS', 'Extras'), routines);
  assert.equal(setRoutineActive(routines, 'rS', true), routines);
  assert.equal(setRoutineRule(routines, 'rS', 'linear'), routines);
  assert.equal(setRoutinePerWeek(routines, 'rS', 3), routines);
  assert.equal(setNextWorkout(routines, 'rS', 'wS2', '2026-12-10T12:00:00.000Z'), routines);
  assert.equal(deleteRoutine(routines, 'rS'), routines);
  // Ordinary routines still change.
  assert.notEqual(renameRoutine(routines, 'r1', 'GS'), routines);
  assert.notEqual(deleteRoutine(routines, 'r2'), routines);
});

test('its workouts are edited like a routine\'s', () => {
  const ids = fixedIds();
  let routines = [...plan(), soloOf()];
  routines = addWorkout(routines, 'rS', createWorkout(ids, { name: 'Calves' }));
  routines = renameWorkout(routines, 'rS', 'wS1', 'Big arms');
  routines = duplicateWorkout(routines, 'rS', 'wS2', ids);
  routines = moveWorkout(routines, 'rS', '00000001', -1);
  assert.deepEqual(soloRoutine(routines).workouts.map((w) => w.name), ['Big arms', 'Core', 'Calves', 'Core copy']);
  routines = addSlots(routines, 'rS', 'wS2', [slotFor(ids, { id: 'Plank', kind: 'timed' })]);
  assert.equal(findWorkout(routines, 'rS', 'wS2').slots.length, 1);
});

test('deleting the last solo workout keeps the container, empty', () => {
  let routines = [...plan(), soloOf()];
  routines = deleteWorkout(routines, 'rS', 'wS1');
  routines = deleteWorkout(routines, 'rS', 'wS2');
  assert.deepEqual(soloRoutine(routines).workouts, []);
  assert.equal(routines.length, 3);
});

test('moveRoutine and canMoveRoutine skip the container: it never moves and nothing swaps with it', () => {
  // r1, rS, r2: Plan shows r1, r2.
  const routines = [plan()[0], soloOf(), plan()[1]];
  assert.equal(canMoveRoutine(routines, 'r1', 1), true);
  assert.equal(canMoveRoutine(routines, 'r2', 1), false);
  assert.equal(canMoveRoutine(routines, 'r1', -1), false);
  assert.equal(canMoveRoutine(routines, 'rS', 1), false);
  assert.equal(canMoveRoutine(routines, 'rS', -1), false);
  assert.deepEqual(moveRoutine(routines, 'r1', 1).map((r) => r.id), ['r2', 'rS', 'r1']);
  assert.deepEqual(moveRoutine(routines, 'r2', -1).map((r) => r.id), ['r2', 'rS', 'r1']);
  assert.equal(moveRoutine(routines, 'rS', 1), routines);
  assert.equal(moveRoutine(routines, 'rS', -1), routines);
  // With the container last (ensureSolo puts it there), the last routine is at the end.
  const last = [...plan(), soloOf()];
  assert.equal(canMoveRoutine(last, 'r2', 1), false);
  assert.equal(moveRoutine(last, 'r2', 1), last);
});

test('Solo workouts survive export → import', () => {
  const routines = ensureSolo(plan(), fixedIds());
  const withWorkout = addWorkout(routines, soloRoutine(routines).id, createWorkout(fixedIds(10), { name: 'Arms' }));
  const state = { config: { schema: SCHEMA, settings: defaultSettings(), routines: withWorkout, customExercises: [], logMonths: [] }, months: {} };
  const parsed = parseImport(JSON.stringify(buildExport(state, '2026-12-10T12:00:00.000Z')));
  assert.equal(parsed.ok, true, parsed.error);
  assert.deepEqual(importPlan(parsed.data).config.routines, withWorkout);
});

// ── Save as workout (phase 15) ──────────────────────────────────────

const EX = new Map([
  ['Bench', { id: 'Bench', name: 'Bench press', kind: 'weighted', region: 'upper' }],
  ['Chin', { id: 'Chin', name: 'Chin-up', kind: 'bodyweight', region: 'upper' }],
  ['Plank', { id: 'Plank', name: 'Plank', kind: 'timed', region: 'upper' }],
  ['Run', { id: 'Run', name: 'Run', kind: 'cardio', region: 'lower' }],
].map(([id, e]) => [id, e]));
const exOf = (id) => EX.get(id);
// A finished set and entry, as History keeps them.
const doneSet = (id, values = {}) => ({
  id, target: {}, weight: null, unit: null, reps: null, seconds: null, distance: null, effort: null,
  done: true, doneAt: '2026-12-10T12:00:00.000Z', ...values,
});
const entryOf = (id, exerciseId, sets, group = null) => ({ id, exerciseId, group, why: '', sets });
const sessionOf = (entries, name = '') => ({
  id: 'ss', routineId: null, workoutId: null, name, startedAt: '2026-12-10T11:00:00.000Z', finishedAt: '2026-12-10T12:00:00.000Z', entries,
});
// The slot without its new id, for comparing.
const plain = (slotObj) => { const { id, ...rest } = slotObj; return rest; };
const fromSession = (session, name = 'Arms') => workoutFromSession(session, { ids: fixedIds(), exerciseOf: exOf, name });

test('workoutFromSession: weighted, from the first done set, counting done sets', () => {
  const w = fromSession(sessionOf([entryOf('e1', 'Bench', [
    doneSet('a', { weight: 185, unit: 'lb', reps: 5 }), doneSet('b', { weight: 175, unit: 'lb', reps: 6 }), doneSet('c', { weight: 175, unit: 'lb', reps: 4 }),
  ])]));
  assert.equal(w.name, 'Arms');
  assert.match(w.id, /^[0-9a-f]{8}$/);
  assert.deepEqual(w.slots.map(plain), [{
    exerciseId: 'Bench', group: null, sets: 3, reps: 5, startWeight: 185, startUnit: 'lb', increment: null, rule: null, rest: null,
  }]);
});

test('workoutFromSession: bodyweight, with added weight or none', () => {
  const w = fromSession(sessionOf([
    entryOf('e1', 'Chin', [doneSet('a', { reps: 8, weight: 20, unit: 'kg' }), doneSet('b', { reps: 7, weight: 20, unit: 'kg' })]),
    entryOf('e2', 'Chin', [doneSet('c', { reps: 10 })]),
  ]));
  assert.deepEqual(w.slots.map(plain), [
    { exerciseId: 'Chin', group: null, sets: 2, reps: 8, startWeight: 20, startUnit: 'kg', increment: null, rule: null, rest: null },
    { exerciseId: 'Chin', group: null, sets: 1, reps: 10, increment: null, rule: null, rest: null },
  ]);
});

test('workoutFromSession: timed keeps its seconds and optional weight', () => {
  const w = fromSession(sessionOf([
    entryOf('e1', 'Plank', [doneSet('a', { seconds: 47 }), doneSet('b', { seconds: 40 })]),
    entryOf('e2', 'Plank', [doneSet('c', { seconds: 30, weight: 25, unit: 'lb' })]),
  ]));
  assert.deepEqual(w.slots.map((x) => [x.sets, x.seconds, x.startWeight, x.startUnit]), [[2, 47, undefined, undefined], [1, 30, 25, 'lb']]);
});

test('workoutFromSession: cardio in whole minutes, no weight, within the limits', () => {
  const run = (seconds) => fromSession(sessionOf([entryOf('e1', 'Run', [doneSet('a', { seconds, distance: 5, unit: null })])])).slots[0];
  assert.deepEqual(plain(run(1800)), { exerciseId: 'Run', group: null, sets: 1, seconds: 1800, increment: null, rule: null, rest: null });
  assert.equal(run(1845).seconds, 1860, '30:45 → 31 min');
  assert.equal(run(1820).seconds, 1800, '30:20 → 30 min');
  assert.equal(run(20).seconds, 60, 'at least a minute');
  assert.equal(run(40000).seconds, 36000, 'at most 600 min');
  assert.equal(run(null).seconds, 1200, 'no time: the cardio default');
});

test('workoutFromSession: a weight in kg stays in kg, a decimal stays as it is', () => {
  const [slotKg] = fromSession(sessionOf([entryOf('e1', 'Bench', [doneSet('a', { weight: 102.5, unit: 'kg', reps: 5 })])])).slots;
  assert.deepEqual([slotKg.startWeight, slotKg.startUnit], [102.5, 'kg']);
});

test('workoutFromSession: no weight, or 0, means no start weight', () => {
  for (const weight of [null, 0]) {
    const [s] = fromSession(sessionOf([entryOf('e1', 'Bench', [doneSet('a', { weight, unit: 'lb', reps: 5 })])])).slots;
    assert.equal('startWeight' in s, false);
    assert.equal('startUnit' in s, false);
  }
});

test('workoutFromSession: no weight and a rep range aren\'t carried, like the effort target (phase 19)', () => {
  const target = { weight: null, reps: null, seconds: null, distance: null, amrap: false, effort: { scale: 'rpe', value: 8 }, repMin: 15, repMax: 20 };
  const entry = { ...entryOf('e1', 'Bench', [doneSet('a', { target, unit: 'lb', reps: 18 })]), noWeight: true };
  assert.deepEqual(fromSession(sessionOf([entry])).slots.map(plain), [{
    exerciseId: 'Bench', group: null, sets: 1, reps: 18, increment: null, rule: null, rest: null,
  }]);
});

test('workoutFromSession: values kept within Exercise settings\' limits', () => {
  const [a, b] = fromSession(sessionOf([
    entryOf('e1', 'Bench', Array.from({ length: 25 }, (_, i) => doneSet(`s${i}`, { weight: 2500, unit: 'lb', reps: 0 }))),
    entryOf('e2', 'Plank', [doneSet('p', { seconds: 4000 })]),
  ])).slots;
  assert.deepEqual([a.sets, a.reps, a.startWeight], [20, 1, 2000]);
  assert.equal(b.seconds, 3600);
  // And every slot saves back through Exercise settings unchanged.
  for (const [slotObj, kind] of [[a, 'weighted'], [b, 'timed']]) {
    const { sets, reps, seconds } = slotObj;
    const changes = Object.fromEntries(Object.entries({ sets, reps, seconds }).filter(([, v]) => v !== undefined));
    assert.equal(withSettings(slotObj, changes, { kind }), slotObj);
  }
});

test('workoutFromSession: a typed set is planned as Normal, with its main weight and reps', () => {
  const drop = doneSet('a', { weight: 185, unit: 'lb', reps: 8, type: 'drop', parts: [{ id: 'p1', weight: 185, unit: 'lb', reps: 8 }, { id: 'p2', weight: 135, unit: 'lb', reps: 6 }] });
  const myo = doneSet('b', { weight: 100, unit: 'lb', reps: 12, type: 'myo', parts: [{ id: 'p3', weight: null, unit: null, reps: 4 }] });
  const [d, m] = fromSession(sessionOf([entryOf('e1', 'Bench', [drop]), entryOf('e2', 'Bench', [myo])])).slots;
  for (const s of [d, m]) {
    assert.equal('setType' in s, false);
    assert.equal('setTypeOn' in s, false);
  }
  assert.deepEqual([d.reps, d.startWeight, m.reps, m.startWeight], [8, 185, 12, 100]);
});

test('workoutFromSession: no rule, rest or effort target carried', () => {
  const set = doneSet('a', { weight: 135, unit: 'lb', reps: 5, effort: { scale: 'rpe', value: 8 }, target: { effort: { scale: 'rpe', value: 8 } } });
  const [s] = fromSession(sessionOf([entryOf('e1', 'Bench', [set])])).slots;
  assert.deepEqual([s.rule, s.rest, s.increment, 'effortTarget' in s], [null, null, null, false]);
});

test('workoutFromSession: supersets kept, with new group ids', () => {
  const w = workoutFromSession(sessionOf([
    entryOf('e1', 'Bench', [doneSet('a', { weight: 135, unit: 'lb', reps: 5 })], 'g-old1'),
    entryOf('e2', 'Chin', [doneSet('b', { reps: 8 })], 'g-old1'),
    entryOf('e3', 'Plank', [doneSet('c', { seconds: 45 })]),
    entryOf('e4', 'Bench', [doneSet('d', { weight: 95, unit: 'lb', reps: 10 })], 'g-old2'),
    entryOf('e5', 'Chin', [doneSet('e', { reps: 6 })], 'g-old2'),
  ]), { ids: fixedIds(), exerciseOf: exOf, name: 'Pairs' });
  const groupsOf = w.slots.map((x) => x.group);
  assert.equal(groupsOf[0], groupsOf[1]);
  assert.equal(groupsOf[2], null);
  assert.equal(groupsOf[3], groupsOf[4]);
  assert.notEqual(groupsOf[0], groupsOf[3]);
  for (const g of [groupsOf[0], groupsOf[3]]) assert.match(g, /^g-[0-9a-f]{8}$/);
  assert.equal(groupsOf.includes('g-old1'), false);
});

test('workoutFromSession: skipped entries and unknown exercises left out; a superset left with one stops being one', () => {
  const w = fromSession(sessionOf([
    entryOf('e1', 'Bench', [doneSet('a', { weight: 135, unit: 'lb', reps: 5 })], 'g-1'),
    { ...entryOf('e2', 'Chin', [], 'g-1'), skipped: true },
    entryOf('e3', 'Mystery', [doneSet('c', { reps: 5 })]),
    entryOf('e4', 'Plank', [doneSet('d', { seconds: 45 })]),
  ]));
  assert.deepEqual(w.slots.map((x) => [x.exerciseId, x.group]), [['Bench', null], ['Plank', null]]);
});

test('workoutFromSession: slots in session order, ids all new', () => {
  const w = fromSession(sessionOf([
    entryOf('e1', 'Plank', [doneSet('a', { seconds: 45 })]),
    entryOf('e2', 'Bench', [doneSet('b', { weight: 135, unit: 'lb', reps: 5 })]),
  ]));
  assert.deepEqual(w.slots.map((x) => x.exerciseId), ['Plank', 'Bench']);
  const all = [w.id, ...w.slots.map((x) => x.id)];
  assert.equal(new Set(all).size, all.length);
});

test('savableCounts: exercises and sets that would be saved; nothing done → not offered', () => {
  const session = sessionOf([
    entryOf('e1', 'Bench', [doneSet('a', { reps: 5 }), doneSet('b', { reps: 5 })]),
    { ...entryOf('e2', 'Chin', []), skipped: true },
    entryOf('e3', 'Mystery', [doneSet('c', { reps: 5 })]),
    entryOf('e4', 'Plank', [doneSet('d', { seconds: 45 })]),
  ]);
  assert.deepEqual(savableCounts(session, exOf), { exercises: 2, sets: 3 });
  assert.deepEqual(savableCounts(sessionOf([]), exOf), { exercises: 0, sets: 0 });
  assert.deepEqual(savableCounts(sessionOf([{ ...entryOf('e1', 'Bench', []), skipped: true }]), exOf), { exercises: 0, sets: 0 });
  // An active session's sets that aren't done don't count.
  const notDone = sessionOf([entryOf('e1', 'Bench', [{ ...doneSet('a'), done: false }])]);
  assert.deepEqual(savableCounts(notDone, exOf), { exercises: 0, sets: 0 });
});

test('savedWorkoutName: the session\'s name, or "Workout"', () => {
  assert.equal(savedWorkoutName(sessionOf([], 'Upper A')), 'Upper A');
  assert.equal(savedWorkoutName(sessionOf([], '')), 'Workout');
  assert.equal(savedWorkoutName(sessionOf([], '  ')), 'Workout');
});

test('saveWorkoutTo: Solo workouts, made first when there are none', () => {
  const ids = fixedIds(100);
  const workout = createWorkout(fixedIds(), { name: 'Arms' });
  const { routines, routineId } = saveWorkoutTo(plan(), 'solo', workout, ids);
  assert.equal(routines.length, 3);
  assert.equal(soloRoutine(routines).id, routineId);
  assert.deepEqual(soloRoutine(routines).workouts, [workout]);
  // A second save goes into the same container, at its end.
  const second = createWorkout(fixedIds(50), { name: 'Core' });
  const again = saveWorkoutTo(routines, 'solo', second, ids);
  assert.equal(again.routines.length, 3);
  assert.deepEqual(soloRoutine(again.routines).workouts.map((w) => w.name), ['Arms', 'Core']);
});

test('saveWorkoutTo: a routine gets it at its end, and nothing else about it changes', () => {
  const before = plan();
  before[0] = { ...before[0], nextOverride: { workoutId: 'w2', at: '2026-12-09T12:00:00.000Z' } };
  const workout = createWorkout(fixedIds(), { name: 'Extra' });
  const { routines, routineId } = saveWorkoutTo(before, 'r1', workout, fixedIds(100));
  assert.equal(routineId, 'r1');
  const { workouts, ...rest } = routines[0];
  const { workouts: old, ...restBefore } = before[0];
  assert.deepEqual(rest, restBefore);
  assert.deepEqual(workouts, [...old, workout]);
  assert.deepEqual(routines[1], before[1]);
  assert.equal(soloRoutine(routines), null, 'no container made for a routine save');
});

test('saveWorkoutTo: the next workout doesn\'t change when the new one isn\'t next in line', () => {
  const routine = plan()[0];
  const sessions = [{ id: 'p', routineId: 'r1', workoutId: 'w1', name: 'A', startedAt: '2026-12-09T11:00:00.000Z', finishedAt: '2026-12-09T12:00:00.000Z', entries: [] }];
  const { routines } = saveWorkoutTo([routine], 'r1', createWorkout(fixedIds(), { name: 'D' }), fixedIds(100));
  assert.equal(todayRows([routine], sessions)[0].workouts[0].workout.id, 'w2');
  assert.equal(todayRows(routines, sessions)[0].workouts[0].workout.id, 'w2');
});

test('saveWorkoutTo: an unknown routine or a blank name adds nothing', () => {
  const before = plan();
  assert.deepEqual(saveWorkoutTo(before, 'nope', createWorkout(fixedIds(), { name: 'X' }), fixedIds(100)), { routines: before, routineId: null });
  assert.deepEqual(saveWorkoutTo(before, 'r1', createWorkout(fixedIds(), { name: ' ' }), fixedIds(100)), { routines: before, routineId: null });
  // A blank name doesn't leave an empty container behind either.
  assert.deepEqual(saveWorkoutTo(before, 'solo', createWorkout(fixedIds(), { name: '' }), fixedIds(100)), { routines: before, routineId: null });
});

test('a saved workout starts again with the session\'s exercises, supersets and start weights', () => {
  const session = sessionOf([
    entryOf('e1', 'Bench', [doneSet('a', { weight: 135, unit: 'lb', reps: 5 }), doneSet('b', { weight: 135, unit: 'lb', reps: 5 })], 'g-1'),
    entryOf('e2', 'Chin', [doneSet('c', { reps: 8 }), doneSet('d', { reps: 7 })], 'g-1'),
    entryOf('e3', 'Plank', [doneSet('e', { seconds: 45 })]),
  ]);
  const ids = fixedIds(200);
  const workout = workoutFromSession(session, { ids, exerciseOf: exOf, name: savedWorkoutName(session) });
  const { routines, routineId } = saveWorkoutTo([], 'solo', workout, ids);
  const started = startSession({
    ids, now: '2026-12-11T12:00:00.000Z', routine: findRoutine(routines, routineId), workout,
    exercises: EX, sessions: [session], settings: { units: 'lb' },
  });
  assert.deepEqual(started.entries.map((e) => e.exerciseId), ['Bench', 'Chin', 'Plank']);
  assert.equal(started.entries[0].group, started.entries[1].group);
  assert.notEqual(started.entries[0].group, null);
  assert.equal(started.entries[0].why, 'First time · your start weight');
  assert.deepEqual(started.entries[0].sets.map((x) => [x.weight, x.unit, x.reps]), [[135, 'lb', 5], [135, 'lb', 5]]);
  assert.equal(started.name, 'Workout');
});
