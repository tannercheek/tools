// Split — the Train tab, #/today (SPEC §3 Train, DESIGN §8 Train): the
// header's ＋ (Empty workout or Log cardio), the banner for a session in
// progress, the last workout's muscles, then per active routine a row of
// its workouts, next one first, each with its own Start and a ⋯ for Skip /
// Make next, Log as done and Edit workout.
// Which workout is next, the counts and the dates come from the pure
// modules; this file draws and wires.

import { exerciseIndex } from '../library.js';
import { makeIds } from '../model.js';
import { lastWorkout } from '../muscles.js';
import { setNextWorkout } from '../plan.js';
import { todayRows } from '../routine.js';
import {
  startSession, startEmptySession, setCounts, elapsedSeconds, cardioTarget,
  cardioActivities, canLogAsDone, logCardio,
} from '../session.js';
import { dayLabel, formatTime, formatDistance } from '../units.js';
import {
  h, button, iconButton, card, tag, sectionLabel, rail, emptyState, screenHeader, confirmSheet, actionSheet,
} from './components.js';
import { loadBuiltIn, builtInNow } from './library-sheet.js';
import { logCardioSheet } from './cardio-sheet.js';
import { lastWorkoutCard } from './muscles.js';
import { countLabel } from './plan.js';
import { unlockSound } from './sound.js';

// The name an empty workout starts with.
export const EMPTY_WORKOUT_NAME = 'Workout';

// Train's header: the title, and at the right the ＋ (once the store has
// loaded) and Settings, side by side (DESIGN §8 Train [13]).
function trainHeader(quick) {
  return screenHeader({
    title: 'Train',
    kicker: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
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

  // The header's ＋ [13]: Empty workout and Log cardio in an action sheet,
  // so they take no room on the page. Sound unlocks on the ＋ tap itself,
  // the user gesture, since the choice resolves after the sheet closes.
  async function openQuick() {
    unlockSound();
    const choice = await actionSheet({
      title: 'Start or log',
      actions: [
        { id: 'empty', label: 'Empty workout', icon: 'plus' },
        { id: 'cardio', label: 'Log cardio', icon: 'activity' },
      ],
    });
    if (choice === 'empty') startEmpty();
    if (choice === 'cardio') logCardioNow();
  }

  const header = trainHeader(iconButton({
    icon: 'plus', label: 'Empty workout or log cardio', variant: 'filled', onClick: openQuick, focusKey: 'quick-start',
  }));

  // With a session running, Resume is the main action and every Start is
  // Secondary; otherwise each row's first (next) card gets a Strong Start
  // (DESIGN §8 Train).
  const content = h('div', { class: 'today' },
    active && banner(active, now),
    exercises && lastCard(sessions, exercises, now),
    rows.length === 0
      ? emptyState({
        title: 'No active routines',
        line: 'Turn one on in Plan, or start an empty workout.',
        action: { label: 'Open Plan', href: '#/plan', focusKey: 'open-plan' },
      })
      : rows.map((row) => routineRow(row, {
        now, running: Boolean(active), onStart: start, onMenu: openMenu, cardioOf,
      })));
  if (active) startElapsedTicker();
  return { header, content };
}

// The last finished strength workout's muscles, at the top (after the
// banner), so yesterday's push day says to pull today. Nothing until one
// is logged. It needs the library; app.js re-renders once that lands.
function lastCard(sessions, exercises, now) {
  const last = lastWorkout(sessions, (id) => exercises.get(id));
  return last && lastWorkoutCard(last, {
    name: last.session.name || EMPTY_WORKOUT_NAME,
    day: dayLabel(last.session.startedAt, now),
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
function routineRow({ routine, workouts }, { now, running, onStart, onMenu, cardioOf }) {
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
      variant: !running && i === 0 ? 'strong' : 'secondary',
      cardio: cardioOf(routine, w.workout),
      onStart,
      onMenu,
    })),
    {
      label: routine.name,
      back: `Earlier workouts in ${routine.name}`,
      forward: `Later workouts in ${routine.name}`,
      focusKey: `rail-${routine.id}`,
    },
  );
  return h('section', { class: 'today-routine' }, sectionLabel(routine.name, nav), row);
}

// Name (+ "Next" on the first card) and ⋯, then "6 exercises · last
// Sep 26" (or "Run · 30:00 · 5 km · last Sep 26" for a cardio-only
// workout), then Start.
function workoutCard(routine, { workout, last }, { now, next, canSkip, variant, cardio, onStart, onMenu }) {
  const lastText = last && `last ${dayLabel(last.startedAt, now).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())}`;
  const more = iconButton({
    icon: 'ellipsis', label: `More for ${workout.name}`, size: 'sm',
    onClick: () => onMenu(routine.id, workout, { next, canSkip }),
    focusKey: `more-${workout.id}`,
  });
  more.classList.add('today-card__more');
  return card({},
    h('div', { class: 'today-card__head' },
      h('h3', { class: 'today-card__name' }, workout.name),
      next && tag({ text: 'Next', small: true }),
      more),
    cardio
      ? cardioSub(cardio, lastText)
      : h('p', { class: 'today-card__sub' },
        [countLabel(workout.slots.length, 'exercise'), lastText].filter(Boolean).join(' · ')),
    button({
      label: 'Start', variant, block: true,
      ariaLabel: `Start ${workout.name}`,
      onClick: () => onStart(routine.id, workout.id),
      focusKey: `start-${workout.id}`,
    }));
}

// "Run · 30:00 · 5 km · last Sep 26": the time and distance are values
// (mono, unit in Geist; DESIGN §4.3). Only the exercise name truncates;
// numbers never do (§4.4).
function cardioSub({ exercise, seconds, distance, distanceUnit }, lastText) {
  const part = (...children) => h('span', { class: 'today-card__part' }, ' · ', ...children);
  return h('p', { class: 'today-card__sub today-card__sub--cardio' },
    h('span', { class: 'today-card__exercise' }, exercise.name),
    seconds !== null && part(h('span', { class: 'num' }, formatTime(seconds))),
    distance !== null && part(h('span', { class: 'num' }, formatDistance(distance)), h('span', { class: 'unit' }, distanceUnit)),
    lastText && part(lastText));
}
