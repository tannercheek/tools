// Split — rest and work timers (SPEC §7).
// Pure: no DOM, storage, clock or randomness. Times are ISO timestamps
// passed in as `now`. Both timers live on the session in progress as
// timestamps, `timers: { restStartedAt, restEndsAt, workStartedAt,
// workSetId }` (SPEC §9), never as a ticking count, so they're right after
// a reload or the phone sleeping: everything shown is worked out from the
// timestamps and `now`.
//
// Functions that change a timer take a session and return a new one,
// leaving the one passed in untouched (like session.js).

import { DEFAULT_REST } from './model.js';
import { findWorkout } from './plan.js';
import { blocksOf, nextSet, editSet, logSet } from './session.js';

export const REST_STEP = 15;   // seconds, for −15 / +15
export const COUNT_IN = 3;     // seconds before a hold starts counting
export const GO_SECONDS = 3;   // seconds "Go" shows after a rest ends (DESIGN §7.14)

const NO_TIMERS = Object.freeze({ restStartedAt: null, restEndsAt: null, workStartedAt: null, workSetId: null });

// ── Rest ────────────────────────────────────────────────────────────

// The time a rest ends: the tick time plus the rest length in seconds.
export function restEnd(tickedAt, seconds) {
  return shift(tickedAt, seconds);
}

// Start a rest at `now` for `seconds`. A rest already running is replaced.
// restStartedAt stays put through −15 / +15, so the bar's total is always
// end − start.
export function startRest(session, now, seconds) {
  return withTimers(session, { restStartedAt: now, restEndsAt: restEnd(now, seconds) });
}

// Whole seconds of rest left, rounded up so a 2:00 rest shows 2:00 when it
// starts and 0:00 only when it's over. Never negative. null when no rest
// is running.
export function restRemaining(session, now) {
  const end = session.timers?.restEndsAt;
  if (!end) return null;
  return Math.max(0, Math.ceil((Date.parse(end) - Date.parse(now)) / 1000));
}

// Whether the rest has reached zero (DESIGN §7.14: "Go"). false when no
// rest is running.
export function restOver(session, now) {
  return restRemaining(session, now) === 0;
}

// −15 / +15: move the end by `seconds` (negative to shorten). It never
// moves before `now`, so −15 with 10 s left ends the rest. No rest
// running → the session unchanged.
export function adjustRest(session, now, seconds) {
  const end = session.timers?.restEndsAt;
  if (!end) return session;
  const moved = Math.max(Date.parse(end) + seconds * 1000, Date.parse(now));
  return withTimers(session, { restEndsAt: new Date(moved).toISOString() });
}

// Skip, or clear a rest that's over.
export function skipRest(session) {
  if (!session.timers?.restEndsAt) return session;
  return withTimers(session, { restStartedAt: null, restEndsAt: null });
}

// What the dock shows for the rest at `now` (DESIGN §7.14):
//   null                       no rest, or it ended more than GO_SECONDS ago
//   { phase: 'rest', remaining, fraction }
//                              counting down; fraction is what's left of
//                              the bar, 1 → 0
//   { phase: 'go', remaining: 0, fraction: 0 }
//                              just reached zero: "Go" for GO_SECONDS
// The total is end − restStartedAt, so −15 / +15 change it too. A rest
// with no start (saved before restStartedAt existed) shows a full bar.
export function restPhase(session, now) {
  const end = session.timers?.restEndsAt;
  if (!end) return null;
  const left = Date.parse(end) - Date.parse(now);
  if (left <= 0) return left > -GO_SECONDS * 1000 ? { phase: 'go', remaining: 0, fraction: 0 } : null;
  const start = session.timers.restStartedAt;
  const total = start ? Date.parse(end) - Date.parse(start) : 0;
  const fraction = total > 0 ? Math.min(1, left / total) : 1;
  return { phase: 'rest', remaining: restRemaining(session, now), fraction };
}

// How long to rest after a set of this exercise (SPEC §7): its slot's
// rest, else the Settings default. Either can be 0, Off. The slot is the first in the session's
// workout with the entry's exercise. An empty session, an exercise added
// that the workout doesn't have, or a workout deleted since: the default.
//   plan: { routines, settings } from the config
export function restLength(session, entryId, { routines = [], settings = {} } = {}) {
  const fallback = settings.defaultRest ?? DEFAULT_REST;
  const entry = session.entries.find((e) => e.id === entryId);
  if (!entry || !session.workoutId) return fallback;
  const workout = findWorkout(routines, session.routineId, session.workoutId);
  const slot = workout?.slots.find((s) => s.exerciseId === entry.exerciseId);
  return slot?.rest ?? fallback;
}

// After a set is ticked (pass the session with the tick in it): start the
// rest when the tick ends its round (endsRound), for restLength seconds.
// With no set left to log there's no rest, and a rest running stops, since
// the dock goes straight to Finish (DESIGN §7.14; endsRound is true there,
// so nextSet is checked first). A tick that doesn't end its round (A1 of a
// superset) stops a running rest too: the next exercise is under way. So
// does a rest that's Off (0): starting a 0-second rest would show "Go" and
// beep.
export function restAfterTick(session, entryId, setId, now, plan = {}) {
  if (!nextSet(session) || !endsRound(session, entryId, setId)) return skipRest(session);
  const seconds = restLength(session, entryId, plan);
  return seconds === 0 ? skipRest(session) : startRest(session, now, seconds);
}

