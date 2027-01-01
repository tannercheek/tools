// Split — export and import (SPEC §9 Export / import). Pure: no DOM,
// storage, clock or randomness; the caller passes the time in.
//
//   Export: { app: 'split', schema, exportedAt, config, sessions: [...] }
//           config is the `split` doc; sessions are every finished session.
//           The session in progress isn't part of it.
//   Import: parseImport(text) checks the file (app, schema, shapes) and
//           returns a readable error or the data; importPlan(data) turns it
//           into what the store writes: the config and a map per month.
//           logMonths is rebuilt from the sessions, not read from the file.

import {
  SCHEMA, KINDS, RULES, UNITS, EFFORT_SETTINGS, THEMES, ACCENTS, KEEP_HISTORY, REST_LIMITS, PER_WEEK_LIMITS,
  SET_TYPES, SET_TYPE_ON, PART_LIMITS, isPerWeek, isEffortTarget, isRepRange, defaultSettings,
  withCurrentAccent,
} from './model.js';
import { isEmoji } from './emoji.js';
import { monthOf } from './session.js';

export const APP = 'split';

// ── Export ──────────────────────────────────────────────────────────

// `split-YYYY-MM-DD.json`, by the local date of `now` (an ISO timestamp).
export function exportFileName(now) {
  const d = new Date(now);
  const pad = (n) => String(n).padStart(2, '0');
  return `${APP}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

// The export object from the store's state ({ config, months }), sessions
// oldest first. exportedAt: an ISO timestamp.
export function buildExport(state, exportedAt) {
  const { schema, settings, routines, customExercises, logMonths } = state.config;
  const sessions = Object.values(state.months ?? {})
    .flatMap((month) => Object.values(month))
    .filter(Boolean)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  return {
    app: APP,
    schema: SCHEMA,
    exportedAt,
    config: { schema: schema ?? SCHEMA, settings, routines, customExercises, logMonths },
    sessions,
  };
}

// ── Import ──────────────────────────────────────────────────────────

// Read an import file's text. Returns { ok: true, data } with the parsed
// object, or { ok: false, error } with one sentence saying what's wrong. An
// accent that's gone is replaced before the check, so old backups import.
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file isn't JSON." };
  }
  if (isObject(data) && isObject(data.config)) {
    data = { ...data, config: { ...data.config, settings: withCurrentAccent(data.config.settings) } };
  }
  const error = importError(data);
  return error ? { ok: false, error } : { ok: true, data };
}

// What's wrong with a parsed import file, or null if it's fine.
export function importError(data) {
  try {
    checkFile(data);
    return null;
  } catch (err) {
    if (err instanceof Invalid) return err.message;
    throw err;
  }
}

// How much a valid file holds, for the confirmation sheet. The Solo
// workouts container isn't a routine on screen, so it isn't counted. Also
// counts the data now, given { config, sessions } in the same shape.
export function importCounts(data) {
  return { routines: data.config.routines.filter((r) => !r.solo).length, sessions: data.sessions.length };
}

// The confirmation sheet's line, from importCounts() of the file and the
// same counts for the data now. Zero counts are left out, and the verbs
// follow what's left: "This file has 3 sessions. Your 1 session downloads
// first, then is replaced."
export function importLine(incoming, current) {
  const file = countsPhrase(incoming);
  const mine = countsPhrase(current);
  const first = file ? `This file has ${file.text}.` : 'This file has no routines or sessions.';
  const second = !mine
    ? 'Your settings download first, then are replaced.'
    : `Your ${mine.text} ${mine.one ? 'downloads' : 'download'} first, then ${mine.one ? 'is' : 'are'} replaced.`;
  return `${first} ${second}`;
}

// The Data section's line once an import is done.
export function importedLine(incoming) {
  return `Imported ${countsPhrase(incoming)?.text ?? 'settings only'}.`;
}

// "2 routines and 1 session", without zero counts; null when both are 0.
// one: a single thing, for the verb.
function countsPhrase({ routines, sessions }) {
  const parts = [[routines, 'routine'], [sessions, 'session']]
    .filter(([n]) => n > 0)
    .map(([n, word]) => `${n} ${n === 1 ? word : `${word}s`}`);
  if (parts.length === 0) return null;
  return { text: parts.join(' and '), one: parts.length === 1 && routines + sessions === 1 };
}

// What the store writes for a valid file:
//   config: the `split` doc, settings filled in with defaults, logMonths
//           from the sessions
//   months: { 'YYYY-MM': { [sessionId]: Session } }, by local start date
export function importPlan(data) {
  const months = {};
  for (const session of data.sessions) {
    const month = monthOf(session);
    months[month] = { ...months[month], [session.id]: session };
  }
  const { settings = {}, routines, customExercises } = data.config;
  return {
    config: {
      schema: SCHEMA,
      settings: { ...defaultSettings(), ...settings },
      routines,
      customExercises,
      logMonths: Object.keys(months).sort(),
    },
    months,
  };
}

// ── Checks ──────────────────────────────────────────────────────────
// Each check throws Invalid with a message naming where the problem is
// ("Routine 2, workout 1: …"). Counting is from 1, as on screen.

class Invalid extends Error {}

const fail = (message) => { throw new Invalid(message); };

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && v.length > 0;
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const isWhole = (v) => Number.isInteger(v) && v >= 0;
const isCount = (v) => Number.isInteger(v) && v >= 1;
// A rest: 0 (Off), or seconds from the shortest rest, one step, to the
// longest (SPEC §9).
const isRest = (v) => v === 0 || (isWhole(v) && v >= REST_LIMITS.step && v <= REST_LIMITS.max);
const NOT_REST = `not 0 (Off) or a number of seconds from ${REST_LIMITS.step} to ${REST_LIMITS.max}`;
const NOT_EFFORT_TARGET = 'effort target is not RIR 0–5 in whole numbers or RPE 6–10 in halves';
const isIso = (v) => typeof v === 'string'
  && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)
  && !Number.isNaN(Date.parse(v));
const listOf = (values) => values.join(', ');

function checkFile(data) {
  if (!isObject(data) || data.app !== APP) fail("This isn't a Split export.");
  if (!Number.isInteger(data.schema) || data.schema < 1) fail('The file has no schema version.');
  if (data.schema > SCHEMA) {
    fail(`This file is from a newer version of Split (schema ${data.schema}); this one reads schema ${SCHEMA}.`);
  }
  if (!isObject(data.config)) fail('The file has no config.');
  const { settings, routines, customExercises } = data.config;
  if (settings !== undefined) checkSettings(settings);
  if (!Array.isArray(routines)) fail('The file has no routines list.');
  if (!Array.isArray(customExercises)) fail('The file has no custom exercises list.');
  if (!Array.isArray(data.sessions)) fail('The file has no sessions list.');

  routines.forEach((r, i) => checkRoutine(r, `Routine ${i + 1}`));
  unique(routines, 'routine');
  if (routines.filter((r) => r.solo).length > 1) fail('The file has more than one Solo workouts list.');
  customExercises.forEach((e, i) => checkExercise(e, `Custom exercise ${i + 1}`));
  unique(customExercises, 'custom exercise');
  data.sessions.forEach((s, i) => checkSession(s, `Session ${i + 1}`));
  unique(data.sessions, 'session');
}

// Two items with one id would overwrite each other.
function unique(items, what) {
  const seen = new Set();
  for (const { id } of items) {
    if (seen.has(id)) fail(`Two of the file's ${what}s share the id "${id}".`);
    seen.add(id);
  }
}

