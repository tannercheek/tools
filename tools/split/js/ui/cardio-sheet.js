// Split — the Log cardio sheet (DESIGN §8 Train [11]): cardio done away
// from the app, saved as a finished session. Activity chips (or, for Log
// as done, the fixed activity as text), Today / Yesterday and a date field,
// the Value sheet's time stepper and its distance-or-speed fields, and
// Save. This file only collects the values; today.js builds the session
// (session.logCardio) and saves it.

import { localDate } from '../retention.js';
import { h, button, chip, chipRow, openSheet } from './components.js';
import { dayPicker } from './day-picker.js';
import { timeStepper, cardioFields } from './value-sheet.js';

// Open the sheet.
//   title:      "Log cardio", or the workout's name for Log as done
//   activities: the exercises to choose from (session.cardioActivities), or
//   fixed:      the one exercise for Log as done (no chips)
//   units:      settings.units; the distance is in its distance unit
//   now:        an ISO timestamp, for Today and the latest date allowed
//   start:      { seconds, distance } to fill in (Log as done's target)
// Resolves { exercise, date, seconds, distance } on Save (distance null when
// none was entered), or null when closed.
export function logCardioSheet({ title = 'Log cardio', activities = [], fixed = null, units, now, start = {} }) {
  return new Promise((resolve) => {
    const today = localDate(now);
    let exercise = fixed;

    // ── Activity ──
    const activityChips = fixed ? [] : activities.map((a) => {
      const c = chip({ label: a.name, onClick: () => pick(a), focusKey: `cardio-activity-${a.id}` });
      c.activity = a;
      return c;
    });
    const activity = h('div', { class: 'field' },
      h('span', { class: 'field__label', 'aria-hidden': fixed ? null : 'true' }, 'Activity'),
      fixed
        ? h('p', { class: 'cardio-sheet__activity' }, fixed.name)
        : chipRow(activityChips, { label: 'Activity' }));

    function pick(a) {
      const show = (e) => e?.cardioShow ?? 'pace';
      const was = show(exercise);
      exercise = a;
      for (const c of activityChips) c.setAttribute('aria-pressed', String(c.activity === a));
      // The distance-or-speed toggle opens on the activity's pace/speed
      // setting; a new one rebuilds it, carrying the distance across.
      if (show(a) !== was) buildCardio({ distance: cardio.distance(), unit: units, seconds: time.getValue() });
      update();
    }

    // ── Date ──
    const date = dayPicker({ today, focusPrefix: 'cardio', onChange: () => update() });

    // ── Time, then distance or speed ──
    const time = timeStepper({
      kind: 'cardio', value: start.seconds ?? null, focusKey: 'cardio-time',
      onChange: () => { cardio.timeChanged(); update(); },
    });
    const cardioSlot = h('div', { class: 'cardio-sheet__fields' });
    let cardio;
    function buildCardio(set) {
      cardio = cardioFields(set, units, exercise?.cardioShow ?? 'pace', () => time.getValue());
      cardioSlot.replaceChildren(...cardio.nodes);
    }
    buildCardio({ distance: start.distance ?? null, unit: units, seconds: start.seconds ?? null });

    // ── Save ──
    const ready = () => exercise !== null && date.valid() && time.getValue() > 0;
    const save = button({
      label: 'Save', variant: 'primary', block: true, focusKey: 'cardio-save',
      onClick: () => {
        if (!ready()) return;
        sheet.close({ exercise, date: date.value(), seconds: time.getValue(), distance: cardio.distance() || null });
      },
    });

    function update() {
      if (ready()) save.removeAttribute('aria-disabled');
      else save.setAttribute('aria-disabled', 'true');
    }
    update();

    let sheet;
    sheet = openSheet({
      title,
      className: 'sheet--cardio',
      content: [h('div', { class: 'form' }, activity, date.node, time, cardioSlot)],
      footer: [save],
      onClose: (result) => resolve(result ?? null),
    });
  });
}
