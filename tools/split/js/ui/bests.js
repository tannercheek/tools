// Split — New bests (SPEC §6, DESIGN §8 Session summary): one row per
// exercise whose e1RM beat every session before, with "from 205 × 5" and
// the trailing "231 lb" and PR tag. The session summary and Train's Last
// workout sheet (phase 15) both show it. The bests come from
// progress.newBests; this file only draws them.

import { sourceLine } from '../e1rm.js';
import { formatE1rm } from '../progress.js';
import { h, list, listRow, sectionLabel, tag } from './components.js';

// The section, or null with no bests.
//   bests: progress.newBests' [{ exercise, best }]
//   units: settings.units
export function newBestsSection(bests, units) {
  if (bests.length === 0) return null;
  return h('section', { class: 'section' },
    sectionLabel('New bests'),
    list(bests.map(({ exercise, best }) => listRow({
      title: exercise.name,
      sub: sourceLine(best, units),
      trailing: h('span', { class: 'row__trail best-trail' },
        h('span', { class: 'num' }, formatE1rm(best.e1rm), h('span', { class: 'unit' }, units)),
        tag({ text: 'PR', tone: 'pr', small: true })),
    })), { label: 'New bests' }));
}
