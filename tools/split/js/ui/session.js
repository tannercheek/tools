// Split — the session screen, #/session (SPEC §3 Session, DESIGN §7.11–7.14,
// §8 Session and Session summary): the sticky header, the exercise cards,
// Add exercise and Discard, the dock, and after Finish the summary.
// Every rule (order, hit/miss, what Finish keeps, the summary counts) is in
// js/session.js and js/timers.js; this file draws, wires and saves through
// the store. The active session is saved on every change (store.saveActive).
// The rest timer and the work timer (phase 3) are the dock's rest and hold
// states: timestamps on the session, redrawn from them each second, so
// they're right after a reload.

import { exerciseIndex } from '../library.js';
import { makeIds } from '../model.js';
import { supersetLabels, findRoutine } from '../plan.js';
import {
  addExercise, removeExercise, addSet, removeSet, logSet, untickSet, skipSet, unskipSet,
  editSet, editSetValues, addRound, nextSet, setCounts, setsLeft, setPosition, entryDone, finishSession,
  sessionSummary, elapsedSeconds, missingValue, entryEffortScale, effortDefault, formatEffort, EFFORT_VALUES,
  changeSetType, setSetParts, moveEntry, canMoveEntry, supersetEntryWithNext, canSupersetEntryWithNext,
  ungroupEntry,
} from '../session.js';
import { TYPED_KINDS, SET_TYPE_NAMES, losesParts, partCount, setWord } from '../set-types.js';
import { dayLabel, displayWeight, displayDistance, distanceUnit, formatWeight, formatTime, formatDistance } from '../units.js';
import {
  restAfterTick, restPhase, adjustRest, skipRest, REST_STEP, startWork, workState, stopWork, stopHold, holdTarget, COUNT_IN,
} from '../timers.js';
import { newBests } from '../progress.js';
import { sessionSets, muscleVolume } from '../muscles.js';
import {
  h, icon, button, iconButton, card, emptyState, screenHeader, actionSheet, confirmSheet, effortPicker, announce,
} from './components.js';
import { exerciseCards } from './session-cards.js';
import { openLibrary, builtInNow } from './library-sheet.js';
import { newBestsSection } from './bests.js';
import { muscleMap } from './muscles.js';
import { valueSheet } from './value-sheet.js';
import { ruleSheet } from './rule-sheet.js';
import { canSaveAsWorkout, saveAsWorkout } from './save-workout.js';
import { EMPTY_WORKOUT_NAME, startElapsedTicker } from './today.js';
import { unlockSound, beep } from './sound.js';

// Segments turn into one bar above this many sets (DESIGN §7.11).
const MAX_SEGMENTS = 30;
// RPE opens centred here, so 7–10 show (DESIGN §7.5).
const RPE_CENTER = 8.5;

// Screen memory that isn't session data: which done exercises were opened
// again, which were already collapsed (so only new ones fade in), the
// last current set (to scroll only when it changes), and sets whose
// pre-selected effort was tapped off (so they log without one). Reset per
// session.
const freshUi = (sessionId = null) => ({
  sessionId, expanded: new Set(), collapsed: new Set(), currentSetId: undefined, noEffort: new Set(),
});
let ui = freshUi();

// The summary of the session just finished, until Done (DESIGN §8). Kept in
// memory only: a reload after Finish lands on Train.
let finished = null;

