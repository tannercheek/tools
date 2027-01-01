// Split — plan edits: routines, their workouts and the workouts' slots
// (SPEC §3 Plan, §9 Slot).
// Pure: no DOM, storage, clock or randomness. New ids come in through an
// `ids` helper (model.makeIds).
//
// Every function takes the routines list and returns a new one, never
// changing what it was given. When nothing would change (an unknown id, a
// blank name, a move past the end) it returns the same array, so callers
// can skip the save.

import { isEmoji } from './emoji.js';
import {
  createSlot, createWorkout, createSoloRoutine, isPerWeek, isEffortTarget, RULES, UNITS, REST_LIMITS, SET_TYPES, SET_TYPE_ON,
} from './model.js';
import {
  blocksOf, moveIn, canMoveIn, canSupersetWithNextIn, supersetWithNextIn, ungroupIn, dropLoneGroups,
} from './blocks.js';
import { TYPED_KINDS } from './set-types.js';
import {
  KIND_RULES, LOAD_RULES, DEFAULT_INCREMENT, repRange, effortTargetFor, effortRepRange, tracksWeight,
} from './targets.js';
import { displayWeight, formatWeight, formatTime, formatEffort, parseTime, INCREMENT_STEP } from './units.js';

// ── Names ───────────────────────────────────────────────────────────

// A name as saved: trimmed. Blank means "no name", which no edit accepts.
export function cleanName(name) {
  return String(name ?? '').trim();
}

// The name a duplicate gets.
export function copyName(name) {
  return `${cleanName(name)} copy`;
}

// ── Routines ────────────────────────────────────────────────────────

export function findRoutine(routines, routineId) {
  return routines.find((r) => r.id === routineId) ?? null;
}

// ── Solo workouts (SPEC §3 Plan, §9 solo; phase 15) ─────────────────
// One built-in routine (solo: true) holds the workouts outside any
// rotation. Its workouts are edited like any routine's (addWorkout,
// renameWorkout, …, slots), but the container itself can't be renamed,
// turned on, given a rule, workouts per week or a next workout, moved or
// deleted: those edits return the same array for it.

export const isSolo = (routine) => routine?.solo === true;

// The Solo workouts container, or null before the first solo workout.
export function soloRoutine(routines) {
  return routines.find(isSolo) ?? null;
}

// The routines with a Solo workouts container, added at the end when
// there's none yet (the first Add workout or Add cardio there makes it).
// Same array when there's one already.
export function ensureSolo(routines, ids) {
  return soloRoutine(routines) ? routines : [...routines, createSoloRoutine(ids)];
}

// The routines Plan lists, in Plan order: every one but the container.
export function planRoutines(routines) {
  return routines.filter((r) => !isSolo(r));
}

// The workouts a routine's card in Plan names (SPEC §3 Plan, phase 20), in
// Plan order, and how many more there are. All of them when they fit in
// CARD_LINES lines; otherwise the last line is for the count.
export const CARD_LINES = 4;

export function cardWorkouts(workouts) {
  if (workouts.length <= CARD_LINES) return { shown: workouts, more: 0 };
  const shown = workouts.slice(0, CARD_LINES - 1);
  return { shown, more: workouts.length - shown.length };
}

// Add a routine (from model.createRoutine) at the end. Its name is cleaned;
// a blank name is refused.
export function addRoutine(routines, routine) {
  const name = cleanName(routine.name);
  if (!name) return routines;
  return [...routines, { ...routine, name }];
}

export function renameRoutine(routines, routineId, name) {
  return updatePlanRoutine(routines, routineId, (r) => named(r, name));
}

export function setRoutineActive(routines, routineId, active) {
  return updatePlanRoutine(routines, routineId, (r) => (r.active === active ? r : { ...r, active }));
}

// The rules the pickers offer, in order: every rule, Effort target last.
export const PICKER_RULES = RULES;

// The routine's progression rule (SPEC §5): one of model.RULES.
export function setRoutineRule(routines, routineId, rule) {
  if (!RULES.includes(rule)) throw new Error(`Unknown rule "${rule}"`);
  return updatePlanRoutine(routines, routineId, (r) => (r.rule === rule ? r : { ...r, rule }));
}

// How often the routine is trained each week: its own number, else one of
// each workout (SPEC §9 perWeek), so it follows the workouts as they change.
export function workoutsPerWeek(routine) {
  return routine.perWeek ?? routine.workouts.length;
}

// The perWeek a chosen number saves as: the number of workouts is no
// override (null), so it keeps following them; anything else is the
// routine's own.
export function perWeekChoice(value, workoutCount) {
  return value === workoutCount ? null : value;
}

