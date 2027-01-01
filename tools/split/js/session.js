// Split — session rules: start, log, superset order, finish (SPEC §3–4).
// Pure: no DOM, storage, clock or randomness. Every function returns a new
// session and leaves the one passed in untouched. Ids come from an `ids`
// helper (model.makeIds) and times are ISO timestamps passed in as `now`.
//
// `exercises` is a Map of exercise id → exercise (library + custom).
// `sessions` is the flat list of logged sessions, for targets.

import { createSession, createEntry, createSet, isValidEffort, isRepRange, EFFORT_VALUES, UNITS } from './model.js';
import { historyFor, nextTarget, resolveRule, setResult, tracksWeight } from './targets.js';
import {
  TYPED_KINDS, startingParts, lastOfType, withType, addPart, editPart, removePart, followMainWeight, hasBlankDrop,
} from './set-types.js';

// The screens read these with the session's own effort functions below.
export { isValidEffort, EFFORT_VALUES } from './model.js';
export { formatEffort } from './units.js';
import { distanceUnit, distanceForSpeed } from './units.js';
import { localDate } from './retention.js';
import {
  blocksOf, moveIn, canMoveIn, canSupersetWithNextIn, supersetWithNextIn, ungroupIn, dropLoneGroups,
} from './blocks.js';

// The screens and timers read blocks through the session.
export { blocksOf } from './blocks.js';

// ── Start ───────────────────────────────────────────────────────────

// A session from a planned workout: one entry per slot, each set pre-filled
// with its target (and a snapshot of that target). Under Effort target the
// pre-filled weight and reps aren't part of the target. Each slot's rule is the
// slot's override, else the routine's, kept to what its kind allows
// (targets.resolveRule). Each entry keeps its slot's set count as `planned`,
// so changing the plan later doesn't change whether it was a hit (SPEC §4).
// For the same reason it keeps `noWeight` when the exercise doesn't track
// weight (targets.tracksWeight), so a logged session always reads the same.
// A slot with a set type (phase 9) types its last set or all of them, each
// starting from the last set of that type in the history its target uses.
export function startSession({ ids, now, routine, workout, exercises, sessions, settings }) {
  const entries = workout.slots.map((slot) => buildEntry(ids, {
    exercise: exerciseOf(exercises, slot.exerciseId),
    slot, routine, routineId: routine.id, sessions, settings,
  }));
  return createSession(ids, {
    name: workout.name, routineId: routine.id, workoutId: workout.id, startedAt: now, entries,
  });
}

// Train's sub line for a workout whose only exercise is cardio (DESIGN §8
// Train [11]): that exercise and the target Start would fill in, read from
// its first set. Null for any other workout, or when the exercise isn't
// known (so it can't be told apart from a lift).
//   → { exercise, seconds, distance, distanceUnit }; seconds and distance
//     are null when the target has none. distanceUnit follows settings.units.
export function cardioTarget({ routine, workout, exercises, sessions, settings }) {
  if (workout.slots.length !== 1) return null;
  const [slot] = workout.slots;
  const exercise = exercises.get(slot.exerciseId);
  if (exercise?.kind !== 'cardio') return null;
  const [first] = targetFor({ exercise, slot, routine, routineId: routine.id, sessions, settings }).sets;
  return {
    exercise,
    seconds: first?.seconds ?? null,
    distance: first?.distance ?? null,
    distanceUnit: distanceUnit(settings.units),
  };
}

// An empty session for an ad-hoc day. The name is the caller's to choose.
export function startEmptySession({ ids, now, name = '' }) {
  return createSession(ids, { name, startedAt: now });
}

// ── Cardio logged afterwards (phase 11) ─────────────────────────────

// Whether Train's ⋯ offers Log as done for a workout (SPEC §3 Train): its
// only exercise is a known cardio one, planned as one set. One logged set
// against more planned ones would count as a miss every time.
export function canLogAsDone({ workout, exercises }) {
  const [slot, ...rest] = workout.slots;
  return slot !== undefined && rest.length === 0 && slot.sets === 1
    && exercises.get(slot.exerciseId)?.kind === 'cardio';
}

