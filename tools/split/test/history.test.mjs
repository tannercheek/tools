import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  historyMonths, historyPage, monthLabel, sessionDate, sessionStats, deleteLoggedSet, retimeSession, MAX_DURATION,
  setsLine,
} from '../js/history.js';
import { editSet, monthOf } from '../js/session.js';
import { nextWorkout } from '../js/routine.js';
import { historyFor, nextTarget } from '../js/targets.js';
import { localBackend, loadStore } from '../js/store.js';

// A fixed timezone with clock changes (as calendar.test.mjs): in 2026 New
// York's clocks go back on Nov 1.
process.env.TZ = 'America/New_York';

// Local-time timestamps, so month buckets don't shift with the machine's timezone.
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString();
const NOW = at(2026, 11, 25, 18);

const squat = { id: 'Barbell_Squat', name: 'Squat', kind: 'weighted', equipment: 'barbell', region: 'lower' };
const slot = { id: 'sl1', exerciseId: squat.id, group: null, sets: 2, reps: 5, startWeight: 95, startUnit: 'lb' };

function doneSet(id, weight, reps, extra = {}) {
  return {
    id, target: { weight, reps, seconds: null, distance: null, amrap: false },
    weight, unit: 'lb', reps, seconds: null, distance: null, effort: null,
    done: true, doneAt: at(2026, 11, 20, 12, 10), ...extra,
  };
}

// A finished session in the SPEC §9 shape.
function session(id, startedAt, { minutes = 50, entries } = {}) {
  return {
    id, routineId: 'r1', workoutId: 'w1', name: 'Upper A',
    startedAt,
    finishedAt: new Date(Date.parse(startedAt) + minutes * 60000).toISOString(),
    entries: entries ?? [
      { id: 'e1', exerciseId: squat.id, group: null, why: '', sets: [doneSet('s1', 135, 5), doneSet('s2', 135, 4)] },
      { id: 'e2', exerciseId: 'Chin-Up', group: null, why: '', sets: [doneSet('s3', 0, 8)] },
      { id: 'e3', exerciseId: 'Plank', group: null, why: '', sets: [], skipped: true },
    ],
  };
}

function fakeStorage() {
  const items = new Map();
  return { getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => items.set(k, String(v)) };
}

// ── Months ──────────────────────────────────────────────────────────

test('historyMonths: grouped by local start month, newest month and session first', () => {
  const a = session('a', at(2026, 11, 2));
  const b = session('b', at(2026, 11, 20));
  const c = session('c', at(2026, 10, 31, 23, 30));   // last minutes of October, local time
  const d = session('d', at(2025, 12, 5));
  const months = historyMonths([a, c, d, b]);
  assert.deepEqual(months.map((m) => m.month), ['2026-11', '2026-10', '2025-12']);
  assert.deepEqual(months[0].sessions.map((s) => s.id), ['b', 'a']);
  assert.deepEqual(months[1].sessions.map((s) => s.id), ['c']);
});

test('historyMonths: leaves out unfinished sessions; nothing gives no months', () => {
  const open = { ...session('a', at(2026, 11, 2)), finishedAt: null };
  assert.deepEqual(historyMonths([open]), []);
  assert.deepEqual(historyMonths([]), []);
});

test('historyMonths: leaves the list passed in alone', () => {
  const list = [session('a', at(2026, 11, 2)), session('b', at(2026, 11, 20))];
  historyMonths(list);
  assert.deepEqual(list.map((s) => s.id), ['a', 'b']);
});

// ── Pages (step 12.5) ───────────────────────────────────────────────

// November 3, October 2, September 4: 9 sessions, newest first.
function nineSessions() {
  return [
    ...[24, 18, 3].map((d) => session(`nov${d}`, at(2026, 11, d))),
    ...[30, 12].map((d) => session(`oct${d}`, at(2026, 10, d))),
    ...[28, 21, 14, 7].map((d) => session(`sep${d}`, at(2026, 9, d))),
  ];
}
const pageShape = (page) => ({
  months: page.months.map((m) => [m.month, m.total, m.sessions.map((s) => s.id)]),
  more: page.more,
});

test('historyPage: a limit inside a month keeps that month\'s full count', () => {
  const page = historyPage(historyMonths(nineSessions()), 4);
  assert.deepEqual(pageShape(page), {
    months: [
      ['2026-11', 3, ['nov24', 'nov18', 'nov3']],
      ['2026-10', 2, ['oct30']],
    ],
    more: true,
  });
});

