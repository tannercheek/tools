import { test } from 'node:test';
import assert from 'node:assert/strict';

import { emptyConfig } from '../js/model.js';
import {
  CONFIG_DOC, ACTIVE_DOC, monthDocId, addMonth, removeMonth, liveSessions,
  monthHolding, sessionList, overallStatus, STATUS_LABELS,
  localBackend, openBackend, loadStore, saveThemeCache, replacedSessions, agoLabel, movedSession,
} from '../js/store.js';
import { buildExport, importPlan, parseImport } from '../js/io.js';
import { setWorkoutEmoji } from '../js/plan.js';

// Local-time timestamps, so month buckets don't shift with the machine's timezone.
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString();
const NOW = () => at(2026, 11, 22, 18);

// A finished session, small but in the SPEC §9 shape.
function session(id, startedAt, extra = {}) {
  return {
    id, routineId: 'r1', workoutId: 'w1', name: 'Upper A',
    startedAt, finishedAt: startedAt, entries: [], ...extra,
  };
}

// A Storage stand-in: what localStorage would hold.
function fakeStorage() {
  const items = new Map();
  return {
    items,
    getItem: (k) => (items.has(k) ? items.get(k) : null),
    setItem: (k, v) => items.set(k, String(v)),
  };
}

// persist.js as it really behaves: set() merges into the remote copy the way
// Firestore's `merge: true` does (nested maps merge key by key, nothing is
// removed), and a load lays the remote copy over the local one. Writes are
// logged in order; statuses can be pushed per doc.
function fakePersist() {
  const remote = new Map();
  const writes = [];
  const docs = new Map();
  const merge = (old, value) => {
    if (!isMap(old) || !isMap(value) || Object.keys(value).length === 0) return value;
    const out = { ...old };
    for (const [k, v] of Object.entries(value)) out[k] = merge(old[k], v);
    return out;
  };
  return {
    remote, writes,
    backend: {
      kind: 'persist',
      async open(docId) {
        const data = structuredClone(remote.get(docId) ?? {});
        const listeners = new Set();
        let status = 'synced';
        const doc = {
          get: (k) => data[k],
          set(k, value) {
            data[k] = value;
            writes.push(`${docId}.${k}`);
            remote.set(docId, { ...remote.get(docId), [k]: merge(remote.get(docId)?.[k], structuredClone(value)) });
          },
          onStatus(fn) { listeners.add(fn); fn(status); return () => listeners.delete(fn); },
          emit(s) { status = s; listeners.forEach((fn) => fn(s)); },
        };
        docs.set(docId, doc);
        return doc;
      },
    },
    emit: (docId, s) => docs.get(docId).emit(s),
  };
}
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ── logMonths ───────────────────────────────────────────────────────

test('monthDocId: split-log-YYYY-MM', () => {
  assert.equal(monthDocId('2026-11'), 'split-log-2026-11');
});

test('addMonth: adds a month, kept sorted oldest first', () => {
  assert.deepEqual(addMonth([], '2026-11'), ['2026-11']);
  assert.deepEqual(addMonth(['2026-09', '2026-11'], '2026-10'), ['2026-09', '2026-10', '2026-11']);
  assert.deepEqual(addMonth(['2026-01'], '2025-12'), ['2025-12', '2026-01']);
});

test('addMonth: a month already listed returns the same array', () => {
  const months = ['2026-10', '2026-11'];
  assert.equal(addMonth(months, '2026-11'), months);
});

test('addMonth: rejects anything that is not YYYY-MM', () => {
  for (const bad of ['2026-1', '2026-13', '2026-00', '26-11', '2026-11-01', '', undefined]) {
    assert.throws(() => addMonth([], bad), /Not a month/);
  }
});

test('removeMonth: removes a month; a missing one returns the same array', () => {
  assert.deepEqual(removeMonth(['2026-09', '2026-10', '2026-11'], '2026-10'), ['2026-09', '2026-11']);
  assert.deepEqual(removeMonth(['2026-11'], '2026-11'), []);
  const months = ['2026-11'];
  assert.equal(removeMonth(months, '2026-05'), months);
});

// ── Month docs ──────────────────────────────────────────────────────

test('liveSessions: drops deleted (null) sessions and copes with a missing map', () => {
  const a = session('a', at(2026, 11, 1));
  assert.deepEqual(liveSessions({ a, b: null }), { a });
  assert.deepEqual(liveSessions(undefined), {});
  assert.deepEqual(liveSessions({}), {});
});

test('monthHolding: finds the month of a session id, or null', () => {
  const months = { '2026-10': { a: session('a', at(2026, 10, 3)) }, '2026-11': { b: session('b', at(2026, 11, 3)) } };
  assert.equal(monthHolding(months, 'b'), '2026-11');
  assert.equal(monthHolding(months, 'zz'), null);
  assert.equal(monthHolding(months, 'toString'), null);
});

