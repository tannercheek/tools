// Split — plan edits: routines, their workouts and the workouts' slots
// (SPEC §3 Plan, §9 Slot).
// Pure: no DOM, storage, clock or randomness. New ids come in through an
// `ids` helper (model.makeIds).
//
// Every function takes the routines list and returns a new one, never
// changing what it was given. When nothing would change (an unknown id, a
// blank name, a move past the end) it returns the same array, so callers
// can skip the save.

import {
  createSlot, isPerWeek, isEffortTarget, RULES, UNITS, REST_LIMITS, SET_TYPES, SET_TYPE_ON,
} from './model.js';
import { blocksOf } from './session.js';
import { TYPED_KINDS } from './set-types.js';
import { KIND_RULES, LOAD_RULES, DEFAULT_INCREMENT, repRange, effortTargetFor } from './targets.js';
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

// Add a routine (from model.createRoutine) at the end. Its name is cleaned;
// a blank name is refused.
export function addRoutine(routines, routine) {
  const name = cleanName(routine.name);
  if (!name) return routines;
  return [...routines, { ...routine, name }];
}

export function renameRoutine(routines, routineId, name) {
  return updateRoutine(routines, routineId, (r) => named(r, name));
}

export function setRoutineActive(routines, routineId, active) {
  return updateRoutine(routines, routineId, (r) => (r.active === active ? r : { ...r, active }));
}

// The rules the pickers offer, in order: every rule, Effort target last.
export const PICKER_RULES = RULES;

// The routine's progression rule (SPEC §5): one of model.RULES.
export function setRoutineRule(routines, routineId, rule) {
  if (!RULES.includes(rule)) throw new Error(`Unknown rule "${rule}"`);
  return updateRoutine(routines, routineId, (r) => (r.rule === rule ? r : { ...r, rule }));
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
  return updateRoutine(routines, routineId, (r) => ((r.perWeek ?? null) === perWeek ? r : { ...r, perWeek }));
}

// Skip / Make next (SPEC §3 Train, §9 nextOverride): make a workout the
// routine's next one, as of `now` (an ISO timestamp). It applies until a
// session in the routine finishes after `now`; nothing ever clears it. An
// unknown routine or workout changes nothing.
export function setNextWorkout(routines, routineId, workoutId, now) {
  if (!findWorkout(routines, routineId, workoutId)) return routines;
  return updateRoutine(routines, routineId, (r) => ({ ...r, nextOverride: { workoutId, at: now } }));
}

