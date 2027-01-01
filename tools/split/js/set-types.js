// Split — set types: drop sets and myo-reps (SPEC §4, phase 9).
// Pure: no DOM, storage, clock or randomness. New part ids come in through
// an `ids` helper (model.makeIds).
//
// A drop or myo-rep set is one set with 1–8 parts saved inside it:
//   drop: each part has a weight (with its unit) and reps
//   myo:  each part has reps only, at the main set's weight (weight and
//         unit are null)
// Only the main set's own fields count for progression, hit/miss, e1RM,
// volume, set order and rest. Nothing else reads `parts`.
//
// Every function returns a new set, never changing the one passed in, and
// the same set when nothing would change.

import { SET_TYPES, PART_LIMITS, UNITS } from './model.js';
import { WEIGHT_STEP, displayWeight, roundDownToStep, formatWeight } from './units.js';

// Each drop part is this much of the one before (20% lighter, SPEC §4).
export const DROP_FACTOR = 0.8;

// Starting parts with no history (SPEC §4).
export const DEFAULT_DROPS = 2;
export const DEFAULT_MYO = Object.freeze({ parts: 3, reps: 5 });

// The kinds that can have a set type (SPEC §4).
export const TYPED_KINDS = Object.freeze(['weighted', 'bodyweight']);

// How each type reads (DESIGN §7.13–7.14, §8): its name in the Set type
// sheet, its badge letter, and what one part is called.
export const SET_TYPE_NAMES = Object.freeze({ drop: 'Drop set', myo: 'Myo-reps' });
export const SET_TYPE_LETTERS = Object.freeze({ drop: 'D', myo: 'M' });
export const PART_WORDS = Object.freeze({
  drop: Object.freeze({ one: 'drop', many: 'drops' }),
  myo: Object.freeze({ one: 'mini-set', many: 'mini-sets' }),
});

