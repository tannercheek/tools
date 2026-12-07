// Split — units: weight and distance conversion, rounding, time, pace and speed.
// Pure: no DOM, storage, clock or randomness.
//
// Weights are stored with their unit (SPEC §4). Everything here converts or
// formats for display only; nothing here decides what gets stored.

export const WEIGHT_UNITS = Object.freeze(['lb', 'kg']);
export const DISTANCE_UNITS = Object.freeze(['mi', 'km']);

export const KG_PER_LB = 0.45359237; // exact, by definition
export const KM_PER_MI = 1.609344;   // exact, by definition

// The plate step for round-downs (deloads, rep-max table): SPEC §5–6.
export const WEIGHT_STEP = Object.freeze({ lb: 5, kg: 2.5 });

// Tolerance so values that are a hair off a boundary in floating point
// (e.g. 44.99999999 meaning 45) round the way a person would expect.
const EPS = 1e-9;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function checkUnit(unit, allowed) {
  if (!allowed.includes(unit)) throw new Error(`Unknown unit "${unit}"`);
}

// ── Weight ──────────────────────────────────────────────────────────

// Exact conversion, no rounding. lb ↔ kg, or the same unit unchanged.
export function convertWeight(value, from, to) {
  checkUnit(from, WEIGHT_UNITS);
  checkUnit(to, WEIGHT_UNITS);
  if (from === to) return value;
  return from === 'lb' ? value * KG_PER_LB : value / KG_PER_LB;
}

// Nearest 0.5; exact quarters round up (0.25 → 0.5, 0.75 → 1).
export function roundToHalf(value) {
  return Math.round(value * 2 + EPS) / 2;
}

// A stored weight as it should read in the display unit. The same unit is
// shown as stored (so 61.25 kg stays 61.25); the other unit is converted
// and rounded to 0.5 (SPEC §4). A blank weight stays blank.
export function displayWeight(value, unit, displayUnit) {
  if (!isNum(value)) return null;
  if (unit === displayUnit) return value;
  return roundToHalf(convertWeight(value, unit, displayUnit));
}

// Round down to the plate step: 5 lb / 2.5 kg.
export function roundDownToStep(value, unit) {
  checkUnit(unit, WEIGHT_UNITS);
  const step = WEIGHT_STEP[unit];
  return Math.max(0, Math.floor(value / step + EPS) * step);
}

// The grid a converted increment snaps to (SPEC §5): the smallest default
// jumps, so 2.5 lb ↔ 1.25 kg and 5 lb ↔ 2.5 kg convert exactly.
export const INCREMENT_STEP = Object.freeze({ lb: 2.5, kg: 1.25 });

// An increment in the display unit. The same unit is kept exactly; the
// other is converted and rounded to the nearest INCREMENT_STEP, at least
// one step (2.5 kg → 5 lb, 10 lb → 5 kg, 0.5 lb → 1.25 kg). Blank stays blank.
export function displayIncrement(value, unit, displayUnit) {
  if (!isNum(value)) return null;
  if (unit === displayUnit) return value;
  const step = INCREMENT_STEP[displayUnit];
  const steps = Math.round(convertWeight(value, unit, displayUnit) / step + EPS);
  return Math.max(1, steps) * step;
}

// The empty barbell: the lightest a barbell exercise can deload to (SPEC §5).
export const BAR_WEIGHT = Object.freeze({ lb: 45, kg: 20 });

// The lightest weight a deload may reach: the empty bar for barbell
// exercises, otherwise one step (5 lb / 2.5 kg), so a target never reads 0.
export function deloadFloor(equipment, unit) {
  checkUnit(unit, WEIGHT_UNITS);
  return equipment === 'barbell' ? BAR_WEIGHT[unit] : WEIGHT_STEP[unit];
}

