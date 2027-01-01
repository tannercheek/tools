// Split — the workout editor, #/plan/<routineId>/<workoutId> (SPEC §3
// Plan, DESIGN §8 Workout editor): the emoji and the name, the whole
// routine's planned week as a muscle strip (none for a solo workout, which
// has no week), the exercise list with superset badges, each slot's ⋯ menu,
// Add exercise (the Library sheet) and the Exercise settings sheet (plan,
// rule override, effort target, increment, rest, set type).
// Every edit is a pure function in js/plan.js, and the strip's counts come
// from js/muscles.js; this file draws and wires.

import { workoutEmoji } from '../emoji.js';
import { exerciseIndex, exerciseDetails, muscleLabel } from '../library.js';
import { plannedWeeklySets, zoneVolume } from '../muscles.js';
import {
  findRoutine, findWorkout, isSolo, renameWorkout, slotFor, addSlots, removeSlot, moveSlot, canMoveSlot,
  supersetWithNext, canSupersetWithNext, ungroup, updateSlot, supersetLabels, slotTarget,
  slotFields, slotRuleChoices, slotSetType, fitRepRange, repTargetChanges, incrementChanges, restChanges, formatRest, parseRest,
  SLOT_LIMITS,
} from '../plan.js';
import { blocksOf, EFFORT_VALUES } from '../session.js';
import { resolveRule, incrementFor, repRange, effortTargetFor, effortRepRange, DEFAULT_EFFORT_TARGET } from '../targets.js';
import {
  displayWeight, formatWeight, formatTime, formatEffort, parseTime, WEIGHT_STEP, INCREMENT_STEP,
} from '../units.js';
import {
  h, icon, card, nextId, button, iconButton, pageNameField, stepper, quickOption, QUICK_STEPS, sectionLabel, emptyState,
  screenHeader, list, listRow, openSheet, actionSheet, segmented, switchRow, effortPicker, tag,
} from './components.js';
import { minutesStepper } from './cardio-sheet.js';
import { changeEmoji, emojiTile } from './emoji-sheet.js';
import { openLibrary, builtInNow, loadInstructions } from './library-sheet.js';
import { planStrip, exerciseFigure, muscleSwatch, EXERCISE_LEVELS } from './muscles.js';
import { ruleSheet, ruleLabel, RULE_LABELS, RULE_LINES } from './rule-sheet.js';

const enc = encodeURIComponent;