export function deleteRoutine(routines, routineId) {
  return findRoutine(routines, routineId) ? routines.filter((r) => r.id !== routineId) : routines;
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

// Copy a workout to just after itself, named "<name> copy". The copy and
// each of its slots get new ids, and each superset gets a new group id, so
// the copy shares nothing with the original but keeps its groupings.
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

export function deleteWorkout(routines, routineId, workoutId) {
  return updateWorkouts(routines, routineId, (ws) =>
    (ws.some((w) => w.id === workoutId) ? ws.filter((w) => w.id !== workoutId) : ws));
}

// Swap a workout with its neighbour: delta −1 moves it up, +1 down.
export function moveWorkout(routines, routineId, workoutId, delta) {
  return updateWorkouts(routines, routineId, (ws) => moveItem(ws, workoutId, delta));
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
// a kind and the rule the slot ends up using (targets.resolveRule).
//   'minutes'  edits `seconds` in whole minutes (cardio)
//   'repRange' edits repMin and repMax; it takes the place of Reps under
//              Double progression
//   'effortTarget' the RPE or RIR to aim for, under Effort target
//   'startReps' edits `reps` as the first time's reps; it takes the place
//              of Reps under Effort target, which has no rep target
//   'rule'     the slot's override, for kinds with a choice
//   'increment' for weighted slots under a rule that adds weight
//              (targets.LOAD_RULES), so never under Effort target
//   'rest'     seconds after a set; every kind has it
//   'setType'  setType and setTypeOn, for weighted and bodyweight slots
//              (set-types.TYPED_KINDS) under any rule (phase 9)
export function slotFields(kind, rule) {
  const k = kindOf({ kind });
  const effort = rule === 'effort' && (k === 'weighted' || k === 'bodyweight');
  const amount = {
    weighted: rule === 'double' ? 'repRange' : 'reps', bodyweight: 'reps', timed: 'seconds', cardio: 'minutes',
  }[k];
  return [
    'sets',
    effort && 'effortTarget',
    effort ? 'startReps' : amount,
    k !== 'cardio' && 'startWeight',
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

// Move a slot up (delta −1) or down (+1):
// - inside a superset, it swaps places with the next slot in that superset;
// - otherwise its whole block (the superset it leads or ends, or the slot
//   alone) swaps with the neighbouring block, so a lone slot hops over a
//   superset instead of landing inside it.
// Use ungroup to take a slot out of a superset.
export function moveSlotIn(slots, slotId, delta) {
  const i = slots.findIndex((s) => s.id === slotId);
  if (i === -1) return slots;
  const slot = slots[i];
  const neighbour = slots[i + delta];
  if (slot.group !== null && neighbour?.group === slot.group) {
    return slots.with(i, neighbour).with(i + delta, slot);
  }
  const blocks = blocksOf(slots);
  const b = blocks.findIndex((block) => block.includes(slot));
  const other = b + delta;
  if (other < 0 || other >= blocks.length) return slots;
  return blocks.with(b, blocks[other]).with(other, blocks[b]).flat();
}

export function canMoveSlot(slots, slotId, delta) {
  return moveSlotIn(slots, slotId, delta) !== slots;
}

export function moveSlot(routines, routineId, workoutId, slotId, delta) {
  return updateSlots(routines, routineId, workoutId, (ss) => moveSlotIn(ss, slotId, delta));
}

// Whether a slot can be supersetted with the one after it: there is one,
// and it isn't already in the same superset.
export function canSupersetWithNext(slots, slotId) {
  const i = slots.findIndex((s) => s.id === slotId);
  if (i === -1 || i === slots.length - 1) return false;
  return slots[i].group === null || slots[i].group !== slots[i + 1].group;
}

// Join a slot and the next one into one superset. Either may already be in
// one; both supersets merge, keeping the first group id there is (or a new
// one from ids.group()).
export function supersetWithNextIn(slots, slotId, ids) {
  if (!canSupersetWithNext(slots, slotId)) return slots;
  const i = slots.findIndex((s) => s.id === slotId);
  const blocks = blocksOf(slots);
  const b = blocks.findIndex((block) => block.includes(slots[i]));
  const group = slots[i].group ?? slots[i + 1].group ?? ids.group();
  const joining = new Set([...blocks[b], ...blocks[b + 1]]);
  return slots.map((s) => (joining.has(s) && s.group !== group ? { ...s, group } : s));
}

export function supersetWithNext(routines, routineId, workoutId, slotId, ids) {
  return updateSlots(routines, routineId, workoutId, (ss) => supersetWithNextIn(ss, slotId, ids));
}

// Ungroup the superset this slot is in: every slot in it stands alone again.
export function ungroupIn(slots, slotId) {
  const slot = slots.find((s) => s.id === slotId);
  if (!slot || slot.group === null) return slots;
  const block = blocksOf(slots).find((b) => b.includes(slot));
  return slots.map((s) => (block.includes(s) ? { ...s, group: null } : s));
}

export function ungroup(routines, routineId, workoutId, slotId) {
  return updateSlots(routines, routineId, workoutId, (ss) => ungroupIn(ss, slotId));
}

// A slot with new settings. changes may hold:
//   sets, reps, seconds, repMin, repMax: whole numbers within SLOT_LIMITS
//                            (reps' limits for the rep range); repMin
//                            can't end up above repMax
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
// Same slot when nothing changes. Throws on a value out of range.
export function withSettings(slot, changes) {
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

export function updateSlot(routines, routineId, workoutId, slotId, changes) {
  return updateSlots(routines, routineId, workoutId, (ss) => {
    const i = ss.findIndex((s) => s.id === slotId);
    if (i === -1) return ss;
    const next = withSettings(ss[i], changes);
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
// effort, "3 sets · RPE 8" (DESIGN §8): the scale's name comes first, so
// that part has `unitFirst`. Start reps and weight only pre-fill sets, so
// they aren't shown. `effortSetting` is settings.effort, for the default
// target when the slot has none (targets.effortTargetFor).
export function slotTarget(slot, exercise, units, rule = null, effortSetting = 'off') {
  const kind = kindOf(exercise);
  if (rule === 'effort' && (kind === 'weighted' || kind === 'bodyweight')) {
    const effort = effortTargetFor(slot, { effort: effortSetting });
    return [
      { num: `${slot.sets} ${slot.sets === 1 ? 'set' : 'sets'}` },
      { num: formatEffort(effort), unit: effort.scale.toUpperCase(), unitFirst: true },
    ];
  }
  const range = kind === 'weighted' && rule === 'double' ? repRange(slot) : null;
  let amount;
  if (range) amount = range.min === range.max ? range.min : `${range.min}–${range.max}`;
  else if (kind === 'weighted' || kind === 'bodyweight') amount = slot.reps;
  else amount = slot.seconds === undefined ? undefined : formatTime(slot.seconds);
  let first;
  if (amount === undefined || amount === null || amount === '') first = `${slot.sets} ${slot.sets === 1 ? 'set' : 'sets'}`;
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

function checkRange(key, value, { min, max }) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${key} must be ${min}–${max}, got ${value}`);
  }
}

// Clear the group on any slot that no longer has a partner beside it.
function dropLoneGroups(slots) {
  const lone = new Set(blocksOf(slots).filter((b) => b.length === 1 && b[0].group !== null).map((b) => b[0]));
  return lone.size === 0 ? slots : slots.map((s) => (lone.has(s) ? { ...s, group: null } : s));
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

function updateWorkouts(routines, routineId, fn) {
  return updateRoutine(routines, routineId, (r) => {
    const workouts = fn(r.workouts);
    return workouts === r.workouts ? r : { ...r, workouts };
  });
}