// "2 drops", "1 mini-set".
export function partCount(type, count) {
  const word = PART_WORDS[type];
  return `${count} ${count === 1 ? word.one : word.many}`;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Clear floating-point dust from adding weights (61.25 − 2.5).
const tidy = (v) => Math.round(v * 100) / 100;

// A weight the drops can work from: a number above 0. A bodyweight set
// with no added weight (blank or 0) leaves its drops blank.
const hasWeight = (weight) => isNum(weight) && weight > 0;

// The weight after `previous`: 20% lighter, rounded down to 5 lb / 2.5 kg,
// never below one step, and never heavier than `previous` (so a 2.5 lb
// dumbbell's drop stays 2.5). Blank stays blank.
export function dropWeight(previous, unit) {
  if (!isNum(previous)) return null;
  const step = WEIGHT_STEP[unit];
  return Math.min(previous, Math.max(step, roundDownToStep(previous * DROP_FACTOR, unit)));
}

// The newest set of this type in `history` (targets.historyFor: newest
// first), the last one in its session; null when there's none. These are
// the parts a typed set starts from.
export function lastOfType(history, type) {
  for (const { entry } of history) {
    const set = entry.sets.findLast((s) => s.done && s.type === type && Array.isArray(s.parts));
    if (set) return set;
  }
  return null;
}

// The parts a set starts with when it becomes `type`:
// - from `last` (lastOfType), when there is one: its parts with new ids,
//   drop weights shown in the set's unit like a target (the other unit is
//   converted and rounded to 0.5)
// - else the defaults: 2 drops, each 20% lighter than the one before, with
//   the main set's reps; or 3 myo-rep parts of 5 reps
// Blank drop weights are then filled from the main weight (fillDrops).
// noWeight: the exercise doesn't track weight (phase 19), so drops start
// with reps only, even when `last` had weights.
export function startingParts(type, { set, last = null, ids, noWeight = false }) {
  checkType(type);
  const unit = set.unit;
  let parts;
  if (last) {
    parts = last.parts.map((p) => (type === 'drop'
      ? { id: ids.id(), weight: unit && !noWeight ? displayWeight(p.weight, p.unit, unit) : null, unit, reps: p.reps ?? null }
      : { id: ids.id(), weight: null, unit: null, reps: p.reps ?? null }));
  } else if (type === 'drop') {
    parts = Array.from({ length: DEFAULT_DROPS }, () => ({ id: ids.id(), weight: null, unit, reps: set.reps ?? null }));
  } else {
    parts = Array.from({ length: DEFAULT_MYO.parts }, () => ({ id: ids.id(), weight: null, unit: null, reps: DEFAULT_MYO.reps }));
  }
  return type === 'drop' && !noWeight ? fillParts(parts, set.weight, unit) : parts;
}

// The set as `type` with these parts, or Normal (type null) without any.
// Normal never keeps `type` or `parts` keys.
export function withType(set, type, parts = []) {
  if (type === null) {
    if (!('type' in set) && !('parts' in set)) return set;
    const { type: _t, parts: _p, ...normal } = set;
    return normal;
  }
  checkType(type);
  checkPartCount(parts.length);
  return { ...set, type, parts: parts.map((p) => ({ ...p })) };
}

// Whether changing the set to `type` throws its parts away (the UI asks
// first, DESIGN §7.10): it has parts, and the type is different.
export function losesParts(set, type) {
  return Array.isArray(set.parts) && set.parts.length > 0 && type !== set.type;
}

// One more part at the end, up to 8: a drop 20% lighter than the last part
// with its reps, or a mini-set with the last part's reps.
export function addPart(set, ids) {
  if (!set.type || set.parts.length >= PART_LIMITS.max) return set;
  const last = set.parts.at(-1);
  const part = set.type === 'drop'
    ? { id: ids.id(), weight: dropWeight(last?.weight ?? null, last?.unit ?? set.unit), unit: last?.unit ?? set.unit, reps: last?.reps ?? null }
    : { id: ids.id(), weight: null, unit: null, reps: last?.reps ?? null };
  return { ...set, parts: [...set.parts, part] };
}

// Change one part's values. Drop parts take weight, unit and reps; myo
// parts take reps only (they use the main set's weight).
export function editPart(set, partId, changes) {
  const i = partIndex(set, partId);
  const allowed = set.type === 'drop' ? ['weight', 'unit', 'reps'] : ['reps'];
  for (const [key, value] of Object.entries(changes)) {
    if (!allowed.includes(key)) throw new Error(`Can't edit "${key}" on a ${set.type} part`);
    if (key === 'unit' && !UNITS.includes(value)) throw new Error(`Unknown unit "${value}"`);
    if ((key === 'weight' || key === 'reps') && value !== null && !(isNum(value) && value >= 0)) {
      throw new Error(`${key} must be a number of at least 0, or blank`);
    }
  }
  const part = { ...set.parts[i], ...changes };
  const same = Object.keys(part).every((k) => part[k] === set.parts[i][k]);
  return same ? set : { ...set, parts: set.parts.with(i, part) };
}

// Remove a part. The last one can't go: change the set to Normal instead
// (DESIGN §7.3).
export function removePart(set, partId) {
  const i = partIndex(set, partId);
  if (set.parts.length <= PART_LIMITS.min) return set;
  return { ...set, parts: set.parts.toSpliced(i, 1) };
}

// A drop set's blank part weights, filled once the main weight is set:
// each one 20% lighter than the part before it (or the main set). Parts
// that have a weight keep it. Other sets come back as they are. A
// bodyweight set with no added weight keeps blank drops.
export function fillDrops(set) {
  if (set.type !== 'drop' || !set.parts.some((p) => p.weight === null)) return set;
  const parts = fillParts(set.parts, set.weight, set.unit);
  return parts === set.parts ? set : { ...set, parts };
}

// A drop set after its main weight or unit changes (phase 15): each drop
// keeps its gap to the main weight, so it moves by the same amount and
// the same plates come off. +5 then −5 puts the drops back. A drop never
// goes below one step and is never heavier than the stage before it.
// Drops are worked in the new main's unit (the other unit is converted and
// rounded to 0.5 first).
// - a main weight cleared to none (a bodyweight set back to BW) clears
//   the drops: they'd be heavier than the main set
// - a main weight set from none has no gap to keep: blank drops fill as
//   fillDrops does, and drops with a weight keep it
// Blank drops are filled after. Other sets come back as fillDrops gives
// them.
//   before: the set before the change
//   after:  the same set with its new weight and unit
export function followMainWeight(before, after) {
  if (after.type !== 'drop' || !Array.isArray(after.parts) || !UNITS.includes(after.unit)) return fillDrops(after);
  const unit = after.unit;
  const from = hasWeight(before.weight) && UNITS.includes(before.unit)
    ? displayWeight(before.weight, before.unit, unit)
    : null;
  if (from === null) return fillDrops(after);
  if (!hasWeight(after.weight)) {
    if (after.parts.every((p) => p.weight === null)) return after;
    return { ...after, parts: after.parts.map((p) => ({ ...p, weight: null, unit })) };
  }
  const delta = after.weight - from;
  if (delta === 0 && after.parts.every((p) => p.weight === null || p.unit === unit)) return fillDrops(after);
  const step = WEIGHT_STEP[unit];
  let previous = after.weight;
  const parts = after.parts.map((p) => {
    if (!isNum(p.weight)) return p;
    const own = displayWeight(p.weight, UNITS.includes(p.unit) ? p.unit : before.unit, unit);
    const weight = Math.min(previous, Math.max(step, tidy(own + delta)));
    previous = weight;
    return { ...p, weight, unit };
  });
  return fillDrops({ ...after, parts });
}

// Whether a drop set still has a blank part weight. A weighted drop set
// can't be logged until it has none (Log asks for the weight), unless its
// exercise doesn't track weight (session.missingValue).
export function hasBlankDrop(set) {
  return set.type === 'drop' && set.parts.some((p) => p.weight === null);
}

// What a set is called in titles and labels (DESIGN §7.3, §7.14 [12]):
// "Set", or its type's name ("Drop set 4 · Overhead press").
export function setWord(set) {
  return set.type ? SET_TYPE_NAMES[set.type] : 'Set';
}

// A typed set's stages as its row lists them (SPEC §4 Stages, DESIGN §7.13
// [12]): the main set first, then each part, weights in `units`:
//   drop, weighted     95 × 5 · 75 × 8 · 60 × 8
//   drop, bodyweight   BW × 8 · BW × 6, or +20 × 8 · +10 × 8 with added weight
//   myo                95 × 12 · 5 · 4 · 3   (mini-sets use the main weight)
// With noWeight (the entry doesn't track weight, phase 19) every stage is
// its reps only: 18 · 12 · 10. A blank weight or rep count is "—". Returns
//   stages: every stage's text, the main set's first
//   main:   the main stage's load and reps on their own ({ load: '95',
//           reps: '5' }), so the row can show a miss (4/5) or AMRAP (5+)
//           on it; stages[0] is `${load} × ${reps}`, or the reps alone when
//           load is null (noWeight)
//   spoken: the whole list for a screen reader: "Drop set: 95 pounds, 5
//           reps; then 75 pounds, 8 reps; then 60 pounds, 8 reps"
// null for a Normal set.
const UNIT_WORDS = Object.freeze({ lb: 'pounds', kg: 'kilograms' });
const BLANK = '—';

export function stagesText(set, kind, units, { noWeight = false } = {}) {
  if (!set.type) return null;
  const added = kind !== 'weighted';
  const reps = (r) => (isNum(r) ? String(r) : BLANK);
  const spokenReps = (r) => `${isNum(r) ? r : 'no'} reps`;
  // A weight in `units`: "95", "+20", "BW" or "—", and how it's read.
  const load = (weight, unit) => {
    if (noWeight) return { text: null, spoken: null };
    const shown = isNum(weight) && UNITS.includes(unit) ? displayWeight(weight, unit, units) : null;
    if (shown === null || (added && shown === 0)) {
      return added ? { text: 'BW', spoken: 'bodyweight' } : { text: BLANK, spoken: 'no weight' };
    }
    const sign = added ? '+' : '';
    return { text: `${sign}${formatWeight(shown, units)}`, spoken: `${added ? 'plus ' : ''}${formatWeight(shown, units)} ${UNIT_WORDS[units]}` };
  };

  const stage = (loaded, r) => (loaded.text === null ? reps(r) : `${loaded.text} × ${reps(r)}`);
  const spokenStage = (loaded, r) => (loaded.spoken === null ? spokenReps(r) : `${loaded.spoken}, ${spokenReps(r)}`);

  const mainLoad = load(set.weight, set.unit ?? units);
  const main = { load: mainLoad.text, reps: reps(set.reps) };
  const stages = [stage(mainLoad, set.reps)];
  const spoken = [spokenStage(mainLoad, set.reps)];
  for (const p of set.parts) {
    if (set.type === 'myo') {
      stages.push(reps(p.reps));
      spoken.push(spokenReps(p.reps));
    } else {
      const partLoad = load(p.weight, p.unit);
      stages.push(stage(partLoad, p.reps));
      spoken.push(spokenStage(partLoad, p.reps));
    }
  }
  return { stages, main, spoken: `${SET_TYPE_NAMES[set.type]}: ${spoken.join('; then ')}` };
}

// ── Helpers ─────────────────────────────────────────────────────────

function fillParts(parts, mainWeight, mainUnit) {
  if (!hasWeight(mainWeight) || !UNITS.includes(mainUnit)) return parts;
  let previous = { weight: mainWeight, unit: mainUnit };
  let changed = false;
  const filled = parts.map((p) => {
    let part = p;
    if (p.weight === null) {
      // The part before may be in the other unit: work in this part's.
      const unit = UNITS.includes(p.unit) ? p.unit : mainUnit;
      part = { ...p, unit, weight: dropWeight(displayWeight(previous.weight, previous.unit, unit), unit) };
      changed = true;
    }
    previous = part;
    return part;
  });
  return changed ? filled : parts;
}

function partIndex(set, partId) {
  const i = set.parts?.findIndex((p) => p.id === partId) ?? -1;
  if (i === -1) throw new Error(`No part "${partId}" in this set`);
  return i;
}

function checkType(type) {
  if (!SET_TYPES.includes(type)) throw new Error(`Unknown set type "${type}"`);
}

function checkPartCount(count) {
  if (count < PART_LIMITS.min || count > PART_LIMITS.max) {
    throw new Error(`A typed set needs ${PART_LIMITS.min}–${PART_LIMITS.max} parts, got ${count}`);
  }
}