// { header, content }, or { redirect } when the routine or workout is gone.
// A solo workout's Back goes to Plan, since Solo workouts have no editor
// page (DESIGN §8 Plan [15]).
export function workoutEditor({ routineId, workoutId, store, ids }) {
  const routines = () => store?.state.config.routines ?? [];
  const routine = findRoutine(routines(), routineId);
  const solo = isSolo(routine);
  const back = solo ? '#/plan' : `#/plan/${enc(routineId)}`;
  if (!store) return { header: screenHeader({ title: 'Workout', back }), content: null };
  if (!routine) return { redirect: '#/plan' };
  const workout = findWorkout(routines(), routineId, workoutId);
  if (!workout) return { redirect: back };

  const current = () => findWorkout(routines(), routineId, workoutId);
  const save = (next) => { if (next !== routines()) store.saveConfig({ routines: next }); };
  // The kicker says where this workout lives (DESIGN §8 Plan).
  const where = solo ? 'Solo workouts' : routine.name;
  const header = screenHeader({ title: workout.name, kicker: `Workout · ${where}`, truncateKicker: true, back });

  // The list needs each exercise's name and kind. app.js loads the library
  // at boot and re-renders when it lands.
  const builtIn = builtInNow();
  if (!builtIn) return { header, content: null };
  const exercises = exerciseIndex(builtIn, store.state.config.customExercises);
  const exerciseOf = (id) => exercises.get(id) ?? { id, name: id, kind: 'weighted' };
  const { units, effort: effortSetting } = store.state.config.settings;

  // The same tile and sheet as Train's cards (SPEC §3 Plan, phase 20).
  const emojiOf = (w) => workoutEmoji(w, exercises);
  const tile = emojiTile({
    workout,
    emoji: emojiOf(workout),
    onChange: () => changeEmoji({ store, routineId, workoutId, emojiOf }),
  });

  const nameField = pageNameField({
    value: workout.name,
    placeholder: 'Workout name',
    focusKey: 'workout-name',
    heading: header.querySelector('.screen-head__title'),
    saved: () => current()?.name ?? workout.name,
    onSave: (v) => {
      const next = renameWorkout(routines(), routineId, workoutId, v);
      if (next === routines()) return;
      store.saveConfig({ routines: next }, { silent: true });
      // No re-render, and the default emoji can depend on the name.
      const renamed = current();
      tile.show(renamed.name, emojiOf(renamed));
    },
  });

  async function addExercises() {
    const picked = await openLibrary({ store, ids });
    if (picked.length === 0) return;
    // Custom exercises made in the sheet are in the store by now.
    const known = exerciseIndex(builtIn, store.state.config.customExercises);
    const slots = picked.map((id) => slotFor(ids, known.get(id) ?? { id, kind: 'weighted' }));
    save(addSlots(routines(), routineId, workoutId, slots));
  }

  async function settings(slot) {
    const exercise = exerciseOf(slot.exerciseId);
    const routine = findRoutine(routines(), routineId);
    const { defaultRest } = store.state.config.settings;
    const changes = await slotSheet({ slot, exercise, routine, units, effortSetting, defaultRest });
    if (changes) save(updateSlot(routines(), routineId, workoutId, slot.id, changes, { kind: exercise.kind }));
  }

  async function slotMenu(slot) {
    const slots = current()?.slots ?? [];
    const now = slots.find((s) => s.id === slot.id) ?? slot;
    const choice = await actionSheet({
      title: exerciseOf(slot.exerciseId).name,
      actions: [
        { id: 'settings', label: 'Settings', icon: 'settings' },
        { id: 'up', label: 'Move up', icon: 'arrow-up', disabled: !canMoveSlot(slots, slot.id, -1) },
        { id: 'down', label: 'Move down', icon: 'arrow-down', disabled: !canMoveSlot(slots, slot.id, 1) },
        canSupersetWithNext(slots, slot.id) && { id: 'superset', label: 'Superset with next', icon: 'link' },
        now.group !== null && { id: 'ungroup', label: 'Ungroup', icon: 'unlink' },
        { id: 'remove', label: 'Remove', icon: 'trash-2', danger: true },
      ].filter(Boolean),
    });
    if (choice === 'settings') settings(now);
    else if (choice === 'up' || choice === 'down') save(moveSlot(routines(), routineId, workoutId, slot.id, choice === 'up' ? -1 : 1));
    else if (choice === 'superset') save(supersetWithNext(routines(), routineId, workoutId, slot.id, ids));
    else if (choice === 'ungroup') save(ungroup(routines(), routineId, workoutId, slot.id));
    else if (choice === 'remove') save(removeSlot(routines(), routineId, workoutId, slot.id));
  }

  const { slots } = workout;
  const labels = supersetLabels(slots);
  const row = (slot) => {
    const exercise = exerciseOf(slot.exerciseId);
    return slotRow(slot, {
      exercise, label: labels.get(slot.id), units, effortSetting, rule: resolveRule({ slot, routine, exercise }),
      onOpen: settings, onMore: slotMenu,
    });
  };
  const content = [
    h('div', { class: 'form form--page form--emoji' }, tile, nameField),
    !solo && planStrip(zoneVolume(plannedWeeklySets(routine, (id) => exercises.get(id)))),
    h('section', { class: 'section' },
      sectionLabel('Exercises', slots.length > 0 ? String(slots.length) : null),
      slots.length === 0
        ? emptyState({
          title: 'No exercises',
          line: 'Pick from the library.',
          action: { label: 'Add exercise', onClick: addExercises, focusKey: 'add-exercise' },
        })
        : [
          h('ul', { class: 'list', 'aria-label': 'Exercises' }, blocksOf(slots).map((block) => (block.length === 1
            ? row(block[0])
            : h('li', { class: 'plan-group' },
              h('ul', { class: 'plan-group__list', 'aria-label': `Superset ${labels.get(block[0].id).replace(/\d+$/, '')}` },
                block.map(row)))))),
          h('div', { class: 'plan-add' },
            button({ label: 'Add exercise', variant: 'outline', icon: 'plus', block: true, onClick: addExercises, focusKey: 'add-exercise' })),
        ]),
  ];
  return { header, content };
}

