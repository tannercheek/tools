import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ACCENTS } from '../js/model.js';
import { THEME_CACHE_KEY, themeAttributes, themeCache } from '../js/theme.js';

test('THEME_CACHE_KEY: the key index.html reads', () => {
  assert.equal(THEME_CACHE_KEY, 'split-theme');
});

test('themeAttributes: System leaves data-theme off; Light and Dark set it', () => {
  assert.equal(themeAttributes({ theme: 'system' }).theme, null);
  assert.equal(themeAttributes({ theme: 'light' }).theme, 'light');
  assert.equal(themeAttributes({ theme: 'dark' }).theme, 'dark');
});

test('themeAttributes: every accent passes through', () => {
  for (const accent of ACCENTS) assert.equal(themeAttributes({ accent }).accent, accent);
});

test('themeAttributes: unknown or missing values fall back to System and blue', () => {
  for (const settings of [{}, undefined, null, { theme: 'Dark', accent: 'green' }, { theme: 3, accent: null }]) {
    assert.deepEqual(themeAttributes(settings), { theme: null, accent: 'blue' }, JSON.stringify(settings));
  }
});

test('themeCache: the copy the pre-paint script reads', () => {
  assert.deepEqual(themeCache({ theme: 'system', accent: 'ocean' }), { theme: 'system', accent: 'ocean' });
  assert.deepEqual(themeCache({ theme: 'dark', accent: 'blue' }), { theme: 'dark', accent: 'blue' });
  assert.deepEqual(themeCache({ theme: 'nope' }), { theme: 'system', accent: 'blue' });
});
