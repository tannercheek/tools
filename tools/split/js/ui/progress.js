// Split — the Stats tab, #/progress and #/progress/<exerciseId> (SPEC §3
// Stats, §6, §8; DESIGN §7.15–7.17, §8 Stats): Muscles (the muscle map for
// a range), Lifts (a lift card per weighted exercise, with chips to filter
// them by muscle) or Cardio (js/ui/cardio.js), and a lift's detail with
// its e1RM and source set, the curve, the rep-max table and the
// calculator. Every number comes from js/e1rm.js, js/progress.js and
// js/muscles.js; this file only draws them.

import { exerciseIndex, muscleLabel } from '../library.js';
import { sessionBests, bestOf, sourceLine, repMaxTable, calculate } from '../e1rm.js';
import {
  liftCards, filterLifts, formatE1rm, chartGeometry, chartLabel, gridLabel, BAR_COUNT,
} from '../progress.js';
import { weeklySets, zoneVolume } from '../muscles.js';
import { localDate } from '../retention.js';
import { WEIGHT_STEP, dayLabel, formatWeight } from '../units.js';
import {
  h, icon, card, tag, chip, chipRow, sectionLabel, emptyState, screenHeader, segmented, stepper, QUICK_STEPS,
} from './components.js';
import { cardioOverview, cardioDetailView } from './cardio.js';
import { lineChart, rangedChart } from './chart.js';
import { builtInNow } from './library-sheet.js';
import { muscleMap } from './muscles.js';

const nowIso = () => new Date().toISOString();

// The calculator's limits: reps go past 12 so "Too many reps to estimate."
// can show (SPEC §6).
const CALC_LIMITS = Object.freeze({ weight: { min: 0, max: 2000 }, reps: { min: 1, max: 100 } });

// The calculator's values, so a re-render (a sync status change) doesn't
// put them back to the best set. Reset when another exercise opens.
let calc = { exerciseId: null, weight: null, reps: null };

const SHOW_OPTIONS = Object.freeze([
  { value: 'muscles', label: 'Muscles' },
  { value: 'lifts', label: 'Lifts' },
  { value: 'cardio', label: 'Cardio' },
]);

// The muscle map's one label for every range (§7.17 [11]). It names the
// range control too, so each segment's name adds what its range means.
export const RANGE_LABEL = 'Sets per week';

// The muscle ranges (muscles.js), each with its segment's accessible name
// (it starts with the label, for voice control) and its empty state's
// title (§7.18).
export const RANGE_OPTIONS = Object.freeze([
  { value: 'week', label: 'Week', name: 'Week, last 7 days', empty: 'No strength sets this week' },
  { value: 'month', label: 'Month', name: 'Month, 30-day average', empty: 'No strength sets this month' },
  { value: 'all', label: 'All', name: 'All, all-time average', empty: 'No strength sets yet' },
]);

// What Stats is showing (zone: the zone chip last tapped, null for none;
// muscle: the lift filter, null for All), and how far the filter's chips
// are scrolled. Kept until the app reloads; never saved. The curves'
// range is kept in chart.js, shared with the cardio detail.
const chosen = { show: 'muscles', range: 'week', zone: null, muscle: null };
let chipScroll = 0;

// { header, content } for #/progress or an exercise's detail; { redirect }
// for an exercise with nothing to show (a stale link, or its history gone).
// rerender() draws the screen again, for choices that aren't in the store.
export function progressView(route, store, { rerender } = {}) {
  const [exerciseId, extra] = route.params;
  if (extra !== undefined) return { redirect: '#/progress' };
  const header = exerciseId === undefined
    ? screenHeader({ title: 'Stats' })
    : screenHeader({ title: 'Lift', back: '#/progress' });

  // Names and kinds come from the library; app.js re-renders when it lands.
  const builtIn = builtInNow();
  if (!store || !builtIn) return { header, content: null };
  const known = exerciseIndex(builtIn, store.state.config.customExercises);
  const units = store.state.config.settings.units;
  const sessions = store.sessions();

  if (exerciseId === undefined) {
    const exerciseOf = (id) => known.get(id);
    return { header, content: overview({ exerciseOf, units, sessions, rerender }) };
  }
  const exercise = known.get(exerciseId);
  if (exercise?.kind === 'cardio') return cardioDetailView({ exercise, units, sessions, now: nowIso(), rerender });
  if (exercise?.kind !== 'weighted') return { redirect: '#/progress' };
  return liftDetail({ exercise, units, sessions, rerender });
}

// ── Muscles / Lifts / Cardio (§8) ───────────────────────────────────

