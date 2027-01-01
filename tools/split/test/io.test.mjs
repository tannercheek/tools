import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SCHEMA, defaultSettings } from '../js/model.js';
import {
  APP, exportFileName, buildExport, parseImport, importError, importCounts, importLine, importedLine, importPlan,
} from '../js/io.js';
import { setWorkoutEmoji } from '../js/plan.js';

// Local-time timestamps, so dates and months don't shift with the machine's timezone.
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString();
const EXPORTED_AT = at(2026, 11, 26, 9);

// Small but complete SPEC §9 shapes, with fixed ids.
function set(id, extra = {}) {
  return {
    id,
    target: { weight: 135, reps: 5, seconds: null, distance: null, amrap: false },
    weight: 135, unit: 'lb', reps: 5, seconds: null, distance: null,
    effort: null, done: true, doneAt: at(2026, 11, 20, 12, 5), ...extra,
  };
}

function session(id, startedAt, extra = {}) {
  return {
    id, routineId: 'r1', workoutId: 'w1', name: 'Upper A',
    startedAt, finishedAt: startedAt,
    entries: [{ id: `${id}-e1`, exerciseId: 'Barbell_Squat', group: null, why: 'Same as last time · Sep 26', sets: [set(`${id}-s1`)] }],
    ...extra,
  };
}

function routine(id = 'r1') {
  return {
    id, name: 'Upper/Lower', active: true, rule: 'repeat',
    workouts: [{
      id: 'w1', name: 'Upper A',
      slots: [
        { id: 'sl1', exerciseId: 'Barbell_Squat', group: null, sets: 3, reps: 5, startWeight: 135, startUnit: 'lb', increment: null, rule: null, rest: null },
        { id: 'sl2', exerciseId: 'c-plank', group: 'g-1', sets: 3, seconds: 45, increment: null, rule: null, rest: null },
      ],
    }],
  };
}

const custom = () => ({
  id: 'c-plank', name: 'Plank on rings', kind: 'timed', equipment: null, region: 'upper',
  muscles: { primary: ['abdominals'], secondary: [] }, custom: true,
});

// The store's state: config plus { month: { id: session } }.
function state() {
  return {
    config: {
      schema: SCHEMA,
      settings: { ...defaultSettings(), units: 'kg', effort: 'rpe', theme: 'dark', accent: 'ocean' },
      routines: [routine()],
      customExercises: [custom()],
      logMonths: ['2026-10', '2026-11'],
    },
    months: {
      '2026-10': { a: session('a', at(2026, 10, 30)) },
      '2026-11': { c: session('c', at(2026, 11, 20)), b: session('b', at(2026, 11, 2)) },
    },
  };
}

// A valid file, as it comes back from disk.
const file = () => JSON.parse(JSON.stringify(buildExport(state(), EXPORTED_AT)));
const errorFor = (change) => {
  const data = file();
  change(data);
  return importError(data);
};

// ── Export ──────────────────────────────────────────────────────────

test('exportFileName: split-YYYY-MM-DD.json by the local date', () => {
  assert.equal(exportFileName(at(2026, 11, 26, 9)), 'split-2026-11-26.json');
  assert.equal(exportFileName(at(2026, 1, 5, 0, 1)), 'split-2026-01-05.json');
  assert.equal(exportFileName(at(2025, 12, 31, 23, 59)), 'split-2025-12-31.json');
});

test('buildExport: app, schema, exportedAt, the config doc and every session', () => {
  const out = buildExport(state(), EXPORTED_AT);
  assert.equal(out.app, 'split');
  assert.equal(APP, 'split');
  assert.equal(out.schema, SCHEMA);
  assert.equal(out.exportedAt, EXPORTED_AT);
  assert.deepEqual(Object.keys(out.config), ['schema', 'settings', 'routines', 'customExercises', 'logMonths']);
  assert.deepEqual(out.config, state().config);
});

test('buildExport: sessions from every month, oldest first', () => {
  assert.deepEqual(buildExport(state(), EXPORTED_AT).sessions.map((s) => s.id), ['a', 'b', 'c']);
});

test('buildExport: nothing logged gives an empty sessions list', () => {
  const s = { ...state(), months: {} };
  assert.deepEqual(buildExport(s, EXPORTED_AT).sessions, []);
});

// ── Import: a good file ─────────────────────────────────────────────

test('parseImport: an export reads back as it was written', () => {
  const exported = buildExport(state(), EXPORTED_AT);
  const result = parseImport(JSON.stringify(exported));
  assert.equal(result.ok, true);
  assert.deepEqual(result.data, exported);
});

