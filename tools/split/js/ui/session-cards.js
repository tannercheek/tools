// Split — the session's exercise cards and set rows (DESIGN §7.12–7.13).
// Draws from the session and calls back. Every rule (which set is current,
// hit or missed, the hero's shape, superset letters) comes from the pure
// modules; this file only lays them out.
//
// Every value cell opens the Value sheet; cardio's pace or speed column is
// worked out, so it's read-only. The effort column shows on weighted,
// bodyweight and timed rows when the setting is on, or when the exercise
// has an effort target, in the target's scale (SPEC §3). An entry that
// doesn't track weight (entry.noWeight, phase 19) never shows one.

import { blocksOf, entryDone, targetShape, entryEffortScale, formatEffort } from '../session.js';
import { setResult, whyParts } from '../targets.js';
import { stagesText, SET_TYPE_NAMES, SET_TYPE_LETTERS } from '../set-types.js';
import { supersetLabels } from '../plan.js';
import {
  displayWeight, displayDistance, distanceUnit, formatWeight, formatTime, formatDistance,
  pace, speed, formatPace, formatSpeed, speedUnit,
} from '../units.js';
import { h, icon, button, iconButton, card, tag } from './components.js';
import { KIND_ICONS } from './library-sheet.js';

const UNIT_WORDS = Object.freeze({ lb: 'pounds', kg: 'kilograms', mi: 'miles', km: 'kilometres' });
const BLANK = '—';
const NO_EFFORT = '–';
const LONG_WEIGHT = 5;   // characters: "102.5" fits at the full size
const SCALE_WORDS = Object.freeze({ rir: 'RIR', rpe: 'RPE' });

// The cards for a session, one per exercise or superset, in workout order.
//   ctx.exerciseOf(id) → the exercise (name, kind, cardioShow)
//   ctx.units          → the display unit (settings.units)
//   ctx.effort         → the effort setting ('off' | 'rir' | 'rpe'); an
//                        exercise with an effort target uses its own scale
//   ctx.current        → nextSet(session): { entryId, setId } or null
//   ctx.currentEffort  → the effort the current row shows: its own, or the
//                        picker's pre-selection (DESIGN §7.13), or null
//   ctx.holdSetId      → the set a hold is running on (timers.workState),
//                        or null. Its box shows ■; other open timed sets
//                        show ▶ (DESIGN §7.13)
//   ctx.expanded       → entry ids opened again after collapsing
//   ctx.fresh          → entry ids that collapsed just now (they fade in)
//   ctx.logged         → a finished session (History, DESIGN §8): set rows
//                        in their logged states, never collapsed; no hero,
//                        why line, ⋯ or Add set / Add round. A skipped
//                        exercise shows its label and a Skipped tag.
//   ctx.on             → { value(entry, set), box(entry, set, state),
//                          where state is a row state, or 'hold' / 'holding'
//                          for an open timed set's ▶ / ■,
//                          more(entry), addSet(entry), addRound(entries),
//                          expand(entry) }
export function exerciseCards(session, ctx) {
  const labels = supersetLabels(session.entries);
  return blocksOf(session.entries).map((block) => (block.length === 1
    ? singleCard(block[0], ctx)
    : supersetCard(block, labels, ctx)));
}

// The state a set row shows (DESIGN §7.13).
export function rowState(set, kind, isCurrent) {
  if (set.skipped) return 'skipped';
  const result = setResult(set, kind);
  if (result) return result === 'missed' ? 'missed' : 'done';
  return isCurrent ? 'current' : 'upcoming';
}

// ── Cards ───────────────────────────────────────────────────────────

function holdsCurrent(entries, ctx) {
  return entries.some((e) => e.id === ctx.current?.entryId);
}

function singleCard(entry, ctx) {
  const name = ctx.exerciseOf(entry.exerciseId).name;
  const collapsed = isCollapsed(entry, ctx);
  return card({ dense: true, current: holdsCurrent([entry], ctx), tag: 'section', className: 'ex-card' },
    exerciseBlock(entry, ctx, { collapsed }),
    !collapsed && !ctx.logged && h('div', { class: 'ex-card__add' }, button({
      label: 'Add set', variant: 'quiet', icon: 'plus',
      ariaLabel: `Add set to ${name}`,
      onClick: () => ctx.on.addSet(entry),
      focusKey: `add-set-${entry.id}`,
    })));
}