test('sessionList: every month flattened, newest first', () => {
  const months = {
    '2026-10': { a: session('a', at(2026, 10, 30)) },
    '2026-11': { c: session('c', at(2026, 11, 2)), b: session('b', at(2026, 11, 20)) },
  };
  assert.deepEqual(sessionList(months).map((s) => s.id), ['b', 'c', 'a']);
  assert.deepEqual(sessionList({}), []);
});

// ── Sync status ─────────────────────────────────────────────────────

test('overallStatus: combines every doc into one indicator state', () => {
  assert.equal(overallStatus(['synced', 'synced']), 'synced');
  assert.equal(overallStatus(['synced', 'saved-locally']), 'syncing');
  assert.equal(overallStatus(['synced', 'offline']), 'error');
  assert.equal(overallStatus(['offline', 'saved-locally']), 'syncing');
  assert.equal(overallStatus(['local', 'local']), 'local');
  assert.equal(overallStatus(['synced', 'local']), 'local');
  assert.equal(overallStatus([]), 'local');
});

test('STATUS_LABELS: the DESIGN §7.19 labels', () => {
  assert.deepEqual(STATUS_LABELS, {
    synced: 'Synced', syncing: 'Syncing', local: 'This device only', error: 'Not synced',
  });
});

// ── Backends ────────────────────────────────────────────────────────

test('localBackend: keys docs like persist.js and reads them back', async () => {
  const storage = fakeStorage();
  const doc = await localBackend(storage).open('split');
  doc.set('logMonths', ['2026-11']);
  assert.deepEqual(JSON.parse(storage.items.get('toolState:split')), { logMonths: ['2026-11'] });
  const again = await localBackend(storage).open('split');
  assert.deepEqual(again.get('logMonths'), ['2026-11']);
});

test('localBackend: keeps working in memory when storage throws', async () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const doc = await localBackend(broken).open('split');
  doc.set('routines', []);
  assert.deepEqual(doc.get('routines'), []);
  const statuses = [];
  doc.onStatus((s) => statuses.push(s));
  assert.deepEqual(statuses, ['local']);
});

test('openBackend: falls back to localStorage when persist.js fails to load', async () => {
  const backend = await openBackend({
    persistUrl: 'data:text/javascript,throw new Error("blocked")',
    storage: fakeStorage(),
  });
  assert.equal(backend.kind, 'local');
});

test('openBackend: uses persist.js when it loads', async () => {
  const fake = 'export async function syncedState(id) { return { id, get() {}, set() {}, onStatus(fn) { fn("synced"); } }; }';
  const backend = await openBackend({
    persistUrl: `data:text/javascript,${encodeURIComponent(fake)}`,
    storage: fakeStorage(),
  });
  assert.equal(backend.kind, 'persist');
  assert.equal((await backend.open('split')).id, 'split');
});

// ── Store: load ─────────────────────────────────────────────────────

test('loadStore: a first run gets an empty config, no active session, no months', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  assert.deepEqual(store.state, { config: emptyConfig(), active: null, months: {} });
  assert.deepEqual(store.sessions(), []);
  assert.equal(store.backend, 'local');
});

test('loadStore: settings missing from the saved doc get their defaults', async () => {
  const storage = fakeStorage();
  storage.setItem('toolState:split', JSON.stringify({ schema: 1, settings: { units: 'kg' } }));
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(store.state.config.settings, { ...emptyConfig().settings, units: 'kg' });
});

test('loadStore: loads every month in logMonths, without deleted sessions', async () => {
  const storage = fakeStorage();
  const a = session('a', at(2026, 10, 5));
  const b = session('b', at(2026, 11, 5));
  storage.setItem('toolState:split', JSON.stringify({ logMonths: ['2026-10', '2026-11'] }));
  storage.setItem('toolState:split-log-2026-10', JSON.stringify({ sessions: { a, gone: null } }));
  storage.setItem('toolState:split-log-2026-11', JSON.stringify({ sessions: { b } }));
  storage.setItem('toolState:split-log-2026-09', JSON.stringify({ sessions: { x: session('x', at(2026, 9, 5)) } }));
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(store.state.months, { '2026-10': { a }, '2026-11': { b } });
  assert.deepEqual(store.sessions().map((s) => s.id), ['b', 'a']);
});

// ── Store: saves ────────────────────────────────────────────────────

test('saveConfig: writes the keys passed, stamps the schema, survives a reload', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  const routines = [{ id: 'r1', name: 'Greyskull', active: true, rule: 'repeat', workouts: [] }];
  store.saveConfig({ routines, settings: { ...store.state.config.settings, units: 'kg' } });
  assert.deepEqual(store.state.config.routines, routines);

  const saved = JSON.parse(storage.items.get('toolState:split'));
  assert.equal(saved.schema, 1);
  const reloaded = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(reloaded.state.config.routines, routines);
  assert.equal(reloaded.state.config.settings.units, 'kg');
});