// The routine's own workouts per week, or null to follow its workouts.
export function setRoutinePerWeek(routines, routineId, perWeek) {
  if (!isPerWeek(perWeek)) throw new Error(`Not a number of workouts per week: "${perWeek}"`);
  return updatePlanRoutine(routines, routineId, (r) => ((r.perWeek ?? null) === perWeek ? r : { ...r, perWeek }));
}

// Skip / Make next (SPEC §3 Train, §9 nextOverride): make a workout the
// routine's next one, as of `now` (an ISO timestamp). It applies until a
// session in the routine finishes after `now`; nothing ever clears it. An
// unknown routine or workout changes nothing, and Solo workouts have no
// next workout.
export function setNextWorkout(routines, routineId, workoutId, now) {
  if (!findWorkout(routines, routineId, workoutId)) return routines;
  return updatePlanRoutine(routines, routineId, (r) => ({ ...r, nextOverride: { workoutId, at: now } }));
}

// Solo workouts stay when their last workout goes, so the container can't
// be deleted.
export function deleteRoutine(routines, routineId) {
  const routine = findRoutine(routines, routineId);
  return routine && !isSolo(routine) ? routines.filter((r) => r.id !== routineId) : routines;
}

// Routine order (SPEC §3 Plan, phase 15): swap a routine with its
// neighbour in Plan's list (planRoutines), delta −1 up, +1 down. Train
// follows this order. The container isn't in that list, so it never moves
// and a routine never swaps with it.
export function canMoveRoutine(routines, routineId, delta) {
  return canMove(planRoutines(routines), routineId, delta);
}

export function moveRoutine(routines, routineId, delta) {
  const shown = planRoutines(routines);
  if (!canMove(shown, routineId, delta)) return routines;
  const otherId = shown[shown.findIndex((r) => r.id === routineId) + delta].id;
  const i = routines.findIndex((r) => r.id === routineId);
  const j = routines.findIndex((r) => r.id === otherId);
  return routines.with(i, routines[j]).with(j, routines[i]);
}

// Drag to reorder (SPEC §3 Plan, phase 16): put Plan's routines in
// orderedIds' order. The container keeps its own place in the array, so
// only the slots Plan's routines fill are rewritten. orderedIds must be
// exactly Plan's routines' ids, once each; anything else (a missing,
// unknown or repeated id) returns the same array, as does the same order.
export function reorderRoutines(routines, orderedIds) {
  const shown = planRoutines(routines);
  const byId = new Map(shown.map((r) => [r.id, r]));
  if (orderedIds.length !== shown.length || new Set(orderedIds).size !== orderedIds.length) return routines;
  if (!orderedIds.every((id) => byId.has(id))) return routines;
  if (orderedIds.every((id, i) => shown[i].id === id)) return routines;
  let next = 0;
  return routines.map((r) => (isSolo(r) ? r : byId.get(orderedIds[next++])));
}

// ── Workouts ────────────────────────────────────────────────────────

export function findWorkout(routines, routineId, workoutId) {
  return findRoutine(routines, routineId)?.workouts.find((w) => w.id === workoutId) ?? null;
}

// Add a workout (from model.createWorkout) at the end of a routine.
export function addWorkout(routines, routineId, workout) {
  const name = cleanName(workout.name);
  if (!name) return routines;
  return updateWorkouts(routines, routineId, (ws) => [...ws, { ...workout, name }]);
}

export function renameWorkout(routines, routineId, workoutId, name) {
  return updateWorkouts(routines, routineId, (ws) => {
    const i = ws.findIndex((w) => w.id === workoutId);
    if (i === -1) return ws;
    const next = named(ws[i], name);
    return next === ws[i] ? ws : ws.with(i, next);
  });
}

// Set a workout's emoji (SPEC §9 emoji, phase 17), or clear it with null so
// the default shows again. Same array when nothing changes.
export function setWorkoutEmoji(routines, routineId, workoutId, emoji) {
  if (emoji !== null && !isEmoji(emoji)) throw new Error(`Not one emoji: "${emoji}"`);
  return updateWorkouts(routines, routineId, (ws) => {
    const i = ws.findIndex((w) => w.id === workoutId);
    if (i === -1 || (ws[i].emoji ?? null) === emoji) return ws;
    const { emoji: _, ...rest } = ws[i];
    return ws.with(i, emoji === null ? rest : { ...rest, emoji });
  });
}

// Copy a workout to just after itself, named "<name> copy". The copy and
// each of its slots get new ids, and each superset gets a new group id, so
// the copy shares nothing with the original but keeps its groupings. A
// chosen emoji is copied too.
export function duplicateWorkout(routines, routineId, workoutId, ids) {
  return updateWorkouts(routines, routineId, (ws) => {
    const i = ws.findIndex((w) => w.id === workoutId);
    if (i === -1) return ws;
    const original = ws[i];
    const id = ids.id();
    const groups = new Map();
    const slots = original.slots.map((slot) => {
      if (slot.group !== null && !groups.has(slot.group)) groups.set(slot.group, ids.group());
      return { ...slot, id: ids.id(), group: slot.group === null ? null : groups.get(slot.group) };
    });
    return ws.toSpliced(i + 1, 0, { ...original, id, name: copyName(original.name), slots });
  });
}

