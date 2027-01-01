// Split — the Plan tab (SPEC §3 Plan, DESIGN §8 Plan): the routines list
// with Active switches, Solo workouts under it (phase 15), and the routine
// editor (name, the planned week's
// muscle strip, the Progression rule, workouts, workouts per week). The
// workout editor (#/plan/<routineId>/<workoutId>) is in workout.js.
// Every edit is a pure function in js/plan.js, and the strip's counts come
// from js/muscles.js; this file draws and wires.

import { workoutEmoji } from '../emoji.js';
import { exerciseIndex } from '../library.js';
import { createRoutine, createWorkout, makeIds, PER_WEEK_LIMITS } from '../model.js';
import {
  cleanName, findRoutine, findWorkout, addRoutine, renameRoutine, setRoutineActive, setRoutineRule, deleteRoutine, moveRoutine,
  canMoveRoutine, reorderRoutines, addWorkout, renameWorkout, duplicateWorkout, deleteWorkout, moveWorkout, reorderWorkouts, canMove, cardioWorkout,
  workoutsPerWeek, perWeekChoice, setRoutinePerWeek, PICKER_RULES, isSolo, soloRoutine, ensureSolo, planRoutines, cardWorkouts,
} from '../plan.js';
import { plannedWeeklySets, zoneVolume } from '../muscles.js';
import { cardioActivities, cardioTarget } from '../session.js';
import { parseDecimal } from '../units.js';
import {
  h, button, iconButton, pageNameField, stepper, quickOption, switchControl, sectionLabel, emptyState, screenHeader,
  list, listRow, actionSheet, confirmSheet, nameSheet, cardioLine, icon,
} from './components.js';
import { addCardioSheet } from './cardio-sheet.js';
import { builtInNow, loadBuiltIn } from './library-sheet.js';
import { planStrip } from './muscles.js';
import { sortable } from './sortable.js';
import { ruleSheet, ruleLabel, RULE_LABELS, RULE_LINES } from './rule-sheet.js';
import { workoutEditor } from './workout.js';