// The Log cardio sheet's activities (DESIGN §8 Train [11]): every cardio
// exercise except hidden custom ones. The most recently logged come first,
// by the start of the newest finished session with a done set of it, then
// the rest by name.
//   exercises: Map of exercise id → exercise (library + custom)
export function cardioActivities({ exercises, sessions }) {
  const lastLogged = new Map();
  for (const session of sessions) {
    if (!session.finishedAt) continue;
    const t = Date.parse(session.startedAt);
    for (const entry of session.entries) {
      if (entry.sets.some((s) => s.done) && !(lastLogged.get(entry.exerciseId) >= t)) lastLogged.set(entry.exerciseId, t);
    }
  }
  const last = (e) => lastLogged.get(e.id) ?? -Infinity;
  return [...exercises.values()]
    .filter((e) => e.kind === 'cardio' && !e.hidden)
    .sort((a, b) => (last(b) === last(a) ? a.name.localeCompare(b.name) : last(b) - last(a)));
}

// The local day before a 'YYYY-MM-DD' day: the sheet's Yesterday.
export function previousDay(date) {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d - 1).toISOString());
}

// A finished cardio session for cardio done away from the app (SPEC §3
// Train, Log cardio / Log as done). It never starts or touches a session in
// progress: the caller saves it through the store's finish path.
//
// - date:    the chosen local day, 'YYYY-MM-DD'; never after `now`'s day
// - seconds: the time, a whole number of seconds above 0
// - distance or speed (per hour), or neither: both in the distance unit
//   that goes with settings.units (mi with lb, km with kg). Speed is turned
//   into the distance it covers, as the session's Value sheet does.
// - routine + workout: Log as done. The entry is built as Start builds it
//   (target snapshot, why line, `planned`), so the rotation moves on and
//   progression judges it. Without them, it's like an empty session with
//   this exercise added, named after the exercise.
//
// startedAt is the chosen day at now's clock time minus the time, but never
// before that day's local midnight, so it always lands on the chosen day.
// finishedAt is startedAt plus the time. One entry with one done set.
export function logCardio({
  ids, now, date, seconds, distance = null, speed = null,
  exercise, settings, routine = null, workout = null, sessions = [],
}) {
  if (exercise?.kind !== 'cardio') throw new Error('Log cardio needs a cardio exercise');
  if (!Number.isInteger(seconds) || seconds <= 0) throw new Error('Log cardio needs a time above 0 seconds');
  if (distance !== null && speed !== null) throw new Error('Log cardio takes a distance or a speed, not both');
  if (!isLocalDate(date)) throw new Error(`Not a date: "${date}"`);
  if (date > localDate(now)) throw new Error('Cardio can\'t be logged on a future day');
  if ((routine === null) !== (workout === null)) throw new Error('Log as done needs both the routine and the workout');

  const slot = workout?.slots[0] ?? null;
  if (workout && !(canLogAsDone({ workout, exercises: new Map([[exercise.id, exercise]]) }) && slot.exerciseId === exercise.id)) {
    throw new Error('Log as done is only for a workout with one cardio exercise planned as one set');
  }

  const [y, m, d] = date.split('-').map(Number);
  const clock = new Date(now);
  const end = new Date(y, m - 1, d, clock.getHours(), clock.getMinutes(), clock.getSeconds(), clock.getMilliseconds());
  const startMs = Math.max(new Date(y, m - 1, d).getTime(), end.getTime() - seconds * 1000);
  const startedAt = new Date(startMs).toISOString();
  const finishedAt = new Date(startMs + seconds * 1000).toISOString();

  const entry = buildEntry(ids, {
    exercise, slot, routine, routineId: routine?.id ?? null, sessions, settings,
  });
  const [first] = entry.sets;
  const set = {
    ...first,
    seconds,
    distance: speed !== null ? distanceForSpeed(speed, seconds) : distance,
    done: true,
    doneAt: finishedAt,
  };
  const session = createSession(ids, {
    name: workout?.name ?? exercise.name,
    routineId: routine?.id ?? null,
    workoutId: workout?.id ?? null,
    startedAt,
    entries: [{ ...entry, sets: [set] }],
  });
  return { ...session, finishedAt };
}

