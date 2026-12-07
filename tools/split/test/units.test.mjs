import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  KG_PER_LB, KM_PER_MI, WEIGHT_STEP, BAR_WEIGHT, TIME_STEP, INCREMENT_STEP,
  convertWeight, roundToHalf, displayWeight, displayIncrement, roundDownToStep, deloadWeight, deloadFloor, deloadSeconds, formatWeight,
  distanceUnit, convertDistance, displayDistance, formatDistance,
  formatTime, parseTime,
  pace, speed, distanceFrom, distanceForSpeed, formatPace, formatSpeed, paceUnit, speedUnit,
  stepValue, parseDecimal, dayLabel,
} from '../js/units.js';

const close = (actual, expected, msg) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${msg ?? ''} expected ${expected}, got ${actual}`);

// ── Weight conversion ───────────────────────────────────────────────

test('convertWeight: lb → kg and kg → lb use the exact factor', () => {
  close(convertWeight(1, 'lb', 'kg'), KG_PER_LB);
  close(convertWeight(135, 'lb', 'kg'), 61.23496995);
  close(convertWeight(100, 'kg', 'lb'), 220.46226218487757);
  close(convertWeight(KG_PER_LB, 'kg', 'lb'), 1);
});

test('convertWeight: same unit is unchanged, and a round trip is exact', () => {
  assert.equal(convertWeight(95, 'lb', 'lb'), 95);
  assert.equal(convertWeight(61.25, 'kg', 'kg'), 61.25);
  for (const w of [0, 2.5, 45, 135, 225, 407.5]) {
    close(convertWeight(convertWeight(w, 'lb', 'kg'), 'kg', 'lb'), w, `${w} lb`);
    close(convertWeight(convertWeight(w, 'kg', 'lb'), 'lb', 'kg'), w, `${w} kg`);
  }
});

test('convertWeight rejects unknown units', () => {
  assert.throws(() => convertWeight(10, 'lbs', 'kg'), /Unknown unit "lbs"/);
  assert.throws(() => convertWeight(10, 'lb', 'stone'), /Unknown unit "stone"/);
});

// ── Rounding to 0.5 ─────────────────────────────────────────────────

test('roundToHalf: edges either side of each quarter', () => {
  const cases = [
    [0, 0], [0.24, 0], [0.25, 0.5], [0.26, 0.5], [0.5, 0.5],
    [0.74, 0.5], [0.75, 1], [0.76, 1], [1, 1],
    [102.058, 102], [132.277, 132.5], [99.749, 99.5], [99.75, 100],
  ];
  for (const [input, want] of cases) assert.equal(roundToHalf(input), want, String(input));
});

test('roundToHalf: a floating-point hair under a quarter still rounds up', () => {
  assert.equal(roundToHalf(10.25 - 1e-12), 10.5);
});

test('displayWeight: the same unit shows the stored value, unrounded', () => {
  assert.equal(displayWeight(61.25, 'kg', 'kg'), 61.25);
  assert.equal(displayWeight(102.5, 'lb', 'lb'), 102.5);
});

test('displayWeight: lb shown in kg is converted and rounded to 0.5', () => {
  assert.equal(displayWeight(135, 'lb', 'kg'), 61);    // 61.235
  assert.equal(displayWeight(225, 'lb', 'kg'), 102);   // 102.058
  assert.equal(displayWeight(45, 'lb', 'kg'), 20.5);   // 20.412
  assert.equal(displayWeight(2.5, 'lb', 'kg'), 1);     // 1.134
});

test('displayWeight: kg shown in lb is converted and rounded to 0.5', () => {
  assert.equal(displayWeight(20, 'kg', 'lb'), 44);     // 44.092
  assert.equal(displayWeight(60, 'kg', 'lb'), 132.5);  // 132.277
  assert.equal(displayWeight(100, 'kg', 'lb'), 220.5); // 220.462
  assert.equal(displayWeight(1.25, 'kg', 'lb'), 3);    // 2.756
});

test('displayWeight: a blank weight stays blank', () => {
  assert.equal(displayWeight(null, 'lb', 'kg'), null);
  assert.equal(displayWeight(undefined, 'kg', 'kg'), null);
});

// ── Deload rounding ─────────────────────────────────────────────────

test('roundDownToStep: down to 5 lb / 2.5 kg', () => {
  assert.deepEqual(WEIGHT_STEP, { lb: 5, kg: 2.5 });
  assert.equal(roundDownToStep(202.5, 'lb'), 200);
  assert.equal(roundDownToStep(204.99, 'lb'), 200);
  assert.equal(roundDownToStep(205, 'lb'), 205);
  assert.equal(roundDownToStep(46.2, 'kg'), 45);
  assert.equal(roundDownToStep(47.5, 'kg'), 47.5);
  assert.equal(roundDownToStep(49.99, 'kg'), 47.5);
  assert.equal(roundDownToStep(0, 'lb'), 0);
});

test('roundDownToStep: a floating-point hair under a step counts as the step', () => {
  assert.equal(roundDownToStep(45 - 1e-12, 'lb'), 45);
  assert.equal(roundDownToStep(0.1 * 3 * 25, 'kg'), 7.5); // 7.500000000000001
});

test('deloadWeight: −10% rounded down to the step', () => {
  assert.equal(deloadWeight(225, 'lb'), 200);   // 202.5
  assert.equal(deloadWeight(135, 'lb'), 120);   // 121.5
  assert.equal(deloadWeight(45, 'lb'), 40);     // 40.5
  assert.equal(deloadWeight(100, 'kg'), 90);    // 90
  assert.equal(deloadWeight(60, 'kg'), 52.5);   // 54
  assert.equal(deloadWeight(102.5, 'kg'), 90);  // 92.25
});

test('deloadWeight: at least one step lighter', () => {
  // 10% of these is less than a step, so it falls back to one step off.
  assert.equal(deloadWeight(20, 'lb'), 15);     // 18 → 15
  assert.equal(deloadWeight(12.5, 'kg'), 10);   // 11.25 → 10
  // Off-grid weights drop a full step.
  assert.equal(deloadWeight(102.5, 'lb'), 90);  // 92.25 → 90
});

test('deloadWeight never goes below one step (5 lb / 2.5 kg)', () => {
  assert.equal(deloadWeight(10, 'lb'), 5);      // 9 → 5
  assert.equal(deloadWeight(7.5, 'lb'), 5);     // one step off would be 0
  assert.equal(deloadWeight(5, 'kg'), 2.5);
  assert.equal(deloadWeight(3.75, 'kg'), 2.5);
});

test('deloadWeight leaves a weight at or below one step where it is', () => {
  assert.equal(deloadWeight(5, 'lb'), 5);
  assert.equal(deloadWeight(2.5, 'lb'), 2.5);
  assert.equal(deloadWeight(2.5, 'kg'), 2.5);
  assert.equal(deloadWeight(1.25, 'kg'), 1.25);
  assert.equal(deloadWeight(0, 'lb'), 0);
  assert.throws(() => deloadWeight(100, 'lbs'), /Unknown unit/);
});

test('displayIncrement: the same unit is kept exactly; blank stays blank', () => {
  assert.deepEqual(INCREMENT_STEP, { lb: 2.5, kg: 1.25 });
  assert.equal(displayIncrement(5, 'lb', 'lb'), 5);
  assert.equal(displayIncrement(1.25, 'kg', 'kg'), 1.25);
  assert.equal(displayIncrement(3, 'kg', 'kg'), 3, 'off the grid, but not converted, so untouched');
  assert.equal(displayIncrement(null, 'lb', 'kg'), null);
});

test('displayIncrement: the other unit snaps to the nearest 2.5 lb / 1.25 kg', () => {
  assert.equal(displayIncrement(2.5, 'lb', 'kg'), 1.25);  // 1.13
  assert.equal(displayIncrement(5, 'lb', 'kg'), 2.5);     // 2.27
  assert.equal(displayIncrement(10, 'lb', 'kg'), 5);      // 4.54
  assert.equal(displayIncrement(1.25, 'kg', 'lb'), 2.5);  // 2.76
  assert.equal(displayIncrement(2.5, 'kg', 'lb'), 5);     // 5.51
  assert.equal(displayIncrement(5, 'kg', 'lb'), 10);      // 11.02
  assert.equal(displayIncrement(4, 'kg', 'lb'), 10);      // 8.82: nearer 10 than 7.5
});

test('displayIncrement: never less than one step', () => {
  assert.equal(displayIncrement(0.5, 'lb', 'kg'), 1.25);  // 0.23
  assert.equal(displayIncrement(0.5, 'kg', 'lb'), 2.5);   // 1.10
});

test('deloadFloor: the empty bar for barbell, one step for everything else', () => {
  assert.deepEqual(BAR_WEIGHT, { lb: 45, kg: 20 });
  assert.equal(deloadFloor('barbell', 'lb'), 45);
  assert.equal(deloadFloor('barbell', 'kg'), 20);
  for (const eq of ['dumbbell', 'kettlebell', 'cable', 'machine', 'bands', 'ez bar', 'bodyweight', 'other', null]) {
    assert.equal(deloadFloor(eq, 'lb'), 5, String(eq));
    assert.equal(deloadFloor(eq, 'kg'), 2.5, String(eq));
  }
  assert.throws(() => deloadFloor('barbell', 'stone'), /Unknown unit/);
});

test('deloadSeconds: −10% rounded down to 5 s (SPEC §5)', () => {
  assert.equal(TIME_STEP, 5);
  assert.equal(deloadSeconds(45), 40);     // 40.5
  assert.equal(deloadSeconds(47), 40);     // 42.3
  assert.equal(deloadSeconds(30), 25);     // 27
  assert.equal(deloadSeconds(50), 45);     // 45 exactly
  assert.equal(deloadSeconds(90), 80);     // 81
  assert.equal(deloadSeconds(1200), 1080); // 20:00 → 18:00
  assert.equal(deloadSeconds(1260), 1130); // 1134
});

test('deloadSeconds never goes below 5 s; 5 s or less stays', () => {
  assert.equal(deloadSeconds(10), 5);  // 9 → 5
  assert.equal(deloadSeconds(6), 5);   // 5.4 → 5
  assert.equal(deloadSeconds(5), 5);
  assert.equal(deloadSeconds(3), 3);
  assert.equal(deloadSeconds(0), 0);
});

test('deloadWeight with the bar floor never goes below the empty bar', () => {
  const lb = deloadFloor('barbell', 'lb');
  const kg = deloadFloor('barbell', 'kg');
  assert.equal(deloadWeight(225, 'lb', lb), 200);   // far above the bar: unchanged
  assert.equal(deloadWeight(55, 'lb', lb), 45);     // 49.5 → 45
  assert.equal(deloadWeight(50, 'lb', lb), 45);     // 45 → 45
  assert.equal(deloadWeight(47.5, 'lb', lb), 45);   // 42.75 → 40, held at 45
  assert.equal(deloadWeight(25, 'kg', kg), 22.5);   // 22.5, already on the step
  assert.equal(deloadWeight(22.5, 'kg', kg), 20);   // 20.25 → 20
});

test('deloadWeight at or below the bar stays where it is', () => {
  const lb = deloadFloor('barbell', 'lb');
  assert.equal(deloadWeight(45, 'lb', lb), 45);
  assert.equal(deloadWeight(35, 'lb', lb), 35);     // a lighter bar entered by hand
  assert.equal(deloadWeight(20, 'kg', deloadFloor('barbell', 'kg')), 20);
});

// ── Weight formatting ───────────────────────────────────────────────

test('formatWeight: up to 1 decimal in lb, 2 in kg, trailing zeros dropped', () => {
  assert.equal(formatWeight(95, 'lb'), '95');
  assert.equal(formatWeight(102.5, 'lb'), '102.5');
  assert.equal(formatWeight(102.50, 'lb'), '102.5');
  assert.equal(formatWeight(61.25, 'kg'), '61.25');
  assert.equal(formatWeight(61.2, 'kg'), '61.2');
  assert.equal(formatWeight(61.234, 'kg'), '61.23');
  assert.equal(formatWeight(0, 'lb'), '0');
  assert.equal(formatWeight(12500, 'lb'), '12500');
  assert.equal(formatWeight(null, 'lb'), '');
});

// ── Distance ────────────────────────────────────────────────────────

test('distanceUnit: mi with lb, km with kg', () => {
  assert.equal(distanceUnit('lb'), 'mi');
  assert.equal(distanceUnit('kg'), 'km');
  assert.throws(() => distanceUnit('mi'), /Unknown unit/);
});

test('convertDistance: mi ↔ km both ways, exact round trip', () => {
  close(convertDistance(1, 'mi', 'km'), KM_PER_MI);
  close(convertDistance(5, 'km', 'mi'), 3.1068559611866697);
  close(convertDistance(26.2, 'mi', 'km'), 42.1648128);
  assert.equal(convertDistance(3.2, 'km', 'km'), 3.2);
  for (const d of [0.5, 3.1, 5, 13.11]) {
    close(convertDistance(convertDistance(d, 'mi', 'km'), 'km', 'mi'), d, `${d}`);
  }
});

test('displayDistance: converted values round to 2 decimals; same unit as stored', () => {
  assert.equal(displayDistance(5, 'km', 'mi'), 3.11);
  assert.equal(displayDistance(3.1, 'mi', 'km'), 4.99);
  assert.equal(displayDistance(5.123, 'km', 'km'), 5.123);
  assert.equal(displayDistance(null, 'km', 'mi'), null);
});

test('formatDistance: up to 2 decimals, trailing zeros dropped', () => {
  assert.equal(formatDistance(5), '5');
  assert.equal(formatDistance(5.0), '5');
  assert.equal(formatDistance(3.2), '3.2');
  assert.equal(formatDistance(13.11), '13.11');
  assert.equal(formatDistance(4.041666), '4.04');
  assert.equal(formatDistance(2.005), '2.01');
  assert.equal(formatDistance(null), '');
});

// ── Time formatting ─────────────────────────────────────────────────

test('formatTime: m:ss under an hour', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(5), '0:05');
  assert.equal(formatTime(45), '0:45');
  assert.equal(formatTime(60), '1:00');
  assert.equal(formatTime(2292), '38:12');
  assert.equal(formatTime(3599), '59:59');
});

test('formatTime: h:mm:ss from one hour', () => {
  assert.equal(formatTime(3600), '1:00:00');
  assert.equal(formatTime(3729), '1:02:09');
  assert.equal(formatTime(36000 + 59), '10:00:59');
});

test('formatTime: rounds to the nearest second before formatting', () => {
  assert.equal(formatTime(44.4), '0:44');
  assert.equal(formatTime(59.5), '1:00');
  assert.equal(formatTime(3599.6), '1:00:00');
});

test('formatTime: blank, negative or non-numeric gives an empty string', () => {
  for (const v of [null, undefined, NaN, -1, '45', Infinity]) assert.equal(formatTime(v), '', String(v));
});

// ── Time parsing ────────────────────────────────────────────────────

test('parseTime: a plain number is seconds', () => {
  assert.equal(parseTime('0'), 0);
  assert.equal(parseTime('45'), 45);
  assert.equal(parseTime('90'), 90);
});

test('parseTime: m:ss, including minutes past 59', () => {
  assert.equal(parseTime('0:45'), 45);
  assert.equal(parseTime('5:00'), 300);
  assert.equal(parseTime('38:12'), 2292);
  assert.equal(parseTime('75:00'), 4500);
  assert.equal(parseTime('  5:00 '), 300);
});

test('parseTime: h:mm:ss', () => {
  assert.equal(parseTime('1:02:09'), 3729);
  assert.equal(parseTime('0:00:45'), 45);
  assert.equal(parseTime('10:00:59'), 36059);
});

test('parseTime: rejects anything that is not a valid time', () => {
  const bad = ['', '   ', 'abc', '1:5', '1:60', '1:02:60', '1:60:00', ':30', '1:', '-1:00',
    '1.5', '1:30.5', '1:02:03:04', null, undefined];
  for (const v of bad) assert.equal(parseTime(v), null, JSON.stringify(v));
});

test('parseTime and formatTime round-trip', () => {
  for (const s of [0, 7, 45, 60, 599, 2292, 3599, 3600, 3729, 86399]) {
    assert.equal(parseTime(formatTime(s)), s, String(s));
  }
});

// ── Pace and speed ──────────────────────────────────────────────────

test('pace and speed in km: 5 km in 26:00', () => {
  assert.equal(pace(1560, 5), 312);
  assert.equal(formatPace(pace(1560, 5)), '5:12');
  assert.equal(formatSpeed(speed(1560, 5)), '11.5');   // 11.538
  assert.equal(paceUnit('km'), '/km');
  assert.equal(speedUnit('km'), 'km/h');
});

test('pace and speed in mi: 3.1 mi in 30:00', () => {
  assert.equal(formatPace(pace(1800, 3.1)), '9:41');   // 580.6 s
  assert.equal(formatSpeed(speed(1800, 3.1)), '6.2');
  assert.equal(paceUnit('mi'), '/mi');
  assert.equal(speedUnit('mi'), 'mph');
});

test('pace and speed: a km run shown in mi converts the distance first', () => {
  const miles = convertDistance(5, 'km', 'mi');
  assert.equal(formatPace(pace(1560, miles)), '8:22');  // 502.1 s
  assert.equal(formatSpeed(speed(1560, miles)), '7.2'); // 7.17
});

test('speed: exact values and the 1-decimal format', () => {
  assert.equal(speed(1800, 5), 10);
  assert.equal(formatSpeed(10), '10.0');
  assert.equal(formatSpeed(speed(3600, 6)), '6.0');
  assert.equal(formatSpeed(9.95), '10.0');
  assert.equal(formatSpeed(9.94), '9.9');
  assert.equal(formatSpeed(null), '');
});

test('pace: an hour-plus pace uses h:mm:ss', () => {
  assert.equal(formatPace(pace(7200, 1.5)), '1:20:00');
});

test('pace and speed are null without a positive time and distance', () => {
  for (const [s, d] of [[0, 5], [1800, 0], [-60, 5], [1800, -1], [null, 5], [1800, null]]) {
    assert.equal(pace(s, d), null, `${s}, ${d}`);
    assert.equal(speed(s, d), null, `${s}, ${d}`);
  }
  assert.equal(formatPace(null), '');
});

test('distanceFrom: speed × time, in km and mi', () => {
  assert.equal(distanceFrom(10, 1800), 5);     // 10 km/h for 30:00
  assert.equal(distanceFrom(6, 2700), 4.5);    // 6 mph for 45:00
  close(distanceFrom(9.7, 1500), 4.041666666666667);
  assert.equal(distanceFrom(0, 1800), 0);
  assert.equal(distanceFrom(10, 0), 0);
  assert.equal(distanceFrom(null, 1800), null);
  assert.equal(distanceFrom(-1, 1800), null);
});

test('distanceFrom and speed agree', () => {
  for (const [v, s] of [[10, 1800], [11.5, 1560], [6.2, 1800], [24, 3729]]) {
    close(speed(s, distanceFrom(v, s)), v, `${v} for ${s}s`);
  }
});

test('unit labels reject unknown distance units', () => {
  assert.throws(() => paceUnit('lb'), /Unknown unit/);
  assert.throws(() => speedUnit('m'), /Unknown unit/);
});

// ── Steppers ────────────────────────────────────────────────────────

test('stepValue: adds the step and rounds off float noise', () => {
  assert.equal(stepValue(95, 5), 100);
  assert.equal(stepValue(95, -5), 90);
  assert.equal(stepValue(0.1, 0.2), 0.3);
  assert.equal(stepValue(61.25, 1.25), 62.5);
  assert.equal(stepValue(20, -2.5), 17.5);
});

test('stepValue: stays within min and max', () => {
  assert.equal(stepValue(2.5, -5), -2.5);                   // no min given: nothing stops it
  assert.equal(stepValue(2.5, -5, { min: 0 }), 0);
  assert.equal(stepValue(1, -1, { min: 1 }), 1);
  assert.equal(stepValue(12, 1, { min: 1, max: 12 }), 12);
  assert.equal(stepValue(150, 0, { max: 100 }), 100);        // delta 0 just clamps
});

test('stepValue: a blank value starts from 0, or from min when that is higher', () => {
  assert.equal(stepValue(null, 5), 5);
  assert.equal(stepValue(undefined, 2.5, { min: 0 }), 2.5);
  assert.equal(stepValue(null, 1, { min: 1 }), 2);
  assert.equal(stepValue(null, -5, { min: 0 }), 0);
  assert.equal(stepValue(NaN, 1), 1);
});

test('stepValue: never returns −0', () => {
  assert.ok(Object.is(stepValue(5, -5), 0));
});

test('parseDecimal: plain, padded and comma decimals', () => {
  assert.equal(parseDecimal('95'), 95);
  assert.equal(parseDecimal(' 102.5 '), 102.5);
  assert.equal(parseDecimal('102,5'), 102.5);
  assert.equal(parseDecimal('.5'), 0.5);
  assert.equal(parseDecimal('5.'), 5);
  assert.equal(parseDecimal('-2.5'), -2.5);
});

test('parseDecimal: blank or junk gives null', () => {
  for (const text of ['', '   ', 'abc', '1.2.3', '5kg', '1e3', '--1', null, undefined]) {
    assert.equal(parseDecimal(text), null, `"${text}"`);
  }
});

// ── Dates ───────────────────────────────────────────────────────────

// Local-time timestamps, so dates don't shift with the machine's timezone.
const day = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();

test('dayLabel: Today and Yesterday by local calendar day, not 24 hours', () => {
  const now = day(2026, 11, 23, 1);
  assert.equal(dayLabel(day(2026, 11, 23, 0), now), 'Today');
  assert.equal(dayLabel(day(2026, 11, 22, 23), now), 'Yesterday');
  assert.equal(dayLabel(day(2026, 11, 22, 0), now), 'Yesterday');
  assert.equal(dayLabel(day(2026, 11, 21, 23), now), 'Nov 21');
});

test('dayLabel: "MMM D" this year, with the year otherwise', () => {
  const now = day(2026, 11, 23);
  assert.equal(dayLabel(day(2026, 9, 26), now), 'Sep 26');
  assert.equal(dayLabel(day(2026, 1, 1, 0), now), 'Jan 1');
  assert.equal(dayLabel(day(2025, 9, 26), now), 'Sep 26, 2025');
});

test('dayLabel: Yesterday across New Year, and a year change after it', () => {
  assert.equal(dayLabel(day(2025, 12, 31, 22), day(2026, 1, 1, 8)), 'Yesterday');
  assert.equal(dayLabel(day(2025, 12, 30), day(2026, 1, 1)), 'Dec 30, 2025');
});

test('dayLabel: across a daylight-saving change', () => {
  assert.equal(dayLabel(day(2026, 3, 7), day(2026, 3, 8)), 'Yesterday');
  assert.equal(dayLabel(day(2026, 10, 31), day(2026, 11, 1)), 'Yesterday');
});

test('dayLabel: a date after today shows as a date', () => {
  assert.equal(dayLabel(day(2026, 11, 24), day(2026, 11, 23)), 'Nov 24');
});

// ── Distance from speed (step 1.13) ─────────────────────────────────

test('distanceForSpeed: speed × time, rounded to 2 decimals', () => {
  assert.equal(distanceForSpeed(10, 30 * 60), 5);          // 10 km/h for 30 min
  assert.equal(distanceForSpeed(6.2, 20 * 60), 2.07);      // 2.0666… → 2.07
  assert.equal(distanceForSpeed(12, 25 * 60), 5);
  assert.equal(distanceForSpeed(0, 600), 0);               // standing still
});

test('distanceForSpeed: blank without a time or a speed', () => {
  assert.equal(distanceForSpeed(null, 600), null);
  assert.equal(distanceForSpeed(10, null), null);
  assert.equal(distanceForSpeed(10, 0), null);
  assert.equal(distanceForSpeed(-1, 600), null);
});
