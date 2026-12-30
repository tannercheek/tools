// Split — the Train tab, #/today (SPEC §3 Train, DESIGN §8 Train): the
// header's ＋ (Empty workout, Start a workout or Log cardio), the banner for a session in
// progress, the last workout's muscles, then per active routine a row of
// its workouts, next one first, each with its own Start and a ⋯ for Skip /
// Make next, Log as done and Edit workout, and an emoji to tap and change.
// Which workout is next, the counts and the dates come from the pure
// modules; this file draws and wires.

import { workoutEmoji } from '../emoji.js';
import { exerciseIndex } from '../library.js';
import { makeIds } from '../model.js';
import { lastWorkout } from '../muscles.js';
import { findWorkout, setNextWorkout, setWorkoutEmoji } from '../plan.js';
import { todayRows, startableWorkouts } from '../routine.js';
import {
  startSession, startEmptySession, setCounts, elapsedSeconds, cardioTarget,
  cardioActivities, canLogAsDone, logCardio,
} from '../session.js';
import { dayLabel, formatTime } from '../units.js';
import {
  h, icon, button, iconButton, card, tag, sectionLabel, rail, list, emptyState, screenHeader, openSheet, confirmSheet,
  actionSheet, cardioLine,
} from './components.js';
import { loadBuiltIn, builtInNow } from './library-sheet.js';
import { logCardioSheet } from './cardio-sheet.js';
import { emojiSheet } from './emoji-sheet.js';
import { lastWorkoutCard } from './muscles.js';
import { countLabel } from './plan.js';
import { unlockSound } from './sound.js';

// The name an empty workout starts with.
export const EMPTY_WORKOUT_NAME = 'Workout';

// Train's header: the title, and at the right the ＋ (once the store has
// loaded) and Settings, side by side (DESIGN §8 Train [13]). The date is a
// sub line under the title [15].
function trainHeader(quick) {
  return screenHeader({
    title: 'Train',
    sub: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
    action: h('div', { class: 'screen-head__actions' },
      quick,
      iconButton({ icon: 'settings', label: 'Settings', variant: 'filled', href: '#/settings', focusKey: 'settings' })),
  });
}

