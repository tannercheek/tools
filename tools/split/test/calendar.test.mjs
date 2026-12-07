import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CALENDAR_WEEKS, sessionType, trainingCalendar } from '../js/calendar.js';
import { exerciseIndex, removeCustomExercise } from '../js/library.js';
import { finishSession } from '../js/session.js';
import { calendarLabel } from '../js/ui/calendar.js';

// A fixed timezone with clock changes, as in muscles.test.mjs. In 2026 New
// York's clocks go forward on Mar 8 and back on Nov 1.
process.env.TZ = 'America/New_York';

// Local time → ISO timestamp.
const at = (y, m, d, h = 12, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s).toISOString();

// A Tuesday: this week is Nov 29 – Dec 5, and the first day shown is Aug 9.
const TODAY = '2026-12-01';

const exercise = (id, kind, extra = {}) =>
  ({ id, name: id, kind, equipment: null, region: 'upper', muscles: { primary: ['chest'], secondary: [] }, ...extra });
const CURL = exercise('c-curl', 'weighted', { custom: true });
const BIKE = exercise('c-bike', 'cardio', { custom: true });

const lookup = (custom) => {
  const index = exerciseIndex([
    exercise('bench', 'weighted'), exercise('pushup', 'bodyweight'),
    exercise('plank', 'timed'), exercise('run', 'cardio'),
  ], custom);
  return (id) => index.get(id);
};
const exerciseOf = lookup([CURL, BIKE]);

let n = 0;
const sets = (count, done = true) => Array.from({ length: count }, () =>
  ({ id: `set${n++}`, done, doneAt: done ? at(2026, 11, 1) : null }));
const entry = (exerciseId, entrySets = sets(1), extra = {}) =>
  ({ id: `e${n++}`, exerciseId, group: null, why: '', sets: entrySets, ...extra });
const session = (startedAt, entries, extra = {}) =>
  ({ id: `s${n++}`, routineId: null, workoutId: null, name: '', startedAt, finishedAt: startedAt, entries, ...extra });

const calendar = (sessions, today = TODAY, find = exerciseOf) => trainingCalendar(sessions, today, find);

// The days that aren't blank, oldest first.
const shown = ({ weeks }) => weeks.flat().filter(Boolean);

// Every trained day: { '2026-11-30': 'strength', … }.
const trained = (result) => Object.fromEntries(
  shown(result).filter((d) => d.type !== 'none').map((d) => [d.date, d.type]));

// ── Types of day ────────────────────────────────────────────────────

test('a day is none, strength, cardio or both', () => {
  const { weeks } = calendar([
    session(at(2026, 11, 23), [entry('bench')]),
    session(at(2026, 11, 24), [entry('run')]),
    session(at(2026, 11, 25), [entry('bench'), entry('run')]),
  ]);
  assert.deepEqual(weeks[15], [
    { date: '2026-11-22', type: 'none' },
    { date: '2026-11-23', type: 'strength' },
    { date: '2026-11-24', type: 'cardio' },
    { date: '2026-11-25', type: 'both' },
    { date: '2026-11-26', type: 'none' },
    { date: '2026-11-27', type: 'none' },
    { date: '2026-11-28', type: 'none' },
  ]);
});

test('weighted, bodyweight and timed exercises are strength; only cardio is cardio', () => {
  const type = (id) => trained(calendar([session(at(2026, 11, 30), [entry(id)])]))['2026-11-30'];
  for (const id of ['bench', 'pushup', 'plank', 'c-curl']) assert.equal(type(id), 'strength', id);
  for (const id of ['run', 'c-bike']) assert.equal(type(id), 'cardio', id);
});

test('one mixed session makes a day both, whichever comes first', () => {
  for (const ids of [['bench', 'run'], ['run', 'bench'], ['run', 'plank', 'run']]) {
    const result = calendar([session(at(2026, 11, 30), ids.map((id) => entry(id)))]);
    assert.deepEqual(trained(result), { '2026-11-30': 'both' }, ids.join());
  }
});