// A −10% weight deload (SPEC §5): rounded down to 5 lb / 2.5 kg and at
// least one step lighter, but never below the floor (see deloadFloor). A
// weight already at or below the floor stays where it is.
export function deloadWeight(weight, unit, floor = WEIGHT_STEP[unit]) {
  checkUnit(unit, WEIGHT_UNITS);
  if (weight <= floor + EPS) return weight;
  const tenPercentOff = roundDownToStep(weight * 0.9, unit);
  const oneStepOff = roundDownToStep(weight - WEIGHT_STEP[unit], unit);
  return Math.max(floor, Math.min(tenPercentOff, oneStepOff));
}

// Time deloads round down to this many seconds, and never go below it (SPEC §5).
export const TIME_STEP = 5;

// A −10% time deload (SPEC §5): rounded down to 5 s, never below 5 s. A
// time already at or below 5 s stays where it is.
export function deloadSeconds(seconds) {
  if (seconds <= TIME_STEP + EPS) return seconds;
  return Math.max(TIME_STEP, Math.floor((seconds * 0.9) / TIME_STEP + EPS) * TIME_STEP);
}

// "95", "102.5", "61.25" (DESIGN §12.3: up to 1 decimal, kg 2, no
// trailing zeros, no thousands separator). The unit is shown separately.
export function formatWeight(value, unit) {
  if (!isNum(value)) return '';
  return trimNumber(value, unit === 'kg' ? 2 : 1);
}

// ── Effort ──────────────────────────────────────────────────────────

// "2", "5+", "8.5" (DESIGN §12.3); "" for no effort. RIR 5 means 5 or more.
export function formatEffort(effort) {
  if (!effort) return '';
  return effort.scale === 'rir' && effort.value === 5 ? '5+' : String(effort.value);
}

// ── Distance ────────────────────────────────────────────────────────

// Cardio distance uses mi with lb and km with kg (SPEC §4).
export function distanceUnit(weightUnit) {
  checkUnit(weightUnit, WEIGHT_UNITS);
  return weightUnit === 'lb' ? 'mi' : 'km';
}

// Exact conversion, no rounding. mi ↔ km, or the same unit unchanged.
export function convertDistance(value, from, to) {
  checkUnit(from, DISTANCE_UNITS);
  checkUnit(to, DISTANCE_UNITS);
  if (from === to) return value;
  return from === 'mi' ? value * KM_PER_MI : value / KM_PER_MI;
}

// A stored distance in the display unit, rounded to 2 decimals when it
// had to be converted. A blank distance stays blank.
export function displayDistance(value, unit, displayUnit) {
  if (!isNum(value)) return null;
  if (unit === displayUnit) return value;
  return roundTo(convertDistance(value, unit, displayUnit), 2);
}

// "5", "3.2", "13.11" (DESIGN §12.3: up to 2 decimals, no trailing zeros).
export function formatDistance(value) {
  if (!isNum(value)) return '';
  return trimNumber(value, 2);
}

// ── Time ────────────────────────────────────────────────────────────

