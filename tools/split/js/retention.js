// Split — Keep history: which whole months to delete (SPEC §9 Keep
// history). Pure: no DOM, storage, clock or randomness; the caller passes
// today's local date in.
//
// With a limit of N months, every month before (this month − N) goes. On
// 2026-11-22 with 6 months, 2026-05 is kept (its last days are under 6
// months old) and 2026-04 and earlier are deleted.

import { KEEP_HISTORY } from './model.js';
import { MONTHS_SHORT } from './units.js';

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DAY = /^(\d{4})-(0[1-9]|1[0-2])-\d{2}$/;

// Months since year 0, so months compare and subtract as numbers.
const index = (year, month) => year * 12 + (month - 1);

// The local date of an ISO timestamp, as 'YYYY-MM-DD'.
export function localDate(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// The first day Keep history keeps, 'YYYY-MM-01': the start of (this month
// − N), the oldest month monthsToPrune leaves. null for Forever (or an
// unknown setting, which prunes nothing either).
//   today: the local date, 'YYYY-MM-DD'
export function oldestKeptDate(keepHistory, today) {
  if (keepHistory === null || !KEEP_HISTORY.includes(keepHistory)) return null;
  const day = DAY.exec(String(today));
  if (!day) throw new Error(`Not a date: "${today}"`);
  const i = index(Number(day[1]), Number(day[2])) - keepHistory;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`;
}

// The `YYYY-MM` months in logMonths to delete, oldest first.
//   keepHistory: 6, 12 or null (Forever). Anything else deletes nothing,
//                so a bad setting can never lose data.
//   today:       the local date, 'YYYY-MM-DD'
export function monthsToPrune(logMonths, keepHistory, today) {
  if (keepHistory === null || !KEEP_HISTORY.includes(keepHistory)) return [];
  const day = DAY.exec(String(today));
  if (!day) throw new Error(`Not a date: "${today}"`);
  const oldestKept = index(Number(day[1]), Number(day[2])) - keepHistory;
  return [...logMonths]
    .filter((m) => {
      const match = MONTH.exec(m);
      return match && index(Number(match[1]), Number(match[2])) < oldestKept;
    })
    .sort();
}

// What the confirmation sheet says: { sessions, months } for the months
// being deleted, counted from the loaded month docs ({ month: sessions }).
export function pruneSummary(loadedMonths, months) {
  const sessions = months.reduce((n, m) => n + Object.values(loadedMonths[m] ?? {}).filter(Boolean).length, 0);
  return { sessions, months: [...months] };
}

// "Apr 2026", from 'YYYY-MM'.
const shortMonth = (month) => {
  const [year, m] = month.split('-').map(Number);
  return `${MONTHS_SHORT[m - 1]} ${year}`;
};

// The sheet's one line: "14 sessions in 8 months, Jun 2025 – Apr 2026,
// will be deleted." or "3 sessions in Apr 2026 will be deleted."
export function pruneLine({ sessions, months }) {
  const count = `${sessions} ${sessions === 1 ? 'session' : 'sessions'}`;
  if (months.length === 1) return `${count} in ${shortMonth(months[0])} will be deleted.`;
  const range = `${shortMonth(months[0])} – ${shortMonth(months[months.length - 1])}`;
  return `${count} in ${months.length} months, ${range}, will be deleted.`;
}

// Delete history's line (SPEC §9 Delete history), from pruneSummary over
// every month in logMonths: "All 52 sessions in 9 months will be deleted.",
// "All 3 sessions in Apr 2026 will be deleted." or "1 session in Apr 2026
// will be deleted." ("All 1 session" reads wrong.)
export function deleteAllLine({ sessions, months }) {
  const count = sessions === 1 ? '1 session' : `All ${sessions} sessions`;
  const where = months.length === 1 ? shortMonth(months[0]) : `${months.length} months`;
  return `${count} in ${where} will be deleted.`;
}