test('parseImport: an export with nothing in it is fine', () => {
  const empty = { config: { schema: SCHEMA, settings: defaultSettings(), routines: [], customExercises: [], logMonths: [] }, months: {} };
  assert.equal(parseImport(JSON.stringify(buildExport(empty, EXPORTED_AT))).ok, true);
});

test('parseImport: settings left out of the file are fine (defaults fill in)', () => {
  assert.equal(errorFor((d) => { delete d.config.settings; }), null);
  assert.equal(errorFor((d) => { d.config.settings = { units: 'kg' }; }), null);
});

test('importCounts: routines and sessions in the file', () => {
  assert.deepEqual(importCounts(file()), { routines: 1, sessions: 3 });
});

test('importLine: counts with zeros left out, verbs that agree', () => {
  const line = (fr, fs, cr, cs) => importLine({ routines: fr, sessions: fs }, { routines: cr, sessions: cs });
  assert.equal(line(2, 3, 3, 52),
    'This file has 2 routines and 3 sessions. Your 3 routines and 52 sessions download first, then are replaced.');
  assert.equal(line(2, 3, 0, 1), 'This file has 2 routines and 3 sessions. Your 1 session downloads first, then is replaced.');
  assert.equal(line(1, 0, 1, 0), 'This file has 1 routine. Your 1 routine downloads first, then is replaced.');
  assert.equal(line(0, 4, 0, 2), 'This file has 4 sessions. Your 2 sessions download first, then are replaced.');
  assert.equal(line(1, 1, 1, 1),
    'This file has 1 routine and 1 session. Your 1 routine and 1 session download first, then are replaced.');
  assert.equal(line(2, 3, 0, 0), 'This file has 2 routines and 3 sessions. Your settings download first, then are replaced.');
  assert.equal(line(0, 0, 2, 0), 'This file has no routines or sessions. Your 2 routines download first, then are replaced.');
});

test('importedLine: the message after an import, zeros left out', () => {
  assert.equal(importedLine({ routines: 2, sessions: 3 }), 'Imported 2 routines and 3 sessions.');
  assert.equal(importedLine({ routines: 0, sessions: 1 }), 'Imported 1 session.');
  assert.equal(importedLine({ routines: 0, sessions: 0 }), 'Imported settings only.');
});

// ── Import: readable errors ─────────────────────────────────────────

test('parseImport: text that is not JSON', () => {
  assert.deepEqual(parseImport('{ nope'), { ok: false, error: "This file isn't JSON." });
  assert.deepEqual(parseImport(''), { ok: false, error: "This file isn't JSON." });
});

test('importError: not a Split export', () => {
  for (const bad of [null, 42, 'split', [], {}, { app: 'liftboard', schema: 1 }]) {
    assert.equal(importError(bad), "This isn't a Split export.");
  }
});

test('importError: schema missing, odd, or newer than this version', () => {
  assert.equal(errorFor((d) => { delete d.schema; }), 'The file has no schema version.');
  assert.equal(errorFor((d) => { d.schema = '1'; }), 'The file has no schema version.');
  assert.equal(errorFor((d) => { d.schema = 0; }), 'The file has no schema version.');
  assert.equal(errorFor((d) => { d.schema = SCHEMA + 1; }),
    `This file is from a newer version of Split (schema ${SCHEMA + 1}); this one reads schema ${SCHEMA}.`);
});

test('importError: missing config, routines, custom exercises or sessions', () => {
  assert.equal(errorFor((d) => { delete d.config; }), 'The file has no config.');
  assert.equal(errorFor((d) => { d.config = []; }), 'The file has no config.');
  assert.equal(errorFor((d) => { delete d.config.routines; }), 'The file has no routines list.');
  assert.equal(errorFor((d) => { d.config.customExercises = {}; }), 'The file has no custom exercises list.');
  assert.equal(errorFor((d) => { delete d.sessions; }), 'The file has no sessions list.');
});

// PLAN 17.7: the 8 accents became 6, and old backups still import.
test('parseImport: an accent that is gone becomes the one that replaced it', () => {
  for (const [old, now] of [['aqua', 'ocean'], ['white', 'black'], ['lime', 'blue'], ['sand', 'blue'], ['black', 'black']]) {
    const data = file();
    data.config.settings.accent = old;
    const result = parseImport(JSON.stringify(data));
    assert.equal(result.ok, true, `${old}: ${result.error}`);
    assert.deepEqual(result.data, { ...data, config: { ...data.config, settings: { ...data.config.settings, accent: now } } });
    assert.equal(importPlan(result.data).config.settings.accent, now);
  }
});

