// Split — build data/library.json and data/instructions.json from the
// pinned free-exercise-db copy.
//
//   node tools/split/scripts/build-library.mjs
//
// Reads scripts/source/exercises.json and scripts/library-picks.json and
// writes data/library.json in the SPEC §9 exercise shape (with the source's
// mechanic and force, phase 12), and the source's steps to
// data/instructions.json, { [id]: [steps] } (SPEC §9 Mechanics and
// instructions). No images. Never hand-edit either file: change the picks
// and re-run.
//
// Everything above main() is pure and exported for test/build-library.test.mjs.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const KINDS = ['weighted', 'bodyweight', 'timed', 'cardio'];

// SPEC §9 normalised equipment.
export const EQUIPMENT = [
  'barbell', 'dumbbell', 'kettlebell', 'cable', 'machine',
  'bands', 'ez bar', 'bodyweight', 'other',
];

// SPEC §8: the library's 17 muscle names are canonical.
export const MUSCLES = [
  'abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'chest',
  'forearms', 'glutes', 'hamstrings', 'lats', 'lower back', 'middle back',
  'neck', 'quadriceps', 'shoulders', 'traps', 'triceps',
];

// SPEC §9 region: lower if the primary muscle is one of these.
export const LOWER_MUSCLES = [
  'quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors', 'lower back',
];

export const CARDIO_SHOW = ['pace', 'speed'];

// SPEC §9 (phase 12): the source's values, kept when known.
export const MECHANICS = ['compound', 'isolation'];
export const FORCES = ['push', 'pull', 'static'];

const OVERRIDE_KEYS = ['kind', 'name', 'cardioShow', 'equipment', 'muscles'];
// A pick may also drop its source steps with "instructions": null.
const PICK_KEYS = [...OVERRIDE_KEYS, 'instructions'];
// An extra may also give mechanic and force.
const EXTRA_KEYS = [...OVERRIDE_KEYS, 'mechanic', 'force'];

// Source equipment → SPEC equipment. The source uses null for no equipment
// (decline push-up, inverted row, walking lunge, trail running).
const SOURCE_EQUIPMENT = {
  'barbell': 'barbell',
  'dumbbell': 'dumbbell',
  'kettlebells': 'kettlebell',
  'cable': 'cable',
  'machine': 'machine',
  'bands': 'bands',
  'e-z curl bar': 'ez bar',
  'body only': 'bodyweight',
  'medicine ball': 'other',
  'exercise ball': 'other',
  'foam roll': 'other',
  'other': 'other',
};

export function normaliseEquipment(sourceEquipment) {
  if (sourceEquipment == null) return 'bodyweight';
  const key = String(sourceEquipment).trim().toLowerCase();
  if (!Object.hasOwn(SOURCE_EQUIPMENT, key)) {
    throw new Error(`Unknown source equipment "${sourceEquipment}"`);
  }
  return SOURCE_EQUIPMENT[key];
}

// Kind when the picks don't override it: the source's cardio category is
// cardio; no equipment is bodyweight; everything else is weighted.
export function inferKind(source) {
  if (source.category === 'cardio') return 'cardio';
  if (normaliseEquipment(source.equipment) === 'bodyweight') return 'bodyweight';
  return 'weighted';
}

// A source mechanic or force, when it's one of `known`: trimmed and
// lower-cased. Missing (null in the source) or unknown → undefined, so the
// exercise goes without it (SPEC §9: "when the source has a known value").
export function knownValue(value, known) {
  if (typeof value !== 'string') return undefined;
  const v = value.trim().toLowerCase();
  return known.includes(v) ? v : undefined;
}

// SPEC §9: decided by the primary muscle. With several primaries (cardio
// overrides), the first one listed decides.
export function regionFor(primary) {
  if (!Array.isArray(primary) || primary.length === 0) {
    throw new Error('Region needs at least one primary muscle');
  }
  return LOWER_MUSCLES.includes(primary[0]) ? 'lower' : 'upper';
}

