// Split — cardio stats: weekly totals, a card per activity and an
// activity's detail (SPEC §3 Stats, Cardio, phase 11).
// Pure: no DOM, storage, clock or randomness; the caller passes today's
// local date ('YYYY-MM-DD', retention.js's localDate), the exercise lookup
// and the units in. Nothing here is stored (SPEC §1.3).
//
// - Only done sets in finished sessions count, by the session's local
//   start date. A session's sets of one exercise add up.
// - Weeks run Sunday to Saturday, like the calendar: 8 of them, ending
//   with this one.
// - Distance is never added across activities. Distances are shown in the
//   distance unit that goes with `units` (mi with lb, km with kg).
// - Pace and speed come from the sets with a distance (their time and
//   distance), so a set logged without one doesn't slow them down.
// - exerciseOf: id → exercise, or null/undefined when it isn't known.
//   Unknown exercises are left out (they can't be told to be cardio);
//   hidden custom ones still count.

import { lastDays } from './muscles.js';
import { lineGeometry, monthSpan, snapScale } from './progress.js';
import { localDate } from './retention.js';
import {
  MONTHS_SHORT, convertDistance, dayLabel, distanceUnit, formatDistance, formatPace, formatSpeed, formatTime,
  pace, paceUnit, speed, speedUnit,
} from './units.js';

// Weekly bars shown, this week included.
export const CARDIO_WEEKS = 8;

const DAYS_PER_WEEK = 7;
// Bests compare sums of converted distances, so two equal ones can differ
// in the last bits; within this they're a tie.
const EPS = 1e-9;

// ── Weeks ───────────────────────────────────────────────────────────

// The 8 Sunday-first weeks ending this week: each week's Sunday, oldest
// first, and a lookup from a date to its week's index. Dates after today
// or before the first Sunday aren't in it.
function weeksTo(today) {
  // lastDays counts dates in UTC, so a clock change can't skip or repeat
  // one; the weekday is read from the date in UTC too (as calendar.js).
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const dates = lastDays(today, (CARDIO_WEEKS - 1) * DAYS_PER_WEEK + weekday + 1);
  const index = new Map(dates.map((date, i) => [date, Math.floor(i / DAYS_PER_WEEK)]));
  const starts = dates.filter((_, i) => i % DAYS_PER_WEEK === 0);
  return { starts, index };
}

// ── Rows: one per session and cardio exercise ───────────────────────

// Each finished session's cardio, per exercise, oldest first:
//   { sessionId, startedAt, date, exercise, seconds, distance,
//     paceSeconds, paceDistance }
// seconds: every done set's time; distance: the done sets' distances in
// units' distance unit, or null when none has one; paceSeconds and
// paceDistance: the time and distance of the sets with a distance.
function cardioRows(sessions, exerciseOf, units) {
  const to = distanceUnit(units);
  const rows = [];
  for (const session of sessions) {
    if (!session?.finishedAt) continue;
    const byExercise = new Map();
    for (const entry of session.entries) {
      if (entry.skipped) continue;
      const exercise = exerciseOf(entry.exerciseId);
      if (exercise?.kind !== 'cardio') continue;
      const done = entry.sets.filter((s) => s.done);
      if (done.length === 0) continue;
      const row = byExercise.get(exercise.id) ?? {
        sessionId: session.id,
        startedAt: session.startedAt,
        date: localDate(session.startedAt),
        exercise,
        seconds: 0,
        distance: null,
        paceSeconds: 0,
        paceDistance: 0,
      };
      for (const set of done) {
        const seconds = set.seconds > 0 ? set.seconds : 0;
        row.seconds += seconds;
        if (set.distance > 0) {
          const d = convertDistance(set.distance, distanceUnit(set.unit ?? units), to);
          row.distance = (row.distance ?? 0) + d;
          if (seconds > 0) {
            row.paceSeconds += seconds;
            row.paceDistance += d;
          }
        }
      }
      byExercise.set(exercise.id, row);
    }
    rows.push(...byExercise.values());
  }
  return rows.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}

// Pace (seconds per distance unit) or speed (per hour) of a row's sets with
// a distance, by the exercise's cardioShow; null without one.
function rate(row) {
  const show = row.exercise.cardioShow === 'speed' ? 'speed' : 'pace';
  const value = show === 'speed' ? speed(row.paceSeconds, row.paceDistance) : pace(row.paceSeconds, row.paceDistance);
  return value === null ? null : { show, value };
}