test('saveConfig: logMonths and schema belong to the store', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  assert.throws(() => store.saveConfig({ logMonths: ['2026-11'] }), /Can't save "logMonths"/);
  assert.throws(() => store.saveConfig({ schema: 2 }), /Can't save "schema"/);
});

test('saveActive: the session in progress survives a reload; null clears it', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  const active = { ...session('s1', at(2026, 11, 22, 17)), finishedAt: null };
  store.saveActive(active);
  assert.deepEqual((await loadStore({ backend: localBackend(storage), now: NOW })).state.active, active);
  store.saveActive(null);
  assert.equal((await loadStore({ backend: localBackend(storage), now: NOW })).state.active, null);
});

test('saveActive: a finished session is refused', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  assert.throws(() => store.saveActive(session('s1', at(2026, 11, 22))), /finish\(\)/);
});

test('onChange: called with the new state after a save', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  const seen = [];
  const off = store.onChange((state) => seen.push(state.config.customExercises.length));
  store.saveConfig({ customExercises: [{ id: 'c-1' }] });
  off();
  store.saveConfig({ customExercises: [] });
  assert.deepEqual(seen, [1]);
});

test('saveConfig silent: saves and updates state without calling onChange', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  const seen = [];
  store.onChange((state) => seen.push(state.config.routines.length));
  const routines = [{ id: 'r1', name: 'Greyskull', active: true, rule: 'repeat', workouts: [] }];
  store.saveConfig({ routines }, { silent: true });
  assert.deepEqual(seen, []);
  assert.deepEqual(store.state.config.routines, routines);
  assert.deepEqual((await loadStore({ backend: localBackend(storage), now: NOW })).state.config.routines, routines);
  // The next normal save still notifies, with everything saved so far.
  store.saveConfig({ customExercises: [] });
  assert.deepEqual(seen, [1]);
});

// ── Store: finish ───────────────────────────────────────────────────

test('finish: files the session under its local start month and lists the month', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  const late = session('s1', at(2026, 10, 31, 23, 30));   // last minutes of October, local time
  store.saveActive({ ...late, finishedAt: null });
  await store.finish(late);

  assert.deepEqual(store.state.config.logMonths, ['2026-10']);
  assert.deepEqual(store.state.months, { '2026-10': { s1: late } });
  assert.equal(store.state.active, null);

  const reloaded = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(reloaded.state.config.logMonths, ['2026-10']);
  assert.deepEqual(reloaded.sessions(), [late]);
  assert.equal(reloaded.state.active, null);
});

test('finish: a second session in the same month joins it; a new month is added in order', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  await store.finish(session('a', at(2026, 11, 1, 0, 0)));
  await store.finish(session('b', at(2026, 11, 30)));
  await store.finish(session('c', at(2026, 9, 15)));
  assert.deepEqual(store.state.config.logMonths, ['2026-09', '2026-11']);
  assert.deepEqual(Object.keys(store.state.months['2026-11']), ['a', 'b']);

  const reloaded = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['b', 'a', 'c']);
});

test('finish: leaves a different session in progress alone', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  const active = { ...session('live', at(2026, 11, 22, 17)), finishedAt: null };
  store.saveActive(active);
  await store.finish(session('old', at(2026, 11, 20)));
  assert.deepEqual(store.state.active, active);
});

test('finish: refuses a session that has not been finished', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  await assert.rejects(store.finish({ ...session('s1', at(2026, 11, 22)), finishedAt: null }), /finished session/);
});

test('finish: writes logMonths, then the month doc, then clears the active session', async () => {
  const p = fakePersist();
  const store = await loadStore({ backend: p.backend, now: NOW });
  const s = session('s1', at(2026, 11, 22));
  store.saveActive({ ...s, finishedAt: null });
  p.writes.length = 0;
  await store.finish(s);
  assert.deepEqual(p.writes, [
    `${CONFIG_DOC}.schema`, `${CONFIG_DOC}.logMonths`, 'split-log-2026-11.sessions', `${ACTIVE_DOC}.session`,
  ]);
});

// ── Store: edit a finished session ──────────────────────────────────

test('session: finds a finished session by id, or null', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  const a = session('a', at(2026, 11, 2));
  await store.finish(a);
  assert.deepEqual(store.session('a'), a);
  assert.equal(store.session('nope'), null);
});

test('saveSession: replaces the session in its month doc and survives a reload', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  await store.finish(session('a', at(2026, 10, 2)));
  await store.finish(session('b', at(2026, 11, 3)));
  const edited = session('a', at(2026, 10, 2), { name: 'Upper B' });
  store.saveSession(edited);
  assert.deepEqual(store.session('a'), edited);
  assert.deepEqual(store.state.config.logMonths, ['2026-10', '2026-11']);

  const reloaded = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.equal(reloaded.session('a').name, 'Upper B');
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['b', 'a']);
});

test('saveSession: writes only the month doc, and calls onChange', async () => {
  const p = fakePersist();
  const store = await loadStore({ backend: p.backend, now: NOW });
  await store.finish(session('a', at(2026, 11, 2)));
  p.writes.length = 0;
  let calls = 0;
  store.onChange(() => { calls += 1; });
  store.saveSession(session('a', at(2026, 11, 2), { name: 'Edited' }));
  assert.deepEqual(p.writes, ['split-log-2026-11.sessions']);
  assert.equal(calls, 1);
});

