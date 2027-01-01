// Split — data model: ids, factories, default settings, schema (SPEC §9).
//
// Factories never call the clock or a random source themselves. They take an
// `ids` helper (from makeIds) and, where a time is needed, an ISO timestamp,
// so tests can pass fixed values.

export const SCHEMA = 1;

export const KINDS = Object.freeze(['weighted', 'bodyweight', 'timed', 'cardio']);
export const RULES = Object.freeze(['repeat', 'linear', 'greyskull', 'double', 'time', 'effort']);
export const UNITS = Object.freeze(['lb', 'kg']);
export const EFFORT_SETTINGS = Object.freeze(['off', 'rir', 'rpe']);
// The effort values there are, by scale, in the picker's order (SPEC §4,
// DESIGN §7.5). RIR 5 means 5 or more.
export const EFFORT_VALUES = Object.freeze({
  rir: Object.freeze([0, 1, 2, 3, 4, 5]),
  rpe: Object.freeze([6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]),
});
// Set types other than Normal (SPEC §4, phase 9): a drop set or myo-reps.
// Normal has no `type` key. A slot's setTypeOn says which sets get it.
export const SET_TYPES = Object.freeze(['drop', 'myo']);
export const SET_TYPE_ON = Object.freeze(['last', 'all']);
// A typed set's parts: at least one, at most 8 (SPEC §4).
export const PART_LIMITS = Object.freeze({ min: 1, max: 8 });
export const THEMES = Object.freeze(['system', 'light', 'dark']);
// The accents, in the picker's order; the first is the default (SPEC §3).
export const ACCENTS = Object.freeze(['blue', 'violet', 'pink', 'ocean', 'orange', 'black']);
// Accents there used to be, and the one each became (SPEC §13, 2026-12-29).
const OLD_ACCENTS = Object.freeze({ aqua: 'ocean', white: 'black', lime: 'blue', sand: 'blue' });
// Keep history, in months; null is Forever (SPEC §9).
export const KEEP_HISTORY = Object.freeze([6, 12, null]);
// Rest between sets, in seconds (SPEC §3, §7): the Settings default, and
// what a slot's rest and the default accept (DESIGN §8: 15 s steps). 0 is
// Off, so the shortest real rest is one step. A slot's null means "use the
// default", so fall back with ??, never ||, which would lose Off.
export const DEFAULT_REST = 120;
export const REST_LIMITS = Object.freeze({ min: 0, max: 600, step: 15 });
// A routine's own workouts per week (SPEC §9 perWeek). null, or no perWeek
// at all, follows the number of workouts.
export const PER_WEEK_LIMITS = Object.freeze({ min: 1, max: 14, step: 1 });
export const isPerWeek = (value) => value === null
  || (Number.isInteger(value) && value >= PER_WEEK_LIMITS.min && value <= PER_WEEK_LIMITS.max);

// A set's effort: null, RIR 0–5 in whole numbers, or RPE 6–10 in 0.5 steps
// (SPEC §4).
export function isValidEffort(effort) {
  return effort === null || isEffortTarget(effort);
}

// An effort target, on a slot (effortTarget) or a set's target (effort): a
// valid effort. With no target the key is missing, never null (SPEC §9).
export function isEffortTarget(target) {
  if (target === null || typeof target !== 'object') return false;
  const { scale, value } = target;
  return Object.hasOwn(EFFORT_VALUES, scale) && EFFORT_VALUES[scale].includes(value);
}

// A rep range to aim for under Effort target (SPEC §5, phase 19): whole
// numbers of at least 1, in order. Both ends or neither: one alone isn't a
// range.
export function isRepRange(min, max) {
  return Number.isInteger(min) && Number.isInteger(max) && min >= 1 && min <= max;
}

// ── Ids ─────────────────────────────────────────────────────────────

export const ID_LENGTH = 8;

// The short id kept from a UUID: its first 8 hex digits (all random in v4).
export function shortId(uuid) {
  const hex = String(uuid).replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]+$/.test(hex) || hex.length < ID_LENGTH) {
    throw new Error(`Not a UUID: "${uuid}"`);
  }
  return hex.slice(0, ID_LENGTH);
}

