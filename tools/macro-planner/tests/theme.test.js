import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { accentOf, setAccent } from '../js/accent.js';
import { createCoreDoc } from '../js/data.js';
import { setUnits } from '../js/profile.js';
import { THEME_COPY_KEY, saveThemeCopy } from '../js/store.js';
import { DEFAULT_THEME, THEMES, setTheme, themeOf } from '../js/theme.js';
import { createFakeStorage } from './fake-storage.js';

const DOC = createCoreDoc('2026-10-20');
const readAppFile = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('there are three themes, system first and the default', () => {
  assert.deepEqual(THEMES.map(({ value }) => value), ['system', 'light', 'dark']);
  assert.equal(DEFAULT_THEME, 'system');
});

test('each theme reads back as it was set', () => {
  for (const { value } of THEMES) assert.equal(themeOf(setTheme(DOC, value)), value);
});

test('a doc with no theme, no settings or nothing in it follows the system', () => {
  assert.equal(themeOf(DOC), 'system');
  assert.equal(themeOf({ ...DOC, settings: undefined }), 'system');
  assert.equal(themeOf({}), 'system');
  assert.equal(themeOf(undefined), 'system');
});

test('a theme the app doesn’t know follows the system', () => {
  for (const theme of ['sepia', 'Dark', '', null, 3, 'toString']) assert.equal(themeOf(setTheme(DOC, theme)), 'system', String(theme));
});

test('setting the theme keeps the other settings and the rest of the doc, and leaves the old doc alone', () => {
  const doc = { ...DOC, settings: { units: 'imperial', accent: 'pink' } };
  const next = setTheme(doc, 'dark');
  assert.deepEqual(next, { ...doc, settings: { units: 'imperial', accent: 'pink', theme: 'dark' } });
  assert.deepEqual(doc.settings, { units: 'imperial', accent: 'pink' });
});

test('switching units or the accent keeps the theme, and the theme keeps the accent', () => {
  const doc = setTheme(setAccent(DOC, 'ocean'), 'light');
  assert.equal(accentOf(doc), 'ocean');
  assert.equal(themeOf(setUnits(doc, 'imperial')), 'light');
  assert.equal(themeOf(setAccent(doc, 'pink')), 'light');
});

// --- This device's copy (SPEC §4.2) ---

test('the device copy holds a picked theme, and system clears it', () => {
  const storage = createFakeStorage();
  saveThemeCopy(storage, 'dark');
  assert.equal(storage.getItem(THEME_COPY_KEY), 'dark');
  saveThemeCopy(storage, 'light');
  assert.equal(storage.getItem(THEME_COPY_KEY), 'light');
  saveThemeCopy(storage, 'system');
  assert.equal(storage.getItem(THEME_COPY_KEY), null);
});

test('index.html reads the same copy', async () => {
  assert.ok((await readAppFile('index.html')).includes(`localStorage.getItem('${THEME_COPY_KEY}')`));
});

// --- tokens.css ---

test('the dark values are the same for a dark phone and for Dark picked', async () => {
  const css = (await readAppFile('tokens.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  // The custom properties of the rule with exactly these selectors.
  const values = (...selectors) => {
    const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(
      ([, list, body]) => body.includes('--') && list.split(',').map((each) => each.trim()).join() === selectors.join(),
    );
    assert.ok(rule, selectors.join());
    return rule[2].split(';').map((line) => line.trim()).filter(Boolean);
  };
  const phone = ':root:not([data-theme="light"])';
  const picked = ':root[data-theme="dark"]';
  assert.deepEqual(values(picked), values(phone));
  assert.deepEqual(values(picked, `${picked} [data-accent]`), values(phone, `${phone} [data-accent]`));
});
