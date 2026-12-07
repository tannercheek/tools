// Split — a day: Today / Yesterday chips and a native date field (DESIGN §8
// Train, Log cardio sheet; §8 History, Date sheet [11]). A chip sets the
// field; a date picked in the field selects its matching chip, or none.

import { isLocalDate, previousDay } from '../session.js';
import { h, chip, chipRow } from './components.js';

//   today:       the local date, 'YYYY-MM-DD': the latest day allowed
//   value:       the day to start on (default today)
//   min:         the earliest day allowed, or null
//   focusPrefix: focus keys `<prefix>-today`, `<prefix>-yesterday`, `<prefix>-date`
//   label:       the visible label, or null when the sheet's title says it
//   onChange():  after any change
// Returns { node, value(), valid() }: value() is the field's 'YYYY-MM-DD'
// (or '' while it's cleared); valid() checks it's a real day in range.
export function dayPicker({ today, value = today, min = null, label = 'Date', focusPrefix, onChange = () => {} }) {
  const chips = [
    { label: 'Today', date: today },
    { label: 'Yesterday', date: previousDay(today) },
  ].map(({ label, date }) => {
    const c = chip({
      label,
      onClick: () => { input.value = date; changed(); },
      focusKey: `${focusPrefix}-${label.toLowerCase()}`,
    });
    c.date = date;
    return c;
  });
  const input = h('input', {
    type: 'date', class: 'input', value, max: today, min, 'aria-label': 'Date',
    'data-focus-key': `${focusPrefix}-date`,
    onInput: () => changed(),
    onChange: () => changed(),
  });

  function sync() {
    for (const c of chips) c.setAttribute('aria-pressed', String(c.date === input.value));
  }
  function changed() {
    sync();
    onChange();
  }
  sync();

  const node = h('div', { class: 'field' },
    label && h('span', { class: 'field__label', 'aria-hidden': 'true' }, label),
    chipRow(chips, { label: 'Date' }),
    input);
  const current = () => input.value;
  const valid = () => isLocalDate(current()) && current() <= today && (min === null || current() >= min);
  return { node, value: current, valid };
}