// Only the settings the file has are checked; missing ones get defaults.
const SETTING_VALUES = Object.freeze({ units: UNITS, effort: EFFORT_SETTINGS, theme: THEMES, accent: ACCENTS });

function checkSettings(settings) {
  if (!isObject(settings)) fail('The file\'s settings are not a list of settings.');
  for (const [key, allowed] of Object.entries(SETTING_VALUES)) {
    if (settings[key] !== undefined && !allowed.includes(settings[key])) {
      fail(`Settings: ${key} is "${settings[key]}", not one of ${listOf(allowed)}.`);
    }
  }
  if (settings.keepHistory !== undefined && !KEEP_HISTORY.includes(settings.keepHistory)) {
    fail(`Settings: keepHistory is "${settings.keepHistory}", not 6, 12 or Forever (null).`);
  }
  if (settings.defaultRest !== undefined && !isRest(settings.defaultRest)) {
    fail(`Settings: defaultRest is "${settings.defaultRest}", ${NOT_REST}.`);
  }
  if (settings.keepAwake !== undefined && typeof settings.keepAwake !== 'boolean') {
    fail(`Settings: keepAwake is "${settings.keepAwake}", not on or off.`);
  }
  if (settings.equipment !== undefined
    && !(Array.isArray(settings.equipment) && settings.equipment.every((e) => typeof e === 'string'))) {
    fail('Settings: equipment is not a list of names.');
  }
}