test('historyPage: a limit on a month boundary ends with that month whole', () => {
  const page = historyPage(historyMonths(nineSessions()), 5);
  assert.deepEqual(pageShape(page), {
    months: [
      ['2026-11', 3, ['nov24', 'nov18', 'nov3']],
      ['2026-10', 2, ['oct30', 'oct12']],
    ],
    more: true,
  });
});

test('historyPage: a limit at or above the total shows everything, with no more', () => {
  const months = historyMonths(nineSessions());
  for (const limit of [9, 10, 40]) {
    const page = historyPage(months, limit);
    assert.equal(page.more, false, `limit ${limit}`);
    assert.deepEqual(page.months.map((m) => [m.month, m.total, m.sessions.length]),
      [['2026-11', 3, 3], ['2026-10', 2, 2], ['2026-09', 4, 4]], `limit ${limit}`);
  }
});

test('historyPage: the next page carries on under the same month label', () => {
  const months = historyMonths(nineSessions());
  const first = historyPage(months, 4);
  const second = historyPage(months, 8);
  assert.deepEqual(pageShape(second).months, [
    ['2026-11', 3, ['nov24', 'nov18', 'nov3']],
    ['2026-10', 2, ['oct30', 'oct12']],
    ['2026-09', 4, ['sep28', 'sep21', 'sep14']],
  ]);
  // October appears once on each page, with the same count.
  assert.equal(second.months.filter((m) => m.month === '2026-10').length, 1);
  assert.equal(first.months.at(-1).total, second.months[1].total);
  assert.equal(second.more, true);
});

test('historyPage: no sessions gives no months and no more', () => {
  assert.deepEqual(historyPage([], 20), { months: [], more: false });
  assert.deepEqual(historyPage(historyMonths([]), 20), { months: [], more: false });
});

test('historyPage: a limit of 0 or a bad one shows nothing, with more when there is some', () => {
  const months = historyMonths(nineSessions());
  for (const limit of [0, -5, 2.5, NaN, undefined]) {
    assert.deepEqual(historyPage(months, limit), { months: [], more: true }, String(limit));
  }
});

test('historyPage: leaves the months passed in alone', () => {
  const months = historyMonths(nineSessions());
  const copy = structuredClone(months);
  historyPage(months, 4);
  assert.deepEqual(months, copy);
});

test('monthLabel: "November 2026"; anything else throws', () => {
  assert.equal(monthLabel('2026-11'), 'November 2026');
  assert.equal(monthLabel('2027-01'), 'January 2027');
  assert.throws(() => monthLabel('2026-13'), /Not a month/);
  assert.throws(() => monthLabel('nope'), /Not a month/);
});

test('sessionDate: weekday and date, with the year only when it differs', () => {
  assert.equal(sessionDate(at(2026, 11, 20), NOW), 'Fri, Nov 20');
  assert.equal(sessionDate(at(2025, 11, 20), NOW), 'Thu, Nov 20, 2025');
  // The local date, even late at night.
  assert.equal(sessionDate(at(2026, 11, 1, 23, 59), NOW), 'Sun, Nov 1');
});

// ── Stats ───────────────────────────────────────────────────────────

test('sessionStats: duration, done sets, exercises with a done set', () => {
  assert.deepEqual(sessionStats(session('a', at(2026, 11, 20), { minutes: 52 })), { seconds: 3120, sets: 3, exercises: 2 });
});

test('sessionStats: an empty session, and a finish time before the start', () => {
  const empty = session('a', at(2026, 11, 20), { entries: [] });
  assert.deepEqual(sessionStats(empty), { seconds: 3000, sets: 0, exercises: 0 });
  const behind = { ...empty, finishedAt: at(2026, 11, 20, 11) };
  assert.equal(sessionStats(behind).seconds, 0);
});

// ── Edits ───────────────────────────────────────────────────────────

test('deleteLoggedSet: removes the set; the exercise keeps its others', () => {
  const before = session('a', at(2026, 11, 20));
  const after = deleteLoggedSet(before, 'e1', 's2');
  assert.deepEqual(after.entries[0].sets.map((s) => s.id), ['s1']);
  assert.equal(after.entries[0].skipped, undefined);
  assert.equal(before.entries[0].sets.length, 2, 'the session passed in is untouched');
});