// A real 'YYYY-MM-DD' day: "2026-02-30" rolls over, so it isn't one.
export function isLocalDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const day = new Date(y, m - 1, d);
  return day.getFullYear() === y && day.getMonth() === m - 1 && day.getDate() === d;
}

// ── Exercises ───────────────────────────────────────────────────────

// Add an exercise at the end. Its targets use this routine's history and
// rule, or in an empty session history from anywhere and Repeat.
//   routine: the session's routine (null for an empty session, or one
//            deleted since it started, which falls back to Repeat)
export function addExercise(session, { ids, exercise, routine = null, sessions, settings }) {
  const entry = buildEntry(ids, {
    exercise, slot: null, routineId: session.routineId, sessions, settings,
    // Only the session's own routine sets the rule.
    routine: routine && routine.id === session.routineId ? routine : null,
  });
  return { ...session, entries: [...session.entries, entry] };
}

// Remove an exercise. A superset left with one exercise stops being one.
export function removeExercise(session, entryId) {
  findEntry(session, entryId);
  const entries = session.entries.filter((e) => e.id !== entryId);
  return { ...session, entries: dropLoneGroups(entries) };
}

// Order and supersets (phase 15): the workout editor's rules (blocks.js),
// on this session's entries only, never the plan. Round order, the current
// set, A1/A2 and rest after the round all come from `group`, so logging
// follows the new order straight away; sets already logged stay logged.
// The same session when nothing changes (an unknown id, a move past the
// end, an exercise not in a superset).

// Move an exercise up (delta −1) or down (+1): inside a superset it swaps
// with its neighbour there; otherwise its whole block moves, so a lone
// exercise hops over a superset instead of landing inside it.
export function moveEntry(session, entryId, delta) {
  return withEntries(session, moveIn(session.entries, entryId, delta));
}

export function canMoveEntry(session, entryId, delta) {
  return canMoveIn(session.entries, entryId, delta);
}

// Join an exercise and the next one into one superset. Either may already
// be in one; both merge, keeping the first group id there is, or a new one
// from ids.group().
export function supersetEntryWithNext(session, entryId, { ids }) {
  return withEntries(session, supersetWithNextIn(session.entries, entryId, ids));
}

export function canSupersetEntryWithNext(session, entryId) {
  return canSupersetWithNextIn(session.entries, entryId);
}

// Ungroup the superset this exercise is in: each of its exercises stands
// alone again, and logging carries on from the next set not logged.
export function ungroupEntry(session, entryId) {
  return withEntries(session, ungroupIn(session.entries, entryId));
}

// ── Sets ────────────────────────────────────────────────────────────

// Add a set at the end of an exercise: a copy of the last set's target and
// values, not done. An exercise with no sets gets a blank set in `unit`.
export function addSet(session, entryId, { ids, unit }) {
  return updateEntry(session, entryId, (entry) => {
    const last = entry.sets.at(-1);
    const set = last
      ? createSet(ids, {
        target: { ...last.target },
        weight: last.weight, unit: last.unit, reps: last.reps,
        seconds: last.seconds, distance: last.distance,
      })
      : createSet(ids, { unit });
    return { ...entry, sets: [...entry.sets, set] };
  });
}

export function removeSet(session, entryId, setId) {
  return updateEntry(session, entryId, (entry) => {
    findSet(entry, setId);
    return { ...entry, sets: entry.sets.filter((s) => s.id !== setId) };
  });
}

// ✓: mark a set done with the values it shows. A set is done or skipped,
// never both, so ticking a skipped set unskips it.
export function tickSet(session, entryId, setId, now) {
  return updateSet(session, entryId, setId, (set) => ({ ...withoutSkipped(set), done: true, doneAt: now }));
}

// Log: tick a set, with the effort the picker shows. Leave `effort` out
// to keep whatever the set already has; null logs it without effort.
export function logSet(session, entryId, setId, now, { effort } = {}) {
  const next = effort === undefined ? session : editSet(session, entryId, setId, { effort });
  return tickSet(next, entryId, setId, now);
}

