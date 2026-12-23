// Split — Save as workout (SPEC §3 Plan, DESIGN §8 Plan [15]): the sheet
// and the save, shared by the session summary and History's detail. The
// sheet has a Name field (not focused on open), "Add to" radio rows (Solo
// workouts first and selected, then every routine in Plan order, an
// inactive one with "Off") and what will be saved, then Save. The workout
// is made and placed by js/plan.js (workoutFromSession, saveWorkoutTo);
// this file draws, wires and saves through the store.

import {
  cleanName, planRoutines, savableCounts, savedWorkoutName, workoutFromSession, saveWorkoutTo, findRoutine,
} from '../plan.js';
import { h, icon, button, field, openSheet, nextId } from './components.js';

const SOLO_LABEL = 'Solo workouts';
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

// Whether a session can be saved (a done set of a known exercise), so the
// button shows. exerciseOf(id): the exercise, or undefined when unknown.
export function canSaveAsWorkout(session, exerciseOf) {
  return savableCounts(session, exerciseOf).exercises > 0;
}

// Open the sheet for a session and save what it returns.
//   exerciseOf(id): the exercise, or undefined when it isn't known
//   ids:            id helper for the workout, its slots and groups
//   onSaved(to):    called with where it went ("Solo workouts" or the
//                   routine's name) just before the save, which re-renders,
//                   so the screen can draw its "Saved to …" button
// Resolves that name, or null when closed or nothing could be saved.
export async function saveAsWorkout({ session, store, ids, exerciseOf, onSaved = () => {} }) {
  const places = [
    { to: 'solo', label: SOLO_LABEL },
    ...planRoutines(store.state.config.routines).map((r) => ({ to: r.id, label: r.name, sub: r.active ? null : 'Off' })),
  ];
  const { exercises, sets } = savableCounts(session, exerciseOf);
  const result = await saveWorkoutSheet({
    name: savedWorkoutName(session), places, line: `${plural(exercises, 'exercise')} · ${plural(sets, 'set')}`,
  });
  if (!result) return null;
  // Read the plan again: a routine may have gone while the sheet was open.
  const routines = store.state.config.routines;
  if (result.to !== 'solo' && !findRoutine(routines, result.to)) return null;
  const workout = workoutFromSession(session, { ids, exerciseOf, name: result.name });
  const saved = saveWorkoutTo(routines, result.to, workout, ids);
  if (saved.routines === routines) return null;
  const where = result.to === 'solo' ? SOLO_LABEL : findRoutine(saved.routines, saved.routineId).name;
  onSaved(where);
  store.saveConfig({ routines: saved.routines });
  return where;
}

// The sheet. Resolves { name, to } on Save (to: 'solo' or a routine id), or
// null when closed. Save is disabled while the name is blank. Focus starts
// on the selected place, so the keyboard only comes up when the name is
// tapped (DESIGN §7.10 [15]).
//   name:   the name to start with
//   places: [{ to, label, sub? }] in order; the first starts selected
//   line:   what will be saved, "6 exercises · 18 sets"
export function saveWorkoutSheet({ name, places, line }) {
  return new Promise((resolve) => {
    let sheet;
    let current = name;
    let to = places[0].to;
    const valid = () => cleanName(current) !== '';
    const submit = () => { if (valid()) sheet.close({ name: cleanName(current), to }); };

    const saveSlot = h('div', { class: 'slot' });
    const renderSave = () => saveSlot.replaceChildren(button({
      label: 'Save', variant: 'primary', block: true, disabled: !valid(), onClick: submit, focusKey: 'save-workout-save',
    }));
    const nameField = field({ label: 'Name', value: name, onInput: (v) => { current = v; renderSave(); } });
    const { input } = nameField;
    input.setAttribute('autocapitalize', 'sentences');
    input.setAttribute('enterkeyhint', 'done');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    renderSave();

    // Radio rows, as in the rule picker, but a tap only selects: the check
    // moves in place, so focus stays on the row tapped.
    const rows = places.map((place) => {
      const check = h('span', { class: 'rule-row__check' });
      const row = h('button', {
        type: 'button',
        class: 'row rule-row',
        role: 'radio',
        onClick: () => select(place.to),
      },
      h('span', { class: 'row__text' },
        h('span', { class: 'row__title' }, place.label),
        place.sub && h('span', { class: 'row__sub' }, place.sub)),
      check);
      return { place, row, check };
    });
    function select(next) {
      to = next;
      for (const { place, row, check } of rows) {
        const on = place.to === to;
        row.setAttribute('aria-checked', String(on));
        check.replaceChildren(...(on ? [icon('check', 'md')] : []));
      }
    }
    select(to);

    const labelId = nextId('save-to');
    sheet = openSheet({
      title: 'Save as workout',
      content: [h('div', { class: 'form' },
        nameField,
        h('div', { class: 'field' },
          h('span', { class: 'field__label', id: labelId }, 'Add to'),
          h('ul', { class: 'list', role: 'radiogroup', 'aria-labelledby': labelId },
            rows.map(({ row }) => h('li', { role: 'none' }, row))),
          h('p', { class: 'save-workout__line' }, line)))],
      footer: [saveSlot],
      initialFocus: () => rows.find(({ place }) => place.to === to)?.row,
      onClose: (result) => resolve(result ?? null),
    });
  });
}