// ── Superset rounds ─────────────────────────────────────────────────

// Whether ticking this set ends its round, so rest should start (SPEC §7:
// a superset rests only after the last exercise in the round). Round r is
// every exercise's set r in the block. The round ends when, with this set
// done, none of its sets is left open (neither done nor skipped). That
// covers out-of-order ticks, a skipped set, and an exercise with fewer
// sets dropping out of later rounds. An exercise on its own is a round of
// one, so every tick ends it. Pass the session before or after the tick.
export function endsRound(session, entryId, setId) {
  const block = blocksOf(session.entries).find((b) => b.some((e) => e.id === entryId));
  if (!block) throw new Error(`No exercise "${entryId}" in this session`);
  const index = block.find((e) => e.id === entryId).sets.findIndex((s) => s.id === setId);
  if (index === -1) throw new Error(`No set "${setId}" in this exercise`);
  return block.every((entry) => {
    const set = entry.sets[index];
    return !set || set.id === setId || set.done || set.skipped;
  });
}

// ── Work timer (holds) ──────────────────────────────────────────────
// A hold is for one set, `workSetId`, so ▶ can start on any timed row and a
// reload comes back to that set (SPEC §7, §9). It runs beside the rest
// timer: a rest still running keeps its timestamps, and logging the hold
// starts the next one.

// ▶: start a hold on a set at `now`. `workStartedAt` is when counting
// starts, after the count-in, so it's COUNT_IN seconds ahead of the tap. A
// hold already running is replaced.
export function startWork(session, now, setId) {
  return withTimers(session, { workStartedAt: shift(now, COUNT_IN), workSetId: setId });
}

// The hold as it stands at `now`:
//   null                              no hold running, or its set is gone,
//                                     logged or skipped since
//   { phase: 'countIn', count: 3, entryId, setId }
//                                     3 · 2 · 1, one per second
//   { phase: 'holding', elapsed: 12, entryId, setId }
//                                     whole seconds held so far
export function workState(session, now) {
  const start = session.timers?.workStartedAt;
  const held = start && heldSet(session);
  if (!held) return null;
  const ms = Date.parse(now) - Date.parse(start);
  if (ms < 0) return { phase: 'countIn', count: Math.ceil(-ms / 1000), ...held };
  return { phase: 'holding', elapsed: Math.floor(ms / 1000), ...held };
}

// The seconds the hold is marked against (DESIGN §7.14 "/ 0:45"): the
// set's target, else the time it shows. null when it has neither, or 0.
export function holdTarget(set) {
  const seconds = set?.target?.seconds ?? set?.seconds ?? null;
  return seconds > 0 ? seconds : null;
}

// ■: stop the hold. Returns the session with the work timer cleared, and
// the whole seconds held to fill the set (0 if stopped during the
// count-in). No hold running → the session unchanged and seconds null.
export function stopWork(session, now) {
  const state = workState(session, now);
  if (!state) {
    const stale = session.timers?.workStartedAt || session.timers?.workSetId;
    return { session: stale ? clearWork(session) : session, seconds: null };
  }
  return {
    session: clearWork(session),
    seconds: state.phase === 'holding' ? state.elapsed : 0,
  };
}

// Stop and log: the seconds held fill the set and it's logged (SPEC §7,
// DESIGN §7.14 "Stop logs the elapsed time"), with `effort` as logSet
// takes it, then the rest starts as after any tick (restAfterTick).
// Stopped before a whole second was held (in the count-in, or straight
// after it) the hold is cancelled and nothing is logged.
//   → { session, logged: { entryId, setId, seconds } | null }
export function stopHold(session, now, { effort, plan = {} } = {}) {
  const state = workState(session, now);
  const { session: stopped, seconds } = stopWork(session, now);
  if (!state || !seconds) return { session: stopped, logged: null };
  const { entryId, setId } = state;
  const filled = editSet(stopped, entryId, setId, { seconds });
  const ticked = logSet(filled, entryId, setId, now, { effort });
  return { session: restAfterTick(ticked, entryId, setId, now, plan), logged: { entryId, setId, seconds } };
}

// The held set's ids, if it's still in the session and neither done nor
// skipped.
function heldSet(session) {
  const setId = session.timers?.workSetId;
  if (!setId) return null;
  for (const entry of session.entries) {
    const set = entry.sets.find((s) => s.id === setId);
    if (set) return set.done || set.skipped ? null : { entryId: entry.id, setId };
  }
  return null;
}

function clearWork(session) {
  return withTimers(session, { workStartedAt: null, workSetId: null });
}

// ── Helpers ─────────────────────────────────────────────────────────

function shift(iso, seconds) {
  return new Date(Date.parse(iso) + seconds * 1000).toISOString();
}

function withTimers(session, changes) {
  return { ...session, timers: { ...NO_TIMERS, ...session.timers, ...changes } };
}
