// Split — the muscle map (SPEC §8; DESIGN §7.17): our figure, front and
// back, shaded by level with its legend, then the bars, a line per trained
// muscle. The relative map names the untrained muscles above its bars; the
// zone map has chips to show one zone's bars at a time, and an Untrained
// card. Plan's editors show the zones as a small strip that opens them in
// a sheet; Train shows the last workout's muscles the same way; Exercise settings shows one exercise's muscles on the
// small figure (phase 12). The counts, shares, levels, zones, order and legend come from
// js/muscles.js; this file only draws them.

import { sessionStats, setsLine } from '../history.js';
import { MUSCLES, muscleLabel, FORCE_LABELS } from '../library.js';
import { OVER_SETS, legendItems, zoneCounts, muscleVolume } from '../muscles.js';
import { supersetLabels } from '../plan.js';
import { sessionNewBests } from '../progress.js';
import { formatTime } from '../units.js';
import {
  h, svg, icon, card, chip, chipRow, emptyState, sectionLabel, openSheet, nextId, button, list,
} from './components.js';
import { newBestsSection } from './bests.js';

// ── The figure's shapes ─────────────────────────────────────────────

const VIEWS = Object.freeze([['front', 'Front'], ['back', 'Back']]);

let loading = null;
let body = null;

// data/body.js, loaded once. It's import()ed rather than imported at the
// top, so if it can't load, the rest of the app still works and the bars
// show without a figure. Never rejects; draw again once it settles.
export function loadBody() {
  loading ??= import('../../data/body.js')
    .then((module) => { body = module.BODY; })
    .catch((err) => { console.error(err); });
  return loading;
}

// ── The map ─────────────────────────────────────────────────────────

const ZONE_LABELS = Object.freeze({
  focus: 'Focus', grow: 'Grow', maintain: 'Maintain', untrained: 'Untrained',
});

// volume:      muscleVolume()'s result for the relative map, or
//              zoneVolume()'s for the zone map
// label:       the section label; it names the unit for every count
// smallFigure: the figure at --figure-w-sm (the summary)
// compact:     tighter lines and thinner bars (the summary)
// emptyTitle:  the empty state's title, for when nothing is trained. Its
//              line still names every muscle. Without a title, nothing
//              trained draws nothing (null).
// onZone:      (zone) → keep the zone just chosen (the zone map). The map
//              has already shown it, so there's nothing to draw again.
// trailing:    (labelId) → a control for the right of the label row, named
//              by the label (Stats' range). With it, the label row stays
//              above the empty state, so an empty range can be switched.
export function muscleMap(volume, {
  label = 'Sets per muscle', smallFigure = false, compact = false, emptyTitle, onZone, trailing,
} = {}) {
  const { trained, untrained } = volume;
  const names = untrainedNames(volume);
  const labelId = trailing && nextId('map-label');
  const labelRow = () => sectionLabel(label, trailing?.(labelId), { id: labelId });
  if (trained.length === 0) {
    const empty = emptyTitle ? emptyState({ title: emptyTitle, line: `Untrained · ${names}` }) : null;
    return empty && trailing ? h('section', { class: 'section' }, labelRow(), empty) : empty;
  }
  return h('section', { class: 'section' },
    labelRow(),
    h('div', { class: 'stack' },
      body && figureCard(volume, smallFigure),
      volume.zones
        ? zoneCards(volume, onZone)
        : card({ dense: true, className: compact ? 'muscle-bars muscle-bars--compact' : 'muscle-bars' },
          untrained.length > 0 && h('p', { class: 'muscle-bars__untrained' },
            h('span', { class: 'muscle-bars__lead' }, 'Untrained'),
            ` · ${names}`),
          h('ul', { class: 'muscle-bars__list', 'aria-label': 'Trained muscles' }, trained.map(muscleRow)))));
}

// "Abductors, forearms, lower back"
const untrainedNames = ({ untrained }) => muscleLabel(untrained.join(', '));

// ── The planning strip ──────────────────────────────────────────────

const PLANNED_LABEL = 'Planned sets per week';