test('deleteLoggedSet: the last set leaves the exercise skipped, so it stops counting for targets', () => {
  const after = deleteLoggedSet(session('a', at(2026, 11, 20)), 'e2', 's3');
  assert.deepEqual(after.entries[1], { id: 'e2', exerciseId: 'Chin-Up', group: null, why: '', sets: [], skipped: true });
  assert.deepEqual(historyFor({ sessions: [after], exerciseId: 'Chin-Up', routineId: 'r1' }), []);
});

test('deleteLoggedSet: an unknown exercise or set throws', () => {
  const s = session('a', at(2026, 11, 20));
  assert.throws(() => deleteLoggedSet(s, 'nope', 's1'), /No exercise/);
  assert.throws(() => deleteLoggedSet(s, 'e1', 'nope'), /No set/);
});

// ── PLAN 1.14 done-when ─────────────────────────────────────────────

test('editing last session\'s weight in History changes the next Repeat target', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: () => NOW });
  await store.finish(session('old', at(2026, 11, 10)));
  await store.finish(session('last', at(2026, 11, 20)));
  const target = () => nextTarget({
    slot, exercise: squat, rule: 'repeat',
    history: historyFor({ sessions: store.sessions(), exerciseId: squat.id, routineId: 'r1' }),
    settings: { units: 'lb' },
  });
  assert.deepEqual(target().sets.map((s) => s.weight), [135, 135]);

  store.saveSession(editSet(store.session('last'), 'e1', 's1', { weight: 140 }));
  store.saveSession(editSet(store.session('last'), 'e1', 's2', { weight: 140 }));
  const next = target();
  assert.deepEqual(next.sets.map((s) => s.weight), [140, 140]);
  assert.equal(next.why, 'Same as last time · Nov 20');
});

test('deleting a set in History: the next Repeat target drops it too', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: () => NOW });
  await store.finish(session('last', at(2026, 11, 20)));
  store.saveSession(deleteLoggedSet(store.session('last'), 'e1', 's2'));
  const { sets } = nextTarget({
    slot: null, exercise: squat, rule: 'repeat',
    history: historyFor({ sessions: store.sessions(), exerciseId: squat.id, routineId: 'r1' }),
    settings: { units: 'lb' },
  });
  assert.deepEqual(sets.map((s) => [s.weight, s.reps]), [[135, 5]]);
});

test('deleting the only session in a month removes that month from logMonths', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: () => NOW });
  await store.finish(session('oct', at(2026, 10, 14)));
  await store.finish(session('nov', at(2026, 11, 20)));
  store.deleteSession('oct');
  assert.deepEqual(store.state.config.logMonths, ['2026-11']);
  assert.deepEqual(historyMonths(store.sessions()).map((m) => m.month), ['2026-11']);

  const reloaded = await loadStore({ backend: localBackend(storage), now: () => NOW });
  assert.deepEqual(reloaded.state.config.logMonths, ['2026-11']);
});

// ── Date and duration (step 11.9) ───────────────────────────────────

const doneAts = (s) => s.entries.flatMap((e) => e.sets.map((x) => x.doneAt));

test('retimeSession: a new day keeps the start time and duration; sets move with it', () => {
  const s = session('a', at(2026, 11, 20, 7, 30));   // 50 min; sets done at 12:10 on Nov 20
  const moved = retimeSession(s, { date: '2026-11-18' }, NOW);
  assert.equal(moved.startedAt, at(2026, 11, 18, 7, 30));
  assert.equal(moved.finishedAt, at(2026, 11, 18, 8, 20));
  assert.deepEqual(doneAts(moved), [at(2026, 11, 18, 12, 10), at(2026, 11, 18, 12, 10), at(2026, 11, 18, 12, 10)]);
  assert.equal(s.startedAt, at(2026, 11, 20, 7, 30), 'the session passed in is untouched');
  assert.equal(moved.entries[2].skipped, true, 'a skipped entry stays skipped');
});

test('retimeSession: a new duration sets the finish and leaves the start and sets', () => {
  const s = session('a', at(2026, 11, 20, 7, 30));
  const longer = retimeSession(s, { seconds: 75 * 60 }, NOW);
  assert.equal(longer.startedAt, s.startedAt);
  assert.equal(longer.finishedAt, at(2026, 11, 20, 8, 45));
  assert.equal(sessionStats(longer).seconds, 4500);
  assert.deepEqual(doneAts(longer), doneAts(s));
  const both = retimeSession(s, { date: '2026-11-19', seconds: 60 }, NOW);
  assert.equal(both.startedAt, at(2026, 11, 19, 7, 30));
  assert.equal(both.finishedAt, at(2026, 11, 19, 7, 31));
});

