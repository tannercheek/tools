// The grocery list (SPEC §3.9): the foods the next 7 days of the plan need, which are checked off,
// and the link that sends the rest to Reminders. Pure: no DOM, so it can be tested in Node.

import { addDays } from './calc.js';
import { CATEGORIES } from './categories.js';
import { emptyDay } from './data.js';
import { dayPlan } from './day-plan.js';

// How far ahead the list looks, today included, and how long a check lasts, so a food comes back
// once the days it was bought for have passed.
export const GROCERY_DAYS = 7;

// The last group, for foods with no category.
export const NO_CATEGORY = 'Other';

const nameOrder = new Intl.Collator(undefined, { sensitivity: 'base' });

// The foods a day item is made of, as { foodId, name, emoji } snapshots: a meal's ingredients, or
// the food itself. None for quick numbers, or for a food swapped in before slots held items, which
// was saved without its food's id.
function dayItemFoods({ ingredients, foodId, label, emoji }) {
  if (ingredients) return ingredients;
  return foodId ? [{ foodId, name: label, emoji }] : [];
}

// What the plan needs from today through the 6 days after, each food once, with no amounts:
// [{ category, foods: [{ foodId, name, emoji, checked }] }], in store order, A–Z in each.
// It reads each day as day-plan.js's dayPlan has it, so its swaps, ingredient changes, skips and
// off plan count. Entries added on a day aren't part of the plan, so they're left out.
// A food shows as it is now. One that's since been deleted, but is still in a day's own version
// of a slot, shows as it was saved there.
// getFood: saved-meals.js's foodLookup, archived foods included.
export function groceryList(doc, daysDoc, today, getFood) {
  const needed = new Map();
  for (let ahead = 0; ahead < GROCERY_DAYS; ahead++) {
    const day = daysDoc[addDays(today, ahead)] ?? emptyDay();
    const foods = dayPlan(doc, day, getFood).flatMap((slot) => slot.items).flatMap(dayItemFoods);
    for (const food of foods) if (!needed.has(food.foodId)) needed.set(food.foodId, food);
  }

  const groups = new Map([...CATEGORIES, NO_CATEGORY].map((category) => [category, []]));
  for (const [foodId, saved] of needed) {
    const food = getFood(foodId);
    const { name, emoji } = food ?? saved;
    const category = CATEGORIES.includes(food?.category) ? food.category : NO_CATEGORY;
    groups.get(category).push({ foodId, name, emoji, checked: isChecked(doc.groceries?.[foodId], today) });
  }
  return [...groups]
    .filter(([, foods]) => foods.length > 0)
    .map(([category, foods]) => ({ category, foods: foods.sort((a, b) => nameOrder.compare(a.name, b.name)) }));
}

// --- Checking off ---
// The core doc's groceries hold the date each food was checked: { "<foodId>": "2026-12-31" }. A
// doc without them has nothing checked.

// A food checked on a Saturday is back on the list the next Saturday.
function isChecked(checkedOn, today) {
  return checkedOn !== undefined && today < addDays(checkedOn, GROCERY_DAYS);
}

// Each change returns a new core doc and leaves the one passed in as it was.

// Checks that have run out go at the same time, so the list of them never grows.
export function checkGrocery(doc, foodId, today) {
  const current = Object.entries(doc.groceries ?? {}).filter(([, checkedOn]) => isChecked(checkedOn, today));
  return { ...doc, groceries: { ...Object.fromEntries(current), [foodId]: today } };
}

export function uncheckGrocery(doc, foodId) {
  const { [foodId]: unchecked, ...groceries } = doc.groceries ?? {};
  return { ...doc, groceries };
}

export function uncheckAllGroceries(doc) {
  return { ...doc, groceries: {} };
}

// --- Sending to Reminders ---

// The Shortcut the link runs. People make it themselves under this exact name, so changing it
// here breaks the one they have.
export const REMINDERS_SHORTCUT = 'Macro Planner groceries';

// The link that runs the Shortcut with the unchecked foods' names, one per line, or null when
// there are none. foods: [{ name, checked }].
export function remindersLink(foods) {
  const names = foods.filter(({ checked }) => !checked).map(({ name }) => name);
  if (names.length === 0) return null;
  // Not URLSearchParams, which writes a space as "+", and Shortcuts would keep the "+".
  return `shortcuts://run-shortcut?name=${encodeURIComponent(REMINDERS_SHORTCUT)}&input=text&text=${encodeURIComponent(names.join('\n'))}`;
}
