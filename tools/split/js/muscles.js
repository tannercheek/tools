// Split — muscle volume: sets per muscle for finished sessions or a planned
// routine, the 7 / 30 day windows, weekly sets and their zones, relative
// levels 0–3, sets per day, and Train's last workout (SPEC §8).
// Pure: no DOM, storage, clock or randomness; the caller passes today's
// local date ('YYYY-MM-DD', retention.js's localDate) and the exercise
// lookup in. Nothing here is stored (SPEC §1.3).
//
// exerciseOf: id → exercise, or null/undefined for one it doesn't know.
// Build it from exerciseIndex (library.js), which keeps hidden exercises,
// so their sets still count.
//
// Counting gives whole or half sets (a secondary muscle counts half), which
// floating point holds exactly, so sums need no slack. Every count a view
// shows is then rounded to a whole set (SPEC §8 Whole sets): weeklySets,
// plannedWeeklySets, activePlannedWeeklySets and muscleVolume round, so
// zones, levels, shares and legends all work from whole sets.

import { MUSCLES } from './library.js';
import { workoutsPerWeek } from './plan.js';
import { localDate } from './retention.js';

// A done set's worth for its primary and secondary muscles (SPEC §8).
const PRIMARY = 1;
const SECONDARY = 0.5;

// The smallest step between two counts a view shows: a whole set.
const STEP = 1;

// Days in each range, today included; null is all kept history (SPEC §8).
export const RANGE_DAYS = Object.freeze({ week: 7, month: 30, all: null });

const DAYS_PER_WEEK = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

// ── Windows ─────────────────────────────────────────────────────────

// A local date as a day number. It's worked out in UTC, where every day is
// 24 hours, so a clock change can't skip or repeat one.
function dayNumber(date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date));
  if (!match) throw new Error(`Not a date: "${date}"`);
  const [year, month, day] = match.slice(1).map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

// The last `count` local dates, oldest first, ending today.
export function lastDays(today, count) {
  const first = dayNumber(today) - (count - 1);
  return Array.from({ length: count }, (_, i) =>
    new Date((first + i) * DAY_MS).toISOString().slice(0, 10));
}

// The finished sessions in a range ('week', 'month' or 'all'), by local
// start date. `sessions` is what's loaded, which is kept history only
// (SPEC §9). One dated after today is only in 'all'.
export function sessionsInRange(sessions, range, today) {
  if (!Object.hasOwn(RANGE_DAYS, range)) throw new Error(`Unknown range "${range}"`);
  const finished = sessions.filter((s) => s?.finishedAt);
  if (RANGE_DAYS[range] === null) return finished;
  const days = new Set(lastDays(today, RANGE_DAYS[range]));
  return finished.filter((s) => days.has(localDate(s.startedAt)));
}

// How many days a range's weekly average covers (SPEC §8): from the first
// kept session's local date to today, both included, whatever that session
// trained. At least 7, and no longer than the range, so Week is always 7.
// `sessions` is every kept session, not only the range's.
export function averageDays(sessions, range, today) {
  if (!Object.hasOwn(RANGE_DAYS, range)) throw new Error(`Unknown range "${range}"`);
  const last = dayNumber(today);
  const first = sessions
    .filter((s) => s?.finishedAt)
    .reduce((min, s) => Math.min(min, dayNumber(localDate(s.startedAt))), last);
  return Math.min(Math.max(last - first + 1, DAYS_PER_WEEK), RANGE_DAYS[range] ?? Infinity);
}

// ── Counting ────────────────────────────────────────────────────────

// Sets per muscle in finished sessions: { chest: 4.5, … } with all 17
// muscles. Only done sets count. Skipped entries, sessions in progress and
// unknown exercises don't. Cardio counts unless `cardio` is false: the
// summary counts it, zones don't (SPEC §8).
export function sessionSets(sessions, exerciseOf, { cardio = true } = {}) {
  const counts = noSets();
  for (const session of sessions) {
    if (!session?.finishedAt) continue;
    for (const entry of session.entries) {
      if (entry.skipped) continue;
      const exercise = exerciseOf(entry.exerciseId);
      if (!cardio && isCardio(exercise)) continue;
      addSets(counts, exercise, entry.sets.filter((s) => s.done).length);
    }
  }
  return counts;
}

