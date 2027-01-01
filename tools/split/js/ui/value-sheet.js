// Split — the Value sheet (DESIGN §7.3): opens from a set row's value cell
// or the dock, with a stepper per value, "Apply weight to later sets" and, when
// the effort column is on, the effort picker. A drop set or myo-reps also
// lists its parts (phase 9), each value opening its stepper below its row.
//   weighted    weight, reps (reps alone when the exercise doesn't track
//               weight, phase 19)
//   bodyweight  added weight, reps
//   timed       added weight, time
//   cardio      time, then distance or speed (a toggle); time + distance
//               is what's stored, so a speed becomes a distance on Save

import { EFFORT_VALUES, formatEffort } from '../session.js';
import { PART_LIMITS } from '../model.js';
import { addPart, editPart, removePart, followMainWeight, PART_WORDS } from '../set-types.js';
import {
  displayWeight, displayDistance, distanceUnit, formatWeight, formatTime, parseTime,
  formatDistance, formatSpeed, speed, speedUnit, distanceForSpeed, WEIGHT_STEP,
} from '../units.js';
import {
  h, button, iconButton, stepper, segmented, switchRow, effortPicker, QUICK_STEPS, openSheet,
} from './components.js';

const LIMITS = Object.freeze({
  weight: { min: 0, max: 2000 },
  reps: { min: 0, max: 100 },
  seconds: { min: 0, max: 24 * 3600 - 1 },
  distance: { min: 0, max: 1000 },
  speed: { min: 0, max: 100 },
});

// The ± step for a time: 5 s for a hold, a minute for cardio.
const TIME_STEP = Object.freeze({ timed: 5, cardio: 60 });
const DISTANCE_STEP = 0.1;
const SPEED_STEP = 0.1;
// RPE opens centred here, so 7–10 show (DESIGN §7.5).
const RPE_CENTER = 8.5;

// Whole numbers for reps: "8" → 8; blank or anything else → null.
function whole(text) {
  const t = String(text ?? '').trim();
  const n = Number(t);
  return t !== '' && Number.isFinite(n) ? Math.round(n) : null;
}

