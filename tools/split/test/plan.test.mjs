import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeIds, createRoutine, createWorkout, createSlot, RULES } from '../js/model.js';
import { countLabel } from '../js/ui/plan.js';
import { RULE_LABELS, RULE_LINES } from '../js/ui/rule-sheet.js';
import {
  cleanName, copyName, findRoutine, addRoutine, renameRoutine, setRoutineActive, setRoutineRule, deleteRoutine,
  workoutsPerWeek, perWeekChoice, setRoutinePerWeek, setNextWorkout, PICKER_RULES,
  findWorkout, addWorkout, renameWorkout, duplicateWorkout, deleteWorkout, moveWorkout,
  canMove, moveItem,
  SLOT_DEFAULTS, SLOT_LIMITS, slotFields, slotRuleChoices, slotSetType, fitRepRange, incrementChanges, restChanges, snapRest, formatRest, parseRest, slotFor, findSlot, addSlots, removeSlot,
  moveSlotIn, canMoveSlot, moveSlot, canSupersetWithNext, supersetWithNextIn, supersetWithNext,
  ungroupIn, ungroup, withSettings, updateSlot, supersetLabels, slotTarget,
} from '../js/plan.js';
import { KINDS } from '../js/model.js';
import { loadStore, localBackend } from '../js/store.js';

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
  assert.deepEqual(slotFields('weighted', 'effort'), ['sets', 'effortTarget', 'startReps', 'startWeight', 'rule', 'rest', 'setType']);
  assert.deepEqual(slotFields('bodyweight', 'effort'), ['sets', 'effortTarget', 'startReps', 'startWeight', 'rule', 'rest', 'setType']);
  // Timed and cardio never use it (targets.resolveRule), so nothing changes.
  assert.deepEqual(slotFields('timed', 'effort'), slotFields('timed', 'repeat'));
  assert.deepEqual(slotFields('cardio', 'effort'), slotFields('cardio', 'repeat'));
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