// A routine's planned week in Plan's editors, or every active routine's on
// Train: the figure and how many muscles each zone has. The whole card is
// one button, which opens the zones in a sheet. Without data/body.js, the
// counts fill the card. null with no planned strength sets.
//   volume: zoneVolume()'s result for plannedWeeklySets() or
//           activePlannedWeeklySets()
export function planStrip(volume) {
  if (volume.trained.length === 0) return null;
  const zones = zoneCounts(volume);
  const levels = levelsOf(volume);
  return h('section', { class: 'section' },
    sectionLabel(PLANNED_LABEL),
    h('button', {
      type: 'button',
      class: 'card card--dense muscle-strip',
      'aria-label': stripLabel(zones),
      'data-focus-key': 'plan-strip',
      onClick: () => openZones(volume),
    },
    body && h('span', { class: 'muscle-figure muscle-figure--strip', 'aria-hidden': 'true' },
      VIEWS.map(([view]) => figureView(view, levels))),
    h('span', { class: 'muscle-strip__zones' }, zones.map(({ zone, level, count }) =>
      h('span', { class: 'muscle-strip__zone' },
        swatch(level),
        h('span', {}, ZONE_LABELS[zone]),
        h('span', { class: 'muscle-strip__count num' }, count)))),
    h('span', { class: 'row__chev' }, icon('chevron-right', 'md'))));
}

// "2 muscles in Focus, 5 in Grow, 4 in Maintain, 6 untrained. Show sets",
// from zoneCounts(): the first one says the numbers are muscles.
export function stripLabel(zones) {
  const parts = zones.map(({ zone, count }, i) => {
    if (zone === 'untrained') return `${count} untrained`;
    const muscles = count === 1 ? ' muscle' : ' muscles';
    return `${count}${i === 0 ? muscles : ''} in ${ZONE_LABELS[zone]}`;
  });
  return `${parts.join(', ')}. Show sets`;
}

// The sheet sits on the bottom edge, so a zone with fewer muscles would
// make it shorter and move the chips from under the thumb. An invisible
// copy with the longest zone open holds its height.
function openZones(volume) {
  const longest = volume.zones.reduce((a, b) => (b.muscles.length > a.muscles.length ? b : a));
  const cards = (open) => h('div', { class: 'stack' }, zoneCards({ ...volume, open }));
  const sizer = cards(longest.zone);
  sizer.classList.add('zone-sheet__sizer');
  sizer.setAttribute('aria-hidden', 'true');
  openSheet({
    title: PLANNED_LABEL,
    className: 'sheet--zones',
    content: [h('div', { class: 'zone-sheet' }, sizer, cards(volume.open))],
  });
}

// ── The last workout (Train) ────────────────────────────────────────

const LAST_LABEL = 'Last workout';

// How many of the most-worked muscles the card names.
const LAST_MUSCLES = 3;

// Train's last workout, for deciding what to train today: the figure
// shaded by its sets (relative levels, as in the session summary), its name
// and day, how many exercises pushed or pulled, and its most-worked
// muscles. Like the planning strip, the whole card is one button, which
// opens every muscle's sets in a sheet. The figure is a thumbnail beside
// three lines: the name, "Yesterday · 2 push · 1 pull", then the muscles'
// names (their sets are in the sheet). Without data/body.js the text fills
// the card. null with no last workout.
//   last: lastWorkout()'s result
//   name: the session's name (or the empty workout's)
//   day:  "Yesterday", from units.dayLabel
// For the sheet (phase 15):
//   sessions:   the logged sessions, for its new bests
//   units:      settings.units
//   exerciseOf: id → exercise, or undefined when it isn't known
export function lastWorkoutCard(last, { name, day, sessions = [], units = 'lb', exerciseOf = () => undefined }) {
  if (!last) return null;
  const volume = muscleVolume(last.sets);
  const top = volume.trained.slice(0, LAST_MUSCLES);
  const forces = forceText(last.forces);
  return h('section', { class: 'section' },
    sectionLabel(LAST_LABEL),
    h('button', {
      type: 'button',
      class: 'card card--dense muscle-strip last-workout',
      'aria-label': lastWorkoutLabel({ name, day, forces: last.forces, top }),
      'data-focus-key': 'last-workout',
      onClick: () => openLast(last, { volume, name, day, sessions, units, exerciseOf }),
    },
    body && h('span', { class: 'muscle-figure muscle-figure--thumb', 'aria-hidden': 'true' },
      VIEWS.map(([view]) => figureView(view, levelsOf(volume)))),
    h('span', { class: 'last-workout__text' },
      h('span', { class: 'last-workout__name' }, name),
      h('span', { class: 'last-workout__meta' }, day,
        forces && [' · ', h('span', { class: 'last-workout__forces' }, forces)]),
      top.length > 0 && h('span', { class: 'last-workout__muscles' },
        muscleList(top))),
    h('span', { class: 'row__chev' }, icon('chevron-right', 'md'))));
}