const nowIso = () => new Date().toISOString();
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// { header, content, screenClass }, or { redirect } to Train when nothing
// is in progress.
//   rerender: draws the screen again, for a change that isn't saved
//             (expanding a done exercise)
export function sessionView(store, { ids = makeIds(), rerender = () => {} } = {}) {
  if (!store) return { header: null, content: null, screenClass: 'screen--session' };
  const session = store.state.active;
  if (!session) {
    return finished ? summaryView(finished, { store, ids }) : { redirect: '#/today' };
  }
  if (ui.sessionId !== session.id) ui = freshUi(session.id);
  finished = null;

  // Exercise names and kinds come from the library; app.js re-renders when
  // it lands. An exercise it doesn't know shows by its id, as weighted.
  const builtIn = builtInNow();
  const known = builtIn ? exerciseIndex(builtIn, store.state.config.customExercises) : null;
  const exerciseOf = (id) => known?.get(id) ?? { id, name: id, kind: 'weighted' };
  const kindOf = (entry) => exerciseOf(entry.exerciseId).kind;
  const settings = () => store.state.config.settings;
  // An exercise's effort scale: its effort target's, even with the setting
  // Off, else the setting's (null: no column or picker).
  const scaleOf = (entry) => entryEffortScale(settings().effort, kindOf(entry), entry);

  // ── Saving ──

  // Apply a pure change to the session as it is now and save it. A change
  // to a set or exercise removed meanwhile (an open sheet) is dropped.
  function update(fn) {
    const current = store.state.active;
    if (!current || current.id !== session.id) return;
    let next;
    try { next = fn(current); } catch { return; }
    if (next !== current) store.saveActive(next);
  }

  const find = (entryId, setId) => {
    const entry = store.state.active?.entries.find((e) => e.id === entryId);
    return { entry, set: entry?.sets.find((s) => s.id === setId) };
  };
  // "Set 3 · Overhead press", or a typed set's type: "Drop set 4 · Overhead
  // press" (DESIGN §7.3 [12]).
  const setLabel = (entry, set) =>
    `${setWord(set)} ${entry.sets.indexOf(set) + 1} · ${exerciseOf(entry.exerciseId).name}`;

  // ── Sets ──

  // The Value sheet for a set. One that isn't logged (upcoming, current,
  // skipped, or the dock's Enter weight) also offers Save and log
  // (DESIGN §7.3 [15]): the edits, then the same log as the dock's, in one
  // update.
  async function editValues(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    const i = entry.sets.indexOf(set);
    const exercise = exerciseOf(entry.exerciseId);
    const result = await valueSheet({
      title: setLabel(entry, set),
      kind: exercise.kind,
      set,
      units: settings().units,
      effort: scaleOf(entry),
      cardioShow: exercise.cardioShow,
      noWeight: entry.noWeight === true,
      hasLater: entry.sets.slice(i + 1).some((s) => !s.done),
      ids,
      onLog: set.done ? null : unlockSound,
    });
    if (!result) return;
    const changed = Object.keys(result.changes).length > 0 || Boolean(result.parts);
    if ('effort' in result.changes) noteEffort(setId, result.changes.effort);
    // Values first, then the sheet's parts: the sheet already moved this
    // set's drops with its main weight, so they go on last and aren't moved
    // twice. Later drop sets follow the carried weight in editSetValues.
    const edit = (s) => {
      if (!changed) return s;
      const next = editSetValues(s, entryId, setId, result.changes, { later: result.later });
      return result.parts ? setSetParts(next, entryId, setId, result.parts) : next;
    };
    if (result.log) logEdited(entryId, setId, edit, result.changes);
    else if (changed) update(edit);
  }

  // Save and log: apply the sheet's edits, then log as the dock does. A
  // value still missing (Enter weight left blank) saves the edits and asks
  // again, as Log would. Effort is the sheet's choice when it made one,
  // else what the dock would log with.
  function logEdited(entryId, setId, edit, changes) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    let edited;
    try { edited = edit(store.state.active); } catch { return; }
    const after = edited.entries.find((e) => e.id === entryId)?.sets.find((s) => s.id === setId);
    if (!after) return;
    if (missingValue(after, kindOf(entry), entry)) {
      update(edit);
      editValues(entryId, setId);
      return;
    }
    const effort = 'effort' in changes ? changes.effort : logEffort(entry, set);
    commitLog(entry, set, edit, effort);
  }

  // Set type (DESIGN §8 Set options): Normal / Drop set / Myo-reps. A
  // change that would delete parts asks first.
  async function pickSetType(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    const now = set.type ?? null;
    const type = await ruleSheet({
      title: 'Set type',
      selected: now,
      choices: [
        { id: null, label: 'Normal' },
        { id: 'drop', label: SET_TYPE_NAMES.drop, line: 'Lighter drops straight after the set' },
        { id: 'myo', label: SET_TYPE_NAMES.myo, line: 'Mini-sets at the set\'s weight' },
      ],
    });
    if (type === undefined || type === now) return;
    const latest = find(entryId, setId).set;
    if (!latest) return;
    if (losesParts(latest, type)) {
      const number = entry.sets.indexOf(set) + 1;
      const ok = await confirmSheet({
        title: `Change set ${number} to ${type === null ? 'a normal set' : SET_TYPE_NAMES[type].toLowerCase()}?`,
        line: `Its ${partCount(latest.type, latest.parts.length)} will be deleted.`,
        confirm: 'Change',
        cancel: 'Keep it',
      });
      if (!ok) return;
    }
    update((s) => changeSetType(s, entryId, setId, type, { ids, kind: kindOf(entry), sessions: store.sessions() }));
  }

  // The effort the current set shows and logs with (DESIGN §7.5): its own,
  // else the pre-selection unless it was tapped off.
  function shownEffort(entryId, set) {
    if (set.effort || ui.noEffort.has(set.id)) return set.effort;
    return effortDefault(store.state.active, entryId, set.id, scaleOf(find(entryId).entry), store.sessions());
  }

  // A set's effort was chosen or cleared by hand: clearing it keeps the
  // pre-selection from coming back.
  function noteEffort(setId, effort) {
    if (effort) ui.noEffort.delete(setId);
    else ui.noEffort.add(setId);
  }

  // The dock's picker: store the value with its scale, or clear it.
  function pickEffort(entryId, setId, scale, value) {
    const effort = value === null ? null : { scale, value };
    noteEffort(setId, effort);
    const { set } = find(entryId, setId);
    if (!set) return;
    if (set.effort === null && effort === null) rerender();   // only the pre-selection went
    else update((s) => editSet(s, entryId, setId, { effort }));
  }

  // Log a set with the values it shows. A weighted set with no weight, or
  // a timed or cardio set with no time, asks for it first (DESIGN §7.13
  // Blank weight). The current set logs with the effort the picker shows.
  function log(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    if (missingValue(set, kindOf(entry), entry)) {
      editValues(entryId, setId);
      return;
    }
    unlockSound();
    commitLog(entry, set);
  }

  // Tick the set (which also unskips it), start the rest and announce it,
  // in one update. `edit` first applies any edits from the Value sheet;
  // entry and set are as stored, for the announced set number.
  function commitLog(entry, set, edit = (s) => s, effort = logEffort(entry, set)) {
    const now = nowIso();
    update((s) => restAfterTick(logSet(edit(s), entry.id, set.id, now, { effort }), entry.id, set.id, now, plan()));
    announceLogged(entry, set, now);
  }

  // The effort a set logs with: the current set's is what the picker shows;
  // any other set keeps its own (undefined).
  function logEffort(entry, set) {
    const isCurrent = nextSet(store.state.active)?.setId === set.id;
    return isCurrent && scaleOf(entry) ? shownEffort(entry.id, set) : undefined;
  }

  const plan = () => ({ routines: store.state.config.routines, settings: settings() });

  // "Set 2 logged. Rest 2 minutes." (DESIGN §7.14)
  function announceLogged(entry, set, now, extra = '') {
    const rest = restPhase(store.state.active ?? {}, now);
    announce(`Set ${entry.sets.indexOf(set) + 1} logged${extra}.${rest?.phase === 'rest' ? ` Rest ${restWords(rest.remaining)}.` : ''}`);
  }

  // ── Hold (DESIGN §7.14 Hold state) ──

  // ▶ on a timed row, or Start hold in the dock: a 3 · 2 · 1 count-in, then
  // it counts up. A hold running on another set is replaced.
  function startHold(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    unlockSound();
    update((s) => startWork(s, nowIso(), setId));
    announce(`Set ${entry.sets.indexOf(set) + 1} hold. Starting in ${COUNT_IN}.`);
  }

  // ■: the seconds held fill the set and it's logged, then the rest
  // starts. Stopped before a second was held, it's cancelled.
  function stopHolding() {
    const active = store.state.active;
    if (!active) return;
    const now = nowIso();
    const state = workState(active, now);
    const { entry, set } = state ? find(state.entryId, state.setId) : {};
    const effort = set ? logEffort(entry, set) : undefined;
    let logged = null;
    update((s) => {
      const r = stopHold(s, now, { effort, plan: plan() });
      logged = r.logged;
      return r.session;
    });
    if (logged) announceLogged(entry, set, now, `, ${formatTime(logged.seconds)}`);
    else if (state) announce('Hold cancelled.');
  }

  // ── Rest (DESIGN §7.14 Rest state) ──

  const restControls = {
    minus: () => update((s) => adjustRest(s, nowIso(), -REST_STEP)),
    plus: () => update((s) => adjustRest(s, nowIso(), REST_STEP)),
    skip: () => update(skipRest),
  };

  // Each tick redraws whichever timer the dock shows; false once neither
  // is on screen, so the ticker stops.
  dockTick = () => {
    const active = store.state.active;
    if (!active || active.id !== session.id) return false;
    const hold = document.querySelector('[data-hold]');
    if (hold) return holdTick(hold, active);
    const rest = document.querySelector('[data-rest]');
    return rest ? restTick(rest, active) : false;
  };

  // The hold: redraw the count and bar in place, and announce when the
  // count-in ends and when the target is reached. A hold whose set went
  // (removed from its card) is cleared, and the dock goes back to Log.
  function holdTick(el, active) {
    const now = nowIso();
    const state = workState(active, now);
    if (!state || state.setId !== el.dataset.hold) {
      const cleared = stopWork(active, now).session;
      if (cleared !== active) update(() => cleared);
      else rerender();
      return true;
    }
    const before = { phase: el.dataset.phase, ok: el.classList.contains('hold--ok') };
    drawHold(el, state);
    if (before.phase === 'countIn' && state.phase === 'holding') announce('Go.');
    if (!before.ok && el.classList.contains('hold--ok')) announce('Target reached.');
    return true;
  }

  // The rest: redraw the countdown and bar in place; at zero, beep and
  // draw "Go"; once Go is over, clear the rest (saved, so the dock goes
  // back to Log). A rest that ended while the page was hidden just clears.
  function restTick(el, active) {
    const phase = restPhase(active, nowIso());
    if (phase?.phase !== el.dataset.rest) {
      if (!phase) update(skipRest);
      else {
        if (phase.phase === 'go') {
          beep();
          navigator.vibrate?.(VIBRATE_MS);
          announce('Rest over.');
        }
        rerender();
      }
      return true;
    }
    if (phase.phase === 'rest') drawRest(el, phase);
    return true;
  }

  function skip(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    update((s) => skipSet(s, entryId, setId));
    announce(`Set ${entry.sets.indexOf(set) + 1} skipped.`);
  }

  function unskip(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    update((s) => unskipSet(s, entryId, setId));
    announce(`Set ${entry.sets.indexOf(set) + 1} unskipped.`);
  }

  async function setOptions(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    const choice = await actionSheet({
      title: setLabel(entry, set),
      actions: [
        { id: 'edit', label: 'Edit', icon: 'pencil' },
        TYPED_KINDS.includes(kindOf(entry)) && { id: 'type', label: 'Set type', icon: 'layers' },
        { id: 'skip', label: 'Mark skipped', icon: 'skip-forward' },
        { id: 'unlog', label: 'Unlog', icon: 'undo-2' },
        { id: 'remove', label: 'Remove set', icon: 'trash-2', danger: true },
      ].filter(Boolean),
    });
    if (choice === 'edit') editValues(entryId, setId);
    else if (choice === 'type') pickSetType(entryId, setId);
    else if (choice === 'skip') skip(entryId, setId);
    else if (choice === 'unlog') update((s) => untickSet(s, entryId, setId));
    else if (choice === 'remove') update((s) => removeSet(s, entryId, setId));
  }

  // The dock's ⋯ for the current set. A timed set with a time can also be
  // logged with it, without the timer (DESIGN §7.14).
  async function currentOptions(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    const typed = kindOf(entry) === 'timed' && !missingValue(set, 'timed');
    const choice = await actionSheet({
      title: setLabel(entry, set),
      actions: [
        typed && { id: 'log', label: `Log ${formatTime(set.seconds)}`, icon: 'check' },
        { id: 'skip', label: 'Skip set', icon: 'skip-forward' },
        { id: 'edit', label: 'Edit values', icon: 'pencil' },
        TYPED_KINDS.includes(kindOf(entry)) && { id: 'type', label: 'Set type', icon: 'layers' },
        { id: 'add', label: 'Add set', icon: 'plus' },
        { id: 'remove', label: 'Remove set', icon: 'trash-2', danger: true },
      ].filter(Boolean),
    });
    if (choice === 'log') log(entryId, setId);
    else if (choice === 'type') pickSetType(entryId, setId);
    else if (choice === 'skip') skip(entryId, setId);
    else if (choice === 'edit') editValues(entryId, setId);
    else if (choice === 'add') update((s) => addSet(s, entryId, { ids, unit: settings().units }));
    else if (choice === 'remove') update((s) => removeSet(s, entryId, setId));
  }

  // ── Exercises ──

  async function addExercises() {
    const picked = await openLibrary({ store, ids });
    if (picked.length === 0) return;
    // Custom exercises made in the sheet are in the store by now.
    const index = exerciseIndex(builtInNow() ?? [], store.state.config.customExercises);
    // The session's routine sets the added exercise's rule (none: Repeat).
    const routine = findRoutine(store.state.config.routines, store.state.active?.routineId);
    update((s) => picked.reduce((acc, id) => addExercise(acc, {
      ids,
      exercise: index.get(id) ?? { id, name: id, kind: 'weighted' },
      routine,
      sessions: store.sessions(),
      settings: settings(),
    }), s));
  }

  // An exercise's ⋯ (DESIGN §7.12 [15]): order and supersets, with the
  // workout editor's rules, on this session only, then Remove. The ends'
  // moves stay in the list, disabled.
  async function exerciseMenu(entry) {
    const name = exerciseOf(entry.exerciseId).name;
    const now = store.state.active;
    if (!now) return;
    const latest = now.entries.find((e) => e.id === entry.id) ?? entry;
    const choice = await actionSheet({
      title: name,
      actions: [
        { id: 'up', label: 'Move up', icon: 'arrow-up', disabled: !canMoveEntry(now, entry.id, -1) },
        { id: 'down', label: 'Move down', icon: 'arrow-down', disabled: !canMoveEntry(now, entry.id, 1) },
        canSupersetEntryWithNext(now, entry.id) && { id: 'superset', label: 'Superset with next', icon: 'link' },
        latest.group && { id: 'ungroup', label: 'Ungroup', icon: 'unlink' },
        { id: 'remove', label: 'Remove from this session', icon: 'trash-2', danger: true },
      ].filter(Boolean),
    });
    if (choice === 'up' || choice === 'down') reorder((s) => moveEntry(s, entry.id, choice === 'up' ? -1 : 1));
    else if (choice === 'superset') reorder((s) => supersetEntryWithNext(s, entry.id, { ids }));
    else if (choice === 'ungroup') reorder((s) => ungroupEntry(s, entry.id));
    if (choice !== 'remove') return;
    const done = find(entry.id).entry?.sets.filter((s) => s.done).length ?? 0;
    if (done > 0) {
      const ok = await confirmSheet({
        title: `Remove ${name}?`,
        line: `${done} logged ${done === 1 ? 'set' : 'sets'} will be lost.`,
        confirm: 'Remove',
        cancel: 'Keep it',
      });
      if (!ok) return;
    }
    update((s) => removeExercise(s, entry.id));
  }

  // Save a change to the order or supersets. The current set's ring follows
  // the new order, but the screen doesn't scroll to it (DESIGN §7.12 [15]),
  // and focus stays on the moved exercise's ⋯ (its focus key). The rest
  // timer is left as it is.
  function reorder(fn) {
    update((s) => {
      const next = fn(s);
      ui.currentSetId = nextSet(next)?.setId ?? null;
      return next;
    });
  }

  // ── Finish and Discard ──

  async function finish() {
    const current = store.state.active;
    if (!current) return;
    // Skipped sets aren't "not done" here: they were dealt with.
    const left = setsLeft(current);
    if (left > 0) {
      const ok = await confirmSheet({
        title: `Finish with ${left} ${left === 1 ? 'set' : 'sets'} not done?`,
        line: left === 1 ? 'It won\'t be saved.' : 'They won\'t be saved.',
        confirm: 'Finish',
        cancel: 'Keep going',
        tone: 'primary',
      });
      if (!ok) return;
    }
    const latest = store.state.active;
    if (!latest || latest.id !== current.id) return;
    const now = nowIso();
    const done = finishSession(latest, now);
    const { units } = settings();
    finished = {
      name: latest.name || EMPTY_WORKOUT_NAME,
      startedAt: latest.startedAt,
      ...sessionSummary(latest, now, { get: (id) => exerciseOf(id) }),
      // Before this session is saved, so it's compared with the others.
      bests: newBests({ before: store.sessions(), session: done, exerciseOf: (id) => known?.get(id), units }),
      volume: muscleVolume(sessionSets([done], (id) => known?.get(id))),
      units,
      // Save as workout (phase 15): only an empty workout offers it, and
      // savedTo says where it went once saved.
      session: latest.routineId === null ? done : null,
      savedTo: null,
    };
    await store.finish(done);
    window.scrollTo(0, 0);
  }

  async function discard() {
    const current = store.state.active;
    if (!current) return;
    const { done } = setCounts(current);
    const ok = await confirmSheet({
      title: 'Discard this workout?',
      line: done === 0 ? 'It has no logged sets.' : `${done} logged ${done === 1 ? 'set' : 'sets'} will be lost.`,
      confirm: 'Discard',
      cancel: 'Keep going',
    });
    if (!ok || store.state.active?.id !== current.id) return;
    store.saveActive(null);
    location.hash = '#/today';
  }

  // ── Draw ──

  if (!known) return { header: sessionHeader(session, finish), content: null, screenClass: 'screen--session' };

  const current = nextSet(session);
  // A hold takes the dock; a rest running meanwhile keeps its timestamps.
  const hold = workState(session, nowIso());
  // No set left → Finish, even with a rest running (DESIGN §7.14).
  const rest = current && !hold ? restPhase(session, nowIso()) : null;
  const currentEntry = current && session.entries.find((e) => e.id === current.entryId);
  const currentSet = currentEntry?.sets.find((s) => s.id === current.setId);
  const currentEffort = currentSet ? shownEffort(currentEntry.id, currentSet) : null;
  const collapsedNow = new Set(session.entries.filter((e) => entryDone(e) && !ui.expanded.has(e.id)).map((e) => e.id));
  const fresh = new Set([...collapsedNow].filter((id) => !ui.collapsed.has(id)));
  ui.collapsed = collapsedNow;

  const cards = exerciseCards(session, {
    exerciseOf,
    units: settings().units,
    effort: settings().effort,
    current,
    currentEffort,
    holdSetId: hold?.setId ?? null,
    expanded: ui.expanded,
    fresh,
    on: {
      value: (entry, set) => editValues(entry.id, set.id),
      box: (entry, set, state) => {
        if (state === 'done' || state === 'missed') setOptions(entry.id, set.id);
        else if (state === 'skipped') unskip(entry.id, set.id);
        else if (state === 'hold') startHold(entry.id, set.id);
        else if (state === 'holding') stopHolding();
        else log(entry.id, set.id);
      },
      more: exerciseMenu,
      addSet: (entry) => update((s) => addSet(s, entry.id, { ids, unit: settings().units })),
      addRound: (entries) => update((s) => addRound(s, entries.map((e) => e.id), { ids, unit: settings().units })),
      expand: (entry) => {
        ui.expanded.add(entry.id);
        rerender();
      },
    },
  });

  const empty = session.entries.length === 0;
  const content = h('div', { class: 'session' },
    empty
      ? emptyState({ title: 'No exercises yet', line: 'Add one to start logging.' })
      : h('div', { class: 'stack' }, cards),
    h('div', { class: 'session__actions' },
      !empty && button({
        label: 'Add exercise', variant: 'outline', icon: 'plus', block: true,
        onClick: addExercises, focusKey: 'add-exercise',
      }),
      button({ label: 'Discard workout', variant: 'danger', size: 'sm', onClick: discard, focusKey: 'discard' })),
    dock(session, current, {
      exerciseOf,
      units: settings().units,
      effort: currentEntry ? { scale: scaleOf(currentEntry), shown: currentEffort } : null,
      onLog: log,
      onOptions: currentOptions,
      onFinish: finish,
      onAdd: addExercises,
      onEffort: pickEffort,
      onHold: startHold,
      rest: rest && { ...rest, controls: restControls },
      hold: hold && { ...hold, onStop: stopHolding },
    }));

  startElapsedTicker();
  if (rest || hold) startDockTicker();
  scrollToCurrent(current);
  // The picker, the rest countdown or the hold makes the dock taller; the
  // content clears it.
  const tallDock = !rest && !hold && Boolean(currentEntry && scaleOf(currentEntry));
  return {
    header: sessionHeader(session, finish),
    content,
    screenClass: [
      'screen--session', tallDock && 'screen--effort', rest && 'screen--rest', hold && 'screen--hold',
    ].filter(Boolean).join(' '),
  };
}

