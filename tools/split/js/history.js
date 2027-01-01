// Split — History: finished sessions by month, their stats, and the edits
// History makes to a finished session (SPEC §3 History).
// Pure: no DOM, storage, clock or randomness. Every function returns new
// values and leaves the ones passed in untouched.
//
// Editing a value in History uses session.editSet as a session in progress
// does. Deleting a set is different: a finished session only holds done
// sets, and an exercise left with none is saved as skipped (SPEC §4), so
// it stops counting for targets.

import { isLocalDate, monthOf, removeSet } from './session.js';
import { localDate } from './retention.js';
import { SET_TYPE_LETTERS, SET_TYPE_NAMES, TYPED_KINDS } from './set-types.js';
import {
  MONTHS_SHORT, WEIGHT_UNITS, displayWeight, formatWeight, displayDistance, distanceUnit, formatDistance, formatTime,
} from './units.js';

// A session's longest duration: 24 hours (SPEC §3 History).
export const MAX_DURATION = 24 * 3600;

const MONTHS_LONG = Object.freeze([
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]);
const WEEKDAYS_SHORT = Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);

// ── Months ──────────────────────────────────────────────────────────

// Finished sessions grouped by the month they started in (local date, the
// month doc they live in), newest month first and newest session first:
//   [{ month: '2026-11', sessions: [Session] }]
// Sessions without finishedAt are left out.
export function historyMonths(sessions) {
  const byMonth = new Map();
  const finished = sessions
    .filter((s) => s?.finishedAt)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  for (const session of finished) {
    const month = monthOf(session);
    if (!byMonth.has(month)) byMonth.set(month, []);
    byMonth.get(month).push(session);
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([month, list]) => ({ month, sessions: list }));
}

// One page of the list (SPEC §3 History, phase 12): the newest `limit`
// sessions of historyMonths' result, still in their months.
//   { months: [{ month, total, sessions }], more }
// A month cut off by the limit keeps its full count as `total`, so its
// label reads the same on every page. `more` is true while older sessions
// are left out. A limit that isn't a whole number of at least 0 counts as 0.
export function historyPage(months, limit) {
  let left = Number.isInteger(limit) && limit > 0 ? limit : 0;
  const page = [];
  let more = false;
  for (const { month, sessions } of months) {
    if (sessions.length === 0) continue;
    if (left === 0) { more = true; break; }
    const shown = sessions.slice(0, left);
    left -= shown.length;
    page.push({ month, total: sessions.length, sessions: shown });
    if (shown.length < sessions.length) { more = true; break; }
  }
  return { months: page, more };
}

// "2026-11" → "November 2026" (DESIGN §8 History).
export function monthLabel(month) {
  const [year, m] = String(month).split('-').map(Number);
  if (!Number.isInteger(year) || !(m >= 1 && m <= 12)) throw new Error(`Not a month: "${month}"`);
  return `${MONTHS_LONG[m - 1]} ${year}`;
}

