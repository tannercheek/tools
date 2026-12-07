import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { MUSCLES } from '../scripts/build-library.mjs';
import {
  VIEW_BOX, VIEWS, parseTags, parseFigure, buildBody, formatBody,
} from '../scripts/build-body.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const D = 'M10 10 L20 10 L20 20 Z';
const svg = (inner, attrs = `viewBox="${VIEW_BOX}"`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${inner}</svg>`;
const muscle = (name) => `<path data-muscle="${name}" d="${D}"/>`;
const all = (names = MUSCLES) => svg(names.map(muscle).join('\n'));

// ── parseTags ───────────────────────────────────────────────────────

test('parseTags reads names, attributes, and which tags open and close', () => {
  assert.deepEqual(parseTags('<svg viewBox="0 0 1 1"><g id=\'a\'><path d="M0 0"/></g></svg>'), [
    { name: 'svg', attrs: { viewBox: '0 0 1 1' }, opens: true, closes: false },
    { name: 'g', attrs: { id: 'a' }, opens: true, closes: false },
    { name: 'path', attrs: { d: 'M0 0' }, opens: true, closes: true },
    { name: 'g', attrs: {}, opens: false, closes: true },
    { name: 'svg', attrs: {}, opens: false, closes: true },
  ]);
});

test('parseTags passes over the declaration, doctype, comments and text', () => {
  const tags = parseTags(`<?xml version="1.0"?>
    <!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/svg11.dtd">
    <!-- <rect width="5"/> -->
    <svg><title>Front view</title></svg>`);
  assert.deepEqual(tags.map((t) => t.name), ['svg', 'title', 'title', 'svg']);
});

test('parseTags copes with > and entities in values, and attributes on new lines', () => {
  const [tag] = parseTags('<path\n  id="a > b &amp; &quot;c&quot;"\n  d = "M0 0"\n/>');
  assert.deepEqual(tag.attrs, { id: 'a > b & "c"', d: 'M0 0' });
});

test('parseTags rejects what it can\'t read', () => {
  assert.throws(() => parseTags('<path data-base d="M0 0"/>'), /Can't read the tag starting "<path data-base.*quoted value/);
  assert.throws(() => parseTags('<path d="M0 0"'), /Can't read the tag/);
  assert.throws(() => parseTags('<path d="M0 0" d="M1 1"/>'), /"d" is there twice/);
});

// ── parseFigure: what it reads ──────────────────────────────────────

test('parseFigure keeps the order and reads muscle, base and whole parts', () => {
  const shapes = parseFigure(svg(`
    <path data-base="head" data-whole="true" d="${D}"/>
    <g><path data-muscle="chest" d="M1 1\n  L2 2\tZ "/></g>
    <path data-base="" d="${D}"/>
    <path data-muscle="lower back" data-whole="" d="${D}"></path>`), 'front');
  assert.deepEqual(shapes, [
    { muscle: null, whole: true, d: D },
    { muscle: 'chest', whole: false, d: 'M1 1 L2 2 Z' },
    { muscle: null, whole: false, d: D },
    { muscle: 'lower back', whole: true, d: D },
  ]);
});

test('parseFigure accepts what Inkscape adds: its own data, metadata and an empty defs', () => {
  const shapes = parseFigure(`<?xml version="1.0" encoding="UTF-8"?>
    <svg viewBox="0,0  200,440" width="200" height="440">
      <sodipodi:namedview id="base"><inkscape:grid type="xygrid"/></sodipodi:namedview>
      <defs id="defs1"/>
      <metadata><rdf:RDF><cc:Work rdf:about=""><dc:format>image/svg+xml</dc:format></cc:Work></rdf:RDF></metadata>
      <g inkscape:label="Layer 1" inkscape:transform-center-x="2" style="fill:none;text-transform:none">${muscle('chest')}</g>
    </svg>`, 'front');
  assert.equal(shapes.length, 1);
});

// ── parseFigure: what it stops on ───────────────────────────────────

test('an unknown muscle stops the build, naming the file, path and muscle', () => {
  const bad = svg(`${muscle('chest')}<path id="p7" data-muscle="quads" d="${D}"/>`);
  assert.throws(() => parseFigure(bad, 'back'), {
    message: 'back.svg: path 2 (id "p7") has an unknown muscle "quads"',
  });
  // Names have to match exactly, and inherited ones don't count.
  for (const name of ['', 'Chest', ' chest', 'lower-back', 'toString']) {
    assert.throws(() => parseFigure(svg(muscle(name)), 'front'), /unknown muscle/, name);
  }
});

test('any drawing element other than a path stops the build', () => {
  for (const name of ['rect', 'circle', 'ellipse', 'line', 'polygon', 'polyline', 'text', 'image', 'use',
    'clipPath', 'mask', 'style', 'svg', 'svg:path']) {
    assert.throws(() => parseFigure(svg(`${muscle('chest')}<${name} id="x"/>`), 'front'), {
      message: `front.svg: only <path> elements can be drawn, found <${name}> (id "x")`,
    });
  }
  assert.throws(() => parseFigure(svg(`<g><g><rect width="5"/></g></g>${muscle('chest')}`), 'front'), /found <rect>/);
});

test('anything inside defs stops the build', () => {
  for (const inner of [muscle('chest'), '<g id="clip"/>']) {
    assert.throws(() => parseFigure(svg(`<defs>${inner}</defs>${muscle('chest')}`), 'front'), /<defs> has to be empty/);
  }
});

test('a transform stops the build, on a path, a group or the svg', () => {
  const path = (attrs) => svg(`<path id="p1" data-muscle="chest" d="${D}" ${attrs}/>`);
  const wanted = /front\.svg: <(path|g|svg)>.*has a transform; apply it/;
  assert.throws(() => parseFigure(path('transform="translate(1 0)"'), 'front'), wanted);
  assert.throws(() => parseFigure(path('transform=""'), 'front'), wanted);
  assert.throws(() => parseFigure(path('style="fill:red; transform: scale(2)"'), 'front'), wanted);
  assert.throws(() => parseFigure(svg(`<g transform="scale(2)">${muscle('chest')}</g>`), 'front'), wanted);
  assert.throws(() => parseFigure(svg(muscle('chest'), `viewBox="${VIEW_BOX}" transform="scale(2)"`), 'front'),
    /svg has a transform/);
});

test('a path needs one of data-muscle and data-base, and a d', () => {
  assert.throws(() => parseFigure(svg(`<path d="${D}"/>`), 'front'), /path 1 needs data-muscle or data-base/);
  assert.throws(() => parseFigure(svg(`<path data-muscle="chest" data-base="" d="${D}"/>`), 'front'), /path 1 has both/);
  assert.throws(() => parseFigure(svg('<path data-muscle="chest"/>'), 'front'), /path 1 has no d/);
  assert.throws(() => parseFigure(svg('<path data-base="" d="  "/>'), 'front'), /path 1 has no d/);
});

test('the viewBox has to be 0 0 200 440', () => {
  assert.throws(() => parseFigure(svg(muscle('chest'), ''), 'front'), /needs viewBox="0 0 200 440", found ""/);
  assert.throws(() => parseFigure(svg(muscle('chest'), 'viewBox="0 0 100 440"'), 'back'), /back\.svg: .*found "0 0 100 440"/);
});

test('a broken or empty file stops the build', () => {
  assert.throws(() => parseFigure('', 'front'), /front\.svg: has no <svg>/);
  assert.throws(() => parseFigure(svg(''), 'front'), /has no paths/);
  assert.throws(() => parseFigure(muscle('chest'), 'front'), /single <svg>/);
  assert.throws(() => parseFigure(all() + all(), 'front'), /single <svg>/);
  assert.throws(() => parseFigure(`<svg viewBox="${VIEW_BOX}"><g>${muscle('chest')}</svg>`, 'front'), /<\/svg> doesn't match <g>/);
  assert.throws(() => parseFigure(`<svg viewBox="${VIEW_BOX}">${muscle('chest')}`, 'front'), /<svg> is never closed/);
  assert.throws(() => parseFigure(`${all()}</g>`, 'front'), /<\/g> doesn't match any open tag/);
  assert.throws(() => parseFigure(svg('<path data-base d="M0 0"/>'), 'back'), /back\.svg: Can't read the tag/);
});

// ── buildBody ───────────────────────────────────────────────────────

test('buildBody: a muscle can be in either view or both', () => {
  const body = buildBody({ front: all(MUSCLES.slice(0, 9)), back: all(MUSCLES.slice(8)) });
  assert.deepEqual(Object.keys(body), ['viewBox', 'front', 'back']);
  assert.equal(body.viewBox, VIEW_BOX);
  assert.equal(body.front.length, 9);
  assert.equal(body.back.length, 9);
});

test('buildBody names every muscle with no shape in either view', () => {
  const some = MUSCLES.filter((m) => m !== 'neck' && m !== 'lower back');
  assert.throws(() => buildBody({ front: all(some), back: all(['chest']) }), {
    message: 'No shape in either drawing for: lower back, neck',
  });
  for (const name of MUSCLES) {
    const rest = all(MUSCLES.filter((m) => m !== name));
    assert.throws(() => buildBody({ front: rest, back: rest }), new RegExp(`for: ${name}$`));
  }
});

// ── Output ──────────────────────────────────────────────────────────

const load = (source) => import(`data:text/javascript,${encodeURIComponent(source)}`);

test('formatBody writes a module that reads back the same, one shape per line', async () => {
  const body = buildBody({ front: all(), back: svg(`<path data-base="" data-whole="" d="${D}"/>`) });
  const source = formatBody(body);
  assert.match(source, /^\/\/ GENERATED by scripts\/build-body\.mjs/);
  assert.deepEqual((await load(source)).BODY, body);
  assert.equal(source.match(/^ {4}\{.*\},$/gm).length, MUSCLES.length + 1);
});

test('data/body.js is up to date with the drawings', async () => {
  const body = buildBody({ front: read('../scripts/figure/front.svg'), back: read('../scripts/figure/back.svg') });
  assert.equal(read('../data/body.js'), formatBody(body), 'run node tools/split/scripts/build-body.mjs');
  assert.deepEqual((await import('../data/body.js')).BODY, body);
});

test('our drawings: both views have muscles, base parts, and whole and half shapes', () => {
  for (const view of VIEWS) {
    const shapes = parseFigure(read(`../scripts/figure/${view}.svg`), view);
    assert.deepEqual(new Set(shapes.map((s) => s.muscle !== null)), new Set([true, false]), view);
    assert.deepEqual(new Set(shapes.map((s) => s.whole)), new Set([true, false]), view);
  }
});
