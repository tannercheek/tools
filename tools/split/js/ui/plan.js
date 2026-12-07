// Split — the Plan tab (SPEC §3 Plan, DESIGN §8 Plan): the routines list
// with Active switches, and the routine editor (name, the planned week's
// muscle strip, the Progression rule, workouts, workouts per week). The
// workout editor (#/plan/<routineId>/<workoutId>) is in workout.js.
// Every edit is a pure function in js/plan.js, and the strip's counts come
// from js/muscles.js; this file draws and wires.

import { exerciseIndex } from '../library.js';
import { createRoutine, createWorkout, makeIds, PER_WEEK_LIMITS } from '../model.js';
import {
  cleanName, findRoutine, addRoutine, renameRoutine, setRoutineActive, setRoutineRule, deleteRoutine,
  addWorkout, renameWorkout, duplicateWorkout, deleteWorkout, moveWorkout, canMove,
  workoutsPerWeek, perWeekChoice, setRoutinePerWeek, PICKER_RULES,
} from '../plan.js';
import { plannedWeeklySets, zoneVolume } from '../muscles.js';
import { parseDecimal } from '../units.js';
import {
  h, button, iconButton, pageNameField, stepper, quickOption, switchControl, sectionLabel, emptyState, screenHeader,
  list, listRow, actionSheet, confirmSheet, nameSheet,
} from './components.js';
import { builtInNow } from './library-sheet.js';
import { planStrip } from './muscles.js';
import { ruleSheet, ruleLabel, RULE_LABELS, RULE_LINES } from './rule-sheet.js';
import { workoutEditor } from './workout.js';

