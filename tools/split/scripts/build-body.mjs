// Split — build data/body.js from our own figure drawings.
//
//   node tools/split/scripts/build-body.mjs
//
// Reads scripts/figure/front.svg and back.svg, checks them and writes
// data/body.js. Never hand-edit the output: change the drawings and re-run.
//
// The drawings, both viewBox="0 0 200 440":
//   - Only <path> elements, with no transforms. Groups are fine.
//   - Each path has data-muscle="chest" (one of the 17 names) or data-base.
//   - A path is the left half (x 0–100), which the app mirrors, unless it
//     has data-whole. Shapes are drawn in order, so later ones are on top.
//   - Attributes need a value to be valid SVG: data-base="head",
//     data-whole="true". data-base's value is only a note.
//
// Everything above main() is pure and exported for test/build-body.test.mjs.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { MUSCLES } from './build-library.mjs';

export const VIEW_BOX = '0 0 200 440';
export const VIEWS = ['front', 'back'];

// Elements that hold or describe shapes but draw nothing. <defs> has to be
// empty (Inkscape always writes one).
const CONTAINERS = ['svg', 'g', 'defs', 'title', 'desc', 'metadata'];

// Inkscape's own data, such as <sodipodi:namedview>. It draws nothing.
const EDITOR_PREFIX = /^(?:sodipodi|inkscape|rdf|cc|dc):/;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

// ── Parsing ─────────────────────────────────────────────────────────

// The tags in an SVG file, in order: { name, attrs, opens, closes }. A
// self-closing tag does both. Comments, the XML declaration, the doctype
// and text are passed over. This reads what drawing apps write, not all of
// XML; anything else throws.
export function parseTags(svg) {
  const source = svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '');
  const tag = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
  const tags = [];
  for (let at = source.indexOf('<'); at !== -1; at = source.indexOf('<', tag.lastIndex)) {
    tag.lastIndex = at;
    const match = tag.exec(source);
    if (!match) {
      const start = source.slice(at, at + 40).replace(/\s+/g, ' ');
      throw new Error(`Can't read the tag starting "${start}" (every attribute needs a quoted value)`);
    }
    const [, slash, name, attrs, selfClosing] = match;
    tags.push({
      name,
      attrs: parseAttributes(attrs),
      opens: slash === '',
      closes: slash !== '' || selfClosing !== '',
    });
  }
  return tags;
}

function parseAttributes(text) {
  const attrs = {};
  for (const [, name, double, single] of text.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    if (Object.hasOwn(attrs, name)) throw new Error(`Attribute "${name}" is there twice`);
    attrs[name] = (double ?? single).replace(/&(amp|lt|gt|quot|apos);/g, (_, entity) => ENTITIES[entity]);
  }
  return attrs;
}

// ── Checks ──────────────────────────────────────────────────────────

// One drawing's shapes in order, checked. `view` ('front') is for errors.
//   [{ muscle: 'chest' | null, whole, d }]   null is a base part
export function parseFigure(svg, view) {
  const fail = (message) => { throw new Error(`${view}.svg: ${message}`); };

  let tags;
  try { tags = parseTags(svg); } catch (err) { fail(err.message); }

  const shapes = [];
  const open = [];
  let paths = 0;
  let roots = 0;
  for (const { name, attrs, opens, closes } of tags) {
    if (opens) {
      if (EDITOR_PREFIX.test(name)) {
        // Draws nothing.
      } else if (open.length === 0) {
        roots += 1;
        if (name !== 'svg' || roots > 1) fail(`needs a single <svg> around everything, found <${name}>`);
        checkViewBox(attrs.viewBox, fail);
        checkTransform(name, attrs, fail);
      } else if (name !== 'path' && (name === 'svg' || !CONTAINERS.includes(name))) {
        fail(`only <path> elements can be drawn, found ${labelOf(name, attrs)}`);
      } else {
        if (open.includes('defs')) fail(`<defs> has to be empty, found ${labelOf(name, attrs)}`);
        checkTransform(labelOf(name, attrs), attrs, fail);
        if (name === 'path') {
          paths += 1;
          shapes.push(readShape(attrs, (message) => fail(`path ${paths}${idOf(attrs)} ${message}`)));
        }
      }
      open.push(name);
    }
    if (closes) {
      const last = open.pop();
      if (last !== name) fail(`</${name}> doesn't match ${last ? `<${last}>` : 'any open tag'}`);
    }
  }
  if (roots === 0) fail('has no <svg>');
  if (open.length > 0) fail(`<${open.at(-1)}> is never closed`);
  if (shapes.length === 0) fail('has no paths');
  return shapes;
}