// Planned sets per muscle for one full rotation of a routine (every
// workout once), in the same shape and with the same `cardio` option.
export function routineSets(routine, exerciseOf, { cardio = true } = {}) {
  const counts = noSets();
  for (const workout of routine.workouts) {
    for (const slot of workout.slots) {
      const exercise = exerciseOf(slot.exerciseId);
      if (!cardio && isCardio(exercise)) continue;
      addSets(counts, exercise, slot.sets);
    }
  }
  return counts;
}

const isCardio = (exercise) => exercise?.kind === 'cardio';

const noSets = () => Object.fromEntries(MUSCLES.map((m) => [m, 0]));

// A muscle listed twice counts once, and as primary if it's both. Names
// outside the 17 are passed over.
function addSets(counts, exercise, sets) {
  const primary = new Set(exercise?.muscles?.primary);
  const secondary = new Set(exercise?.muscles?.secondary);
  for (const muscle of MUSCLES) {
    if (primary.has(muscle)) counts[muscle] += sets * PRIMARY;
    else if (secondary.has(muscle)) counts[muscle] += sets * SECONDARY;
  }
}

// ── Weekly sets ─────────────────────────────────────────────────────

// Sets per muscle per week in a range, without cardio, in the same shape as
// sessionSets (SPEC §8). Week is its 7-day total; Month and All time are
// averages over averageDays(), breaks included. `sessions` is every kept
// session: the average needs the first one, even outside the range.
export function weeklySets(sessions, range, today, exerciseOf) {
  const counts = sessionSets(sessionsInRange(sessions, range, today), exerciseOf, { cardio: false });
  return scaleSets(counts, DAYS_PER_WEEK, averageDays(sessions, range, today));
}

// Planned sets per muscle per week for one routine, without cardio, in the
// same shape (SPEC §8): one rotation's sets × workouts per week ÷ number of
// workouts. Every workout counts, even an empty one. With no workouts
// there are no sets to scale, so every count is 0.
export function plannedWeeklySets(routine, exerciseOf) {
  return plannedWeek([routine], exerciseOf);
}

// Train's planned week (SPEC §8): every active routine's planned weekly
// sets added up, then rounded once. Inactive routines, routines with no
// workouts, Solo workouts (no week, phase 15) and cardio add nothing.
export function activePlannedWeeklySets(routines, exerciseOf) {
  return plannedWeek(routines.filter((r) => r.active && !r.solo), exerciseOf);
}

// Each routine's sets × its workouts per week ÷ its number of workouts,
// added up. Every routine's share is put over one common denominator (the
// workout counts' lowest common multiple) and the total divided once, so a
// tie that only appears in the sum is exact. Routines with no workouts
// have nothing to scale and are left out.
function plannedWeek(routines, exerciseOf) {
  const planned = routines.filter((r) => r.workouts.length > 0);
  const per = planned.reduce((common, r) => lcm(common, r.workouts.length), 1);
  const counts = noSets();
  for (const routine of planned) {
    const sets = routineSets(routine, exerciseOf, { cardio: false });
    const times = workoutsPerWeek(routine) * (per / routine.workouts.length);
    for (const muscle of MUSCLES) counts[muscle] += sets[muscle] * times;
  }
  return scaleSets(counts, 1, per);
}

const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
const lcm = (a, b) => (a / gcd(a, b)) * b;

// Every count × times ÷ per, rounded with roundSets. Multiplied out before
// the one division, so a tie is exact. 0 stays 0, even with no workouts
// (per 0).
function scaleSets(counts, times, per) {
  return mapSets(counts, (sets) => (sets > 0 ? roundSets((sets * times) / per) : 0));
}

// To the nearest whole set (a tie rounds up), and at least one for anything
// trained (SPEC §8 Whole sets). STEP is a power of two, so dividing by it
// is exact and a tie stays a tie.
function roundSets(sets) {
  return sets > 0 ? Math.max(Math.round(sets / STEP) * STEP, STEP) : 0;
}

const mapSets = (counts, fn) =>
  Object.fromEntries(Object.entries(counts).map(([muscle, sets]) => [muscle, fn(sets)]));