// "Fri, Nov 20" for a session's local start date, with the year added when
// it isn't the year of `now` ("Fri, Nov 20, 2025"; DESIGN §12.3).
export function sessionDate(iso, now) {
  const d = new Date(iso);
  const label = `${WEEKDAYS_SHORT[d.getDay()]}, ${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === new Date(now).getFullYear() ? label : `${label}, ${d.getFullYear()}`;
}

// ── Stats ───────────────────────────────────────────────────────────

// What a History row and the detail's stats show:
//   seconds:   start to finish, whole seconds, never negative
//   sets:      sets done
//   exercises: exercises with a done set (skipped ones left out)
export function sessionStats(session) {
  const seconds = Math.max(0, Math.floor((Date.parse(session.finishedAt) - Date.parse(session.startedAt)) / 1000));
  const done = session.entries.map((e) => (e.skipped ? 0 : e.sets.filter((s) => s.done).length));
  return {
    seconds: Number.isFinite(seconds) ? seconds : 0,
    sets: done.reduce((a, b) => a + b, 0),
    exercises: done.filter((n) => n > 0).length,
  };
}

// ── An exercise's sets as one line (Train's Last workout, phase 15) ──

const BLANK = '—';
const WEIGHT_WORDS = Object.freeze({ lb: 'pounds', kg: 'kilograms' });
const DISTANCE_WORDS = Object.freeze({ mi: 'miles', km: 'kilometers' });

// An entry's done sets as the Last workout sheet lists them (DESIGN §7.17
// [15]), weights and distances in `units`:
//   weighted     185 × 5, 5, 4          the same weight
//                185 × 5 · 175 × 6      a new weight starts a new group
//                20, 19, 18 reps        the entry doesn't track weight (phase 19)
//   bodyweight   BW × 8, 8, 7  ·  +20 × 8
//   timed        0:45, 0:40   (+25 × 0:45 with added weight)
//   cardio       30:00 · 5 km
// A drop or myo set adds D or M before its main values and stands as its
// own group; its drops and mini-sets are in History. A blank value is —.
// Sets in the other unit are converted, so they group by what's shown.
//   kind: the exercise's kind (an unknown one reads as weighted)
// → { chunks, text, spoken }, or null for a skipped entry or one with no
//   done set:
//   chunks: one per set, never to be broken: { sep, text, unit }. sep is
//           what goes before it ('' first, ', ' in a group, ' · ' between
//           groups); unit is a unit to show after the text (a distance's, or
//           "reps" at the end of a group with no weight), or null
//   text:   the whole line, for tests and plain text
//   spoken: the line for a screen reader: "185 pounds, 5, 5 and 4 reps;
//           then 175 pounds, 6 reps"
export function setsLine(entry, kind, units) {
  if (entry.skipped) return null;
  const sets = entry.sets.filter((set) => set.done);
  if (sets.length === 0) return null;
  const k = ['weighted', 'bodyweight', 'timed', 'cardio'].includes(kind) ? kind : 'weighted';
  return k === 'cardio' ? cardioLine(sets, units) : groupedLine(sets, k, units, k === 'weighted' && entry.noWeight === true);
}

function groupedLine(sets, kind, units, noWeight) {
  const unit = noWeight ? 'reps' : null;
  const chunks = [];
  const spoken = [];
  let group = null;
  for (const set of sets) {
    const load = noWeight ? { text: null, spoken: null } : loadOf(set, kind, units);
    const value = kind === 'timed' ? timeOf(set.seconds) : repsOf(set.reps);
    const type = TYPED_KINDS.includes(kind) && set.type ? set.type : null;
    const joins = group !== null && !type && !group.type && group.load.text === load.text;
    if (joins) {
      // The unit moves to the group's last set.
      chunks.at(-1).unit = null;
      chunks.push({ sep: ', ', text: value.text, unit });
      group.values.push(value.spoken);
      continue;
    }
    const head = [type && SET_TYPE_LETTERS[type], load.text !== null && `${load.text} ×`, value.text].filter(Boolean).join(' ');
    chunks.push({ sep: chunks.length === 0 ? '' : ' · ', text: head, unit });
    group = { type, load, values: [value.spoken] };
    spoken.push(group);
  }
  const said = spoken.map((g) => {
    const values = listed(g.values);
    const amount = kind === 'timed' ? values : `${values} reps`;
    return [g.type && SET_TYPE_NAMES[g.type].toLowerCase(), g.load.spoken, amount].filter(Boolean).join(', ');
  });
  return { chunks, text: textOf(chunks), spoken: said.join('; then ') };
}

function cardioLine(sets, units) {
  const shownUnit = distanceUnit(units);
  const chunks = [];
  const spoken = [];
  for (const set of sets) {
    const from = WEIGHT_UNITS.includes(set.unit) ? distanceUnit(set.unit) : shownUnit;
    const distance = displayDistance(set.distance, from, shownUnit);
    const time = formatTime(set.seconds) || null;
    const hasDistance = distance !== null && distance > 0;
    const text = [time, hasDistance && formatDistance(distance)].filter(Boolean).join(' · ') || BLANK;
    chunks.push({ sep: chunks.length === 0 ? '' : ', ', text, unit: hasDistance ? shownUnit : null });
    spoken.push([time, hasDistance && `${formatDistance(distance)} ${DISTANCE_WORDS[shownUnit]}`].filter(Boolean).join(', ') || 'no time');
  }
  return { chunks, text: textOf(chunks), spoken: spoken.join('; then ') };
}

// A set's load in `units`: { text, spoken }, text null when there's none
// to show. Weighted: the weight, or — when blank. Bodyweight: BW or +20.
// Timed: +25 with added weight, else nothing.
function loadOf(set, kind, units) {
  const weight = typeof set.weight === 'number' && WEIGHT_UNITS.includes(set.unit)
    ? displayWeight(set.weight, set.unit, units) : null;
  if (kind === 'weighted') {
    return weight === null
      ? { text: BLANK, spoken: 'no weight' }
      : { text: formatWeight(weight, units), spoken: `${formatWeight(weight, units)} ${WEIGHT_WORDS[units]}` };
  }
  if (weight === null || weight === 0) {
    return kind === 'bodyweight' ? { text: 'BW', spoken: 'bodyweight' } : { text: null, spoken: null };
  }
  return { text: `+${formatWeight(weight, units)}`, spoken: `plus ${formatWeight(weight, units)} ${WEIGHT_WORDS[units]}` };
}

const repsOf = (reps) => (typeof reps === 'number' ? { text: String(reps), spoken: String(reps) } : { text: BLANK, spoken: 'no' });

function timeOf(seconds) {
  const text = formatTime(seconds);
  return text ? { text, spoken: text } : { text: BLANK, spoken: 'no time' };
}

// "5", "5 and 4", "5, 5 and 4"
function listed(values) {
  if (values.length < 2) return values.join('');
  return `${values.slice(0, -1).join(', ')} and ${values.at(-1)}`;
}

const textOf = (chunks) => chunks.map((c) => `${c.sep}${c.text}${c.unit ? ` ${c.unit}` : ''}`).join('');

// ── Edits ───────────────────────────────────────────────────────────

// Delete one set from a finished session. An exercise left with no done
// sets becomes skipped, as Finish would have saved it (SPEC §4), so it no
// longer counts as an attempt for targets.
export function deleteLoggedSet(session, entryId, setId) {
  const next = removeSet(session, entryId, setId);
  return {
    ...next,
    entries: next.entries.map((entry) => {
      if (entry.id !== entryId || entry.sets.some((s) => s.done)) return entry;
      return { ...entry, sets: [], skipped: true };
    }),
  };
}

// ── Date and duration (phase 11) ────────────────────────────────────

// A finished session on another day or with another duration (SPEC §3
// History). Returns the same session when nothing changes.
//   date:     the new local day, 'YYYY-MM-DD' (default: its own day). The
//             start keeps its clock time.
//   seconds:  the new duration, whole seconds from 1 to MAX_DURATION
//             (default: its own). The finish is start + seconds.
//   earliest: the oldest day allowed (retention.oldestKeptDate), or null
//   now:      ISO timestamp; nothing ends after it and no day is after its
//             day. A session that would end later starts earlier so it
//             ends now, but never before its day's midnight (as logCardio).
// A new day moves every set's doneAt by as much as the start moved, so the
// sets stay inside their session. A new duration alone leaves them.
// The session's month can change: the store moves it (saveSession).
export function retimeSession(session, { date, seconds, earliest = null } = {}, now) {
  const oldStart = new Date(session.startedAt);
  const day = date ?? localDate(session.startedAt);
  const length = seconds ?? sessionStats(session).seconds;
  if (!isLocalDate(day)) throw new Error(`Not a date: "${day}"`);
  if (day > localDate(now)) throw new Error('A session can\'t be moved to a future day');
  if (earliest !== null && day < earliest) throw new Error(`A session can't be moved before ${earliest}`);
  if (!Number.isInteger(length) || length < 1 || length > MAX_DURATION) {
    throw new Error(`A duration is 1 to ${MAX_DURATION} seconds`);
  }

  const [y, m, d] = day.split('-').map(Number);
  let start = new Date(y, m - 1, d, oldStart.getHours(), oldStart.getMinutes(), oldStart.getSeconds(),
    oldStart.getMilliseconds()).getTime();
  if (start + length * 1000 > Date.parse(now)) {
    start = Math.max(new Date(y, m - 1, d).getTime(), Date.parse(now) - length * 1000);
  }
  const startedAt = new Date(start).toISOString();
  const finishedAt = new Date(start + length * 1000).toISOString();
  if (startedAt === session.startedAt && finishedAt === session.finishedAt) return session;

  const shift = day === localDate(session.startedAt) ? 0 : start - oldStart.getTime();
  const moved = (iso) => (shift === 0 || !iso ? iso : new Date(Date.parse(iso) + shift).toISOString());
  return {
    ...session,
    startedAt,
    finishedAt,
    entries: shift === 0 ? session.entries : session.entries.map((entry) => ({
      ...entry,
      sets: entry.sets.map((set) => (set.doneAt ? { ...set, doneAt: moved(set.doneAt) } : set)),
    })),
  };
}
