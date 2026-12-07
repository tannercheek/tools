// Split — training calendar: which of the last 17 weeks' days had strength,
// cardio or both (SPEC §3 History, DESIGN §7.20).
// Pure: no DOM, storage, clock or randomness; the caller passes today's
// local date ('YYYY-MM-DD', retention.js's localDate) and the exercise
// lookup in. Nothing here is stored (SPEC §1.3).
//
// exerciseOf: id → exercise, or null/undefined for one it doesn't know, as
// in muscles.js.

import { lastDays } from './muscles.js';
import { localDate } from './retention.js';
import { MONTHS_SHORT } from './units.js';

// Weeks shown, this week included.
export const CALENDAR_WEEKS = 17;

const DAYS_PER_WEEK = 7;

// A month label is wider than one column, so one this close to the next
// would touch it (DESIGN §7.20).
const LABEL_WEEKS = 2;

// What History's calendar shows. `sessions` is every kept session.
//   weeks:    17 weeks, oldest first, each 7 days from Sunday:
//             { date, type }, where type is 'none', 'strength', 'cardio' or
//             'both'; null for a day after today
//   months:   [{ label, week }]: 'Nov' and the index of the week it's above
//   thisWeek: { strength, cardio }: days with each, from Sunday to today
//   totals:   the same for all 17 weeks
// A day with both counts once in each.
export function trainingCalendar(sessions, today, exerciseOf) {
  const trained = trainedDays(sessions, exerciseOf);
  // lastDays counts dates in UTC, so a clock change can't skip or repeat
  // one. The weekday is read from the date in UTC too.
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const dates = lastDays(today, (CALENDAR_WEEKS - 1) * DAYS_PER_WEEK + weekday + 1);
  const days = dates.map((date) => ({ date, type: dayType(trained.get(date)) }));

  const weeks = Array.from({ length: CALENDAR_WEEKS }, (_, week) =>
    Array.from({ length: DAYS_PER_WEEK }, (_, day) => days[week * DAYS_PER_WEEK + day] ?? null));
  return {
    weeks,
    months: monthLabels(dates),
    thisWeek: countDays(weeks[CALENDAR_WEEKS - 1]),
    totals: countDays(days),
  };
}

// ── Days ────────────────────────────────────────────────────────────

// What was trained on each local start date: Map of date → Set of
// 'strength' and 'cardio'. Only done sets in finished sessions count.
function trainedDays(sessions, exerciseOf) {
  const byDate = new Map();
  for (const session of sessions) {
    if (!session?.finishedAt) continue;
    const types = sessionTraining(session, exerciseOf);
    if (types.size === 0) continue;
    const date = localDate(session.startedAt);
    if (!byDate.has(date)) byDate.set(date, new Set());
    for (const type of types) byDate.get(date).add(type);
  }
  return byDate;
}

// What one session trained, by the same rules as a day: 'none',
// 'strength', 'cardio' or 'both'. History's rows pick their icon by it
// (DESIGN §8 History).
export function sessionType(session, exerciseOf) {
  return dayType(sessionTraining(session, exerciseOf));
}

// A session's Set of 'strength' and 'cardio', from entries with a done set.
function sessionTraining(session, exerciseOf) {
  const types = new Set();
  for (const entry of session.entries) {
    if (entry.skipped || !entry.sets.some((s) => s.done)) continue;
    types.add(trainingType(exerciseOf(entry.exerciseId)));
  }
  return types;
}

// Every kind but cardio is strength, and so is an unknown exercise.
const trainingType = (exercise) => (exercise?.kind === 'cardio' ? 'cardio' : 'strength');

function dayType(types) {
  if (!types || types.size === 0) return 'none';
  if (types.size > 1) return 'both';
  return types.has('cardio') ? 'cardio' : 'strength';
}

function countDays(days) {
  const count = (type) => days.filter((day) => day?.type === type || day?.type === 'both').length;
  return { strength: count('strength'), cardio: count('cardio') };
}

// ── Month labels ────────────────────────────────────────────────────

// The first week gets the month it starts in, and every later month goes
// above the week with its 1st. `dates` ends today, so a month that starts
// later this week has no label yet. A label that would touch the next one
// is left out; only the first week's ever can be, as months are at least
// four weeks apart.
function monthLabels(dates) {
  return dates
    .map((date, i) => ({ date, week: Math.floor(i / DAYS_PER_WEEK) }))
    .filter(({ date }, i) => i === 0 || date.endsWith('-01'))
    .map(({ date, week }) => ({ label: MONTHS_SHORT[Number(date.slice(5, 7)) - 1], week }))
    .filter(({ week }, i, labels) => i === labels.length - 1 || labels[i + 1].week - week >= LABEL_WEEKS);
}
