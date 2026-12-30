// Split — Settings, #/settings (SPEC §3 Settings, DESIGN §8 Settings):
// units, effort column, default rest, keep screen awake, theme, accent, Keep history, the sync indicator,
// Export, Import and Delete history. Building and checking files is js/io.js; this file draws, wires,
// downloads and saves through the store. Each change saves straight away;
// app.js applies theme and accent and re-renders.

import { ACCENTS, REST_LIMITS, DEFAULT_REST } from '../model.js';
import { formatRest, parseRest } from '../plan.js';
import {
  buildExport, exportFileName, parseImport, importCounts, importLine, importedLine, importPlan,
} from '../io.js';
import { agoLabel } from '../store.js';
import { monthsToPrune, pruneSummary, pruneLine, deleteAllLine, localDate } from '../retention.js';
import {
  h, icon, screenHeader, sectionLabel, segmented, stepper, quickOption, switchRow, list, listRow, button, confirmSheet,
} from './components.js';

const nowIso = () => new Date().toISOString();
const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const UNIT_OPTIONS = Object.freeze([{ value: 'lb', label: 'lb' }, { value: 'kg', label: 'kg' }]);
const EFFORT_OPTIONS = Object.freeze([
  { value: 'off', label: 'Off' }, { value: 'rir', label: 'RIR' }, { value: 'rpe', label: 'RPE' },
]);
const THEME_OPTIONS = Object.freeze([
  { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
]);
const KEEP_OPTIONS = Object.freeze([
  { value: 6, label: '6 months' }, { value: 12, label: '1 year' }, { value: null, label: 'Forever' },
]);

// The sync indicator's icon per state (DESIGN §7.19).
export const SYNC_ICONS = Object.freeze({
  synced: 'cloud-check', syncing: 'refresh-cw', local: 'hard-drive', error: 'cloud-off',
});

// The Data section's one line of feedback after an import:
// { tone: 'error' | 'done', text }. It goes when the screen is left.
let message = null;
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { message = null; });

// { header, content } for #/settings.
//   rerender(): draw the screen again (for the import message)
export function settingsView(store, { rerender } = {}) {
  const header = screenHeader({ title: 'Settings', back: '#/today' });
  if (!store) return { header, content: null };
  const { settings } = store.state.config;
  const save = (changes) => store.saveConfig({ settings: { ...store.state.config.settings, ...changes } });

  const content = [
    section('Units', tile(segmented({
      label: 'Units', visibleLabel: false, options: UNIT_OPTIONS, value: settings.units,
      focusKey: 'units', onChange: (units) => save({ units }),
    }))),
    section('Logging',
      tile(segmented({
        label: 'Effort column', options: EFFORT_OPTIONS, value: settings.effort,
        focusKey: 'effort', onChange: (effort) => save({ effort }),
      })),
      tile(defaultRestField(settings.defaultRest ?? DEFAULT_REST, (defaultRest) => save({ defaultRest }))),
      // A wake lock while a session is in progress (SPEC §7); app.js holds it.
      switchRow({
        label: 'Keep screen awake', checked: settings.keepAwake !== false,
        focusKey: 'keep-awake', onChange: (keepAwake) => save({ keepAwake }),
      })),
    section('Appearance',
      tile(segmented({
        label: 'Theme', options: THEME_OPTIONS, value: settings.theme,
        focusKey: 'theme', onChange: (theme) => save({ theme }),
      })),
      tile(accentPicker({ value: settings.accent, onChange: (accent) => save({ accent }) }))),
    dataSection(store, rerender),
  ];
  return { header, content, screenClass: 'screen--settings' };
}

const section = (label, ...children) => h('section', { class: 'section' }, sectionLabel(label), children);
const tile = (...children) => h('div', { class: 'setting-tile' }, children);

// Rest after a set when its slot has none of its own (SPEC §7). 0 is Off,
// from the stepper or the chip. Each change saves, which redraws the chip.
function defaultRestField(value, onChange) {
  const rest = stepper({
    label: 'Default rest', name: 'default rest', value, ...REST_LIMITS,
    format: formatRest, parse: parseRest, inputmode: 'numeric',
    focusKey: 'default-rest', onChange,
  });
  rest.append(h('div', { class: 'quick-chips' }, quickOption({
    label: formatRest(0), selected: value === 0, ariaLabel: 'Default rest off', focusKey: 'default-rest-off',
    onClick: () => { if (value !== 0) onChange(0); },
  })));
  return rest;
}

// ── Accent (DESIGN §8) ──────────────────────────────────────────────

// One row of circles, a radio group, each named underneath. Each sets its
// own data-accent, so tokens.css gives it that accent's colours. The
// selected one has a ring and a check. Arrow keys move and select, as in a
// radio group.
function accentPicker({ value, onChange }) {
  const labelId = 'settings-accent-label';
  const selected = ACCENTS.includes(value) ? value : null;
  const buttons = ACCENTS.map((name, i) => {
    const on = name === selected;
    return h('button', {
      type: 'button',
      class: 'swatch',
      role: 'radio',
      'aria-checked': on ? 'true' : 'false',
      'aria-label': capitalise(name),
      tabindex: on || (!selected && i === 0) ? '0' : '-1',
      'data-accent': name,
      'data-focus-key': `accent-${name}`,
      onClick: () => { if (name !== selected) onChange(name); },
      onKeydown: (e) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = ACCENTS[(i + step + ACCENTS.length) % ACCENTS.length];
        // Focus first, so the re-render after onChange brings it back.
        buttons[ACCENTS.indexOf(next)].focus();
        onChange(next);
      },
    },
    h('span', { class: 'swatch__dot' }, on && icon('check')),
    h('span', { class: 'swatch__name', 'aria-hidden': 'true' }, capitalise(name)));
  });
  return h('div', { class: 'field' },
    h('span', { class: 'field__label', id: labelId }, 'Accent'),
    h('div', { class: 'swatches', role: 'radiogroup', 'aria-labelledby': labelId }, buttons));
}