// Add cardio (SPEC §3 Plan, phase 15): a workout named after the activity,
// holding one cardio slot planned as one set of `seconds`. The rest of the
// slot is a new cardio slot's (slotFor, SLOT_DEFAULTS.cardio). A name
// already in `names` (case ignored) gets copyName until it's free, so a
// second Run is "Run copy". Add it with addWorkout.
//   exercise: a cardio exercise
//   seconds:  whole minutes, within SLOT_LIMITS.minutes
//   names:    the names of the workouts it joins
export function cardioWorkout(ids, { exercise, seconds, names = [] }) {
  if (exercise?.kind !== 'cardio') throw new Error('Add cardio needs a cardio exercise');
  checkCardioSeconds(seconds);
  const taken = new Set(names.map((n) => cleanName(n).toLowerCase()));
  let name = cleanName(exercise.name);
  while (taken.has(name.toLowerCase())) name = copyName(name);
  const slot = { ...slotFor(ids, exercise), sets: 1, seconds };
  return createWorkout(ids, { name, slots: [slot] });
}

// ── Save as workout (SPEC §3 Plan, phase 15) ────────────────────────

// The entries a session's new workout is made from, in session order: each
// with a done set whose exercise is known. Skipped entries (no done sets)
// and unknown exercises are left out.
//   exerciseOf(id): the exercise, or undefined when it isn't known
function savableEntries(session, exerciseOf) {
  return session.entries.filter((e) => !e.skipped && e.sets.some((s) => s.done) && exerciseOf(e.exerciseId));
}

// Whether a session can be saved as a workout (a done set of a known
// exercise), and what would be saved: { exercises, sets } for the sheet's
// "6 exercises · 18 sets". Sets are each slot's planned count (doneSlotSets).
export function savableCounts(session, exerciseOf) {
  const entries = savableEntries(session, exerciseOf);
  return { exercises: entries.length, sets: entries.reduce((n, e) => n + doneSlotSets(e), 0) };
}

// The name the sheet starts with: the session's, or "Workout" for an
// unnamed empty workout (DESIGN §8 Plan [15]).
export function savedWorkoutName(session) {
  return cleanName(session.name) || 'Workout';
}

// A new workout from a session (SPEC §3 Plan, Save as workout). Each entry
// with a done set, in session order, becomes a slot through slotFor:
//   sets:     its done count
//   reps:     the first done set's (weighted and bodyweight)
//   seconds:  the first done set's (timed; cardio in whole minutes)
//   startWeight + startUnit: the first done set's weight and unit, when it
//             has one above 0 (never on cardio)
// Each value is kept within what Exercise settings accepts (SLOT_LIMITS),
// so the slot can be edited and saved there; a missing value keeps the
// kind's default. Supersets keep their entries together, with new group
// ids; a superset left with one slot stops being one. No rule, rest,
// effort target or set type: a drop set or myo-reps is planned as Normal.
// Add it with addWorkout (or saveWorkoutTo).
//   exerciseOf(id): the exercise, or undefined when it isn't known
export function workoutFromSession(session, { ids, exerciseOf, name }) {
  const groups = new Map();
  const slots = savableEntries(session, exerciseOf).map((entry) => {
    const exercise = exerciseOf(entry.exerciseId);
    const kind = kindOf(exercise);
    const first = entry.sets.find((s) => s.done);
    const slot = { ...slotFor(ids, exercise), sets: doneSlotSets(entry) };
    if (kind === 'weighted' || kind === 'bodyweight') {
      const reps = fit(first.reps, SLOT_LIMITS.reps);
      if (reps !== null) slot.reps = reps;
    } else if (kind === 'timed') {
      const seconds = fit(first.seconds, SLOT_LIMITS.seconds);
      if (seconds !== null) slot.seconds = seconds;
    } else {
      const minutes = fit(first.seconds === null ? null : first.seconds / 60, SLOT_LIMITS.minutes);
      if (minutes !== null) slot.seconds = minutes * 60;
    }
    const weight = kind === 'cardio' ? null : fit(first.weight, SLOT_LIMITS.startWeight, { whole: false });
    if (weight !== null && weight > 0 && UNITS.includes(first.unit)) {
      slot.startWeight = weight;
      slot.startUnit = first.unit;
    }
    if (entry.group !== null && entry.group !== undefined) {
      if (!groups.has(entry.group)) groups.set(entry.group, ids.group());
      slot.group = groups.get(entry.group);
    }
    return slot;
  });
  return createWorkout(ids, { name: cleanName(name), slots: dropLoneGroups(slots) });
}