// Muscles / Lifts / Cardio stays whatever there is to show, so Muscles
// works with only cardio or bodyweight logged, and Cardio has its own
// empty state. The range sits in the map's label row;
// the lift filter sits with the cards it narrows.
function overview({ exerciseOf, units, sessions, rerender }) {
  const show = segmented({
    label: 'Show',
    options: SHOW_OPTIONS,
    value: chosen.show,
    visibleLabel: false,
    slides: true,
    focusKey: 'progress-show',
    onChange: (value) => { chosen.show = value; rerender(); },
  });
  if (chosen.show === 'muscles') {
    return h('div', { class: 'progress-overview' },
      show,
      muscleView({ exerciseOf, sessions, rerender }));
  }
  if (chosen.show === 'cardio') {
    return h('div', { class: 'progress-overview' },
      show,
      cardioOverview({ exerciseOf, units, sessions, now: nowIso() }));
  }
  const lifts = filterLifts(liftCards({ sessions, exerciseOf, units }), chosen.muscle);
  if (lifts.muscle !== chosen.muscle) {
    // The chosen muscle has no cards left: back to All, the first chip.
    chosen.muscle = lifts.muscle;
    chipScroll = 0;
  }
  return h('div', { class: 'progress-overview' },
    show,
    h('div', { class: 'stack' },
      lifts.showChips && liftFilter(lifts, rerender),
      liftList(lifts.cards, units)));
}

// Weekly sets by zone. A range where the chosen zone is empty opens on its
// highest zone instead; the choice still holds for the other ranges. The
// range control sits at the right of the map's label, which names it, and
// stays above an empty range so it can be switched out of.
function muscleView({ exerciseOf, sessions, rerender }) {
  const { empty } = RANGE_OPTIONS.find((o) => o.value === chosen.range);
  const counts = weeklySets(sessions, chosen.range, localDate(nowIso()), exerciseOf);
  return muscleMap(zoneVolume(counts, chosen.zone), {
    label: RANGE_LABEL,
    emptyTitle: empty,
    onZone: (zone) => { chosen.zone = zone; },
    trailing: (labelId) => segmented({
      options: RANGE_OPTIONS,
      value: chosen.range,
      slides: true,
      size: 'sm',
      labelledBy: labelId,
      focusKey: 'progress-range',
      onChange: (value) => { chosen.range = value; rerender(); },
    }),
  });
}

// ── Lift cards (§7.15) ──────────────────────────────────────────────

// "All 12", then each muscle with cards. Tapping the chosen muscle again
// goes back to All, as in the Library. Every choice draws the screen again:
// app.js puts focus back on the chip, and the row goes back to where it was
// scrolled to, so the chosen chip stays in view.
function liftFilter({ muscle, all, muscles }, rerender) {
  const choose = (next) => { chosen.muscle = next; rerender(); };
  const row = chipRow([
    chip({
      label: 'All', count: all, selected: muscle === null, focusKey: 'lift-muscle-all',
      onClick: () => choose(null),
    }),
    ...muscles.map((o) => chip({
      label: muscleLabel(o.id),
      count: o.count,
      selected: o.selected,
      focusKey: `lift-muscle-${o.id}`,
      onClick: () => choose(o.selected ? null : o.id),
    })),
  ], { label: 'Muscle' });
  // A replaced row can still get a scroll event, and reads as 0 by then.
  row.addEventListener('scroll', () => { if (row.isConnected) chipScroll = row.scrollLeft; }, { passive: true });
  // Once app.js has put the screen in, and before it's painted.
  const left = chipScroll;
  if (left > 0) requestAnimationFrame(() => { row.scrollLeft = left; });
  return row;
}

function liftList(cards, units) {
  if (cards.length === 0) {
    return emptyState({ title: 'No lifts yet', line: 'Log a weighted set to see it here.' });
  }
  const now = nowIso();
  return h('ul', { class: 'lift-list', 'aria-label': 'Lifts' },
    cards.map((c) => h('li', {}, liftCard(c, units, now))));
}

// Name (and PR), the e1RM, the last sessions' bars, then either the change
// with the date ("↑ 10 · Today") or the date of the best.
function liftCard({ exercise, best, latest, pr, change, bars }, units, now) {
  const foot = change !== null
    ? h('p', { class: 'lift-card__foot lift-card__foot--up' },
      icon('arrow-up', 'xs'),
      h('span', { class: 'visually-hidden' }, 'Up '),
      h('span', { class: 'num' }, String(change)),
      ` · ${dayLabel(latest.date, now)}`)
    : h('p', { class: 'lift-card__foot' }, dayLabel(best.date, now));
  return h('a', {
    class: 'card lift-card',
    href: `#/progress/${encodeURIComponent(exercise.id)}`,
    'data-focus-key': `lift-${exercise.id}`,
  },
  h('div', { class: 'lift-card__head' },
    h('h2', { class: 'lift-card__name' }, exercise.name),
    pr && tag({ text: 'PR', tone: 'pr', small: true })),
  hero(best.e1rm, units, 'lift-card__hero'),
  // Always BAR_COUNT slots, so bars keep one width and the newest sits at
  // the right; slots before the first session stay empty.
  h('div', { class: 'bars', 'aria-hidden': 'true' },
    Array.from({ length: BAR_COUNT - bars.length }, () => h('span', { class: 'bar bar--empty' })),
    bars.map((b) => h('span', {
      class: ['bar', b.latest && 'bar--latest'],
      style: `height: ${Math.round(b.height * 1000) / 10}%`,
    }))),
  foot);
}

