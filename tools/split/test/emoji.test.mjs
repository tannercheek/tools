import { test } from 'node:test';
import assert from 'node:assert/strict';

import { workoutEmoji, defaultEmoji, readEmoji, isEmoji, typedEmoji } from '../js/emoji.js';

const exercises = new Map([
  { id: 'bench', kind: 'weighted', region: 'upper' },
  { id: 'row', kind: 'weighted', region: 'upper' },
  { id: 'squat', kind: 'weighted', region: 'lower' },
  { id: 'lunge', kind: 'bodyweight', region: 'lower' },
  { id: 'run', kind: 'cardio' },
].map((e) => [e.id, e]));
const emoji = (name, ...ids) => defaultEmoji({ name, slots: ids.map((exerciseId) => ({ exerciseId })) }, exercises);

test('lifting is the arm, and mostly lower body is the leg', () => {
  assert.equal(emoji('Upper A', 'bench', 'row'), '💪');
  assert.equal(emoji('Lower A', 'squat', 'lunge', 'bench'), '🦵');
  assert.equal(emoji('Full body', 'squat', 'bench'), '💪', 'an even split is lifting');
});

test('cardio only is the runner, or the shoe for a long one', () => {
  assert.equal(emoji('Easy run', 'run'), '🏃');
  assert.equal(emoji('Long run', 'run'), '👟');
  assert.equal(emoji('Belongings', 'run'), '🏃', 'long has to be a word');
});

test('cardio at the end of a strength day doesn\'t change it', () => {
  assert.equal(emoji('Lower B', 'squat', 'run'), '🦵');
  assert.equal(emoji('Long day', 'bench', 'run'), '💪');
});

test('an empty workout or an unknown exercise is lifting', () => {
  assert.equal(emoji('New'), '💪');
  assert.equal(emoji('Old', 'gone'), '💪');
});

// ── Chosen (phase 17) ──

test('a chosen emoji shows instead of the default, whatever the workout holds', () => {
  const workout = { name: 'Lower A', slots: [{ exerciseId: 'squat' }] };
  assert.equal(workoutEmoji(workout, exercises), '🦵');
  assert.equal(workoutEmoji({ ...workout, emoji: '🔥' }, exercises), '🔥');
  assert.equal(workoutEmoji({ ...workout, name: 'Long run', emoji: '🔥' }, exercises), '🔥');
  // Before the library loads there's only the chosen one to show.
  assert.equal(workoutEmoji({ ...workout, emoji: '🔥' }, null), '🔥');
  assert.equal(workoutEmoji(workout, null), '');
});

// ── Reading typed text ──

const WHOLE = [
  '💪', '🏃', '⭐', '❤️', '☺️', '🏋️',   // plain, and marked as emoji
  '👍🏽', '🏋🏿', '☝🏻',                   // skin tones
  '🇺🇸', '🇯🇵', '🏴󠁧󠁢󠁳󠁣󠁴󠁿',                   // flags, one with tags
  '👩‍🚀', '👨‍👩‍👧‍👦', '🏃🏽‍♀️', '🧑🏻‍❤️‍💋‍🧑🏿', '❤️‍🔥', '🏴‍☠️', '🏳️‍🌈', '🏃🏾‍♂️‍➡️',   // joined
  '1️⃣', '#️⃣',                          // keycaps
];

test('one emoji is one, however many codes it takes', () => {
  for (const emoji of WHOLE) {
    assert.equal(readEmoji(emoji), emoji);
    assert.equal(isEmoji(emoji), true, emoji);
  }
});

test('the first emoji is read out of longer text', () => {
  assert.equal(readEmoji('run 🏃🏽‍♀️ fast 🔥'), '🏃🏽‍♀️');
  assert.equal(readEmoji('🇺🇸🇯🇵'), '🇺🇸');
  assert.equal(readEmoji('👩‍🚀👍🏽'), '👩‍🚀');
  assert.equal(isEmoji('💪🔥'), false);
  assert.equal(isEmoji(' 💪'), false);
  assert.equal(isEmoji('💪a'), false);
});

test('letters, digits and other symbols are refused', () => {
  for (const text of ['', ' ', 'a', 'Upper A', '5', '123', '#', '*', 'é', '日', '→', '★', '5\uFE0F', '\uFE0F', '\u200D', '🏽', '🇺', null, undefined]) {
    assert.equal(readEmoji(text), null, JSON.stringify(text));
    assert.equal(isEmoji(text), false, JSON.stringify(text));
  }
  for (const value of [5, true, {}, ['💪']]) assert.equal(isEmoji(value), false);
});

test('a heart typed without its emoji mark gets it, so it isn\'t drawn as text', () => {
  assert.equal(readEmoji('\u2764'), '\u2764\uFE0F');
  assert.equal(readEmoji('\u2764\uFE0E'), null, 'marked as text');
});

test('an emoji newer than this browser still counts', () => {
  const unknown = '\u{1FAFF}';
  assert.equal(isEmoji(unknown), true);
});

test('typedEmoji: the new one, not the one the field opened with', () => {
  assert.equal(typedEmoji('🔥', '💪'), '🔥', 'typed over it');
  assert.equal(typedEmoji('💪🔥', '💪'), '🔥', 'typed after it');
  assert.equal(typedEmoji('🔥💪', '💪'), '🔥', 'typed before it');
  assert.equal(typedEmoji('💪', '💪'), '💪', 'the same one, over it');
  assert.equal(typedEmoji('💪💪', '💪'), '💪', 'the same one, after it');
  assert.equal(typedEmoji('👩‍🚀', '👩'), '👩‍🚀', 'one that starts with the same picture');
  assert.equal(typedEmoji('💪a', '💪'), null);
  assert.equal(typedEmoji('a', '💪'), null);
  assert.equal(typedEmoji('a🔥', '💪'), '🔥');
  assert.equal(typedEmoji('', '💪'), null);
  assert.equal(typedEmoji('🔥', ''), '🔥', 'nothing shown yet');
});