// Seconds → "0:45", "38:12", "1:02:09" (h:mm:ss from one hour). Rounds to
// the nearest second first. Blank, negative or non-numbers give "".
export function formatTime(seconds) {
  if (!isNum(seconds) || seconds < 0) return '';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

// Typed time → whole seconds, or null if it isn't a valid time.
//   "45"      → 45      (a plain number is seconds)
//   "0:45"    → 45      m:ss; minutes may run past 59 ("75:00")
//   "1:02:09" → 3729    h:mm:ss; minutes and seconds 00–59
// Seconds always need two digits after a colon, so "1:5" is rejected.
export function parseTime(text) {
  const t = String(text ?? '').trim();
  let m;
  if ((m = /^(\d+)$/.exec(t))) return Number(m[1]);
  if ((m = /^(\d+):([0-5]\d)$/.exec(t))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(t))) {
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
  return null;
}

// ── Pace and speed ──────────────────────────────────────────────────
// Unit-agnostic maths: pass time in seconds and distance in whichever unit
// you want the answer in (convert the distance first if needed).

// Seconds per unit of distance, or null without a positive time and distance.
export function pace(seconds, distance) {
  if (!isNum(seconds) || !isNum(distance) || seconds <= 0 || distance <= 0) return null;
  return seconds / distance;
}

// Distance per hour, or null without a positive time and distance.
export function speed(seconds, distance) {
  if (!isNum(seconds) || !isNum(distance) || seconds <= 0 || distance <= 0) return null;
  return distance / (seconds / 3600);
}

// Distance covered at an average speed (per hour) over a time in seconds.
// Exact; the caller decides how to round what it stores.
export function distanceFrom(speedPerHour, seconds) {
  if (!isNum(speedPerHour) || !isNum(seconds) || speedPerHour < 0 || seconds < 0) return null;
  return speedPerHour * (seconds / 3600);
}

// Cardio entered as time + average speed (SPEC §4): the distance to store,
// rounded to 2 decimals as it's shown. null without a positive time and a
// speed, so a blank never turns into a stored 0.
export function distanceForSpeed(speedPerHour, seconds) {
  if (!isNum(speedPerHour) || !isNum(seconds) || speedPerHour < 0 || seconds <= 0) return null;
  return roundTo(distanceFrom(speedPerHour, seconds), 2);
}

// "5:12" (DESIGN §12.3). The unit label comes from paceUnit().
export function formatPace(secondsPerUnit) {
  return formatTime(secondsPerUnit);
}

// "10.0" (1 decimal, always shown). The unit label comes from speedUnit().
export function formatSpeed(value) {
  if (!isNum(value)) return '';
  return roundTo(value, 1).toFixed(1);
}

export function paceUnit(distUnit) {
  checkUnit(distUnit, DISTANCE_UNITS);
  return `/${distUnit}`;
}

export function speedUnit(distUnit) {
  checkUnit(distUnit, DISTANCE_UNITS);
  return distUnit === 'mi' ? 'mph' : 'km/h';
}

// ── Dates ───────────────────────────────────────────────────────────

export const MONTHS_SHORT = Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);

// A date as DESIGN §12.3 writes it, by local calendar day: "Today",
// "Yesterday", "Sep 26", or "Sep 26, 2025" outside this year. `now` is an
// ISO timestamp passed in; a date after today just shows as a date.
export function dayLabel(iso, now) {
  const d = new Date(iso);
  const today = new Date(now);
  const days = Math.round((dayStart(today) - dayStart(d)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const label = `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === today.getFullYear() ? label : `${label}, ${d.getFullYear()}`;
}

// Local midnight, as a time value. Rounding the day difference absorbs a
// daylight-saving hour.
function dayStart(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// ── Steppers ────────────────────────────────────────────────────────

// A stepper's next value: value + delta, kept within [min, max]. A blank
// value starts from 0 (or min, if that's higher). Floating-point noise is
// rounded off, so 0.1 + 0.2 gives 0.3. A delta of 0 just clamps.
export function stepValue(value, delta, { min = -Infinity, max = Infinity } = {}) {
  const start = isNum(value) ? value : Math.max(0, min);
  const next = roundTo(start + delta, 6);
  return Math.min(max, Math.max(min, Object.is(next, -0) ? 0 : next));
}

// A number typed into a field: "102.5", " 95 ", or "102,5" (comma
// decimal). Blank or anything else gives null.
export function parseDecimal(text) {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  return Number(t);
}

// ── Helpers ─────────────────────────────────────────────────────────

function roundTo(value, decimals) {
  const f = 10 ** decimals;
  return Math.round(value * f + (value >= 0 ? EPS : -EPS)) / f;
}

// Round, then let String() drop trailing zeros ("5", not "5.00").
function trimNumber(value, decimals) {
  const r = roundTo(value, decimals);
  return String(Object.is(r, -0) ? 0 : r);
}