// "Middle back, shoulders, biceps": a phrase, so it wraps like one.
const muscleList = (top) => top
  .map(({ muscle }, i) => (i === 0 ? muscleLabel(muscle) : muscleLabel(muscle).toLowerCase()))
  .join(', ');

// ['2 push', '1 pull'], from lastWorkout()'s forces.
const forceParts = (forces) =>
  forces.map(({ force, count }) => `${count} ${FORCE_LABELS[force].toLowerCase()}`);

// "2 push · 1 pull", or '' when no exercise has a force.
const forceText = (forces) => forceParts(forces).join(' · ');

// "Upper A, yesterday. 2 push, 1 pull. Most sets: chest 8, triceps 5,
// shoulders 4. Show sets"
export function lastWorkoutLabel({ name, day, forces, top }) {
  const parts = [`${name}, ${day.toLowerCase()}`];
  if (forces.length > 0) parts.push(forceParts(forces).join(', '));
  if (top.length > 0) {
    parts.push(`Most sets: ${top.map(({ muscle, sets }) => `${muscle} ${sets}`).join(', ')}`);
  }
  return `${parts.join('. ')}. Show sets`;
}

// The last workout in a sheet (DESIGN §7.17 [15]): its duration, sets and
// exercises, any new bests it set, every muscle's sets (the summary's map),
// each exercise's done sets, then Open in History.
function openLast(last, { volume, name, day, sessions, units, exerciseOf }) {
  const { session } = last;
  const stats = sessionStats(session);
  const bests = sessionNewBests({ session, sessions, exerciseOf, units });
  const shown = session.entries
    .map((entry) => ({ entry, exercise: exerciseOf(entry.exerciseId) }))
    .map((row) => ({ ...row, line: setsLine(row.entry, row.exercise?.kind, units) }))
    .filter((row) => row.line !== null);
  // Badges over the exercises shown, so a superset whose partner was
  // skipped has none.
  const labels = supersetLabels(shown.map(({ entry }) => entry));

  const history = button({
    label: 'Open in History', variant: 'secondary', block: true, focusKey: 'last-open-history',
    onClick: () => sheet.close('history'),
  });
  history.append(icon('chevron-right', 'md'));

  let sheet;
  sheet = openSheet({
    title: name,
    className: 'sheet--last',
    content: [h('div', { class: 'last-sheet' },
      lastStats(stats),
      newBestsSection(bests, units),
      muscleMap(volume, {
        label: `Sets per muscle · ${day}`, smallFigure: true, compact: true, emptyTitle: 'No muscles counted',
      }),
      shown.length > 0 && h('section', { class: 'section' },
        sectionLabel('Exercises'),
        list(shown.map((row) => exerciseSetsRow({ ...row, label: labels.get(row.entry.id) })), { label: 'Exercises' })),
      history)],
    // After the sheet has gone, so the History detail isn't under it.
    onClose: (result) => {
      if (result === 'history') location.hash = `#/history/${encodeURIComponent(session.id)}`;
    },
  });
}

