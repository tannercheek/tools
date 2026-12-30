import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import { ACCENTS } from '../js/model.js';

const css = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// Every custom property in the text: { '--bg': '#0E0E0E', … }.
const props = (text) => Object.fromEntries(
  [...text.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));

// A theme block with each var(--x) replaced by its value in the same block.
const resolved = (theme) => Object.fromEntries(Object.entries(theme).map(([name, value]) => {
  let v = value;
  for (let m; (m = /^var\((--[\w-]+)\)$/.exec(v)) && theme[m[1]]; ) v = theme[m[1]];
  return [name, v];
}));

// An accent's values.
const accent = (name) => props(css.match(new RegExp(`\\[data-accent="${name}"\\]\\s*\\{([^}]*)\\}`))?.[1] ?? '');

// docs/Playful-design-system.md, Accent: solid, dark, soft.
const DESIGN_ACCENTS = {
  blue: ['#2B5CE6', '#1C3FAE', '#EAF0FF'],
  violet: ['#6C4CF5', '#4B30C9', '#F0ECFF'],
  pink: ['#D6297B', '#A01859', '#FFEBF4'],
  ocean: ['#0B7C8E', '#075663', '#E3F5F8'],
  orange: ['#C4500A', '#8F3703', '#FFEFE4'],
  black: ['#1F1F24', '#000000', '#EFEFF3'],
};

test('the accents are the design system\'s, exactly', () => {
  assert.deepEqual(ACCENTS, Object.keys(DESIGN_ACCENTS));
  assert.deepEqual([...css.matchAll(/\[data-accent="(\w+)"\]/g)].map((m) => m[1]), ACCENTS);
  for (const [name, values] of Object.entries(DESIGN_ACCENTS)) {
    const own = accent(name);
    assert.deepEqual([own['--acc'], own['--acc-dark'], own['--acc-soft']], values, name);
  }
});

test('every accent reads: white on the solid, dark on its soft, night on black', () => {
  for (const name of ACCENTS) {
    const own = accent(name);
    for (const [text, surface] of [
      ['#FFFFFF', own['--acc']], [own['--acc-dark'], own['--acc-soft']], [own['--acc-night'], '#000000'],
    ]) {
      const ratio = contrast(text, surface);
      assert.ok(ratio >= 4.5, `${name}: ${text} on ${surface} is ${ratio.toFixed(2)} : 1`);
    }
  }
});

// No category colours. Strength is an ink dot, cardio a grey
// ring, in every theme; the shapes tell them apart.
test('the calendar colours: ink dot and grey ring, in light and dark', () => {
  const light = css.match(/:root\s*\{\s*color-scheme: light;([^}]*)\}/)[1];
  const dark = [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => props(m[1]));
  assert.equal(props(light)['--calendar-cardio'], 'var(--text-2)');
  assert.equal(dark.length, 2);
  for (const block of dark) assert.equal(block['--calendar-cardio'], 'var(--text-2)');
  assert.equal(props(css)['--calendar-strength'], 'var(--text)');
});

// PLAN 17.4: the calendar sits on a --fill panel. Cardio's ring and today's
// have to show there (WCAG's 3 : 1 for shapes), and an empty day's dot can't
// be --track, which all but matches the panel.
test('the calendar shows on its panel: rings at 3 : 1, today in the accent', () => {
  const all = props(css);
  assert.equal(all['--calendar-today'], 'var(--accent)');
  assert.equal(all['--calendar-none'], 'var(--edge)');
  const light = resolved(props(css.match(/:root\s*\{\s*color-scheme: light;([^}]*)\}/)[1]));
  const dark = [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => resolved(props(m[1])));
  for (const [name, theme, solid] of [['light', light, '--acc'], ['dark', dark[0], '--acc-night'], ['dark forced', dark[1], '--acc-night']]) {
    assert.ok(contrast(theme['--calendar-cardio'], theme['--fill']) >= 3, `${name}: cardio`);
    for (const own of ACCENTS) {
      const ratio = contrast(accent(own)[solid], theme['--fill']);
      assert.ok(ratio >= 3, `${name}: today in ${own} is ${ratio.toFixed(2)} : 1`);
    }
  }
});

test('the two dark blocks are identical (DESIGN §2.1)', () => {
  const [media, forced] = [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => props(m[1]));
  assert.ok(Object.keys(media).length > 25);
  assert.deepEqual(media, forced);
});