// ── This week (every activity) ──────────────────────────────────────

// The This week card: cardio time and sessions across every activity.
//   thisWeek: { seconds, sessions }, Sunday to today
//   weeks:    8 × { start, seconds, sessions }, oldest first (start: the
//             week's Sunday); the last one is this week
// A session with cardio counts once, however many activities it has; a
// mixed lift-and-cardio session counts only its cardio time. Only time is
// added here, so `units` doesn't change the result.
export function cardioWeeks({ sessions, today, exerciseOf, units = 'lb' }) {
  const { starts, index } = weeksTo(today);
  const weeks = starts.map((start) => ({ start, seconds: 0, sessions: 0 }));
  const counted = weeks.map(() => new Set());
  for (const row of cardioRows(sessions, exerciseOf, units)) {
    const i = index.get(row.date);
    if (i === undefined) continue;
    weeks[i].seconds += row.seconds;
    counted[i].add(row.sessionId);
  }
  weeks.forEach((week, i) => { week.sessions = counted[i].size; });
  const { seconds, sessions: count } = weeks.at(-1);
  return { thisWeek: { seconds, sessions: count }, weeks };
}

// ── A card per activity ─────────────────────────────────────────────

// One card per cardio exercise in kept history, most recently done first
// (ties by name).
//   exercise
//   metric:     'distance', or 'time' for an activity with no distance
//               logged in kept history
//   thisWeek:   this week's distance or seconds
//   bars:       8 weekly values of the same, oldest first
//   latest:     { show: 'pace' | 'speed', value, date } from the newest
//               session with a distance (date: its startedAt), or null
//   lastDone:   the newest session's startedAt
//   distanceUnit
export function cardioCards({ sessions, today, exerciseOf, units }) {
  const { index } = weeksTo(today);
  const byExercise = new Map();
  for (const row of cardioRows(sessions, exerciseOf, units)) {
    if (!byExercise.has(row.exercise.id)) byExercise.set(row.exercise.id, []);
    byExercise.get(row.exercise.id).push(row);
  }
  const cards = [...byExercise.values()].map((rows) => {
    const metric = rows.some((r) => r.distance !== null) ? 'distance' : 'time';
    const bars = Array(CARDIO_WEEKS).fill(0);
    for (const row of rows) {
      const i = index.get(row.date);
      if (i !== undefined) bars[i] += metric === 'distance' ? row.distance ?? 0 : row.seconds;
    }
    const withRate = rows.findLast((r) => rate(r) !== null);
    return {
      exercise: rows[0].exercise,
      metric,
      thisWeek: bars.at(-1),
      bars,
      latest: withRate ? { ...rate(withRate), date: withRate.startedAt } : null,
      lastDone: rows.at(-1).startedAt,
      distanceUnit: distanceUnit(units),
    };
  });
  return cards.sort((a, b) => Date.parse(b.lastDone) - Date.parse(a.lastDone)
    || a.exercise.name.localeCompare(b.exercise.name));
}

// ── An activity's detail ────────────────────────────────────────────

// Stats → a cardio exercise.
//   points: per session with a distance, oldest first:
//           { sessionId, date, seconds, distance, show, value } (date: the
//           startedAt; value: pace or speed from its sets with a distance)
//   weeks:  8 × { start, distance }, oldest first; this week last
//   bests:  { distance, time, fastest }, each null until there's one:
//           distance { value, date, sessionId }, time { value, date,
//           sessionId }, fastest { show, value, distance, date, sessionId }
//           (the lowest pace or the highest speed). The earliest session
//           wins a tie.
//   distanceUnit
export function cardioDetail({ sessions, today, exercise, units }) {
  const rows = cardioRows(sessions, (id) => (id === exercise.id ? exercise : null), units);
  const { starts, index } = weeksTo(today);
  const weeks = starts.map((start) => ({ start, distance: 0 }));
  for (const row of rows) {
    const i = index.get(row.date);
    if (i !== undefined) weeks[i].distance += row.distance ?? 0;
  }

  const points = rows.flatMap((row) => {
    const r = rate(row);
    return r ? [{ sessionId: row.sessionId, date: row.startedAt, seconds: row.seconds, distance: row.distance, ...r }] : [];
  });

  const better = (a, b, lower = false) => b === null || (lower ? a < b - EPS : a > b + EPS);
  let distance = null;
  let time = null;
  let fastest = null;
  for (const row of rows) {
    if (row.distance !== null && better(row.distance, distance?.value ?? null)) {
      distance = { value: row.distance, date: row.startedAt, sessionId: row.sessionId };
    }
    if (row.seconds > 0 && better(row.seconds, time?.value ?? null)) {
      time = { value: row.seconds, date: row.startedAt, sessionId: row.sessionId };
    }
  }
  for (const p of points) {
    if (better(p.value, fastest?.value ?? null, p.show === 'pace')) {
      fastest = { show: p.show, value: p.value, distance: p.distance, date: p.date, sessionId: p.sessionId };
    }
  }
  return {
    sessions: rows.length, points, weeks, bests: { distance, time, fastest }, distanceUnit: distanceUnit(units),
  };
}

