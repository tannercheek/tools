// Split — estimated 1RM: Epley, eligible sets, the best with its source
// set, per-session curve points, the rep-max table and the calculator
// (SPEC §6). Pure: no DOM, storage, clock or randomness.
//
// Weights are stored with their unit. Everything here works in the display
// unit (`units`): a set logged in the other unit is converted the way it's
// displayed (rounded to 0.5) before the formula, so "from 225 × 5" and the
// e1RM beside it always agree. e1RM values aren't rounded here; the rep-max
// table is, as SPEC §6 says. Nothing here is stored (SPEC §1.3).

import { WEIGHT_UNITS, displayWeight, formatWeight, roundDownToStep, dayLabel } from './units.js';

// Above this many reps there's no estimate (SPEC §6).
export const MAX_REPS = 12;

export const TOO_MANY_REPS = 'Too many reps to estimate.';

// Floating-point slack when comparing two estimates.
const EPS = 1e-9;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const validReps = (r) => Number.isInteger(r) && r >= 1 && r <= MAX_REPS;

// ── Formula ─────────────────────────────────────────────────────────

// Epley: w × (1 + r/30), and 1 rep is the weight itself. null without a
// positive weight or with reps outside 1–12. Written as w × (30 + r) / 30
// so whole inputs stay exact where they can.
export function epley(weight, reps) {
  if (!isNum(weight) || weight <= 0 || !validReps(reps)) return null;
  if (reps === 1) return weight;
  return (weight * (30 + reps)) / 30;
}

// ── Eligible sets ───────────────────────────────────────────────────

// A set counts for e1RM when the exercise is weighted, the set is done,
// its weight is above 0 and it has 1–12 reps. AMRAP sets count like any
// other; effort is ignored (SPEC §4).
export function isEligible(set, kind) {
  return (
    kind === 'weighted' &&
    set?.done === true &&
    WEIGHT_UNITS.includes(set.unit) &&
    isNum(set.weight) &&
    set.weight > 0 &&
    validReps(set.reps)
  );
}

// One eligible set as an estimate in `units`, or null:
//   { e1rm, weight, reps }   weight is the set's weight in `units`
export function setEstimate(set, kind, units) {
  if (!isEligible(set, kind)) return null;
  const weight = displayWeight(set.weight, set.unit, units);
  const e1rm = epley(weight, set.reps);
  return e1rm === null ? null : { e1rm, weight, reps: set.reps };
}

// ── Per session ─────────────────────────────────────────────────────

// Each finished session's best eligible set for one exercise, oldest
// first: the curve's points (SPEC §6).
//   [{ sessionId, date, entryId, setId, e1rm, weight, reps }]
// `date` is the session's startedAt. Every routine and empty session
// counts; sessions in progress don't. Sessions with no eligible set for
// the exercise are left out. Within a session a tie keeps the first set.
// `sessions` is what's loaded, which is kept history only (SPEC §9).
export function sessionBests({ sessions, exercise, units }) {
  const points = [];
  const finished = sessions
    .filter((s) => s?.finishedAt)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  for (const session of finished) {
    let best = null;
    for (const entry of session.entries ?? []) {
      if (entry.exerciseId !== exercise.id || entry.skipped) continue;
      for (const set of entry.sets ?? []) {
        const est = setEstimate(set, exercise.kind, units);
        if (est && (!best || est.e1rm > best.e1rm + EPS)) {
          best = { entryId: entry.id, setId: set.id, ...est };
        }
      }
    }
    if (best) points.push({ sessionId: session.id, date: session.startedAt, ...best });
  }
  return points;
}

// The highest e1RM across all kept history, with the set it came from, or
// null with nothing eligible. A later tie isn't a new best, so the first
// session to reach it is the source.
//   { sessionId, date, entryId, setId, e1rm, weight, reps }
export function bestE1rm({ sessions, exercise, units }) {
  return bestOf(sessionBests({ sessions, exercise, units }));
}

// The highest of some curve points (first wins a tie), or null.
export function bestOf(points) {
  let best = null;
  for (const p of points) if (!best || p.e1rm > best.e1rm + EPS) best = p;
  return best;
}

// "from 225 × 5 · Sep 24" (DESIGN §8 Stats): the best's source set and
// its date, written as DESIGN §12.3 writes dates ("Today", "Sep 24",
// "Sep 24, 2025"). `now` is an ISO timestamp passed in. Without `now`,
// just "from 225 × 5" (the summary's New bests row).
export function sourceLine(best, units, now = null) {
  const set = `from ${formatWeight(best.weight, units)} × ${best.reps}`;
  return now === null ? set : `${set} · ${dayLabel(best.date, now)}`;
}

// ── Rep-max table ───────────────────────────────────────────────────

// Rows for 1–12 reps (SPEC §6): e1RM / (1 + r/30), rounded down to
// 5 lb / 2.5 kg. 1 rep is the e1RM itself (Epley's 1 rep = the weight),
// so the table and the formula agree both ways. `percent` is the share of
// the e1RM that rep count allows by the formula, to the nearest whole
// number (100, 94, 91 … 71), not the rounded weight's share.
//   [{ reps, weight, percent }]
export function repMaxTable(e1rm, units) {
  const rows = [];
  for (let reps = 1; reps <= MAX_REPS; reps++) {
    const share = reps === 1 ? 1 : 30 / (30 + reps);
    rows.push({
      reps,
      weight: roundDownToStep(e1rm * share, units),
      percent: Math.round(share * 100),
    });
  }
  return rows;
}

// ── Calculator ──────────────────────────────────────────────────────

// Weight × reps → e1RM, in whatever unit the weight is in (SPEC §6).
//   { e1rm, message }
// - 1–12 reps and a weight above 0: the e1RM, message null
// - more than 12 reps: e1rm null, "Too many reps to estimate."
// - a blank or 0 weight, or blank or 0 reps: both null (nothing to show yet)
export function calculate(weight, reps) {
  if (Number.isInteger(reps) && reps > MAX_REPS) return { e1rm: null, message: TOO_MANY_REPS };
  return { e1rm: epley(weight, reps), message: null };
}