// Lower-case, trim, check against the canonical list, drop duplicates, and
// drop any secondary muscle that is already primary.
export function normaliseMuscles({ primary, secondary } = {}) {
  const clean = (list, label) => {
    if (!Array.isArray(list)) throw new Error(`${label} muscles must be a list`);
    const out = [];
    for (const raw of list) {
      const m = String(raw).trim().toLowerCase();
      if (!MUSCLES.includes(m)) throw new Error(`Unknown muscle "${raw}"`);
      if (!out.includes(m)) out.push(m);
    }
    return out;
  };
  const p = clean(primary, 'Primary');
  if (p.length === 0) throw new Error('At least one primary muscle is needed');
  const s = clean(secondary ?? [], 'Secondary').filter((m) => !p.includes(m));
  return { primary: p, secondary: s };
}

// Builds one exercise in the SPEC §9 shape and checks it. Key order is fixed
// so the output diffs cleanly. mechanic and force are optional and come last.
export function makeExercise({ id, name, kind, equipment, muscles, cardioShow, mechanic, force }) {
  const where = `"${id}"`;
  if (typeof id !== 'string' || id === '') throw new Error('Exercise id is missing');
  if (typeof name !== 'string' || name.trim() === '') throw new Error(`${where}: name is missing`);
  if (!KINDS.includes(kind)) throw new Error(`${where}: unknown kind "${kind}"`);
  if (!EQUIPMENT.includes(equipment)) throw new Error(`${where}: unknown equipment "${equipment}"`);

  let m;
  try { m = normaliseMuscles(muscles); } catch (err) { throw new Error(`${where}: ${err.message}`); }

  const exercise = {
    id,
    name: name.trim(),
    kind,
    equipment,
    region: regionFor(m.primary),
    muscles: m,
  };

  if (kind === 'cardio') {
    if (!CARDIO_SHOW.includes(cardioShow)) {
      throw new Error(`${where}: cardio needs cardioShow "pace" or "speed"`);
    }
    exercise.cardioShow = cardioShow;
  } else if (cardioShow !== undefined) {
    throw new Error(`${where}: cardioShow is only for cardio`);
  }

  if (mechanic !== undefined) {
    if (!MECHANICS.includes(mechanic)) throw new Error(`${where}: unknown mechanic "${mechanic}"`);
    exercise.mechanic = mechanic;
  }
  if (force !== undefined) {
    if (!FORCES.includes(force)) throw new Error(`${where}: unknown force "${force}"`);
    exercise.force = force;
  }
  return exercise;
}

function checkKeys(id, override, allowed) {
  for (const key of Object.keys(override)) {
    if (!allowed.includes(key)) throw new Error(`"${id}": unknown override "${key}"`);
  }
}

// A pick's "instructions" can only be null (drop the source's steps).
function checkPick(id, override) {
  checkKeys(id, override, PICK_KEYS);
  if (Object.hasOwn(override, 'instructions') && override.instructions !== null) {
    throw new Error(`"${id}": "instructions" can only be null`);
  }
}

// A picked source exercise with its overrides applied. mechanic and force
// come from the source when it has a known value.
export function fromSource(source, override = {}) {
  checkPick(source.id, override);
  if (source.category === 'stretching') {
    throw new Error(`"${source.id}": stretches aren't kept`);
  }
  return makeExercise({
    id: source.id,
    name: override.name ?? source.name,
    kind: override.kind ?? inferKind(source),
    equipment: override.equipment ?? normaliseEquipment(source.equipment),
    muscles: override.muscles ?? {
      primary: source.primaryMuscles,
      secondary: source.secondaryMuscles,
    },
    cardioShow: override.cardioShow,
    mechanic: knownValue(source.mechanic, MECHANICS),
    force: knownValue(source.force, FORCES),
  });
}

// An extra entry the source lacks. Everything must be given, except
// mechanic and force, which are optional (and checked, since they're typed).
export function fromExtra(id, extra) {
  checkKeys(id, extra, EXTRA_KEYS);
  for (const key of ['name', 'kind', 'equipment', 'muscles']) {
    if (extra[key] === undefined) throw new Error(`Extra "${id}": ${key} is missing`);
  }
  return makeExercise({ id, ...extra });
}