test('retimeSession: nothing changed gives the same session', () => {
  const s = session('a', at(2026, 11, 20, 7, 30));
  assert.equal(retimeSession(s, {}, NOW), s);
  assert.equal(retimeSession(s, { date: '2026-11-20', seconds: 3000 }, NOW), s);
});

test('retimeSession: nothing ends after now; it starts earlier, never before midnight', () => {
  const now = at(2026, 11, 25, 9);
  const evening = session('a', at(2026, 11, 20, 18), { minutes: 60 });
  const today = retimeSession(evening, { date: '2026-11-25' }, now);
  assert.equal(today.startedAt, at(2026, 11, 25, 8), 'ends now');
  assert.equal(today.finishedAt, now);
  const long = retimeSession(session('b', at(2026, 11, 20, 18), { minutes: 600 }), { date: '2026-11-25' }, now);
  assert.equal(long.startedAt, at(2026, 11, 25, 0), 'longer than the day so far: starts at midnight');
  assert.equal(long.finishedAt, at(2026, 11, 25, 10));
  // A longer duration today starts it earlier; the sets don't move (the day didn't).
  const morning = session('c', at(2026, 11, 25, 8), { minutes: 30 });
  const stretched = retimeSession(morning, { seconds: 2 * 3600 }, now);
  assert.equal(stretched.startedAt, at(2026, 11, 25, 7));
  assert.equal(stretched.finishedAt, now);
  assert.deepEqual(doneAts(stretched), doneAts(morning));
});

test('retimeSession: a new month, and across a clock change, keeps the local start time', () => {
  // EST, the clocks went back that morning; its set was logged 10 minutes in.
  const s = session('a', at(2026, 11, 1, 12, 0), {
    entries: [{ id: 'e1', exerciseId: squat.id, group: null, why: '', sets: [doneSet('s1', 135, 5, { doneAt: at(2026, 11, 1, 12, 10) })] }],
  });
  const oct = retimeSession(s, { date: '2026-10-31' }, NOW);
  assert.equal(oct.startedAt, at(2026, 10, 31, 12, 0), 'EDT, still 12:00 local');
  assert.equal(monthOf(oct), '2026-10');
  assert.equal(sessionStats(oct).seconds, 3000, 'the duration is real time, not shifted by the hour');
  assert.deepEqual(doneAts(oct), [at(2026, 10, 31, 12, 10)], 'still 10 minutes in');
});

test('retimeSession: refuses future days, days before the kept history and bad durations', () => {
  const s = session('a', at(2026, 11, 20, 7, 30));
  assert.throws(() => retimeSession(s, { date: '2026-11-26' }, NOW), /future/);
  assert.equal(retimeSession(s, { date: '2026-11-25' }, NOW).startedAt, at(2026, 11, 25, 7, 30), 'today is fine');
  assert.throws(() => retimeSession(s, { date: '2026-04-30', earliest: '2026-05-01' }, NOW), /before 2026-05-01/);
  assert.equal(retimeSession(s, { date: '2026-05-01', earliest: '2026-05-01' }, NOW).startedAt, at(2026, 5, 1, 7, 30));
  assert.throws(() => retimeSession(s, { date: '2026-02-30' }, NOW), /Not a date/);
  for (const seconds of [0, -60, 1.5, MAX_DURATION + 1, null]) {
    if (seconds === null) continue;
    assert.throws(() => retimeSession(s, { seconds }, NOW), /duration/, String(seconds));
  }
  assert.equal(sessionStats(retimeSession(s, { seconds: MAX_DURATION }, NOW)).seconds, MAX_DURATION);
  assert.equal(sessionStats(retimeSession(s, { seconds: 1 }, NOW)).seconds, 1);
});

test('retimeSession: the rotation follows a moved session', () => {
  const routine = { id: 'r1', name: 'Upper/Lower', active: true, rule: 'repeat', workouts: [
    { id: 'w1', name: 'Upper A', slots: [] }, { id: 'w2', name: 'Lower A', slots: [] }, { id: 'w3', name: 'Upper B', slots: [] },
  ] };
  const a = { ...session('a', at(2026, 11, 20)), workoutId: 'w1' };
  const b = { ...session('b', at(2026, 11, 22)), workoutId: 'w2' };
  assert.equal(nextWorkout(routine, [a, b]).id, 'w3', 'after Lower A, the last finished');
  const earlier = retimeSession(b, { date: '2026-11-18' }, NOW);
  assert.equal(nextWorkout(routine, [a, earlier]).id, 'w2', 'Upper A is last now');
});