test('saveSession: refuses an unfinished or unknown session', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  await store.finish(session('a', at(2026, 11, 2)));
  assert.throws(() => store.saveSession({ ...session('a', at(2026, 11, 2)), finishedAt: null }), /finished session/);
  assert.throws(() => store.saveSession(session('nope', at(2026, 11, 2))), /No finished session/);
});

// ── Moving a session to another month (step 11.9) ───────────────────

test('movedSession: out of its month and into the new one; logMonths both ways', () => {
  const a = session('a', at(2026, 11, 2));
  const b = session('b', at(2026, 11, 3));
  const c = session('c', at(2026, 10, 5));
  const months = { '2026-10': { c }, '2026-11': { a, b } };
  const aOct = { ...a, startedAt: at(2026, 10, 30), finishedAt: at(2026, 10, 30) };

  const kept = movedSession(months, ['2026-10', '2026-11'], aOct);
  assert.deepEqual(kept, {
    from: '2026-11', to: '2026-10',
    months: { '2026-10': { c, a: aOct }, '2026-11': { b } },
    logMonths: ['2026-10', '2026-11'],
  });

  const aSep = { ...a, startedAt: at(2026, 9, 30), finishedAt: at(2026, 9, 30) };
  const emptied = movedSession({ '2026-11': { a } }, ['2026-11'], aSep);
  assert.deepEqual(emptied.months, { '2026-09': { a: aSep } }, 'an emptied month leaves');
  assert.deepEqual(emptied.logMonths, ['2026-09'], 'added and removed');

  const fromDoc = movedSession({ '2026-11': { a } }, ['2026-11'], aSep, { old: c });
  assert.deepEqual(fromDoc.months['2026-09'], { old: c, a: aSep }, 'a month not loaded keeps what its doc holds');

  const log = ['2026-10', '2026-11'];
  const same = movedSession(months, log, { ...a, name: 'Edited' });
  assert.equal(same.from, same.to);
  assert.equal(same.months['2026-11'].a.name, 'Edited');
  assert.equal(same.logMonths, log, 'the same array: nothing to write');
  assert.throws(() => movedSession(months, [], session('nope', at(2026, 11, 2))), /No finished session/);
});

test('saveSession: a new month writes logMonths, the new doc, the old doc, then logMonths', async () => {
  const p = fakePersist();
  const store = await loadStore({ backend: p.backend, now: NOW });
  await store.finish(session('a', at(2026, 11, 2)));
  p.writes.length = 0;
  let calls = 0;
  store.onChange(() => { calls += 1; });
  await store.saveSession(session('a', at(2026, 10, 30)));
  assert.deepEqual(p.writes, [
    `${CONFIG_DOC}.logMonths`, 'split-log-2026-10.sessions', 'split-log-2026-11.sessions', `${CONFIG_DOC}.logMonths`,
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(p.remote.get('split-log-2026-11').sessions, { a: null });
  assert.deepEqual(Object.keys(p.remote.get('split-log-2026-10').sessions), ['a']);
  assert.deepEqual(p.remote.get(CONFIG_DOC).logMonths, ['2026-10']);
});

test('saveSession: moving into a month with sessions keeps them, and survives a reload', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  await store.finish(session('a', at(2026, 10, 2)));
  await store.finish(session('b', at(2026, 11, 3)));
  await store.finish(session('c', at(2026, 11, 9)));
  await store.saveSession(session('b', at(2026, 10, 20)));
  assert.deepEqual(store.state.config.logMonths, ['2026-10', '2026-11']);
  assert.deepEqual(Object.keys(store.state.months['2026-10']).sort(), ['a', 'b']);
  assert.deepEqual(Object.keys(store.state.months['2026-11']), ['c']);

  const reloaded = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['c', 'b', 'a']);
  assert.equal(reloaded.session('b').startedAt, at(2026, 10, 20));
});

test('saveSession: moving into a month not loaded keeps what its doc already holds', async () => {
  const storage = fakeStorage();
  // A month doc left over (not in logMonths) with a deleted session in it.
  storage.setItem('toolState:split-log-2026-09', JSON.stringify({ sessions: { old: null } }));
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  await store.finish(session('a', at(2026, 11, 2)));
  await store.saveSession(session('a', at(2026, 9, 12)));
  assert.deepEqual(store.state.config.logMonths, ['2026-09']);
  assert.deepEqual(Object.keys(store.state.months), ['2026-09']);
  const reloaded = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['a']);
});

// ── Store: delete ───────────────────────────────────────────────────

test('deleteSession: the month keeps its other sessions', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  await store.finish(session('a', at(2026, 11, 2)));
  await store.finish(session('b', at(2026, 11, 3)));
  store.deleteSession('a');
  assert.deepEqual(Object.keys(store.state.months['2026-11']), ['b']);
  assert.deepEqual(store.state.config.logMonths, ['2026-11']);

  const reloaded = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['b']);
});