// The summary's hero card in three columns: Duration, Sets, Exercises. No
// "/16": the planned count isn't kept once a session is finished.
function lastStats({ seconds, sets, exercises }) {
  const stat = (label, value) => h('div', { class: 'summary__stat' },
    h('p', { class: 'label' }, label),
    h('p', { class: 'summary__num num' }, value));
  return card({ tag: 'section', className: 'summary' },
    h('div', { class: 'summary__stats summary__stats--three' },
      stat('Duration', formatTime(seconds)),
      stat('Sets', String(sets)),
      stat('Exercises', String(exercises))));
}

// A row that isn't a button: the A1/A2 badge, the name, and the done sets,
// wrapping between sets and never inside one. A screen reader gets the
// spoken line in place of the symbols.
function exerciseSetsRow({ entry, exercise, line, label }) {
  const name = exercise?.name ?? entry.exerciseId;
  return h('div', { class: 'row last-sets' },
    label && h('span', { class: 'badge num', 'aria-hidden': 'true' }, label),
    h('span', { class: 'row__text' },
      h('span', { class: 'row__title', 'aria-hidden': 'true' }, name),
      h('span', { class: 'visually-hidden' }, `${label ? `${label}, ` : ''}${name}: ${line.spoken}`),
      h('span', { class: 'row__sub last-sets__line', 'aria-hidden': 'true' }, line.chunks.map((c) => [
        c.sep,
        h('span', { class: 'last-sets__set' },
          h('span', { class: 'num' }, c.text),
          c.unit && h('span', { class: 'unit' }, c.unit)),
      ]))));
}

// ── One exercise (phase 12) ─────────────────────────────────────────

// Levels for one exercise's figure: primary muscles 3, secondary 1, the
// rest 0 (DESIGN §8 Plan [12]).
export const EXERCISE_LEVELS = Object.freeze({ primary: 3, secondary: 1, rest: 0 });

// The front and back at --figure-w-xs, as in the planning strip, shaded by
// what one exercise works. aria-hidden: the card's text names every muscle.
// null without data/body.js, so the text fills the card on its own.
//   details: library.exerciseDetails()'s { primary, secondary }
export function exerciseFigure({ primary = [], secondary = [] } = {}) {
  if (!body) return null;
  const levels = new Map(MUSCLES.map((m) => [m, EXERCISE_LEVELS.rest]));
  for (const m of secondary) levels.set(m, EXERCISE_LEVELS.secondary);
  for (const m of primary) levels.set(m, EXERCISE_LEVELS.primary);
  return h('span', { class: 'muscle-figure muscle-figure--strip', 'aria-hidden': 'true' },
    VIEWS.map(([view]) => figureView(view, levels)));
}

// A level's legend swatch, for the card's Primary and Secondary lines.
export const muscleSwatch = (level) => swatch(level);

// ── Zones ───────────────────────────────────────────────────────────

// A chip per zone with muscles, the open zone's bars, then the untrained
// muscles. Choosing a zone only swaps the bars, so the chips keep their
// focus and scroll.
function zoneCards(volume, onZone) {
  const { zones, open, trained, untrained } = volume;
  const filled = zones.filter((z) => z.muscles.length > 0);
  const bars = card({ dense: true, className: 'muscle-bars muscle-bars--zones' });
  const chips = filled.map(({ zone, muscles }) => {
    const count = muscles.length;
    return chip({
      label: ZONE_LABELS[zone],
      count,
      ariaLabel: `${ZONE_LABELS[zone]}, ${count} ${count === 1 ? 'muscle' : 'muscles'}`,
      focusKey: `zone-${zone}`,
      onClick: () => { show(zone); onZone?.(zone); },
    });
  });
  function show(zone) {
    filled.forEach((z, i) => chips[i].setAttribute('aria-pressed', String(z.zone === zone)));
    const { muscles } = filled.find((z) => z.zone === zone);
    bars.replaceChildren(h('ul', {
      class: 'muscle-bars__list', 'aria-label': `Muscles in ${ZONE_LABELS[zone]}`,
    }, sizerRow(trained), muscles.map(muscleRow)));
  }
  show(open);
  return [
    chipRow(chips, { label: 'Zone' }),
    bars,
    untrained.length > 0 && card({ dense: true, className: 'muscle-untrained' },
      sectionLabel(ZONE_LABELS.untrained, untrained.length),
      h('p', { class: 'muscle-untrained__names' }, untrainedNames(volume))),
  ];
}