// { header, content } for #/today.
//   store: the app store, or null while it loads
//   ids:   id helper for new sessions (tests pass fixed ids)
export function todayView(store, { ids = makeIds() } = {}) {
  if (!store) return { header: trainHeader(null), content: null };

  const { active, config } = store.state;
  const sessions = store.sessions();
  const now = new Date().toISOString();
  const rows = todayRows(config.routines, sessions);
  // Names and kinds for the cardio sub line. app.js re-renders once the
  // library lands; until then every card shows its exercise count.
  const builtIn = builtInNow();
  const exercises = builtIn && exerciseIndex(builtIn, config.customExercises);
  const cardioOf = (routine, workout) => exercises
    && cardioTarget({ routine, workout, exercises, sessions, settings: config.settings });

  // A picture for each card: the chosen one, or one from what's in the
  // workout.
  const emojiOf = (workout) => workoutEmoji(workout, exercises);

  // Only one session at a time (SPEC §3 Session): starting another asks
  // before the one in progress is thrown away.
  async function okToReplace() {
    const current = store.state.active;
    if (!current) return true;
    const { done } = setCounts(current);
    return confirmSheet({
      title: `Discard "${current.name || EMPTY_WORKOUT_NAME}"?`,
      line: done === 0 ? 'It has no logged sets.' : `${done} logged ${done === 1 ? 'set' : 'sets'} will be lost.`,
      confirm: 'Discard',
      cancel: 'Keep going',
    });
  }

  function begin(session) {
    store.saveActive(session);
    location.hash = '#/session';
  }

  // Start unlocks the rest timer's beep (SPEC §7), inside the tap, before
  // anything waits.
  async function start(routineId, workoutId) {
    unlockSound();
    if (!(await okToReplace())) return;
    // Read the plan again: it may have changed while the sheet was open.
    const routine = store.state.config.routines.find((r) => r.id === routineId);
    const workout = routine?.workouts.find((w) => w.id === workoutId);
    if (!workout) return;
    const exercises = exerciseIndex(await loadBuiltIn(), store.state.config.customExercises);
    // A slot whose exercise isn't known here (the library failed to load)
    // still starts, as a weighted exercise named by its id, like the
    // workout editor shows it.
    for (const { exerciseId } of workout.slots) {
      if (!exercises.has(exerciseId)) exercises.set(exerciseId, { id: exerciseId, name: exerciseId, kind: 'weighted' });
    }
    begin(startSession({
      ids, now: new Date().toISOString(), routine, workout, exercises,
      sessions: store.sessions(), settings: store.state.config.settings,
    }));
  }

  // The card's ⋯ (DESIGN §8 Train [11]): Skip on the Next card (with two or
  // more workouts), Make next on the others, Log as done on a one-set
  // cardio workout, then Edit workout.
  async function openMenu(routineId, workout, { next, canSkip }) {
    const choice = await actionSheet({
      title: workout.name,
      actions: [
        next && canSkip && { id: 'skip', label: 'Skip', icon: 'skip-forward' },
        !next && { id: 'make-next', label: 'Make next', icon: 'arrow-left-to-line' },
        exercises && canLogAsDone({ workout, exercises }) && { id: 'log-done', label: 'Log as done', icon: 'check' },
        { id: 'edit', label: 'Edit workout', icon: 'pencil' },
      ].filter(Boolean),
    });
    if (choice === 'edit') {
      location.hash = `#/plan/${encodeURIComponent(routineId)}/${encodeURIComponent(workout.id)}`;
      return;
    }
    if (choice === 'log-done') {
      await logAsDone(routineId, workout.id);
      return;
    }
    if (choice !== 'skip' && choice !== 'make-next') return;
    // Read the order again: it may have changed while the sheet was open.
    const routines = store.state.config.routines;
    const row = todayRows(routines, store.sessions()).find((r) => r.routine.id === routineId);
    const chosen = choice === 'skip' ? row?.workouts[1]?.workout.id : workout.id;
    if (!chosen) return;
    const changed = setNextWorkout(routines, routineId, chosen, new Date().toISOString());
    if (changed === routines) return;
    // Saving re-renders straight away, with the row back at its start; focus
    // then goes to the new Next card's Start, not the ⋯ of a card that may
    // have moved out of view.
    store.saveConfig({ routines: changed });
    document.querySelector(`[data-focus-key="${CSS.escape(`start-${chosen}`)}"]`)?.focus({ preventScroll: true });
  }

  // A card's emoji (SPEC §3 Train, phase 17): the sheet, then one save. The
  // row keeps its place, and focus goes back to the tile.
  async function changeEmoji(routineId, workoutId) {
    const workout = findWorkout(store.state.config.routines, routineId, workoutId);
    if (!workout) return;
    const choice = await emojiSheet({
      name: workout.name, shown: emojiOf(workout), chosen: workout.emoji !== undefined,
    });
    if (!choice) return;
    // Read the plan again: it may have changed while the sheet was open.
    const { routines } = store.state.config;
    const changed = setWorkoutEmoji(routines, routineId, workoutId, choice.emoji);
    if (changed !== routines) store.saveConfig({ routines: changed });
    document.querySelector(`[data-focus-key="${CSS.escape(`emoji-${workoutId}`)}"]`)?.focus({ preventScroll: true });
  }

  // Log cardio (SPEC §3 Train [11]): a finished session straight into its
  // month doc, through the store's finish path. The session in progress is
  // never read or changed.
  async function logCardioNow() {
    const { config: cfg } = store.state;
    const all = exerciseIndex(await loadBuiltIn(), cfg.customExercises);
    const result = await logCardioSheet({
      activities: cardioActivities({ exercises: all, sessions: store.sessions() }),
      units: cfg.settings.units,
      now: new Date().toISOString(),
    });
    if (!result) return;
    await store.finish(logCardio({
      ids, now: new Date().toISOString(), ...result,
      settings: store.state.config.settings, sessions: store.sessions(),
    }));
    // Back to Log cardio. The sheet puts focus back on the button that
    // opened it, but Train may have re-rendered since (the library landing),
    // so find it again by its key.
    document.querySelector('[data-focus-key="log-cardio"]')?.focus({ preventScroll: true });
  }

  // Log as done (DESIGN §8 Train [11]): the same sheet with the workout's
  // activity fixed and its next target filled in. Saved like a session
  // started from the workout, so the rotation moves on; focus then goes to
  // the new Next card's Start.
  async function logAsDone(routineId, workoutId) {
    const find = () => {
      const routine = store.state.config.routines.find((r) => r.id === routineId);
      return { routine, workout: routine?.workouts.find((w) => w.id === workoutId) };
    };
    const all = exerciseIndex(await loadBuiltIn(), store.state.config.customExercises);
    const { routine, workout } = find();
    if (!workout || !canLogAsDone({ workout, exercises: all })) return;
    const settings = store.state.config.settings;
    const target = cardioTarget({ routine, workout, exercises: all, sessions: store.sessions(), settings });
    const result = await logCardioSheet({
      title: workout.name,
      fixed: target.exercise,
      units: settings.units,
      now: new Date().toISOString(),
      start: { seconds: target.seconds, distance: target.distance },
    });
    if (!result) return;
    // Read the plan again: it may have changed while the sheet was open.
    const now = find();
    if (!now.workout || !canLogAsDone({ workout: now.workout, exercises: all })) return;
    await store.finish(logCardio({
      ids, now: new Date().toISOString(), ...result,
      exercise: all.get(now.workout.slots[0].exerciseId),
      routine: now.routine, workout: now.workout,
      settings: store.state.config.settings, sessions: store.sessions(),
    }));
    const row = todayRows(store.state.config.routines, store.sessions()).find((r) => r.routine.id === routineId);
    const next = row?.workouts[0]?.workout.id;
    if (next) document.querySelector(`[data-focus-key="${CSS.escape(`start-${next}`)}"]`)?.focus({ preventScroll: true });
  }

  async function startEmpty() {
    unlockSound();
    if (!(await okToReplace())) return;
    begin(startEmptySession({ ids, now: new Date().toISOString(), name: EMPTY_WORKOUT_NAME }));
  }

  // Start a workout [15]: every workout, solo ones first, then each
  // routine's in Plan order, inactive ones included. A row starts its
  // workout exactly as its Start on Train would (same confirmation, same
  // rotation), so an inactive routine's workout counts for that routine.
  async function openStartable() {
    const choice = await startSheet(startableWorkouts(store.state.config.routines, store.sessions()), {
      now: new Date().toISOString(), cardioOf,
    });
    if (choice === 'plan') { location.hash = '#/plan'; return; }
    if (choice) { start(choice.routineId, choice.workoutId); return; }
    // Cancelled: the menu row that opened the sheet has gone, so focus
    // goes back to the ＋.
    document.querySelector('[data-focus-key="quick-start"]')?.focus({ preventScroll: true });
  }

  // The header's ＋ [13]: Empty workout, Start a workout [15] and Log
  // cardio in an action sheet, so they take no room on the page. Sound
  // unlocks on the ＋ tap itself, the user gesture, since the choice
  // resolves after the sheet closes.
  async function openQuick() {
    unlockSound();
    const choice = await actionSheet({
      title: 'Start or log',
      actions: [
        { id: 'empty', label: 'Empty workout', icon: 'plus' },
        { id: 'workout', label: 'Start a workout', icon: 'list' },
        { id: 'cardio', label: 'Log cardio', icon: 'activity' },
      ],
    });
    if (choice === 'empty') startEmpty();
    if (choice === 'workout') openStartable();
    if (choice === 'cardio') logCardioNow();
  }

  const header = trainHeader(iconButton({
    icon: 'plus', label: 'Start or log', variant: 'filled', onClick: openQuick, focusKey: 'quick-start',
  }));

  // One black button per screen. With a session running it's Resume, and
  // every Start is Secondary; otherwise it's Start on the next workout of
  // the first routine that has any.
  const leadRow = rows.find((row) => row.workouts.length > 0);
  const content = h('div', { class: 'today' },
    active && banner(active, now),
    exercises && lastCard(sessions, exercises, now, config.settings.units),
    rows.length === 0
      ? emptyState({
        title: 'No active routines',
        line: 'Turn one on in Plan, or start an empty workout.',
        action: { label: 'Open Plan', href: '#/plan', focusKey: 'open-plan' },
      })
      : rows.map((row) => routineRow(row, {
        now, lead: !active && row === leadRow, onStart: start, onMenu: openMenu, onEmoji: changeEmoji, cardioOf, emojiOf,
      })));
  if (active) startElapsedTicker();
  return { header, content };
}