test('deleteSession: the last session in a month drops the month from logMonths', async () => {
  const storage = fakeStorage();
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  await store.finish(session('a', at(2026, 10, 2)));
  await store.finish(session('b', at(2026, 11, 3)));
  store.deleteSession('a');
  assert.deepEqual(store.state.config.logMonths, ['2026-11']);
  assert.deepEqual(Object.keys(store.state.months), ['2026-11']);

  const reloaded = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(reloaded.state.config.logMonths, ['2026-11']);
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['b']);
});

test('deleteSession: an emptied month can take a new session again', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  await store.finish(session('a', at(2026, 11, 2)));
  store.deleteSession('a');
  await store.finish(session('b', at(2026, 11, 4)));
  assert.deepEqual(store.state.config.logMonths, ['2026-11']);
  assert.deepEqual(Object.keys(store.state.months['2026-11']), ['b']);
});

test('deleteSession: writes the month doc before logMonths', async () => {
  const p = fakePersist();
  const store = await loadStore({ backend: p.backend, now: NOW });
  await store.finish(session('a', at(2026, 11, 2)));
  p.writes.length = 0;
  store.deleteSession('a');
  assert.deepEqual(p.writes, ['split-log-2026-11.sessions', `${CONFIG_DOC}.logMonths`]);
});

test('deleteSession: an unknown id throws', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  assert.throws(() => store.deleteSession('nope'), /No finished session/);
});

test('deleteSession: a deleted session stays deleted through a merging synced save', async () => {
  const p = fakePersist();
  const store = await loadStore({ backend: p.backend, now: NOW });
  await store.finish(session('a', at(2026, 11, 2)));
  await store.finish(session('b', at(2026, 11, 3)));
  store.deleteSession('a');
  // The remote copy still has the key, as null.
  assert.equal(p.remote.get('split-log-2026-11').sessions.a, null);
  const reloaded = await loadStore({ backend: p.backend, now: NOW });
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['b']);
});

// ── Store: status ───────────────────────────────────────────────────

test('status: "This device only" on the localStorage fallback', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  assert.equal(store.status, 'local');
  assert.equal(store.statusLabel, 'This device only');
  assert.equal(store.syncedAt, null);
});

test('status: follows persist.js across every open doc', async () => {
  const p = fakePersist();
  // The second time is the startup prune's read of today's date.
  const times = [at(2026, 11, 22, 18), at(2026, 11, 22, 18, 30), at(2026, 11, 22, 19)];
  const store = await loadStore({ backend: p.backend, now: () => times.shift() });
  assert.equal(store.status, 'synced');
  assert.equal(store.syncedAt, at(2026, 11, 22, 18));

  const seen = [];
  store.onStatus((s) => seen.push(s));
  p.emit(CONFIG_DOC, 'saved-locally');
  p.emit(CONFIG_DOC, 'synced');
  p.emit(ACTIVE_DOC, 'offline');
  assert.deepEqual(seen, ['synced', 'syncing', 'synced', 'error']);
  assert.equal(store.statusLabel, 'Not synced');
  assert.equal(store.syncedAt, at(2026, 11, 22, 19));
});

// ── Store: theme copy for the pre-paint script ──────────────────────

const themeCopy = (storage) => JSON.parse(storage.getItem('split-theme'));

test('theme copy: written on load, from the saved settings or the defaults', async () => {
  const fresh = fakeStorage();
  await loadStore({ backend: localBackend(fakeStorage()), now: NOW, themeStorage: fresh });
  assert.deepEqual(themeCopy(fresh), { theme: 'system', accent: 'blue' });

  const storage = fakeStorage();
  storage.setItem('toolState:split', JSON.stringify({ settings: { theme: 'dark', accent: 'ocean' } }));
  const copy = fakeStorage();
  await loadStore({ backend: localBackend(storage), now: NOW, themeStorage: copy });
  assert.deepEqual(themeCopy(copy), { theme: 'dark', accent: 'ocean' });
});

// PLAN 17.7: the 8 accents became 6.
test('load: a saved accent that is gone becomes the one that replaced it, theme copy too', async () => {
  for (const [old, now] of [['aqua', 'ocean'], ['white', 'black'], ['lime', 'blue'], ['sand', 'blue'], ['orange', 'orange']]) {
    const storage = fakeStorage();
    storage.setItem('toolState:split', JSON.stringify({ settings: { units: 'kg', theme: 'dark', accent: old } }));
    const copy = fakeStorage();
    const store = await loadStore({ backend: localBackend(storage), now: NOW, themeStorage: copy });
    assert.equal(store.state.config.settings.accent, now, old);
    assert.equal(store.state.config.settings.units, 'kg');
    assert.deepEqual(themeCopy(copy), { theme: 'dark', accent: now });
    // The next settings save keeps the new name.
    store.saveConfig({ settings: { ...store.state.config.settings, units: 'lb' } });
    assert.equal(JSON.parse(storage.getItem('toolState:split')).settings.accent, now);
  }
});

