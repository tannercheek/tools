// Split — the Library sheet (SPEC §3 Library, DESIGN §8 Library sheet).
// Opens from Plan (step 1.10) and from a session (step 1.12) to pick
// exercises. Search, the remembered equipment filter, the muscle filter,
// the New exercise form and deleting a custom exercise all live here.
// Every rule (filtering, counts, the new exercise's shape, hide vs delete)
// is in js/library.js; this file only draws and wires.

import {
  EQUIPMENT, MUSCLES, mergeLibrary, filterLibrary, filterOptions, toggleEquipment, filtersShowing,
  exerciseSubline, muscleLabel, equipmentLabel, customExerciseErrors, createCustomExercise,
  isExerciseUsed, removeCustomExercise,
} from '../library.js';
import { KINDS, makeIds } from '../model.js';
import {
  h, icon, button, iconButton, field, segmented, chip, chipRow, emptyState,
  openSheet, actionSheet, confirmSheet,
} from './components.js';

export const KIND_ICONS = Object.freeze({
  weighted: 'dumbbell', bodyweight: 'person-standing', timed: 'timer', cardio: 'activity',
});
const KIND_LABELS = Object.freeze({
  weighted: 'Weighted', bodyweight: 'Bodyweight', timed: 'Timed', cardio: 'Cardio',
});

// ── Built-in library ────────────────────────────────────────────────

const LIBRARY_URL = new URL('../../data/library.json', import.meta.url);
let builtIn = null;
let loaded = null;

// data/library.json, fetched once. A failed fetch isn't cached, so the next
// open tries again; meanwhile the sheet shows custom exercises only.
export function loadBuiltIn() {
  builtIn ??= fetch(LIBRARY_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`library.json: HTTP ${res.status}`);
      return res.json();
    })
    .then((list) => { loaded = list; return list; })
    .catch((err) => {
      console.error(err);
      builtIn = null;
      loaded ??= [];
      return [];
    });
  return builtIn;
}

// The built-in library if a load has finished, else null, for screens that
// draw synchronously (the workout editor). After a failed load it's [] until
// a later load succeeds.
export const builtInNow = () => loaded;

// ── Instructions (phase 12) ─────────────────────────────────────────

const INSTRUCTIONS_URL = new URL('../../data/instructions.json', import.meta.url);
let instructions = null;

// data/instructions.json, { [id]: [steps] }, fetched once, the first time
// Exercise settings opens (SPEC §9: only that sheet needs it). Never
// rejects: a failed fetch resolves to null and isn't cached, so the next
// open tries again. Meanwhile the sheet has no How to.
export function loadInstructions() {
  instructions ??= fetch(INSTRUCTIONS_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`instructions.json: HTTP ${res.status}`);
      return res.json();
    })
    .catch((err) => {
      console.error(err);
      instructions = null;
      return null;
    });
  return instructions;
}

// ── The sheet ───────────────────────────────────────────────────────