// The whole library, sorted by name. Throws on any id that's missing,
// duplicated or clashes, and on duplicate names.
export function buildLibrary(sourceList, picksFile) {
  const byId = new Map(sourceList.map((e) => [e.id, e]));
  const picks = picksFile.picks ?? {};
  const extras = picksFile.extras ?? {};

  const out = [];
  for (const [id, override] of Object.entries(picks)) {
    const source = byId.get(id);
    if (!source) throw new Error(`Pick "${id}" isn't in the source`);
    out.push(fromSource(source, override));
  }
  for (const [id, extra] of Object.entries(extras)) {
    if (byId.has(id)) throw new Error(`Extra "${id}" clashes with a source id; make it a pick`);
    if (Object.hasOwn(picks, id)) throw new Error(`Extra "${id}" is also a pick`);
    out.push(fromExtra(id, extra));
  }

  const names = new Map();
  for (const e of out) {
    const key = e.name.toLowerCase();
    if (names.has(key)) throw new Error(`Duplicate name "${e.name}" (${names.get(key)}, ${e.id})`);
    names.set(key, e.id);
  }

  return out.sort((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id, 'en'));
}

// One exercise per line, so a changed pick shows up as a one-line diff.
export function formatLibrary(library) {
  return `[\n${library.map((e) => `  ${JSON.stringify(e)}`).join(',\n')}\n]\n`;
}

// A source exercise's steps: trimmed, with a leading step number ("6. ",
// "6) ") taken off, since the app numbers them, and empty ones dropped (a
// step that's only a number is empty). A number not followed by "." or ")"
// and a space ("3 sets", "90-degree", "1.5 times") is part of the step.
export function cleanSteps(steps) {
  if (!Array.isArray(steps)) return [];
  return steps
    .filter((s) => typeof s === 'string')
    .map((s) => s.trim().replace(/^\d+[.)](\s+|$)/, '').trim())
    .filter((s) => s !== '');
}

// data/instructions.json: { [id]: [steps] } for every pick with steps left,
// keyed in id order. A pick with "instructions": null is left out, and so
// is one whose source has no steps. Extras have no source, so no steps.
// Call after buildLibrary, which checks the picks.
export function buildInstructions(sourceList, picksFile) {
  const byId = new Map(sourceList.map((e) => [e.id, e]));
  const out = {};
  for (const id of Object.keys(picksFile.picks ?? {}).sort((a, b) => a.localeCompare(b, 'en'))) {
    if (picksFile.picks[id]?.instructions === null) continue;
    const steps = cleanSteps(byId.get(id)?.instructions);
    if (steps.length > 0) out[id] = steps;
  }
  return out;
}

// One exercise per line, as formatLibrary.
export function formatInstructions(instructions) {
  const rows = Object.entries(instructions).map(([id, steps]) => `  ${JSON.stringify(id)}: ${JSON.stringify(steps)}`);
  return rows.length === 0 ? '{}\n' : `{\n${rows.join(',\n')}\n}\n`;
}

function main() {
  const here = (p) => new URL(p, import.meta.url);
  const source = JSON.parse(readFileSync(here('./source/exercises.json'), 'utf8'));
  const picks = JSON.parse(readFileSync(here('./library-picks.json'), 'utf8'));
  const library = buildLibrary(source, picks);
  const outPath = here('../data/library.json');
  writeFileSync(outPath, formatLibrary(library));
  const instructions = buildInstructions(source, picks);
  const stepsPath = here('../data/instructions.json');
  writeFileSync(stepsPath, formatInstructions(instructions));

  const count = (key) => library.reduce((acc, e) => {
    const v = e[key] ?? 'none';
    return { ...acc, [v]: (acc[v] ?? 0) + 1 };
  }, {});
  console.log(`Wrote ${library.length} exercises to ${fileURLToPath(outPath)}`);
  console.log('  kind:', count('kind'));
  console.log('  region:', count('region'));
  console.log('  equipment:', count('equipment'));
  console.log('  mechanic:', count('mechanic'));
  console.log('  force:', count('force'));
  console.log(`Wrote steps for ${Object.keys(instructions).length} exercises to ${fileURLToPath(stepsPath)}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