test('parseImport: an unknown accent is still refused, and missing or bad settings read as before', () => {
  const read = (change) => {
    const data = file();
    change(data);
    return parseImport(JSON.stringify(data));
  };
  assert.deepEqual(read((d) => { d.config.settings.accent = 'green'; }),
    { ok: false, error: 'Settings: accent is "green", not one of blue, violet, pink, ocean, orange, black.' });
  assert.equal(read((d) => { delete d.config.settings; }).ok, true);
  assert.equal(read((d) => { d.config.settings = 'aqua'; }).ok, false);
  assert.equal(read((d) => { delete d.config; }).error, 'The file has no config.');
  assert.equal(parseImport('null').ok, false);
});

test('importError: a setting with a value the app does not have', () => {
  assert.equal(errorFor((d) => { d.config.settings.units = 'st'; }), 'Settings: units is "st", not one of lb, kg.');
  assert.equal(errorFor((d) => { d.config.settings.accent = 'green'; }),
    'Settings: accent is "green", not one of blue, violet, pink, ocean, orange, black.');
  assert.equal(errorFor((d) => { d.config.settings.effort = true; }), 'Settings: effort is "true", not one of off, rir, rpe.');
  assert.equal(errorFor((d) => { d.config.settings.equipment = 'barbell'; }), 'Settings: equipment is not a list of names.');
  assert.equal(errorFor((d) => { d.config.settings.keepHistory = 3; }),
    'Settings: keepHistory is "3", not 6, 12 or Forever (null).');
  for (const ok of [6, 12, null]) assert.equal(errorFor((d) => { d.config.settings.keepHistory = ok; }), null);
  for (const bad of [-15, 1, 14, 601, 90.5, '120', '0', 'Off', false, null]) {
    assert.equal(errorFor((d) => { d.config.settings.defaultRest = bad; }),
      `Settings: defaultRest is "${bad}", not 0 (Off) or a number of seconds from 15 to 600.`);
  }
  for (const ok of [0, 15, 120, 600]) assert.equal(errorFor((d) => { d.config.settings.defaultRest = ok; }), null);
  for (const bad of ['on', 1, null]) {
    assert.equal(errorFor((d) => { d.config.settings.keepAwake = bad; }),
      `Settings: keepAwake is "${bad}", not on or off.`);
  }
  for (const ok of [true, false]) assert.equal(errorFor((d) => { d.config.settings.keepAwake = ok; }), null);
  assert.equal(errorFor((d) => { d.config.settings = 'dark'; }), "The file's settings are not a list of settings.");
});

test('importError: a slot\'s rest is Off, a length, or the default', () => {
  const withRest = (rest) => errorFor((d) => { d.config.routines[0].workouts[0].slots[1].rest = rest; });
  for (const bad of [-15, 1, 14, 601, 90.5, '0', 'Off', false]) {
    assert.equal(withRest(bad),
      `Routine 1, workout 1, exercise 2: rest is "${bad}", not 0 (Off) or a number of seconds from 15 to 600.`);
  }
  for (const ok of [0, 15, 120, 600, null, undefined]) assert.equal(withRest(ok), null);
});

test('rest Off survives export → import, apart from the default (null) and a length', () => {
  const s = state();
  s.config.settings.defaultRest = 0;
  const [first, second] = s.config.routines[0].workouts[0].slots;
  first.rest = 0;
  s.config.routines[0].workouts[0].slots.push({ ...second, id: 'sl3', group: null, rest: 90 });
  const result = parseImport(JSON.stringify(buildExport(s, EXPORTED_AT)));
  assert.equal(result.ok, true);
  const { config } = importPlan(result.data);
  assert.equal(config.settings.defaultRest, 0);
  assert.deepEqual(config.routines[0].workouts[0].slots.map((x) => x.rest), [0, null, 90]);
});

test('importError: a routine\'s workouts per week can be missing, null or 1–14', () => {
  const withPerWeek = (perWeek) => errorFor((d) => { d.config.routines[0].perWeek = perWeek; });
  for (const bad of [0, 15, -1, 2.5, '3', true]) {
    assert.equal(withPerWeek(bad),
      `Routine 1: perWeek is "${bad}", not a whole number from 1 to 14 or same as workouts (null).`);
  }
  for (const ok of [1, 6, 14, null, undefined]) assert.equal(withPerWeek(ok), null);
});