test('theme copy: follows saveConfig settings, and only settings', async () => {
  const copy = fakeStorage();
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW, themeStorage: copy });
  store.saveConfig({ settings: { ...store.state.config.settings, theme: 'light', accent: 'pink' } });
  assert.deepEqual(themeCopy(copy), { theme: 'light', accent: 'pink' });

  copy.setItem('split-theme', 'untouched');
  store.saveConfig({ routines: [] });
  assert.equal(copy.getItem('split-theme'), 'untouched');
});

test('theme copy: a storage that throws, or none at all, is ignored', async () => {
  const broken = { getItem: () => null, setItem() { throw new Error('quota'); } };
  assert.doesNotThrow(() => saveThemeCache(broken, { theme: 'dark' }));
  assert.doesNotThrow(() => saveThemeCache(undefined, { theme: 'dark' }));
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW, themeStorage: broken });
  assert.doesNotThrow(() => store.saveConfig({ settings: { ...store.state.config.settings, theme: 'dark' } }));
});

// ── Sync time ───────────────────────────────────────────────────────

test('agoLabel: the sync row\'s trailing time', () => {
  const from = at(2026, 11, 22, 18);
  assert.equal(agoLabel(null, from), null);
  assert.equal(agoLabel(from, from), 'just now');
  assert.equal(agoLabel(from, new Date(Date.parse(from) + 59_000).toISOString()), 'just now');
  assert.equal(agoLabel(from, at(2026, 11, 22, 18, 2)), '2 min ago');
  assert.equal(agoLabel(from, at(2026, 11, 22, 18, 59)), '59 min ago');
  assert.equal(agoLabel(from, at(2026, 11, 22, 19)), '1 h ago');
  assert.equal(agoLabel(from, at(2026, 11, 23, 17, 59)), '23 h ago');
  assert.equal(agoLabel(from, at(2026, 11, 24, 18)), '2 d ago');
  // Another device's clock running ahead: never "−3 min ago".
  assert.equal(agoLabel(from, at(2026, 11, 22, 17, 57)), 'just now');
});

// ── Store: import (replaceAll) ──────────────────────────────────────

test('replacedSessions: ids not kept are written as null; kept ones as given', () => {
  const a = session('a', at(2026, 11, 1));
  const c = session('c', at(2026, 11, 3));
  assert.deepEqual(replacedSessions({ a, b: session('b', at(2026, 11, 2)), d: null }, { a, c }), { b: null, d: null, a, c });
  assert.deepEqual(replacedSessions(undefined, { c }), { c });
  assert.deepEqual(replacedSessions({ a }, {}), { a: null });
  assert.deepEqual(replacedSessions({}, undefined), {});
});

const EXPORTED_AT = at(2026, 11, 22, 18);
const roundTrip = (exported) => parseImport(JSON.stringify(exported)).data;

// A store with two months of sessions, a routine and some settings.
async function filledStore(backend, themeStorage = fakeStorage()) {
  const store = await loadStore({ backend, now: NOW, themeStorage });
  store.saveConfig({
    settings: { ...store.state.config.settings, units: 'kg', accent: 'pink' },
    routines: [{ id: 'r1', name: 'Upper/Lower', active: true, rule: 'repeat', workouts: [] }],
  });
  await store.finish(session('a', at(2026, 10, 30)));
  await store.finish(session('b', at(2026, 11, 2)));
  await store.finish(session('c', at(2026, 11, 20)));
  return store;
}

test('a chosen emoji survives a reload, and so does going back to the default', async () => {
  const p = fakePersist();
  const store = await filledStore(p.backend);
  const plain = [{ id: 'r1', name: 'Upper/Lower', active: true, rule: 'repeat', workouts: [{ id: 'w1', name: 'Upper A', slots: [] }] }];
  const reloaded = async () => (await loadStore({ backend: p.backend, now: NOW })).state.config.routines;

  store.saveConfig({ routines: setWorkoutEmoji(plain, 'r1', 'w1', '👩‍🚀') });
  assert.equal((await reloaded())[0].workouts[0].emoji, '👩‍🚀');
  store.saveConfig({ routines: setWorkoutEmoji(store.state.config.routines, 'r1', 'w1', null) });
  assert.deepEqual(await reloaded(), plain);
});

test('replaceAll: export → change things → import puts everything back, through a reload', async () => {
  const p = fakePersist();
  const store = await filledStore(p.backend);
  const exported = buildExport(store.state, EXPORTED_AT);

  // Change everything the export holds.
  store.saveConfig({
    settings: { ...store.state.config.settings, units: 'lb', theme: 'light' },
    routines: [{ id: 'r2', name: 'Run base', active: false, rule: 'repeat', workouts: [] }],
    customExercises: [{ id: 'c-x', name: 'Sled push', kind: 'weighted', equipment: null, region: 'lower', muscles: { primary: ['quadriceps'], secondary: [] }, custom: true }],
  });
  store.deleteSession('a');
  store.saveSession({ ...session('b', at(2026, 11, 2)), name: 'Renamed' });
  await store.finish(session('d', at(2026, 11, 21)));
  await store.finish(session('e', at(2026, 12, 1)));

  await store.replaceAll(importPlan(roundTrip(exported)));
  assert.deepEqual(buildExport(store.state, EXPORTED_AT), exported);

  // The remote copy (merging like Firestore) reads back the same.
  const reloaded = await loadStore({ backend: p.backend, now: NOW });
  assert.deepEqual(buildExport(reloaded.state, EXPORTED_AT), exported);
  assert.deepEqual(reloaded.state.config.logMonths, ['2026-10', '2026-11']);
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['c', 'b', 'a']);
  // The month the import doesn't have keeps no live session.
  assert.deepEqual(p.remote.get('split-log-2026-12').sessions, { e: null });
});