function checkRoutine(routine, where) {
  if (!isObject(routine)) fail(`${where} is not a routine.`);
  if (!isId(routine.id)) fail(`${where} has no id.`);
  if (typeof routine.name !== 'string') fail(`${where} has no name.`);
  if (typeof routine.active !== 'boolean') fail(`${where}: active is not on or off.`);
  if (!RULES.includes(routine.rule)) fail(`${where}: rule "${routine.rule}" is not one of ${listOf(RULES)}.`);
  if (routine.perWeek !== undefined && !isPerWeek(routine.perWeek)) {
    const { min, max } = PER_WEEK_LIMITS;
    fail(`${where}: perWeek is "${routine.perWeek}", not a whole number from ${min} to ${max} or same as workouts (null).`);
  }
  if (routine.nextOverride !== undefined) checkNextOverride(routine.nextOverride, where);
  if (routine.solo !== undefined) checkSolo(routine, where);
  if (!Array.isArray(routine.workouts)) fail(`${where} has no workouts list.`);
  routine.workouts.forEach((w, i) => checkWorkout(w, `${where}, workout ${i + 1}`));
}

// The Solo workouts container (SPEC §9 solo, phase 15): solo is true or
// missing, and the container is stored never active, on Repeat, with no
// workouts per week and no next workout choice.
function checkSolo(routine, where) {
  if (routine.solo !== true) fail(`${where}: solo is "${routine.solo}", not true or missing.`);
  if (routine.active !== false) fail(`${where}: Solo workouts can't be active.`);
  if (routine.rule !== 'repeat') fail(`${where}: Solo workouts use Repeat, not "${routine.rule}".`);
  if (routine.perWeek !== undefined && routine.perWeek !== null) fail(`${where}: Solo workouts have no workouts per week.`);
  if (routine.nextOverride !== undefined) fail(`${where}: Solo workouts have no next workout choice.`);
}

// Skip / Make next (SPEC §9). Its workout may since have been deleted from
// the routine; the rotation passes over it then, so that's no error.
function checkNextOverride(choice, where) {
  if (!isObject(choice)) fail(`${where}: next workout choice is not a workout and a time.`);
  if (!isId(choice.workoutId)) fail(`${where}: next workout choice has no workout id.`);
  if (!isIso(choice.at)) fail(`${where}: next workout choice has no time.`);
}

function checkWorkout(workout, where) {
  if (!isObject(workout)) fail(`${where} is not a workout.`);
  if (!isId(workout.id)) fail(`${where} has no id.`);
  if (typeof workout.name !== 'string') fail(`${where} has no name.`);
  if (workout.emoji !== undefined && !isEmoji(workout.emoji)) fail(`${where}: emoji is "${workout.emoji}", not one emoji.`);
  if (!Array.isArray(workout.slots)) fail(`${where} has no exercises list.`);
  workout.slots.forEach((s, i) => checkSlot(s, `${where}, exercise ${i + 1}`));
}