// ── Zones ───────────────────────────────────────────────────────────

// The zones and the weekly sets each covers, in whole sets, lowest first
// (SPEC §8). `level` picks the shade. They work as the legend's ranges;
// Focus has no top.
export const ZONES = Object.freeze([
  { zone: 'untrained', level: 0, min: 0, max: 0 },
  { zone: 'maintain', level: 1, min: 1, max: 5 },
  { zone: 'grow', level: 2, min: 6, max: 11 },
  { zone: 'focus', level: 3, min: 12, max: Infinity },
].map(Object.freeze));

const [UNTRAINED, MAINTAIN, GROW, FOCUS] = ZONES;

// Above this is still Focus, but noted as "over 20".
export const OVER_SETS = 20;

// { zone, level, over } for a muscle's weekly sets, already rounded.
export function zoneOf(sets) {
  const { zone, level } = sets <= 0 ? UNTRAINED
    : sets < GROW.min ? MAINTAIN
      : sets < FOCUS.min ? GROW
        : FOCUS;
  return { zone, level, over: sets > OVER_SETS };
}

// What the zone views show, from weekly counts (weeklySets,
// plannedWeeklySets or activePlannedWeeklySets): the same shape as
// muscleVolume, with ZONES as its ranges. Each muscle also has its zone
// and over, and its share is of the most-worked muscle in every zone. Plus:
//   zones: [{ zone, level, muscles }] for Focus, Grow and Maintain, in that
//          order, empty ones included; muscles are its part of trained, in
//          the same order
//   open:  the zone to show: the chosen one if it has muscles, else the
//          highest that does; null with nothing trained
export function zoneVolume(counts, chosen = null) {
  const volume = { ...volumeOf(counts, zoneOf), ranges: ZONES };
  const zones = [FOCUS, GROW, MAINTAIN].map(({ zone, level }) =>
    ({ zone, level, muscles: volume.trained.filter((m) => m.zone === zone) }));
  const filled = zones.filter((z) => z.muscles.length > 0);
  const open = filled.find((z) => z.zone === chosen) ?? filled[0];
  return { ...volume, zones, open: open?.zone ?? null };
}

// How many muscles are in each zone, from zoneVolume(), for the planning
// strip: Focus, Grow, Maintain, then Untrained, empty ones included.
//   [{ zone, level, count }]
export function zoneCounts({ zones, untrained }) {
  return [
    ...zones.map(({ zone, level, muscles }) => ({ zone, level, count: muscles.length })),
    { zone: UNTRAINED.zone, level: UNTRAINED.level, count: untrained.length },
  ];
}

// ── Relative levels ─────────────────────────────────────────────────

// 0 untrained, then by share of the most-worked muscle: 1 up to ⅓, 2 up to
// ⅔, 3 above (SPEC §8). Multiplied out, so ⅓ and ⅔ are exact.
export function levelOf(sets, most) {
  if (sets <= 0) return 0;
  if (sets * 3 <= most) return 1;
  if (sets * 3 <= most * 2) return 2;
  return 3;
}

// The counts each level covers when the most-worked muscle has `most`
// sets, in whole sets. For 12: 0, 1–4, 5–8 and 9–12. These are the
// level's limits, not just the counts that came up. A level no count can
// reach has null for both: with most 2, nothing is at or under ⅓.
//   [{ level, min, max }] for levels 0–3
export function levelRanges(most) {
  const floor = (value) => Math.floor(value / STEP) * STEP;
  const tops = [0, floor(most / 3), floor((most * 2) / 3), most];
  return tops.map((max, level) => {
    if (level === 0) return { level, min: 0, max: 0 };
    const min = tops[level - 1] + STEP;
    return min <= max ? { level, min, max } : { level, min: null, max: null };
  });
}

// The figure's legend, from levelRanges() or ZONES: each level some count
// can reach, with its range as text ('0', '1–4', '12+').
//   [{ level, text }], lowest level first; zones keep their zone too
export function legendItems(ranges) {
  return ranges
    .filter(({ min }) => min !== null)
    .map(({ min, max, ...item }) => ({ ...item, text: rangeText(min, max) }));
}

function rangeText(min, max) {
  if (max === Infinity) return `${min}+`;
  return min === max ? String(min) : `${min}–${max}`;
}