// One card: "Superset" and the round count, each exercise in its own block
// with its A1/A2 badge, then Add round.
function supersetCard(entries, labels, ctx) {
  const rounds = Math.max(...entries.map((e) => e.sets.length));
  const letter = labels.get(entries[0].id).replace(/\d+$/, '');
  return card({ dense: true, current: holdsCurrent(entries, ctx), tag: 'section', className: 'ex-card ex-card--superset' },
    h('div', { class: 'ss-head' },
      tag({ text: 'Superset', small: true }),
      h('span', { class: 'ss-head__rounds num' }, `${rounds} ${rounds === 1 ? 'round' : 'rounds'}`)),
    entries.map((entry) => h('div', { class: 'ex-block' },
      exerciseBlock(entry, ctx, { badge: labels.get(entry.id), collapsed: isCollapsed(entry, ctx) }))),
    !ctx.logged && h('div', { class: 'ex-card__add' }, button({
      label: 'Add round', variant: 'quiet', icon: 'plus',
      ariaLabel: `Add round to superset ${letter}`,
      onClick: () => ctx.on.addRound(entries),
      focusKey: `add-round-${entries[0].id}`,
    })));
}

function isCollapsed(entry, ctx) {
  return !ctx.logged && entryDone(entry) && !ctx.expanded.has(entry.id);
}

// An exercise: its head (a tile, then the name over the hero), the why line
// and set rows. A collapsed one is only its head, with its sets as chips.
function exerciseBlock(entry, ctx, { badge, collapsed }) {
  const exercise = ctx.exerciseOf(entry.exerciseId);
  const { name, kind } = exercise;
  // "A1 Bench press · Done": the word goes with the tile's check, so the
  // state never rests on the colour.
  const nameLine = (state, word) => h('div', { class: 'ex-name' },
    badge && h('span', { class: 'badge num' }, badge),
    h('h2', { class: 'ex-name__text' }, name),
    word && [' · ', h('span', { class: `ex-name__state ex-name__state--${state}` }, word)]);
  const head = (state, iconName, text, action, classes = []) => h('div', { class: ['ex-head', ...classes] },
    exerciseTile(state, iconName),
    h('div', { class: 'ex-head__text' }, text),
    action);

  if (collapsed) {
    return head('done', 'check', [nameLine('done', 'Done'), collapsedRow(entry, exercise, ctx)],
      iconButton({
        icon: 'chevron-down', label: `Show sets for ${name}`, variant: 'filled', size: 'sm',
        onClick: () => ctx.on.expand(entry), focusKey: `expand-${entry.id}`,
      }),
      ['ex-collapsed', ctx.fresh.has(entry.id) && 'is-new']);
  }

  // History: an exercise saved with no done sets (SPEC §4).
  if (entry.skipped) return head('skipped', 'skip-forward', nameLine('skipped', 'Skipped'));

  if (ctx.logged) {
    return [head('done', 'check', nameLine()), entry.sets.length > 0 && setTable(entry, exercise, ctx)];
  }

  const state = entryDone(entry) ? 'done' : holdsCurrent([entry], ctx) ? 'current' : 'next';
  return [
    head(state, state === 'done' ? 'check' : KIND_ICONS[kind], [nameLine(), hero(entry, exercise, ctx.units)],
      h('div', { class: 'ex-head__more' }, iconButton({
        icon: 'ellipsis', label: `More for ${name}`, size: 'sm',
        onClick: () => ctx.on.more(entry), focusKey: `more-${entry.id}`,
      }))),
    entry.why && whyLine(entry.why),
    entry.sets.length > 0 && setTable(entry, exercise, ctx),
  ];
}

// The square before an exercise: a green check when it's done, the accent
// with its kind's icon for the one being done now, gray for the rest.
function exerciseTile(state, iconName) {
  return h('span', { class: ['ex-tile', `ex-tile--${state}`], 'aria-hidden': 'true' }, icon(iconName));
}

// ── Hero and why line ───────────────────────────────────────────────

