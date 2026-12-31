// The accent picker (docs/Playful-design-system.md, "Accent picker"): a flat card with a circle per
// accent, each in its own color with its name under it. Native radios underneath, as in the
// segmented control, so arrow keys move through them and each is read by its name.

import { icon } from '../icons.js';
import { uniqueId } from './ids.js';

// options: [{ value, label }], value being a data-accent that tokens.css has. value: the chosen
// one's. Setting .value on what's returned moves the choice without calling onChange.
export function accentPicker({ label, description, options, value, onChange }) {
  const name = uniqueId('accent');

  const title = document.createElement('h2');
  title.className = 'accent-picker__title';
  title.id = `${name}-title`;
  title.textContent = label;

  const line = document.createElement('p');
  line.className = 'accent-picker__line';
  line.id = `${name}-line`;
  line.textContent = description;

  const group = document.createElement('div');
  group.className = 'accent-picker__choices';
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-labelledby', title.id);
  group.setAttribute('aria-describedby', line.id);

  const inputs = options.map((option) => {
    const input = document.createElement('input');
    input.type = 'radio';
    input.className = 'accent-choice__input visually-hidden';
    input.name = name;
    input.value = option.value;

    const circle = document.createElement('span');
    circle.className = 'accent-choice__circle';
    circle.setAttribute('aria-hidden', 'true');
    circle.innerHTML = icon('check');

    const text = document.createElement('span');
    text.className = 'accent-choice__name';
    text.textContent = option.label;

    const choice = document.createElement('label');
    choice.className = 'accent-choice';
    choice.dataset.accent = option.value;
    choice.append(input, circle, text);
    group.append(choice);
    return input;
  });

  function select(next) {
    for (const input of inputs) input.checked = input.value === next;
  }
  select(value);
  group.addEventListener('change', (event) => onChange(event.target.value));

  const element = document.createElement('section');
  element.className = 'accent-picker';
  element.append(title, line, group);
  return {
    element,
    set value(next) {
      select(next);
    },
  };
}