test('two sessions on one day: different types make it both, the same type doesn\'t', () => {
  const pair = (a, b) => calendar([
    session(at(2026, 11, 30, 18), [entry(b)]),
    session(at(2026, 11, 30, 7), [entry(a)]),
  ]);
  assert.deepEqual(trained(pair('bench', 'run')), { '2026-11-30': 'both' });
  assert.deepEqual(trained(pair('run', 'bench')), { '2026-11-30': 'both' });

  const strength = pair('bench', 'plank');
  assert.deepEqual(trained(strength), { '2026-11-30': 'strength' });
  assert.deepEqual(strength.thisWeek, { strength: 1, cardio: 0 });

  const cardio = pair('run', 'run');
  assert.deepEqual(trained(cardio), { '2026-11-30': 'cardio' });
  assert.deepEqual(cardio.thisWeek, { strength: 0, cardio: 1 });
});

// ── What counts ─────────────────────────────────────────────────────

test('skipped entries and sets that aren\'t done don\'t count', () => {
  const result = calendar([
    // Only the run was done, so this isn't both.
    session(at(2026, 11, 30), [entry('bench', [], { skipped: true }), entry('run')]),
    // Nothing was done.
    session(at(2026, 11, 29), [entry('bench', [], { skipped: true })]),
    session(at(2026, 11, 28), [entry('bench', sets(3, false))]),
    session(at(2026, 11, 27), [entry('bench', [])]),
    session(at(2026, 11, 26), []),
    // Never saved like this, but skipped still wins.
    session(at(2026, 11, 25), [entry('bench', sets(1), { skipped: true })]),
    // One done set is enough.
    session(at(2026, 11, 24), [entry('bench', [...sets(2, false), ...sets(1)])]),
  ]);
  assert.deepEqual(trained(result), { '2026-11-30': 'cardio', '2026-11-24': 'strength' });
});

test('an exercise skipped on Finish doesn\'t count', () => {
  const active = session(at(2026, 11, 30), [entry('bench', sets(3, false)), entry('run')], { finishedAt: null });
  const finished = finishSession(active, at(2026, 11, 30, 13));
  assert.equal(finished.entries[0].skipped, true);
  assert.deepEqual(trained(calendar([finished])), { '2026-11-30': 'cardio' });
});

test('sessions in progress and deleted (null) sessions don\'t count', () => {
  const result = calendar([
    session(at(2026, 11, 30), [entry('bench')], { finishedAt: null }),
    null,
    session(at(2026, 11, 29), [entry('run')]),
  ]);
  assert.deepEqual(trained(result), { '2026-11-29': 'cardio' });
});

test('an unknown exercise is strength', () => {
  const result = calendar([
    session(at(2026, 11, 30), [entry('gone')]),
    session(at(2026, 11, 29), [entry('gone'), entry('run')]),
  ]);
  assert.deepEqual(trained(result), { '2026-11-30': 'strength', '2026-11-29': 'both' });
  assert.deepEqual(trained(calendar([session(at(2026, 11, 30), [entry('run')])], TODAY, () => null)),
    { '2026-11-30': 'strength' });
});

test('a hidden custom cardio exercise is still cardio', () => {
  const custom = removeCustomExercise([BIKE], 'c-bike', true);
  assert.equal(custom[0].hidden, true);
  const result = calendar([session(at(2026, 11, 30), [entry('c-bike')])], TODAY, lookup(custom));
  assert.deepEqual(trained(result), { '2026-11-30': 'cardio' });
});

// ── One session (History's row icon) ────────────────────────────────