// Open the sheet for one set.
//   title:      "Set 3 · Overhead press"
//   kind:       the exercise's kind
//   set:        the set as it is now
//   units:      the display unit (settings.units); a new weight or
//               distance saves in it
//   effort:     the effort scale ('rir' | 'rpe') when the column shows, else null
//   cardioShow: the exercise's 'pace' | 'speed', for which entry opens first
//   noWeight:   the entry doesn't track weight (phase 19): no weight for the
//               set or its drops, and nothing to carry to later sets
//   hasLater:   whether later sets could take the weight (shows the switch)
//   ids:        new part ids (model.makeIds), for Add drop / Add mini-set
//   onLog:      given when the set can be logged from here (a session set
//               that isn't logged, DESIGN §7.3 [15]): the footer becomes
//               Save and Save and log. It runs inside the Save and log tap,
//               before the sheet closes (the sound unlocks in a tap).
// Resolves { changes, later, parts, log } with only the values that
// changed (an empty changes object when Save changed nothing), or null
// when closed. `parts` is the typed set's edited parts, or undefined when
// they're as they were. `log` is true when Save and log was tapped.
export function valueSheet({
  title, kind, set, units, effort = null, cardioShow = 'pace', noWeight = false, hasLater = false, ids = null, onLog = null,
}) {
  return new Promise((resolve) => {
    const changes = {};
    let later = true;
    const fields = [];
    const hasWeight = kind !== 'cardio' && !noWeight;
    const parts = set.type && ids ? partsEditor(set, { kind, units, ids, noWeight }) : null;

    if (hasWeight) {
      const added = kind !== 'weighted';
      fields.push(stepper({
        label: added ? 'Added weight' : 'Weight',
        name: added ? 'added weight' : 'weight',
        unit: units,
        step: WEIGHT_STEP[units],
        ...LIMITS.weight,
        value: displayWeight(set.weight, set.unit, units),
        format: (v) => formatWeight(v, units),
        quick: QUICK_STEPS[units],
        // No added weight is blank, not 0 (DESIGN §7.13 shows it as —).
        onChange: (v) => {
          changes.weight = added && v === 0 ? null : v;
          changes.unit = units;
          parts?.mainWeight(changes.weight);
        },
      }));
    }

    if (kind === 'weighted' || kind === 'bodyweight') {
      fields.push(stepper({
        label: 'Reps', name: 'reps', value: set.reps, ...LIMITS.reps,
        inputmode: 'numeric', parse: whole,
        onChange: (v) => { changes.reps = v; },
      }));
    }

    let cardio = null;
    if (kind === 'timed' || kind === 'cardio') {
      const time = timeStepper({
        kind, value: set.seconds,
        onChange: (v) => { changes.seconds = v; cardio?.timeChanged(); },
      });
      fields.push(time);
      if (kind === 'cardio') {
        cardio = cardioFields(set, units, cardioShow, () => time.getValue());
        fields.push(cardio.nodes);
      }
    }

    if (effort) {
      const own = set.effort?.scale === effort ? set.effort.value : null;
      fields.push(h('div', { class: 'field' },
        h('span', { class: 'field__label', 'aria-hidden': 'true' }, 'Effort'),
        effortPicker({
          scale: effort,
          values: EFFORT_VALUES[effort],
          selected: own,
          format: (value) => formatEffort({ scale: effort, value }),
          center: RPE_CENTER,
          onChange: (value) => { changes.effort = value === null ? null : { scale: effort, value }; },
        })));
    }

    let sheet;
    const result = (log) => ({ changes: { ...changes, ...cardio?.changes() }, later, parts: parts?.changed(), log });
    const save = (variant) => button({
      label: 'Save', variant, block: variant === 'primary', onClick: () => sheet.close(result(false)),
    });
    sheet = openSheet({
      title,
      className: onLog ? 'sheet--values sheet--save-log' : 'sheet--values',
      content: [h('div', { class: 'form' },
        fields,
        parts?.node,
        // It names what carries: only the weight (DESIGN §7.3 [15]).
        hasWeight && hasLater && switchRow({
          label: kind === 'bodyweight' ? 'Apply added weight to later sets' : 'Apply weight to later sets',
          checked: later,
          onChange: (on) => { later = on; },
        }))],
      // Save and log (DESIGN §7.3 [15]): Secondary Save, then Primary Save
      // and log taking the rest of the row. Otherwise Primary Save alone.
      footer: onLog
        ? [save('secondary'), button({
          label: 'Save and log', variant: 'primary', icon: 'check',
          onClick: () => { onLog(); sheet.close(result(true)); },
        })]
        : [save('primary')],
      onClose: (r) => resolve(r ?? null),
    });
  });
}

