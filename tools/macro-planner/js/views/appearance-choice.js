// What Settings' theme and accent share (SPEC §3.8): a pick shows on the whole app at once, then
// saves with the rest of the settings.

import { CoreDocUnavailableError, updateCoreDoc } from '../data.js';
import { formError } from '../ui/inputs.js';

// value: the saved choice. show(value) puts one on the page. set(doc, value) returns the core doc
// with it. control({ value, onChange }) builds the picker: an element, and a value that can be set.
// Returns the section's element: the picker, then an error when a pick doesn't save.
export function appearanceChoice({ store, value, show, set, control }) {
  let saved = value;
  let picked = value;
  const error = formError();
  let writes = Promise.resolve();

  // One write at a time, in order. After a failure the app goes back to the saved choice, so what
  // shows is what's stored and the same one can be picked again.
  function pick(next) {
    picked = next;
    show(next);
    writes = writes.then(async () => {
      error.show(null);
      try {
        await updateCoreDoc(store, (doc) => set(doc, next));
        saved = next;
      } catch (err) {
        console.error('[macro-planner] saving the appearance failed:', err);
        error.show(err instanceof CoreDocUnavailableError ? err.message : 'That didn’t save. Try again.');
        if (picked !== next) return;
        picked = saved;
        picker.value = saved;
        show(saved);
      }
    });
  }

  const picker = control({ value, onChange: pick });

  const element = document.createElement('div');
  element.className = 'settings__section';
  element.append(picker.element, error.element);
  return element;
}
