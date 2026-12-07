import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ACCENTS } from '../js/model.js';

const css = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// Every custom property in the text: { '--bg': '#0E0E0E', … }.
const props = (text) => Object.fromEntries(
  [...text.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));

// An accent's values, from all of its blocks.
const accent = (name) => props(
  [...css.matchAll(new RegExp(`:root\\[data-accent="${name}"\\]\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]).join('\n'));

// PLAN 7.2: each accent's calendar partner.
const CARDIO_PARTNER = {
  lime: 'violet', orange: 'blue', blue: 'orange', white: 'blue',
  pink: 'aqua', violet: 'lime', aqua: 'pink', sand: 'blue',
};

test('each accent\'s cardio colour is its partner\'s fill and ink', () => {
  assert.deepEqual(Object.keys(CARDIO_PARTNER).sort(), [...ACCENTS].sort());
  for (const name of ACCENTS) {
    const own = accent(name);
    const partner = accent(CARDIO_PARTNER[name]);
    assert.match(own['--acc-cardio-fill'], /^#[0-9A-F]{6}$/, name);
    assert.match(own['--acc-cardio-ink'], /^#[0-9A-F]{6}$/, name);
    assert.equal(own['--acc-cardio-fill'], partner['--acc-fill'], name);
    assert.equal(own['--acc-cardio-ink'], partner['--acc-ink'], name);
    assert.notEqual(own['--acc-cardio-fill'], own['--acc-fill'], name);
    assert.notEqual(own['--acc-cardio-ink'], own['--acc-ink'], name);
  }
});

test('the calendar colours: ink in light, fill in dark', () => {
  const light = css.match(/:root\s*\{\s*color-scheme: light;([^}]*)\}/)[1];
  const dark = [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => props(m[1]));
  assert.equal(props(light)['--calendar-cardio'], 'var(--acc-cardio-ink)');
  assert.equal(dark.length, 2);
  for (const block of dark) assert.equal(block['--calendar-cardio'], 'var(--acc-cardio-fill)');
  assert.equal(props(css)['--calendar-strength'], 'var(--accent-ink)');
});

test('the two dark blocks are identical (DESIGN §2.1)', () => {
  const [media, forced] = [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => props(m[1]));
  assert.ok(Object.keys(media).length > 30);
  assert.deepEqual(media, forced);
});

// PLAN 13.1: text stays readable (WCAG AA, 4.5 : 1) on every surface it
// sits on, in light and in both dark blocks. Text tokens are opaque hex so
// this can be checked; --text-4 is for icons and empty boxes only.
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('text contrast is at least 4.5 : 1 on --bg, --surface and --raised', () => {
  const light = props(css.match(/:root\s*\{\s*color-scheme: light;([^}]*)\}/)[1]);
  const dark = [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => props(m[1]));
  for (const [name, theme] of [['light', light], ['dark', dark[0]], ['dark forced', dark[1]]]) {
    for (const text of ['--text', '--text-2', '--text-3']) {
      for (const surface of ['--bg', '--surface', '--raised']) {
        assert.match(theme[text], /^#[0-9A-F]{6}$/, `${name} ${text} is opaque hex`);
        assert.match(theme[surface], /^#[0-9A-F]{6}$/, `${name} ${surface} is opaque hex`);
        const ratio = contrast(theme[text], theme[surface]);
        assert.ok(ratio >= 4.5, `${name}: ${text} on ${surface} is ${ratio.toFixed(2)} : 1`);
      }
    }
  }
});

// PLAN 13.2: chips, segments, quick chips, the effort track and quiet
// buttons sit on --fill-secondary, which is see-through in dark. Their text
// (--text and --text-2) has to read on that fill laid over the page and
// over a card or sheet.
const rgba = (value) => {
  if (value.startsWith('#')) return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)).concat(1);
  const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number);
  return [r, g, b, a];
};
const toHex = (rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const over = (top, base) => {
  const [r, g, b, a] = rgba(top);
  const under = rgba(base);
  return toHex([r, g, b].map((c, i) => c * a + under[i] * (1 - a)));
};

test('text on --fill-secondary is at least 4.5 : 1 over --bg and --surface', () => {
  const light = props(css.match(/:root\s*\{\s*color-scheme: light;([^}]*)\}/)[1]);
  const dark = [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => props(m[1]));
  for (const [name, theme] of [['light', light], ['dark', dark[0]], ['dark forced', dark[1]]]) {
    for (const base of ['--bg', '--surface']) {
      const fill = over(theme['--fill-secondary'], theme[base]);
      for (const text of ['--text', '--text-2']) {
        const ratio = contrast(theme[text], fill);
        assert.ok(ratio >= 4.5, `${name}: ${text} on --fill-secondary over ${base} is ${ratio.toFixed(2)} : 1`);
      }
    }
  }
});
