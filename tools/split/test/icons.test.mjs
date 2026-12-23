import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { PATHS } from '../js/ui/icons.js';
import { TABS } from '../app.js';
import { KIND_ICONS } from '../js/ui/library-sheet.js';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('every icon the app names is copied in', () => {
  const code = source('../app.js') + source('../js/ui/components.js') + source('../js/ui/library-sheet.js')
    + source('../js/ui/plan.js') + source('../js/ui/workout.js') + source('../js/ui/today.js')
    + source('../js/ui/session.js') + source('../js/ui/session-cards.js') + source('../js/ui/value-sheet.js')
    + source('../js/ui/history.js') + source('../js/ui/settings.js') + source('../js/ui/rule-sheet.js')
    + source('../js/ui/progress.js') + source('../js/ui/save-workout.js');
  const named = [...code.matchAll(/icon(?:\(|:\s*)'([a-z0-9-]+)'/g)].map((m) => m[1]);
  // The sync indicator's icons sit in a lookup table (DESIGN §7.19).
  named.push('cloud-check', 'refresh-cw', 'hard-drive', 'cloud-off', ...TABS.map((t) => t.icon));
  // So do the Library's kind icons (DESIGN §8).
  named.push(...Object.values(KIND_ICONS));
  assert.ok(named.length > 10);
  for (const name of named) assert.ok(Object.hasOwn(PATHS, name), `missing icon "${name}"`);
});

test('icon paths are bare SVG children, no wrapper or attributes that fight CSS', () => {
  for (const [name, paths] of Object.entries(PATHS)) {
    assert.match(paths, /^<(path|circle|rect|line) /, name);
    assert.doesNotMatch(paths, /<svg|stroke-width|fill=|class=/, name);
  }
});
