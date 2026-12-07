// Split — the training calendar on History (SPEC §3 History, DESIGN §7.20):
// the last 17 weeks as a grid of days, its legend and this week's counts.
// The days, month labels and counts come from js/calendar.js; this file
// only draws them. Nothing here can be tapped.

import { CALENDAR_WEEKS } from '../calendar.js';
import { h, svg, card, sectionLabel } from './components.js';

const LEGEND = Object.freeze([['strength', 'Strength'], ['cardio', 'Cardio'], ['both', 'Both']]);

// Each type's circles, by class. Strength is a dot, cardio is a ring, and
// both is a smaller dot inside the ring. Their sizes and colours are the
// --calendar-* tokens.
const SHAPES = Object.freeze({
  none: ['calendar__dot calendar__dot--none'],
  strength: ['calendar__dot'],
  cardio: ['calendar__ring'],
  both: ['calendar__ring', 'calendar__dot calendar__dot--both'],
});
const TODAY_RING = 'calendar__ring calendar__ring--today';

// calendar: trainingCalendar()'s result
// today:    the local date it was made for, which gets a ring around it
export function calendarSection(calendar, today) {
  const { weeks, months, thisWeek, totals } = calendar;
  return h('section', { class: 'section' },
    sectionLabel('Training'),
    card({ dense: true, className: 'calendar' },
      h('div', { class: 'calendar__chart', role: 'img', 'aria-label': calendarLabel(totals) },
        h('div', { class: 'calendar__months', 'aria-hidden': 'true' }, months.map(monthName)),
        h('div', { class: 'calendar__days', 'aria-hidden': 'true' },
          weeks.flat().map((day) => dayCell(day?.type, day?.date === today)))),
      h('ul', { class: 'calendar__legend', 'aria-hidden': 'true' }, LEGEND.map(([type, name]) =>
        h('li', { class: 'calendar__legend-item' }, dayCell(type), name))),
      h('p', { class: 'calendar__week' }, 'This week',
        dayCount(thisWeek.strength, 'strength'),
        dayCount(thisWeek.cardio, 'cardio'))));
}

// "Last 17 weeks: 41 strength days, 18 cardio days", from the totals.
export function calendarLabel({ strength, cardio }) {
  return `Last ${CALENDAR_WEEKS} weeks: ${strength} ${days('strength', strength)}, ${cardio} ${days('cardio', cardio)}`;
}

const days = (type, count) => `${type} ${count === 1 ? 'day' : 'days'}`;

// " · 3 strength days", with the number in tabular figures.
const dayCount = (count, type) => [' · ', h('span', { class: 'num' }, count), ` ${days(type, count)}`];

// A name starts at its week's column. It's wider than the column, so the
// last week's ends there instead, to stay inside the card.
const monthName = ({ label, week }) => h('span', {
  class: ['calendar__month', week === CALENDAR_WEEKS - 1 && 'calendar__month--last'],
  style: `grid-column: ${week + 1}`,
}, label);

// One day, or a legend shape. Without a type (a day after today), it only
// holds its place. The viewBox makes it square.
function dayCell(type, isToday = false) {
  const shapes = [...(SHAPES[type] ?? []), ...(isToday ? [TODAY_RING] : [])];
  return svg('svg', { class: 'calendar__day', viewBox: '0 0 100 100', focusable: 'false' },
    ...shapes.map((shape) => svg('circle', { class: shape, cx: '50%', cy: '50%' })));
}
