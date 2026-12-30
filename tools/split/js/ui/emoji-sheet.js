// Split — change a workout's emoji (SPEC §3 Train, phase 17): a sheet with
// one field. A web page can't open the emoji keyboard itself, so the field
// opens the normal one and the first emoji typed is the choice.

import { typedEmoji } from '../emoji.js';
import { h, button, field, openSheet } from './components.js';

//   name:   the workout's name, for the title
//   shown:  the emoji on its tile now
//   chosen: whether that one was chosen, so there's a default to go back to
// Resolves { emoji } to save (null for the default), or null when cancelled.
// Focus starts in the field, as in a name sheet: typing is the whole job.
export function emojiSheet({ name, shown, chosen }) {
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