function checkSlot(slot, where) {
  if (!isObject(slot)) fail(`${where} is not an exercise slot.`);
  if (!isId(slot.id)) fail(`${where} has no id.`);
  if (!isId(slot.exerciseId)) fail(`${where} has no exercise.`);
  if (slot.group !== null && slot.group !== undefined && !isId(slot.group)) fail(`${where}: superset group is not an id.`);
  if (!isWhole(slot.sets)) fail(`${where}: sets is not a whole number.`);
  for (const key of ['reps', 'repMin', 'repMax', 'seconds', 'startWeight']) {
    if (slot[key] !== undefined && slot[key] !== null && !isNumber(slot[key])) fail(`${where}: ${key} is not a number.`);
  }
  if (isNumber(slot.startWeight) && !UNITS.includes(slot.startUnit)) fail(`${where}: start weight has no unit (lb or kg).`);
  if (slot.increment !== undefined && slot.increment !== null && !isNumber(slot.increment)) {
    fail(`${where}: increment is not a number.`);
  }
  if (slot.rest !== undefined && slot.rest !== null && !isRest(slot.rest)) {
    fail(`${where}: rest is "${slot.rest}", ${NOT_REST}.`);
  }
  if (isNumber(slot.increment) && !UNITS.includes(slot.incrementUnit)) fail(`${where}: increment has no unit (lb or kg).`);
  if (slot.rule !== undefined && slot.rule !== null && !RULES.includes(slot.rule)) {
    fail(`${where}: rule "${slot.rule}" is not one of ${listOf(RULES)}.`);
  }
  if (slot.effortTarget !== undefined && !isEffortTarget(slot.effortTarget)) fail(`${where}: ${NOT_EFFORT_TARGET}.`);
  if (slot.setType !== undefined && !SET_TYPES.includes(slot.setType)) {
    fail(`${where}: set type "${slot.setType}" is not a drop set or myo-reps.`);
  }
  if (slot.setTypeOn !== undefined) {
    if (slot.setType === undefined) fail(`${where}: setTypeOn is there without a set type.`);
    if (!SET_TYPE_ON.includes(slot.setTypeOn)) fail(`${where}: setTypeOn is "${slot.setTypeOn}", not last or all.`);
  }
  checkNoWeight(slot, where);
}

// On a slot or a logged entry (phase 19): true or missing.
function checkNoWeight({ noWeight }, where) {
  if (noWeight !== undefined && noWeight !== true) fail(`${where}: noWeight is "${noWeight}", not true or missing.`);
}

function checkExercise(exercise, where) {
  if (!isObject(exercise)) fail(`${where} is not an exercise.`);
  if (!isId(exercise.id)) fail(`${where} has no id.`);
  if (typeof exercise.name !== 'string' || exercise.name.trim() === '') fail(`${where} has no name.`);
  if (!KINDS.includes(exercise.kind)) fail(`${where}: kind "${exercise.kind}" is not one of ${listOf(KINDS)}.`);
  const primary = exercise.muscles?.primary;
  if (!Array.isArray(primary) || primary.length === 0 || !primary.every((m) => typeof m === 'string')) {
    fail(`${where} has no primary muscle.`);
  }
}

function checkSession(session, where) {
  if (!isObject(session)) fail(`${where} is not a session.`);
  if (!isId(session.id)) fail(`${where} has no id.`);
  if (typeof session.name !== 'string') fail(`${where} has no name.`);
  if (!isIso(session.startedAt)) fail(`${where} has no start time.`);
  if (!isIso(session.finishedAt)) fail(`${where} has no finish time.`);
  for (const key of ['routineId', 'workoutId']) {
    if (session[key] !== null && session[key] !== undefined && !isId(session[key])) fail(`${where}: ${key} is not an id.`);
  }
  if (!Array.isArray(session.entries)) fail(`${where} has no exercises list.`);
  session.entries.forEach((e, i) => checkEntry(e, `${where}, exercise ${i + 1}`));
}