// Add a saved workout at the end of its place: 'solo' for Solo workouts
// (made first if there's none, ensureSolo), or a routine's id. Nothing
// else about the routine changes. → { routines, routineId }, the routines
// the same array when nothing was added (an unknown routine or a blank
// name).
export function saveWorkoutTo(routines, to, workout, ids) {
  const base = to === 'solo' ? ensureSolo(routines, ids) : routines;
  const routineId = to === 'solo' ? soloRoutine(base).id : to;
  const next = addWorkout(base, routineId, workout);
  return next === base ? { routines, routineId: null } : { routines: next, routineId };
}

// An entry's done sets as a slot's count, within SLOT_LIMITS.sets.
function doneSlotSets(entry) {
  return Math.min(entry.sets.filter((s) => s.done).length, SLOT_LIMITS.sets.max);
}

// A logged value kept within a field's limits: rounded to a whole number
// unless `whole` is false, then clamped. null when there's no number.
function fit(value, { min, max }, { whole = true } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, whole ? Math.round(value) : value));
}

export function deleteWorkout(routines, routineId, workoutId) {
  return updateWorkouts(routines, routineId, (ws) =>
    (ws.some((w) => w.id === workoutId) ? ws.filter((w) => w.id !== workoutId) : ws));
}

// Swap a workout with its neighbour: delta −1 moves it up, +1 down.
export function moveWorkout(routines, routineId, workoutId, delta) {
  return updateWorkouts(routines, routineId, (ws) => moveItem(ws, workoutId, delta));
}

// Drag to reorder (SPEC §3 Plan, phase 16): put a routine's workouts in
// orderedIds' order, in a routine or in Solo workouts. orderedIds must be
// exactly that routine's workouts' ids, once each; anything else (a
// missing, unknown or repeated id, an unknown routine), or the same order,
// returns the same array. Nothing the rotation reads changes: the next
// workout follows the new order after the last one finished, and a chosen
// next workout (nextOverride) stays chosen.
export function reorderWorkouts(routines, routineId, orderedIds) {
  return updateWorkouts(routines, routineId, (ws) => reorderById(ws, orderedIds));
}

// The list in orderedIds' order, or the same list when orderedIds isn't
// exactly its ids, once each, or is already its order.
function reorderById(list, orderedIds) {
  const byId = new Map(list.map((x) => [x.id, x]));
  if (orderedIds.length !== list.length || new Set(orderedIds).size !== orderedIds.length) return list;
  if (!orderedIds.every((id) => byId.has(id))) return list;
  if (orderedIds.every((id, i) => list[i].id === id)) return list;
  return orderedIds.map((id) => byId.get(id));
}

// Whether moveItem would move it (Move up / Move down are disabled at the ends).
export function canMove(list, id, delta) {
  const i = list.findIndex((x) => x.id === id);
  return i !== -1 && i + delta >= 0 && i + delta < list.length;
}

// Swap the item with this id and its neighbour (delta ±1). Same array when
// it can't move.
export function moveItem(list, id, delta) {
  if (!canMove(list, id, delta)) return list;
  const i = list.findIndex((x) => x.id === id);
  return list.with(i, list[i + delta]).with(i + delta, list[i]);
}

// ── Slots ───────────────────────────────────────────────────────────
// A superset is adjacent slots sharing a group id (SPEC §9). The edits
// below never split a superset or leave a group on a lone slot.

// A new slot's plan by exercise kind. Cardio's time is stored in seconds,
// like a timed hold; the settings sheet shows it in minutes.
export const SLOT_DEFAULTS = Object.freeze({
  weighted: Object.freeze({ sets: 3, reps: 5 }),
  bodyweight: Object.freeze({ sets: 3, reps: 8 }),
  timed: Object.freeze({ sets: 3, seconds: 45 }),
  cardio: Object.freeze({ sets: 1, seconds: 1200 }),
});

// The rules a slot can override to, by kind (SPEC §5): what the kind
// allows (targets.KIND_RULES) and the pickers offer. Bodyweight gets only
// Effort target: Add reps is never a setting, it's what "Same as routine"
// means unless the routine uses Effort target.
export function slotRuleChoices(kind) {
  return (KIND_RULES[kind] ?? KIND_RULES.weighted).filter((rule) => PICKER_RULES.includes(rule));
}