// PLAN 13.1: text stays readable (WCAG AA, 4.5 : 1) on every surface it
// sits on, in light and in both dark blocks. Text tokens lead to opaque hex
// so this can be checked.
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('text contrast is at least 4.5 : 1 on --bg, --surface, --key-face and --fill', () => {
  const light = resolved(props(css.match(/:root\s*\{\s*color-scheme: light;([^}]*)\}/)[1]));
  const dark = [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => resolved(props(m[1])));
  for (const [name, theme] of [['light', light], ['dark', dark[0]], ['dark forced', dark[1]]]) {
    for (const text of ['--text', '--text-2', '--text-3', '--green-dark', '--red-dark']) {
      for (const surface of ['--bg', '--surface', '--key-face', '--fill']) {
        assert.match(theme[text], /^#[0-9A-F]{6}$/, `${name} ${text} is opaque hex`);
        assert.match(theme[surface], /^#[0-9A-F]{6}$/, `${name} ${surface} is opaque hex`);
        const ratio = contrast(theme[text], theme[surface]);
        assert.ok(ratio >= 4.5, `${name}: ${text} on ${surface} is ${ratio.toFixed(2)} : 1`);
      }
    }
  }
});

// A see-through colour laid over another.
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

// PLAN 17.2: a selected key (segment, chip, effort, row) is --accent-text on
// --accent-soft. Light is covered by the accents' own test above; dark's
// soft is the accent at 20% over black.
// The accent's names in dark: one rule per dark case, on <html> and on any
// element with a data-accent of its own (Settings' swatches).
const darkAccents = () => ['light', 'dark'].map((theme) => {
  const root = theme === 'light' ? ':root:not([data-theme="light"])' : ':root[data-theme="dark"]';
  const at = css.indexOf(`${root} [data-accent] {`);
  assert.ok(at > 0, root);
  assert.match(css.slice(0, at), new RegExp(`${root.replace(/[[\]().]/g, '\\$&')},\\s*$`));
  return props(css.slice(at, css.indexOf('}', at)));
});

test('a swatch gets its own accent: the same names in light and dark', () => {
  const light = props(css.match(/:root,\s*\[data-accent\]\s*\{([^}]*)\}/)[1]);
  assert.equal(light['--accent'], 'var(--acc)');
  assert.equal(light['--accent-dark'], 'var(--acc-dark)');
  for (const dark of darkAccents()) assert.deepEqual(Object.keys(dark), Object.keys(light));
});

test('a selected key reads in dark: every accent on its soft', () => {
  const [media, forced] = darkAccents();
  assert.deepEqual(media, forced);
  assert.equal(media['--accent-text'], 'var(--acc-night)');
  assert.equal(media['--accent-soft'], 'color-mix(in srgb, var(--acc-night) 20%, #000000)');
  for (const block of [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => props(m[1]))) {
    for (const name of ACCENTS) {
      const night = accent(name)['--acc-night'];
      const soft = toHex(rgba(night).slice(0, 3).map((c) => c * 0.2));
      for (const [what, text] of [['accent text', night], ['--gray', block['--gray']]]) {
        const ratio = contrast(text, soft);
        assert.ok(ratio >= 4.5, `${name}: ${what} on its soft is ${ratio.toFixed(2)} : 1`);
      }
    }
  }
});

test('a selected key\'s sub line reads in light: --gray on every soft', () => {
  const gray = props(css.match(/:root\s*\{\s*color-scheme: light;([^}]*)\}/)[1])['--gray'];
  for (const name of Object.keys(DESIGN_ACCENTS)) {
    const ratio = contrast(gray, accent(name)['--acc-soft']);
    assert.ok(ratio >= 4.5, `${name}: ${ratio.toFixed(2)} : 1`);
  }
});

// PLAN 17.3: a logged set row is its result colour at 10% over the card.
test('text on done and missed set rows is at least 4.5 : 1', () => {
  assert.match(css, /--row-bg-done: color-mix\(in srgb, var\(--green\) 10%, transparent\);/);
  assert.match(css, /--row-bg-missed: color-mix\(in srgb, var\(--red\) 10%, transparent\);/);
  const light = resolved(props(css.match(/:root\s*\{\s*color-scheme: light;([^}]*)\}/)[1]));
  const dark = [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => resolved(props(m[1])));
  for (const [name, theme] of [['light', light], ['dark', dark[0]], ['dark forced', dark[1]]]) {
    for (const [tint, own] of [['--green', '--green-dark'], ['--red', '--red-dark']]) {
      const row = over(`rgba(${rgba(theme[tint]).slice(0, 3).join(', ')}, 0.1)`, theme['--bg']);
      for (const text of ['--text', '--text-2', own]) {
        const ratio = contrast(theme[text], row);
        assert.ok(ratio >= 4.5, `${name}: ${text} on a ${tint} row is ${ratio.toFixed(2)} : 1`);
      }
    }
  }
});

