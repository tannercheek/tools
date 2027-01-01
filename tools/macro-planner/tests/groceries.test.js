import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportDocs, importDocs, readBackup, resetDocs } from '../js/backup.js';
import { OTHER, addEntry, createCoreDoc, emptyDay, foodDayItem, mealDayItem, mealEntry, quickDayItem, setOffPlan } from '../js/data.js';
import { setItemIngredients, skipPlannedSlot, swapPlannedItem } from '../js/day-plan.js';
import { REMINDERS_SHORTCUT, checkGrocery, groceryList, remindersLink, uncheckAllGroceries, uncheckGrocery } from '../js/groceries.js';
import { addIngredient, mealIngredients } from '../js/ingredients.js';
import { foodLookup } from '../js/saved-meals.js';
import { addPlannedFood, addPlannedMeal, setSlotBudget } from '../js/slots.js';
import { CORE_DOC_ID, createLocalStore } from '../js/store.js';
import { BUDGET, NUMBERS, itemsOf, meal, per100g, slotIds, slotNamed } from './day-plan-fixtures.js';
import { createFakeStorage } from './fake-storage.js';

const TODAY = '2026-12-28';
const TOMORROW = '2026-12-29';
const LAST_DAY = '2027-01-03';
const DAY_AFTER_LIST = '2027-01-04';

// Test fixtures with made-up round numbers, not real nutrition data.
const inCategory = (category, id, name, emoji) => ({ ...per100g(id, name, emoji, 100, 10, 5, 5), category });
const EGG = inCategory('Dairy & eggs', 'egg', 'Egg, large', '🥚');
const BUTTER = inCategory('Dairy & eggs', 'butter', 'butter', '🧈');
const RICE = inCategory('Grains & pasta', 'rice', 'Rice, white, cooked', '🍚');
const DRY_RICE = inCategory('Grains & pasta', 'dry-rice', 'Rice, white, dry', '🍚');
const BANANA = inCategory('Produce', 'banana', 'Banana', '🍌');
const TOFU = inCategory('Tofu & plant protein', 'tofu', 'Tofu, firm', '🍢');
const SAUCE = { ...per100g('custom-sauce', 'House sauce', '🍽️', 100, 1, 5, 10), custom: true };
const FOODS = [EGG, BUTTER, RICE, DRY_RICE, BANANA, TOFU, SAUCE];
const getFood = foodLookup(FOODS);

const OMELETTE = meal('Omelette', '🍳', [['egg', 150], ['butter', 10]]);
const FRIED_RICE = meal('Fried rice', '🍚', [['rice', 200], ['egg', 50]]);
const TOFU_BOWL = meal('Tofu bowl', '🍢', [['tofu', 200], ['custom-sauce', 30]]);

// Breakfast plans the omelette, Lunch fried rice, and Dinner is flex.
function plannedDoc() {
  const doc = { ...createCoreDoc('2026-12-01'), meals: [OMELETTE, FRIED_RICE, TOFU_BOWL] };
  const ids = slotIds(doc);
  return addPlannedMeal(addPlannedMeal(doc, ids.Breakfast, OMELETTE.id), ids.Lunch, FRIED_RICE.id);
}

const names = (groups) => groups.map(({ category, foods }) => [category, foods.map(({ name }) => name)]);
const list = (doc, daysDoc = {}, lookup = getFood) => names(groceryList(doc, daysDoc, TODAY, lookup));
const checkedIds = (doc, today) =>
  groceryList(doc, {}, today, getFood).flatMap(({ foods }) => foods.filter(({ checked }) => checked).map(({ foodId }) => foodId));

// Lunch's planned item swapped for `item`, made by make(itemId), on one day.
function lunchSwapped(doc, make) {
  const lunch = slotNamed(doc, 'Lunch');
  const [{ id }] = itemsOf(doc, 'Lunch');
  return swapPlannedItem(doc, emptyDay(), lunch.id, id, make(id, lunch), getFood);
}

