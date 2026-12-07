// Split — Stats → Cardio and a cardio exercise's detail (SPEC §3 Stats,
// Cardio; DESIGN §7.15–7.16, §7.18, §8 Stats, phase 11): the All cardio
// card and a card per activity under "This week", then at
// #/progress/<id> the latest pace or speed, its curve (with the range
// control, phase 14), weekly distance
// and bests. Every number comes from js/cardio.js; this file only draws.

import {
  cardioWeeks, cardioCards, cardioDetail, rateText, rateUnit, rateGeometry, rateChartLabel, weekBars, barAxis,
  weekLabel, rateSourceLine,
} from '../cardio.js';
import { localDate } from '../retention.js';
import { dayLabel, formatDistance, formatTime } from '../units.js';
import { h, card, list, listRow, sectionLabel, emptyState, screenHeader } from './components.js';
import { lineChart, rangedChart } from './chart.js';

// ── Stats → Cardio ──────────────────────────────────────────────────

// "This week", All cardio, then a card per activity, most recently done
// first; or the empty state with no cardio in kept history.
//   now: ISO timestamp
export function cardioOverview({ exerciseOf, units, sessions, now }) {
  const today = localDate(now);
  const cards = cardioCards({ sessions, today, exerciseOf, units });
  if (cards.length === 0) {
    return emptyState({ title: 'No cardio yet', line: 'Log a cardio session to see it here.' });
  }
  const { thisWeek, weeks } = cardioWeeks({ sessions, today, exerciseOf, units });
  return h('section', { class: 'section' },
    sectionLabel('This week'),
    h('ul', { class: 'lift-list', 'aria-label': 'Cardio' },
      h('li', {}, allCard(thisWeek, weeks)),
      cards.map((c) => h('li', {}, activityCard(c, now)))));
}

// Every activity's time this week, its sessions, and 8 weeks of time. Not
// a link: there's no detail for it.
function allCard(thisWeek, weeks) {
  const n = thisWeek.sessions;
  return card({ className: 'lift-card lift-card--cardio' },
    h('div', { class: 'lift-card__head' },
      h('h3', { class: 'label lift-card__name' }, 'All cardio')),
    hero(formatTime(thisWeek.seconds)),
    miniWeekBars(weeks.map((w) => w.seconds)),
    h('p', { class: 'lift-card__foot' }, `${n} session${n === 1 ? '' : 's'}`));
}

// The activity's distance (or time) this week and 8 weeks of the same,
// then its latest pace or speed with the date, or the date it was last
// done.
function activityCard({ exercise, metric, thisWeek, bars, latest, lastDone, distanceUnit }, now) {
  const foot = latest
    ? h('p', { class: 'lift-card__foot' },
      // One item, so the foot's flex gap doesn't add to the unit's own gap.
      h('span', {},
        h('span', { class: 'num' }, rateText(latest.show, latest.value)),
        h('span', { class: 'unit' }, rateUnit(latest.show, distanceUnit))),
      ` · ${dayLabel(latest.date, now)}`)
    : h('p', { class: 'lift-card__foot' }, dayLabel(lastDone, now));
  return h('a', {
    class: 'card lift-card lift-card--cardio',
    href: `#/progress/${encodeURIComponent(exercise.id)}`,
    'data-focus-key': `cardio-${exercise.id}`,
  },
  h('div', { class: 'lift-card__head' },
    h('h3', { class: 'label lift-card__name' }, exercise.name)),
  metric === 'distance' ? hero(formatDistance(thisWeek), distanceUnit) : hero(formatTime(thisWeek)),
  miniWeekBars(bars),
  foot);
}

// The card hero at --fs-num-lg, with a hidden "this week" so the card
// reads on its own (the section label says it once for the eye).
function hero(value, unit) {
  return h('p', { class: 'cardio-hero lift-card__hero' },
    h('span', { class: 'num' }, value),
    unit && h('span', { class: 'unit' }, unit),
    h('span', { class: 'visually-hidden' }, ' this week'));
}

// 8 slots, this week at the right; heights from zero, so a week off is
// an empty slot.
function miniWeekBars(values) {
  const heights = weekBars(values);
  return h('div', { class: 'bars bars--weeks', 'aria-hidden': 'true' },
    heights.map((ht, i) => weekBar(ht, i === heights.length - 1)));
}

function weekBar(height, latest) {
  if (height === 0) return h('span', { class: 'bar bar--empty' });
  return h('span', {
    class: ['bar', latest && 'bar--latest'],
    style: `height: ${Math.round(height * 1000) / 10}%`,
  });
}

// ── A cardio exercise's detail (§8) ─────────────────────────────────