// The number to act on, then the set structure (DESIGN §7.12):
//   weighted 95 lb  3 × 5 · bodyweight 8 reps  3 sets · BW
//   timed 0:45  3 sets · cardio 20:00  5 km (pace) or 12.0 km/h (speed)
//   effort target  RPE 8  3 sets, or 3 × 15–20 with a rep range: the
//   scale's name comes first, and weight and reps stay in the rows as
//   values, never targets
function hero(entry, exercise, units) {
  const shape = targetShape(entry);
  const setsText = `${shape.sets} ${shape.sets === 1 ? 'set' : 'sets'}`;
  if (shape.effort) {
    const { repRange } = shape;
    const aim = repRange && (repRange.min === repRange.max ? repRange.min : `${repRange.min}–${repRange.max}`);
    return h('p', { class: 'ex-hero' },
      h('span', { class: 'ex-hero__value' },
        h('span', { class: 'unit unit--first ex-hero__unit' }, SCALE_WORDS[shape.effort.scale]),
        h('span', { class: 'ex-hero__num num' }, formatEffort(shape.effort))),
      h('span', { class: 'ex-hero__after num' }, aim ? `${shape.sets} × ${aim}` : setsText));
  }
  // Targets are snapshots in the unit the sets started in.
  const targetUnit = entry.sets[0]?.unit ?? units;
  const weight = displayWeight(shape.weight, targetUnit, units);
  const reps = shape.reps;
  const sameReps = reps.length > 0 && reps.every((r) => r === reps[0]) && reps[0] !== null;
  let num;
  let unit;
  let after;
  if (exercise.kind === 'weighted') {
    num = weight === null ? BLANK : formatWeight(weight, units);
    unit = units;
    if (sameReps) after = `${shape.sets} × ${reps[0]}`;
    else if (reps.some((r) => r !== null)) after = reps.map((r) => r ?? BLANK).join('/');
    else after = setsText;
  } else if (exercise.kind === 'bodyweight') {
    num = reps[0] === null || reps[0] === undefined ? BLANK : String(reps[0]);
    unit = 'reps';
    after = `${setsText} · ${weight ? `+${formatWeight(weight, units)} ${units}` : 'BW'}`;
  } else if (exercise.kind === 'timed') {
    num = shape.seconds === null ? BLANK : formatTime(shape.seconds);
    after = weight ? `${setsText} · +${formatWeight(weight, units)} ${units}` : setsText;
  } else {
    num = shape.seconds === null ? BLANK : formatTime(shape.seconds);
    after = cardioAfter(shape, exercise, targetUnit, units) ?? setsText;
  }
  return h('p', { class: 'ex-hero' },
    h('span', { class: 'ex-hero__value' },
      h('span', { class: 'ex-hero__num num' }, num),
      unit && h('span', { class: 'unit ex-hero__unit' }, unit)),
    h('span', { class: 'ex-hero__after num' }, after));
}

// Cardio's target after the time: the distance, or for a speed exercise
// the speed it works out to. null with no target distance.
function cardioAfter(shape, exercise, targetUnit, units) {
  const dUnit = distanceUnit(units);
  const dist = displayDistance(shape.distance, distanceUnit(targetUnit), dUnit);
  if (dist === null) return null;
  const rate = exercise.cardioShow === 'speed' ? speed(shape.seconds, dist) : null;
  return rate === null ? `${formatDistance(dist)} ${dUnit}` : `${formatSpeed(rate)} ${speedUnit(dUnit)}`;
}

// The why line: a leading change in mono and its own colour (DESIGN §12.2).
function whyLine(why) {
  const { delta, tone, rest } = whyParts(why);
  return h('p', { class: 'why' },
    delta && h('span', { class: `why__delta why__delta--${tone} num` }, delta),
    rest);
}

// ── Set rows ────────────────────────────────────────────────────────

// The value columns for a kind (DESIGN §7.13, SPEC §3), before the ✓.
// Effort comes last when the exercise has a scale (entryEffortScale),
// never on cardio.
function columnsFor(exercise, entry, scale) {
  const effort = scale ? ['effort'] : [];
  switch (exercise.kind) {
    case 'bodyweight': return ['reps', 'weight', ...effort];
    case 'timed': return [...(entry.sets.some((s) => s.weight) ? ['weight'] : []), 'seconds', ...effort];
    case 'cardio': return ['seconds', 'distance', 'rate'];
    default: return [...(entry.noWeight ? [] : ['weight']), 'reps', ...effort];
  }
}