// PLAN 17.5: Stats' charts, map and rep-max table sit on --fill panels.
// Words need 4.5 : 1 there and on the marked rep-max row (--track); the
// accent's latest point or bar, a shape, needs 3 : 1.
test('Stats reads on its panels: labels at 4.5 : 1, the accent at 3 : 1', () => {
  const all = props(css);
  assert.equal(all['--chart-bg'], 'var(--fill)');
  assert.equal(all['--chart-line'], 'var(--ink)');
  assert.equal(all['--chart-bar'], 'var(--ink)');
  assert.equal(all['--chart-bar-card'], 'var(--mute)');
  assert.equal(all['--chart-grid'], 'var(--track)');
  assert.equal(all['--chart-axis'], 'var(--text-2)');
  for (const name of ['--chart-point', '--chart-bar-latest']) assert.equal(all[name], 'var(--accent)');
  const light = resolved(props(css.match(/:root\s*\{\s*color-scheme: light;([^}]*)\}/)[1]));
  const dark = [...css.matchAll(/\{\s*color-scheme: dark;([^}]*)\}/g)].map((m) => resolved(props(m[1])));
  for (const [name, theme, solid] of [['light', light, '--acc'], ['dark', dark[0], '--acc-night'], ['dark forced', dark[1], '--acc-night']]) {
    for (const surface of ['--fill', '--track']) {
      for (const text of ['--text', '--text-2', '--text-3']) {
        const ratio = contrast(theme[text], theme[surface]);
        assert.ok(ratio >= 4.5, `${name}: ${text} on ${surface} is ${ratio.toFixed(2)} : 1`);
      }
    }
    for (const own of ACCENTS) {
      const ratio = contrast(accent(own)[solid], theme['--fill']);
      assert.ok(ratio >= 3, `${name}: ${own} on the panel is ${ratio.toFixed(2)} : 1`);
    }
  }
});

// A misspelt or removed token fails silently in CSS, so check them here.
// --kb-inset is set at runtime by openSheet.
test('every custom property style.css and tokens.css use is defined', () => {
  const style = readFileSync(new URL('../style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const defined = new Set([...(css + style).matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
  const used = new Set([...(css + style).matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((name) => !defined.has(name) && name !== '--kb-inset'), []);
});

// PLAN 17.8: a token nothing uses is a leftover. Used means from style.css,
// read by a UI module (the chart's sizes), or from a token that is used.
test('every token is used', () => {
  const style = readFileSync(new URL('../style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const names = (text) => [...text.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]);
  const uses = new Map();
  for (const [, name, value] of css.matchAll(/(--[\w-]+):\s*([^;]+);/g)) uses.set(name, [...(uses.get(name) ?? []), ...names(value)]);
  const chart = readFileSync(new URL('../js/ui/chart.js', import.meta.url), 'utf8');
  const used = new Set([...names(style), ...[...chart.matchAll(/'(--[\w-]+)'/g)].map((m) => m[1])]);
  for (const name of used) for (const next of uses.get(name) ?? []) used.add(next);
  assert.deepEqual([...uses.keys()].filter((name) => !used.has(name)), []);
});

// PLAN 17.8: colours live in tokens.css; nothing is blurred, see-through
// glass or a gradient, and an edge is never a soft shadow.
test('style.css and the app\'s code hold no colours, and no glass', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const style = read('../style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(style, /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/i);
  assert.doesNotMatch(style, /backdrop-filter|gradient\(|blur\(|drop-shadow/);
  for (const [, value] of style.matchAll(/box-shadow:\s*([^;]+);/g)) assert.match(value, /^(none|inset 0 calc\(var\(--key-edge-w\) \* -1\) 0 var\(--[\w-]+\))$/);
  const ui = readdirSync(new URL('../js/ui/', import.meta.url)).map((file) => `../js/ui/${file}`);
  for (const path of ['../app.js', '../js/theme.js', '../js/model.js', ...ui]) {
    assert.doesNotMatch(read(path).replace(/^\s*\/\/.*$/gm, ''), /['"`:\s]#(?:[0-9a-f]{3}|[0-9a-f]{6})\b|\brgba?\(/i, path);
  }
});

// The zoomed-in layout is in two files, and media queries can't read tokens.
test('the zoomed-in width is the same in tokens.css and style.css', () => {
  const style = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  for (const text of [css, style]) assert.equal(text.match(/@media \(max-width: 300px\) \{/g)?.length, 1);
});