// The last finished strength workout's muscles, at the top (after the
// banner), so yesterday's push day says to pull today. Nothing until one
// is logged. It needs the library; app.js re-renders once that lands.
function lastCard(sessions, exercises, now, units) {
  const exerciseOf = (id) => exercises.get(id);
  const last = lastWorkout(sessions, exerciseOf);
  return last && lastWorkoutCard(last, {
    name: last.session.name || EMPTY_WORKOUT_NAME,
    day: dayLabel(last.session.startedAt, now),
    sessions,
    units,
    exerciseOf,
  });
}

// ── Banner ──────────────────────────────────────────────────────────

// "In progress", the name, "38:12 · 5/16 sets" and Resume.
function banner(session, now) {
  const { done, total } = setCounts(session);
  return card({ current: true, tag: 'section' },
    h('p', { class: 'label' }, 'In progress'),
    h('h2', { class: 'today-card__title' }, session.name || EMPTY_WORKOUT_NAME),
    h('p', { class: 'today-banner__meta' },
      h('span', { class: 'num', 'data-elapsed-since': session.startedAt }, formatTime(elapsedSeconds(session, now))),
      h('span', { class: 'num' }, ` · ${done}/${total}`),
      h('span', { class: 'today-banner__sets' }, ' sets')),
    button({ label: 'Resume', variant: 'primary', block: true, href: '#/session', focusKey: 'resume' }));
}

