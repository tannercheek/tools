// Split — progression rule names and the rule picker sheet (DESIGN §8 Plan):
// radio rows, each with the rule's name, one line describing it, and a
// `check` on the selected one. The routine editor picks the routine's rule
// with it, and Exercise settings a slot's override. The session's Set type
// sheet uses the same radio rows (phase 9).

import { h, icon, openSheet } from './components.js';

// Each rule's name, as the Plan rows and the picker show it (SPEC §5).
// Add reps is never picked, but a bodyweight slot's "Same as routine"
// names it.
export const RULE_LABELS = Object.freeze({
  repeat: 'Repeat',
  linear: 'Linear',
  greyskull: 'Greyskull LP',
  double: 'Double progression',
  time: 'Add time',
  reps: 'Add reps',
  effort: 'Effort target',
});

// One line per rule for the picker.
export const RULE_LINES = Object.freeze({
  repeat: 'Same as last time',
  linear: 'Add weight after each hit',
  greyskull: 'Last set AMRAP, reset on a miss',
  double: 'Fill the rep range, then add weight',
  time: 'Holds and cardio add time after a hit',
  effort: 'Aim for an RPE or RIR, with no weight or rep target',
});

export const ruleLabel = (rule) => RULE_LABELS[rule] ?? rule;

// The picker. Tapping a row picks it and closes the sheet.
//   choices:  [{ id, label, line }] in order; id may be null ("Same as
//             routine")
//   selected: the id picked now
// Resolves the picked id (null included), or undefined when closed without
// picking. Focus starts on the selected row.
export function ruleSheet({ title, choices, selected }) {
  return new Promise((resolve) => {
    let sheet;
    let current = null;
    const rows = choices.map(({ id, label, line }) => {
      const checked = id === selected;
      const row = h('button', {
        type: 'button',
        class: 'row rule-row',
        role: 'radio',
        'aria-checked': String(checked),
        onClick: () => sheet.close({ id }),
      },
      h('span', { class: 'row__text' },
        h('span', { class: 'row__title' }, label),
        line && h('span', { class: 'row__sub' }, line)),
      h('span', { class: 'rule-row__check' }, checked && icon('check', 'md')));
      if (checked) current = row;
      return h('li', { role: 'none' }, row);
    });
    sheet = openSheet({
      title,
      className: 'sheet--actions',
      content: [h('ul', { class: 'list', role: 'radiogroup', 'aria-label': title }, rows)],
      initialFocus: () => current,
      onClose: (result) => resolve(result ? result.id : undefined),
    });
  });
}