const PLANNED = [
  ['Dairy & eggs', ['butter', 'Egg, large']],
  ['Grains & pasta', ['Rice, white, cooked']],
];

// --- The list ---

test('a food in two meals and planned on its own is listed once', () => {
  const doc = plannedDoc();
  const withEggs = addPlannedFood(doc, slotIds(doc).Breakfast, EGG, 50, 'g');
  assert.deepEqual(groceryList(withEggs, {}, TODAY, getFood), [
    {
      category: 'Dairy & eggs',
      foods: [
        { foodId: 'butter', name: 'butter', emoji: '🧈', checked: false },
        { foodId: 'egg', name: 'Egg, large', emoji: '🥚', checked: false },
      ],
    },
    { category: 'Grains & pasta', foods: [{ foodId: 'rice', name: 'Rice, white, cooked', emoji: '🍚', checked: false }] },
  ]);
});

test('cooked and dry versions of a food are two foods', () => {
  const doc = plannedDoc();
  const both = addPlannedFood(doc, slotIds(doc).Lunch, DRY_RICE, 80, 'g');
  assert.deepEqual(list(both)[1], ['Grains & pasta', ['Rice, white, cooked', 'Rice, white, dry']]);
});

test('groups are in store order, with foods without a category last, under Other', () => {
  let doc = plannedDoc();
  const ids = slotIds(doc);
  doc = addPlannedMeal(doc, ids.Dinner, TOFU_BOWL.id);
  doc = addPlannedFood(doc, ids.Dinner, BANANA, 100, 'g');
  assert.deepEqual(list(doc), [
    ['Produce', ['Banana']],
    ['Dairy & eggs', ['butter', 'Egg, large']],
    ['Tofu & plant protein', ['Tofu, firm']],
    ['Grains & pasta', ['Rice, white, cooked']],
    ['Other', ['House sauce']],
  ]);
});

test('a meal swapped in for tomorrow adds its foods', () => {
  const doc = plannedDoc();
  const day = lunchSwapped(doc, (id) => mealDayItem(id, TOFU_BOWL, getFood));
  assert.deepEqual(list(doc, { [TOMORROW]: day }), [
    PLANNED[0],
    ['Tofu & plant protein', ['Tofu, firm']],
    PLANNED[1],
    ['Other', ['House sauce']],
  ]);
});

test('a food swapped in, or added to a meal’s ingredients for the day, is listed', () => {
  const doc = plannedDoc();
  const swapped = lunchSwapped(doc, (id) => foodDayItem(id, TOFU, 200, 'g'));
  const [{ id }] = itemsOf(doc, 'Breakfast');
  const edited = addIngredient(mealIngredients(OMELETTE, getFood), BANANA, 100, 'g');
  const day = setItemIngredients(doc, swapped, slotIds(doc).Breakfast, id, edited, getFood);
  assert.deepEqual(list(doc, { [TOMORROW]: day }), [
    ['Produce', ['Banana']],
    PLANNED[0],
    ['Tofu & plant protein', ['Tofu, firm']],
    PLANNED[1],
  ]);
});

test('the list covers today and the 6 days after, and no more', () => {
  const doc = plannedDoc();
  const day = lunchSwapped(doc, (id) => foodDayItem(id, TOFU, 200, 'g'));
  const hasTofu = (date) => list(doc, { [date]: day }).some(([category]) => category === 'Tofu & plant protein');
  assert.equal(hasTofu('2026-12-27'), false);
  assert.equal(hasTofu(TODAY), true);
  assert.equal(hasTofu(LAST_DAY), true);
  assert.equal(hasTofu(DAY_AFTER_LIST), false);
});

test('a food planned only on skipped days is left out, and one skipped on some days stays', () => {
  const doc = plannedDoc();
  const skipped = skipPlannedSlot(emptyDay(), slotIds(doc).Lunch);
  const everyDay = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];
  const skippedOn = (dates) => Object.fromEntries(dates.map((date) => [date, skipped]));
  assert.deepEqual(list(doc, skippedOn(everyDay)), [PLANNED[0]]);
  assert.deepEqual(list(doc, skippedOn(everyDay.slice(1))), PLANNED);
});