// Elapsed times ([data-elapsed-since]) update each second: the banner here
// and the session header (DESIGN §9). One timer for the page; it stops
// when none is left to update.
let ticker = null;

export function startElapsedTicker() {
  if (ticker) return;
  ticker = setInterval(() => {
    const els = document.querySelectorAll('[data-elapsed-since]');
    if (els.length === 0) {
      clearInterval(ticker);
      ticker = null;
      return;
    }
    const now = new Date().toISOString();
    for (const el of els) el.textContent = formatTime(elapsedSeconds({ startedAt: el.dataset.elapsedSince }, now));
  }, 1000);
}

// ── Routine rows ────────────────────────────────────────────────────

// The routine's name, then its workouts as cards in one line that scrolls
// sideways (with a count and scroll buttons by the name on wider screens),
// or the empty card when it has none.
//   lead: this row's next workout is the one to do now
function routineRow({ routine, workouts }, { now, lead, onStart, onMenu, onEmoji, cardioOf, emojiOf }) {
  if (workouts.length === 0) {
    return h('section', { class: 'today-routine' },
      sectionLabel(routine.name),
      emptyState({
        title: 'No workouts',
        line: 'Add the days you train.',
        action: { label: 'Open routine', href: `#/plan/${routine.id}`, focusKey: `open-${routine.id}` },
      }));
  }
  const { row, nav } = rail(
    workouts.map((w, i) => workoutCard(routine, w, {
      now,
      next: i === 0,
      canSkip: workouts.length > 1,
      lead: lead && i === 0,
      cardio: cardioOf(routine, w.workout),
      emoji: emojiOf(w.workout),
      onStart,
      onMenu,
      onEmoji,
    })),
    {
      label: routine.name,
      back: `Earlier workouts in ${routine.name}`,
      forward: `Later workouts in ${routine.name}`,
      focusKey: `rail-${routine.id}`,
    },
  );
  keepPlace(row, routine.id, workouts.map((w) => w.workout.id).join());
  return h('section', { class: 'today-routine' }, sectionLabel(routine.name, nav), row);
}

// Where each row is scrolled to, so a re-render (an emoji saved, a sync
// finishing) leaves it there. A new order starts at the beginning again, and
// so does coming back to Train.
//   order: the row's workout ids, as one string
const places = new Map();
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => places.clear());