// A typed set's parts (DESIGN §7.3 Parts): one row per part with its
// number, weight (drop sets only, and not with noWeight), reps and a
// remove button; tapping a
// value opens its stepper below that row, one at a time. Add drop / Add
// mini-set sits under the list, up to 8 parts, and the last part can't be
// removed. Every edit goes through set-types.js on a draft of the set.
// Returns { node, mainWeight(weight), changed() }: mainWeight moves the
// drops with a main weight changed in this sheet, keeping their gaps, and
// fills blank ones, as Save will (set-types.followMainWeight); changed()
// gives the parts to save, or undefined when nothing changed.
function partsEditor(set, { kind, units, ids, noWeight }) {
  let draft = set;
  let open = null;   // { partId, field: 'weight' | 'reps' }
  const words = PART_WORDS[set.type];
  const added = kind !== 'weighted';
  const hasWeight = set.type === 'drop' && !noWeight;
  const list = h('ol', { class: 'parts', 'aria-label': words.many[0].toUpperCase() + words.many.slice(1) });
  const addBtn = button({
    label: `Add ${words.one}`, variant: 'quiet', icon: 'plus', size: 'sm',
    onClick: () => { draft = addPart(draft, ids); render(); },
    focusKey: 'part-add',
  });

  function cell(part, n, field) {
    const weight = displayWeight(part.weight, part.unit ?? units, units);
    const blank = field === 'weight' ? weight === null || (added && weight === 0) : part.reps === null;
    let text;
    if (field === 'reps') text = blank ? '—' : String(part.reps);
    else text = blank ? (added ? 'BW' : '—') : `${added ? '+' : ''}${formatWeight(weight, units)}`;
    const isOpen = open?.partId === part.id && open.field === field;
    return h('button', {
      type: 'button',
      class: ['part__value', 'num', blank && 'part__value--blank'],
      'aria-expanded': String(isOpen),
      'aria-label': `${words.one} ${n} ${field === 'weight' ? (added ? 'added weight' : 'weight') : 'reps'}, ${text}`,
      'data-part-key': `${part.id}-${field}`,
      onClick: () => {
        open = isOpen ? null : { partId: part.id, field };
        render(`${part.id}-${field}`);
      },
    }, text, field === 'weight' && !blank && h('span', { class: 'unit' }, units),
    field === 'reps' && h('span', { class: 'unit' }, 'reps'));
  }

  function editorFor(part, n) {
    if (open.field === 'reps') {
      return stepper({
        name: `${words.one} ${n} reps`, value: part.reps, ...LIMITS.reps, inputmode: 'numeric', parse: whole,
        onChange: (v) => { draft = editPart(draft, part.id, { reps: v }); renderRows(); },
      });
    }
    return stepper({
      name: `${words.one} ${n} ${added ? 'added weight' : 'weight'}`, unit: units, step: WEIGHT_STEP[units], ...LIMITS.weight,
      value: displayWeight(part.weight, part.unit ?? units, units),
      format: (v) => formatWeight(v, units),
      onChange: (v) => { draft = editPart(draft, part.id, { weight: added && v === 0 ? null : v, unit: units }); renderRows(); },
    });
  }

  // Redraw the rows' values only, so an open stepper keeps its focus.
  function renderRows() {
    draft.parts.forEach((part, i) => {
      for (const field of ['weight', 'reps']) {
        const old = list.querySelector(`[data-part-key="${part.id}-${field}"]`);
        if (old) old.replaceWith(cell(part, i + 1, field));
      }
    });
  }

  function render(focusKey) {
    const last = draft.parts.length <= PART_LIMITS.min;
    list.replaceChildren(...draft.parts.map((part, i) => {
      const n = i + 1;
      return h('li', { class: 'part' },
        h('div', { class: ['part__row', !hasWeight && 'part__row--reps'] },
          h('span', { class: 'part__n num', 'aria-hidden': 'true' }, String(n)),
          hasWeight && cell(part, n, 'weight'),
          cell(part, n, 'reps'),
          iconButton({
            icon: 'x', label: `Remove ${words.one} ${n}`, disabled: last,
            onClick: () => {
              draft = removePart(draft, part.id);
              if (open?.partId === part.id) open = null;
              render('part-add');
            },
          })),
        open?.partId === part.id && h('div', { class: 'part__editor' }, editorFor(part, n)));
    }));
    addBtn.hidden = draft.parts.length >= PART_LIMITS.max;
    if (focusKey) {
      (list.querySelector(`[data-part-key="${focusKey}"]`) ?? (focusKey === 'part-add' && !addBtn.hidden ? addBtn : null))?.focus();
    }
  }
  render();

  return {
    node: h('div', { class: 'field parts-field' },
      h('span', { class: 'field__label', 'aria-hidden': 'true' }, words.many[0].toUpperCase() + words.many.slice(1)),
      list,
      h('div', { class: 'parts__add' }, addBtn)),
    mainWeight(weight) {
      const main = { ...draft, weight, unit: units };
      const followed = followMainWeight(draft, main);
      draft = followed;
      if (followed.parts !== main.parts) renderRows();
    },
    changed: () => (draft.parts === set.parts ? undefined : draft.parts),
  };
}