// Open the Library to pick exercises.
//   store: the app store. The sheet reads its state and saves
//          customExercises and settings.equipment through it.
//   ids:   id helper for new custom exercises (tests can pass fixed ids)
// Resolves the picked exercise ids in the order they were ticked, or []
// when the sheet is closed without adding.
export async function openLibrary({ store, ids = makeIds() } = {}) {
  const library = await loadBuiltIn();
  const config = () => store.state.config;

  return new Promise((resolve) => {
    const picked = new Set();
    let filters = { query: '', equipment: [...(config().settings.equipment ?? [])], muscle: null };
    let view = 'list';
    let rowSeq = 0;

    // ── List view ──

    const search = h('input', {
      type: 'search',
      class: 'input input--search',
      placeholder: 'Squat, row, run…',
      'aria-label': 'Search exercises',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      enterkeyhint: 'search',
      onInput: (e) => { filters = { ...filters, query: e.target.value }; renderList(); },
      onKeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
    });
    const searchBox = h('div', { class: 'library__search' },
      h('span', { class: 'library__search-icon' }, icon('search')), search);
    const filterSlot = h('div', { class: 'library__filters' });
    const resultSlot = h('div', { class: 'library__results' });
    const addSlot = h('div', { class: 'slot' });

    function setEquipment(equipment) {
      filters = { ...filters, equipment };
      store.saveConfig({ settings: { ...config().settings, equipment } });
    }

    function renderFilters(exercises) {
      const options = filterOptions(exercises, filters);
      swapKeepingPlace(filterSlot, [
        chipRow(options.equipment.map((o) => chip({
          label: equipmentLabel(o.id),
          count: o.count,
          multi: true,
          selected: o.selected,
          focusKey: `eq-${o.id}`,
          onClick: () => { setEquipment(toggleEquipment(filters.equipment, o.id)); renderList(); },
        })), { label: 'Equipment' }),
        chipRow([
          chip({
            label: 'All', count: options.all, selected: filters.muscle === null, focusKey: 'mu-all',
            onClick: () => { filters = { ...filters, muscle: null }; renderList(); },
          }),
          ...options.muscles.map((o) => chip({
            label: muscleLabel(o.id),
            count: o.count,
            selected: o.selected,
            focusKey: `mu-${o.id}`,
            onClick: () => { filters = { ...filters, muscle: o.selected ? null : o.id }; renderList(); },
          })),
        ], { label: 'Muscle' }),
      ]);
    }

    function pickRow(ex) {
      const n = ++rowSeq;
      const toggle = h('button', {
        type: 'button',
        class: 'pick-row__toggle',
        'aria-pressed': picked.has(ex.id) ? 'true' : 'false',
        'aria-labelledby': `lib-${n}-name lib-${n}-sub`,
        'data-focus-key': `pick-${ex.id}`,
        onClick: () => {
          if (picked.has(ex.id)) picked.delete(ex.id); else picked.add(ex.id);
          toggle.setAttribute('aria-pressed', picked.has(ex.id) ? 'true' : 'false');
          renderAdd();
        },
      }, h('span', { class: 'check-box' }, icon('check', 'md')));
      return h('li', { class: 'pick-row' },
        h('span', { class: 'row__tile' }, icon(KIND_ICONS[ex.kind])),
        h('span', { class: 'row__text' },
          h('span', { class: 'row__title', id: `lib-${n}-name` }, ex.name),
          h('span', { class: 'row__sub', id: `lib-${n}-sub` }, exerciseSubline(ex))),
        ex.custom && h('span', { class: 'pick-row__more' },
          iconButton({ icon: 'ellipsis', label: `More for ${ex.name}`, onClick: () => manage(ex) })),
        toggle);
    }

    function renderResults(exercises) {
      const results = filterLibrary(exercises, filters);
      const q = filters.query.trim();
      rowSeq = 0;
      resultSlot.replaceChildren(results.length > 0
        ? h('ul', { class: 'list', 'aria-label': 'Exercises' }, results.map(pickRow))
        : emptyState({
          title: q ? `No match for "${q}"` : 'No match',
          line: q ? 'Check the spelling or make it.' : 'Try another filter, or make it.',
          action: { label: q ? `Create "${q}"` : 'New exercise', onClick: () => showForm({ name: q }) },
        }));
    }

    function renderAdd() {
      const n = picked.size;
      addSlot.replaceChildren(button({
        label: n > 0 ? `Add ${n}` : 'Add',
        variant: 'primary',
        block: true,
        disabled: n === 0,
        onClick: () => sheet.close([...picked]),
      }));
    }

    function renderList() {
      const exercises = mergeLibrary(library, config().customExercises);
      renderFilters(exercises);
      renderResults(exercises);
    }

    function listView() {
      view = 'list';
      search.value = filters.query;
      renderList();
      renderAdd();
      return {
        title: 'Library',
        actions: [button({
          label: 'New', variant: 'quiet', icon: 'plus', focusKey: 'new',
          onClick: () => showForm({ name: filters.query.trim() }),
        })],
        content: [searchBox, filterSlot, resultSlot],
        footer: [addSlot],
      };
    }

    // Back to the list; focus: a data-focus-key to focus (and scroll to).
    function showList({ focus } = {}) {
      sheet.show(listView());
      const target = focus && sheet.dialog.querySelector(`[data-focus-key="${CSS.escape(focus)}"]`);
      target?.closest('.pick-row')?.scrollIntoView({ block: 'center', behavior: scrollBehaviour() });
      target?.focus({ preventScroll: true });
    }

    // ── A custom exercise's ⋯ menu ──

    async function manage(ex) {
      const choice = await actionSheet({
        title: ex.name,
        actions: [{ id: 'delete', label: 'Delete', icon: 'trash-2', danger: true }],
      });
      if (choice !== 'delete') return;
      const { routines } = config();
      const used = isExerciseUsed(ex.id, { routines, sessions: store.sessions(), active: store.state.active });
      const ok = await confirmSheet({
        title: `Delete "${ex.name}"?`,
        line: used ? 'Your plans and history keep it.' : 'This can\'t be undone.',
        confirm: 'Delete',
      });
      if (!ok) return;
      store.saveConfig({ customExercises: removeCustomExercise(config().customExercises, ex.id, used) });
      picked.delete(ex.id);
      renderList();
      renderAdd();
      search.focus({ preventScroll: true });
    }

    // ── New exercise form ──

    function showForm({ name = '' } = {}) {
      view = 'form';
      const draft = { name, primary: null, kind: 'weighted', equipment: null };
      const muscleSlot = h('div', {});
      const equipmentSlot = h('div', {});
      const saveSlot = h('div', { class: 'slot' });

      const nameField = field({
        label: 'Name',
        value: name,
        placeholder: 'Exercise name',
        onInput: (v) => { draft.name = v; renderSave(); },
      });
      nameField.input.setAttribute('autocapitalize', 'sentences');
      nameField.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

      function renderMuscles() {
        swapKeepingPlace(muscleSlot, chipRow(MUSCLES.map((m) => chip({
          label: muscleLabel(m),
          selected: draft.primary === m,
          focusKey: `new-mu-${m}`,
          onClick: () => { draft.primary = m; renderMuscles(); renderSave(); },
        })), { label: 'Primary muscle', wrap: true }));
      }

      function renderEquipment() {
        swapKeepingPlace(equipmentSlot, chipRow(EQUIPMENT.map((e) => chip({
          label: equipmentLabel(e),
          selected: draft.equipment === e,
          focusKey: `new-eq-${e}`,
          onClick: () => { draft.equipment = draft.equipment === e ? null : e; renderEquipment(); },
        })), { label: 'Equipment' }));
      }

      function renderSave() {
        const ready = Object.keys(customExerciseErrors(draft)).length === 0;
        saveSlot.replaceChildren(button({
          label: 'Save exercise', variant: 'primary', block: true, disabled: !ready, onClick: save,
        }));
      }

      function save() {
        const made = createCustomExercise(ids, draft);
        store.saveConfig({ customExercises: [...config().customExercises, made] });
        picked.add(made.id);
        const next = filtersShowing(made, filters);
        if (next.equipment.length !== filters.equipment.length) setEquipment(next.equipment);
        filters = next;
        showList({ focus: `pick-${made.id}` });
      }

      renderMuscles();
      renderEquipment();
      renderSave();
      sheet.show({
        title: 'New exercise',
        back: () => showList({ focus: 'new' }),
        content: [h('div', { class: 'form' },
          nameField,
          labelled('Primary muscle', muscleSlot),
          segmented({
            label: 'Kind',
            options: KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] })),
            value: draft.kind,
            onChange: (k) => { draft.kind = k; },
          }),
          labelled('Equipment', equipmentSlot))],
        footer: [saveSlot],
      });
      if (name) sheet.dialog.querySelector('.sheet__head .icon-btn')?.focus();
      else nameField.input.focus();
    }

    // ── Open ──

    const sheet = openSheet({
      className: 'sheet--library',
      // The close button, not search, so Add exercise opens on the filters
      // and results with no keyboard (§8 Library sheet [15]).
      initialFocus: (dialog) => dialog.querySelector('[data-focus-key="sheet-close"]'),
      onClose: (result) => resolve(Array.isArray(result) ? result : []),
      ...listView(),
    });
    // Esc (or Android's back) in the form goes back to the list instead of
    // closing the sheet. A capture listener runs before openSheet's own.
    sheet.dialog.addEventListener('cancel', (e) => {
      if (view !== 'form') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      showList({ focus: 'new' });
    }, { capture: true });
  });
}

// ── Helpers ─────────────────────────────────────────────────────────

// A label above a group that isn't a single input (chips).
function labelled(text, control) {
  return h('div', { class: 'field' }, h('span', { class: 'field__label', 'aria-hidden': 'true' }, text), control);
}

// Replace a slot's contents, keeping chip rows' sideways scroll and the
// focused control (matched by data-focus-key), so a tap doesn't jump.
function swapKeepingPlace(slot, nodes) {
  const focusKey = slot.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
  const scroll = [...slot.querySelectorAll('.chip-row')].map((row) => row.scrollLeft);
  slot.replaceChildren(...[nodes].flat());
  slot.querySelectorAll('.chip-row').forEach((row, i) => { row.scrollLeft = scroll[i] ?? 0; });
  if (focusKey) slot.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
}

function scrollBehaviour() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}