// { header, content }, or { redirect } when nothing of it is in kept
// history (a stale link, or its sessions deleted).
export function cardioDetailView({ exercise, units, sessions, now, rerender }) {
  const today = localDate(now);
  const d = cardioDetail({ sessions, today, exercise, units });
  if (d.sessions === 0) return { redirect: '#/progress' };
  const header = screenHeader({ title: exercise.name, back: '#/progress' });
  const latest = d.points.at(-1);
  const unit = d.distanceUnit;
  const bests = bestRows(d.bests, unit, now);
  const content = h('div', { class: 'lift-detail' },
    latest && h('section', { class: 'lift-detail__hero' },
      h('p', { class: 'label' }, latest.show === 'speed' ? 'Speed' : 'Pace'),
      h('p', { class: 'e1rm-hero' },
        h('span', { class: 'num' }, rateText(latest.show, latest.value)),
        h('span', { class: 'unit' }, rateUnit(latest.show, unit))),
      h('p', { class: 'lift-detail__source' }, rateSourceLine(latest, unit, now))),
    latest && rangedChart({
      points: d.points,
      now,
      rerender,
      draw: (shown) => lineChart({
        points: shown,
        ariaLabel: rateChartLabel(shown, unit),
        now,
        geometry: (box) => rateGeometry(shown, box),
        gridText: (value) => rateText(latest.show, value),
        scrubText: (p) => [rateText(p.show, p.value), ` ${rateUnit(p.show, unit)} · ${dayLabel(p.date, now)}`],
      }),
    }),
    d.bests.distance && h('section', { class: 'section' },
      sectionLabel('Distance per week'),
      card({}, weekChart(d.weeks, unit, today))),
    bests.length > 0 && h('section', { class: 'section' },
      sectionLabel('Bests'),
      list(bests, { label: 'Bests' })));
  return { header, content };
}

// Longest distance, longest time, fastest pace or speed: whichever exist.
function bestRows({ distance, time, fastest }, unit, now) {
  const value = (num, u) => h('span', { class: 'row__trail best__value' },
    h('span', { class: 'num' }, num),
    u && h('span', { class: 'unit' }, u));
  return [
    distance && listRow({
      title: 'Longest distance', sub: dayLabel(distance.date, now), trailing: value(formatDistance(distance.value), unit),
    }),
    time && listRow({ title: 'Longest time', sub: dayLabel(time.date, now), trailing: value(formatTime(time.value)) }),
    fastest && listRow({
      title: fastest.show === 'speed' ? 'Fastest speed' : 'Fastest pace',
      sub: `${formatDistance(fastest.distance)} ${unit} · ${dayLabel(fastest.date, now)}`,
      trailing: value(rateText(fastest.show, fastest.value), rateUnit(fastest.show, unit)),
    }),
  ].filter(Boolean);
}

// ── Weekly distance (§7.16) ─────────────────────────────────────────

// 8 bars against a 0 / middle / top axis, with the first week's Sunday and
// "This week" under them. The drawing is aria-hidden; a hidden list reads
// each week.
function weekChart(weeks, unit, today) {
  const values = weeks.map((w) => w.distance);
  const axis = barAxis(Math.max(0, ...values));
  const heights = weekBars(values, axis.top);
  const labels = axis.grid.map((v) => formatDistance(v));
  // The widest label sizes the axis column; the real ones sit on the lines.
  const widest = labels.reduce((a, b) => (b.length > a.length ? b : a));
  const last = weeks.length - 1;
  return h('div', { class: 'week-chart' },
    h('div', { class: 'week-chart__box', 'aria-hidden': 'true' },
      h('div', { class: 'week-chart__plot' },
        axis.grid.map((v) => h('span', { class: 'week-chart__grid', style: `bottom: ${(v / axis.top) * 100}%` })),
        h('div', { class: 'bars bars--weeks week-chart__bars' },
          heights.map((ht, i) => weekBar(ht, i === last)))),
      h('div', { class: 'week-chart__axis' },
        h('span', { class: 'week-chart__sizer num' }, widest),
        axis.grid.map((v, i) => h('span', {
          class: 'week-chart__label num', style: `bottom: ${(v / axis.top) * 100}%`,
        }, labels[i]))),
      h('div', { class: 'week-chart__dates' },
        h('span', {}, weekLabel(weeks[0].start, today)),
        h('span', {}, 'This week'))),
    h('ul', { class: 'visually-hidden', 'aria-label': 'Distance per week' },
      weeks.map((w, i) => h('li', {},
        `${i === last ? 'This week' : `Week of ${weekLabel(w.start, today)}`}, ${formatDistance(w.distance)} ${unit}`))));
}
