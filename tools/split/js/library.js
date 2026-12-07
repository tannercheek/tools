// Split — the exercise library: built-in + custom, search, filters and the
// options each filter still offers (SPEC §3 Library, §9 Exercise shape).
// Pure: no DOM, storage, clock or randomness. New ids come in through `ids`.
//
// Filters: { query: string, equipment: string[], muscle: string | null }
//   equipment  multi-select; empty means "any". An exercise with no
//              equipment (a custom one left blank) always passes.
//   muscle     single select on primary muscles; null means "all".
//
// The lists below match scripts/build-library.mjs (a test checks); that
// script reads files with node:fs, so the browser can't import it.

import { KINDS } from './model.js';

// Equipment in the order the chips show it (DESIGN §8 Library sheet, plus
// SPEC §9's "ez bar" after barbell).
export const EQUIPMENT = Object.freeze([
  'barbell', 'ez bar', 'dumbbell', 'cable', 'machine', 'bodyweight', 'kettlebell', 'bands', 'other',
]);

export const EQUIPMENT_LABELS = Object.freeze({
  barbell: 'Barbell',
  'ez bar': 'EZ bar',
  dumbbell: 'Dumbbell',
  cable: 'Cable',
  machine: 'Machine',
  bodyweight: 'Bodyweight',
  kettlebell: 'Kettlebell',
  bands: 'Band',
  other: 'Other',
});

// The 17 canonical muscles (SPEC §8), alphabetical.
export const MUSCLES = Object.freeze([
  'abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'chest', 'forearms', 'glutes',
  'hamstrings', 'lats', 'lower back', 'middle back', 'neck', 'quadriceps', 'shoulders', 'traps', 'triceps',
]);

// Region is lower for these primary muscles, else upper (SPEC §9).
export const LOWER_MUSCLES = Object.freeze([
  'quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors', 'lower back',
]);

// 'lower back' → 'Lower back'
export const muscleLabel = (muscle) => muscle.charAt(0).toUpperCase() + muscle.slice(1);
export const equipmentLabel = (equipment) => EQUIPMENT_LABELS[equipment] ?? '';

export const regionFor = (primaryMuscle) => (LOWER_MUSCLES.includes(primaryMuscle) ? 'lower' : 'upper');

// The library's mechanic and force, as the caption names them (SPEC §9,
// phase 12).
export const MECHANIC_LABELS = Object.freeze({ compound: 'Compound', isolation: 'Isolation' });
export const FORCE_LABELS = Object.freeze({ push: 'Push', pull: 'Pull', static: 'Static' });

// What Exercise settings shows about an exercise (SPEC §3 Plan, DESIGN §8
// Plan [12]):
//   primary, secondary: muscle names, alphabetical. A muscle listed as both
//                       counts as primary only.
//   facts:              equipment, mechanic, force, in that order, as labels,
//                       whichever it has ("Barbell", "Compound", "Push").
// A custom exercise has no mechanic or force, so only its equipment shows.
export function exerciseDetails(exercise) {
  const sorted = (list) => [...new Set(Array.isArray(list) ? list : [])].sort(collator.compare);
  const primary = sorted(exercise?.muscles?.primary);
  const secondary = sorted(exercise?.muscles?.secondary).filter((m) => !primary.includes(m));
  const label = (labels, value) => (Object.hasOwn(labels, value ?? '') ? labels[value] : '');
  const facts = [
    label(EQUIPMENT_LABELS, exercise?.equipment),
    label(MECHANIC_LABELS, exercise?.mechanic),
    label(FORCE_LABELS, exercise?.force),
  ].filter(Boolean);
  return { primary, secondary, facts };
}

// "Chest · Barbell"; "Quadriceps, Glutes · Barbell"; "Chest" with no equipment.
export function exerciseSubline(exercise) {
  const muscles = exercise.muscles.primary.map(muscleLabel).join(', ');
  return [muscles, equipmentLabel(exercise.equipment)].filter(Boolean).join(' · ');
}

// ── Merge ───────────────────────────────────────────────────────────

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const byName = (a, b) => collator.compare(a.name, b.name) || collator.compare(a.id, b.id);

// What the Library sheet lists: built-in + custom, hidden ones left out,
// sorted by name. Custom exercises sit among the built-in ones.
export function mergeLibrary(builtIn, custom = []) {
  return [...builtIn, ...custom.filter((e) => !e.hidden)].sort(byName);
}

// Every exercise by id, hidden ones included, so history and plans can
// still show a hidden exercise's name.
export function exerciseIndex(builtIn, custom = []) {
  return new Map([...builtIn, ...custom].map((e) => [e.id, e]));
}

// ── Search and filters ──────────────────────────────────────────────

export const NO_FILTERS = Object.freeze({ query: '', equipment: Object.freeze([]), muscle: null });