function checkEntry(entry, where) {
  if (!isObject(entry)) fail(`${where} is not an exercise.`);
  if (!isId(entry.id)) fail(`${where} has no id.`);
  if (!isId(entry.exerciseId)) fail(`${where} has no exercise.`);
  if (entry.planned !== undefined && !isCount(entry.planned)) {
    fail(`${where}: planned is "${entry.planned}", not a whole number of at least 1.`);
  }
  checkNoWeight(entry, where);
  if (!Array.isArray(entry.sets)) fail(`${where} has no sets list.`);
  entry.sets.forEach((s, i) => checkSet(s, `${where}, set ${i + 1}`));
}

function checkSet(set, where) {
  if (!isObject(set)) fail(`${where} is not a set.`);
  if (!isId(set.id)) fail(`${where} has no id.`);
  for (const key of ['weight', 'reps', 'seconds', 'distance']) {
    if (set[key] !== undefined && set[key] !== null && !isNumber(set[key])) fail(`${where}: ${key} is not a number.`);
  }
  if (set.unit !== undefined && set.unit !== null && !UNITS.includes(set.unit)) {
    fail(`${where}: unit "${set.unit}" is not lb or kg.`);
  }
  const { effort } = set;
  if (effort !== undefined && effort !== null
    && !(isObject(effort) && (effort.scale === 'rir' || effort.scale === 'rpe') && isNumber(effort.value))) {
    fail(`${where}: effort is not an RIR or RPE value.`);
  }
  if (set.target?.effort !== undefined && !isEffortTarget(set.target.effort)) fail(`${where}: ${NOT_EFFORT_TARGET}.`);
  checkTargetRange(set.target, where);
  checkSetType(set, where);
}

// A target's rep range (phase 19): both ends, in order, and only beside an
// effort target.
function checkTargetRange(target, where) {
  const { repMin, repMax, effort } = target ?? {};
  if (repMin === undefined && repMax === undefined) return;
  if (effort === undefined) fail(`${where}: target has a rep range but no effort target.`);
  if (!isRepRange(repMin, repMax)) fail(`${where}: target rep range is not two whole numbers in order.`);
}

// A drop set or myo-reps (phase 9): a type and 1–8 parts, always together.
// Drop parts have a weight (or blank) with its unit, and reps; myo parts
// have reps, with no weight or unit.
function checkSetType(set, where) {
  const { type, parts } = set;
  if (type === undefined && parts === undefined) return;
  if (type === undefined) fail(`${where}: has parts but no set type.`);
  if (!SET_TYPES.includes(type)) fail(`${where}: set type "${type}" is not a drop set or myo-reps.`);
  const { min, max } = PART_LIMITS;
  if (!Array.isArray(parts) || parts.length < min || parts.length > max) {
    fail(`${where}: a ${type === 'drop' ? 'drop set' : 'myo-rep set'} needs ${min} to ${max} parts.`);
  }
  const seen = new Set();
  parts.forEach((part, i) => {
    const at = `${where}, part ${i + 1}`;
    if (!isObject(part)) fail(`${at} is not a part.`);
    if (!isId(part.id)) fail(`${at} has no id.`);
    if (seen.has(part.id)) fail(`${at} shares its id with another part.`);
    seen.add(part.id);
    if (part.reps !== null && !(isNumber(part.reps) && part.reps >= 0)) fail(`${at}: reps is not a number.`);
    if (type === 'myo') {
      if (part.weight !== null || part.unit !== null) fail(`${at}: a myo-rep part has no weight or unit of its own.`);
    } else {
      if (part.weight !== null && !(isNumber(part.weight) && part.weight >= 0)) fail(`${at}: weight is not a number.`);
      if (part.weight !== null && !UNITS.includes(part.unit)) fail(`${at}: weight has no unit (lb or kg).`);
      if (part.unit !== null && !UNITS.includes(part.unit)) fail(`${at}: unit "${part.unit}" is not lb or kg.`);
    }
  });
}
