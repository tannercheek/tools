// Split — the Log cardio sheet (DESIGN §8 Train [11]): cardio done away
// from the app, saved as a finished session. Activity chips (or, for Log
// as done, the fixed activity as text), Today / Yesterday and a date field,
// the Value sheet's time stepper and its distance-or-speed fields, and
// Save. This file only collects the values; today.js builds the session
// (session.logCardio) and saves it.
// Also the Add cardio sheet (DESIGN §8 Plan [15]): the same activity chips
// and Exercise settings' minutes stepper, for a cardio workout in a
// routine (plan.cardioWorkout).

import { SLOT_DEFAULTS, SLOT_LIMITS } from '../plan.js';
import { localDate } from '../retention.js';
import { h, button, chip, chipRow, stepper, openSheet } from './components.js';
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
    const activityChips = fixed ? [] : activityChipsFor(activities, (a) => pick(a));
    const activity = h('div', { class: 'field' },
      h('span', { class: 'field__label', 'aria-hidden': fixed ? null : 'true' }, 'Activity'),
      fixed
        ? h('p', { class: 'cardio-sheet__activity' }, fixed.name)
        : chipRow(activityChips, { label: 'Activity' }));

    function pick(a) {
      const show = (e) => e?.cardioShow ?? 'pace';
      const was = show(exercise);
      exercise = a;
      pressOnly(activityChips, a);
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

// One chip per activity, in the order given; each knows its exercise.
function activityChipsFor(activities, onPick) {
  return activities.map((a) => {
    const c = chip({ label: a.name, onClick: () => onPick(a), focusKey: `cardio-activity-${a.id}` });
    c.activity = a;
    return c;
  });
}

// Single select: only the chosen activity's chip is pressed.
function pressOnly(chips, activity) {
  for (const c of chips) c.setAttribute('aria-pressed', String(c.activity === activity));
}

// The Exercise settings' Time stepper for a cardio slot (DESIGN §8 Plan):
// whole minutes, within SLOT_LIMITS.minutes. value and onChange are in
// minutes.
export function minutesStepper({ value, onChange, focusKey }) {
  return stepper({
    label: 'Time', name: 'time', unit: 'min', ...SLOT_LIMITS.minutes, value,
    inputmode: 'numeric', parse: wholeNumber, onChange, focusKey,
  });
}

function wholeNumber(text) {
  const trimmed = String(text ?? '').trim();
  const n = Number(trimmed);
  return trimmed !== '' && Number.isFinite(n) ? Math.round(n) : null;
}

// The Add cardio sheet (DESIGN §8 Plan [15]), from the routine editor, so
// --tap-min-calm. Activity chips (none chosen at first), Time from the
// cardio slot default, and Primary Add, disabled until an activity is
// chosen.
//   activities: the exercises to choose from (session.cardioActivities)
// Resolves { exercise, seconds } on Add, or null when closed.
export function addCardioSheet({ activities = [] } = {}) {
  return new Promise((resolve) => {
    let exercise = null;
    const chips = activityChipsFor(activities, (a) => {
      exercise = a;
      pressOnly(chips, a);
      update();
    });
    const activity = h('div', { class: 'field' },
      h('span', { class: 'field__label', 'aria-hidden': 'true' }, 'Activity'),
      chipRow(chips, { label: 'Activity' }));
    const time = minutesStepper({ value: SLOT_DEFAULTS.cardio.seconds / 60, focusKey: 'add-cardio-time' });

    const add = button({
      label: 'Add', variant: 'primary', block: true, focusKey: 'add-cardio-save',
      onClick: () => {
        if (exercise === null) return;
        sheet.close({ exercise, seconds: time.getValue() * 60 });
      },
    });
    function update() {
      if (exercise !== null) add.removeAttribute('aria-disabled');
      else add.setAttribute('aria-disabled', 'true');
    }
    update();

    let sheet;
    sheet = openSheet({
      title: 'Add cardio',
      content: [h('div', { class: 'form' }, activity, time)],
      footer: [add],
      onClose: (result) => resolve(result ?? null),
    });
  });
}
