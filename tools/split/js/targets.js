// Split — targets: what each set should be next time, and why (SPEC §4–5).
// Pure: no DOM, storage, clock or randomness.
//
// Rules: Repeat (the target is what I did last time), Linear, Greyskull LP,
// Double progression, Add time, Add reps and Effort target (an RPE or RIR,
// with no weight or reps to hit, and maybe a rep range to aim for).
// resolveRule picks the rule for an exercise: the slot's override, else the
// routine's, kept to what the exercise's kind allows.

import { isRepRange } from './model.js';
import {
  displayWeight, displayIncrement, displayDistance, distanceUnit, formatWeight, formatTime, formatEffort,
  deloadWeight, deloadFloor, deloadSeconds, stepValue, TIME_STEP,
} from './units.js';

// Sets for an exercise added with no plan (no slot) and no history.
export const UNPLANNED_SETS = 1;

// Linear, Add time and Add reps deload after this many misses in a row at
// one target; Double after this many sessions at one weight and planned set
// count without total reps rising (SPEC §5).
export const DELOAD_AFTER_MISSES = 3;

// Greyskull: an AMRAP set with at least this many reps jumps twice.
export const DOUBLE_JUMP_REPS = 10;

// Add time after a hit: + 5 s per set (timed), + 60 s (cardio).
export const ADD_TIME = Object.freeze({ timed: 5, cardio: 60 });

// Add reps after a hit: + 1 rep every set.
export const ADD_REPS = 1;

// The Effort target rule's target when the slot has none of its own, by the
// Settings effort scale: RPE 8 unless it's RIR (SPEC §5).
export const DEFAULT_EFFORT_TARGET = Object.freeze({
  rir: Object.freeze({ scale: 'rir', value: 2 }),
  rpe: Object.freeze({ scale: 'rpe', value: 8 }),
});

// The rules each kind can use (SPEC §5). Bodyweight uses Add reps ('reps'),
// which is never a routine or slot setting, unless its slot or routine uses
// Effort target; timed and cardio use Add time or Repeat. nextTarget also
// takes Repeat for every kind, because empty sessions use Repeat.
export const KIND_RULES = Object.freeze({
  weighted: Object.freeze(['repeat', 'linear', 'greyskull', 'double', 'effort']),
  bodyweight: Object.freeze(['reps', 'effort']),
  timed: Object.freeze(['repeat', 'time']),
  cardio: Object.freeze(['repeat', 'time']),
});

// The rules that add weight after a hit.
export const LOAD_RULES = Object.freeze(['linear', 'greyskull', 'double']);

