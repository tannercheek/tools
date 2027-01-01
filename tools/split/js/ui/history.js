// Split — the History tab, #/history and #/history/<sessionId> (SPEC §3
// History, DESIGN §8 History): the training calendar, finished sessions
// grouped by month, and a session's detail with its date and duration
// (phase 11) and set rows, which can be edited or deleted, Save as workout
// (phase 15) and Delete session. Grouping, stats and what deleting
// a set leaves are in js/history.js, and the calendar's days and counts in
// js/calendar.js; this file draws, wires and saves through the store.
// Edits save straight away (store.saveSession); targets read the log, so
// the next session's targets follow (SPEC §1.3).
// The months list comes in pages of HISTORY_PAGE sessions (phase 12); every
// kept month is still loaded, only the list is cut (history.historyPage).

import { sessionType, trainingCalendar } from '../calendar.js';
import { exerciseIndex } from '../library.js';
import {
  historyMonths, historyPage, monthLabel, sessionDate, sessionStats, deleteLoggedSet, retimeSession,
} from '../history.js';
import { editSet, entryEffortScale, setSetParts } from '../session.js';
import { makeIds } from '../model.js';
import { setWord } from '../set-types.js';
import { localDate, oldestKeptDate } from '../retention.js';
import { formatTime } from '../units.js';
import {
  h, list, listRow, sectionLabel, emptyState, screenHeader, button, actionSheet, confirmSheet,
} from './components.js';
import { calendarSection } from './calendar.js';
import { exerciseCards } from './session-cards.js';
import { builtInNow } from './library-sheet.js';
import { valueSheet } from './value-sheet.js';
import { canSaveAsWorkout, saveAsWorkout } from './save-workout.js';
import { dateSheet, durationSheet } from './session-time-sheets.js';
import { EMPTY_WORKOUT_NAME } from './today.js';

const nowIso = () => new Date().toISOString();
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

// Sessions per page of the months list (SPEC §3 History, phase 12).
export const HISTORY_PAGE = 20;

// How many sessions the list shows. It lasts until a reload, so Back from
// a session finds the same list (DESIGN §8 History [12]).
let shown = HISTORY_PAGE;
// Loads the next page once "Show older" comes within a screen of view.
// Each render draws a new button, so the old observer goes with it.
let nearEnd = null;
// Where the list was when a session was opened: { scrollY, ids }, ids being
// that session, the one below it and the one above. The next list render
// hands it back once, so Back lands where it left, with focus on the first
// of those rows still listed: after a delete, the next row down, or the one
// above when it was the oldest.
let returnTo = null;
// Where the detail's Save as workout saved to: { sessionId, to }. Its
// button stays "Saved to …" until the screen is left (DESIGN §8 History
// [15]); the next route change clears it.
let savedFrom = null;

// { header, content } for #/history, or a session's detail; { redirect }
// for a session that isn't there (deleted, or a stale link). The list also
// gives scrollY and focus when it's coming back from a session (app.js
// scrolls there and focuses that row).
//   rerender: draws the screen again after "Show older"
export function historyView(route, store, { rerender = () => {} } = {}) {
  const [sessionId, extra] = route.params;
  if (extra !== undefined) return { redirect: '#/history' };
  if (sessionId === undefined) return monthsList(store, rerender);
  if (!store) return { header: screenHeader({ title: 'Session', back: '#/history' }), content: null };
  const session = store.session(sessionId);
  if (!session) return { redirect: '#/history' };
  return sessionDetail(session, store);
}

// ── Calendar and months ─────────────────────────────────────────────

