// Grocery list (SPEC §3.9): a pushed screen opened from Plan, with the foods the next 7 days of the
// plan need, by category. Tapping one checks it off where it is, which saves straight away. The
// unchecked ones can be sent to Reminders.

import { loadBundledFoods } from '../bundled-foods.js';
import { CoreDocUnavailableError, DAYS_DOC_ID, localDate, updateCoreDoc } from '../data.js';
import { checkGrocery, groceryList, remindersLink, uncheckAllGroceries, uncheckGrocery } from '../groceries.js';
import { foodLookup } from '../saved-meals.js';
import { CORE_DOC_ID } from '../store.js';
import { secondaryButton, textLinkButton } from '../ui/buttons.js';
import { checkRow } from '../ui/check-row.js';
import { emptyState } from '../ui/empty-state.js';
import { formError } from '../ui/inputs.js';
import { rowGroup } from '../ui/row.js';
import { confirmSheet } from '../ui/sheet.js';
import { remindersSheet } from './reminders-sheet.js';

// store: the app's store. goBack: leaves the screen, for Plan, the only place that opens it.
export function render(container, { store, goBack }) {
  // Built into its own element, so a load that finishes after leaving the screen changes nothing.
  const screen = document.createElement('div');
  screen.className = 'groceries';
  container.replaceChildren(screen);

  const today = () => localDate(new Date());
  const error = formError();
  const uncheckAll = secondaryButton('Uncheck all', { block: true, onClick: confirmUncheckAll });
  const send = secondaryButton('Send to Reminders', {
    block: true,
    onClick: () => {
      window.location.href = listLink();
    },
  });
  const reminders = document.createElement('div');
  reminders.className = 'groceries__reminders';
  reminders.append(send, textLinkButton('How to set it up', { onClick: remindersSheet }));
  // The core doc as last saved, which decides what shows as checked.
  let doc;
  let daysDoc;
  let getFood;
  let writes = Promise.resolve();
  // By food id, in list order. The rows are built once, so nothing moves as foods are checked.
  const inputs = new Map();
  // The foods those rows show.
  let shown = [];

  function listGroups() {
    return groceryList(doc, daysDoc, today(), getFood);
  }

  // Goes by the checks on the screen, so a food checked a moment ago isn't sent even if it's still
  // saving.
  function listLink() {
    return remindersLink(shown.map(({ foodId, name }) => ({ name, checked: inputs.get(foodId).checked })));
  }

  function showSend() {
    send.disabled = listLink() === null;
  }

  function showChecks() {
    const foods = listGroups().flatMap((group) => group.foods);
    const checked = new Set(foods.filter((food) => food.checked).map((food) => food.foodId));
    for (const [foodId, input] of inputs) input.checked = checked.has(foodId);
    uncheckAll.hidden = checked.size === 0;
    showSend();
  }

  // One write at a time, in order. A failure says so on the screen, and the checks go back to what
  // was last saved.
  function save(change) {
    writes = writes.then(async () => {
      error.show(null);
      try {
        doc = await updateCoreDoc(store, change);
      } catch (err) {
        console.error('[macro-planner] saving the grocery list failed:', err);
        error.show(err instanceof CoreDocUnavailableError ? err.message : 'That didn’t save. Try again.');
        error.element.scrollIntoView({ block: 'nearest' });
      }
      showChecks();
    });
    return writes;
  }

  function foodRow({ foodId, name, emoji, checked }) {
    const { element, input } = checkRow({
      emoji,
      title: name,
      checked,
      onChange: (next) => {
        showSend();
        save((d) => (next ? checkGrocery(d, foodId, today()) : uncheckGrocery(d, foodId)));
      },
    });
    inputs.set(foodId, input);
    return element;
  }

  async function confirmUncheckAll() {
    const confirmed = await confirmSheet({
      title: 'Uncheck all foods?',
      message: 'Everything you’ve checked goes back to buy.',
      confirmLabel: 'Uncheck all',
    });
    if (!confirmed) return;
    await save(uncheckAllGroceries);
    // The button hides with nothing left to uncheck, so focus moves to the last row.
    if (uncheckAll.hidden) [...inputs.values()].at(-1).focus();
  }

  function show() {
    const groups = listGroups();
    if (groups.length === 0) {
      screen.replaceChildren(
        emptyState({
          iconName: 'calendar',
          heading: 'Nothing to buy',
          message: 'The foods in your plan for the next 7 days show here.',
          action: { label: 'Go to Plan', onClick: goBack },
        }),
      );
      return;
    }
    shown = groups.flatMap((group) => group.foods);
    const list = document.createElement('div');
    list.className = 'groceries__list';
    list.append(...groups.map(({ category, foods }) => rowGroup({ eyebrow: category, rows: foods.map(foodRow), card: false })));
    screen.replaceChildren(list, reminders, uncheckAll, error.element);
    showChecks();
  }

  Promise.all([loadBundledFoods(), store.load(CORE_DOC_ID), store.load(DAYS_DOC_ID)]).then(
    ([bundled, loadedDoc, loadedDays]) => {
      if (!screen.isConnected) return;
      doc = loadedDoc;
      daysDoc = loadedDays;
      getFood = foodLookup([...(doc.foods ?? []), ...bundled]);
      show();
    },
    (err) => {
      console.error('[macro-planner] the grocery list failed to load:', err);
      if (!screen.isConnected) return;
      const note = document.createElement('p');
      note.className = 'groceries__note';
      note.textContent = 'Your grocery list didn’t load, because the food list didn’t. Check your connection, then reload.';
      screen.replaceChildren(note);
    },
  );
}