test('retimeSession + store: a new month moves the session between month docs', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: () => NOW });
  const s = session('a', at(2026, 11, 2));
  await store.finish(s);
  await store.saveSession(retimeSession(s, { date: '2026-10-30' }, NOW));
  assert.deepEqual(store.state.config.logMonths, ['2026-10']);
  assert.deepEqual(historyMonths(store.sessions()).map((m) => m.month), ['2026-10']);
  const reloaded = await loadStore({ backend: localBackend(storage), now: () => NOW });
  assert.equal(reloaded.session('a').startedAt, at(2026, 10, 30));
  assert.deepEqual(JSON.parse(storage.getItem('toolState:split-log-2026-11')).sessions, { a: null });
});

// ── setsLine: Train's Last workout sheet (step 15.8) ──

// A done set: weight in `unit`, then the rest.
const ds = (id, values = {}) => ({
  id, target: { weight: null, reps: null, seconds: null, distance: null, amrap: false },
  weight: null, unit: 'lb', reps: null, seconds: null, distance: null, effort: null,
  done: true, doneAt: at(2026, 11, 20, 12, 10), ...values,
});
const en = (sets, extra = {}) => ({ id: 'e', exerciseId: 'x', group: null, why: '', sets, ...extra });
const line = (sets, kind, units = 'lb', extra) => setsLine(en(sets, extra), kind, units);

test('setsLine: weighted, the same weight is one group', () => {
  const l = line([ds('a', { weight: 185, reps: 5 }), ds('b', { weight: 185, reps: 5 }), ds('c', { weight: 185, reps: 4 })], 'weighted');
  assert.equal(l.text, '185 × 5, 5, 4');
  assert.deepEqual(l.chunks.map((c) => [c.sep, c.text, c.unit]), [['', '185 × 5', null], [', ', '5', null], [', ', '4', null]]);
  assert.equal(l.spoken, '185 pounds, 5, 5 and 4 reps');
  assert.equal(line([ds('a', { weight: 102.5, unit: 'kg', reps: 5 })], 'weighted', 'kg').text, '102.5 × 5');
});

test('setsLine: a weight change starts a new group, and coming back starts another', () => {
  const l = line([
    ds('a', { weight: 185, reps: 5 }), ds('b', { weight: 175, reps: 6 }), ds('c', { weight: 175, reps: 6 }), ds('d', { weight: 185, reps: 3 }),
  ], 'weighted');
  assert.equal(l.text, '185 × 5 · 175 × 6, 6 · 185 × 3');
  assert.deepEqual(l.chunks.map((c) => c.sep), ['', ' · ', ', ', ' · ']);
  assert.equal(l.spoken, '185 pounds, 5 reps; then 175 pounds, 6 and 6 reps; then 185 pounds, 3 reps');
});

test('setsLine: a set in the other unit is converted, and groups by what is shown', () => {
  // 100 kg is 220.5 lb shown; 225 lb stays.
  assert.equal(line([ds('a', { weight: 100, unit: 'kg', reps: 5 }), ds('b', { weight: 225, reps: 5 })], 'weighted').text, '220.5 × 5 · 225 × 5');
  // 225 lb shows as 102 kg (converted weights round to the half), so it
  // joins a typed 102 kg.
  assert.equal(line([ds('a', { weight: 225, reps: 5 }), ds('b', { weight: 102, unit: 'kg', reps: 4 })], 'weighted', 'kg').text, '102 × 5, 4');
  // Cardio: 5 km shows as 3.11 mi.
  assert.equal(line([ds('a', { seconds: 1800, distance: 5, unit: 'kg' })], 'cardio', 'lb').text, '30:00 · 3.11 mi');
});

test('setsLine: bodyweight reads BW, or +20 with added weight', () => {
  assert.equal(line([ds('a', { reps: 8 }), ds('b', { weight: 0, reps: 8 }), ds('c', { reps: 7 })], 'bodyweight').text, 'BW × 8, 8, 7');
  const added = line([ds('a', { weight: 20, reps: 8 }), ds('b', { reps: 6 })], 'bodyweight');
  assert.equal(added.text, '+20 × 8 · BW × 6');
  assert.equal(added.spoken, 'plus 20 pounds, 8 reps; then bodyweight, 6 reps');
});