// ── Header (§7.11) ──────────────────────────────────────────────────

// Minimize · name over elapsed time · Finish; then the progress segments.
function sessionHeader(session, onFinish) {
  const { done, total } = setCounts(session);
  const open = nextSet(session) !== null;   // false once the rest are skipped
  return h('header', { class: 'session-head' },
    h('div', { class: 'session-head__row' },
      iconButton({ icon: 'chevron-down', label: 'Minimize', variant: 'filled', href: '#/today', focusKey: 'minimize' }),
      h('div', { class: 'session-head__mid' },
        h('h1', { class: 'label session-head__name' }, session.name || EMPTY_WORKOUT_NAME),
        h('p', { class: 'session-head__time num', role: 'timer', 'data-elapsed-since': session.startedAt },
          formatTime(elapsedSeconds(session, nowIso())))),
      h('div', { class: 'session-head__end' },
        button({ label: 'Finish', variant: 'secondary', size: 'sm', onClick: onFinish, focusKey: 'finish' }))),
    total > 0 && h('div', { class: 'session-head__progress' },
      total > MAX_SEGMENTS
        ? h('div', { class: 'progress progress--bar', 'aria-hidden': 'true' },
          h('span', { class: 'progress__fill', style: `width: ${(done / total) * 100}%` }))
        : h('div', { class: 'progress', 'aria-hidden': 'true' },
          Array.from({ length: total }, (_, i) => h('span', { class: ['progress__seg', i < done && 'is-filled', i === done && open && 'is-current'] }))),
      h('p', { class: 'session-head__count' },
        h('span', { class: 'num' }, `${done}/${total}`),
        h('span', { class: 'session-head__sets' }, ' sets'))));
}

