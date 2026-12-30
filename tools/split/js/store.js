// Split — storage: persist.js with a localStorage fallback (SPEC §9).
//
// Docs:
//   split               { schema, settings, routines, customExercises, logMonths }
//   split-active        { session: Session | null }
//   split-log-YYYY-MM   { sessions: { [id]: Session } }
//
// persist.js is imported dynamically so a failed load (blocked, offline) can
// be caught. Then every doc lives in localStorage under the key persist.js
// itself uses (`toolState:<doc id>`), so nothing is lost when sync comes back.
//
// A deleted session is written as `[id]: null` in its month's map, not left
// out. persist.js saves with Firestore's merge, which never removes a key
// from a nested map, so a session that was only left out would come back on
// the next synced load. Readers drop the nulls.
//
// The helpers above the store are pure and tested; the store is the only
// part that touches storage and the clock.

import { emptyConfig, withCurrentAccent } from './model.js';
import { monthOf } from './session.js';
import { THEME_CACHE_KEY, themeCache } from './theme.js';
import { monthsToPrune, localDate } from './retention.js';

export const CONFIG_DOC = 'split';
export const ACTIVE_DOC = 'split-active';
export const CONFIG_KEYS = Object.freeze(['schema', 'settings', 'routines', 'customExercises', 'logMonths']);
// Config keys the app saves itself; schema and logMonths are the store's.
export const SAVABLE_CONFIG_KEYS = Object.freeze(['settings', 'routines', 'customExercises']);
const ACTIVE_KEY = 'session';
const MONTH_KEY = 'sessions';

const PERSIST_URL = new URL('../../../shared/persist.js', import.meta.url).href;

export const monthDocId = (month) => `split-log-${month}`;

// ── logMonths ───────────────────────────────────────────────────────

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// Add a month, kept sorted oldest first. Returns the same array when the
// month is already there, so the caller can skip the write.
export function addMonth(logMonths, month) {
  if (!MONTH.test(month)) throw new Error(`Not a month: "${month}"`);
  if (logMonths.includes(month)) return logMonths;
  return [...logMonths, month].sort();
}

// Remove a month. Returns the same array when it wasn't there.
export function removeMonth(logMonths, month) {
  return logMonths.includes(month) ? logMonths.filter((m) => m !== month) : logMonths;
}

// ── Month docs ──────────────────────────────────────────────────────

// The sessions a month doc holds, without deleted (null) ones.
export function liveSessions(raw) {
  const out = {};
  for (const [id, session] of Object.entries(raw ?? {})) {
    if (session) out[id] = session;
  }
  return out;
}

// What to write so a month doc holds exactly `sessions`: every id the doc
// holds now (`raw`) that isn't in `sessions` is written as null, since
// persist.js merges and an id only left out would come back.
export function replacedSessions(raw, sessions = {}) {
  const out = {};
  for (const id of Object.keys(raw ?? {})) {
    if (!Object.hasOwn(sessions, id)) out[id] = null;
  }
  return { ...out, ...sessions };
}

// The month (`YYYY-MM`) holding a session, from { [month]: sessions }, or null.
export function monthHolding(months, sessionId) {
  for (const [month, sessions] of Object.entries(months)) {
    if (Object.hasOwn(sessions, sessionId)) return month;
  }
  return null;
}

// A saved session whose start now falls in another month (History's
// Date, SPEC §3): where it goes and what's left.
//   { from, to, months, logMonths }
// months: { [month]: sessions } with it out of `from` (dropped when that
// leaves the month empty) and in `to`; toSessions: what `to` holds before
// (the store passes the doc's when the month isn't loaded); logMonths: `to`
// added, `from` removed if it emptied. The same month gives from === to.
export function movedSession(months, logMonths, session, toSessions = months[monthOf(session)] ?? {}) {
  const from = monthHolding(months, session.id);
  if (!from) throw new Error(`No finished session "${session.id}"`);
  const to = monthOf(session);
  const next = { ...months, [to]: { ...(from === to ? months[to] : toSessions), [session.id]: session } };
  let nextLog = addMonth(logMonths, to);
  if (from !== to) {
    const { [session.id]: _gone, ...rest } = months[from];
    if (Object.keys(rest).length === 0) {
      delete next[from];
      nextLog = removeMonth(nextLog, from);
    } else {
      next[from] = rest;
    }
  }
  return { from, to, months: next, logMonths: nextLog };
}