// "No workouts", "1 workout", "4 workouts".
export function countLabel(n, noun) {
  if (n === 0) return `No ${noun}s`;
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

const isNamed = (v) => cleanName(v) !== '';

// The Plan screen for a route: { header, content }, or { redirect } for a
// routine or workout that doesn't exist (deleted, or a stale link). Solo
// workouts have no editor page of their own, so #/plan/<soloId> goes to
// Plan, where their section is.
//   store: the app store, or null while it loads
//   ids:   id helper for new routines, workouts and slots (tests pass fixed ids)
export function planView(route, store, { ids = makeIds() } = {}) {
  const [routineId, workoutId, extra] = route.params;
  if (extra !== undefined) return { redirect: '#/plan' };
  if (workoutId !== undefined) return workoutEditor({ routineId, workoutId, store, ids });
  if (routineId === undefined) return routinesList(store, ids);
  if (!store) return { header: screenHeader({ title: 'Routine', back: '#/plan' }), content: null };
  const routine = findRoutine(store.state.config.routines, routineId);
  if (!routine || isSolo(routine)) return { redirect: '#/plan' };
  return routineEditor(routine, store, ids);
}

// ── Routines list ───────────────────────────────────────────────────

function routinesList(store, ids) {
  const routines = planRoutines(store?.state.config.routines ?? []);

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

  const content = [
    h('section', { class: 'section' }, routines.length === 0
      ? emptyState({
        title: 'No routines',
        line: 'Make one to plan your week.',
        action: { label: 'New routine', onClick: newRoutine, focusKey: 'new-routine-empty' },
      })
      : routinesUl(routines, store)),
    soloSection(store, ids),
  ];
  return { header, content };
}

// Solo workouts (DESIGN §8 Plan [15]): the label with its count, the
// workouts as in the routine editor, then Add workout and Add cardio. With
// none yet, only the label (no count) and the pair. The first one added
// makes the container (plan.ensureSolo).
function soloSection(store, ids) {
  const solo = soloRoutine(store.state.config.routines);
  const workouts = solo?.workouts ?? [];
  const edits = workoutEdits(store, ids, () => {
    const routines = ensureSolo(store.state.config.routines, ids);
    return { routines, routineId: soloRoutine(routines).id };
  });
  const cardioOf = solo ? cardioLineFor(solo, store) : () => null;
  return h('section', { class: 'section' },
    sectionLabel('Solo workouts', workouts.length > 0 ? String(workouts.length) : null),
    workouts.length > 0 && workoutsUl(solo, store, 'Solo workouts', (workout) => edits.menu(solo.id, workout), cardioOf),
    addPair(edits, { solo: true }));
}

// Add workout and Add cardio, white keys stacked full width, apart from the
// grid above (DESIGN §8 Plan [15] [18] [20]). Their focus keys say whose
// they are, so Plan's pair and a routine editor's never share one.
function addPair(edits, { solo = false } = {}) {
  const key = solo ? 'solo-' : '';
  return h('div', { class: 'plan-add plan-add--pair' },
    button({ label: 'Add workout', variant: 'outline', icon: 'plus', onClick: edits.newWorkout, focusKey: `${key}add-workout` }),
    button({ label: 'Add cardio', variant: 'outline', icon: 'activity', onClick: edits.newCardio, focusKey: `${key}add-cardio` }));
}

// The workout list's edits, shared by the routine editor and Solo workouts:
// New workout, Add cardio (a workout named after the activity, added at the
// end; focus then goes to its row's ⋯) and each row's ⋯ menu.
//   place(): { routines, routineId }, the routines to add to and whose
//            workouts these are, or null when the routine is gone. Read
//            after each sheet closes, since the plan may have changed.
function workoutEdits(store, ids, place) {
  const routines = () => store.state.config.routines;
  const save = (next) => { if (next !== routines()) store.saveConfig({ routines: next }); };

  async function newWorkout() {
    const name = await nameSheet({ title: 'New workout', placeholder: 'Workout name', confirm: 'Add', valid: isNamed });
    const at = name !== null && place();
    if (!at) return;
    save(addWorkout(at.routines, at.routineId, createWorkout(ids, { name })));
  }

  async function newCardio() {
    const exercises = exerciseIndex(await loadBuiltIn(), store.state.config.customExercises);
    const result = await addCardioSheet({ activities: cardioActivities({ exercises, sessions: store.sessions() }) });
    const at = result && place();
    if (!at) return;
    const names = findRoutine(at.routines, at.routineId)?.workouts.map((w) => w.name) ?? [];
    const workout = cardioWorkout(ids, { ...result, names });
    save(addWorkout(at.routines, at.routineId, workout));
    document.querySelector(`[data-focus-key="${CSS.escape(`more-${workout.id}`)}"]`)?.focus({ preventScroll: true });
  }

  async function menu(routineId, workout) {
    const list = findRoutine(routines(), routineId)?.workouts ?? [];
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
      if (name !== null) save(renameWorkout(routines(), routineId, workout.id, name));
    } else if (choice === 'duplicate') {
      save(duplicateWorkout(routines(), routineId, workout.id, ids));
    } else if (choice === 'up' || choice === 'down') {
      save(moveWorkout(routines(), routineId, workout.id, choice === 'up' ? -1 : 1));
    } else if (choice === 'delete') {
      const n = workout.slots.length;
      const ok = await confirmSheet({
        title: `Delete "${workout.name}"?`,
        line: n === 0 ? 'This can\'t be undone.' : `${countLabel(n, 'exercise')} will be deleted with it.`,
        confirm: 'Delete',
      });
      if (ok) save(deleteWorkout(routines(), routineId, workout.id));
    }
  }

  return { newWorkout, newCardio, menu };
}

// The routines, a card each, dragged into order by their grips (DESIGN §8
// Plan [16] [20]). A drop saves the whole order at once; the save re-renders
// the list. role="list" because Safari stops calling a <ul> a list once its
// bullets are gone.
function routinesUl(routines, store) {
  const grip = routines.length > 1;
  return sortableList(
    h('ul', { class: 'list', role: 'list', 'aria-label': 'Routines' },
      routines.map((r) => routineCard(r, store, { grip }))),
    store,
    {
      grip,
      nameOf: (id) => findRoutine(store.state.config.routines, id)?.name ?? '',
      reorder: (all, ids) => reorderRoutines(all, ids),
    },
  );
}