// The training calendar, then a section per month ("November 2026" · 9),
// each a grouped list of its sessions: name, "Fri, Nov 20 · 15 sets", the
// duration. Only the newest `shown` sessions are listed, then "Show older"
// while more remain; a month cut short keeps its full count. The calendar
// always covers its 17 weeks. With no sessions, only the empty state.
function monthsList(store, rerender) {
  const header = screenHeader({ title: 'History' });
  nearEnd?.disconnect();
  nearEnd = null;
  if (!store) return { header, content: null };
  const sessions = store.sessions();
  const months = historyMonths(sessions);
  if (months.length === 0) {
    // The last session was deleted: nothing to go back to.
    returnTo = null;
    return { header, content: emptyState({ title: 'No sessions yet', line: 'Finished workouts show up here.' }) };
  }

  // The calendar needs the library to tell cardio from strength. The months
  // wait for it too, so they don't jump down when it lands; app.js
  // re-renders then.
  const builtIn = builtInNow();
  if (!builtIn) return { header, content: null };
  const known = exerciseIndex(builtIn, store.state.config.customExercises);
  const now = nowIso();
  const today = localDate(now);
  const find = (id) => known.get(id);
  const calendar = trainingCalendar(sessions, today, find);

  const all = months.flatMap((m) => m.sessions);
  const page = historyPage(months, shown);
  const lists = page.months.map(({ month, total, sessions }) => {
    const label = monthLabel(month);
    return h('section', { class: 'section' },
      sectionLabel(label, String(total)),
      list(sessions.map((s) => {
        const stats = sessionStats(s);
        const row = listRow({
          icon: sessionType(s, find) === 'cardio' ? 'activity' : 'dumbbell',
          title: s.name || EMPTY_WORKOUT_NAME,
          sub: `${sessionDate(s.startedAt, now)} · ${plural(stats.sets, 'set')}`,
          trailing: formatTime(stats.seconds),
          href: `#/history/${encodeURIComponent(s.id)}`,
          focusKey: `session-${s.id}`,
        });
        // A tap or Enter both click the link, before the route changes.
        row.addEventListener('click', () => {
          const i = all.indexOf(s);
          returnTo = { scrollY: window.scrollY, ids: [s.id, all[i + 1]?.id, all[i - 1]?.id] };
        });
        return row;
      }), { label }));
  });
  const older = page.more && showOlder(all[shown], rerender);
  let back = {};
  if (returnTo) {
    // Deleting one pulls the next older session onto the page, so the row
    // below is listed unless the deleted one was the oldest.
    const listed = new Set(page.months.flatMap((m) => m.sessions.map((s) => s.id)));
    const id = returnTo.ids.find((x) => x !== undefined && listed.has(x));
    back = { scrollY: returnTo.scrollY, focus: id && `session-${id}` };
    returnTo = null;
  }
  return { header, content: [calendarSection(calendar, today), ...lists, older], ...back };
}

// The centred Quiet "Show older" after the last month (DESIGN §8 History
// [12]). A tap or Enter shows the next page and moves focus to its first
// row, since the button may go. Scrolling near it does the same without
// moving focus, so the list just keeps going.
// `next` is the first session of the next page.
function showOlder(next, rerender) {
  const more = () => { shown += HISTORY_PAGE; rerender(); };
  const btn = button({
    label: 'Show older',
    variant: 'quiet',
    focusKey: 'show-older',
    onClick: () => {
      more();
      if (next) document.querySelector(`[data-focus-key="${CSS.escape(`session-${next.id}`)}"]`)?.focus();
    },
  });
  if ('IntersectionObserver' in window) {
    // A one-screen margin below the viewport (DESIGN: "within a screen's
    // height of view").
    nearEnd = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      nearEnd?.disconnect();
      more();
    }, { rootMargin: '0px 0px 100% 0px' });
    nearEnd.observe(btn);
  }
  return h('div', { class: 'history-more' }, btn);
}

// ── Session detail ──────────────────────────────────────────────────