// The value a set needs before Log can log it, or null: a weighted set
// with no weight, or a weighted drop set with a blank drop ('weight',
// DESIGN §7.13 Blank weight), or a timed or cardio set with no time
// ('time'). Log opens the Value sheet instead. Bodyweight drops can stay
// blank, and so can every weight in an entry that doesn't track weight.
//   entry: the set's entry, for its noWeight (phase 19)
export function missingValue(set, kind, entry = null) {
  if (kind === 'weighted' && !entry?.noWeight && (isBlank(set.weight) || hasBlankDrop(set))) return 'weight';
  if ((kind === 'timed' || kind === 'cardio') && isBlank(set.seconds)) return 'time';
  return null;
}

export function untickSet(session, entryId, setId) {
  return updateSet(session, entryId, setId, (set) => ({ ...set, done: false, doneAt: null }));
}

// Skip a set so logging passes over it (SPEC §3). Skipping a done set
// clears done and doneAt. `skipped` only lives in the session in progress:
// finishSession drops skipped sets.
export function skipSet(session, entryId, setId) {
  return updateSet(session, entryId, setId, (set) => ({ ...set, done: false, doneAt: null, skipped: true }));
}

// Back to not done. The key goes rather than becoming false (SPEC §9: `skipped?: true`).
export function unskipSet(session, entryId, setId) {
  return updateSet(session, entryId, setId, withoutSkipped);
}

export const EDITABLE_FIELDS = Object.freeze(['weight', 'unit', 'reps', 'seconds', 'distance', 'effort']);

// Change a set's values, before or after ticking (SPEC §3). A drop set's
// drops follow a new main weight, keeping their gaps, and blank drops fill
// in once it has one (set-types.followMainWeight).
export function editSet(session, entryId, setId, changes) {
  for (const key of Object.keys(changes)) {
    if (!EDITABLE_FIELDS.includes(key)) throw new Error(`Can't edit "${key}" on a set`);
  }
  if ('unit' in changes && !UNITS.includes(changes.unit)) {
    throw new Error(`Unknown unit "${changes.unit}"`);
  }
  if ('effort' in changes && !isValidEffort(changes.effort)) {
    throw new Error(`Not a valid effort: ${JSON.stringify(changes.effort)}`);
  }
  return updateSet(session, entryId, setId, (set) => {
    const next = { ...set, ...changes };
    return 'weight' in changes || 'unit' in changes ? followMainWeight(set, next) : next;
  });
}

// ── Set types (phase 9) ─────────────────────────────────────────────
// The parts live inside the set; set-types.js has the rules.

// Change a set to a drop set, myo-reps or Normal (type null). A new type
// starts from the last set of that type in the history this exercise's
// targets use (this routine's, or anywhere in an empty session), else
// from the defaults (SPEC §4). Weighted and bodyweight only. The same
// session when the type doesn't change.
//   kind:     the exercise's kind
//   sessions: the logged sessions, for history
export function changeSetType(session, entryId, setId, type, { ids, kind, sessions = [] }) {
  if (type !== null && !TYPED_KINDS.includes(kind)) throw new Error(`A ${kind} set can't be a ${type} set`);
  const entry = findEntry(session, entryId);
  const set = findSet(entry, setId);
  if ((set.type ?? null) === type) return session;
  const parts = type === null ? [] : startingParts(type, {
    set,
    last: lastOfType(historyFor({ sessions, exerciseId: entry.exerciseId, routineId: session.routineId }), type),
    ids,
    noWeight: entry.noWeight === true,
  });
  return updateSet(session, entryId, setId, (s) => withType(s, type, parts));
}

// Save a typed set's parts as edited in the Value sheet (a whole list, 1–8
// parts, set-types.withType). The same session when they're unchanged.
export function setSetParts(session, entryId, setId, parts) {
  return updateSetIfChanged(session, entryId, setId, (set) => {
    if (!set.type) throw new Error('A Normal set has no parts');
    const same = parts.length === set.parts.length
      && parts.every((p, i) => Object.keys({ ...p, ...set.parts[i] }).every((k) => p[k] === set.parts[i][k]));
    return same ? set : withType(set, set.type, parts);
  });
}