// ── Dock (§7.14) ────────────────────────────────────────────────────

// Log state: "Overhead press · Set 3 of 3", the effort picker when the
// column is on or the exercise has an effort target, then Log with the
// values and ⋯. With nothing left to log
// it becomes Finish; in an empty session, Add exercise. A set missing its
// weight or time reads "Enter weight" / "Enter time" and opens the Value
// sheet. A timed set's Log is Start hold (onHold). While a hold runs it
// shows the hold state (holdDock); while a rest runs, the rest state
// (restDock).
//   effort: { scale, shown } for the current set: the picker's scale (null
//           hides it) and the effort it shows
//   rest:   timers.restPhase plus { controls: { minus, plus, skip } }, or
//           null for no rest
//   hold:   timers.workState plus { onStop }, or null for no hold
function dock(session, current, {
  exerciseOf, units, effort, onLog, onOptions, onFinish, onAdd, onEffort, onHold, rest, hold,
}) {
  let body;
  if (session.entries.length === 0) {
    body = [primary({ label: 'Add exercise', iconName: 'plus', onClick: onAdd, focusKey: 'dock-add' })];
  } else if (hold) {
    body = holdDock(session, hold, { exerciseOf });
  } else if (!current) {
    body = [primary({ label: 'Finish', iconName: 'check', onClick: onFinish, focusKey: 'dock-finish' })];
  } else if (rest) {
    body = restDock(session, current, rest, { exerciseOf, units });
  } else {
    const entry = session.entries.find((e) => e.id === current.entryId);
    const set = entry.sets.find((s) => s.id === current.setId);
    const exercise = exerciseOf(entry.exerciseId);
    const context = dockContext(session, entry, set, exercise);
    const timed = exercise.kind === 'timed';
    // A hold fills in the time, so a timed set never needs one first.
    const missing = !timed && missingValue(set, exercise.kind, entry);
    const enter = missing && `Enter ${missing}`;
    const scale = effort?.scale;
    body = [
      h('p', { class: 'label dock__context' }, context),
      scale && effortPicker({
        scale,
        values: EFFORT_VALUES[scale],
        selected: effort.shown?.scale === scale ? effort.shown.value : null,
        format: (value) => formatEffort({ scale, value }),
        center: RPE_CENTER,
        onChange: (value) => onEffort(entry.id, set.id, scale, value),
        focusKey: 'dock-effort',
      }),
      h('div', { class: 'dock__row' },
        timed
          ? primary({
            label: 'Start hold',
            iconName: 'play',
            values: logValues(set, exercise.kind, units, entry),
            ariaLabel: `Start hold, ${context}`,
            onClick: () => onHold(entry.id, set.id),
            focusKey: 'dock-hold',
          })
          : primary({
            label: enter || 'Log',
            iconName: enter ? 'pencil' : 'check',
            // A drop set or myo-reps: the main values, then "+2" for its
            // parts, which log with it (DESIGN §7.14).
            values: enter ? null : [logValues(set, exercise.kind, units, entry), set.parts && `+${set.parts.length}`].filter(Boolean).join(' '),
            ariaLabel: enter
              ? `${enter} for ${context}`
              : `Log ${context}${set.parts ? `, plus ${partCount(set.type, set.parts.length)}` : ''}`,
            onClick: () => onLog(entry.id, set.id),
            focusKey: 'dock-log',
          }),
        iconButton({
          icon: 'ellipsis', label: 'Set options', variant: 'filled', size: 'lg',
          onClick: () => onOptions(entry.id, set.id), focusKey: 'dock-more',
        })),
    ];
  }
  return h('div', { class: 'dock' }, h('div', { class: 'dock__inner' }, body));
}