test('off-plan days need nothing, so a week of them lists nothing', () => {
  const doc = plannedDoc();
  assert.deepEqual(list(doc, setOffPlan({}, TODAY, LAST_DAY, TODAY)), []);
  assert.deepEqual(list(doc, setOffPlan({}, TOMORROW, LAST_DAY, TODAY)), PLANNED);
});

test('a food deleted since it was swapped in keeps its saved name, under Other', () => {
  const doc = plannedDoc();
  const day = lunchSwapped(doc, (id) => foodDayItem(id, SAUCE, 30, 'g'));
  const withoutSauce = foodLookup(FOODS.filter((food) => food !== SAUCE));
  const groups = groceryList(doc, { [TOMORROW]: day }, TODAY, withoutSauce);
  assert.deepEqual(groups.at(-1), {
    category: 'Other',
    foods: [{ foodId: 'custom-sauce', name: 'House sauce', emoji: '🍽️', checked: false }],
  });
});

test('a food renamed since a day was changed shows its name now', () => {
  const doc = plannedDoc();
  const day = lunchSwapped(doc, (id) => foodDayItem(id, SAUCE, 30, 'g'));
  const renamed = foodLookup(FOODS.map((food) => (food === SAUCE ? { ...food, name: 'Hot sauce' } : food)));
  assert.deepEqual(list(doc, { [TOMORROW]: day }, renamed).at(-1), ['Other', ['Hot sauce']]);
});

test('flex slots, budgets, quick numbers and added entries add nothing', () => {
  const fresh = createCoreDoc('2026-12-01');
  assert.deepEqual(list(fresh), []);
  assert.deepEqual(list(setSlotBudget(fresh, slotIds(fresh).Dinner, BUDGET)), []);

  const doc = plannedDoc();
  const quick = lunchSwapped(doc, (id, lunch) => quickDayItem(id, lunch, NUMBERS, 'Burrito place'));
  assert.deepEqual(list(doc, { [TOMORROW]: quick }), PLANNED);
  let added = addEntry(emptyDay(), mealEntry(slotNamed(doc, 'Dinner'), TOFU_BOWL, getFood));
  added = addEntry(added, mealEntry(OTHER, TOFU_BOWL, getFood));
  assert.deepEqual(list(doc, { [TOMORROW]: added }), PLANNED);
});

test('a food swapped in before slots held items, saved without its id, is left out', () => {
  const doc = plannedDoc();
  const entry = { id: 'e1', slotId: slotIds(doc).Lunch, slotName: 'Lunch', label: 'Tofu, firm', emoji: '🍢', ...NUMBERS, source: 'food' };
  const day = { ...emptyDay(), changes: { [slotIds(doc).Lunch]: { entry } } };
  assert.deepEqual(list(doc, { [TOMORROW]: day }), PLANNED);
});

// --- Checking off ---

test('a checked food stays checked for 6 days and is back on the 7th, across the end of a month', () => {
  const doc = checkGrocery(plannedDoc(), 'egg', TODAY);
  assert.deepEqual(doc.groceries, { egg: TODAY });
  assert.deepEqual(checkedIds(doc, TODAY), ['egg']);
  assert.deepEqual(checkedIds(doc, '2027-01-03'), ['egg']);
  assert.deepEqual(checkedIds(doc, '2027-01-04'), []);
});

test('checking a food again starts its 7 days over', () => {
  const doc = checkGrocery(checkGrocery(plannedDoc(), 'egg', TODAY), 'egg', '2027-01-02');
  assert.deepEqual(checkedIds(doc, '2027-01-08'), ['egg']);
});

test('checking a food drops the checks that have run out and keeps the rest', () => {
  const doc = { ...plannedDoc(), groceries: { rice: '2026-12-21', butter: '2026-12-22' } };
  assert.deepEqual(checkGrocery(doc, 'egg', TODAY).groceries, { butter: '2026-12-22', egg: TODAY });
});