// The settings sheet's fields, in order (DESIGN §8 Exercise settings), for
// a kind and the rule the slot ends up using (targets.resolveRule). `slot`
// is the slot as edited so far, for the two options under Effort target.
//   'minutes'  edits `seconds` in whole minutes (cardio)
//   'repRange' edits repMin and repMax; it takes the place of Reps under
//              Double progression, and of Start reps with a rep target
//   'effortTarget' the RPE or RIR to aim for, under Effort target
//   'repTarget' whether the slot has a rep range to aim for, under Effort
//              target (repTargetChanges; phase 19)
//   'startReps' edits `reps` as the first time's reps; it takes the place
//              of Reps under Effort target without a rep target
//   'trackWeight' edits noWeight, for weighted slots under Effort target
//              (phase 19). Off hides 'startWeight'
//   'rule'     the slot's override, for kinds with a choice
//   'increment' for weighted slots under a rule that adds weight
//              (targets.LOAD_RULES), so never under Effort target
//   'rest'     seconds after a set; every kind has it
//   'setType'  setType and setTypeOn, for weighted and bodyweight slots
//              (set-types.TYPED_KINDS) under any rule (phase 9)
export function slotFields(kind, rule, slot = null) {
  const k = kindOf({ kind });
  const effort = rule === 'effort' && (k === 'weighted' || k === 'bodyweight');
  const amount = {
    weighted: rule === 'double' ? 'repRange' : 'reps', bodyweight: 'reps', timed: 'seconds', cardio: 'minutes',
  }[k];
  return [
    'sets',
    effort && 'effortTarget',
    effort && 'repTarget',
    effort ? (effortRepRange(slot) ? 'repRange' : 'startReps') : amount,
    effort && k === 'weighted' && 'trackWeight',
    k !== 'cardio' && tracksWeight({ slot, rule, exercise: { kind: k } }) && 'startWeight',
    slotRuleChoices(k).length > 0 && 'rule',
    k === 'weighted' && LOAD_RULES.includes(rule) && 'increment',
    'rest',
    TYPED_KINDS.includes(k) && 'setType',
  ].filter(Boolean);
}

// The set type a slot's sets start as: 'drop', 'myo', or null for Normal.
// Timed and cardio slots are always Normal, whatever the slot holds, as in
// session.startSession. The workout editor tags its rows with it.
export function slotSetType(slot, exercise) {
  return TYPED_KINDS.includes(kindOf(exercise)) ? slot?.setType ?? null : null;
}

// What each field accepts; the steppers use the same numbers.
export const SLOT_LIMITS = Object.freeze({
  sets: Object.freeze({ min: 1, max: 20, step: 1 }),
  reps: Object.freeze({ min: 1, max: 100, step: 1 }),
  seconds: Object.freeze({ min: 5, max: 3600, step: 5 }),
  minutes: Object.freeze({ min: 1, max: 600, step: 1 }),
  startWeight: Object.freeze({ min: 0, max: 2000 }),
  increment: Object.freeze({ max: 100 }),   // min: one INCREMENT_STEP in the unit
  rest: REST_LIMITS,
});

const kindOf = (exercise) => (Object.hasOwn(SLOT_DEFAULTS, exercise?.kind) ? exercise.kind : 'weighted');

// A new slot for an exercise, with its kind's defaults.
export function slotFor(ids, exercise) {
  return createSlot(ids, { exerciseId: exercise.id, ...SLOT_DEFAULTS[kindOf(exercise)] });
}

export function findSlot(routines, routineId, workoutId, slotId) {
  return findWorkout(routines, routineId, workoutId)?.slots.find((s) => s.id === slotId) ?? null;
}

// Add slots (from slotFor) at the end of a workout, in the order given.
export function addSlots(routines, routineId, workoutId, slots) {
  if (slots.length === 0) return routines;
  return updateSlots(routines, routineId, workoutId, (ss) => [...ss, ...slots]);
}

// Remove a slot. A superset left with one slot stops being one.
export function removeSlot(routines, routineId, workoutId, slotId) {
  return updateSlots(routines, routineId, workoutId, (ss) =>
    (ss.some((s) => s.id === slotId) ? dropLoneGroups(ss.filter((s) => s.id !== slotId)) : ss));
}

// Move a slot up (delta −1) or down (+1), by blocks.moveIn: inside a
// superset it swaps with its neighbour there; otherwise its whole block
// swaps with the next block, so a lone slot hops over a superset instead
// of landing inside it. Use ungroup to take a slot out of a superset.
export { moveIn as moveSlotIn, canMoveIn as canMoveSlot };

export function moveSlot(routines, routineId, workoutId, slotId, delta) {
  return updateSlots(routines, routineId, workoutId, (ss) => moveIn(ss, slotId, delta));
}

// Whether a slot can be supersetted with the one after it, and joining
// them (either may already be in a superset; both merge, keeping the first
// group id there is, or a new one from ids.group()). See blocks.js.
export { supersetWithNextIn, canSupersetWithNextIn as canSupersetWithNext };