// The column a hit is judged on, which shows "4/5" when missed.
function judgedColumn(kind, set) {
  if (kind === 'timed') return 'seconds';
  if (kind === 'cardio') return set.target?.distance === null || set.target?.distance === undefined ? 'seconds' : 'distance';
  return 'reps';
}

function headerText(col, exercise, { units }, scale) {
  switch (col) {
    case 'weight': return exercise.kind === 'weighted' ? units : `+${units}`;
    case 'reps': return 'Reps';
    case 'seconds': return 'Time';
    case 'distance': return distanceUnit(units);
    case 'rate': return exercise.cardioShow === 'pace' ? 'Pace' : 'Speed';
    case 'effort': return SCALE_WORDS[scale];
    default: return '';
  }
}

function setTable(entry, exercise, ctx) {
  const scale = entryEffortScale(ctx.effort, exercise.kind, entry);
  const cols = columnsFor(exercise, entry, scale);
  const plain = ['timed', 'weighted'].includes(exercise.kind) && !cols.includes('weight');
  return h('div', {
    class: ['sets', `sets--${exercise.kind}`, plain && 'sets--plain', cols.includes('effort') && 'sets--effort'],
  },
    h('div', { class: 'set-row set-row--head', 'aria-hidden': 'true' },
      h('span', {}, 'Set'),
      cols.map((col) => h('span', {}, headerText(col, exercise, ctx, scale))),
      h('span', {})),
    entry.sets.map((set, i) => setRow(entry, set, i + 1, { exercise, cols, scale, ctx })));
}

// A value with its state's marks: a miss as "4/5", an AMRAP set not yet
// logged as "5+" (DESIGN §7.13).
function markedValue(v, missed) {
  if (missed) return [h('span', { class: 'set-cell__missed' }, v.text), h('span', { class: 'set-cell__of' }, `/${v.target}`)];
  if (v.amrap) return [v.text, h('span', { class: 'set-cell__plus' }, '+')];
  return v.text;
}

function setRow(entry, set, number, { exercise, cols, scale, ctx }) {
  const { kind } = exercise;
  const isCurrent = ctx.current?.setId === set.id;
  const state = rowState(set, kind, isCurrent);
  // Only the current row shows a pre-selected effort; others show their own.
  const shownEffort = isCurrent ? ctx.currentEffort : set.effort;
  const values = cellValues(set, exercise, ctx.units, { effort: shownEffort, scale });
  const judged = judgedColumn(kind, set);
  // A drop set or myo-reps reads as its type (DESIGN §7.13 [12]): a type
  // line where the value cells were, and its stages listed under it.
  const typed = set.type ? stagesText(set, kind, ctx.units, { noWeight: entry.noWeight }) : null;
  const describe = rowDescription(number, state, set, exercise, values, typed, entry);

  const shownCols = typed ? cols.filter((col) => col === 'effort') : cols;
  const cells = shownCols.map((col) => {
    const missed = state === 'missed' && col === judged;
    const v = values[col];
    let content = markedValue(v, missed);
    // A set logged on the other scale keeps it, with the scale's name under it.
    if (content === v.text && v.otherScale) content = [v.text, h('span', { class: 'set-cell__scale' }, v.otherScale)];
    const cls = [
      'set-cell', 'num', v.blank && 'set-cell--blank', col === 'rate' && 'set-cell--derived',
    ];
    if (col === 'rate') return h('span', { class: cls }, content);
    return h('button', {
      type: 'button',
      class: cls,
      'aria-label': `Set ${number} ${col === 'weight' && kind !== 'weighted' ? 'added weight' : col}, ${v.spoken}. Edit`,
      'data-focus-key': `cell-${set.id}-${col}`,
      onClick: () => ctx.on.value(entry, set),
    }, content);
  });

  const logged = state === 'done' || state === 'missed';
  const skipped = state === 'skipped';
  // An open timed set's box starts a hold (▶), or stops the one running on
  // it (■) (DESIGN §7.13, §7.14).
  const holds = kind === 'timed' && !logged && !skipped && !ctx.logged;
  const holding = holds && ctx.holdSetId === set.id;
  let action = logged ? 'Options' : skipped ? 'Unskip' : 'Log';
  if (holds) action = holding ? 'Stop hold' : 'Start hold';
  // "101.25" is too wide for its column at the current row's size.
  const long = cols.includes('weight') && values.weight.text.length > LONG_WEIGHT;
  return h('div', {
    class: ['set-row', `set-row--${state}`, typed && 'set-row--typed', long && 'set-row--long'], 'data-set-id': set.id,
  },
    h('span', { class: 'set-row__n num' }, String(number)),
    typed && h('button', {
      type: 'button',
      class: 'set-type',
      'aria-label': `Set ${number}, ${SET_TYPE_NAMES[set.type].toLowerCase()}. Edit`,
      'data-focus-key': `type-${set.id}`,
      onClick: () => ctx.on.value(entry, set),
    }, SET_TYPE_NAMES[set.type]),
    cells,
    h('button', {
      type: 'button',
      class: 'set-box',
      'aria-label': `${describe}. ${action}`,
      'data-focus-key': `box-${set.id}`,
      onClick: () => ctx.on.box(entry, set, holds ? (holding ? 'holding' : 'hold') : state),
    }, h('span', { class: ['check-box', `check-box--${state}`, holds && 'check-box--hold'] },
      state === 'done' && icon('check', 'sm'),
      state === 'missed' && icon('x', 'sm'),
      skipped && icon('skip-forward', 'sm'),
      holds && icon(holding ? 'square' : 'play', 'xs'))),
    typed && stageList(entry, set, typed, { missed: state === 'missed', reps: values.reps, ctx }));
}

