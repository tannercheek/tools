// The theme in Settings (SPEC §3.8): System, Light or Dark. It sets a value, so it's a row of keys.

import { showTheme } from '../shell.js';
import { THEMES, setTheme, themeOf } from '../theme.js';
import { segmentedControl } from '../ui/controls.js';
import { appearanceChoice } from './appearance-choice.js';

// doc: as in accent-section.js. Returns the section's element.
export function themeSection({ store, doc }) {
  return appearanceChoice({
    store,
    value: themeOf(doc),
    show: showTheme,
    set: setTheme,
    control: (props) => segmentedControl({ label: 'Theme', options: THEMES, showLabel: true, ...props }),
  });
}