test('setsLine: timed reads its times, with added weight as a group', () => {
  const plain = line([ds('a', { seconds: 45 }), ds('b', { seconds: 40 })], 'timed');
  assert.equal(plain.text, '0:45, 0:40');
  assert.equal(plain.spoken, '0:45 and 0:40');
  assert.equal(line([ds('a', { weight: 25, seconds: 45 }), ds('b', { weight: 25, seconds: 40 })], 'timed').text, '+25 × 0:45, 0:40');
});

test('setsLine: cardio reads time and distance per set', () => {
  const run = line([ds('a', { seconds: 1800, distance: 5, unit: 'kg' })], 'cardio', 'kg');
  assert.equal(run.text, '30:00 · 5 km');
  assert.deepEqual(run.chunks, [{ sep: '', text: '30:00 · 5', unit: 'km' }]);
  assert.equal(run.spoken, '30:00, 5 kilometers');
  assert.equal(line([ds('a', { seconds: 1800 })], 'cardio').text, '30:00', 'no distance');
  assert.equal(line([ds('a', { seconds: 1200, distance: 2 }), ds('b', { seconds: 600, distance: 1 })], 'cardio').text, '20:00 · 2 mi, 10:00 · 1 mi');
});

test('setsLine: blank values read —', () => {
  assert.equal(line([ds('a', { reps: 5 }), ds('b', { reps: 5 })], 'weighted').text, '— × 5, 5');
  assert.equal(line([ds('a', { reps: 5 })], 'weighted').spoken, 'no weight, 5 reps');
  assert.equal(line([ds('a', { weight: 95 })], 'weighted').text, '95 × —');
  assert.equal(line([ds('a', {})], 'timed').text, '—');
  assert.equal(line([ds('a', {})], 'cardio').text, '—');
});

test('setsLine: a drop or myo set adds D or M and stands as its own group', () => {
  const sets = [
    ds('a', { weight: 95, reps: 5 }),
    ds('b', { weight: 95, reps: 5, type: 'drop', parts: [{ id: 'p1', weight: 75, unit: 'lb', reps: 8 }] }),
    ds('c', { weight: 95, reps: 12, type: 'myo', parts: [{ id: 'p2', weight: null, unit: null, reps: 5 }] }),
    ds('d', { weight: 95, reps: 5 }),
  ];
  const l = line(sets, 'weighted');
  assert.equal(l.text, '95 × 5 · D 95 × 5 · M 95 × 12 · 95 × 5');
  assert.equal(l.spoken, '95 pounds, 5 reps; then drop set, 95 pounds, 5 reps; then myo-reps, 95 pounds, 12 reps; then 95 pounds, 5 reps');
  assert.equal(line([ds('a', { reps: 8, type: 'drop', parts: [] })], 'bodyweight').text, 'D BW × 8');
  // Timed and cardio sets are never typed, whatever they hold.
  assert.equal(line([ds('a', { seconds: 45, type: 'drop', parts: [] })], 'timed').text, '0:45');
});

test('setsLine, no weight (phase 19): reps alone, from the entry and never from a blank weight', () => {
  const off = { noWeight: true };
  const sets = [ds('a', { reps: 20 }), ds('b', { reps: 19 }), ds('c', { reps: 18 })];
  const plain = line(sets, 'weighted', 'lb', off);
  assert.equal(plain.text, '20, 19, 18 reps');
  assert.equal(plain.spoken, '20, 19 and 18 reps');
  assert.equal(line(sets, 'weighted').text, '— × 20, 19, 18');
  assert.equal(line(sets.slice(0, 1), 'weighted', 'lb', off).text, '20 reps');

  const typed = line([...sets.slice(0, 2), ds('d', {
    reps: 15, type: 'drop', parts: [{ id: 'p', weight: null, unit: 'lb', reps: 10 }],
  })], 'weighted', 'lb', off);
  assert.equal(typed.text, '20, 19 reps · D 15 reps');
  assert.equal(typed.spoken, '20 and 19 reps; then drop set, 15 reps');
});

test('setsLine: only done sets; null for a skipped entry or one with none done', () => {
  assert.equal(line([ds('a', { weight: 95, reps: 5 }), ds('b', { weight: 95, reps: 5, done: false })], 'weighted').text, '95 × 5');
  assert.equal(line([ds('a', { weight: 95, reps: 5, done: false })], 'weighted'), null);
  assert.equal(line([], 'weighted'), null);
  assert.equal(line([ds('a', { weight: 95, reps: 5 })], 'weighted', 'lb', { skipped: true }), null);
  // An unknown kind reads as weighted.
  assert.equal(line([ds('a', { weight: 95, reps: 5 })], undefined).text, '95 × 5');
});