test('workouts per week survive export → import: a number, null and missing', () => {
  const s = state();
  s.config.routines = [{ ...routine('r1'), perWeek: 6 }, { ...routine('r2'), perWeek: null }, routine('r3')];
  const result = parseImport(JSON.stringify(buildExport(s, EXPORTED_AT)));
  assert.equal(result.ok, true);
  const { routines } = importPlan(result.data).config;
  assert.deepEqual(routines.map((r) => r.perWeek), [6, null, undefined]);
  assert.equal('perWeek' in routines[2], false);
});

test('importError: a routine\'s next workout choice can be missing, or a workout id and an ISO time', () => {
  const withChoice = (choice) => errorFor((d) => { d.config.routines[0].nextOverride = choice; });
  const iso = at(2026, 12, 2, 18);
  for (const bad of [null, 'w1', [], 5]) {
    assert.equal(withChoice(bad), 'Routine 1: next workout choice is not a workout and a time.');
  }
  for (const workoutId of [undefined, '', 5, null]) {
    assert.equal(withChoice({ workoutId, at: iso }), 'Routine 1: next workout choice has no workout id.');
  }
  for (const when of [undefined, null, '', 'yesterday', '2026-12-02', 1764698400000, '2026-13-45T10:00']) {
    assert.equal(withChoice({ workoutId: 'w1', at: when }), 'Routine 1: next workout choice has no time.');
  }
  assert.equal(withChoice(undefined), null);
  assert.equal(withChoice({ workoutId: 'w1', at: iso }), null);
  assert.equal(withChoice({ workoutId: 'deleted-since', at: iso }), null, 'a deleted workout is fine');
});

test('a next workout choice survives export → import, and a missing one stays missing', () => {
  const s = state();
  const choice = { workoutId: 'w1', at: at(2026, 12, 2, 18) };
  s.config.routines = [{ ...routine('r1'), nextOverride: choice }, routine('r2')];
  const result = parseImport(JSON.stringify(buildExport(s, EXPORTED_AT)));
  assert.equal(result.ok, true);
  const { routines } = importPlan(result.data).config;
  assert.deepEqual(routines[0].nextOverride, choice);
  assert.equal('nextOverride' in routines[1], false);
});

test('a bad next workout choice fails the import and changes nothing', () => {
  const data = file();
  data.config.routines[0].nextOverride = { workoutId: 'w1', at: 'soon' };
  const result = parseImport(JSON.stringify(data));
  assert.equal(result.ok, false);
  assert.equal(result.error, 'Routine 1: next workout choice has no time.');
});

test('importError: a workout\'s emoji can be missing, else exactly one emoji', () => {
  const withEmoji = (emoji) => errorFor((d) => { d.config.routines[0].workouts[0].emoji = emoji; });
  assert.equal(withEmoji(undefined), null, 'an old export');
  for (const good of ['💪', '👍🏽', '🇺🇸', '👨‍👩‍👧‍👦', '❤️']) assert.equal(withEmoji(good), null, good);
  for (const bad of ['', 'a', '5', '💪🔥', '💪 ', null, 5, ['💪']]) {
    assert.equal(withEmoji(bad), `Routine 1, workout 1: emoji is "${bad}", not one emoji.`);
  }
});

test('a chosen emoji survives export → import, and a missing one stays missing', () => {
  const s = state();
  s.config.routines = [setWorkoutEmoji([routine('r1')], 'r1', 'w1', '👩‍🚀')[0], routine('r2')];
  const { config } = importPlan(parseImport(JSON.stringify(buildExport(s, EXPORTED_AT))).data);
  assert.equal(config.routines[0].workouts[0].emoji, '👩‍🚀');
  assert.equal('emoji' in config.routines[1].workouts[0], false);
});