function sessionDetail(session, store, ids = makeIds()) {
  const header = screenHeader({
    title: session.name || EMPTY_WORKOUT_NAME,
    kicker: sessionDate(session.startedAt, nowIso()),
    back: '#/history',
  });

  // Names and kinds come from the library; app.js re-renders when it lands.
  const builtIn = builtInNow();
  if (!builtIn) return { header, content: null };
  const known = exerciseIndex(builtIn, store.state.config.customExercises);
  const exerciseOf = (id) => known.get(id) ?? { id, name: id, kind: 'weighted' };
  const settings = () => store.state.config.settings;

  // Apply a pure change to the session as saved now. A change to a set or
  // session removed meanwhile (an open sheet) is dropped.
  function update(fn) {
    const current = store.session(session.id);
    if (!current) return;
    let next;
    try { next = fn(current); } catch { return; }
    if (next === current) return;
    // A new month moves the session between month docs, which is async.
    Promise.resolve(store.saveSession(next)).catch((e) => console.error(e));
  }

  const find = (entryId, setId) => {
    const entry = store.session(session.id)?.entries.find((e) => e.id === entryId);
    return { entry, set: entry?.sets.find((s) => s.id === setId) };
  };
  // "Set 3 · Overhead press", or "Drop set 4 · Overhead press" (DESIGN §7.3 [12]).
  const setLabel = (entry, set) => `${setWord(set)} ${entry.sets.indexOf(set) + 1} · ${exerciseOf(entry.exerciseId).name}`;

  async function editValues(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    const exercise = exerciseOf(entry.exerciseId);
    const result = await valueSheet({
      title: setLabel(entry, set),
      kind: exercise.kind,
      set,
      units: settings().units,
      effort: entryEffortScale(settings().effort, exercise.kind, entry),
      cardioShow: exercise.cardioShow,
      noWeight: entry.noWeight === true,
      // Every set here is done, so there are no later sets to carry to.
      hasLater: false,
      // A drop set's or myo-reps' parts can be edited here too (phase 9).
      ids: makeIds(),
    });
    if (!result || (Object.keys(result.changes).length === 0 && !result.parts)) return;
    // Values first, then the sheet's parts, which already follow its main
    // weight (so the drops aren't moved twice).
    update((s) => {
      const next = editSet(s, entryId, setId, result.changes);
      return result.parts ? setSetParts(next, entryId, setId, result.parts) : next;
    });
  }

  async function deleteSet(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    const name = exerciseOf(entry.exerciseId).name;
    const last = entry.sets.filter((s) => s.done).length === 1;
    const ok = await confirmSheet({
      title: `Delete set ${entry.sets.indexOf(set) + 1} of ${name}?`,
      // The last set leaves the exercise skipped (history.deleteLoggedSet).
      line: last ? `${name} will show as skipped.` : null,
      confirm: 'Delete',
    });
    if (ok) update((s) => deleteLoggedSet(s, entryId, setId));
  }

  async function setOptions(entryId, setId) {
    const { entry, set } = find(entryId, setId);
    if (!set) return;
    const choice = await actionSheet({
      title: setLabel(entry, set),
      actions: [
        { id: 'edit', label: 'Edit', icon: 'pencil' },
        { id: 'delete', label: 'Delete set', icon: 'trash-2', danger: true },
      ],
    });
    if (choice === 'edit') editValues(entryId, setId);
    else if (choice === 'delete') deleteSet(entryId, setId);
  }

  // The session's day: its start keeps its clock time (history.retimeSession).
  // The earliest day is the oldest one Keep history keeps.
  async function editDate() {
    const current = store.session(session.id);
    if (!current) return;
    const today = localDate(nowIso());
    const earliest = oldestKeptDate(settings().keepHistory, today);
    const date = await dateSheet({ value: localDate(current.startedAt), today, min: earliest });
    if (date) update((s) => retimeSession(s, { date, earliest }, nowIso()));
  }

  // The session's length: the finish moves, the start stays (unless it would
  // end after now).
  async function editDuration() {
    const current = store.session(session.id);
    if (!current) return;
    const seconds = await durationSheet({ seconds: sessionStats(current).seconds });
    if (seconds) update((s) => retimeSession(s, { seconds }, nowIso()));
  }

  async function deleteSession() {
    const current = store.session(session.id);
    if (!current) return;
    const { sets } = sessionStats(current);
    const ok = await confirmSheet({
      title: 'Delete this session?',
      line: sets === 0 ? 'It has no logged sets.' : `${plural(sets, 'logged set')} will be lost.`,
      confirm: 'Delete',
    });
    if (!ok || !store.session(session.id)) return;
    store.deleteSession(session.id);
    location.hash = '#/history';
  }

  // Save as workout (phase 15): only exercises the library knows are saved.
  const saved = savedFrom?.sessionId === session.id ? savedFrom.to : null;
  const knownOf = (id) => known.get(id);
  const saveButton = canSaveAsWorkout(session, knownOf) && button({
    label: saved ? `Saved to ${saved}` : 'Save as workout',
    variant: 'secondary',
    size: 'sm',
    icon: 'copy-plus',
    disabled: saved !== null,
    focusKey: 'save-as-workout',
    onClick: () => saveAsWorkout({
      session: store.session(session.id) ?? session, store, ids, exerciseOf: knownOf,
      onSaved: (to) => {
        savedFrom = { sessionId: session.id, to };
        window.addEventListener('hashchange', () => { savedFrom = null; }, { once: true });
      },
    }),
  });

  const stats = sessionStats(session);
  const cards = exerciseCards(session, {
    exerciseOf,
    units: settings().units,
    effort: settings().effort,
    current: null,
    currentEffort: null,
    expanded: new Set(),
    fresh: new Set(),
    logged: true,
    on: {
      value: (entry, set) => editValues(entry.id, set.id),
      box: (entry, set) => setOptions(entry.id, set.id),
    },
  });

  const content = h('div', { class: 'history-detail' },
    // Date and Duration open their sheets (phase 11); Sets is only shown.
    list([
      listRow({
        title: 'Date',
        trailing: h('span', { class: 'row__trail' }, sessionDate(session.startedAt, nowIso())),
        onClick: editDate,
        chevron: true,
        focusKey: 'session-date',
      }),
      listRow({
        title: 'Duration', trailing: formatTime(stats.seconds), onClick: editDuration, chevron: true,
        focusKey: 'session-duration',
      }),
      listRow({ title: 'Sets', trailing: String(stats.sets) }),
    ], { label: 'Session' }),
    cards.length > 0 && h('div', { class: 'stack' }, cards),
    saveButton && h('div', { class: 'history-detail__actions' }, saveButton),
    h('div', { class: 'history-detail__actions' },
      button({ label: 'Delete session', variant: 'danger', size: 'sm', onClick: deleteSession, focusKey: 'delete-session' })));
  return { header, content, screenClass: 'screen--history-detail' };
}
