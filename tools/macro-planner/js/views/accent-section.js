// The accent picker in Settings (SPEC §3.8).

import { ACCENTS, accentOf, setAccent } from '../accent.js';
import { showAccent } from '../shell.js';
import { accentPicker } from '../ui/accent-picker.js';
import { appearanceChoice } from './appearance-choice.js';

// doc: the loaded core doc, or {} when this device has never loaded it and storage can't be
// reached; saving then says why it can't. Returns the section's element.
export function accentSection({ store, doc }) {
  return appearanceChoice({
    store,
    value: accentOf(doc),
    show: showAccent,
    set: setAccent,
    control: (props) =>
      accentPicker({
        label: 'Accent color',
        description: 'Shows what’s selected and what’s now.',
        options: ACCENTS,
        ...props,
      }),
  });
}
