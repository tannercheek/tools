// Split — History detail's Date and Duration sheets (DESIGN §8 History
// [11]). They only collect a value; history.js retimes the session
// (history.retimeSession) and saves it.

import { MAX_DURATION } from '../history.js';
import { button, h, openSheet } from './components.js';
import { dayPicker } from './day-picker.js';
import { timeStepper } from './value-sheet.js';

// A Primary Save that's disabled (aria-disabled, still focusable) until
// ready() and closes the sheet with value().
function saveButton(ready, value, getSheet, focusKey) {
  const save = button({
    label: 'Save', variant: 'primary', block: true, focusKey,
    onClick: () => { if (ready()) getSheet().close({ value: value() }); },
  });
  save.refresh = () => {
    if (ready()) save.removeAttribute('aria-disabled');
    else save.setAttribute('aria-disabled', 'true');
  };
  save.refresh();
  return save;
}

// The session's day. Resolves 'YYYY-MM-DD', or null when closed.
//   value: the session's day; today: the latest; min: the earliest or null
export function dateSheet({ value, today, min = null }) {
  return new Promise((resolve) => {
    let sheet;
    const picker = dayPicker({ today, value, min, label: null, focusPrefix: 'session-day', onChange: () => save.refresh() });
    const save = saveButton(picker.valid, picker.value, () => sheet, 'session-day-save');
    sheet = openSheet({
      title: 'Date',
      content: [h('div', { class: 'form' }, picker.node)],
      footer: [save],
      onClose: (result) => resolve(result?.value ?? null),
    });
  });
}

// The session's length. Resolves whole seconds (1 to 24 hours), or null
// when closed.
export function durationSheet({ seconds }) {
  return new Promise((resolve) => {
    let sheet;
    const time = timeStepper({
      kind: 'cardio', value: seconds, min: 1, max: MAX_DURATION, label: null, name: 'duration',
      focusKey: 'session-duration-time', onChange: () => save.refresh(),
    });
    const ready = () => Number.isInteger(time.getValue()) && time.getValue() >= 1 && time.getValue() <= MAX_DURATION;
    const save = saveButton(ready, () => time.getValue(), () => sheet, 'session-duration-save');
    sheet = openSheet({
      title: 'Duration',
      content: [h('div', { class: 'form' }, time)],
      footer: [save],
      onClose: (result) => resolve(result?.value ?? null),
    });
  });
}
