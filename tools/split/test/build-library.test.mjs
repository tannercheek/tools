import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  KINDS, EQUIPMENT, MUSCLES, MECHANICS, FORCES,
  normaliseEquipment, inferKind, regionFor, normaliseMuscles, knownValue,
  makeExercise, fromSource, fromExtra, buildLibrary, formatLibrary,
  cleanSteps, buildInstructions, formatInstructions,
} from '../scripts/build-library.mjs';

const readJson = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

// A minimal source row in free-exercise-db's shape.
const src = (over = {}) => ({
  id: 'Barbell_Curl',
  name: 'Barbell Curl',
  equipment: 'barbell',
  category: 'strength',
  primaryMuscles: ['biceps'],
  secondaryMuscles: ['forearms'],
  instructions: ['Curl it.'],
  images: ['Barbell_Curl/0.jpg'],
  ...over,
});

// ── normaliseEquipment ──────────────────────────────────────────────

test('normaliseEquipment maps every source value to a SPEC value', () => {
  const cases = {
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
  for (const [from, to] of Object.entries(cases)) {
    assert.equal(normaliseEquipment(from), to, from);
    assert.ok(EQUIPMENT.includes(to));
  }
});

test('normaliseEquipment treats no equipment as bodyweight', () => {
  assert.equal(normaliseEquipment(null), 'bodyweight');
  assert.equal(normaliseEquipment(undefined), 'bodyweight');
});

test('normaliseEquipment ignores case and spaces, and rejects unknowns', () => {
  assert.equal(normaliseEquipment('  Body Only '), 'bodyweight');
  assert.throws(() => normaliseEquipment('sled'), /Unknown source equipment "sled"/);
});

test('every equipment value in the pinned source is known', () => {
  const source = readJson('../scripts/source/exercises.json');
  for (const e of source) assert.doesNotThrow(() => normaliseEquipment(e.equipment), e.id);
});

// ── inferKind ───────────────────────────────────────────────────────

test('inferKind: cardio category → cardio, even with equipment', () => {
  assert.equal(inferKind(src({ category: 'cardio', equipment: 'machine' })), 'cardio');
  assert.equal(inferKind(src({ category: 'cardio', equipment: null })), 'cardio');
});

test('inferKind: body only or no equipment → bodyweight', () => {
  assert.equal(inferKind(src({ equipment: 'body only' })), 'bodyweight');
  assert.equal(inferKind(src({ equipment: null })), 'bodyweight');
});

test('inferKind: anything else → weighted', () => {
  for (const eq of ['barbell', 'dumbbell', 'kettlebells', 'cable', 'machine', 'bands', 'other']) {
    assert.equal(inferKind(src({ equipment: eq })), 'weighted', eq);
  }
  assert.equal(inferKind(src({ category: 'powerlifting' })), 'weighted');
});

// ── regionFor ───────────────────────────────────────────────────────

test('regionFor: the seven lower muscles → lower', () => {
  for (const m of ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors', 'lower back']) {
    assert.equal(regionFor([m]), 'lower', m);
  }
});

test('regionFor: every other canonical muscle → upper', () => {
  const lower = new Set(['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors', 'lower back']);
  for (const m of MUSCLES.filter((x) => !lower.has(x))) assert.equal(regionFor([m]), 'upper', m);
});

test('regionFor: with several primaries the first decides', () => {
  assert.equal(regionFor(['quadriceps', 'lats', 'middle back']), 'lower');
  assert.equal(regionFor(['lats', 'quadriceps']), 'upper');
});

test('regionFor: no primary muscle throws', () => {
  assert.throws(() => regionFor([]), /at least one primary/);
  assert.throws(() => regionFor(undefined), /at least one primary/);
});

// ── normaliseMuscles ────────────────────────────────────────────────

test('normaliseMuscles cleans case, spaces and duplicates', () => {
  assert.deepEqual(
    normaliseMuscles({ primary: [' Chest', 'chest'], secondary: ['Triceps', 'shoulders', 'triceps'] }),
    { primary: ['chest'], secondary: ['triceps', 'shoulders'] },
  );
});

test('normaliseMuscles drops a secondary muscle that is also primary', () => {
  assert.deepEqual(
    normaliseMuscles({ primary: ['quadriceps', 'glutes'], secondary: ['glutes', 'calves'] }),
    { primary: ['quadriceps', 'glutes'], secondary: ['calves'] },
  );
});

test('normaliseMuscles allows missing or empty secondary', () => {
  assert.deepEqual(normaliseMuscles({ primary: ['abdominals'] }), { primary: ['abdominals'], secondary: [] });
  assert.deepEqual(normaliseMuscles({ primary: ['abdominals'], secondary: [] }), { primary: ['abdominals'], secondary: [] });
});

test('normaliseMuscles rejects unknown muscles and an empty primary list', () => {
  assert.throws(() => normaliseMuscles({ primary: ['pecs'], secondary: [] }), /Unknown muscle "pecs"/);
  assert.throws(() => normaliseMuscles({ primary: ['chest'], secondary: ['delts'] }), /Unknown muscle "delts"/);
  assert.throws(() => normaliseMuscles({ primary: [], secondary: ['chest'] }), /At least one primary/);
  assert.throws(() => normaliseMuscles({ primary: 'chest' }), /must be a list/);
});

// ── knownValue: mechanic and force (step 12.6) ──────────────────────

test('knownValue keeps a known mechanic or force, cleaned', () => {
  assert.equal(knownValue('compound', MECHANICS), 'compound');
  assert.equal(knownValue('isolation', MECHANICS), 'isolation');
  for (const f of ['push', 'pull', 'static']) assert.equal(knownValue(f, FORCES), f);
  assert.equal(knownValue(' Push ', FORCES), 'push');
});

test('knownValue: missing → undefined', () => {
  assert.equal(knownValue(null, MECHANICS), undefined);
  assert.equal(knownValue(undefined, FORCES), undefined);
});

test('knownValue: unknown → undefined', () => {
  assert.equal(knownValue('hybrid', MECHANICS), undefined);
  assert.equal(knownValue('push-pull', FORCES), undefined);
  assert.equal(knownValue('', FORCES), undefined);
  assert.equal(knownValue(3, FORCES), undefined);
  assert.equal(knownValue('push', MECHANICS), undefined);
});

test('every mechanic and force in the pinned source is known or missing', () => {
  const source = readJson('../scripts/source/exercises.json');
  for (const e of source) {
    assert.ok(e.mechanic == null || MECHANICS.includes(e.mechanic), `${e.id} mechanic "${e.mechanic}"`);
    assert.ok(e.force == null || FORCES.includes(e.force), `${e.id} force "${e.force}"`);
  }
});

// ── makeExercise ────────────────────────────────────────────────────

const base = {
  id: 'X', name: 'Thing', kind: 'weighted', equipment: 'barbell',
  muscles: { primary: ['chest'], secondary: ['triceps'] },
};

test('makeExercise returns the SPEC §9 shape in a fixed key order', () => {
  const e = makeExercise(base);
  assert.deepEqual(Object.keys(e), ['id', 'name', 'kind', 'equipment', 'region', 'muscles']);
  assert.deepEqual(e, {
    id: 'X', name: 'Thing', kind: 'weighted', equipment: 'barbell', region: 'upper',
    muscles: { primary: ['chest'], secondary: ['triceps'] },
  });
});

test('makeExercise: cardio needs cardioShow, and only cardio may have it', () => {
  const cardio = { ...base, kind: 'cardio', muscles: { primary: ['quadriceps'] } };
  assert.equal(makeExercise({ ...cardio, cardioShow: 'pace' }).cardioShow, 'pace');
  assert.equal(makeExercise({ ...cardio, cardioShow: 'speed' }).cardioShow, 'speed');
  assert.throws(() => makeExercise(cardio), /cardio needs cardioShow/);
  assert.throws(() => makeExercise({ ...cardio, cardioShow: 'tempo' }), /cardio needs cardioShow/);
  assert.throws(() => makeExercise({ ...base, kind: 'timed', cardioShow: 'pace' }), /only for cardio/);
});

test('makeExercise: mechanic and force are optional and come last', () => {
  const cardio = { ...base, kind: 'cardio', cardioShow: 'pace', muscles: { primary: ['quadriceps'] } };
  const e = makeExercise({ ...cardio, mechanic: 'compound', force: 'push' });
  assert.deepEqual(Object.keys(e), ['id', 'name', 'kind', 'equipment', 'region', 'muscles', 'cardioShow', 'mechanic', 'force']);
  assert.deepEqual(Object.keys(makeExercise({ ...base, force: 'static' })),
    ['id', 'name', 'kind', 'equipment', 'region', 'muscles', 'force']);
  assert.throws(() => makeExercise({ ...base, mechanic: 'hybrid' }), /"X": unknown mechanic "hybrid"/);
  assert.throws(() => makeExercise({ ...base, force: 'twist' }), /"X": unknown force "twist"/);
});

test('makeExercise rejects bad kind, equipment, name or muscles', () => {
  assert.throws(() => makeExercise({ ...base, kind: 'static' }), /"X": unknown kind "static"/);
  assert.throws(() => makeExercise({ ...base, equipment: 'kettlebells' }), /unknown equipment "kettlebells"/);
  assert.throws(() => makeExercise({ ...base, equipment: null }), /unknown equipment/);
  assert.throws(() => makeExercise({ ...base, name: '  ' }), /name is missing/);
  assert.throws(() => makeExercise({ ...base, muscles: { primary: [] } }), /"X": At least one primary/);
});

// ── fromSource / fromExtra ──────────────────────────────────────────

test('fromSource keeps only id, name, kind, equipment, region and muscles', () => {
  assert.deepEqual(fromSource(src()), {
    id: 'Barbell_Curl', name: 'Barbell Curl', kind: 'weighted', equipment: 'barbell', region: 'upper',
    muscles: { primary: ['biceps'], secondary: ['forearms'] },
  });
});

test('fromSource applies every override', () => {
  const e = fromSource(
    src({ id: 'Dips_-_Chest_Version', name: 'Dips - Chest Version', equipment: 'other', primaryMuscles: ['chest'] }),
    { name: 'Chest Dip', kind: 'bodyweight', equipment: 'bodyweight' },
  );
  assert.equal(e.name, 'Chest Dip');
  assert.equal(e.kind, 'bodyweight');
  assert.equal(e.equipment, 'bodyweight');
});

test('fromSource: a muscles override replaces both lists and can change the region', () => {
  const e = fromSource(
    src({ id: 'Rowing_Stationary', category: 'cardio', equipment: 'machine', primaryMuscles: ['quadriceps'], secondaryMuscles: ['biceps'] }),
    { cardioShow: 'speed', muscles: { primary: ['lats'], secondary: [] } },
  );
  assert.deepEqual(e.muscles, { primary: ['lats'], secondary: [] });
  assert.equal(e.region, 'upper');
  assert.equal(e.kind, 'cardio');
  assert.equal(e.cardioShow, 'speed');
});

test('fromSource: a kind override away from cardio drops the cardioShow need', () => {
  const e = fromSource(src({ category: 'cardio', equipment: 'other' }), { kind: 'timed' });
  assert.equal(e.kind, 'timed');
  assert.equal('cardioShow' in e, false);
});

test('fromSource rejects unknown override keys and stretches', () => {
  assert.throws(() => fromSource(src(), { reps: 5 }), /unknown override "reps"/);
  assert.throws(() => fromSource(src({ category: 'stretching' })), /stretches aren't kept/);
});

test('fromSource takes a known mechanic and force from the source', () => {
  const e = fromSource(src({ mechanic: 'isolation', force: 'pull' }));
  assert.equal(e.mechanic, 'isolation');
  assert.equal(e.force, 'pull');
});

test('fromSource leaves out a missing or unknown mechanic or force', () => {
  const missing = fromSource(src({ mechanic: null, force: null }));
  assert.equal('mechanic' in missing, false);
  assert.equal('force' in missing, false);
  const unknown = fromSource(src({ mechanic: 'hybrid', force: 'twist' }));
  assert.equal('mechanic' in unknown, false);
  assert.equal('force' in unknown, false);
});

test('fromSource: picks can\'t override mechanic or force', () => {
  assert.throws(() => fromSource(src(), { mechanic: 'compound' }), /unknown override "mechanic"/);
  assert.throws(() => fromSource(src(), { force: 'push' }), /unknown override "force"/);
});

test('fromSource: a pick may set "instructions": null, and nothing else', () => {
  assert.deepEqual(fromSource(src(), { instructions: null }), fromSource(src()));
  assert.throws(() => fromSource(src(), { instructions: ['Do it.'] }), /"instructions" can only be null/);
  assert.throws(() => fromSource(src(), { instructions: false }), /"instructions" can only be null/);
});

test('fromExtra may give mechanic and force, checked', () => {
  const extra = { name: 'Dead Hang', kind: 'timed', equipment: 'bodyweight', muscles: { primary: ['forearms'] } };
  const e = fromExtra('Dead_Hang', { ...extra, mechanic: 'isolation', force: 'static' });
  assert.equal(e.mechanic, 'isolation');
  assert.equal(e.force, 'static');
  assert.equal('mechanic' in fromExtra('Dead_Hang', extra), false);
  assert.throws(() => fromExtra('Dead_Hang', { ...extra, mechanic: 'Compound' }), /unknown mechanic "Compound"/);
  assert.throws(() => fromExtra('Dead_Hang', { ...extra, force: 'hold' }), /unknown force "hold"/);
  assert.throws(() => fromExtra('Dead_Hang', { ...extra, instructions: null }), /unknown override "instructions"/);
});

test('fromExtra needs name, kind, equipment and muscles', () => {
  const extra = { name: 'Dead Hang', kind: 'timed', equipment: 'bodyweight', muscles: { primary: ['forearms'], secondary: ['lats'] } };
  assert.deepEqual(fromExtra('Dead_Hang', extra), {
    id: 'Dead_Hang', name: 'Dead Hang', kind: 'timed', equipment: 'bodyweight', region: 'upper',
    muscles: { primary: ['forearms'], secondary: ['lats'] },
  });
  for (const key of ['name', 'kind', 'equipment', 'muscles']) {
    const { [key]: _, ...missing } = extra;
    assert.throws(() => fromExtra('Dead_Hang', missing), new RegExp(`${key} is missing`), key);
  }
});

// ── buildLibrary ────────────────────────────────────────────────────

const tinySource = [
  src(),
  src({ id: 'Plank', name: 'Plank', equipment: 'body only', primaryMuscles: ['abdominals'], secondaryMuscles: [] }),
  src({ id: 'Unpicked', name: 'Unpicked' }),
];

test('buildLibrary keeps only picks plus extras, sorted by name', () => {
  const lib = buildLibrary(tinySource, {
    picks: { Plank: { kind: 'timed' }, Barbell_Curl: {} },
    extras: { Wall_Sit: { name: 'Wall Sit', kind: 'timed', equipment: 'bodyweight', muscles: { primary: ['quadriceps'] } } },
  });
  assert.deepEqual(lib.map((e) => e.id), ['Barbell_Curl', 'Plank', 'Wall_Sit']);
  assert.equal(lib[1].kind, 'timed');
});

test('buildLibrary throws on a missing pick, a clashing extra or a duplicate name', () => {
  assert.throws(() => buildLibrary(tinySource, { picks: { Nope: {} } }), /Pick "Nope" isn't in the source/);
  assert.throws(
    () => buildLibrary(tinySource, { picks: {}, extras: { Plank: { name: 'P', kind: 'timed', equipment: 'bodyweight', muscles: { primary: ['abdominals'] } } } }),
    /clashes with a source id/,
  );
  assert.throws(
    () => buildLibrary(tinySource, { picks: { Barbell_Curl: {}, Plank: { name: 'barbell curl' } } }),
    /Duplicate name/,
  );
});

test('formatLibrary writes one exercise per line and round-trips', () => {
  const lib = buildLibrary(tinySource, { picks: { Plank: {}, Barbell_Curl: {} } });
  const text = formatLibrary(lib);
  assert.equal(text.split('\n').length, lib.length + 3); // [, rows…, ], trailing newline
  assert.deepEqual(JSON.parse(text), lib);
});

// ── instructions (step 12.6) ────────────────────────────────────────

test('cleanSteps trims and drops empty steps', () => {
  assert.deepEqual(cleanSteps(['  Stand tall. ', '', '   ', 'Lift.\n']), ['Stand tall.', 'Lift.']);
  assert.deepEqual(cleanSteps([]), []);
  assert.deepEqual(cleanSteps(undefined), []);
  assert.deepEqual(cleanSteps(['Ok.', null, 4]), ['Ok.']);
});

test('cleanSteps takes off a leading step number, and only that', () => {
  assert.deepEqual(cleanSteps(['6. Repeat this motion.', ' 12) Rest. ', '3.  Breathe.']), ['Repeat this motion.', 'Rest.', 'Breathe.']);
  assert.deepEqual(
    cleanSteps(['3 sets of 10.', '90-degree angle.', '1.5 times as wide.', 'Do 2. Then rest.', '1.Lift.']),
    ['3 sets of 10.', '90-degree angle.', '1.5 times as wide.', 'Do 2. Then rest.', '1.Lift.'],
  );
  // Only a number: nothing left, so dropped.
  assert.deepEqual(cleanSteps(['7. ', '8)', ' 9.']), []);
});

const stepsSource = [
  src({ id: 'Barbell_Curl', instructions: [' Grip the bar. ', '', 'Curl it.'] }),
  src({ id: 'Plank', name: 'Plank', instructions: ['Hold it.'] }),
  src({ id: 'Abs', name: 'Abs', instructions: ['   ', ''] }),
  src({ id: 'Trail', name: 'Trail', instructions: ['Running or hiking on trails…'] }),
  src({ id: 'Unpicked', name: 'Unpicked', instructions: ['Nope.'] }),
];

test('buildInstructions: { id: [steps] } for picks, in id order, trimmed', () => {
  const out = buildInstructions(stepsSource, {
    picks: { Plank: {}, Barbell_Curl: {}, Abs: {}, Trail: { name: 'Outdoor Run', instructions: null } },
    extras: { Dead_Hang: { name: 'Dead Hang', kind: 'timed', equipment: 'bodyweight', muscles: { primary: ['forearms'] } } },
  });
  assert.deepEqual(out, {
    Barbell_Curl: ['Grip the bar.', 'Curl it.'],
    Plank: ['Hold it.'],
  });
  assert.deepEqual(Object.keys(out), ['Barbell_Curl', 'Plank']);
});

test('buildInstructions: a dropped pick, one with no steps, extras and unpicked ids are left out', () => {
  const out = buildInstructions(stepsSource, {
    picks: { Trail: { instructions: null }, Abs: {} },
    extras: { Dead_Hang: { name: 'Dead Hang', kind: 'timed', equipment: 'bodyweight', muscles: { primary: ['forearms'] } } },
  });
  assert.deepEqual(out, {});
});

test('formatInstructions writes one exercise per line and round-trips', () => {
  const steps = { A: ['One.', 'Two.'], B: ['"Quoted" step.'] };
  const text = formatInstructions(steps);
  assert.equal(text.split('\n').length, 2 + 3); // {, rows…, }, trailing newline
  assert.deepEqual(JSON.parse(text), steps);
  assert.equal(formatInstructions({}), '{}\n');
});

// ── the generated file ──────────────────────────────────────────────

const library = readJson('../data/library.json');
const picksFile = readJson('../scripts/library-picks.json');

test('data/library.json is exactly what the script builds (not hand-edited, not stale)', () => {
  const source = readJson('../scripts/source/exercises.json');
  const built = formatLibrary(buildLibrary(source, picksFile));
  assert.equal(readFileSync(new URL('../data/library.json', import.meta.url), 'utf8'), built);
});

test('data/library.json count matches the picks plus extras', () => {
  const expected = Object.keys(picksFile.picks).length + Object.keys(picksFile.extras).length;
  assert.equal(library.length, expected);
  assert.equal(new Set(library.map((e) => e.id)).size, expected);
});

test('every entry has a kind, a region, at least one primary muscle and valid equipment', () => {
  for (const e of library) {
    assert.ok(KINDS.includes(e.kind), `${e.id} kind`);
    assert.ok(['upper', 'lower'].includes(e.region), `${e.id} region`);
    assert.ok(e.muscles.primary.length >= 1, `${e.id} primary`);
    assert.ok(EQUIPMENT.includes(e.equipment), `${e.id} equipment`);
    for (const m of [...e.muscles.primary, ...e.muscles.secondary]) assert.ok(MUSCLES.includes(m), `${e.id} ${m}`);
    assert.equal(e.kind === 'cardio', 'cardioShow' in e, `${e.id} cardioShow`);
  }
});

test('library.json only gains mechanic and force: no images or instructions', () => {
  const keys = ['id', 'name', 'kind', 'equipment', 'region', 'muscles', 'cardioShow', 'mechanic', 'force'];
  for (const e of library) {
    assert.deepEqual(Object.keys(e).filter((k) => !keys.includes(k)), [], e.id);
    if ('mechanic' in e) assert.ok(MECHANICS.includes(e.mechanic), `${e.id} mechanic`);
    if ('force' in e) assert.ok(FORCES.includes(e.force), `${e.id} force`);
  }
});

// ── data/instructions.json (step 12.6) ──────────────────────────────

const instructions = readJson('../data/instructions.json');

test('data/instructions.json is exactly what the script builds (not hand-edited, not stale)', () => {
  const source = readJson('../scripts/source/exercises.json');
  const built = formatInstructions(buildInstructions(source, picksFile));
  assert.equal(readFileSync(new URL('../data/instructions.json', import.meta.url), 'utf8'), built);
});

test('data/instructions.json: picks only, each a list of trimmed, non-empty steps', () => {
  for (const [id, steps] of Object.entries(instructions)) {
    assert.ok(Object.hasOwn(picksFile.picks, id), `${id} is a pick`);
    assert.ok(Array.isArray(steps) && steps.length > 0, `${id} has steps`);
    for (const s of steps) {
      assert.ok(typeof s === 'string' && s !== '' && s === s.trim(), `${id}: "${s}"`);
      assert.doesNotMatch(s, /^\d+[.)]\s/, `${id}: numbered "${s}"`);
    }
  }
  for (const id of Object.keys(picksFile.extras)) assert.equal(id in instructions, false, `extra ${id}`);
});

test('data/instructions.json leaves out every pick with "instructions": null', () => {
  for (const [id, pick] of Object.entries(picksFile.picks)) {
    if (pick.instructions === null) assert.equal(id in instructions, false, id);
  }
});