export function addSetPart(session, entryId, setId, { ids }) {
  return updateSetIfChanged(session, entryId, setId, (set) => addPart(set, ids));
}

export function editSetPart(session, entryId, setId, partId, changes) {
  return updateSetIfChanged(session, entryId, setId, (set) => editPart(set, partId, changes));
}

export function removeSetPart(session, entryId, setId, partId) {
  return updateSetIfChanged(session, entryId, setId, (set) => removePart(set, partId));
}

// ── Effort ──────────────────────────────────────────────────────────
// Stored as { scale, value } so a set keeps its own scale when the
// setting changes (SPEC §4). It can be a target or in a why line, but no
// weight, reps or e1RM is ever worked out from it.

// The scale a set's effort uses: its effort target's, whatever the setting
// is, else the setting ('rir' or 'rpe'), or null when that's off. Never on
// cardio (SPEC §3).
//   target: the set's target, if it has one
export function effortScale(setting, kind, target = null) {
  const scale = target?.effort?.scale ?? setting;
  return kind === 'cardio' || !EFFORT_VALUES[scale] ? null : scale;
}

// The scale of an exercise's effort column, its picker and its Value
// sheet (DESIGN §7.5, §7.13): its effort target's, even with the setting
// Off, else the setting (effortScale). Each exercise has its own, so a
// workout can mix RPE, RIR and none.
export function entryEffortScale(setting, kind, entry) {
  return effortScale(setting, kind, entry.sets.find((s) => s.target?.effort)?.target);
}

// What the picker pre-selects for a set (DESIGN §7.5): its effort target,
// in the target's own scale. Without one, the last effort in `scale` (from
// effortScale) logged for the same exercise, earlier in this session or
// else in history (any routine). null when there's none, and the set then
// logs without effort.
export function effortDefault(session, entryId, setId, scale, sessions = []) {
  const entry = findEntry(session, entryId);
  const aim = findSet(entry, setId).target?.effort;
  if (aim) return { ...aim };
  if (!EFFORT_VALUES[scale]) return null;
  const { exerciseId } = entry;
  const inScale = (set) => set.done && set.effort?.scale === scale;
  const latest = (sets) => sets.filter(inScale)
    .reduce((best, set) => (!best || Date.parse(set.doneAt) >= Date.parse(best.doneAt) ? set : best), null);
  const here = latest(session.entries.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets));
  if (here) return { ...here.effort };
  for (const { entry } of historyFor({ sessions, exerciseId })) {
    const set = latest(entry.sets);
    if (set) return { ...set.effort };
  }
  return null;
}

// ── Order ───────────────────────────────────────────────────────────

// Every set in the order it's logged: [{ entryId, setId }]. A superset goes
// in rounds (A1·1, A2·1, A1·2, A2·2 …); an exercise with fewer sets just
// drops out of the later rounds.
export function setOrder(session) {
  const order = [];
  for (const block of blocksOf(session.entries)) {
    const rounds = Math.max(0, ...block.map((e) => e.sets.length));
    for (let r = 0; r < rounds; r++) {
      for (const entry of block) {
        const set = entry.sets[r];
        if (set) order.push({ entryId: entry.id, setId: set.id });
      }
    }
  }
  return order;
}

// The set that comes next: the first in log order that's neither done nor
// skipped, or null when none is left. Sets ticked or skipped out of order
// are passed over.
export function nextSet(session) {
  const byId = new Map(session.entries.map((e) => [e.id, e]));
  return setOrder(session).find(({ entryId, setId }) =>
    isOpen(findSet(byId.get(entryId), setId))) ?? null;
}

// Done and planned sets so far, for "5/16 sets" (DESIGN §8 Train, §7.11).
// Skipped sets count in the total, not in done.
export function setCounts(session) {
  const sets = session.entries.flatMap((e) => e.sets);
  return { done: sets.filter((s) => s.done).length, total: sets.length };
}

// Sets neither done nor skipped, for "Finish with N sets not done?"
// (DESIGN §8 Session). With none left, Finish doesn't ask.
export function setsLeft(session) {
  return session.entries.flatMap((e) => e.sets).filter(isOpen).length;
}