// Every stage of a typed set, the main set first, as one button that opens
// the Value sheet (DESIGN §7.13 [12]). Only the main set is judged, so a
// miss (4/5) or AMRAP (5+) shows on the first stage alone. It wraps
// between stages, never inside one: the space before each "·" doesn't
// break.
function stageList(entry, set, typed, { missed, reps, ctx }) {
  const first = [typed.main.load !== null && `${typed.main.load} × `, markedValue({ ...reps, text: typed.main.reps }, missed)];
  return h('button', {
    type: 'button',
    class: ['set-stages', 'num', ctx.logged && 'set-stages--calm'],
    'aria-label': `${typed.spoken}. Edit`,
    'data-focus-key': `stages-${set.id}`,
    onClick: () => ctx.on.value(entry, set),
  }, [first, ...typed.stages.slice(1)].map((stage, i) => [
    i > 0 && '\u00a0· ',
    h('span', { class: 'set-stages__stage' }, stage),
  ]));
}

// Each column's text, its spoken form, and its target (for "4/5").
//   effort: the effort to show (the set's own, or a pre-selection)
//   scale:  the column's scale (entryEffortScale)
function cellValues(set, exercise, units, { effort = set.effort, scale = null } = {}) {
  const weight = displayWeight(set.weight, set.unit ?? units, units);
  const noWeight = weight === null || (exercise.kind !== 'weighted' && weight === 0);
  const setDist = set.unit ? distanceUnit(set.unit) : distanceUnit(units);
  const dist = displayDistance(set.distance, setDist, distanceUnit(units));
  const rate = exercise.cardioShow === 'pace' ? pace(set.seconds, dist) : speed(set.seconds, dist);
  const rateText = exercise.cardioShow === 'pace' ? formatPace(rate) : formatSpeed(rate);
  const t = set.target ?? {};
  const amrap = Boolean(t.amrap) && !set.done;
  return {
    weight: {
      text: noWeight ? BLANK : formatWeight(weight, units),
      blank: noWeight,
      spoken: noWeight ? 'none' : `${formatWeight(weight, units)} ${UNIT_WORDS[units]}`,
    },
    reps: {
      text: set.reps ?? BLANK,
      blank: set.reps === null,
      // Logging records the actual reps, so a done set shows them plainly.
      amrap: amrap && set.reps !== null,
      spoken: amrap && set.reps !== null ? `${set.reps} or more reps` : `${set.reps ?? 'no'} reps`,
      target: `${t.reps ?? ''}${t.amrap ? '+' : ''}`,
    },
    seconds: {
      text: formatTime(set.seconds) || BLANK, blank: set.seconds === null, spoken: formatTime(set.seconds) || 'no time', target: formatTime(t.seconds),
    },
    distance: {
      text: dist === null ? BLANK : formatDistance(dist), blank: dist === null,
      spoken: dist === null ? 'no distance' : `${formatDistance(dist)} ${UNIT_WORDS[distanceUnit(units)]}`,
      target: formatDistance(t.distance),
    },
    rate: { text: rateText || BLANK, blank: !rateText, spoken: rateText },
    effort: {
      text: formatEffort(effort) || NO_EFFORT,
      blank: !effort,
      otherScale: effort && effort.scale !== scale ? SCALE_WORDS[effort.scale] : null,
      spoken: effort ? `${SCALE_WORDS[effort.scale]} ${formatEffort(effort).replace('+', ' or more')}` : 'none',
    },
  };
}