// An invisible row with no height, holding every zone's names and counts.
// It keeps the columns the same width whichever zone is open, so a set is
// the same length of bar in all of them.
function sizerRow(trained) {
  const sizer = (cells) => h('span', { class: 'muscle-bars__sizer' }, cells);
  return h('li', { class: 'muscle-bars__row', 'aria-hidden': 'true' },
    sizer(trained.map(nameCell)), h('span'), sizer(trained.map(setsCell)));
}

// ── The figure and its legend ───────────────────────────────────────

// Sets --muscle-level, which the shapes, swatches and bars are filled with.
const levelClass = (level) => `muscle-level--${level}`;

const levelsOf = ({ muscles }) => new Map(muscles.map(({ muscle, level }) => [muscle, level]));

const swatch = (level) => h('span', { class: ['muscle-legend__swatch', levelClass(level)] });

// Both views are one image with one short label; the bars have the detail
// as text. Nothing here can be tapped.
function figureCard(volume, small) {
  const levels = levelsOf(volume);
  return card({ dense: true },
    h('div', {
      class: ['muscle-figure', small && 'muscle-figure--small'],
      role: 'img',
      'aria-label': 'Front and back of the body, shaded by sets',
    }, VIEWS.map(([view, name]) => h('div', { 'aria-hidden': 'true' },
      figureView(view, levels),
      h('p', { class: 'label muscle-figure__label' }, name)))),
    legend(volume.ranges));
}

// One view's shapes in drawing order, each half followed by its mirror.
function figureView(view, levels) {
  const width = Number(body.viewBox.split(' ')[2]);
  return svg('svg', { class: 'muscle-figure__svg', viewBox: body.viewBox, focusable: 'false' },
    ...body[view].flatMap(({ muscle, whole, d }) => {
      const shape = (transform) => svg('path', {
        class: muscle ? `muscle-figure__shape ${levelClass(levels.get(muscle))}` : 'muscle-figure__shape',
        'data-muscle': muscle,
        d,
        transform,
      });
      return whole ? [shape()] : [shape(), shape(`translate(${width} 0) scale(-1 1)`)];
    }));
}

// Each shade's range of sets, after its zone's name if it has one. Relative
// ranges are only drawn: they explain the shading, and the bars have every
// count. Screen readers get the zones' ranges, which nothing else gives.
function legend(ranges) {
  const items = legendItems(ranges);
  const named = items.some(({ zone }) => zone);
  return h('ul', {
    class: 'muscle-legend',
    'aria-hidden': named ? null : 'true',
    'aria-label': named ? 'Weekly sets in each zone' : null,
  }, items.map(({ zone, level, text }) => h('li', { class: 'muscle-legend__item' },
    swatch(level),
    zone && h('span', {}, ZONE_LABELS[zone]),
    h('span', { class: 'num' }, text))));
}

// ── The bars ────────────────────────────────────────────────────────

// Name, bar, sets. The bar is only drawn: the name and the count say it all.
function muscleRow(row) {
  return h('li', { class: 'muscle-bars__row' },
    nameCell(row),
    h('span', {
      class: ['muscle-bars__bar', levelClass(row.level)],
      style: `width: ${Math.round(row.share * 1000) / 10}%`,
      'aria-hidden': 'true',
    }),
    setsCell(row));
}

// "Middle back", or "Middle back over 20" (zones only).
function nameCell({ muscle, over }) {
  return h('span', { class: 'muscle-bars__name' },
    muscleLabel(muscle),
    over && h('span', { class: 'muscle-bars__over' }, ` over ${OVER_SETS}`));
}

function setsCell({ sets }) {
  return h('span', { class: 'muscle-bars__sets num' },
    String(sets),
    h('span', { class: 'visually-hidden' }, sets === 1 ? ' set' : ' sets'));
}