// The Time stepper for a timed or cardio set: ± 5 s for a hold, a minute
// for cardio, typed as seconds, m:ss or h:mm:ss. The Log cardio sheet
// (DESIGN §8 Train [11]) uses it too.
// min / max: other limits (History's Duration sheet); label: null hides
// the label, when the sheet's title already says it (name still reads it).
export function timeStepper({
  kind, value = null, onChange, focusKey, min = LIMITS.seconds.min, max = LIMITS.seconds.max,
  label = 'Time', name = 'time',
}) {
  return stepper({
    label, name, value, min, max,
    step: TIME_STEP[kind],
    quick: QUICK_STEPS.time, quickUnit: 'seconds',
    format: formatTime, parse: parseTime,
    // m:ss needs a colon, which the number pads don't have.
    inputmode: 'text',
    onChange,
    focusKey,
  });
}

// Cardio's second value: a Distance / Speed toggle and the stepper for the
// one chosen. Pace exercises open on Distance, speed ones on Speed. The Log
// cardio sheet uses it too.
//   set:        { distance, unit, seconds } to start from (unit: the
//               weight unit the distance pairs with)
//   getSeconds: the time stepper's current value
// Returns { nodes, timeChanged(), changes(), distance() }: changes() gives
// { distance, unit } when the distance should be saved, else {};
// distance() is the distance shown now (from the speed when Speed is
// chosen), in units' distance unit, or null.
export function cardioFields(set, units, cardioShow, getSeconds) {
  const dUnit = distanceUnit(units);
  const startDist = displayDistance(set.distance, set.unit ? distanceUnit(set.unit) : dUnit, dUnit);
  const rounded = (v) => (v === null ? null : Number(formatSpeed(v)));
  let by = cardioShow === 'speed' ? 'speed' : 'distance';
  let touched = false;

  const distance = stepper({
    label: 'Distance', name: 'distance', unit: dUnit, value: startDist,
    step: DISTANCE_STEP, ...LIMITS.distance, format: formatDistance,
    onChange: () => { touched = true; },
  });
  const rate = stepper({
    label: 'Speed', name: 'speed', unit: speedUnit(dUnit),
    value: rounded(speed(set.seconds, startDist)),
    step: SPEED_STEP, ...LIMITS.speed, format: formatSpeed,
    onChange: () => { touched = true; },
  });

  // Switching carries the value across: distance ↔ speed over the time.
  function show(next) {
    if (next === by) return;
    if (next === 'speed') rate.setValue(rounded(speed(getSeconds(), distance.getValue())));
    else distance.setValue(distanceForSpeed(rate.getValue(), getSeconds()) ?? distance.getValue());
    by = next;
    distance.hidden = by !== 'distance';
    rate.hidden = by !== 'speed';
  }

  const toggle = segmented({
    label: 'Enter distance or speed',
    visibleLabel: false,
    slides: true,
    options: [{ value: 'distance', label: 'Distance' }, { value: 'speed', label: 'Speed' }],
    value: by,
    onChange: show,
  });
  distance.hidden = by !== 'distance';
  rate.hidden = by !== 'speed';

  return {
    nodes: [toggle, distance, rate],
    // With Speed chosen, a new time moves the distance too.
    timeChanged: () => { if (by === 'speed') touched = true; },
    changes() {
      if (!touched) return {};
      return { distance: current(), unit: units };
    },
    distance: current,
  };

  function current() {
    return by === 'speed' ? distanceForSpeed(rate.getValue(), getSeconds()) : distance.getValue();
  }
}