// Every loaded session, newest first.
export function sessionList(months) {
  return Object.values(months)
    .flatMap((sessions) => Object.values(sessions))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

// ── Sync status ─────────────────────────────────────────────────────

// The states of the sync indicator (DESIGN §7.19).
export const STATUS_LABELS = Object.freeze({
  synced: 'Synced',
  syncing: 'Syncing',
  local: 'This device only',
  error: 'Not synced',
});

// The sync row's trailing time: "just now", "2 min ago", "3 h ago",
// "4 d ago". from and now are ISO timestamps; null when never synced.
export function agoLabel(from, now) {
  if (!from) return null;
  const minutes = Math.floor((Date.parse(now) - Date.parse(from)) / 60000);
  if (!(minutes >= 1)) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / (60 * 24))} d ago`;
}

// One status from every open doc's. A doc reports persist.js's 'synced',
// 'saved-locally' (a write in flight) or 'offline' (its last load or write
// failed), or 'local' when it lives only in localStorage.
export function overallStatus(docStatuses) {
  const all = [...docStatuses];
  if (all.length === 0 || all.every((s) => s === 'local')) return 'local';
  if (all.includes('saved-locally')) return 'syncing';
  if (all.includes('offline')) return 'error';
  if (all.includes('local')) return 'local';
  return 'synced';
}

// ── Theme copy ──────────────────────────────────────────────────────

// Keep the localStorage copy of theme + accent that index.html's pre-paint
// script reads (DESIGN §2.1). A storage failure only costs a flash of the
// default theme on the next load.
export function saveThemeCache(storage, settings) {
  try { storage?.setItem(THEME_CACHE_KEY, JSON.stringify(themeCache(settings))); } catch { /* ignore */ }
}

// ── Backends ────────────────────────────────────────────────────────
// A backend opens docs: open(id) → { get(key), set(key, value), onStatus(fn) },
// the same shape as persist.js's syncedState.

// Docs in localStorage, keyed like persist.js's local copies. If storage
// itself fails (private mode, quota), the doc still works in memory.
export function localBackend(storage = globalThis.localStorage) {
  return {
    kind: 'local',
    async open(docId) {
      const key = `toolState:${docId}`;
      let data = {};
      try { data = JSON.parse(storage.getItem(key)) || {}; } catch { /* start empty */ }
      return {
        get: (k) => data[k],
        set(k, value) {
          data = { ...data, [k]: value };
          try { storage.setItem(key, JSON.stringify(data)); } catch { /* memory only */ }
        },
        onStatus(fn) { fn('local'); return () => {}; },
      };
    },
  };
}

// persist.js when it loads, else localStorage.
export async function openBackend({ persistUrl = PERSIST_URL, storage = globalThis.localStorage } = {}) {
  const local = localBackend(storage);
  try {
    const { syncedState } = await import(persistUrl);
    if (typeof syncedState !== 'function') throw new Error('persist.js has no syncedState');
    return {
      kind: 'persist',
      async open(docId) {
        try { return await syncedState(docId); } catch { return local.open(docId); }
      },
    };
  } catch {
    return local;
  }
}

// ── Store ───────────────────────────────────────────────────────────

// Loads `split`, `split-active` and every month in logMonths, then prunes
// the months Keep history no longer keeps, silently (SPEC §9).
//   backend: from openBackend() (the default) or a test double
//   now:     () → ISO timestamp, for the "synced … ago" time and the
//            local date pruning counts from
//   themeStorage: where the pre-paint theme copy goes (localStorage)
export async function loadStore({
  backend, now = () => new Date().toISOString(), themeStorage = globalThis.localStorage,
} = {}) {
  backend ??= await openBackend();

  const docs = new Map();         // doc id → Promise<doc>
  const docStatus = new Map();    // doc id → that doc's status
  const statusListeners = new Set();
  const changeListeners = new Set();
  let status = 'local';
  let syncedAt = null;

  function updateStatus() {
    const next = overallStatus(docStatus.values());
    if (next === 'synced' && status !== 'synced') syncedAt = now();
    const changed = next !== status;
    status = next;
    if (changed) statusListeners.forEach((fn) => fn(status));
  }

  function open(docId) {
    if (!docs.has(docId)) {
      docs.set(docId, backend.open(docId).then((doc) => {
        doc.onStatus((s) => { docStatus.set(docId, s); updateStatus(); });
        return doc;
      }));
    }
    return docs.get(docId);
  }

  const [configDoc, activeDoc] = await Promise.all([open(CONFIG_DOC), open(ACTIVE_DOC)]);
  const config = readConfig(configDoc);
  const monthDocs = new Map();    // month → doc, for months in logMonths
  const months = {};
  await Promise.all(config.logMonths.map(async (month) => {
    const doc = await open(monthDocId(month));
    monthDocs.set(month, doc);
    months[month] = liveSessions(doc.get(MONTH_KEY));
  }));

  let state = { config, active: activeDoc.get(ACTIVE_KEY) ?? null, months };
  // Settings may have changed on another device since the copy was made.
  saveThemeCache(themeStorage, config.settings);

  function commit(next, { silent = false } = {}) {
    state = next;
    if (!silent) changeListeners.forEach((fn) => fn(state));
  }

  // Every config write also stamps the schema, once, if the doc lacks it.
  function setConfig(key, value) {
    if (configDoc.get('schema') === undefined) configDoc.set('schema', state.config.schema);
    configDoc.set(key, value);
  }

  // Returns the config with the new list (or the same config if unchanged).
  function setLogMonths(logMonths) {
    if (logMonths === state.config.logMonths) return state.config;
    setConfig('logMonths', logMonths);
    return { ...state.config, logMonths };
  }

  function saveActive(session) {
    if (session?.finishedAt) throw new Error('A finished session goes through finish()');
    activeDoc.set(ACTIVE_KEY, session ?? null);
    commit({ ...state, active: session ?? null });
  }

  // Move a finished session to the month its start now falls in. In order,
  // so an interrupted move never loses it (at worst it's in both docs):
  //   1. logMonths lists the new month
  //   2. the new month's doc holds it
  //   3. the old month's doc has it as null
  //   4. an old month left empty leaves logMonths
  async function moveSession(session) {
    const to = monthOf(session);
    const toDoc = monthDocs.get(to) ?? await open(monthDocId(to));
    const current = state.months[to] ?? liveSessions(toDoc.get(MONTH_KEY));
    const moved = movedSession(state.months, state.config.logMonths, session, current);
    const { from } = moved;

    setLogMonths(addMonth(state.config.logMonths, to));
    monthDocs.set(to, toDoc);
    toDoc.set(MONTH_KEY, moved.months[to]);
    monthDocs.get(from).set(MONTH_KEY, { ...(moved.months[from] ?? {}), [session.id]: null });
    if (!moved.months[from]) monthDocs.delete(from);
    const config = setLogMonths(moved.logMonths);
    commit({ ...state, config, months: moved.months });
  }

  // Delete whole months (Keep history): each month doc gets `sessions: {}`
  // first, then the months leave logMonths and app state, so an
  // interrupted prune never leaves a full doc that logMonths doesn't list.
  // The session in progress is never read or written.
  //   months: 'YYYY-MM' months; any not listed are ignored
  //   silent: don't notify onChange listeners (the startup prune)
  async function prune(months, { silent = false } = {}) {
    const gone = months.filter((m) => state.config.logMonths.includes(m));
    if (gone.length === 0) return;
    const docsGone = await Promise.all(gone.map((m) => monthDocs.get(m) ?? open(monthDocId(m))));
    docsGone.forEach((doc) => doc.set(MONTH_KEY, {}));
    const config = setLogMonths(state.config.logMonths.filter((m) => !gone.includes(m)));
    const kept = { ...state.months };
    for (const m of gone) {
      delete kept[m];
      monthDocs.delete(m);
    }
    commit({ ...state, config, months: kept }, { silent });
  }

  const store = {
    get state() { return state; },
    get status() { return status; },
    get statusLabel() { return STATUS_LABELS[status]; },
    get syncedAt() { return syncedAt; },
    get backend() { return backend.kind; },

    // Every finished session, newest first.
    sessions: () => sessionList(state.months),

    // One finished session by id, or null.
    session(sessionId) {
      const month = monthHolding(state.months, sessionId);
      return month ? state.months[month][sessionId] : null;
    },

    // Save settings, routines and/or customExercises: each key passed is
    // written whole.
    //   silent: don't notify onChange listeners, for a change the screen
    //           already shows (a text field saved as it loses focus). A
    //           re-render then would replace the control just tapped.
    saveConfig(changes, { silent = false } = {}) {
      for (const key of Object.keys(changes)) {
        if (!SAVABLE_CONFIG_KEYS.includes(key)) throw new Error(`Can't save "${key}" with saveConfig`);
      }
      for (const [key, value] of Object.entries(changes)) setConfig(key, value);
      if (changes.settings) saveThemeCache(themeStorage, changes.settings);
      commit({ ...state, config: { ...state.config, ...changes } }, { silent });
    },

    // The session in progress, or null. Call on every change.
    saveActive,

    // Store a session already finished by session.finishSession(): into its
    // month doc, listed in logMonths, and no longer in progress. logMonths is
    // written first, so an interrupted finish never leaves a month doc that
    // logMonths doesn't list.
    async finish(session) {
      if (!session?.finishedAt) throw new Error('finish() needs a finished session');
      const month = monthOf(session);
      const doc = monthDocs.get(month) ?? await open(monthDocId(month));
      const sessions = { ...(state.months[month] ?? liveSessions(doc.get(MONTH_KEY))), [session.id]: session };

      const config = setLogMonths(addMonth(state.config.logMonths, month));
      monthDocs.set(month, doc);
      doc.set(MONTH_KEY, sessions);
      const endsActive = state.active?.id === session.id;
      if (endsActive) activeDoc.set(ACTIVE_KEY, null);
      commit({
        ...state,
        config,
        active: endsActive ? null : state.active,
        months: { ...state.months, [month]: sessions },
      });
    },

    // Save an edit to a finished session (History): it replaces the one with
    // the same id in the month doc that holds it. logMonths doesn't change.
    // A session whose start is now in another month moves there instead
    // (moveSession); that returns a promise.
    saveSession(session) {
      if (!session?.finishedAt) throw new Error('saveSession() needs a finished session');
      const month = monthHolding(state.months, session.id);
      if (!month) throw new Error(`No finished session "${session.id}"`);
      if (monthOf(session) !== month) return moveSession(session);
      const sessions = { ...state.months[month], [session.id]: session };
      monthDocs.get(month).set(MONTH_KEY, sessions);
      commit({ ...state, months: { ...state.months, [month]: sessions } });
      return undefined;
    },

    // Delete a finished session. Its month doc is written first; a month
    // left empty then leaves logMonths.
    deleteSession(sessionId) {
      const month = monthHolding(state.months, sessionId);
      if (!month) throw new Error(`No finished session "${sessionId}"`);
      const { [sessionId]: _gone, ...rest } = state.months[month];

      monthDocs.get(month).set(MONTH_KEY, { ...rest, [sessionId]: null });
      const months = { ...state.months, [month]: rest };
      let config = state.config;
      if (Object.keys(rest).length === 0) {
        delete months[month];
        monthDocs.delete(month);
        config = setLogMonths(removeMonth(state.config.logMonths, month));
      }
      commit({ ...state, config, months });
    },

    // Replace the config and every log month with an import (io.importPlan:
    // { config, months }). The session in progress isn't touched. Order:
    //   1. each imported month's doc holds exactly its imported sessions
    //   2. the config doc, logMonths now listing those months
    //   3. months no longer listed have every session nulled
    // An interrupted import can leave old and new data mixed, but never a
    // listed month missing its sessions; importing again finishes it.
    async replaceAll({ config: next, months: nextMonths }) {
      const listed = Object.keys(nextMonths);
      const dropped = state.config.logMonths.filter((m) => !Object.hasOwn(nextMonths, m));
      const opened = new Map();
      await Promise.all([...listed, ...dropped].map(async (month) => {
        opened.set(month, monthDocs.get(month) ?? await open(monthDocId(month)));
      }));

      for (const month of listed) {
        const doc = opened.get(month);
        doc.set(MONTH_KEY, replacedSessions(doc.get(MONTH_KEY), nextMonths[month]));
      }
      configDoc.set('schema', next.schema);
      for (const key of SAVABLE_CONFIG_KEYS) configDoc.set(key, next[key]);
      configDoc.set('logMonths', next.logMonths);
      saveThemeCache(themeStorage, next.settings);
      for (const month of dropped) {
        const doc = opened.get(month);
        doc.set(MONTH_KEY, replacedSessions(doc.get(MONTH_KEY), {}));
      }

      monthDocs.clear();
      for (const month of listed) monthDocs.set(month, opened.get(month));
      commit({ ...state, config: next, months: nextMonths });
    },

    // fn(status) now and on every change. Returns an unsubscribe function.
    onStatus(fn) {
      statusListeners.add(fn);
      fn(status);
      return () => statusListeners.delete(fn);
    },

    // Delete whole months of history (Keep history); see prune() above.
    prune,

    // fn(state) after every save. Returns an unsubscribe function.
    onChange(fn) {
      changeListeners.add(fn);
      return () => changeListeners.delete(fn);
    },
  };

  const { logMonths, settings } = state.config;
  await prune(monthsToPrune(logMonths, settings.keepHistory, localDate(now())), { silent: true });
  return store;
}

// The config doc with defaults for anything missing (a first run, or a
// setting added since it was saved).
function readConfig(doc) {
  const base = emptyConfig();
  return {
    schema: doc.get('schema') ?? base.schema,
    settings: { ...base.settings, ...withCurrentAccent(doc.get('settings')) },
    routines: doc.get('routines') ?? base.routines,
    customExercises: doc.get('customExercises') ?? base.customExercises,
    logMonths: doc.get('logMonths') ?? base.logMonths,
  };
}