// Set types as the editor names them: the sheet's choices and the rows'
// tags (DESIGN §8).
const SET_TYPE_LABELS = { normal: 'Normal', drop: 'Drop set', myo: 'Myo-reps' };
const SET_TYPE_TAGS = { drop: 'Drop', myo: 'Myo' };

// [A1] name / "3 × 5 · 95 lb" or "3 sets · RPE 8", then a Drop or Myo tag
// for a typed slot [⋯]. A tap on the row opens its settings; the ⋯ has its
// own target.
function slotRow(slot, { exercise, label, units, effortSetting, rule, onOpen, onMore }) {
  const parts = slotTarget(slot, exercise, units, rule, effortSetting);
  const type = slotSetType(slot, exercise);
  const target = h('span', { class: 'row__sub slot-target' }, parts.map((p, i) => [
    i > 0 && h('span', { class: 'num' }, ' · '),
    p.unit && p.unitFirst && h('span', { class: 'unit unit--first' }, p.unit),
    h('span', { class: 'num' }, p.num),
    p.unit && !p.unitFirst && h('span', { class: 'unit' }, p.unit),
  ]));
  // Spoken with spaces between values and units ("RPE 8", "95 lb"), then
  // the set type's full name.
  const spoken = [
    ...parts.map((p) => {
      if (!p.unit) return p.num;
      return p.unitFirst ? `${p.unit} ${p.num}` : `${p.num} ${p.unit}`;
    }),
    type && SET_TYPE_LABELS[type],
  ].filter(Boolean).join(' · ');
  return h('li', { class: 'plan-row' },
    label && h('span', { class: 'badge num', 'aria-hidden': 'true' }, label),
    h('button', {
      type: 'button',
      class: 'plan-row__link',
      'aria-label': `${label ? `${label}, ` : ''}${exercise.name}, ${spoken}. Settings`,
      'data-focus-key': `slot-${slot.id}`,
      onClick: () => onOpen(slot),
    }, h('span', { class: 'row__text' },
      h('span', { class: 'row__title' }, exercise.name),
      type
        ? h('span', { class: 'slot-sub' }, target, tag({ text: SET_TYPE_TAGS[type], small: true }))
        : target)),
    h('span', { class: 'plan-row__end plan-row__more' },
      iconButton({ icon: 'ellipsis', label: `More for ${exercise.name}`, onClick: () => onMore(slot), focusKey: `more-${slot.id}` })));
}

// ── Exercise settings: the exercise (phase 12) ──────────────────────

// The muscles card (DESIGN §8 Plan [12]): the small figure, a Primary and a
// Secondary line, then "Barbell · Compound · Push". Not a button. Without
// data/body.js the text fills the card; with nothing to show, no card.
function exerciseCard(exercise) {
  const { primary, secondary, facts } = exerciseDetails(exercise);
  if (primary.length === 0 && secondary.length === 0 && facts.length === 0) return null;
  // "Shoulders, triceps"
  const names = (muscles) => muscleLabel(muscles.join(', '));
  // The names go under their role: beside it, they'd break inside words at
  // 360px next to the figure.
  const line = (label, level, muscles) => muscles.length > 0 && h('div', { class: 'exercise-info__line' },
    h('dt', { class: 'exercise-info__role' }, muscleSwatch(level), label),
    h('dd', { class: 'exercise-info__names' }, names(muscles)));
  return card({ dense: true, className: 'exercise-info' },
    exerciseFigure({ primary, secondary }),
    h('div', { class: 'exercise-info__text' },
      (primary.length > 0 || secondary.length > 0) && h('dl', { class: 'exercise-info__muscles' },
        line('Primary', EXERCISE_LEVELS.primary, primary),
        line('Secondary', EXERCISE_LEVELS.secondary, secondary)),
      facts.length > 0 && h('p', { class: 'exercise-info__facts' }, facts.join(' · '))));
}