test('importError: routines, workouts and slots say where the problem is', () => {
  assert.equal(errorFor((d) => { d.config.routines[0].rule = 'magic'; }),
    'Routine 1: rule "magic" is not one of repeat, linear, greyskull, double, time, effort.');
  assert.equal(errorFor((d) => { delete d.config.routines[0].id; }), 'Routine 1 has no id.');
  assert.equal(errorFor((d) => { d.config.routines[0].active = 'yes'; }), 'Routine 1: active is not on or off.');
  assert.equal(errorFor((d) => { d.config.routines[0].workouts[0].slots = null; }), 'Routine 1, workout 1 has no exercises list.');
  assert.equal(errorFor((d) => { d.config.routines[0].workouts[0].slots[1].sets = '3'; }),
    'Routine 1, workout 1, exercise 2: sets is not a whole number.');
  assert.equal(errorFor((d) => { delete d.config.routines[0].workouts[0].slots[0].startUnit; }),
    'Routine 1, workout 1, exercise 1: start weight has no unit (lb or kg).');
  assert.equal(errorFor((d) => { d.config.routines[0].workouts[0].slots[0].increment = 5; }),
    'Routine 1, workout 1, exercise 1: increment has no unit (lb or kg).');
  assert.equal(errorFor((d) => {
    Object.assign(d.config.routines[0].workouts[0].slots[0], { increment: 5, incrementUnit: 'st' });
  }), 'Routine 1, workout 1, exercise 1: increment has no unit (lb or kg).');
  assert.equal(errorFor((d) => {
    Object.assign(d.config.routines[0].workouts[0].slots[0], { increment: 2.5, incrementUnit: 'kg' });
  }), null);
  assert.equal(errorFor((d) => { d.config.routines[0].workouts[0].slots[0].reps = 'five'; }),
    'Routine 1, workout 1, exercise 1: reps is not a number.');
});

test('importError: custom exercises need a name, a kind and a primary muscle', () => {
  assert.equal(errorFor((d) => { d.config.customExercises[0].name = '  '; }), 'Custom exercise 1 has no name.');
  assert.equal(errorFor((d) => { d.config.customExercises[0].kind = 'yoga'; }),
    'Custom exercise 1: kind "yoga" is not one of weighted, bodyweight, timed, cardio.');
  assert.equal(errorFor((d) => { d.config.customExercises[0].muscles.primary = []; }), 'Custom exercise 1 has no primary muscle.');
});

test('importError: sessions, entries and sets say where the problem is', () => {
  assert.equal(errorFor((d) => { d.sessions[1].finishedAt = null; }), 'Session 2 has no finish time.');
  assert.equal(errorFor((d) => { d.sessions[0].startedAt = 'yesterday'; }), 'Session 1 has no start time.');
  assert.equal(errorFor((d) => { d.sessions[0].routineId = 7; }), 'Session 1: routineId is not an id.');
  assert.equal(errorFor((d) => { delete d.sessions[2].entries[0].exerciseId; }), 'Session 3, exercise 1 has no exercise.');
  assert.equal(errorFor((d) => { d.sessions[0].entries[0].sets[0].unit = 'st'; }),
    'Session 1, exercise 1, set 1: unit "st" is not lb or kg.');
  assert.equal(errorFor((d) => { d.sessions[0].entries[0].sets[0].reps = '5'; }),
    'Session 1, exercise 1, set 1: reps is not a number.');
  assert.equal(errorFor((d) => { d.sessions[0].entries[0].sets[0].effort = { scale: 'rpe' }; }),
    'Session 1, exercise 1, set 1: effort is not an RIR or RPE value.');
});

test('importError: an entry\'s planned sets can be missing, else a whole number of at least 1', () => {
  const withPlanned = (planned) => errorFor((d) => { d.sessions[0].entries[0].planned = planned; });
  for (const bad of [0, -1, 2.5, '3', null, true]) {
    assert.equal(withPlanned(bad), `Session 1, exercise 1: planned is "${bad}", not a whole number of at least 1.`);
  }
  for (const ok of [1, 3, 20, undefined]) assert.equal(withPlanned(ok), null);
});

test('planned sets survive export → import, and entries without them stay without', () => {
  const s = state();
  s.months['2026-11'].c.entries[0].planned = 3;
  const result = parseImport(JSON.stringify(buildExport(s, EXPORTED_AT)));
  assert.equal(result.ok, true);
  const { months } = importPlan(result.data);
  assert.equal(months['2026-11'].c.entries[0].planned, 3);
  assert.equal('planned' in months['2026-11'].b.entries[0], false);
});

test('importError: an effort with its own scale is fine', () => {
  assert.equal(errorFor((d) => { d.sessions[0].entries[0].sets[0].effort = { scale: 'rir', value: 2 }; }), null);
});