// What the relative view (the summary) shows, from sessionSets. Each count
// is rounded to a whole set first (roundSets), and everything below uses
// the rounded counts:
//   muscles:   [{ muscle, sets, share, level }] for all 17, alphabetical;
//              share (0–1) is of the most-worked muscle, 0 with no sets
//   trained:   the ones with sets, most first, ties alphabetical
//   untrained: the muscles with no sets, alphabetical
//   ranges:    levelRanges() for these counts
export function muscleVolume(counts) {
  const rounded = mapSets(counts, roundSets);
  const most = mostSets(rounded);
  return {
    ...volumeOf(rounded, (sets) => ({ level: levelOf(sets, most) })),
    ranges: levelRanges(most),
  };
}

// ── Shared by zones and relative levels ─────────────────────────────

const mostSets = (counts) => Math.max(...MUSCLES.map((m) => counts[m]));

// muscles, trained and untrained, as in muscleVolume. levelFor(sets) gives
// each muscle's level, and anything else to keep with it.
function volumeOf(counts, levelFor) {
  const most = mostSets(counts);
  const muscles = MUSCLES.map((muscle) => {
    const sets = counts[muscle];
    return { muscle, sets, share: most > 0 ? sets / most : 0, ...levelFor(sets) };
  });
  return {
    muscles,
    // Sorting is stable, so ties keep their alphabetical order.
    trained: muscles.filter((m) => m.sets > 0).sort((a, b) => b.sets - a.sets),
    untrained: muscles.filter((m) => m.sets === 0).map((m) => m.muscle),
  };
}

// ── Last workout ────────────────────────────────────────────────────

// The library's force values, in the order Train names them.
export const FORCES = Object.freeze(['push', 'pull', 'static']);

// Train's last workout: the finished session that started last and has a
// done strength set, so a logged run doesn't hide yesterday's push day.
// null with none.
//   session: that session
//   sets:    its sets per muscle, without cardio (sessionSets' shape)
//   forces:  [{ force, count }]: how many of its strength exercises with a
//            done set push, pull or are static, in FORCES order, only the
//            ones above 0. Exercises without a force (custom ones) aren't
//            counted.
export function lastWorkout(sessions, exerciseOf) {
  const newest = sessions
    .filter((s) => s?.finishedAt && strengthEntries(s, exerciseOf).length > 0)
    .reduce((last, s) => (!last || Date.parse(s.startedAt) > Date.parse(last.startedAt) ? s : last), null);
  if (!newest) return null;
  const tally = new Map(FORCES.map((f) => [f, 0]));
  for (const entry of strengthEntries(newest, exerciseOf)) {
    const force = exerciseOf(entry.exerciseId)?.force;
    if (tally.has(force)) tally.set(force, tally.get(force) + 1);
  }
  return {
    session: newest,
    sets: sessionSets([newest], exerciseOf, { cardio: false }),
    forces: FORCES.map((force) => ({ force, count: tally.get(force) })).filter((f) => f.count > 0),
  };
}

// A session's entries with a done set whose exercise isn't cardio. An
// exercise this device doesn't know still counts as strength.
const strengthEntries = (session, exerciseOf) => session.entries.filter((e) =>
  !e.skipped && e.sets.some((s) => s.done) && !isCardio(exerciseOf(e.exerciseId)));

// ── Per day ─────────────────────────────────────────────────────────

// Sets per muscle on each day of the 7-day window:
//   days:    the 7 local dates, oldest first, ending today
//   muscles: [{ muscle, days: [7 counts], total }] for all 17, alphabetical;
//            total is the muscle's 'week' count, and its days add up to it
export function dailySets(sessions, today, exerciseOf) {
  const week = sessionsInRange(sessions, 'week', today);
  const totals = sessionSets(week, exerciseOf);
  const days = lastDays(today, RANGE_DAYS.week);
  const byDay = days.map((day) =>
    sessionSets(week.filter((s) => localDate(s.startedAt) === day), exerciseOf));
  return {
    days,
    muscles: MUSCLES.map((muscle) => ({
      muscle,
      days: byDay.map((counts) => counts[muscle]),
      total: totals[muscle],
    })),
  };
}