// The jump after a hit, by region and unit (SPEC §5). A slot's own
// increment overrides it. Open question (SPEC §12): upper 2.5 lb assumes
// microplates; without them it should be 5.
export const DEFAULT_INCREMENT = Object.freeze({
  upper: Object.freeze({ lb: 2.5, kg: 1.25 }),
  lower: Object.freeze({ lb: 5, kg: 2.5 }),
});

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "Sep 26": the local date of an ISO timestamp (DESIGN §12.3).
export function shortDate(iso) {
  const d = new Date(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

// A why line split for display (DESIGN §12.2): a leading change ("+5",
// "+5 s", "±0", "−10%", or a drop with its name, "Deload −10%" and "Reset
// −10%") and its direction, then the rest as written. Lines that don't
// start with a change ("Same as last time · Sep 26") come back with delta
// null.
//   → { delta: '+5' | null, tone: 'up' | 'hold' | 'down' | null, rest }
export function whyParts(why) {
  const text = String(why ?? '');
  const m = /^((?:(?:Deload|Reset) (?=−))?([+±−])\d+(?:\.\d+)?(?:%| s)?)(?=\s|$)/.exec(text);
  if (!m) return { delta: null, tone: null, rest: text };
  const tone = { '+': 'up', '±': 'hold', '−': 'down' }[m[2]];
  return { delta: m[1], tone, rest: text.slice(m[1].length) };
}

// ── Hit and miss (SPEC §4) ──────────────────────────────────────────

// How a done set went: 'hit' when it met its target, else 'missed'; null
// while it isn't done. A set with an effort target is never hit or missed,
// whatever was logged: it's only 'done'.
//   weighted, bodyweight: reps ≥ target reps (an AMRAP target is its minimum)
//   timed:  seconds ≥ target seconds
//   cardio: distance ≥ target distance when the target has one, else
//           seconds ≥ target seconds
// A blank target has nothing to miss, so it's a hit.
export function setResult(set, kind) {
  if (!set.done) return null;
  if (set.target?.effort) return 'done';
  const t = set.target ?? {};
  let hit;
  if (kind === 'timed') hit = atLeast(set.seconds, t.seconds);
  else if (kind === 'cardio') hit = isBlank(t.distance) ? atLeast(set.seconds, t.seconds) : atLeast(set.distance, t.distance);
  else hit = atLeast(set.reps, t.reps);
  return hit ? 'hit' : 'missed';
}

// An entry logged with an effort target. Other rules never judge one, and
// their streaks stop there (SPEC §5).
export function hasEffortTarget(entry) {
  return entry.sets.some((s) => s.target?.effort);
}

// The set count a past entry is judged by (SPEC §4): its own `planned`, so
// changing the plan later can't change how it went. Entries without one use
// the slot's current count; null with no slot either.
export function plannedSets(entry, slot = null) {
  return entry.planned ?? slot?.sets ?? null;
}

// How an exercise went in one session: hit when at least `planned` sets
// were done and every done set hit. `planned` comes from plannedSets; when
// it's null, the done sets are the plan.
//   → { hit, done: [done sets], missed: [set numbers, 1-based] }
// Done sets are numbered in order; planned sets that weren't done follow
// them ("missed set 3" when only 2 of 3 were done). An entry with an effort
// target is neither: no hit, and nothing missed.
export function entryResult(entry, kind, planned = null) {
  const done = entry.sets.filter((s) => s.done);
  if (hasEffortTarget(entry)) return { hit: false, done, missed: [] };
  const missed = [];
  done.forEach((set, i) => {
    if (setResult(set, kind) === 'missed') missed.push(i + 1);
  });
  for (let n = done.length + 1; n <= (planned ?? 0); n++) missed.push(n);
  return { hit: done.length > 0 && missed.length === 0, done, missed };
}

// ── Weights and increments ──────────────────────────────────────────

// The weight an entry was lifted at, in `units`: its heaviest done set,
// converted like a display weight (same unit as stored, the other rounded
// to 0.5), so weights logged in either unit compare (SPEC §5). A weight
// changed mid-session is what counts. null when no weight was logged.
export function workWeight(entry, units) {
  const weights = entry.sets
    .filter((s) => s.done)
    .map((s) => displayWeight(s.weight, s.unit, units))
    .filter((w) => w !== null);
  return weights.length > 0 ? Math.max(...weights) : null;
}

// Two work weights in the same unit are the same weight.
export function sameWeight(a, b) {
  return a !== null && b !== null && Math.abs(a - b) < 1e-9;
}

// The jump after a hit, in `units`: the slot's increment, else the default
// for the exercise's region. The slot's increment is stored in its
// incrementUnit (SPEC §9): the same unit is kept exactly, the other snaps
// to the nearest 2.5 lb / 1.25 kg (units.displayIncrement). One with no
// unit is read in the current unit.
export function incrementFor(slot, exercise, units) {
  if (typeof slot?.increment === 'number' && slot.increment > 0) {
    return displayIncrement(slot.increment, slot.incrementUnit ?? units, units);
  }
  return DEFAULT_INCREMENT[exercise.region === 'lower' ? 'lower' : 'upper'][units];
}

// ── Rule resolution ─────────────────────────────────────────────────

// The rule nextTarget uses for one exercise (SPEC §5): the slot's override,
// else the routine's rule, kept to what the exercise's kind allows.
//   - no routine (an empty session): Repeat, for every kind
//   - bodyweight: Effort target when the slot or routine uses it, else Add
//     reps, whatever else they say
//   - a rule the kind can't use is passed over: a squat's Add time override
//     falls to the routine's rule, and Linear on a plank falls to Repeat
// `slot` is null for an exercise added during a session.
export function resolveRule({ slot = null, routine = null, exercise }) {
  if (!routine) return 'repeat';
  const allowed = KIND_RULES[exercise.kind] ?? [];
  return [slot?.rule, routine.rule].find((rule) => allowed.includes(rule))
    ?? (exercise.kind === 'bodyweight' ? 'reps' : 'repeat');
}

// The effort the Effort target rule aims for: the slot's own, else the
// default for the Settings scale (SPEC §5). `slot` is null for an exercise
// added during a session.
//   → { scale, value }
export function effortTargetFor(slot, settings) {
  const { scale, value } = slot?.effortTarget
    ?? DEFAULT_EFFORT_TARGET[settings.effort === 'rir' ? 'rir' : 'rpe'];
  return { scale, value };
}

// The rep range an Effort target slot aims for (SPEC §5, phase 19), or null:
// only when the slot has both ends. Unlike repRange, it never falls back to
// `reps`, which would turn every slot's start reps into a target.
//   → { min, max }
export function effortRepRange(slot) {
  return isRepRange(slot?.repMin, slot?.repMax) ? { min: slot.repMin, max: slot.repMax } : null;
}

// Whether an exercise tracks weight this time (SPEC §5, phase 19). Only a
// weighted exercise under Effort target can turn it off; under any other
// rule the slot's noWeight is ignored. `rule` is from resolveRule(). An
// exercise added during a session has no slot, so it always tracks weight.
export function tracksWeight({ slot = null, rule, exercise }) {
  return !(slot?.noWeight === true && rule === 'effort' && exercise.kind === 'weighted');
}

// ── History ─────────────────────────────────────────────────────────

// Past entries for one exercise, newest first: [{ sessionId, date, entry }].
// `date` is the session's startedAt. Only finished sessions count, and
// skipped entries (or entries with no done sets) are left out (SPEC §4–5).
// With a routineId, only that routine's sessions count, so one routine's
// history never leaks into another's. With routineId null (an empty
// session), sessions from anywhere count.
export function historyFor({ sessions, exerciseId, routineId = null }) {
  const items = [];
  const finished = sessions
    .filter((s) => s.finishedAt && (routineId === null || s.routineId === routineId))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  for (const session of finished) {
    const entries = session.entries.filter((e) => e.exerciseId === exerciseId && attempted(e));
    for (const entry of entries.reverse()) {
      items.push({ sessionId: session.id, date: session.startedAt, entry });
    }
  }
  return items;
}

// ── nextTarget ──────────────────────────────────────────────────────

// → { sets: [{ weight, reps, seconds, distance, amrap }], why }
//
// Sets start out showing their targets, except under Effort target. Its
// sets' targets hold only an `effort` ({ scale, value }), plus `repMin` and
// `repMax` when the slot has a rep range, so what each set starts out
// showing comes separately, as `prefill`: [{ weight, reps }], one per set.
// Those values are never targets. A target's `reps` stays null even with a
// range, so no set can miss it.
//
// Target weights are in settings.units and distances in the matching
// distance unit (mi with lb, km with kg), ready to pre-fill a set whose
// unit is settings.units. Fields a kind doesn't use are null.
//
// - slot:    the planned slot, or null for an exercise added in a session
// - rule:    from resolveRule(). Each rule only works for the kinds in
//            KIND_RULES (Repeat works for all), else this throws.
// - history: from historyFor(), newest first. Skipped entries aren't
//            attempts: they're passed over here too.
// - Set count: the slot's sets; with no slot, last time's count (or 1). Past
//   entries are judged by their own set count instead (plannedSets).
// - The slot's startWeight is stored in its startUnit and converted like a
//   logged weight (same unit as stored; the other rounded to 0.5).
// - An exercise that doesn't track weight (tracksWeight) pre-fills none,
//   even when last time had one. When last time tracked none and this time
//   does, each set uses the slot's start weight, blank without one.
export function nextTarget({ slot = null, exercise, rule = 'repeat', history = [], settings }) {
  checkRule(rule, exercise.kind);
  const units = settings.units;
  const kind = exercise.kind;
  const attempts = history.filter((h) => attempted(h.entry));
  const last = attempts[0];
  const noWeight = !tracksWeight({ slot, rule, exercise });

  if (!last) {
    const count = slot ? slot.sets : UNPLANNED_SETS;
    const start = firstTime(slot, kind, units, rule);
    const sets = Array.from({ length: count }, (_, i) => ({ ...start, amrap: isAmrap(rule, i, count) }));
    const first = { sets, why: noWeight ? 'First time' : firstTimeWhy(kind, start.weight) };
    return rule === 'effort' ? effortOnly(first, slot, settings, noWeight) : first;
  }

  const done = last.entry.sets.filter((s) => s.done);
  const ctx = {
    attempts, slot, exercise, kind, units,
    count: slot ? slot.sets : done.length,
    // When the slot has more sets than last time, the extra sets follow
    // last time's final set.
    lastSet: (i) => done[Math.min(i, done.length - 1)],
  };
  if (rule === 'effort') {
    return effortOnly({ ...repeat(ctx), why: lastTimeWhy(last, kind, units, noWeight) }, slot, settings, noWeight);
  }
  if (hasEffortTarget(last.entry)) return afterEffort(rule, ctx);
  if (rule === 'linear' || rule === 'greyskull') return loadRule(rule, ctx);
  if (rule === 'double') return double(ctx);
  if (rule === 'time' || rule === 'reps') return addRule(rule, ctx);
  return repeat(ctx);
}

// Repeat: last time, set by set. If last time didn't track weight, each set
// uses the slot's start weight.
function repeat({ attempts, slot, kind, units, count, lastSet }) {
  const untracked = attempts[0].entry.noWeight === true;
  const sets = Array.from({ length: count }, (_, i) => {
    const target = fromLogged(lastSet(i), kind, units);
    return untracked && target.weight === null ? { ...target, weight: startWeightOf(slot, units) } : target;
  });
  return { sets, why: `Same as last time · ${shortDate(attempts[0].date)}` };
}

// Effort target: each set aims only for an effort, and the slot's rep range
// if it has one. The weights and reps passed in (last time's, or the slot's
// start values) just pre-fill the sets, without the weights when the
// exercise doesn't track weight. No weight is ever worked out from effort.
function effortOnly({ sets, why }, slot, settings, noWeight) {
  const range = effortRepRange(slot);
  return {
    sets: sets.map(() => ({
      ...blank(),
      effort: effortTargetFor(slot, settings),
      ...(range && { repMin: range.min, repMax: range.max }),
    })),
    prefill: sets.map(({ weight, reps }) => ({ weight: noWeight ? null : weight, reps })),
    why,
  };
}

// The first session on another rule after Effort target (SPEC §5): nothing
// to judge, so it repeats last time. Under the rules that add weight, the
// plan sets the reps, at one weight (the heaviest lifted) like any other
// session on them. With no planned reps (an exercise added in a session),
// each set repeats its own weight and reps. Bodyweight repeats its reps
// and any added weight. If last time didn't track weight, the weight is the
// slot's start weight, blank without one.
function afterEffort(rule, ctx) {
  const again = repeat(ctx);
  const { attempts, slot, units, count } = ctx;
  if (!LOAD_RULES.includes(rule)) return again;
  const { entry } = attempts[0];
  const weight = workWeight(entry, units) ?? (entry.noWeight ? startWeightOf(slot, units) : null);
  const reps = rule === 'double' ? repRange(slot)?.min : slot?.reps;
  const sets = again.sets.map((target, i) => ({
    ...target,
    ...(!isBlank(reps) && { weight, reps }),
    amrap: isAmrap(rule, i, count),
  }));
  return { sets, why: again.why };
}

// Linear and Greyskull: every set at one weight, N × the slot's reps.
function loadRule(rule, { attempts, slot, exercise, units, count, lastSet }) {
  const last = attempts[0];
  const base = workWeight(last.entry, units);
  const { weight, why } = base === null
    ? { weight: null, why: `Same as last time · ${shortDate(last.date)}` }
    : (rule === 'linear' ? linear : greyskull)({ attempts, base, slot, exercise, units });
  const sets = Array.from({ length: count }, (_, i) => ({
    ...blank(),
    weight,
    reps: slot?.reps ?? aimed(lastSet(i), 'reps'),
    amrap: isAmrap(rule, i, count),
  }));
  return { sets, why };
}

// Linear: hit → + increment. Miss → same weight, until the third miss in a
// row at that weight, which deloads −10%.
function linear({ attempts, base, slot, exercise, units }) {
  const last = attempts[0];
  const date = shortDate(last.date);
  const result = entryResult(last.entry, 'weighted', plannedSets(last.entry, slot));
  if (result.hit) {
    const inc = incrementFor(slot, exercise, units);
    return { weight: stepValue(base, inc), why: `+${formatWeight(inc, units)} · hit ${setsText(result.done)} on ${date}` };
  }
  const misses = missesInARow(attempts, 'weighted', slot, (e) => sameWeight(workWeight(e, units), base));
  if (misses < DELOAD_AFTER_MISSES) {
    return { weight: base, why: `Same · ${missedText(result.missed)} on ${date} (${misses} of ${DELOAD_AFTER_MISSES})` };
  }
  return cut(base, exercise, units, `Deload −10% · ${misses} misses at ${formatWeight(base, units)}`);
}

// Greyskull LP: (N−1) × reps + 1 × reps+. Hit → + increment, or twice the
// increment when the AMRAP set reached DOUBLE_JUMP_REPS. Any miss resets
// −10% straight away.
function greyskull({ attempts, base, slot, exercise, units }) {
  const last = attempts[0];
  const date = shortDate(last.date);
  const result = entryResult(last.entry, 'weighted', plannedSets(last.entry, slot));
  // Last time's AMRAP set; none if the slot wasn't Greyskull then.
  const amrap = result.done.findLast((s) => s.target?.amrap);
  const amrapReps = amrap?.reps ?? 0;
  if (result.hit) {
    const inc = incrementFor(slot, exercise, units);
    if (amrap && amrapReps >= DOUBLE_JUMP_REPS) {
      const jump = 2 * inc;
      return { weight: stepValue(base, jump), why: `+${formatWeight(jump, units)} · AMRAP ${amrapReps} on ${date}, double jump` };
    }
    const what = amrap ? `AMRAP ${amrapReps}` : `hit ${setsText(result.done)}`;
    return { weight: stepValue(base, inc), why: `+${formatWeight(inc, units)} · ${what} on ${date}` };
  }
  const onlyAmrapMissed = amrap && result.missed.length === 1
    && result.missed[0] === result.done.indexOf(amrap) + 1;
  const what = onlyAmrapMissed ? `AMRAP ${amrapReps}` : missedText(result.missed);
  return cut(base, exercise, units, `Reset −10% · ${what} on ${date}`);
}

// Double progression: N × a rep range at one weight. Every set at the top
// → + increment, reps back to the bottom. Otherwise the same weight, each
// set aiming for last time + 1, capped at the top, until DELOAD_AFTER_MISSES
// sessions at that weight and planned set count pass without total reps
// rising: −10%, reps back to the bottom. With no rep range or no weight to
// build on, it's Repeat.
function double(ctx) {
  const { attempts, slot, exercise, units, count, lastSet } = ctx;
  const range = repRange(slot);
  const last = attempts[0];
  const base = workWeight(last.entry, units);
  if (!range || base === null) return repeat(ctx);
  const done = last.entry.sets.filter((s) => s.done);
  const planned = plannedSets(last.entry, slot);
  const sets = (weight, reps) => Array.from({ length: count }, (_, i) => ({ ...blank(), weight, reps: reps(i) }));

  if (done.length >= planned && done.every((s) => (s.reps ?? 0) >= range.max)) {
    const inc = incrementFor(slot, exercise, units);
    return {
      sets: sets(stepValue(base, inc), () => range.min),
      why: `+${formatWeight(inc, units)} · hit ${done.length}×${range.max} on ${shortDate(last.date)}`,
    };
  }
  const stalled = stalledSessions(attempts, base, slot, units);
  if (stalled >= DELOAD_AFTER_MISSES) {
    // A deload stopped by its floor keeps the weight; the reps still go back
    // to the bottom.
    const { weight, why } = cut(base, exercise, units,
      `Deload −10% · ${stalled} sessions at ${formatWeight(base, units)} without more reps`);
    return { sets: sets(weight, () => range.min), why };
  }
  const aim = (i) => {
    const reps = lastSet(i).reps;
    return isBlank(reps) ? range.min : Math.min(range.max, reps + 1);
  };
  return { sets: sets(base, aim), why: `Same weight · got ${gotText(done, planned)}, all sets need ${range.max}` };
}

// Add time (timed, cardio) and Add reps (bodyweight): each set's seconds or
// reps go up after a hit and stay after a miss, and the third miss in a row
// at the same target cuts them −10%. Weights carry over set by set. Cardio
// targets time only, with distance blank (SPEC §4).
function addRule(rule, { attempts, slot, kind, units, count, lastSet }) {
  const field = rule === 'time' ? 'seconds' : 'reps';
  const last = attempts[0];
  const date = shortDate(last.date);
  const result = entryResult(last.entry, kind, plannedSets(last.entry, slot));
  const aims = Array.from({ length: count }, (_, i) => aimed(lastSet(i), field));
  const sets = (values) => values.map((value, i) => ({ ...carried(lastSet(i), kind, units), [field]: value }));
  const lastAims = result.done.map((s) => aimed(s, field));

  if (result.hit) {
    const step = rule === 'time' ? ADD_TIME[kind] : ADD_REPS;
    const why = rule === 'time'
      ? `+${step} s · ${kind === 'timed' ? 'held' : 'hit'} ${timesText(lastAims, kind)}`
      : `+${step} · hit ${setsText(result.done)} on ${date}`;
    return { sets: sets(aims.map((v) => (isBlank(v) ? v : v + step))), why };
  }
  const top = topAim(last.entry, field);
  const misses = missesInARow(attempts, kind, slot, (e) => topAim(e, field) === top);
  if (misses < DELOAD_AFTER_MISSES) {
    return { sets: sets(aims), why: `Same · ${missedText(result.missed)} on ${date} (${misses} of ${DELOAD_AFTER_MISSES})` };
  }
  const deload = rule === 'time' ? deloadSeconds : deloadReps;
  const less = aims.map((v) => (isBlank(v) ? v : deload(v)));
  if (less.every((v, i) => v === aims[i])) {
    return { sets: sets(aims), why: `Same · can't go below ${rule === 'time' ? `${TIME_STEP} s` : '1 rep'}` };
  }
  const at = rule === 'time' ? timesText(lastAims, kind, { count: false }) : repsText(lastAims);
  return { sets: sets(less), why: `Deload −10% · ${misses} misses at ${at}` };
}

// A −10% rep deload (SPEC §5): rounded down like weight and time deloads,
// at least one rep fewer, never below 1. One rep stays one rep.
export function deloadReps(reps) {
  if (reps <= 1) return reps;
  return Math.max(1, Math.min(Math.floor(reps * 0.9 + 1e-9), reps - 1));
}

// Misses in a row, newest first, while `same(entry)` holds (same weight,
// same target). Each entry is judged by its own set count. Skipped entries
// aren't attempts, so they don't break the run; a hit or a different weight
// or target ends it, and so does an entry with an effort target.
function missesInARow(attempts, kind, slot, same) {
  let misses = 0;
  for (const { entry } of attempts) {
    if (hasEffortTarget(entry) || !same(entry)) break;
    if (entryResult(entry, kind, plannedSets(entry, slot)).hit) break;
    misses += 1;
  }
  return misses;
}

// Double: sessions in a row at `base` since total reps last rose, counting
// the session that set the best total. Another weight ends the run, and so
// does another planned set count: totals over more or fewer planned sets
// don't compare. An entry with an effort target ends it too.
function stalledSessions(attempts, base, slot, units) {
  const planned = plannedSets(attempts[0].entry, slot);
  const totals = [];
  for (const { entry } of attempts) {
    if (hasEffortTarget(entry) || !sameWeight(workWeight(entry, units), base)) break;
    if (plannedSets(entry, slot) !== planned) break;
    totals.push(entry.sets.filter((s) => s.done).reduce((sum, s) => sum + (s.reps ?? 0), 0));
  }
  let best = -Infinity;
  let since = 0;
  for (const total of totals.reverse()) {
    if (total > best) {
      best = total;
      since = 1;
    } else {
      since += 1;
    }
  }
  return since;
}

// A slot's rep range for Double: repMin–repMax, or its reps as a range of
// one when it has no range. null without either (or with no slot).
export function repRange(slot) {
  const min = slot?.repMin ?? slot?.reps;
  const max = slot?.repMax ?? slot?.reps;
  return typeof min === 'number' && typeof max === 'number' ? { min, max } : null;
}

// The highest seconds or reps an entry's done sets aimed for: the target
// that Add time and Add reps compare misses at.
function topAim(entry, field) {
  const values = entry.sets.filter((s) => s.done).map((s) => aimed(s, field)).filter((v) => !isBlank(v));
  return values.length > 0 ? Math.max(...values) : null;
}

// A deload or reset: −10%, rounded down, at least a step lighter, never
// below the floor (units.deloadWeight). Stopped by the floor, the weight
// stays and the line says why.
function cut(base, exercise, units, why) {
  const floor = deloadFloor(exercise.equipment, units);
  const weight = deloadWeight(base, units, floor);
  if (!(weight < base)) return { weight: base, why: `Same · can't go below ${formatWeight(floor, units)}` };
  return { weight, why };
}

// "3×5"; "5/5/3" when the reps differ; "3 sets" with no reps to show.
function setsText(sets) {
  const reps = sets.map((s) => aimed(s, 'reps'));
  if (reps.some((r) => r === null)) return `${sets.length} sets`;
  if (reps.every((r) => r === reps[0])) return `${sets.length}×${reps[0]}`;
  return reps.join('/');
}

// Double's reps last time: "12/11/10", "3×10" when every planned set got
// the same; a planned set that wasn't done shows as "–" ("12/12/–").
function gotText(done, planned) {
  const reps = done.map((s) => s.reps ?? 0);
  if (reps.length >= planned && reps.every((r) => r === reps[0])) return `${reps.length}×${reps[0]}`;
  return [...reps, ...Array(Math.max(0, planned - reps.length)).fill('–')].join('/');
}

// Times for a why line. Timed in seconds: "3×45 s", "50/45/45 s", "45 s"
// for one set. Cardio as m:ss: "20:00", "2×10:00". count: false leaves out
// the "3×" ("45 s").
function timesText(values, kind, { count = true } = {}) {
  const shown = values.map((v) => (kind === 'cardio' ? formatTime(v) : String(v ?? '–')));
  const unit = kind === 'cardio' ? '' : ' s';
  if (!shown.every((v) => v === shown[0])) return `${shown.join('/')}${unit}`;
  return `${count && shown.length > 1 ? `${shown.length}×` : ''}${shown[0]}${unit}`;
}

// Reps for a deload line: "10 reps", "12/10/9 reps".
function repsText(values) {
  const shown = values.map((v) => String(v ?? '–'));
  if (shown.every((v) => v === shown[0])) return `${shown[0]} ${shown[0] === '1' ? 'rep' : 'reps'}`;
  return `${shown.join('/')} reps`;
}

// "missed set 3", "missed sets 2 and 3", "missed sets 1, 2 and 3".
function missedText(numbers) {
  if (numbers.length === 1) return `missed set ${numbers[0]}`;
  return `missed sets ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
}

// Effort target's line: "Last time 185×5 at RPE 9 · Sep 26", "Last time
// 8 reps at 2 RIR · Sep 26" (bodyweight). It describes the heaviest done
// set, the last one if tied; no weight counts as the lightest. A value that
// wasn't logged is left out, effort included. With noWeight, weights from
// before it was turned off don't count either, so it's the last done set:
// "Last time 18 reps at RPE 8 · Sep 26".
function lastTimeWhy({ entry, date }, kind, units, noWeight) {
  const load = (set) => (noWeight ? 0 : displayWeight(set.weight, set.unit, units) ?? 0);
  const set = entry.sets.filter((s) => s.done).reduce((best, s) => (load(s) >= load(best) ? s : best));
  const weight = kind === 'weighted' && !noWeight ? formatWeight(displayWeight(set.weight, set.unit, units), units) : '';
  let lifted = weight;
  if (!isBlank(set.reps)) lifted = weight ? `${weight}×${set.reps}` : repsText([set.reps]);
  const effort = set.effort && `at ${effortText(set.effort)}`;
  return `${['Last time', lifted, effort].filter(Boolean).join(' ')} · ${shortDate(date)}`;
}

// "RPE 9", "2 RIR": an effort in its own scale.
function effortText(effort) {
  return effort.scale === 'rir' ? `${formatEffort(effort)} RIR` : `RPE ${formatEffort(effort)}`;
}

// The reps or seconds a set aimed for: its target, or what it did when it
// had none.
function aimed(set, field) {
  return set.target?.[field] ?? set[field] ?? null;
}

// What Add time and Add reps carry over from a set last time: its weight,
// converted to the current units. Cardio carries nothing (time only).
function carried(set, kind, units) {
  const target = blank();
  if (kind !== 'cardio') target.weight = displayWeight(set.weight, set.unit, units);
  return target;
}

// Throws for a rule nextTarget doesn't know, or one the kind can't use.
function checkRule(rule, kind) {
  if (rule === 'repeat') return;
  const kinds = Object.keys(KIND_RULES).filter((k) => KIND_RULES[k].includes(rule));
  if (kinds.length === 0) throw new Error(`Unknown rule "${rule}"`);
  if (!kinds.includes(kind)) throw new Error(`Rule "${rule}" is for ${kinds.join(' or ')} exercises, not ${kind}`);
}

// Greyskull's last set is AMRAP.
function isAmrap(rule, i, count) {
  return rule === 'greyskull' && i === count - 1;
}

// An entry that counts as an attempt: not skipped, with a set done.
function attempted(entry) {
  return !entry.skipped && entry.sets.some((s) => s.done);
}

// A logged set as next time's target, converted to the current units.
function fromLogged(set, kind, units) {
  const target = blank();
  if (kind !== 'cardio') target.weight = displayWeight(set.weight, set.unit, units);
  if (kind === 'weighted' || kind === 'bodyweight') target.reps = set.reps ?? null;
  if (kind === 'timed' || kind === 'cardio') target.seconds = set.seconds ?? null;
  if (kind === 'cardio') {
    target.distance = set.unit
      ? displayDistance(set.distance, distanceUnit(set.unit), distanceUnit(units))
      : set.distance ?? null;
  }
  return target;
}

// The slot's start values. Cardio: the slot's time, distance blank (SPEC §4).
// Double starts at the bottom of the rep range, and so does Effort target
// when the slot has one.
function firstTime(slot, kind, units, rule) {
  const target = blank();
  if (kind !== 'cardio') target.weight = startWeightOf(slot, units);
  if (kind === 'weighted' || kind === 'bodyweight') target.reps = slot?.reps ?? null;
  if (kind === 'timed' || kind === 'cardio') target.seconds = slot?.seconds ?? null;
  if (rule === 'double' && repRange(slot)) target.reps = repRange(slot).min;
  if (rule === 'effort' && effortRepRange(slot)) target.reps = effortRepRange(slot).min;
  return target;
}

// The slot's start weight in `units`; null with none, or with no slot.
function startWeightOf(slot, units) {
  return displayWeight(slot?.startWeight, slot?.startUnit, units);
}

// Weighted sets need a weight, so a blank one asks for it. For the other
// kinds a blank weight is normal (bodyweight, no added load), so the line
// only mentions a start weight when there is one.
function firstTimeWhy(kind, weight) {
  if (weight !== null) return 'First time · your start weight';
  return kind === 'weighted' ? 'First time · enter a weight' : 'First time';
}

function blank() {
  return { weight: null, reps: null, seconds: null, distance: null, amrap: false };
}

const isBlank = (v) => v === null || v === undefined;
const atLeast = (value, target) => isBlank(target) || (value ?? 0) >= target;