test('importError: an effort target, on a slot or a set\'s target, can be missing, else a valid effort', () => {
  const slotError = (v) => errorFor((d) => { d.config.routines[0].workouts[0].slots[0].effortTarget = v; });
  const setError = (v) => errorFor((d) => { d.sessions[0].entries[0].sets[0].target.effort = v; });
  const why = 'effort target is not RIR 0–5 in whole numbers or RPE 6–10 in halves.';
  for (const bad of [null, 8, 'RPE 8', {}, { scale: 'rpe' }, { scale: 'rpe', value: 5 }, { scale: 'rpe', value: 8.2 },
    { scale: 'rir', value: 6 }, { scale: 'rir', value: 0.5 }, { scale: 'off', value: 8 }]) {
    assert.equal(slotError(bad), `Routine 1, workout 1, exercise 1: ${why}`);
    assert.equal(setError(bad), `Session 1, exercise 1, set 1: ${why}`);
  }
  for (const ok of [{ scale: 'rir', value: 0 }, { scale: 'rir', value: 5 }, { scale: 'rpe', value: 8.5 }, undefined]) {
    assert.equal(slotError(ok), null);
    assert.equal(setError(ok), null);
  }
});

test('effort targets survive export → import: routine and slot rules, slot targets and logged targets', () => {
  const s = state();
  const r = s.config.routines[0];
  r.rule = 'effort';
  Object.assign(r.workouts[0].slots[0], { rule: 'effort', effortTarget: { scale: 'rir', value: 1 } });
  const { c, b } = s.months['2026-11'];
  const target = { weight: null, reps: null, seconds: null, distance: null, amrap: false, effort: { scale: 'rpe', value: 8.5 } };
  Object.assign(c.entries[0].sets[0], { target, effort: { scale: 'rpe', value: 9 } });
  const result = parseImport(JSON.stringify(buildExport(s, EXPORTED_AT)));
  assert.equal(result.ok, true);
  const { config, months } = importPlan(result.data);
  assert.deepEqual(config.routines, s.config.routines);
  assert.equal('effortTarget' in config.routines[0].workouts[0].slots[1], false);
  assert.deepEqual(months['2026-11'].c, c);
  assert.deepEqual(months['2026-11'].b, b);
  assert.equal('effort' in months['2026-11'].b.entries[0].sets[0].target, false);
});

test('importError: two items with the same id', () => {
  assert.equal(errorFor((d) => { d.sessions[1].id = 'a'; }), 'Two of the file\'s sessions share the id "a".');
  assert.equal(errorFor((d) => { d.config.routines.push(routine('r1')); }), 'Two of the file\'s routines share the id "r1".');
});

test('parseImport: a bad file returns the error, not data', () => {
  const data = file();
  data.app = 'other';
  assert.deepEqual(parseImport(JSON.stringify(data)), { ok: false, error: "This isn't a Split export." });
});

// ── Import plan ─────────────────────────────────────────────────────

test('importPlan: sessions grouped by local start month; logMonths from them', () => {
  const plan = importPlan(file());
  assert.deepEqual(Object.keys(plan.months).sort(), ['2026-10', '2026-11']);
  assert.deepEqual(Object.keys(plan.months['2026-11']).sort(), ['b', 'c']);
  assert.deepEqual(plan.months['2026-10'].a, session('a', at(2026, 10, 30)));
  assert.deepEqual(plan.config.logMonths, ['2026-10', '2026-11']);
});

test('importPlan: a session late on the last day of a month stays in that month', () => {
  const data = file();
  data.sessions = [session('late', at(2026, 10, 31, 23, 50)), session('early', at(2026, 11, 1, 0, 10))];
  const plan = importPlan(data);
  assert.deepEqual(Object.keys(plan.months['2026-10']), ['late']);
  assert.deepEqual(Object.keys(plan.months['2026-11']), ['early']);
});

test('importPlan: the config is the file\'s, with the current schema', () => {
  const { config } = importPlan(file());
  assert.equal(config.schema, SCHEMA);
  assert.deepEqual(config.settings, state().config.settings);
  assert.deepEqual(config.routines, [routine()]);
  assert.deepEqual(config.customExercises, [custom()]);
});

test('importPlan: logMonths comes from the sessions, not the file', () => {
  const data = file();
  data.config.logMonths = ['2020-01'];
  assert.deepEqual(importPlan(data).config.logMonths, ['2026-10', '2026-11']);
});

test('importPlan: settings the file lacks get their defaults', () => {
  const data = file();
  data.config.settings = { units: 'kg' };
  assert.deepEqual(importPlan(data).config.settings, { ...defaultSettings(), units: 'kg' });
  delete data.config.settings;
  assert.deepEqual(importPlan(data).config.settings, defaultSettings());
});

test('importPlan: no sessions → no months', () => {
  const data = file();
  data.sessions = [];
  const plan = importPlan(data);
  assert.deepEqual(plan.months, {});
  assert.deepEqual(plan.config.logMonths, []);
});