test('unchecking one leaves the others, and unchecking all clears them', () => {
  const doc = checkGrocery(checkGrocery(plannedDoc(), 'egg', TODAY), 'rice', TODAY);
  assert.deepEqual(checkedIds(uncheckGrocery(doc, 'egg'), TODAY), ['rice']);
  assert.deepEqual(checkedIds(uncheckAllGroceries(doc), TODAY), []);
  // The doc passed in is left as it was.
  assert.deepEqual(checkedIds(doc, TODAY), ['egg', 'rice']);
});

test('a doc with no groceries has nothing checked, and takes every change', () => {
  const doc = plannedDoc();
  assert.equal(doc.groceries, undefined);
  assert.deepEqual(checkedIds(doc, TODAY), []);
  assert.deepEqual(uncheckGrocery(doc, 'egg').groceries, {});
  assert.deepEqual(uncheckAllGroceries(doc).groceries, {});
  assert.deepEqual(checkGrocery(doc, 'egg', TODAY).groceries, { egg: TODAY });
});

test('export and import carry the checks, and a reset clears them', async () => {
  const store = createLocalStore(createFakeStorage());
  await store.save(CORE_DOC_ID, checkGrocery(plannedDoc(), 'egg', TODAY));
  const docs = readBackup(JSON.stringify(await exportDocs(store, new Date('2026-12-28T09:30:00Z'))));
  const other = createLocalStore(createFakeStorage());
  await importDocs(other, docs, TODAY, FOODS);
  assert.deepEqual((await other.load(CORE_DOC_ID)).groceries, { egg: TODAY });
  await resetDocs(other, TODAY);
  assert.equal((await other.load(CORE_DOC_ID)).groceries, undefined);
});

// --- Sending to Reminders ---

const toBuy = (...foods) => foods.map((name) => ({ name, checked: false }));
// What Shortcuts reads from the link: each value between its "&"s, percent-decoded.
function readLink(link) {
  const [address, query] = link.split('?');
  const values = Object.fromEntries(query.split('&').map((part) => part.split('=').map(decodeURIComponent)));
  return { address, ...values };
}

test('the Reminders link runs the Shortcut with each food on its own line', () => {
  assert.deepEqual(readLink(remindersLink(toBuy('Banana', 'Egg', 'Tofu'))), {
    address: 'shortcuts://run-shortcut',
    name: REMINDERS_SHORTCUT,
    input: 'text',
    text: 'Banana\nEgg\nTofu',
  });
});

test('the Shortcut’s name stays the one people have already made', () => {
  assert.equal(REMINDERS_SHORTCUT, 'Macro Planner groceries');
});

test('names with commas, &, %, + and accents reach the Shortcut as they are', () => {
  const foods = ['Rice, white, cooked', 'Mac & cheese', 'Milk, 2% fat', 'Jalapeño, raw', 'C+ juice = #1?'];
  const link = remindersLink(toBuy(...foods));
  assert.deepEqual(readLink(link).text.split('\n'), foods);
  // Spaces are %20, since Shortcuts would keep a "+".
  assert.ok(link.includes('Rice%2C%20white%2C%20cooked%0AMac%20%26%20cheese%0AMilk%2C%202%25%20fat%0AJalape%C3%B1o'));
  assert.ok(!/[ +]/.test(link));
});

test('a checked food isn’t sent, and there’s no link once everything’s checked', () => {
  const sent = (doc) => remindersLink(groceryList(doc, {}, TODAY, getFood).flatMap(({ foods }) => foods));
  const eggsBought = checkGrocery(plannedDoc(), 'egg', TODAY);
  assert.equal(readLink(sent(eggsBought)).text, 'butter\nRice, white, cooked');
  assert.equal(sent(checkGrocery(checkGrocery(eggsBought, 'butter', TODAY), 'rice', TODAY)), null);
  assert.equal(remindersLink([]), null);
});
