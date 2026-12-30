import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import { SCREENS, TABS, parseRoute, isTabScreen, backHref } from '../app.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('index.html has the four SPEC meta tags', () => {
  assert.match(html, /<title>Split<\/title>/);
  assert.match(html, /<meta name="description" content="Hybrid workout tracker">/);
  assert.match(html, /<meta name="icon" content="folder">/);
  assert.match(html, /<meta name="tags" content="fitness, health">/);
});

test('index.html loads the shell pieces', () => {
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /fonts\.googleapis\.com\/css2\?family=Geist:/);
  assert.doesNotMatch(html, /Geist\+Mono/, 'values use Geist with tabular figures (PLAN 13.1)');
  assert.match(html, /<link rel="stylesheet" href="tokens\.css">/);
  assert.match(html, /<link rel="stylesheet" href="style\.css">/);
  assert.match(html, /<div id="app"><\/div>/);
  assert.match(html, /<script type="module" src="app\.js"><\/script>/);
});

test('index.html sets the theme before any stylesheet paints', () => {
  const script = html.indexOf("localStorage.getItem('split-theme')");
  assert.ok(script > 0, 'pre-paint script reads split-theme');
  assert.ok(script < html.indexOf('href="tokens.css"'), 'script comes before tokens.css');
  assert.match(html, /<link rel="icon" href="favicon\.svg" type="image\/svg\+xml">/);
});

// Run index.html's inline script against a stand-in document and storage.
function prePaint(stored) {
  const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const documentElement = { dataset: {} };
  const localStorage = { getItem: () => stored };
  new Function('document', 'localStorage', code)({ documentElement }, localStorage);
  return documentElement.dataset;
}

test('pre-paint script: applies a forced theme and the accent', () => {
  assert.deepEqual(prePaint(JSON.stringify({ theme: 'dark', accent: 'ocean' })), { theme: 'dark', accent: 'ocean' });
  assert.deepEqual(prePaint(JSON.stringify({ theme: 'light', accent: 'violet' })), { theme: 'light', accent: 'violet' });
});

test('pre-paint script: System, nothing stored, or junk leave data-theme off', () => {
  assert.deepEqual(prePaint(JSON.stringify({ theme: 'system', accent: 'pink' })), { accent: 'pink' });
  assert.deepEqual(prePaint(null), {});
  assert.deepEqual(prePaint('{not json'), {});
});

// SPEC §8: if the figure can't load, the bars still show. A normal import
// of data/body.js would stop the whole app from loading with it.
test('data/body.js is only loaded with import(), so the app works without it', () => {
  const root = new URL('../', import.meta.url);
  const files = ['app.js', ...readdirSync(new URL('js/', root), { recursive: true })
    .filter((name) => name.endsWith('.js')).map((name) => `js/${name}`)];
  const uses = files.flatMap((name) => readFileSync(new URL(name, root), 'utf8').split('\n')
    .filter((line) => /['"][^'"]*data\/body\.js['"]/.test(line))
    .map((line) => `${name}: ${line.trim()}`));
  assert.deepEqual(uses, ["js/ui/muscles.js: loading ??= import('../../data/body.js')"]);
});

test('the screens exist', () => {
  assert.deepEqual(Object.keys(SCREENS), ['today', 'plan', 'history', 'progress', 'settings', 'session']);
});

test('parseRoute reads each screen', () => {
  for (const id of Object.keys(SCREENS)) {
    assert.deepEqual(parseRoute(`#/${id}`), { screen: id, params: [], known: true });
  }
});

test('parseRoute keeps sub-route params', () => {
  assert.deepEqual(parseRoute('#/plan/r1/w2'), { screen: 'plan', params: ['r1', 'w2'], known: true });
  assert.deepEqual(parseRoute('#/history/s-9'), { screen: 'history', params: ['s-9'], known: true });
  assert.deepEqual(parseRoute('#/plan/bad%'), { screen: 'plan', params: ['bad%'], known: true });
});

test('parseRoute falls back to Train (#/today)', () => {
  for (const hash of ['', '#', '#/', '#/nope', '#/toString', '#/__proto__', undefined]) {
    assert.deepEqual(parseRoute(hash), { screen: 'today', params: [], known: false });
  }
});

test('the tab bar: Train, History, Stats, Plan on their old routes (DESIGN §7.9)', () => {
  assert.deepEqual(TABS.map((t) => [t.id, t.label, t.icon, t.href]), [
    ['today', 'Train', 'dumbbell', '#/today'],
    ['history', 'History', 'history', '#/history'],
    ['progress', 'Stats', 'chart-column', '#/progress'],
    ['plan', 'Plan', 'clipboard-list', '#/plan'],
  ]);
});

test('isTabScreen: top-level tab routes only; Settings, Session and sub-routes are not', () => {
  assert.equal(isTabScreen(parseRoute('#/today')), true);
  assert.equal(isTabScreen(parseRoute('#/plan')), true);
  assert.equal(isTabScreen(parseRoute('#/progress')), true);
  assert.equal(isTabScreen(parseRoute('#/settings')), false);
  assert.equal(isTabScreen(parseRoute('#/session')), false);
  assert.equal(isTabScreen(parseRoute('#/plan/r1')), false);
  assert.equal(isTabScreen(parseRoute('#/history/s1')), false);
});

test('backHref: one level up; Settings and Session go back to Train', () => {
  assert.equal(backHref(parseRoute('#/settings')), '#/today');
  assert.equal(backHref(parseRoute('#/session')), '#/today');
  assert.equal(backHref(parseRoute('#/plan/r1')), '#/plan');
  assert.equal(backHref(parseRoute('#/plan/r1/w2')), '#/plan/r1');
  assert.equal(backHref(parseRoute('#/history/a b')), '#/history');
  assert.equal(backHref(parseRoute('#/plan/a%20b/w2')), '#/plan/a%20b');
});