const idOf = (attrs) => (attrs.id ? ` (id "${attrs.id}")` : '');
const labelOf = (name, attrs) => `<${name}>${idOf(attrs)}`;

function checkViewBox(viewBox, fail) {
  const found = String(viewBox ?? '').trim().split(/[\s,]+/).join(' ');
  if (found !== VIEW_BOX) fail(`needs viewBox="${VIEW_BOX}", found "${found}"`);
}

// The app adds the mirror's transform itself, and a transform in the file
// would be lost, so the shape would end up in the wrong place.
function checkTransform(label, attrs, fail) {
  if (attrs.transform !== undefined || /(?:^|;)\s*transform\s*:/i.test(attrs.style ?? '')) {
    fail(`${label} has a transform; apply it to the path's points instead`);
  }
}

function readShape(attrs, fail) {
  const muscle = attrs['data-muscle'];
  const base = attrs['data-base'] !== undefined;
  const d = String(attrs.d ?? '').trim().replace(/\s+/g, ' ');
  if (muscle === undefined && !base) {
    fail('needs data-muscle or data-base (drawing apps can drop them; add it back)');
  }
  if (muscle !== undefined && base) fail('has both data-muscle and data-base; keep one');
  if (!base && !MUSCLES.includes(muscle)) fail(`has an unknown muscle "${muscle}"`);
  if (d === '') fail('has no d');
  return { muscle: muscle ?? null, whole: attrs['data-whole'] !== undefined, d };
}

// Both drawings, checked together: each of the 17 muscles needs at least
// one shape across them.
export function buildBody({ front, back }) {
  const body = {
    viewBox: VIEW_BOX,
    front: parseFigure(front, 'front'),
    back: parseFigure(back, 'back'),
  };
  const drawn = new Set(VIEWS.flatMap((view) => body[view].map((shape) => shape.muscle)));
  const missing = MUSCLES.filter((muscle) => !drawn.has(muscle));
  if (missing.length > 0) throw new Error(`No shape in either drawing for: ${missing.join(', ')}`);
  return body;
}

// ── Output ──────────────────────────────────────────────────────────

// One shape per line, so a changed shape shows up as a one-line diff.
export function formatBody(body) {
  const view = (name) => `  ${name}: [\n${body[name].map((s) => `    ${JSON.stringify(s)},\n`).join('')}  ],\n`;
  return [
    '// GENERATED by scripts/build-body.mjs from scripts/figure/. Never edit by hand.\n',
    '// Shapes are in drawing order. muscle: null is a base part. A shape is the\n',
    '// left half, to be mirrored, unless whole is true.\n',
    'export const BODY = {\n',
    `  viewBox: ${JSON.stringify(body.viewBox)},\n`,
    ...VIEWS.map(view),
    '};\n',
  ].join('');
}

function main() {
  const here = (p) => new URL(p, import.meta.url);
  const read = (view) => readFileSync(here(`./figure/${view}.svg`), 'utf8');
  const body = buildBody({ front: read('front'), back: read('back') });
  const outPath = here('../data/body.js');
  writeFileSync(outPath, formatBody(body));

  console.log(`Wrote ${fileURLToPath(outPath)}`);
  for (const view of VIEWS) {
    const muscles = new Set(body[view].map((s) => s.muscle).filter(Boolean));
    console.log(`  ${view}: ${body[view].length} shapes, ${muscles.size} muscles`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (err) {
    console.error(`Stopped, nothing written. ${err.message}`);
    process.exitCode = 1;
  }
}