// "Overhead press · Set 3 of 3", or in a superset "A1 · Chin-up · Round 2
// of 3" (DESIGN §7.14). A typed set names its type in place of "Set":
// "Overhead press · Drop set 4 of 4", "A1 · Chin-up · Myo-reps, round 2
// of 3" ([12]).
function dockContext(session, entry, set, exercise) {
  const pos = setPosition(session, entry.id, set.id);
  const badge = supersetLabels(session.entries).get(entry.id);
  if (pos.superset) {
    const round = `${set.type ? `${setWord(set)}, round` : 'Round'} ${pos.number} of ${pos.rounds}`;
    return `${badge} · ${exercise.name} · ${round}`;
  }
  return `${exercise.name} · ${setWord(set)} ${pos.number} of ${pos.of}`;
}

// Hold state: the held set's label, a 3 · 2 · 1 count-in, then the count
// up in the accent with "/ 0:45" and a bar that fills; at the target they
// turn green and a check shows, and counting carries on. Stop logs it.
function holdDock(session, hold, { exerciseOf }) {
  const entry = session.entries.find((e) => e.id === hold.entryId);
  const set = entry.sets.find((s) => s.id === hold.setId);
  const exercise = exerciseOf(entry.exerciseId);
  const target = holdTarget(set);
  const timer = h('div', { class: 'hold', 'data-hold': set.id, 'data-target': target ?? '' },
    h('p', { class: 'hold__line', role: 'timer' },
      h('span', { class: 'hold__count num' }),
      target !== null && h('span', { class: 'hold__of num' }, `/ ${formatTime(target)}`),
      target !== null && h('span', { class: 'hold__ok' }, icon('check', 'lg'))),
    target !== null && h('div', { class: 'progress progress--bar hold__bar', 'aria-hidden': 'true' },
      h('span', { class: 'progress__fill' })));
  drawHold(timer, hold);
  return [
    h('p', { class: 'label dock__context' }, dockContext(session, entry, set, exercise)),
    timer,
    button({
      label: 'Stop', variant: 'strong', size: 'lg', icon: 'square', block: true,
      ariaLabel: 'Stop hold', onClick: hold.onStop, focusKey: 'hold-stop',
    }),
  ];
}