// Whole seconds since the session started, never negative (a clock that's
// behind another device's start time).
export function elapsedSeconds(session, now) {
  return Math.max(0, Math.floor((Date.parse(now) - Date.parse(session.startedAt)) / 1000));
}

// Where a set sits, for the dock's label ("Set 3 of 3", "Round 2 of 3"):
//   number:    its place in its exercise, from 1 (= its round in a superset)
//   of:        the exercise's set count
//   superset:  whether its exercise is in a superset
//   rounds:    the superset's round count (its longest exercise)
export function setPosition(session, entryId, setId) {
  const entry = findEntry(session, entryId);
  const index = entry.sets.findIndex((s) => s.id === setId);
  if (index === -1) throw new Error(`No set "${setId}" in this exercise`);
  const block = blocksOf(session.entries).find((b) => b.includes(entry));
  return {
    number: index + 1,
    of: entry.sets.length,
    superset: block.length > 1,
    rounds: Math.max(...block.map((e) => e.sets.length)),
  };
}

// ── Logging ─────────────────────────────────────────────────────────
// How a done set went (hit or missed) is targets.setResult.

// Every set done or skipped (an exercise with no sets isn't): when its card
// collapses (DESIGN §7.12).
export function entryDone(entry) {
  return entry.sets.length > 0 && !entry.sets.some(isOpen);
}

// An exercise's target for its hero (DESIGN §7.12): the set count, the
// first set's target weight, seconds, distance, effort and rep range, and
// each set's target reps.
export function targetShape(entry) {
  const targets = entry.sets.map((s) => s.target ?? {});
  const first = targets[0] ?? {};
  return {
    sets: targets.length,
    weight: first.weight ?? null,
    seconds: first.seconds ?? null,
    distance: first.distance ?? null,
    reps: targets.map((t) => t.reps ?? null),
    // Under Effort target, the effort is the hero (DESIGN §7.12).
    effort: first.effort ?? null,
    // The range to aim for beside it (phase 19), or null.
    repRange: isRepRange(first.repMin, first.repMax) ? { min: first.repMin, max: first.repMax } : null,
  };
}

// The Value sheet's Save: change one set's values. With `later`, a new
// weight (and its unit) also goes to every later set of the exercise that
// isn't done ("Apply weight to later sets", DESIGN §7.3). Reps stay on this set.
export function editSetValues(session, entryId, setId, changes, { later = false } = {}) {
  let next = editSet(session, entryId, setId, changes);
  if (!later || !('weight' in changes)) return next;
  const carry = { weight: changes.weight };
  if ('unit' in changes) carry.unit = changes.unit;
  const { sets } = findEntry(next, entryId);
  for (const set of sets.slice(sets.findIndex((s) => s.id === setId) + 1)) {
    if (!set.done) next = editSet(next, entryId, set.id, carry);
  }
  return next;
}

// A superset's Add round: one more set on each of its exercises (addSet).
export function addRound(session, entryIds, { ids, unit }) {
  return entryIds.reduce((s, entryId) => addSet(s, entryId, { ids, unit }), session);
}

// What the summary shows (DESIGN §8 Session summary), from the session as
// it stands when Finish is tapped (before finishSession drops the sets not
// done). kinds: Map of exercise id → exercise, for hit/miss.
//   seconds: the duration; done / planned: sets; missed: done sets below
//   target; notDone: sets not done, skipped ones included
export function sessionSummary(session, now, exercises) {
  const sets = session.entries.flatMap((entry) => {
    const kind = exercises.get(entry.exerciseId)?.kind ?? 'weighted';
    return entry.sets.map((set) => setResult(set, kind));
  });
  const done = sets.filter(Boolean).length;
  return {
    seconds: elapsedSeconds(session, now),
    done,
    planned: sets.length,
    missed: sets.filter((r) => r === 'missed').length,
    notDone: sets.length - done,
  };
}

// ── Finish ──────────────────────────────────────────────────────────

