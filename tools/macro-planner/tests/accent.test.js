import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCENTS, DEFAULT_ACCENT, accentOf, setAccent } from '../js/accent.js';
import { createCoreDoc } from '../js/data.js';
import { setUnits } from '../js/profile.js';

const DOC = createCoreDoc('2026-10-20');

test('there are six accents, blue first and the default', () => {
  assert.deepEqual(ACCENTS.map(({ value }) => value), ['blue', 'violet', 'pink', 'ocean', 'orange', 'black']);
  assert.equal(DEFAULT_ACCENT, 'blue');
});

test('each accent reads back as it was set', () => {
  for (const { value } of ACCENTS) assert.equal(accentOf(setAccent(DOC, value)), value);
});

test('a doc with no accent, no settings or nothing in it is blue', () => {
  assert.equal(accentOf(DOC), 'blue');
  assert.equal(accentOf({ ...DOC, settings: undefined }), 'blue');
  assert.equal(accentOf({}), 'blue');
  assert.equal(accentOf(undefined), 'blue');
});

test('an accent the app doesn’t know is blue', () => {
  for (const accent of ['teal', 'Violet', '', null, 3, 'toString']) assert.equal(accentOf(setAccent(DOC, accent)), 'blue', String(accent));
});

test('setting the accent keeps the other settings and the rest of the doc, and leaves the old doc alone', () => {
  const doc = { ...DOC, settings: { units: 'imperial' } };
  const next = setAccent(doc, 'pink');
  assert.deepEqual(next, { ...doc, settings: { units: 'imperial', accent: 'pink' } });
  assert.deepEqual(doc.settings, { units: 'imperial' });
});

test('switching units keeps the accent', () => {
  assert.equal(accentOf(setUnits(setAccent(DOC, 'ocean'), 'imperial')), 'ocean');
});
