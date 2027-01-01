// A row that checks off, like a food on the grocery list (DESIGN §8): emoji tile → name → check.
// A native checkbox underneath, so it's read by its name and whether it's checked. The whole row
// is its label, so tapping anywhere on it checks it.

import { icon } from '../icons.js';
import { emojiTile } from './row.js';

// onChange(checked) runs when the user checks or unchecks it. Setting .checked on what's returned
// doesn't call it. Returns { element, input }, element being an <li> for rowList or rowGroup.
export function checkRow({ emoji, title, checked = false, onChange }) {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'check-row__input visually-hidden';
  input.checked = checked;
  if (onChange) input.addEventListener('change', () => onChange(input.checked));

  const text = document.createElement('span');
  text.className = 'row__text';
  const name = document.createElement('span');
  name.className = 'row__title';
  name.textContent = title;
  text.append(name);

  const mark = document.createElement('span');
  mark.className = 'check-row__mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.innerHTML = icon('check');

  const row = document.createElement('label');
  row.className = 'row row--button check-row';
  row.append(input, emojiTile(emoji), text, mark);
  const element = document.createElement('li');
  element.append(row);
  return { element, input };
}