// A routine's workouts, in the routine editor or Solo workouts: cards, two
// per row, dragged into order the same way (DESIGN §8 Plan [16] [20]).
// role="list" as above. Until the library lands (app.js re-renders then),
// only a chosen emoji shows, as on Train.
function workoutsUl(routine, store, label, onMore, cardioOf) {
  const grip = routine.workouts.length > 1;
  const builtIn = builtInNow();
  const exercises = builtIn && exerciseIndex(builtIn, store.state.config.customExercises);
  return sortableList(
    h('ul', { class: 'plan-cards', role: 'list', 'aria-label': label },
      routine.workouts.map((w) => workoutCard(routine, w, onMore, cardioOf, { grip, emoji: workoutEmoji(w, exercises) }))),
    store,
    {
      grip,
      nameOf: (id) => findWorkout(store.state.config.routines, routine.id, id)?.name ?? '',
      reorder: (all, ids) => reorderWorkouts(all, routine.id, ids),
    },
  );
}

// Wire a Plan list's grips (js/ui/sortable.js). reorder(routines, ids) is
// the pure edit; a drop that changes nothing saves nothing.
function sortableList(ul, store, { grip, nameOf, reorder }) {
  if (!grip) return ul;
  sortable(ul, {
    handle: '.plan-row__grip',
    nameOf,
    onDrop: (ids) => {
      const all = store.state.config.routines;
      const next = reorder(all, ids);
      if (next !== all) store.saveConfig({ routines: next });
    },
  });
  return ul;
}

// The grip at a row's leading edge: a real button, so it can be focused
// and moved with the arrow keys; a press-and-drag moves the row.
function gripButton(name, focusKey) {
  return h('button', {
    type: 'button',
    class: 'plan-row__grip',
    'aria-label': `Reorder ${name}`,
    'data-focus-key': focusKey,
  }, icon('grip-vertical', 'lg'));
}

// The name and sub line, with a switch at the trailing edge, then a line
// per workout (DESIGN §8 Plan [20]). A tap anywhere but the grip and the
// switch opens the editor. With more than one routine, a grip at the leading
// edge drags the card into order. An inactive routine says "Off".
function routineCard(routine, store, { grip = false } = {}) {
  const sub = [
    !routine.active && 'Off',
    countLabel(routine.workouts.length, 'workout'),
    ruleLabel(routine.rule),
  ].filter(Boolean).join(' · ');
  const link = h('a', {
    class: 'plan-row__link',
    href: `#/plan/${encodeURIComponent(routine.id)}`,
    'data-focus-key': `routine-${routine.id}`,
  }, rowText(routine.name, sub));
  const toggle = switchControl({
    label: `Active: ${routine.name}`,
    checked: routine.active,
    focusKey: `active-${routine.id}`,
    onChange: (active) => store.saveConfig({ routines: setRoutineActive(store.state.config.routines, routine.id, active) }),
  });
  return h('li', { class: ['plan-row routine-card', !routine.active && 'routine-card--off'], 'data-id': routine.id },
    grip && gripButton(routine.name, `grip-${routine.id}`),
    link, h('span', { class: 'plan-row__end' }, toggle),
    routineWorkouts(routine, store));
}

// What's in the routine: each workout's name, and "7 exercises" or its
// cardio line. Only text, so a tap on it opens the routine like the rest of
// the card.
function routineWorkouts(routine, store) {
  const { shown, more } = cardWorkouts(routine.workouts);
  if (shown.length === 0) return h('p', { class: 'routine-card__lines row__sub' }, 'Add the days you train.');
  const cardioOf = cardioLineFor(routine, store);
  return h('ul', { class: 'routine-card__lines', role: 'list', 'aria-label': `Workouts in ${routine.name}` },
    shown.map((workout) => h('li', { class: 'routine-card__line' },
      h('span', { class: 'routine-card__workout' }, workout.name),
      cardioOf(workout) ?? h('span', { class: 'row__sub' }, countLabel(workout.slots.length, 'exercise')))),
    more > 0 && h('li', { class: 'row__sub' }, `+${more} more`));
}

// ── Routine editor ──────────────────────────────────────────────────