// ── Set types (phase 9) ─────────────────────────────────────────────

const dropParts = () => [{ id: 'p1', weight: 105, unit: 'lb', reps: 5 }, { id: 'p2', weight: null, unit: 'lb', reps: 5 }];
const myoParts = () => [{ id: 'm1', weight: null, unit: null, reps: 5 }, { id: 'm2', weight: null, unit: null, reps: 3 }];

test('importError: a slot\'s set type and Use on', () => {
  const slotError = (fields) => errorFor((d) => { Object.assign(d.config.routines[0].workouts[0].slots[0], fields); });
  const where = 'Routine 1, workout 1, exercise 1';
  assert.equal(slotError({ setType: 'drop', setTypeOn: 'last' }), null);
  assert.equal(slotError({ setType: 'myo', setTypeOn: 'all' }), null);
  assert.equal(slotError({ setType: 'myo' }), null);
  assert.equal(slotError({ setType: 'cluster' }), `${where}: set type "cluster" is not a drop set or myo-reps.`);
  assert.equal(slotError({ setType: null }), `${where}: set type "null" is not a drop set or myo-reps.`);
  assert.equal(slotError({ setTypeOn: 'all' }), `${where}: setTypeOn is there without a set type.`);
  assert.equal(slotError({ setType: 'drop', setTypeOn: 'first' }), `${where}: setTypeOn is "first", not last or all.`);
});

test('importError: a set\'s type and parts go together, 1–8 of them, in the type\'s shape', () => {
  const setError = (fields) => errorFor((d) => { Object.assign(d.sessions[0].entries[0].sets[0], fields); });
  const where = 'Session 1, exercise 1, set 1';
  assert.equal(setError({ type: 'drop', parts: dropParts() }), null);
  assert.equal(setError({ type: 'myo', parts: myoParts() }), null);
  assert.equal(setError({ type: 'cluster', parts: dropParts() }), `${where}: set type "cluster" is not a drop set or myo-reps.`);
  assert.equal(setError({ parts: dropParts() }), `${where}: has parts but no set type.`);
  assert.equal(setError({ type: 'drop' }), `${where}: a drop set needs 1 to 8 parts.`);
  assert.equal(setError({ type: 'myo', parts: [] }), `${where}: a myo-rep set needs 1 to 8 parts.`);
  const nine = Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, weight: null, unit: null, reps: 5 }));
  assert.equal(setError({ type: 'myo', parts: nine }), `${where}: a myo-rep set needs 1 to 8 parts.`);
  const part = (type, fields) => setError({ type, parts: [{ ...(type === 'drop' ? dropParts() : myoParts())[0], ...fields }] });
  assert.equal(part('drop', { id: '' }), `${where}, part 1 has no id.`);
  assert.equal(setError({ type: 'drop', parts: [dropParts()[0], dropParts()[0]] }), `${where}, part 2 shares its id with another part.`);
  assert.equal(part('drop', { reps: '5' }), `${where}, part 1: reps is not a number.`);
  assert.equal(part('drop', { weight: -5 }), `${where}, part 1: weight is not a number.`);
  assert.equal(part('drop', { unit: null }), `${where}, part 1: weight has no unit (lb or kg).`);
  assert.equal(part('drop', { weight: null, unit: 'st' }), `${where}, part 1: unit "st" is not lb or kg.`);
  assert.equal(part('myo', { weight: 95, unit: 'lb' }), `${where}, part 1: a myo-rep part has no weight or unit of its own.`);
  assert.equal(setError({ type: 'myo', parts: ['5'] }), `${where}, part 1 is not a part.`);
});

test('set types survive export → import: slot fields and logged parts', () => {
  const s = state();
  Object.assign(s.config.routines[0].workouts[0].slots[0], { setType: 'drop', setTypeOn: 'all' });
  const { c } = s.months['2026-11'];
  Object.assign(c.entries[0].sets[0], { type: 'drop', parts: dropParts() });
  const result = parseImport(JSON.stringify(buildExport(s, EXPORTED_AT)));
  assert.equal(result.ok, true);
  const { config, months } = importPlan(result.data);
  assert.deepEqual(config.routines, s.config.routines);
  assert.equal('setType' in config.routines[0].workouts[0].slots[1], false);
  assert.deepEqual(months['2026-11'].c, c);
  assert.equal('type' in months['2026-11'].b.entries[0].sets[0], false);
});

// ── Solo workouts (phase 15) ────────────────────────────────────────

