// Split — change a workout's emoji (SPEC §3 Train, phase 17; Plan, phase
// 20): the tile on Train's cards and in the workout editor, the sheet it
// opens, and the save. The sheet has one field: a web page can't open the
// emoji keyboard itself, so the field opens the normal one and the first
// emoji typed is the choice.

import { typedEmoji } from '../emoji.js';
import { findWorkout, setWorkoutEmoji } from '../plan.js';
import { h, button, field, openSheet } from './components.js';

const tileKey = (workoutId) => `emoji-${workoutId}`;
const tileLabel = (name) => `Change emoji for ${name}`;

// The tile: a workout's emoji as a key.
//   emoji:    the one to show (workoutEmoji)
//   onChange: open the sheet (changeEmoji)
// tile.show(name, emoji) updates it in place, for a save that doesn't
// re-render.
export function emojiTile({ workout, emoji, onChange }) {
  const text = document.createTextNode(emoji);
  const tile = h('button', {
    type: 'button',
    class: 'emoji-tile',
    'aria-label': tileLabel(workout.name),
    'data-focus-key': tileKey(workout.id),
    onClick: () => {
      // Safari doesn't focus a tapped button. Focusing it here leaves the
      // editor's Name field first, so a name still being typed is saved
      // before the sheet reads it.
      tile.focus({ preventScroll: true });
      onChange();
    },
  }, text);
  tile.show = (name, next) => {
    tile.setAttribute('aria-label', tileLabel(name));
    // The same text node: a tap on the tile can be what saved the name, and
    // Safari drops the click if what was pressed is replaced before it ends.
    text.data = next;
  };
  return tile;
}

// The sheet, then one save. Focus goes back to the tile, which the save's
// re-render has replaced.
//   emojiOf: (workout) → the emoji it shows now
export async function changeEmoji({ store, routineId, workoutId, emojiOf }) {
  const workout = findWorkout(store.state.config.routines, routineId, workoutId);
  if (!workout) return;
  const choice = await emojiSheet({
    name: workout.name, shown: emojiOf(workout), chosen: workout.emoji !== undefined,
  });
  if (choice) {
    // Read the plan again: it may have changed while the sheet was open.
    const { routines } = store.state.config;
    const changed = setWorkoutEmoji(routines, routineId, workoutId, choice.emoji);
    if (changed !== routines) store.saveConfig({ routines: changed });
  }
  document.querySelector(`[data-focus-key="${CSS.escape(tileKey(workoutId))}"]`)?.focus({ preventScroll: true });
}

//   name:   the workout's name, for the title
//   shown:  the emoji on its tile now
//   chosen: whether that one was chosen, so there's a default to go back to
// Resolves { emoji } to save (null for the default), or null when cancelled.
// Focus starts in the field, as in a name sheet: typing is the whole job.
function emojiSheet({ name, shown, chosen }) {
  return new Promise((resolve) => {
    let sheet;
    const emojiField = field({
      label: 'Emoji',
      value: shown,
      onInput: (text, e) => {
        // Deleting is on the way to typing another one, never a choice.
        if (e.inputType?.startsWith('delete')) { emojiField.setError(null); return; }
        const emoji = typedEmoji(text, shown);
        if (emoji) sheet.close({ emoji });
        else emojiField.setError(text.trim() ? "That isn't an emoji." : null);
      },
    });
    const { input } = emojiField;
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('enterkeyhint', 'done');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
    sheet = openSheet({
      title: `Emoji for ${name}`,
      className: 'sheet--name',
      content: [h('div', { class: 'form' }, emojiField)],
      footer: [button({
        label: 'Use default', variant: 'secondary', block: true, disabled: !chosen,
        onClick: () => sheet.close({ emoji: null }),
      })],
      initialFocus: () => input,
      onClose: (result) => resolve(result ?? null),
    });
    // The next emoji typed replaces the one shown.
    input.select();
  });
}
