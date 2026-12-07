// Step 1.16: the home-screen manifest, the apple-touch-icon and the
// theme-color metas, checked against tokens.css and the files on disk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const html = read('index.html').toString();
const tokens = read('tokens.css').toString();
const manifest = JSON.parse(read('manifest.webmanifest'));

// Every --bg in tokens.css: the light base first, then the dark blocks.
const bgValues = [...tokens.matchAll(/--bg:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1].toUpperCase());
const lightBg = bgValues[0];
const darkBg = bgValues[1];

// Width and height from a PNG's IHDR chunk.
function pngSize(path) {
  const buf = read(path);
  assert.equal(buf.toString('ascii', 1, 4), 'PNG', `${path} is a PNG`);
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

test('tokens.css: light and dark --bg (the dark blocks agree)', () => {
  assert.equal(lightBg, '#F2F2F7');
  assert.ok(bgValues.length >= 3);
  assert.ok(bgValues.slice(1).every((v) => v === darkBg), 'both dark blocks use one --bg');
});

test('manifest: names, start_url, scope and display', () => {
  assert.equal(manifest.name, 'Split');
  assert.equal(manifest.short_name, 'Split');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
});

test('manifest: colours are the dark --bg from tokens.css', () => {
  assert.equal(manifest.background_color.toUpperCase(), darkBg);
  assert.equal(manifest.theme_color.toUpperCase(), darkBg);
});

test('manifest: icons are relative, exist, and match their sizes', () => {
  assert.ok(manifest.icons.length > 0);
  for (const icon of manifest.icons) {
    assert.ok(!icon.src.startsWith('/') && !/^[a-z]+:/i.test(icon.src), `${icon.src} is relative`);
    assert.ok(existsSync(new URL(icon.src, root)), `${icon.src} exists`);
    const [w, h] = icon.sizes.split('x').map(Number);
    assert.deepEqual(pngSize(icon.src), [w, h], `${icon.src} is ${icon.sizes}`);
  }
  const purposes = (p) => manifest.icons.filter((i) => i.purpose === p).map((i) => i.sizes).sort();
  assert.deepEqual(purposes('any'), ['192x192', '512x512']);
  assert.deepEqual(purposes('maskable'), ['192x192', '512x512']);
});

test('index.html links the manifest and the 180 px apple-touch-icon', () => {
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<link rel="apple-touch-icon" href="apple-touch-icon\.png">/);
  assert.deepEqual(pngSize('apple-touch-icon.png'), [180, 180]);
});

test('index.html: theme-color metas use each theme\'s --bg', () => {
  const metas = [...html.matchAll(/<meta name="theme-color" content="([^"]+)" media="\(prefers-color-scheme: (light|dark)\)">/g)]
    .map((m) => [m[2], m[1].toUpperCase()]);
  assert.deepEqual(metas, [['light', lightBg], ['dark', darkBg]]);
});

test('index.html: home-screen web app metas for iOS', () => {
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(html, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="Split">/);
  assert.match(html, /viewport-fit=cover/, 'content can reach under the status bar; style.css pads with --safe-top');
});