// Lowercase, accents off, punctuation to spaces: "Pull-Up" → "pull up".
function normalise(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Every word of the query appears in the name, or the query with spaces
// removed appears in the name with spaces removed ("pullup" finds
// "Pull-Up"). An empty query matches everything.
export function matchesQuery(exercise, query) {
  const q = normalise(query);
  if (!q) return true;
  const name = normalise(exercise.name);
  if (q.split(' ').every((word) => name.includes(word))) return true;
  return name.replace(/ /g, '').includes(q.replace(/ /g, ''));
}

export function matchesEquipment(exercise, equipment = []) {
  return equipment.length === 0 || exercise.equipment == null || equipment.includes(exercise.equipment);
}

export function matchesMuscle(exercise, muscle) {
  return !muscle || exercise.muscles.primary.includes(muscle);
}

// The exercises that pass all three filters, in list order.
export function filterLibrary(exercises, filters = NO_FILTERS) {
  const { query = '', equipment = [], muscle = null } = filters;
  return exercises.filter((e) =>
    matchesQuery(e, query) && matchesEquipment(e, equipment) && matchesMuscle(e, muscle));
}

// The chips each filter offers, with counts (SPEC §3: "each filter only
// offers options that still have results under the other filter").
//   equipment: for each piece, how many exercises match the search + muscle
//              filter and use it. Listed when the count is above 0 or the
//              piece is selected (so it can be turned off).
//   muscles:   for each muscle, how many match the search + equipment
//              filter with it as a primary muscle. Same listing rule.
//   all:       how many match the search + equipment filter (the "All" chip).
export function filterOptions(exercises, filters = NO_FILTERS) {
  const { query = '', equipment = [], muscle = null } = filters;
  const searched = exercises.filter((e) => matchesQuery(e, query));

  const equipmentCounts = new Map();
  for (const e of searched) {
    if (e.equipment != null && matchesMuscle(e, muscle)) {
      equipmentCounts.set(e.equipment, (equipmentCounts.get(e.equipment) ?? 0) + 1);
    }
  }

  const muscleCounts = new Map();
  let all = 0;
  for (const e of searched) {
    if (!matchesEquipment(e, equipment)) continue;
    all += 1;
    for (const m of new Set(e.muscles.primary)) muscleCounts.set(m, (muscleCounts.get(m) ?? 0) + 1);
  }

  const option = (counts, selected) => (id) => ({ id, count: counts.get(id) ?? 0, selected: selected(id) });
  const shown = (o) => o.count > 0 || o.selected;
  return {
    equipment: EQUIPMENT.map(option(equipmentCounts, (id) => equipment.includes(id))).filter(shown),
    muscles: MUSCLES.map(option(muscleCounts, (id) => id === muscle)).filter(shown),
    all,
  };
}

// Add or remove one piece of equipment, kept in EQUIPMENT order.
export function toggleEquipment(equipment, piece) {
  const next = equipment.includes(piece) ? equipment.filter((e) => e !== piece) : [...equipment, piece];
  return EQUIPMENT.filter((e) => next.includes(e));
}

// Filters that show `exercise`: search and muscle cleared, and its
// equipment added to the selection if the selection would hide it. Used
// after making a new exercise, so it's in the list straight away.
export function filtersShowing(exercise, filters = NO_FILTERS) {
  const equipment = matchesEquipment(exercise, filters.equipment ?? [])
    ? [...(filters.equipment ?? [])]
    : toggleEquipment(filters.equipment, exercise.equipment);
  return { query: '', equipment, muscle: null };
}

// ── Custom exercises ────────────────────────────────────────────────

// Problems with a New exercise form, as { field: message }; empty when it
// can be saved. Name and primary muscle are required (SPEC §3).
export function customExerciseErrors({ name, primary, kind = 'weighted', equipment = null } = {}) {
  const errors = {};
  if (!String(name ?? '').trim()) errors.name = 'Enter a name.';
  if (!MUSCLES.includes(primary)) errors.primary = 'Pick a muscle.';
  if (!KINDS.includes(kind)) errors.kind = `Unknown kind "${kind}".`;
  if (equipment !== null && !EQUIPMENT.includes(equipment)) errors.equipment = `Unknown equipment "${equipment}".`;
  return errors;
}

// A custom exercise in the SPEC §9 shape. Kind defaults to weighted;
// equipment is optional (null). Throws if the form isn't valid.
export function createCustomExercise(ids, { name, primary, kind = 'weighted', equipment = null } = {}) {
  const errors = customExerciseErrors({ name, primary, kind, equipment });
  const problems = Object.values(errors);
  if (problems.length > 0) throw new Error(problems.join(' '));
  return {
    id: ids.custom(),
    name: String(name).trim().replace(/\s+/g, ' '),
    kind,
    equipment,
    region: regionFor(primary),
    muscles: { primary: [primary], secondary: [] },
    custom: true,
  };
}

// Whether anything refers to an exercise: a slot in any routine, an entry
// in a finished session, or the session in progress.
export function isExerciseUsed(exerciseId, { routines = [], sessions = [], active = null } = {}) {
  const inSlots = routines.some((r) => r.workouts.some((w) => w.slots.some((s) => s.exerciseId === exerciseId)));
  const inSession = (s) => Boolean(s?.entries.some((e) => e.exerciseId === exerciseId));
  return inSlots || inSession(active) || sessions.some(inSession);
}

// Delete a custom exercise. One that's in use is hidden instead, so plans
// and history keep its name (SPEC §3). Returns the new customExercises.
export function removeCustomExercise(customExercises, exerciseId, used) {
  if (!customExercises.some((e) => e.id === exerciseId)) {
    throw new Error(`No custom exercise "${exerciseId}"`);
  }
  if (!used) return customExercises.filter((e) => e.id !== exerciseId);
  return customExercises.map((e) => (e.id === exerciseId ? { ...e, hidden: true } : e));
}