// An e1RM with its unit beside it.
function hero(e1rm, units, className) {
  return h('p', { class: ['e1rm-hero', className] },
    h('span', { class: 'num' }, formatE1rm(e1rm)),
    h('span', { class: 'unit' }, units));
}

// ── Exercise detail (§8) ────────────────────────────────────────────

function liftDetail({ exercise, units, sessions, rerender }) {
  const points = sessionBests({ sessions, exercise, units });
  if (points.length === 0) return { redirect: '#/progress' };
  const best = bestOf(points);
  const now = nowIso();
  const header = screenHeader({ title: exercise.name, back: '#/progress' });
  const content = h('div', { class: 'lift-detail' },
    card({ tag: 'section', className: 'lift-detail__hero' },
      h('p', { class: 'label' }, 'e1RM'),
      hero(best.e1rm, units),
      h('p', { class: 'lift-detail__source' }, sourceLine(best, units, now))),
    rangedChart({
      points,
      now,
      rerender,
      draw: (shown) => lineChart({
        points: shown,
        ariaLabel: chartLabel(shown, units),
        now,
        geometry: (box) => chartGeometry(shown, { ...box, units }),
        gridText: (value) => gridLabel(value, units),
        scrubText: (p) => [formatE1rm(p.e1rm), ` ${units} · ${dayLabel(p.date, now)}`],
      }),
    }),
    h('section', { class: 'section' },
      sectionLabel('Rep maxes'),
      repMaxes(best, units)),
    h('section', { class: 'section' },
      sectionLabel('Calculator'),
      calculator(exercise, best, units)));
  return { header, content };
}

// ── Rep-max table (§7.16) ───────────────────────────────────────────

// Rows 1–12: reps · weight · share of the e1RM. The row with the best
// set's reps is marked.
function repMaxes(best, units) {
  const rows = repMaxTable(best.e1rm, units);
  return h('div', { class: 'repmax' },
    h('table', { class: 'repmax__table' },
      h('caption', { class: 'visually-hidden' }, `Rep maxes from an estimated 1RM of ${formatE1rm(best.e1rm)} ${units}`),
      h('tbody', {}, rows.map((r) => h('tr', { class: r.reps === best.reps ? 'repmax__row--source' : null },
        h('th', { scope: 'row', class: 'repmax__reps' },
          h('span', { class: 'num' }, String(r.reps)),
          h('span', { class: 'unit' }, r.reps === 1 ? 'rep' : 'reps')),
        h('td', { class: 'repmax__weight' },
          h('span', { class: 'num' }, formatWeight(r.weight, units)),
          h('span', { class: 'unit' }, units)),
        h('td', { class: 'repmax__pct num' }, `${r.percent}%`))))));
}

// ── Calculator (§7.16) ──────────────────────────────────────────────

// Whole numbers for reps: "8" → 8; blank or anything else → null.
function whole(text) {
  const t = String(text ?? '').trim();
  const n = Number(t);
  return t !== '' && Number.isFinite(n) ? Math.round(n) : null;
}

// Weight and reps steppers, starting from the best set, and the e1RM
// they give (or "Too many reps to estimate.").
function calculator(exercise, best, units) {
  if (calc.exerciseId !== exercise.id || calc.units !== units) {
    calc = { exerciseId: exercise.id, units, weight: best.weight, reps: best.reps };
  }
  const result = h('div', { class: 'calc__result', 'aria-live': 'polite' });
  const show = () => {
    const { e1rm, message } = calculate(calc.weight, calc.reps);
    if (message) result.replaceChildren(h('span', { class: 'calc__message' }, message));
    else if (e1rm === null) result.replaceChildren(h('span', { class: 'num e1rm-hero' }, '—'));
    else result.replaceChildren(hero(e1rm, units));
  };
  show();
  return card({ className: 'calc' },
    stepper({
      label: 'Weight', name: 'weight', unit: units, step: WEIGHT_STEP[units], ...CALC_LIMITS.weight,
      value: calc.weight, quick: QUICK_STEPS[units],
      onChange: (v) => { calc.weight = v; show(); },
    }),
    stepper({
      label: 'Reps', name: 'reps', ...CALC_LIMITS.reps, value: calc.reps,
      inputmode: 'numeric', parse: whole,
      onChange: (v) => { calc.reps = v; show(); },
    }),
    h('div', { class: 'calc__out' },
      h('p', { class: 'label' }, 'e1RM'),
      result));
}