test('a session is none, strength, cardio or both, by the same rules as a day', () => {
  const type = (entries) => sessionType(session(at(2026, 11, 30), entries), exerciseOf);
  assert.equal(type([entry('bench'), entry('plank')]), 'strength');
  assert.equal(type([entry('run'), entry('c-bike')]), 'cardio');
  assert.equal(type([entry('run'), entry('pushup')]), 'both');
  assert.equal(type([entry('gone')]), 'strength');
  // Only done sets count, so a run with a skipped lift is cardio.
  assert.equal(type([entry('bench', [], { skipped: true }), entry('run')]), 'cardio');
  assert.equal(type([entry('run', sets(2, false))]), 'none');
  assert.equal(type([]), 'none');
});

test('with no sessions, every day shown is none and the counts are 0', () => {
  const result = calendar([]);
  assert.equal(shown(result).length, 115);
  assert.deepEqual(trained(result), {});
  assert.deepEqual(result.thisWeek, { strength: 0, cardio: 0 });
  assert.deepEqual(result.totals, { strength: 0, cardio: 0 });
});

test('the sessions passed in aren\'t changed', () => {
  const list = [session(at(2026, 11, 30), [entry('bench'), entry('run')])];
  const before = structuredClone(list);
  calendar(list);
  assert.deepEqual(list, before);
});

// ── Days shown ──────────────────────────────────────────────────────

test('the first day shown counts and the day before it doesn\'t', () => {
  const result = calendar([
    session(at(2026, 8, 8, 23, 59, 59), [entry('run')]),
    session(at(2026, 8, 9, 0), [entry('bench')]),
  ]);
  assert.equal(result.weeks[0][0].date, '2026-08-09');
  assert.deepEqual(trained(result), { '2026-08-09': 'strength' });
  assert.deepEqual(result.totals, { strength: 1, cardio: 0 });
});

test('today is the last day shown, and it counts', () => {
  const result = calendar([session(at(2026, 12, 1, 23, 59, 59), [entry('bench')])]);
  assert.deepEqual(result.weeks[16], [
    { date: '2026-11-29', type: 'none' },
    { date: '2026-11-30', type: 'none' },
    { date: '2026-12-01', type: 'strength' },
    null, null, null, null,
  ]);
  assert.deepEqual(result.thisWeek, { strength: 1, cardio: 0 });
});

test('days after today are blank, even with a session on one, and don\'t count', () => {
  const result = calendar([
    session(at(2026, 12, 2, 0), [entry('bench')]),
    session(at(2026, 12, 5), [entry('run')]),
    session(at(2027, 3, 1), [entry('run')]),
  ]);
  assert.deepEqual(result.weeks[16].slice(3), [null, null, null, null]);
  assert.deepEqual(trained(result), {});
  assert.deepEqual(result.thisWeek, { strength: 0, cardio: 0 });
  assert.deepEqual(result.totals, { strength: 0, cardio: 0 });
});

test('on a Sunday this week has one day; on a Saturday it has all seven', () => {
  const sunday = calendar([], '2026-11-29');
  assert.deepEqual(sunday.weeks[16], [{ date: '2026-11-29', type: 'none' }, null, null, null, null, null, null]);
  assert.equal(sunday.weeks[0][0].date, '2026-08-09');

  const saturday = calendar([], '2026-11-28');
  assert.equal(saturday.weeks[16][6].date, '2026-11-28');
  assert.equal(saturday.weeks[0][0].date, '2026-08-02');
  assert.equal(shown(saturday).length, 119);
});

test('every day for two years: 17 weeks of 7 from a Sunday, each date once, ending today', () => {
  assert.equal(CALENDAR_WEEKS, 17);
  for (let i = 0; i < 731; i++) {
    const day = new Date(Date.UTC(2026, 0, 1 + i));
    const today = day.toISOString().slice(0, 10);
    const result = calendar([], today);
    const dates = shown(result).map((d) => d.date);

    assert.equal(result.weeks.length, 17, today);
    assert.ok(result.weeks.every((week) => week.length === 7), today);
    assert.equal(dates.length, 16 * 7 + day.getUTCDay() + 1, today);
    assert.equal(dates.at(-1), today);
    assert.equal(new Date(dates[0]).getUTCDay(), 0, today);
    dates.forEach((date, d) => {
      const expected = new Date(Date.UTC(2026, 0, 1 + i - (dates.length - 1 - d)));
      assert.equal(date, expected.toISOString().slice(0, 10));
    });
    // Blank days are only ever at the end.
    assert.ok(result.weeks.flat().slice(dates.length).every((d) => d === null), today);
  }
});