// How to: a disclosure row over the numbered steps, closed at first.
//   open:     whether it starts open (kept across the sheet's redraws)
//   onToggle: (open) → remember it
function howTo(steps, { open, onToggle }) {
  const id = nextId('how-to');
  const chevron = () => icon(open ? 'chevron-up' : 'chevron-down', 'md');
  const stepList = h('ol', { class: 'how-to__steps', id, hidden: !open }, steps.map((s) => h('li', {}, s)));
  const toggle = h('button', {
    type: 'button',
    class: 'how-to__toggle',
    'aria-expanded': String(open),
    'aria-controls': id,
    'data-focus-key': 'how-to',
    onClick: () => {
      open = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.lastElementChild.replaceWith(chevron());
      stepList.hidden = !open;
      onToggle(open);
    },
  }, h('span', {}, 'How to'), chevron());
  return h('section', { class: 'how-to' }, toggle, stepList);
}

// The Exercise settings sheet: the exercise's muscles card, a stepper per
// field (plan.slotFields, by kind and the rule the slot ends up using), the
// Rule row, How to when the library has steps, and Save.
// Resolves the changed fields for updateSlot, or null when closed without
// saving. Picking a rule redraws the sheet, since it changes the fields
// (Rep range under Double, Increment under a rule that adds weight). Rep
// target and Track weight, under Effort target, swap only their own fields.
// Weights show and save in the current units; left alone, a start weight
// or increment keeps the unit it was saved in.
function slotSheet({ slot, exercise, routine, units, effortSetting, defaultRest }) {
  return new Promise((resolve) => {
    const changes = {};
    const draft = () => ({ ...slot, ...changes });
    const whole = (text) => {
      const n = Number(String(text ?? '').trim());
      return String(text ?? '').trim() !== '' && Number.isFinite(n) ? Math.round(n) : null;
    };

    // The range's two ends (Double, or an effort's rep target): moving one past the other moves the other too.
    function repRangeFields() {
      const range = repRange(draft()) ?? { min: SLOT_LIMITS.reps.min, max: SLOT_LIMITS.reps.min };
      const steppers = {};
      const moved = (end) => (v) => {
        const now = { min: steppers.min.getValue(), max: steppers.max.getValue(), [end]: v };
        const fit = fitRepRange(now, end);
        steppers.min.setValue(fit.min);
        steppers.max.setValue(fit.max);
        changes.repMin = fit.min;
        changes.repMax = fit.max;
      };
      for (const [end, label] of [['min', 'Min reps'], ['max', 'Max reps']]) {
        steppers[end] = stepper({
          label, name: label.toLowerCase(), value: range[end], ...SLOT_LIMITS.reps, inputmode: 'numeric', parse: whole,
          onChange: moved(end),
        });
      }
      return [steppers.min, steppers.max];
    }

    async function pickRule() {
      const fallback = resolveRule({ slot: null, routine, exercise });
      const picked = await ruleSheet({
        title: 'Rule',
        selected: draft().rule ?? null,
        choices: [
          { id: null, label: 'Same as routine', line: ruleLabel(fallback) },
          ...slotRuleChoices(exercise.kind).map((id) => ({ id, label: RULE_LABELS[id], line: RULE_LINES[id] })),
        ],
      });
      if (picked === undefined) return;
      changes.rule = picked;
      render();
      sheet.dialog.querySelector('[data-focus-key="slot-rule"]')?.focus();
    }

    // Effort target (DESIGN §8): RPE / RIR, then that scale's picker with
    // the target selected: the slot's own, else the Settings default
    // (targets.effortTargetFor). Picking a value saves it as the slot's own.
    // Switching the scale starts from that scale's default (RPE 8, 2 RIR).
    function effortField() {
      const holder = h('div', { class: 'effort-target__pick' });
      const pick = () => {
        const { scale, value } = effortTargetFor(draft(), { effort: effortSetting });
        holder.replaceChildren(effortPicker({
          scale,
          values: EFFORT_VALUES[scale],
          selected: value,
          required: true,
          format: (v) => formatEffort({ scale, value: v }),
          onChange: (v) => { changes.effortTarget = { scale, value: v }; },
        }));
      };
      const field = segmented({
        label: 'Effort target',
        options: [{ value: 'rpe', label: 'RPE' }, { value: 'rir', label: 'RIR' }],
        value: effortTargetFor(draft(), { effort: effortSetting }).scale,
        onChange: (scale) => {
          changes.effortTarget = { ...DEFAULT_EFFORT_TARGET[scale] };
          pick();
        },
      });
      pick();
      field.append(holder);
      return field;
    }

    // Rest: the slot's own (0 is Off), or the Settings default (null).
    // Stepping or typing to the default is no override (plan.restChanges),
    // and "Default (2:00)" goes back to it. The Off chip is always the
    // slot's own Off, even when the default is Off too, so it stays Off if
    // the default changes.
    function restField() {
      const value = () => draft().rest ?? null;
      const mark = () => {
        reset.setAttribute('aria-pressed', String(value() === null));
        off.setAttribute('aria-pressed', String(value() === 0));
      };
      const choose = (own) => () => {
        changes.rest = own;
        rest.setValue(own ?? defaultRest);
        mark();
      };
      const reset = quickOption({ label: `Default (${formatRest(defaultRest)})`, onClick: choose(null) });
      const off = quickOption({ label: formatRest(0), ariaLabel: 'Rest off', onClick: choose(0) });
      const rest = stepper({
        label: 'Rest', name: 'rest', value: value() ?? defaultRest, ...SLOT_LIMITS.rest,
        format: formatRest, parse: parseRest, inputmode: 'numeric',
        onChange: (v) => {
          Object.assign(changes, restChanges(v, defaultRest));
          mark();
        },
      });
      mark();
      rest.append(h('div', { class: 'quick-chips' }, reset, off));
      return rest;
    }

    // Set type (DESIGN §8): Normal / Drop set / Myo-reps, then Use on
    // (Last set / All sets) for Drop and Myo only. Use on is redrawn on a
    // type change, so it shows what will be saved: the slot's own, else
    // Last set. Normal clears both (plan.withSettings).
    function setTypeField() {
      const useOnField = () => {
        const field = segmented({
          label: 'Use on',
          options: [{ value: 'last', label: 'Last set' }, { value: 'all', label: 'All sets' }],
          value: draft().setTypeOn ?? 'last',
          focusKey: 'set-type-on',
          onChange: (on) => { changes.setTypeOn = on; },
        });
        field.hidden = !draft().setType;
        return field;
      };
      let useOn = useOnField();
      const type = segmented({
        label: 'Set type',
        options: Object.entries(SET_TYPE_LABELS).map(([value, label]) => ({ value, label })),
        value: draft().setType ?? 'normal',
        focusKey: 'set-type',
        onChange: (picked) => {
          changes.setType = picked === 'normal' ? null : picked;
          if (picked === 'normal') delete changes.setTypeOn;
          const next = useOnField();
          useOn.replaceWith(next);
          useOn = next;
        },
      });
      return [type, useOn];
    }

    const fields = {
      sets: () => stepper({
        label: 'Sets', name: 'sets', value: draft().sets, ...SLOT_LIMITS.sets, inputmode: 'numeric', parse: whole,
        onChange: (v) => { changes.sets = v; },
      }),
      reps: () => stepper({
        label: 'Reps', name: 'reps', value: draft().reps ?? null, ...SLOT_LIMITS.reps, inputmode: 'numeric', parse: whole,
        onChange: (v) => { changes.reps = v; },
      }),
      repRange: repRangeFields,
      effortTarget: effortField,
      // Rep target and Track weight (DESIGN §8 [19]): each switch changes
      // which fields show.
      repTarget: () => switchRow({
        label: 'Rep target',
        checked: effortRepRange(draft()) !== null,
        focusKey: 'rep-target',
        onChange: (on) => {
          Object.assign(changes, repTargetChanges(draft(), on, exercise));
          syncFields();
        },
      }),
      trackWeight: () => switchRow({
        label: 'Track weight',
        checked: draft().noWeight !== true,
        focusKey: 'track-weight',
        onChange: (on) => {
          changes.noWeight = !on;
          syncFields();
        },
      }),
      // Under Effort target the reps only pre-fill the first session.
      startReps: () => stepper({
        label: 'Start reps', name: 'start reps', value: draft().reps ?? null, ...SLOT_LIMITS.reps,
        inputmode: 'numeric', parse: whole,
        onChange: (v) => { changes.reps = v; },
      }),
      seconds: () => stepper({
        label: 'Time', name: 'time', value: draft().seconds ?? null, ...SLOT_LIMITS.seconds,
        format: formatTime, parse: parseTime, inputmode: 'numeric', quick: QUICK_STEPS.time,
        onChange: (v) => { changes.seconds = v; },
      }),
      minutes: () => minutesStepper({
        value: draft().seconds === undefined ? null : Math.round(draft().seconds / 60),
        onChange: (v) => { changes.seconds = v * 60; },
      }),
      startWeight: () => stepper({
        label: exercise.kind === 'bodyweight' ? 'Added weight' : 'Start weight',
        name: exercise.kind === 'bodyweight' ? 'added weight' : 'start weight',
        unit: units, step: WEIGHT_STEP[units], ...SLOT_LIMITS.startWeight,
        value: displayWeight(draft().startWeight, draft().startUnit, units),
        format: (v) => formatWeight(v, units), quick: QUICK_STEPS[units],
        onChange: (v) => { changes.startWeight = v; changes.startUnit = units; },
      }),
      rule: () => list([listRow({
        title: 'Rule',
        sub: draft().rule ? ruleLabel(draft().rule) : 'Same as routine',
        chevron: true,
        onClick: pickRule,
        focusKey: 'slot-rule',
      })], { label: 'Rule' }),
      // Showing the region's default is no override (plan.incrementChanges).
      increment: () => stepper({
        label: 'Increment', name: 'increment', unit: units,
        step: INCREMENT_STEP[units], min: INCREMENT_STEP[units], max: SLOT_LIMITS.increment.max,
        value: incrementFor(draft(), exercise, units),
        format: (v) => formatWeight(v, units), quick: QUICK_STEPS[units],
        onChange: (v) => {
          delete changes.incrementUnit;
          Object.assign(changes, incrementChanges(v, exercise, units));
        },
      }),
      rest: restField,
      setType: setTypeField,
    };

    // How to fills in once data/instructions.json is here (at once after the
    // first time). It goes into a holder, so it never redraws the fields
    // being edited. Its open state lasts across a redraw (a rule change).
    let howToOpen = false;
    let howToHolder = null;
    let steps;
    const fillHowTo = () => {
      if (!howToHolder || !steps?.length) return;
      howToHolder.replaceChildren(howTo(steps, { open: howToOpen, onToggle: (open) => { howToOpen = open; } }));
    };
    loadInstructions().then((all) => {
      steps = all?.[exercise.id];
      fillHowTo();
    });

    // The form shows plan.slotFields' fields, in order. syncFields removes
    // the ones that no longer apply and adds the new ones, leaving the rest
    // alone, so a switch keeps its focus and the sheet its scroll position.
    let form;
    let shown = new Map();   // field → its nodes
    function syncFields() {
      const rule = resolveRule({ slot: draft(), routine, exercise });
      const names = slotFields(exercise.kind, rule, draft());
      for (const [name, nodes] of shown) {
        if (names.includes(name)) continue;
        nodes.forEach((n) => n.remove());
        shown.delete(name);
      }
      let next = null;
      for (const name of names.toReversed()) {
        if (!shown.has(name)) {
          const nodes = [fields[name]()].flat();
          nodes.forEach((n) => form.insertBefore(n, next));
          shown.set(name, nodes);
        }
        next = shown.get(name)[0];
      }
    }

    let sheet;
    function render() {
      form = h('div', { class: 'form' });
      shown = new Map();
      syncFields();
      howToHolder = h('div', { class: 'how-to__holder' });
      fillHowTo();
      const view = {
        title: exercise.name,
        content: [
          exerciseCard(exercise),
          form,
          howToHolder,
        ],
        footer: [button({ label: 'Save', variant: 'primary', block: true, onClick: () => sheet.close({ ...changes }) })],
      };
      if (sheet) sheet.show(view);
      return view;
    }
    sheet = openSheet({
      ...render(),
      className: 'sheet--slot',
      onClose: (result) => resolve(result && Object.keys(result).length > 0 ? result : null),
    });
  });
}
