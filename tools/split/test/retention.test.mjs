import { test } from 'node:test';
import assert from 'node:assert/strict';

import { monthsToPrune, pruneSummary, pruneLine, deleteAllLine, localDate, oldestKeptDate } from '../js/retention.js';

// Every month from 2025-01 to 2026-11.
const ALL = [];
for (let y = 2025; y <= 2026; y++) {
  for (let m = 1; m <= 12; m++) if (y < 2026 || m <= 11) ALL.push(`${y}-${String(m).padStart(2, '0')}`);
}

// ── monthsToPrune ───────────────────────────────────────────────────

test('6 months: on 2026-11-22, 2026-05 is kept and 2026-04 and earlier go (the SPEC example)', () => {
  const gone = monthsToPrune(ALL, 6, '2026-11-22');
  assert.equal(gone.at(-1), '2026-04');
  assert.equal(gone[0], '2025-01');
  assert.equal(gone.length, 16);
  assert.ok(!gone.includes('2026-05'));
});

test('1 year: on 2026-11-22, 2025-11 is kept and 2025-10 and earlier go', () => {
  const gone = monthsToPrune(ALL, 12, '2026-11-22');
  assert.deepEqual(gone, ALL.slice(0, ALL.indexOf('2025-10') + 1));
  assert.ok(!gone.includes('2025-11'));
});

test('Forever deletes nothing', () => {
  assert.deepEqual(monthsToPrune(ALL, null, '2026-11-22'), []);
});

test('the 1st and the last day of a month give the same months', () => {
  const first = monthsToPrune(ALL, 6, '2026-11-01');
  const last = monthsToPrune(ALL, 6, '2026-11-30');
  assert.deepEqual(first, last);
  assert.equal(first.at(-1), '2026-04');
  // The next day is a new month, and one more month goes.
  assert.equal(monthsToPrune(ALL, 6, '2026-12-01').at(-1), '2026-05');
  // The last day of the month before keeps one more.
  assert.equal(monthsToPrune(ALL, 6, '2026-10-31').at(-1), '2026-03');
});

test('a window that crosses New Year', () => {
  const months = ['2025-06', '2025-07', '2025-08', '2025-09', '2025-12', '2026-01', '2026-02'];
  // February 2026 − 6 months = August 2025: July and earlier go.
  assert.deepEqual(monthsToPrune(months, 6, '2026-02-14'), ['2025-06', '2025-07']);
  // January 2026 − 12 = January 2025: nothing here is older.
  assert.deepEqual(monthsToPrune(months, 12, '2026-01-01'), []);
  // March 2026 − 12 = March 2025: kept, and February 2025 goes.
  assert.deepEqual(monthsToPrune(['2025-02', '2025-03'], 12, '2026-03-31'), ['2025-02']);
});

test('the edge month is kept, the one before it goes', () => {
  assert.deepEqual(monthsToPrune(['2026-05'], 6, '2026-11-22'), []);
  assert.deepEqual(monthsToPrune(['2026-04'], 6, '2026-11-22'), ['2026-04']);
  assert.deepEqual(monthsToPrune(['2025-11'], 12, '2026-11-22'), []);
  assert.deepEqual(monthsToPrune(['2025-10'], 12, '2026-11-22'), ['2025-10']);
});

test('empty logMonths deletes nothing', () => {
  assert.deepEqual(monthsToPrune([], 6, '2026-11-22'), []);
  assert.deepEqual(monthsToPrune([], 12, '2026-11-22'), []);
});

test('the result is oldest first, whatever order logMonths is in, and new', () => {
  const months = ['2026-01', '2024-03', '2025-07'];
  assert.deepEqual(monthsToPrune(months, 6, '2026-11-22'), ['2024-03', '2025-07', '2026-01']);
  assert.deepEqual(months, ['2026-01', '2024-03', '2025-07']);
});

test('a keepHistory that isn\'t 6, 12 or null deletes nothing', () => {
  for (const bad of [0, 3, -6, '6', undefined, NaN]) {
    assert.deepEqual(monthsToPrune(ALL, bad, '2026-11-22'), [], String(bad));
  }
});

test('a today that isn\'t a YYYY-MM-DD date throws', () => {
  for (const bad of ['2026-11', '2026-13-01', '', undefined]) {
    assert.throws(() => monthsToPrune(ALL, 6, bad), /Not a date/);
  }
});