// "Set 4, current, drop set, 3 stages, 95 pounds, 5 reps" (DESIGN §7.13):
// the main set's values. The stage list reads out every stage.
function rowDescription(number, state, set, exercise, v, typed, entry) {
  const parts = [`Set ${number}`, state];
  if (typed) parts.push(SET_TYPE_NAMES[set.type].toLowerCase(), `${typed.stages.length} stages`);
  const { kind } = exercise;
  if (kind === 'weighted' && !entry.noWeight) parts.push(v.weight.blank ? 'no weight' : v.weight.spoken);
  if (kind === 'weighted' || kind === 'bodyweight') {
    parts.push(state === 'missed' ? `${set.reps ?? 0} of ${set.target?.reps} reps` : v.reps.spoken);
  }
  if (kind === 'bodyweight' && !v.weight.blank) parts.push(`plus ${v.weight.spoken}`);
  if (kind === 'timed') {
    if (!v.weight.blank) parts.push(`plus ${v.weight.spoken}`);
    parts.push(v.seconds.spoken);
  }
  if (kind === 'cardio') parts.push(v.seconds.spoken, v.distance.spoken);
  if (!v.effort.blank) parts.push(v.effort.spoken);
  return parts.join(', ');
}

// ── Collapsed exercise ──────────────────────────────────────────────

// The weight (if it's tracked), then a chip per set (done, missed with ↓, or skipped).
function collapsedRow(entry, exercise, ctx) {
  const { kind } = exercise;
  const first = entry.sets[0];
  const weight = first && kind !== 'cardio' && !entry.noWeight ? displayWeight(first.weight, first.unit ?? ctx.units, ctx.units) : null;
  const showWeight = weight !== null && (kind === 'weighted' || weight > 0);
  return h('div', { class: 'ex-sets' },
    showWeight && h('span', { class: 'ex-sets__weight' },
      h('span', { class: 'num' }, `${kind === 'weighted' ? '' : '+'}${formatWeight(weight, ctx.units)}`),
      h('span', { class: 'unit' }, ctx.units)),
    h('ul', { class: 'set-chips', 'aria-label': 'Sets' }, entry.sets.map((set, i) => {
      if (set.skipped) {
        return h('li', { class: 'set-chip set-chip--skipped', 'aria-label': `Set ${i + 1}, skipped` },
          icon('skip-forward', 'xs'));
      }
      const missed = setResult(set, kind) === 'missed';
      const v = cellValues(set, exercise, ctx.units)[judgedColumn(kind, set)];
      // A drop set or myo-reps adds D or M before its value (DESIGN §7.13).
      const type = set.type ? `${SET_TYPE_NAMES[set.type].toLowerCase()}, ` : '';
      return h('li', {
        class: ['set-chip', 'num', missed ? 'set-chip--missed' : 'set-chip--done'],
        'aria-label': `Set ${i + 1}, ${type}${v.spoken}, ${missed ? 'missed' : 'done'}`,
      }, set.type && h('span', { class: 'set-chip__type' }, SET_TYPE_LETTERS[set.type]), v.text, missed && icon('arrow-down', 'xs'));
    })));
}