const soloContainer = (extra = {}) => ({
  id: 'rS', name: '', solo: true, active: false, rule: 'repeat', perWeek: null,
  workouts: [{ id: 'wS1', name: 'Arms', slots: [] }], ...extra,
});
const withSolo = (...containers) => errorFor((d) => { d.config.routines.push(...containers); });

test('import: no solo key is fine (every routine before phase 15)', () => {
  const data = file();
  assert.equal('solo' in data.config.routines[0], false);
  assert.equal(importError(data), null);
});

test('import: a valid Solo workouts container is kept as it is', () => {
  assert.equal(withSolo(soloContainer()), null);
  assert.equal(withSolo(soloContainer({ perWeek: undefined })), null);
  const data = file();
  data.config.routines.push(soloContainer());
  assert.deepEqual(importPlan(data).config.routines[1], soloContainer());
});

test('import: two Solo workouts containers are refused', () => {
  assert.match(withSolo(soloContainer(), soloContainer({ id: 'rS2' })), /more than one Solo workouts/);
});

test('import: the container must be stored as the app stores it', () => {
  assert.match(withSolo(soloContainer({ active: true })), /Routine 2: Solo workouts can't be active/);
  assert.match(withSolo(soloContainer({ solo: false })), /Routine 2: solo is "false", not true or missing/);
  assert.match(withSolo(soloContainer({ rule: 'linear' })), /Solo workouts use Repeat/);
  assert.match(withSolo(soloContainer({ perWeek: 3 })), /Solo workouts have no workouts per week/);
  assert.match(withSolo(soloContainer({ nextOverride: { workoutId: 'wS1', at: EXPORTED_AT } })), /no next workout choice/);
});

test('importCounts: the Solo workouts container isn\'t counted as a routine', () => {
  const data = file();
  data.config.routines.push(soloContainer());
  assert.deepEqual(importCounts(data), { routines: 1, sessions: 3 });
});

// ── Rep range and no weight (phase 19) ──────────────────────────────

const RPE8 = { scale: 'rpe', value: 8 };

test('import: noWeight on a slot or an entry is true or missing', () => {
  const slotError = (v) => errorFor((d) => { d.config.routines[0].workouts[0].slots[0].noWeight = v; });
  const entryError = (v) => errorFor((d) => { d.sessions[0].entries[0].noWeight = v; });
  for (const ok of [true, undefined]) assert.deepEqual([slotError(ok), entryError(ok)], [null, null]);
  for (const bad of [false, null, 1, 'yes']) {
    assert.equal(slotError(bad), `Routine 1, workout 1, exercise 1: noWeight is "${bad}", not true or missing.`);
    assert.equal(entryError(bad), `Session 1, exercise 1: noWeight is "${bad}", not true or missing.`);
  }
});

test('import: a target rep range has both ends, in order, beside an effort target', () => {
  const error = (extra) => errorFor((d) => { Object.assign(d.sessions[0].entries[0].sets[0].target, extra); });
  assert.equal(error({ effort: RPE8, repMin: 15, repMax: 20 }), null);
  assert.equal(error({ repMin: 15, repMax: 20 }), 'Session 1, exercise 1, set 1: target has a rep range but no effort target.');
  for (const bad of [{ repMin: 15 }, { repMax: 20 }, { repMin: 20, repMax: 15 }, { repMin: '15', repMax: 20 }, { repMin: null, repMax: null }]) {
    assert.equal(error({ effort: RPE8, ...bad }), 'Session 1, exercise 1, set 1: target rep range is not two whole numbers in order.');
  }
});

test('a rep range and no weight survive export → import; a file without them is unchanged', () => {
  const s = state();
  Object.assign(s.config.routines[0].workouts[0].slots[0], { rule: 'effort', effortTarget: RPE8, repMin: 15, repMax: 20, noWeight: true });
  const { c, b } = s.months['2026-11'];
  c.entries[0].noWeight = true;
  Object.assign(c.entries[0].sets[0], {
    target: { weight: null, reps: null, seconds: null, distance: null, amrap: false, effort: RPE8, repMin: 15, repMax: 20 },
    weight: null, reps: 18, effort: RPE8,
  });
  const result = parseImport(JSON.stringify(buildExport(s, EXPORTED_AT)));
  assert.equal(result.ok, true);
  const { config, months } = importPlan(result.data);
  assert.deepEqual(config.routines, s.config.routines);
  assert.deepEqual(months['2026-11'], { c, b });
  assert.equal('noWeight' in months['2026-11'].b.entries[0], false);
});