export function supersetWithNext(routines, routineId, workoutId, slotId, ids) {
  return updateSlots(routines, routineId, workoutId, (ss) => supersetWithNextIn(ss, slotId, ids));
}

// Ungroup the superset this slot is in: every slot in it stands alone again.
export { ungroupIn };

export function ungroup(routines, routineId, workoutId, slotId) {
  return updateSlots(routines, routineId, workoutId, (ss) => ungroupIn(ss, slotId));
}

// A slot with new settings. changes may hold:
//   sets, reps, seconds, repMin, repMax: whole numbers within SLOT_LIMITS
//                            (reps' limits for the rep range); repMin
//                            can't end up above repMax. null for both
//                            clears the range
//   startWeight + startUnit: a weight and its unit; startWeight null or 0
//                            clears both (no start weight)
//   increment + incrementUnit: the jump after a hit and its unit, at least
//                            one INCREMENT_STEP; increment null clears both
//                            (the region's default)
//   rule:                    an override from model.RULES, or null for the
//                            routine's rule
//   rest:                    seconds, a whole step of SLOT_LIMITS.rest; 0
//                            for Off; null for the Settings default
//   effortTarget:            { scale, value }, a valid effort, or null to
//                            clear it (the Effort target rule's default)
//   setType:                 'drop' or 'myo', or null for Normal, which
//                            clears setTypeOn too (phase 9)
//   setTypeOn:               'last' or 'all'; only with a set type, and
//                            'last' when a set type is chosen without one
//   noWeight:                true to stop tracking weight, or false to track
//                            it again, which removes the key (phase 19). The
//                            start weight stays either way
// kind: the slot's exercise kind. A cardio slot's seconds are whole minutes
// within SLOT_LIMITS.minutes (checkCardioSeconds), since its stepper is in
// minutes; any other kind, or none given, uses SLOT_LIMITS.seconds.
// Same slot when nothing changes. Throws on a value out of range.
export function withSettings(slot, changes, { kind } = {}) {
  const next = { ...slot };
  for (const [key, value] of Object.entries(changes)) {
    if (key === 'startUnit' || key === 'incrementUnit') continue;
    if (key === 'startWeight') {
      if (value === null || value === 0) {
        delete next.startWeight;
        delete next.startUnit;
      } else {
        checkRange(key, value, SLOT_LIMITS.startWeight);
        if (!UNITS.includes(changes.startUnit)) throw new Error(`A start weight needs a unit, got "${changes.startUnit}"`);
        next.startWeight = value;
        next.startUnit = changes.startUnit;
      }
    } else if (key === 'increment') {
      if (value === null) {
        next.increment = null;
        delete next.incrementUnit;
      } else {
        const unit = changes.incrementUnit;
        if (!UNITS.includes(unit)) throw new Error(`An increment needs a unit, got "${unit}"`);
        checkRange(key, value, { min: INCREMENT_STEP[unit], max: SLOT_LIMITS.increment.max });
        next.increment = value;
        next.incrementUnit = unit;
      }
    } else if (key === 'rest') {
      if (value !== null) {
        const { min, max, step } = SLOT_LIMITS.rest;
        if (!Number.isInteger(value) || value % step !== 0) throw new Error(`rest must be whole ${step} s steps, got ${value}`);
        checkRange(key, value, { min, max });
      }
      next.rest = value;
    } else if (key === 'rule') {
      if (value !== null && !RULES.includes(value)) throw new Error(`Unknown rule "${value}"`);
      next.rule = value;
    } else if (key === 'effortTarget') {
      if (value === null) {
        delete next.effortTarget;
      } else {
        if (!isEffortTarget(value)) throw new Error(`Not a valid effort target: ${JSON.stringify(value)}`);
        const { scale, value: amount } = value;
        // An equal target keeps the slot's own object, so nothing changes.
        const same = slot.effortTarget?.scale === scale && slot.effortTarget.value === amount;
        next.effortTarget = same ? slot.effortTarget : { scale, value: amount };
      }
    } else if (key === 'setType') {
      if (value === null) {
        delete next.setType;
        delete next.setTypeOn;
      } else {
        if (!SET_TYPES.includes(value)) throw new Error(`Unknown set type "${value}"`);
        next.setType = value;
      }
    } else if (key === 'setTypeOn') {
      if (!SET_TYPE_ON.includes(value)) throw new Error(`Unknown setTypeOn "${value}"`);
      next.setTypeOn = value;
    } else if (key === 'noWeight') {
      if (typeof value !== 'boolean') throw new Error(`noWeight must be true or false, got ${value}`);
      if (value) next.noWeight = true;
      else delete next.noWeight;
    } else if ((key === 'repMin' || key === 'repMax') && value === null) {
      if (changes.repMin !== null || changes.repMax !== null) throw new Error('A rep range is cleared whole: repMin and repMax together');
      delete next[key];
    } else if (key === 'seconds' && kind === 'cardio') {
      checkCardioSeconds(value);
      next.seconds = value;
    } else if (key === 'sets' || key === 'reps' || key === 'seconds' || key === 'repMin' || key === 'repMax') {
      if (!Number.isInteger(value)) throw new Error(`${key} must be a whole number, got ${value}`);
      checkRange(key, value, SLOT_LIMITS[key] ?? SLOT_LIMITS.reps);
      next[key] = value;
    } else {
      throw new Error(`Can't set "${key}" on a slot`);
    }
  }
  if (next.setType === undefined && next.setTypeOn !== undefined) {
    if ('setTypeOn' in changes) throw new Error('setTypeOn only goes with a set type');
    delete next.setTypeOn;
  }
  if (next.setType !== undefined && next.setTypeOn === undefined) next.setTypeOn = 'last';
  if (typeof next.repMin === 'number' && typeof next.repMax === 'number' && next.repMin > next.repMax) {
    throw new Error(`The rep range's bottom (${next.repMin}) is above its top (${next.repMax})`);
  }
  const same = Object.keys(next).length === Object.keys(slot).length
    && Object.keys(next).every((k) => next[k] === slot[k]);
  return same ? slot : next;
}