// ── Data: sync, Export, Import ──────────────────────────────────────

function dataSection(store, rerender) {
  const { status } = store;
  const sync = h('div', { class: `sync--${status}` }, list([listRow({
    icon: SYNC_ICONS[status],
    title: store.statusLabel,
    trailing: status === 'synced' ? agoLabel(store.syncedAt, nowIso()) : null,
  })]));

  // Hidden, but not display: none, so its click() opens the picker
  // everywhere. Cleared after each pick, so the same file can be picked again.
  const picker = h('input', {
    type: 'file',
    accept: '.json,application/json',
    class: 'visually-hidden',
    tabindex: '-1',
    'aria-hidden': 'true',
    onChange: (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) importFile(store, file, rerender);
    },
  });

  const actions = h('div', { class: 'settings-data__actions' },
    button({
      label: 'Export', icon: 'download', variant: 'secondary', focusKey: 'export',
      onClick: () => {
        exportData(store);
        if (message) { message = null; rerender?.(); }
      },
    }),
    button({ label: 'Import', icon: 'upload', variant: 'outline', focusKey: 'import', onClick: () => picker.click() }),
    picker);

  const note = message && h('p', {
    class: ['settings-data__note', `settings-data__note--${message.tone}`],
    role: message.tone === 'error' ? 'alert' : 'status',
  }, message.text);

  const keep = tile(segmented({
    label: 'Keep history', options: KEEP_OPTIONS, value: store.state.config.settings.keepHistory ?? null,
    focusKey: 'keep', onChange: (value) => changeKeepHistory(store, value, rerender),
  }));

  // Last on the screen, like History's Delete session (DESIGN §8).
  const deleteAll = h('div', { class: 'settings-data__delete' }, button({
    label: 'Delete history', variant: 'danger', size: 'sm', focusKey: 'delete-history',
    disabled: store.sessions().length === 0,
    onClick: () => deleteHistory(store),
  }));

  return h('section', { class: 'section' }, sectionLabel('Data'), keep, sync, actions, note, deleteAll);
}

// Delete history (SPEC §9): every finished session goes, month by month as
// Keep history deletes them. Routines, custom exercises, settings and the
// session in progress stay. Export downloads and leaves the sheet open.
async function deleteHistory(store) {
  const { config, months } = store.state;
  const ok = await confirmSheet({
    title: 'Delete all history?',
    line: deleteAllLine(pruneSummary(months, [...config.logMonths].sort())),
    confirm: 'Delete',
    extra: [h('div', { class: 'sheet__extra' }, button({
      label: 'Export', icon: 'download', variant: 'outline', size: 'sm', onClick: () => exportData(store),
    }))],
  });
  if (!ok) return;
  // Read logMonths again: every month listed now, not when the sheet opened.
  await store.prune([...store.state.config.logMonths]);
}

// Keep history (SPEC §9): a limit that would delete months asks first,
// with an Export button; Delete saves it and deletes exactly the months
// shown. Nothing to delete (a longer limit, Forever) saves straight away.
// Cancel draws the screen again, so the control shows the old value.
async function changeKeepHistory(store, keepHistory, rerender) {
  const save = () => store.saveConfig({ settings: { ...store.state.config.settings, keepHistory } });
  const { config, months } = store.state;
  const gone = monthsToPrune(config.logMonths, keepHistory, localDate(nowIso()));
  if (gone.length === 0) { save(); return; }

  const ok = await confirmSheet({
    title: 'Delete old history?',
    line: pruneLine(pruneSummary(months, gone)),
    confirm: 'Delete',
    extra: [h('div', { class: 'sheet__extra' }, button({
      label: 'Export', icon: 'download', variant: 'outline', size: 'sm', onClick: () => exportData(store),
    }))],
  });
  if (!ok) { rerender?.(); return; }
  save();
  await store.prune(gone);
}

// Download everything as split-YYYY-MM-DD.json (SPEC §9). Also the
// automatic copy before an import, and the Export in Keep history and
// Delete history.
export function exportData(store) {
  const now = nowIso();
  download(exportFileName(now), buildExport(store.state, now));
}

function download(name, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name, class: 'visually-hidden', tabindex: '-1' });
  document.body.append(a);
  a.click();
  a.remove();
  // Revoking straight away can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Check the file → confirm with counts → download the current data →
// replace everything. A bad file changes nothing and says why.
async function importFile(store, file, rerender) {
  // A new pick replaces the last message, before any sheet opens over it.
  if (message) { message = null; rerender?.(); }
  let result;
  try {
    result = parseImport(await file.text());
  } catch {
    result = { ok: false, error: "The file couldn't be read." };
  }
  if (!result.ok) {
    message = { tone: 'error', text: `Couldn't import. ${result.error}` };
    rerender?.();
    return;
  }

  const incoming = importCounts(result.data);
  const current = importCounts({ config: store.state.config, sessions: store.sessions() });
  const ok = await confirmSheet({
    title: 'Replace all data?',
    line: importLine(incoming, current),
    confirm: 'Import',
  });
  if (!ok) { rerender?.(); return; }

  exportData(store);
  message = { tone: 'done', text: importedLine(incoming) };
  try {
    await store.replaceAll(importPlan(result.data));
  } catch {
    message = { tone: 'error', text: "Couldn't finish the import. Your data downloaded first; import the file again." };
    rerender?.();
  }
}