function keepPlace(row, routineId, order) {
  const place = places.get(routineId);
  row.addEventListener('scroll', () => {
    if (row.isConnected) places.set(routineId, { order, left: row.scrollLeft });
  }, { passive: true });
  if (place?.order === order && place.left > 0) requestAnimationFrame(() => { row.scrollLeft = place.left; });
}

// "6 exercises · last Sep 26", or "Run · 30:00 · 5 km · last Sep 26" for
// a cardio-only workout (cardio: its cardioTarget). Shared by the Train
// cards and the Start a workout rows, so both read the same.
//   tag, className: the line's element and classes
function workoutSub(workout, last, cardio, now, { tag: tagName, className }) {
  const lastText = last && `last ${dayLabel(last.startedAt, now).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())}`;
  return cardio
    ? cardioLine(cardio, { tag: tagName, className, extra: lastText })
    : h(tagName, { class: className },
      [countLabel(workout.slots.length, 'exercise'), lastText].filter(Boolean).join(' · '));
}

// The emoji (tap to change it), the name (+ "Next" on the first card) and
// ⋯, then the sub line, then Start.
//   lead: the one workout to do now: "Next" in the accent and a black Start
function workoutCard(routine, { workout, last }, { now, next, canSkip, lead, cardio, emoji, onStart, onMenu, onEmoji }) {
  const more = iconButton({
    icon: 'ellipsis', label: `More for ${workout.name}`, size: 'sm',
    onClick: () => onMenu(routine.id, workout, { next, canSkip }),
    focusKey: `more-${workout.id}`,
  });
  more.classList.add('today-card__more');
  return card({ className: 'workout-card' },
    h('button', {
      type: 'button',
      class: 'emoji-tile',
      'aria-label': `Change emoji for ${workout.name}`,
      'data-focus-key': `emoji-${workout.id}`,
      onClick: () => onEmoji(routine.id, workout.id),
    }, emoji),
    h('div', { class: 'today-card__head' },
      h('h3', { class: 'today-card__name' }, workout.name),
      next && tag({ text: 'Next', tone: lead ? 'now' : 'neutral', small: true }),
      more),
    workoutSub(workout, last, cardio, now, { tag: 'p', className: 'today-card__sub' }),
    button({
      label: 'Start', variant: lead ? 'strong' : 'secondary', block: true,
      ariaLabel: `Start ${workout.name}`,
      onClick: () => onStart(routine.id, workout.id),
      focusKey: `start-${workout.id}`,
    }));
}

// ── Start a workout (DESIGN §8 Train [15]) ──────────────────────────

// The sheet: a section per group (startableWorkouts), each a label over a
// grouped list of rows with name, sub line and play. With none, the empty
// state. Resolves { routineId, workoutId } for a row, 'plan' for Open Plan,
// or null when cancelled.
function startSheet(groups, { now, cardioOf }) {
  return new Promise((resolve) => {
    let sheet;
    const row = (routine, { workout, last }) => h('button', {
      type: 'button',
      class: 'row start-row',
      'data-focus-key': `start-row-${workout.id}`,
      // Inside the tap, so the rest timer's beep can play (SPEC §7).
      onClick: () => { unlockSound(); sheet.close({ routineId: routine.id, workoutId: workout.id }); },
    },
    h('span', { class: 'row__text' },
      h('span', { class: 'row__title' }, workout.name),
      workoutSub(workout, last, cardioOf(routine, workout), now, { tag: 'span', className: 'row__sub' })),
    h('span', { class: 'row__trail start-row__play' }, icon('play', 'md')));

    const section = ({ routine, workouts }) => {
      const name = routine.solo ? 'Solo workouts' : routine.name;
      return h('section', { class: 'section' },
        sectionLabel(routine.active || routine.solo ? name : `${name} · Off`),
        list(workouts.map((w) => row(routine, w)), { label: name }));
    };

    sheet = openSheet({
      title: 'Start a workout',
      content: groups.length === 0
        ? emptyState({
          title: 'No workouts yet',
          line: 'Make one in Plan, or start an empty workout.',
          action: { label: 'Open Plan', onClick: () => sheet.close('plan'), focusKey: 'start-open-plan' },
        })
        : h('div', { class: 'start-sheet' }, groups.map(section)),
      onClose: (result) => resolve(result ?? null),
    });
  });
}