// "No workouts", "1 workout", "4 workouts".
export function countLabel(n, noun) {
  if (n === 0) return `No ${noun}s`;
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

const isNamed = (v) => cleanName(v) !== '';

// The Plan screen for a route: { header, content }, or { redirect } for a
// routine or workout that doesn't exist (deleted, or a stale link).
//   store: the app store, or null while it loads
//   ids:   id helper for new routines, workouts and slots (tests pass fixed ids)
export function planView(route, store, { ids = makeIds() } = {}) {
  const [routineId, workoutId, extra] = route.params;
  if (extra !== undefined) return { redirect: '#/plan' };
  if (workoutId !== undefined) return workoutEditor({ routineId, workoutId, store, ids });
  if (routineId === undefined) return routinesList(store, ids);
  if (!store) return { header: screenHeader({ title: 'Routine', back: '#/plan' }), content: null };
  const routine = findRoutine(store.state.config.routines, routineId);
  if (!routine) return { redirect: '#/plan' };
  return routineEditor(routine, store, ids);
}

// ── Routines list ───────────────────────────────────────────────────

function routinesList(store, ids) {
  const routines = store?.state.config.routines ?? [];

  async function newRoutine() {
    const name = await nameSheet({ title: 'New routine', placeholder: 'Routine name', confirm: 'Create', valid: isNamed });
    if (name === null) return;
    const routine = createRoutine(ids, { name });
    store.saveConfig({ routines: addRoutine(store.state.config.routines, routine) });
    location.hash = `#/plan/${encodeURIComponent(routine.id)}`;
  }

  const header = screenHeader({
    title: 'Plan',
    action: store && iconButton({
      icon: 'plus', label: 'New routine', variant: 'primary', size: 'lg', onClick: newRoutine, focusKey: 'new-routine',
    }),
  });
  if (!store) return { header, content: null };

  const content = routines.length === 0
    ? emptyState({
      title: 'No routines',
      line: 'Make one to plan your week.',
      action: { label: 'New routine', onClick: newRoutine, focusKey: 'new-routine-empty' },
    })
    : h('ul', { class: 'list', 'aria-label': 'Routines' }, routines.map((r) => routineRow(r, store)));
  return { header, content };
}

// Name and sub line open the editor; the switch at the trailing edge has
// its own target (DESIGN §8 Plan).
function routineRow(routine, store) {
  const link = h('a', {
    class: 'plan-row__link',
    href: `#/plan/${encodeURIComponent(routine.id)}`,
    'data-focus-key': `routine-${routine.id}`,
  }, rowText(routine.name, `${countLabel(routine.workouts.length, 'workout')} · ${ruleLabel(routine.rule)}`));
  const toggle = switchControl({
    label: `Active: ${routine.name}`,
    checked: routine.active,
    focusKey: `active-${routine.id}`,
    onChange: (active) => store.saveConfig({ routines: setRoutineActive(store.state.config.routines, routine.id, active) }),
  });
  return h('li', { class: 'plan-row' }, link, h('span', { class: 'plan-row__end' }, toggle));
}

// ── Routine editor ──────────────────────────────────────────────────

function routineEditor(routine, store, ids) {
  const routines = () => store.state.config.routines;
  const current = () => findRoutine(routines(), routine.id);
  const save = (next) => store.saveConfig({ routines: next });

  async function routineMenu() {
    const choice = await actionSheet({
      title: current()?.name ?? routine.name,
      actions: [{ id: 'delete', label: 'Delete routine', icon: 'trash-2', danger: true }],
    });
    if (choice !== 'delete') return;
    const n = current()?.workouts.length ?? 0;
    const ok = await confirmSheet({
      title: `Delete "${current()?.name ?? routine.name}"?`,
      line: n === 0 ? 'This can\'t be undone.' : `${countLabel(n, 'workout')} will be deleted with it.`,
      confirm: 'Delete',
    });
    if (!ok) return;
    // Leave first, so the save re-renders the list rather than a routine
    // that's gone; replace, so Back doesn't return to it.
    location.replace('#/plan');
    save(deleteRoutine(routines(), routine.id));
  }

  const header = screenHeader({
    title: routine.name,
    kicker: 'Routine',
    truncateKicker: true,
    back: '#/plan',
    action: iconButton({ icon: 'ellipsis', label: 'Routine options', variant: 'filled', onClick: routineMenu, focusKey: 'routine-more' }),
  });
  const nameField = pageNameField({
    value: routine.name,
    placeholder: 'Routine name',
    focusKey: 'routine-name',
    heading: header.querySelector('.screen-head__title'),
    saved: () => current()?.name ?? routine.name,
    onSave: (v) => {
      const next = renameRoutine(routines(), routine.id, v);
      if (next !== routines()) store.saveConfig({ routines: next }, { silent: true });
    },
  });

  async function newWorkout() {
    const name = await nameSheet({ title: 'New workout', placeholder: 'Workout name', confirm: 'Add', valid: isNamed });
    if (name === null) return;
    save(addWorkout(routines(), routine.id, createWorkout(ids, { name })));
  }

  async function workoutMenu(workout) {
    const list = current()?.workouts ?? [];
    const choice = await actionSheet({
      title: workout.name,
      actions: [
        { id: 'rename', label: 'Rename', icon: 'pencil' },
        { id: 'duplicate', label: 'Duplicate', icon: 'copy' },
        { id: 'up', label: 'Move up', icon: 'arrow-up', disabled: !canMove(list, workout.id, -1) },
        { id: 'down', label: 'Move down', icon: 'arrow-down', disabled: !canMove(list, workout.id, 1) },
        { id: 'delete', label: 'Delete', icon: 'trash-2', danger: true },
      ],
    });
    if (choice === 'rename') {
      const name = await nameSheet({ title: 'Rename workout', value: workout.name, confirm: 'Save', valid: isNamed });
      if (name !== null) save(renameWorkout(routines(), routine.id, workout.id, name));
    } else if (choice === 'duplicate') {
      save(duplicateWorkout(routines(), routine.id, workout.id, ids));
    } else if (choice === 'up' || choice === 'down') {
      save(moveWorkout(routines(), routine.id, workout.id, choice === 'up' ? -1 : 1));
    } else if (choice === 'delete') {
      const n = workout.slots.length;
      const ok = await confirmSheet({
        title: `Delete "${workout.name}"?`,
        line: n === 0 ? 'This can\'t be undone.' : `${countLabel(n, 'exercise')} will be deleted with it.`,
        confirm: 'Delete',
      });
      if (ok) save(deleteWorkout(routines(), routine.id, workout.id));
    }
  }

  // The rule picker (DESIGN §8): saves as soon as a rule is picked.
  async function pickRule() {
    const rule = await ruleSheet({
      title: 'Progression',
      selected: current()?.rule ?? routine.rule,
      choices: PICKER_RULES.map((id) => ({ id, label: RULE_LABELS[id], line: RULE_LINES[id] })),
    });
    if (rule !== undefined) save(setRoutineRule(routines(), routine.id, rule));
  }

  const { workouts } = routine;
  const content = [
    h('div', { class: 'form form--page' }, nameField),
    plannedWeek(routine, store.state.config.customExercises),
    h('section', { class: 'section' },
      list([listRow({
        title: 'Progression', sub: ruleLabel(routine.rule), chevron: true, onClick: pickRule, focusKey: 'routine-rule',
      })], { label: 'Progression' })),
    h('section', { class: 'section' },
      sectionLabel('Workouts', workouts.length > 0 ? String(workouts.length) : null),
      workouts.length === 0
        ? emptyState({
          title: 'No workouts',
          line: 'Add the days you train.',
          action: { label: 'Add workout', onClick: newWorkout, focusKey: 'add-workout' },
        })
        : [
          h('ul', { class: 'list', 'aria-label': 'Workouts' }, workouts.map((w) => workoutRow(routine, w, workoutMenu))),
          h('div', { class: 'plan-add' },
            button({ label: 'Add workout', variant: 'quiet', icon: 'plus', onClick: newWorkout, focusKey: 'add-workout' })),
        ]),
    h('section', { class: 'section' },
      h('div', { class: 'setting-tile' }, perWeekField(routine, (perWeek) => {
        const next = setRoutinePerWeek(routines(), routine.id, perWeek);
        if (next !== routines()) save(next);
      }))),
  ];
  return { header, content };
}

// The planned week's muscle strip (SPEC §8), or null with no strength sets
// planned. Needs the library; app.js re-renders when it lands.
function plannedWeek(routine, customExercises) {
  const builtIn = builtInNow();
  if (!builtIn) return null;
  const known = exerciseIndex(builtIn, customExercises);
  return planStrip(zoneVolume(plannedWeeklySets(routine, (id) => known.get(id))));
}

// Workouts per week (SPEC §9 perWeek). The chip goes back to following the
// number of workouts, as does choosing that number (plan.perWeekChoice).
// Each change saves, which redraws the strip and the chip.
function perWeekField(routine, onChange) {
  const count = routine.workouts.length;
  const perWeek = stepper({
    label: 'Workouts per week', name: 'workouts per week', value: workoutsPerWeek(routine), ...PER_WEEK_LIMITS,
    inputmode: 'numeric',
    parse: (text) => {
      const n = parseDecimal(text);
      return n === null ? null : Math.round(n);
    },
    focusKey: 'per-week',
    onChange: (value) => onChange(perWeekChoice(value, count)),
  });
  perWeek.append(h('div', { class: 'quick-chips' }, quickOption({
    label: `Same as workouts (${count})`,
    selected: (routine.perWeek ?? null) === null,
    focusKey: 'per-week-same',
    onClick: () => onChange(null),
  })));
  return perWeek;
}

// Name, "6 exercises" and ⋯. A tap anywhere else opens the workout editor.
function workoutRow(routine, workout, onMore) {
  return h('li', { class: 'plan-row' },
    h('a', {
      class: 'plan-row__link',
      href: `#/plan/${encodeURIComponent(routine.id)}/${encodeURIComponent(workout.id)}`,
      'data-focus-key': `workout-${workout.id}`,
    }, rowText(workout.name, countLabel(workout.slots.length, 'exercise'))),
    h('span', { class: 'plan-row__end plan-row__more' },
      iconButton({ icon: 'ellipsis', label: `More for ${workout.name}`, onClick: () => onMore(workout), focusKey: `more-${workout.id}` })));
}

function rowText(title, sub) {
  return h('span', { class: 'row__text' },
    h('span', { class: 'row__title' }, title),
    h('span', { class: 'row__sub' }, sub));
}