function routineEditor(routine, store, ids) {
  const routines = () => store.state.config.routines;
  const current = () => findRoutine(routines(), routine.id);
  const save = (next) => store.saveConfig({ routines: next });

  // Move up / Move down reorder Plan's list, and so Train (DESIGN §8 Plan
  // [15]). The ⋯ keeps its focus key, so focus comes back to it.
  async function routineMenu() {
    const all = routines();
    const choice = await actionSheet({
      title: current()?.name ?? routine.name,
      actions: [
        { id: 'up', label: 'Move up', icon: 'arrow-up', disabled: !canMoveRoutine(all, routine.id, -1) },
        { id: 'down', label: 'Move down', icon: 'arrow-down', disabled: !canMoveRoutine(all, routine.id, 1) },
        { id: 'delete', label: 'Delete routine', icon: 'trash-2', danger: true },
      ],
    });
    if (choice === 'up' || choice === 'down') {
      const next = moveRoutine(routines(), routine.id, choice === 'up' ? -1 : 1);
      if (next !== routines()) save(next);
      return;
    }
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

  // Workouts are added to this routine while it exists.
  const edits = workoutEdits(store, ids, () => (current() ? { routines: routines(), routineId: routine.id } : null));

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
  const cardioOf = cardioLineFor(routine, store);
  const content = [
    h('div', { class: 'form form--page' }, nameField),
    plannedWeek(routine, store.state.config.customExercises),
    h('section', { class: 'section' },
      list([listRow({
        title: 'Progression', sub: ruleLabel(routine.rule), chevron: true, onClick: pickRule, focusKey: 'routine-rule',
      })], { label: 'Progression' })),
    h('section', { class: 'section' },
      sectionLabel('Workouts', workouts.length > 0 ? String(workouts.length) : null),
      // Empty: the card keeps its Add workout, and Add cardio sits under it.
      workouts.length === 0
        ? [
          emptyState({
            title: 'No workouts',
            line: 'Add the days you train.',
            action: { label: 'Add workout', onClick: edits.newWorkout, focusKey: 'add-workout' },
          }),
          h('div', { class: 'plan-add' },
            button({ label: 'Add cardio', variant: 'outline', icon: 'activity', block: true, onClick: edits.newCardio, focusKey: 'add-cardio' })),
        ]
        : [
          workoutsUl(routine, store, 'Workouts', (workout) => edits.menu(routine.id, workout), cardioOf),
          addPair(edits),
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

// A workout's cardio line (DESIGN §8 Plan [15]), as its Train card reads
// it, or null for any other workout. Until the library lands (app.js
// re-renders then) every row shows its exercise count, as on Train.
function cardioLineFor(routine, store) {
  const builtIn = builtInNow();
  if (!builtIn) return () => null;
  const exercises = exerciseIndex(builtIn, store.state.config.customExercises);
  const sessions = store.sessions();
  const { settings } = store.state.config;
  return (workout) => {
    const target = cardioTarget({ routine, workout, exercises, sessions, settings });
    return target && cardioLine(target, { tag: 'span', className: 'row__sub' });
  };
}

// The emoji, the grip and ⋯ on top; the name and "6 exercises" (or "Run ·
// 30:00" for a cardio-only workout) under them. A tap anywhere but the grip
// and ⋯ opens the workout editor. The emoji is a picture here: it's changed
// on Train or in the workout editor. With only one workout there's no grip.
function workoutCard(routine, workout, onMore, cardioOf, { grip = false, emoji = '' } = {}) {
  return h('li', { class: 'plan-row plan-card', 'data-id': workout.id },
    h('span', { class: 'emoji-tile emoji-tile--flat', 'aria-hidden': 'true' }, emoji),
    grip && gripButton(workout.name, `grip-${workout.id}`),
    h('a', {
      class: 'plan-row__link',
      href: `#/plan/${encodeURIComponent(routine.id)}/${encodeURIComponent(workout.id)}`,
      'data-focus-key': `workout-${workout.id}`,
    }, rowText(workout.name, cardioOf(workout) ?? countLabel(workout.slots.length, 'exercise'))),
    h('span', { class: 'plan-row__end plan-row__more' },
      iconButton({ icon: 'ellipsis', label: `More for ${workout.name}`, onClick: () => onMore(workout), focusKey: `more-${workout.id}` })));
}

// sub: text, or a node that is its own .row__sub (the cardio line).
function rowText(title, sub) {
  return h('span', { class: 'row__text' },
    h('span', { class: 'row__title' }, title),
    typeof sub === 'string' ? h('span', { class: 'row__sub' }, sub) : sub);
}