test('a date that isn\'t YYYY-MM-DD throws', () => {
  for (const bad of ['today', '2026-12', undefined, null]) {
    assert.throws(() => trainingCalendar([], bad, exerciseOf), /Not a date/, String(bad));
  }
});

// ── Counts ──────────────────────────────────────────────────────────

test('a day with both counts once in each, and this week starts on Sunday', () => {
  const result = calendar([
    session(at(2026, 8, 9), [entry('run')]),                         // first day shown
    session(at(2026, 10, 14), [entry('bench'), entry('run')]),
    session(at(2026, 11, 28, 23, 59), [entry('bench')]),             // last week's Saturday
    session(at(2026, 11, 29, 0), [entry('bench'), entry('pushup')]), // this week's Sunday
    session(at(2026, 11, 30), [entry('bench', sets(5))]),
    session(at(2026, 12, 1, 7), [entry('run', sets(2))]),
    session(at(2026, 12, 1, 18), [entry('plank')]),
  ]);
  assert.deepEqual(result.thisWeek, { strength: 3, cardio: 1 });
  assert.deepEqual(result.totals, { strength: 5, cardio: 3 });
});

test('the screen-reader label gives the totals, with "day" for 1', () => {
  assert.equal(calendarLabel({ strength: 41, cardio: 18 }), 'Last 17 weeks: 41 strength days, 18 cardio days');
  assert.equal(calendarLabel({ strength: 1, cardio: 0 }), 'Last 17 weeks: 1 strength day, 0 cardio days');
});

// ── Midnight, New Year and clock changes ────────────────────────────

test('a session belongs to the local date it started on', () => {
  // 11:59 pm on Nov 30 in New York is already Dec 1 in UTC. It finishes
  // after midnight.
  const late = session(at(2026, 11, 30, 23, 59, 59), [entry('bench')], { finishedAt: at(2026, 12, 1, 1) });
  assert.equal(late.startedAt.slice(0, 10), '2026-12-01');
  const early = session(at(2026, 12, 1, 0), [entry('run')]);
  assert.deepEqual(trained(calendar([late, early])),
    { '2026-11-30': 'strength', '2026-12-01': 'cardio' });
});

test('New Year falls inside a week, and the days before it still count', () => {
  const result = calendar([
    session(at(2026, 12, 27), [entry('bench')]),
    session(at(2026, 12, 31, 23, 59, 59), [entry('run')]), // 2027 in UTC
    session(at(2027, 1, 1, 0), [entry('bench')]),
  ], '2027-01-01');
  assert.deepEqual(result.weeks[16], [
    { date: '2026-12-27', type: 'strength' },
    { date: '2026-12-28', type: 'none' },
    { date: '2026-12-29', type: 'none' },
    { date: '2026-12-30', type: 'none' },
    { date: '2026-12-31', type: 'cardio' },
    { date: '2027-01-01', type: 'strength' },
    null,
  ]);
  assert.equal(result.weeks[0][0].date, '2026-09-06');
  assert.deepEqual(result.thisWeek, { strength: 2, cardio: 1 });
});