test('localDate: the local calendar date of a timestamp', () => {
  assert.equal(localDate(new Date(2026, 10, 30, 23, 59).toISOString()), '2026-11-30');
  assert.equal(localDate(new Date(2026, 0, 1, 0, 1).toISOString()), '2026-01-01');
});

// ── Summary and line ────────────────────────────────────────────────

const s = (id) => ({ id });

test('pruneSummary: sessions counted from the loaded months, deleted ones skipped', () => {
  const loaded = {
    '2026-03': { a: s('a'), b: s('b') },
    '2026-04': { c: s('c'), d: null },
    '2026-05': { e: s('e') },
  };
  assert.deepEqual(pruneSummary(loaded, ['2026-03', '2026-04']), { sessions: 3, months: ['2026-03', '2026-04'] });
  assert.deepEqual(pruneSummary(loaded, ['2026-01']), { sessions: 0, months: ['2026-01'] });
  assert.deepEqual(pruneSummary(loaded, []), { sessions: 0, months: [] });
});

test('pruneLine: one month, or a count and range', () => {
  assert.equal(pruneLine({ sessions: 3, months: ['2026-04'] }), '3 sessions in Apr 2026 will be deleted.');
  assert.equal(pruneLine({ sessions: 1, months: ['2026-04'] }), '1 session in Apr 2026 will be deleted.');
  assert.equal(pruneLine({ sessions: 14, months: ['2025-06', '2025-09', '2026-04'] }),
    '14 sessions in 3 months, Jun 2025 – Apr 2026, will be deleted.');
});

// ── Delete history's line ───────────────────────────────────────────

test('deleteAllLine: several months', () => {
  const months = ['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  assert.equal(deleteAllLine({ sessions: 52, months }), 'All 52 sessions in 9 months will be deleted.');
});

test('deleteAllLine: one month', () => {
  assert.equal(deleteAllLine({ sessions: 3, months: ['2026-04'] }), 'All 3 sessions in Apr 2026 will be deleted.');
});

test('deleteAllLine: one session', () => {
  assert.equal(deleteAllLine({ sessions: 1, months: ['2026-04'] }), '1 session in Apr 2026 will be deleted.');
});

test('deleteAllLine from pruneSummary over every month, deleted sessions skipped', () => {
  const loaded = {
    '2026-10': { a: s('a'), b: null },
    '2026-11': { c: s('c'), d: s('d') },
  };
  assert.equal(deleteAllLine(pruneSummary(loaded, ['2026-10', '2026-11'])),
    'All 3 sessions in 2 months will be deleted.');
  assert.equal(deleteAllLine(pruneSummary(loaded, ['2026-10'])), '1 session in Oct 2026 will be deleted.');
});

// ── oldestKeptDate (History's earliest date, step 11.9) ─────────────

test('oldestKeptDate: the first day of the oldest month Keep history keeps', () => {
  assert.equal(oldestKeptDate(6, '2026-11-22'), '2026-05-01');
  assert.equal(oldestKeptDate(12, '2026-11-22'), '2025-11-01');
  assert.equal(oldestKeptDate(6, '2026-03-01'), '2025-09-01', 'across New Year, on the 1st');
  assert.equal(oldestKeptDate(12, '2026-01-31'), '2025-01-01', 'on the last day of January');
  assert.equal(oldestKeptDate(6, '2026-12-31'), '2026-06-01');
  assert.equal(oldestKeptDate(null, '2026-11-22'), null, 'Forever');
  assert.equal(oldestKeptDate(3, '2026-11-22'), null, 'an unknown setting limits nothing, as it prunes nothing');
  assert.throws(() => oldestKeptDate(6, 'nope'), /Not a date/);
});

test('oldestKeptDate: its month is kept and the month before it is pruned', () => {
  for (const [keep, today] of [[6, '2026-11-22'], [12, '2026-01-31'], [6, '2026-03-01']]) {
    const kept = oldestKeptDate(keep, today).slice(0, 7);
    const pruned = monthsToPrune(ALL, keep, today);
    assert.ok(!pruned.includes(kept), `${kept} kept`);
    assert.equal(pruned.at(-1), ALL[ALL.indexOf(kept) - 1], 'the month before goes');
  }
});