// Sets not ticked (skipped or never logged) are dropped; an exercise left
// with none is saved as skipped (SPEC §4). No saved set keeps `skipped`,
// and `timers` goes too: it's for the session in progress only (SPEC §9).
export function finishSession(session, now) {
  const { timers, ...rest } = session;
  const entries = rest.entries.map((entry) => {
    const sets = entry.sets.filter((s) => s.done).map(withoutSkipped);
    return sets.length > 0 ? { ...entry, sets } : { ...entry, sets: [], skipped: true };
  });
  return { ...rest, entries, finishedAt: now };
}

// "2026-11": the month doc a session belongs to, by its local start date.
export function monthOf(session) {
  const d = new Date(session.startedAt);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// ── Helpers ─────────────────────────────────────────────────────────

// The slot's next target (targets.nextTarget) under its rule, with the
// history it was read from, and noWeight when the exercise doesn't track
// weight under that rule.
function targetFor({ exercise, slot, routine, routineId, sessions, settings }) {
  const history = historyFor({ sessions, exerciseId: exercise.id, routineId });
  const rule = resolveRule({ slot, routine, exercise });
  const noWeight = !tracksWeight({ slot, rule, exercise });
  return { history, noWeight, ...nextTarget({ slot, exercise, rule, history, settings }) };
}

function buildEntry(ids, { exercise, slot, routine, routineId, sessions, settings }) {
  const { history, noWeight, sets, prefill = sets, why } = targetFor({ exercise, slot, routine, routineId, sessions, settings });
  // The sets the slot's set type is on (phase 9): its last set, or all.
  const type = TYPED_KINDS.includes(exercise.kind) ? slot?.setType : undefined;
  const typed = (i) => type !== undefined && (slot.setTypeOn === 'all' || i === sets.length - 1);
  const last = type === undefined ? null : lastOfType(history, type);
  return createEntry(ids, {
    exerciseId: exercise.id,
    group: slot?.group ?? null,
    why,
    // Adding or removing sets later leaves this alone. A slot with no sets
    // (only from an import) plans nothing, and 0 isn't a valid `planned`.
    planned: slot?.sets >= 1 ? slot.sets : undefined,
    noWeight: noWeight || undefined,
    // A set shows its target, or with an effort target the values that only
    // pre-fill it (targets.nextTarget).
    sets: sets.map((target, i) => {
      const { weight, reps, seconds, distance } = prefill[i];
      const set = createSet(ids, { target, weight, unit: settings.units, reps, seconds, distance });
      return typed(i) ? withType(set, type, startingParts(type, { set, last, ids, noWeight })) : set;
    }),
  });
}

// Neither done nor skipped: still to log.
const isOpen = (set) => !set.done && !set.skipped;

function withoutSkipped(set) {
  const { skipped, ...rest } = set;
  return rest;
}

const isBlank = (v) => v === null || v === undefined;

function exerciseOf(exercises, id) {
  const exercise = exercises.get(id);
  if (!exercise) throw new Error(`Unknown exercise "${id}"`);
  return exercise;
}

function withEntries(session, entries) {
  return entries === session.entries ? session : { ...session, entries };
}

function findEntry(session, entryId) {
  const entry = session.entries.find((e) => e.id === entryId);
  if (!entry) throw new Error(`No exercise "${entryId}" in this session`);
  return entry;
}

function findSet(entry, setId) {
  const set = entry.sets.find((s) => s.id === setId);
  if (!set) throw new Error(`No set "${setId}" in this exercise`);
  return set;
}

function updateEntry(session, entryId, fn) {
  findEntry(session, entryId);
  return { ...session, entries: session.entries.map((e) => (e.id === entryId ? fn(e) : e)) };
}

// As updateSet, but the same session when fn returns the same set.
function updateSetIfChanged(session, entryId, setId, fn) {
  const set = findSet(findEntry(session, entryId), setId);
  const next = fn(set);
  return next === set ? session : updateSet(session, entryId, setId, () => next);
}

function updateSet(session, entryId, setId, fn) {
  return updateEntry(session, entryId, (entry) => {
    findSet(entry, setId);
    return { ...entry, sets: entry.sets.map((s) => (s.id === setId ? fn(s) : s)) };
  });
}