// A rep range kept in order after one end moved: the other end follows.
// moved: 'min' | 'max'. → { min, max }
export function fitRepRange({ min, max }, moved) {
  if (min <= max) return { min, max };
  return moved === 'min' ? { min, max: min } : { min: max, max };
}

// The changes the Rep target switch makes (withSettings; phase 19). On: a
// range with both ends at the slot's start reps (its kind's default reps if
// it has none). Off: no range.
export function repTargetChanges(slot, on, exercise) {
  if (!on) return { repMin: null, repMax: null };
  const reps = slot.reps ?? SLOT_DEFAULTS[kindOf(exercise)].reps;
  return { repMin: reps, repMax: reps };
}

// The changes an Increment value makes (withSettings): the region's
// default in `units` is no override, so it clears it; anything else is
// saved in `units`.
export function incrementChanges(value, exercise, units) {
  const fallback = DEFAULT_INCREMENT[exercise?.region === 'lower' ? 'lower' : 'upper'][units];
  if (Math.abs(value - fallback) < 1e-9) return { increment: null };
  return { increment: value, incrementUnit: units };
}

// A typed rest (seconds) on the 15 s grid: the nearest step, kept within
// SLOT_LIMITS.rest (DESIGN §8: Rest in 15 s steps). Only 0 is Off: 1–14 s
// becomes the shortest rest, one step. Also the Settings default's grid.
// null stays null.
export function snapRest(seconds) {
  if (seconds === null || !Number.isFinite(seconds)) return null;
  const { min, max, step } = SLOT_LIMITS.rest;
  if (seconds <= min) return min;
  return Math.min(max, Math.max(step, Math.round(seconds / step) * step));
}

// A rest as the steppers and the Default chip show it: "Off" for 0, else
// the time.
export function formatRest(seconds) {
  return seconds === 0 ? 'Off' : formatTime(seconds);
}

// A typed rest → seconds on the grid (snapRest), or null if it isn't one.
// Reads back what formatRest writes, "Off" included, since editing starts
// from the text shown.
export function parseRest(text) {
  if (/^\s*off\s*$/i.test(text ?? '')) return 0;
  return snapRest(parseTime(text));
}

// The changes a Rest value makes (withSettings): the Settings default is
// no override, so it clears it (and the slot follows the default if that
// changes later); anything else is the slot's own.
export function restChanges(value, defaultRest) {
  return { rest: value === defaultRest ? null : value };
}

// options: { kind } as for withSettings.
export function updateSlot(routines, routineId, workoutId, slotId, changes, options = {}) {
  return updateSlots(routines, routineId, workoutId, (ss) => {
    const i = ss.findIndex((s) => s.id === slotId);
    if (i === -1) return ss;
    const next = withSettings(ss[i], changes, options);
    return next === ss[i] ? ss : ss.with(i, next);
  });
}

// Superset badges by slot id: A1, A2 for the first superset, B1, B2 for the
// next, and so on in workout order (DESIGN §7.12). Lone slots get none.
export function supersetLabels(slots) {
  const labels = new Map();
  let letter = 0;
  for (const block of blocksOf(slots)) {
    if (block.length < 2) continue;
    const prefix = String.fromCharCode(65 + (letter % 26)).repeat(Math.floor(letter / 26) + 1);
    block.forEach((s, i) => labels.set(s.id, `${prefix}${i + 1}`));
    letter += 1;
  }
  return labels;
}