// ── Drawing helpers (DESIGN §7.15–7.16, §8 Stats) ───────────────────

// A pace or speed as shown ("5:12", "10.0") and its unit ("/km", "mph").
export const rateText = (show, value) => (show === 'speed' ? formatSpeed(value) : formatPace(value));
export const rateUnit = (show, distUnit) => (show === 'speed' ? speedUnit(distUnit) : paceUnit(distUnit));

// Gridline steps: 15 s for pace, 0.5 for speed.
export const RATE_STEP = Object.freeze({ pace: 15, speed: 0.5 });

// The pace or speed chart (cardioDetail's points, at least one), in
// lineGeometry()'s shape. Pace is flipped, so faster sits higher.
export function rateGeometry(points, { width, height, top = 0, bottom = 0, side = 0 }) {
  const show = points[0].show;
  return lineGeometry(points, {
    value: (p) => p.value,
    scale: snapScale(points.map((p) => p.value), RATE_STEP[show]),
    flip: show === 'pace',
    width, height, top, bottom, side,
  });
}

// The chart's aria-label: "Pace, 5:12 to 5:48 per km, Sep to Nov", or
// "Speed, 18.5 to 24.0 km/h, Sep to Nov". Values as shown, low to high
// (for pace, fastest first); units spelled for speech.
export function rateChartLabel(points, distUnit) {
  const show = points[0].show;
  const values = points.map((p) => p.value);
  const lo = rateText(show, Math.min(...values));
  const hi = rateText(show, Math.max(...values));
  const range = lo === hi ? lo : `${lo} to ${hi}`;
  const unit = show === 'speed' ? speedUnit(distUnit) : `per ${distUnit === 'mi' ? 'mile' : 'km'}`;
  return `${show === 'speed' ? 'Speed' : 'Pace'}, ${range} ${unit}, ${monthSpan(points)}`;
}

// Bar heights, 0–1, as a share of `top` (the highest value by default),
// from zero. With nothing above zero, every bar is 0.
export function weekBars(values, top = Math.max(0, ...values)) {
  return values.map((v) => (top > 0 && v > 0 ? Math.min(v / top, 1) : 0));
}

// The weekly distance chart's axis: the top line rounds the highest week
// up to 1, 2 or 5 × a power of ten; the middle is halfway; the bottom 0.
//   { top, grid: [top, mid, 0] }
export function barAxis(max) {
  let top = 1;
  if (max > 0) {
    const power = 10 ** Math.floor(Math.log10(max));
    top = [1, 2, 5, 10].map((m) => Number((m * power).toPrecision(12))).find((t) => t >= max - EPS);
  }
  return { top, grid: [top, Number((top / 2).toPrecision(12)), 0] };
}

// A week's Sunday ('YYYY-MM-DD') as "Oct 12", with the year when it isn't
// today's ("Dec 28, 2025").
export function weekLabel(start, today) {
  const [y, m, d] = start.split('-').map(Number);
  const label = `${MONTHS_SHORT[m - 1]} ${d}`;
  return y === Number(today.slice(0, 4)) ? label : `${label}, ${y}`;
}

// The detail hero's source line: "5 km in 26:00 · Nov 28" (now: an ISO
// timestamp, for "Today" and "Yesterday").
export function rateSourceLine(point, distUnit, now) {
  return `${formatDistance(point.distance)} ${distUnit} in ${formatTime(point.seconds)} · ${dayLabel(point.date, now)}`;
}