// The id helper factories take. Pass a UUID source to make ids predictable
// (tests); the default uses crypto.randomUUID.
//   ids.id()     → "3f9a1c2e"
//   ids.custom() → "c-3f9a1c2e"   custom exercises
//   ids.group()  → "g-3f9a1c2e"   superset groups
export function makeIds(uuid = randomUUID) {
  const next = () => shortId(uuid());
  return Object.freeze({
    id: next,
    custom: () => `c-${next()}`,
    group: () => `g-${next()}`,
  });
}

// crypto.randomUUID only exists in secure contexts (https, localhost). On a
// plain-http LAN address (testing on a phone) fall back to getRandomValues,
// which works everywhere.
function randomUUID() {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  const bytes = c.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ── Settings and config ─────────────────────────────────────────────

// Settings (SPEC §3).
// equipment: the Library sheet's remembered equipment filter (what I own);
// empty means any.
// keepHistory: months of history kept, 6 or 12; null is Forever.
// defaultRest: seconds of rest after a set when its slot has no rest of its
// own; 0 is Off.
// keepAwake: hold a screen wake lock while a session is in progress.
export function defaultSettings() {
  return {
    units: 'lb',
    effort: 'off',
    theme: 'system',
    accent: ACCENTS[0],
    equipment: [],
    keepHistory: null,
    defaultRest: DEFAULT_REST,
    keepAwake: true,
  };
}

// Settings with an accent that's gone replaced by the one it became. Any
// other accent, known or not, is left alone, and the same object comes back.
// For settings saved or exported before the accents changed.
export function withCurrentAccent(settings) {
  const accent = settings?.accent;
  if (typeof accent !== 'string' || !Object.hasOwn(OLD_ACCENTS, accent)) return settings;
  return { ...settings, accent: OLD_ACCENTS[accent] };
}

// An empty `split` config doc (SPEC §9 storage).
export function emptyConfig() {
  return {
    schema: SCHEMA,
    settings: defaultSettings(),
    routines: [],
    customExercises: [],
    logMonths: [],
  };
}

// ── Plan factories ──────────────────────────────────────────────────

export function createRoutine(ids, {
  name = '', active = true, rule = 'repeat', perWeek = null, workouts = [],
} = {}) {
  if (!RULES.includes(rule)) throw new Error(`Unknown rule "${rule}"`);
  if (!isPerWeek(perWeek)) throw new Error(`Not a number of workouts per week: "${perWeek}"`);
  return { id: ids.id(), name, active, rule, perWeek, workouts: [...workouts] };
}

// The Solo workouts container (SPEC §3 Plan, §9 solo; phase 15): one
// built-in routine for workouts outside any rotation. It's never active,
// progresses on Repeat, has no workouts per week of its own and no next
// workout choice. Its name is never shown, so it has none.
export function createSoloRoutine(ids) {
  return { ...createRoutine(ids, { name: '', active: false, rule: 'repeat', perWeek: null }), solo: true };
}

export function createWorkout(ids, { name = '', slots = [] } = {}) {
  return { id: ids.id(), name, slots: [...slots] };
}

// Optional target fields (reps, repMin, repMax, seconds, startWeight) are only
// present when given; override fields are null until set (SPEC §9 Slot).
// A start weight is stored with its unit, like a set's weight: startUnit
// comes with startWeight and is never present without it. The increment
// override works the same way: incrementUnit comes with a non-null
// increment and is never present without one. effortTarget is only present
// when given; without one the Effort target rule uses its default
// (targets.effortTargetFor). setType is only present for a drop set or
// myo-reps, and setTypeOn comes with it ('last' unless given). noWeight is
// true or missing (phase 19).
export function createSlot(ids, {
  exerciseId, group = null, sets = 3,
  reps, repMin, repMax, seconds, startWeight, startUnit,
  increment = null, incrementUnit, rule = null, rest = null, effortTarget,
  setType, setTypeOn, noWeight,
} = {}) {
  if (!exerciseId) throw new Error('A slot needs an exerciseId');
  if (rule !== null && !RULES.includes(rule)) throw new Error(`Unknown rule "${rule}"`);
  if (startWeight !== undefined && !UNITS.includes(startUnit)) {
    throw new Error(`A start weight needs a unit (lb or kg), got "${startUnit}"`);
  }
  if (startWeight === undefined && startUnit !== undefined) {
    throw new Error('startUnit only goes with a startWeight');
  }
  if (increment !== null && !UNITS.includes(incrementUnit)) {
    throw new Error(`An increment needs a unit (lb or kg), got "${incrementUnit}"`);
  }
  if (increment === null && incrementUnit !== undefined) {
    throw new Error('incrementUnit only goes with an increment');
  }
  if (effortTarget !== undefined) checkEffortTarget(effortTarget);
  if (setType !== undefined && !SET_TYPES.includes(setType)) throw new Error(`Unknown set type "${setType}"`);
  if (setTypeOn !== undefined && setType === undefined) throw new Error('setTypeOn only goes with a setType');
  if (setTypeOn !== undefined && !SET_TYPE_ON.includes(setTypeOn)) throw new Error(`Unknown setTypeOn "${setTypeOn}"`);
  checkNoWeight(noWeight);
  const slot = { id: ids.id(), exerciseId, group, sets };
  for (const [key, value] of Object.entries({ reps, repMin, repMax, seconds, startWeight, startUnit })) {
    if (value !== undefined) slot[key] = value;
  }
  return {
    ...slot, increment, ...(increment !== null && { incrementUnit }), rule, rest,
    ...(effortTarget !== undefined && { effortTarget }),
    ...(setType !== undefined && { setType, setTypeOn: setTypeOn ?? 'last' }),
    ...(noWeight && { noWeight }),
  };
}

// ── Log factories ───────────────────────────────────────────────────

// `startedAt` is an ISO timestamp passed in by the caller.
export function createSession(ids, { name = '', routineId = null, workoutId = null, startedAt, entries = [] } = {}) {
  if (!isIsoTimestamp(startedAt)) throw new Error('A session needs startedAt as an ISO timestamp');
  return { id: ids.id(), routineId, workoutId, name, startedAt, finishedAt: null, entries: [...entries] };
}

// `planned` is the slot's set count when the session started. Entries with
// no plan (added mid-session) don't have the key (SPEC §9). `noWeight` is
// true when the exercise didn't track weight then, else missing (phase 19).
export function createEntry(ids, { exerciseId, group = null, why = '', planned, noWeight, sets = [] } = {}) {
  if (!exerciseId) throw new Error('An entry needs an exerciseId');
  checkNoWeight(noWeight);
  return {
    id: ids.id(), exerciseId, group, why,
    ...(planned !== undefined && { planned }),
    ...(noWeight && { noWeight }),
    sets: [...sets],
  };
}

// A set as it starts in a session: not done. Values are whatever the caller
// passes (session.js pre-fills them). Only a target from the Effort target
// rule has `effort`, and maybe a rep range beside it, `repMin` and `repMax`
// (SPEC §9). A drop set or myo-reps has `type` and its `parts`
// (set-types.js); a Normal set has neither key.
export function createSet(ids, {
  target = {}, weight = null, unit = null, reps = null, seconds = null,
  distance = null, effort = null, type, parts,
} = {}) {
  if (unit !== null && !UNITS.includes(unit)) throw new Error(`Unknown unit "${unit}"`);
  if (target.effort !== undefined) checkEffortTarget(target.effort);
  if (target.repMin !== undefined || target.repMax !== undefined) {
    if (target.effort === undefined) throw new Error('A target rep range only goes with an effort target');
    if (!isRepRange(target.repMin, target.repMax)) {
      throw new Error(`Not a valid rep range: ${target.repMin}–${target.repMax}`);
    }
  }
  if (type !== undefined && !SET_TYPES.includes(type)) throw new Error(`Unknown set type "${type}"`);
  if ((type === undefined) !== (parts === undefined)) throw new Error('A set type and its parts go together');
  if (parts !== undefined && !(Array.isArray(parts) && parts.length >= PART_LIMITS.min && parts.length <= PART_LIMITS.max)) {
    throw new Error(`A typed set needs ${PART_LIMITS.min}–${PART_LIMITS.max} parts`);
  }
  return {
    id: ids.id(),
    target: { weight: null, reps: null, seconds: null, distance: null, amrap: false, ...target },
    weight, unit, reps, seconds, distance, effort,
    ...(type !== undefined && { type, parts: parts.map((p) => ({ ...p })) }),
    done: false,
    doneAt: null,
  };
}

function checkEffortTarget(target) {
  if (!isEffortTarget(target)) throw new Error(`Not a valid effort target: ${JSON.stringify(target)}`);
}

function checkNoWeight(value) {
  if (value !== undefined && value !== true) throw new Error(`noWeight is true or missing, got ${value}`);
}

function isIsoTimestamp(value) {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)
    && !Number.isNaN(Date.parse(value));
}