test('replaceAll: the same import also round-trips on the localStorage fallback', async () => {
  const storage = fakeStorage();
  const store = await filledStore(localBackend(storage));
  const exported = buildExport(store.state, EXPORTED_AT);
  store.deleteSession('c');
  await store.finish(session('z', at(2026, 9, 1)));

  await store.replaceAll(importPlan(roundTrip(exported)));
  const reloaded = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(buildExport(reloaded.state, EXPORTED_AT), exported);
});

test('replaceAll: an empty import empties every month and the plan', async () => {
  const p = fakePersist();
  const store = await filledStore(p.backend);
  const empty = buildExport({ config: { ...store.state.config, routines: [], logMonths: [] }, months: {} }, EXPORTED_AT);
  await store.replaceAll(importPlan(roundTrip(empty)));

  const reloaded = await loadStore({ backend: p.backend, now: NOW });
  assert.deepEqual(reloaded.state.config.logMonths, []);
  assert.deepEqual(reloaded.state.config.routines, []);
  assert.deepEqual(reloaded.sessions(), []);
  assert.deepEqual(p.remote.get('split-log-2026-11').sessions, { b: null, c: null });
});

test('replaceAll: writes the imported months, then the config, then empties the dropped months', async () => {
  const p = fakePersist();
  const store = await filledStore(p.backend);
  const exported = buildExport(store.state, EXPORTED_AT);
  await store.finish(session('e', at(2026, 12, 1)));
  p.writes.length = 0;

  await store.replaceAll(importPlan(roundTrip(exported)));
  assert.deepEqual(p.writes, [
    'split-log-2026-10.sessions', 'split-log-2026-11.sessions',
    `${CONFIG_DOC}.schema`, `${CONFIG_DOC}.settings`, `${CONFIG_DOC}.routines`,
    `${CONFIG_DOC}.customExercises`, `${CONFIG_DOC}.logMonths`,
    'split-log-2026-12.sessions',
  ]);
});

test('replaceAll: a month doc left unlisted earlier gets only the imported sessions', async () => {
  const p = fakePersist();
  // A stale doc that logMonths no longer lists.
  p.remote.set('split-log-2026-08', { sessions: { old: session('old', at(2026, 8, 3)) } });
  const store = await loadStore({ backend: p.backend, now: NOW });
  const file = buildExport({ config: store.state.config, months: { '2026-08': { n: session('n', at(2026, 8, 9)) } } }, EXPORTED_AT);
  await store.replaceAll(importPlan(roundTrip(file)));

  const reloaded = await loadStore({ backend: p.backend, now: NOW });
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['n']);
});

test('replaceAll: the session in progress is left alone', async () => {
  const p = fakePersist();
  const store = await filledStore(p.backend);
  const exported = buildExport(store.state, EXPORTED_AT);
  const active = { ...session('live', at(2026, 11, 22, 17)), finishedAt: null };
  store.saveActive(active);
  p.writes.length = 0;

  await store.replaceAll(importPlan(roundTrip(exported)));
  assert.deepEqual(store.state.active, active);
  assert.ok(!p.writes.some((w) => w.startsWith(ACTIVE_DOC)));
  const reloaded = await loadStore({ backend: p.backend, now: NOW });
  assert.deepEqual(reloaded.state.active, active);
});

test('replaceAll: updates the theme copy and calls onChange once', async () => {
  const themeStorage = fakeStorage();
  const store = await filledStore(localBackend(fakeStorage()), themeStorage);
  const file = buildExport(store.state, EXPORTED_AT);
  file.config.settings = { ...file.config.settings, theme: 'dark', accent: 'orange' };
  let calls = 0;
  store.onChange(() => { calls += 1; });

  await store.replaceAll(importPlan(roundTrip(file)));
  assert.equal(calls, 1);
  assert.deepEqual(JSON.parse(themeStorage.getItem('split-theme')), { theme: 'dark', accent: 'orange' });
});

// ── Store: Keep history (prune) ─────────────────────────────────────