test('a clock change doesn\'t skip, repeat or move a day', () => {
  // Forward on Sunday Mar 8 (a 23-hour day).
  const spring = calendar([
    session(at(2026, 3, 7, 23, 59), [entry('run')]),
    session(at(2026, 3, 8, 0), [entry('bench')]),
    session(at(2026, 3, 8, 23, 59), [entry('run')]),
    session(at(2026, 3, 9, 0), [entry('bench')]),
  ], '2026-03-10');
  assert.equal(spring.weeks[0][0].date, '2025-11-16');
  assert.deepEqual(spring.weeks[16].slice(0, 3).map((d) => d.date), ['2026-03-08', '2026-03-09', '2026-03-10']);
  assert.deepEqual(trained(spring),
    { '2026-03-07': 'cardio', '2026-03-08': 'both', '2026-03-09': 'strength' });
  assert.deepEqual(spring.thisWeek, { strength: 2, cardio: 1 });

  // Back on Sunday Nov 1 (a 25-hour day). 1:30 am happens twice; both are
  // Nov 1.
  const autumn = calendar([
    session(at(2026, 10, 31, 23, 59), [entry('run')]),
    session('2026-11-01T05:30:00.000Z', [entry('bench')]),
    session('2026-11-01T06:30:00.000Z', [entry('run')]),
    session(at(2026, 11, 1, 23, 59), [entry('bench')]),
    session(at(2026, 11, 2, 0), [entry('bench')]),
  ], '2026-11-03');
  assert.equal(autumn.weeks[0][0].date, '2026-07-12');
  assert.deepEqual(autumn.weeks[16].slice(0, 3).map((d) => d.date), ['2026-11-01', '2026-11-02', '2026-11-03']);
  assert.deepEqual(trained(autumn),
    { '2026-10-31': 'cardio', '2026-11-01': 'both', '2026-11-02': 'strength' });
  assert.deepEqual(autumn.thisWeek, { strength: 2, cardio: 1 });
});

// ── Month labels ────────────────────────────────────────────────────

const labels = (today) => calendar([], today).months.map(({ label, week }) => `${label} ${week}`);

test('the first week has its month, and later months go above the week with their 1st', () => {
  assert.deepEqual(calendar([]).months, [
    { label: 'Aug', week: 0 },
    { label: 'Sep', week: 3 },
    { label: 'Oct', week: 7 },
    { label: 'Nov', week: 12 },
    { label: 'Dec', week: 16 },
  ]);
  assert.deepEqual(labels('2027-01-03'), ['Sep 0', 'Oct 2', 'Nov 7', 'Dec 11', 'Jan 15']);
});

test('a month that starts later this week has no label yet', () => {
  assert.deepEqual(labels('2026-11-30'), ['Aug 0', 'Sep 3', 'Oct 7', 'Nov 12']);
});

test('the first label is left out when the next one would touch it', () => {
  // From Sunday Aug 30, so Sep 1 is in the same week.
  assert.deepEqual(labels('2026-12-24'), ['Sep 0', 'Oct 4', 'Nov 9', 'Dec 13']);
  // From Sunday Aug 23, so Sep 1 is in the next week.
  assert.deepEqual(labels('2026-12-17'), ['Sep 1', 'Oct 5', 'Nov 10', 'Dec 14']);
  // From Sunday Aug 16, so Sep 1 is two weeks on and both fit.
  assert.deepEqual(labels('2026-12-10'), ['Aug 0', 'Sep 2', 'Oct 6', 'Nov 11', 'Dec 15']);
});

test('a month starting on the first day shown is labelled once', () => {
  assert.equal(calendar([], '2027-02-24').weeks[0][0].date, '2026-11-01');
  assert.deepEqual(labels('2027-02-24'), ['Nov 0', 'Dec 4', 'Jan 8', 'Feb 13']);
});

test('labels are always at least two weeks apart', () => {
  for (let i = 0; i < 731; i++) {
    const today = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const weeks = calendar([], today).months.map((m) => m.week);
    assert.ok(weeks.length >= 4, today);
    assert.ok(weeks.every((week, j) => j === 0 || week - weeks[j - 1] >= 2), today);
  }
});