// A slot's plan as the workout editor shows it, e.g. "3 × 5 · 95 lb":
// parts to join with " · ", each a mono value and an optional unit
// (DESIGN §4.3: units are never mono). The start weight shows in `units`.
// `rule` is the rule the slot uses (targets.resolveRule); under Double
// progression the reps are its rep range.
//   weighted    3 × 5 · 95 lb   (Double: 3 × 8–12 · 95 lb)
//   bodyweight  3 × 8 · +10 lb
//   timed       3 × 0:45 · +25 lb
//   cardio      20:00   (2 × 20:00 for more than one set)
// Under Effort target (weighted and bodyweight) it's the sets and the
// effort, "3 sets · RPE 8" (DESIGN §8), or "3 × 15–20 · RPE 8" with a rep
// range (phase 19): the scale's name comes first, so that part has
// `unitFirst`. Start reps and weight only pre-fill sets, so
// they aren't shown. `effortSetting` is settings.effort, for the default
// target when the slot has none (targets.effortTargetFor).
export function slotTarget(slot, exercise, units, rule = null, effortSetting = 'off') {
  const kind = kindOf(exercise);
  if (rule === 'effort' && (kind === 'weighted' || kind === 'bodyweight')) {
    const effort = effortTargetFor(slot, { effort: effortSetting });
    const aim = effortRepRange(slot);
    return [
      { num: aim ? `${slot.sets} × ${rangeText(aim)}` : setsText(slot.sets) },
      { num: formatEffort(effort), unit: effort.scale.toUpperCase(), unitFirst: true },
    ];
  }
  const range = kind === 'weighted' && rule === 'double' ? repRange(slot) : null;
  let amount;
  if (range) amount = rangeText(range);
  else if (kind === 'weighted' || kind === 'bodyweight') amount = slot.reps;
  else amount = slot.seconds === undefined ? undefined : formatTime(slot.seconds);
  let first;
  if (amount === undefined || amount === null || amount === '') first = setsText(slot.sets);
  else if (kind === 'cardio' && slot.sets === 1) first = String(amount);
  else first = `${slot.sets} × ${amount}`;
  const parts = [{ num: first }];
  const weight = kind === 'cardio' ? null : displayWeight(slot.startWeight, slot.startUnit, units);
  if (weight !== null) {
    parts.push({ num: `${kind === 'weighted' ? '' : '+'}${formatWeight(weight, units)}`, unit: units });
  }
  return parts;
}

// ── Helpers ─────────────────────────────────────────────────────────

const setsText = (n) => `${n} ${n === 1 ? 'set' : 'sets'}`;

// A rep range as text: "8–12", or "5" when both ends are the same.
const rangeText = ({ min, max }) => (min === max ? String(min) : `${min}–${max}`);

// A cardio slot's time: whole minutes within SLOT_LIMITS.minutes, in
// seconds (Add cardio and Exercise settings both edit it in minutes).
function checkCardioSeconds(seconds) {
  const { min, max } = SLOT_LIMITS.minutes;
  if (!Number.isInteger(seconds) || seconds % 60 !== 0 || seconds < min * 60 || seconds > max * 60) {
    throw new Error(`A cardio time must be whole minutes, ${min}–${max}, got ${seconds} s`);
  }
}

function checkRange(key, value, { min, max }) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${key} must be ${min}–${max}, got ${value}`);
  }
}

function updateSlots(routines, routineId, workoutId, fn) {
  return updateWorkouts(routines, routineId, (ws) => {
    const i = ws.findIndex((w) => w.id === workoutId);
    if (i === -1) return ws;
    const slots = fn(ws[i].slots);
    return slots === ws[i].slots ? ws : ws.with(i, { ...ws[i], slots });
  });
}

function named(item, name) {
  const clean = cleanName(name);
  return !clean || clean === item.name ? item : { ...item, name: clean };
}

function updateRoutine(routines, routineId, fn) {
  const i = routines.findIndex((r) => r.id === routineId);
  if (i === -1) return routines;
  const next = fn(routines[i]);
  return next === routines[i] ? routines : routines.with(i, next);
}

// updateRoutine for a routine's own settings, which the Solo workouts
// container doesn't have: same array for it.
function updatePlanRoutine(routines, routineId, fn) {
  return isSolo(findRoutine(routines, routineId)) ? routines : updateRoutine(routines, routineId, fn);
}

function updateWorkouts(routines, routineId, fn) {
  return updateRoutine(routines, routineId, (r) => {
    const workouts = fn(r.workouts);
    return workouts === r.workouts ? r : { ...r, workouts };
  });
}