// Seed localStorage the way the store writes it: a config doc plus month
// docs, with an unfinished session in progress.
function seededStorage({ keepHistory = null, months }) {
  const storage = fakeStorage();
  storage.setItem(`toolState:${CONFIG_DOC}`, JSON.stringify({
    schema: 1, settings: { keepHistory }, routines: [], customExercises: [], logMonths: Object.keys(months),
  }));
  for (const [month, sessions] of Object.entries(months)) {
    storage.setItem(`toolState:${monthDocId(month)}`, JSON.stringify({ sessions }));
  }
  const active = { ...session('live', at(2026, 11, 22, 17)), finishedAt: null };
  storage.setItem(`toolState:${ACTIVE_DOC}`, JSON.stringify({ session: active }));
  return { storage, active };
}
const OLD_MONTHS = () => ({
  '2026-03': { a: session('a', at(2026, 3, 9)), b: session('b', at(2026, 3, 30)) },
  '2026-04': { c: session('c', at(2026, 4, 30, 23, 30)) },
  '2026-05': { d: session('d', at(2026, 5, 1, 0, 30)) },
  '2026-11': { e: session('e', at(2026, 11, 2)) },
});
const docOf = (storage, id) => JSON.parse(storage.getItem(`toolState:${id}`));

test('startup with 6 months deletes exactly the months before (this month − 6)', async () => {
  const { storage } = seededStorage({ keepHistory: 6, months: OLD_MONTHS() });
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(store.state.config.logMonths, ['2026-05', '2026-11']);
  assert.deepEqual(Object.keys(store.state.months).sort(), ['2026-05', '2026-11']);
  assert.deepEqual(store.sessions().map((s) => s.id), ['e', 'd']);
  assert.deepEqual(docOf(storage, monthDocId('2026-03')).sessions, {});
  assert.deepEqual(docOf(storage, monthDocId('2026-04')).sessions, {});
  assert.deepEqual(docOf(storage, CONFIG_DOC).logMonths, ['2026-05', '2026-11']);

  const reloaded = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['e', 'd']);
});

test('startup with Forever deletes nothing', async () => {
  const { storage } = seededStorage({ keepHistory: null, months: OLD_MONTHS() });
  const store = await loadStore({ backend: localBackend(storage), now: NOW });
  assert.deepEqual(store.state.config.logMonths, ['2026-03', '2026-04', '2026-05', '2026-11']);
  assert.equal(store.sessions().length, 5);
  assert.equal(Object.keys(docOf(storage, monthDocId('2026-03')).sessions).length, 2);
});

test('startup prune never reads or writes the session in progress', async () => {
  const p = fakePersist();
  const { storage, active } = seededStorage({ keepHistory: 6, months: OLD_MONTHS() });
  for (const key of storage.items.keys()) p.remote.set(key.replace('toolState:', ''), JSON.parse(storage.getItem(key)));
  const store = await loadStore({ backend: p.backend, now: NOW });
  assert.deepEqual(store.state.active, active);
  assert.ok(!p.writes.some((w) => w.startsWith(`${ACTIVE_DOC}.`)), p.writes.join(','));
  assert.deepEqual(p.remote.get(ACTIVE_DOC).session, active);
});

test('prune: empties the month docs first, then writes logMonths', async () => {
  const p = fakePersist();
  const { storage } = seededStorage({ months: OLD_MONTHS() });
  for (const key of storage.items.keys()) p.remote.set(key.replace('toolState:', ''), JSON.parse(storage.getItem(key)));
  const store = await loadStore({ backend: p.backend, now: NOW });
  p.writes.length = 0;
  await store.prune(['2026-03', '2026-04']);
  assert.deepEqual(p.writes, ['split-log-2026-03.sessions', 'split-log-2026-04.sessions', `${CONFIG_DOC}.logMonths`]);
  // The merging remote copy really is empty, not merged back to full.
  assert.deepEqual(p.remote.get('split-log-2026-03').sessions, {});

  const reloaded = await loadStore({ backend: p.backend, now: NOW });
  assert.deepEqual(reloaded.state.config.logMonths, ['2026-05', '2026-11']);
  assert.deepEqual(reloaded.sessions().map((s) => s.id), ['e', 'd']);
});

test('prune: calls onChange once; months not listed are ignored; nothing to do writes nothing', async () => {
  const p = fakePersist();
  const store = await loadStore({ backend: p.backend, now: NOW });
  await store.finish(session('a', at(2026, 3, 9)));
  await store.finish(session('e', at(2026, 11, 2)));
  let calls = 0;
  store.onChange(() => { calls += 1; });
  p.writes.length = 0;

  await store.prune(['2025-01']);
  assert.deepEqual(p.writes, []);
  assert.equal(calls, 0);

  await store.prune(['2025-01', '2026-03']);
  assert.equal(calls, 1);
  assert.deepEqual(store.state.config.logMonths, ['2026-11']);
});

test('prune: a pruned month can take a new session again', async () => {
  const store = await loadStore({ backend: localBackend(fakeStorage()), now: NOW });
  await store.finish(session('a', at(2026, 3, 9)));
  await store.prune(['2026-03']);
  await store.finish(session('b', at(2026, 3, 10)));
  assert.deepEqual(store.state.config.logMonths, ['2026-03']);
  assert.deepEqual(Object.keys(store.state.months['2026-03']), ['b']);
});