// The hold's number, bar and target state, for a timers.workState. The
// count-in is the number alone (DESIGN §7.14: text only); the target and
// bar keep their space so the dock doesn't change height.
function drawHold(el, state) {
  const counting = state.phase === 'countIn';
  const target = el.dataset.target ? Number(el.dataset.target) : null;
  const text = counting ? String(state.count) : formatTime(state.elapsed);
  const count = el.querySelector('.hold__count');
  if (count.textContent !== text) count.textContent = text;
  el.dataset.phase = state.phase;
  el.classList.toggle('hold--ok', !counting && target !== null && state.elapsed >= target);
  const fill = el.querySelector('.progress__fill');
  if (fill) fill.style.width = `${counting ? 0 : Math.min(1, state.elapsed / target) * 100}%`;
}

// Rest state: "Rest · Next · Overhead press 95 × 5", then the countdown in
// the accent with −15 / +15 and Skip beside it, then a bar that empties. At
// zero the number turns green and the label reads "Go" until
// timers.GO_SECONDS pass.
function restDock(session, current, rest, { exerciseOf, units }) {
  const go = rest.phase === 'go';
  const entry = session.entries.find((e) => e.id === current.entryId);
  const set = entry.sets.find((s) => s.id === current.setId);
  const exercise = exerciseOf(entry.exerciseId);
  const badge = supersetLabels(session.entries).get(entry.id);
  const values = logValues(set, exercise.kind, units, entry);
  const next = ['Next', badge, [exercise.name, values].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  const timer = h('div', { class: ['rest', go && 'rest--go'], 'data-rest': rest.phase },
    h('p', { class: 'rest__head' },
      h('span', { class: 'rest__label' }, go ? 'Go' : 'Rest'),
      h('span', { class: 'rest__next' }, ` · ${next}`)),
    h('div', { class: 'rest__row' },
      h('p', { class: 'rest__count num', role: 'timer' }),
      h('div', { class: 'rest__controls' },
        button({ label: `−${REST_STEP}`, variant: 'secondary', size: 'lg', ariaLabel: `${REST_STEP} seconds less`, onClick: rest.controls.minus, focusKey: 'rest-minus' }),
        button({ label: `+${REST_STEP}`, variant: 'secondary', size: 'lg', ariaLabel: `${REST_STEP} seconds more`, onClick: rest.controls.plus, focusKey: 'rest-plus' }),
        button({ label: 'Skip', variant: 'strong', size: 'lg', ariaLabel: 'Skip rest', onClick: rest.controls.skip, focusKey: 'rest-skip' }))),
    h('div', { class: 'progress progress--bar rest__bar', 'aria-hidden': 'true' }, h('span', { class: 'progress__fill' })));
  drawRest(timer, rest);
  return timer;
}

// The countdown's number and bar, for a { remaining, fraction } phase.
function drawRest(el, { remaining, fraction }) {
  const text = formatTime(remaining);
  const count = el.querySelector('.rest__count');
  if (count.textContent !== text) count.textContent = text;
  el.querySelector('.progress__fill').style.width = `${fraction * 100}%`;
}

// "2 minutes", "1 minute 30 seconds", "45 seconds", for the live region.
function restWords(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  const part = (n, word) => n > 0 && `${n} ${word}${n === 1 ? '' : 's'}`;
  return [part(m, 'minute'), part(s, 'second')].filter(Boolean).join(' ') || '0 seconds';
}

// One dock ticker for the page (rest and hold), a few times a second so
// the number turns over close to each whole second. dockTick is set by the
// latest draw; it returns false once neither timer is on screen, and the
// ticker stops.
const DOCK_TICK_MS = 250;
const VIBRATE_MS = 200;
let dockTick = () => false;
let dockTicker = null;

function startDockTicker() {
  if (dockTicker) return;
  dockTicker = setInterval(() => {
    if (dockTick()) return;
    clearInterval(dockTicker);
    dockTicker = null;
  }, DOCK_TICK_MS);
}

// The dock's Primary: icon, label, then the values in tabular figures.
function primary({ label, iconName, values, ariaLabel, onClick, focusKey }) {
  return h('button', {
    type: 'button',
    class: 'btn btn--primary btn--lg dock__primary',
    'aria-label': ariaLabel,
    'data-focus-key': focusKey,
    onClick,
  }, icon(iconName, 'md'), h('span', { class: 'btn__label' }, label), values && h('span', { class: 'dock__values num' }, values));
}

// "95 × 5", "8 reps", "0:45", "20:00 · 5 km" (DESIGN §7.14).
function logValues(set, kind, units, entry) {
  const weight = displayWeight(set.weight, set.unit ?? units, units);
  const noWeight = kind === 'bodyweight' || (kind === 'weighted' && entry.noWeight);
  if (noWeight) return set.reps === null ? null : `${set.reps} reps`;
  if (kind === 'weighted') return set.reps === null ? formatWeight(weight, units) : `${formatWeight(weight, units)} × ${set.reps}`;
  if (kind === 'timed') return formatTime(set.seconds) || null;
  const dist = displayDistance(set.distance, distanceUnit(set.unit ?? units), distanceUnit(units));
  return [formatTime(set.seconds), dist !== null && `${formatDistance(dist)} ${distanceUnit(units)}`].filter(Boolean).join(' · ') || null;
}

// ── Live region and scrolling ───────────────────────────────────────

// The polite live region is components.announce (DESIGN §7.14).

// When the current set changes (or on first draw), bring its row into the
// middle of the screen (DESIGN §7.13), once app.js has put the screen in.
function scrollToCurrent(current) {
  const id = current?.setId ?? null;
  if (id === ui.currentSetId) return;
  ui.currentSetId = id;
  if (!id) return;
  requestAnimationFrame(() => {
    document.querySelector(`[data-set-id="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
  });
}

// ── Summary (§8) ────────────────────────────────────────────────────

// "Workout done": duration and sets, any new e1RM bests (SPEC §6), the
// muscle map for this session (SPEC §8), Save as workout for an empty
// workout with a done set (phase 15), then Done back to Train.
function summaryView(summary, { store, ids }) {
  const header = screenHeader({
    title: 'Workout done',
    kicker: `${summary.name} · ${dayLabel(summary.startedAt, nowIso())}`,
  });
  const sub = [
    summary.missed > 0 && `${summary.missed} missed`,
    summary.notDone > 0 && `${summary.notDone} skipped`,
  ].filter(Boolean).join(' · ');
  const done = () => {
    finished = null;
    location.hash = '#/today';
  };
  const content = h('div', { class: 'session' },
    card({ tag: 'section', className: 'summary' },
      h('div', { class: 'summary__stats' },
        h('div', { class: 'summary__stat' },
          h('p', { class: 'label' }, 'Duration'),
          h('p', { class: 'summary__num num' }, formatTime(summary.seconds))),
        h('div', { class: 'summary__stat' },
          h('p', { class: 'label' }, 'Sets'),
          h('p', { class: 'summary__num num' }, String(summary.done),
            h('span', { class: 'summary__of' }, `/${summary.planned}`)))),
      sub && h('p', { class: 'summary__sub' }, sub)),
    newBestsSection(summary.bests, summary.units),
    muscleMap(summary.volume, { label: 'Sets this session', smallFigure: true, compact: true }),
    saveAsWorkoutButton(summary, { store, ids }),
    h('div', { class: 'dock' }, h('div', { class: 'dock__inner' },
      primary({ label: 'Done', iconName: 'check', onClick: done, focusKey: 'summary-done' }))));
  return { header, content, screenClass: 'screen--session screen--summary' };
}

// Secondary "Save as workout", full width (DESIGN §8 Session summary
// [15]). After saving it's disabled and says where the workout went, so it
// can't save twice. Saving re-renders the summary from `summary`. Needs the
// library to know the exercises; app.js re-renders when it lands.
function saveAsWorkoutButton(summary, { store, ids }) {
  const builtIn = builtInNow();
  if (!summary.session || !builtIn) return null;
  const known = exerciseIndex(builtIn, store.state.config.customExercises);
  const exerciseOf = (id) => known.get(id);
  if (!canSaveAsWorkout(summary.session, exerciseOf)) return null;
  const saved = summary.savedTo !== null;
  return button({
    label: saved ? `Saved to ${summary.savedTo}` : 'Save as workout',
    variant: 'secondary',
    icon: 'copy-plus',
    block: true,
    disabled: saved,
    focusKey: 'save-as-workout',
    onClick: () => saveAsWorkout({
      session: summary.session, store, ids, exerciseOf, onSaved: (to) => { summary.savedTo = to; },
    }),
  });
}
