import { test } from 'node:test';
import assert from 'node:assert/strict';

import { wantsAwake, createWakeLock } from '../js/wakelock.js';

// ── Fakes ───────────────────────────────────────────────────────────

// A document with a visibility state and visibilitychange listeners.
function fakeDoc(state = 'visible') {
  const listeners = [];
  return {
    visibilityState: state,
    addEventListener(type, fn) { if (type === 'visibilitychange') listeners.push(fn); },
    // Hide or show the page, as leaving and coming back to the app does.
    show(next) { this.visibilityState = next; listeners.forEach((fn) => fn()); },
    get listeners() { return listeners.length; },
  };
}

// navigator.wakeLock: request() resolves to a sentinel that can be released
// by the app (release()) or by the browser (drop()).
//   fail: request() rejects, as it does without permission
//   defer: request() waits until resolveNext() is called
function fakeWakeLock({ fail = false, defer = false } = {}) {
  const sentinels = [];
  const waiting = [];
  const wl = {
    requests: 0,
    sentinels,
    request(type) {
      assert.equal(type, 'screen');
      wl.requests += 1;
      if (fail) return Promise.reject(new DOMException('Not allowed', 'NotAllowedError'));
      const s = makeSentinel();
      sentinels.push(s);
      if (!defer) return Promise.resolve(s);
      return new Promise((resolve) => waiting.push(() => resolve(s)));
    },
    resolveNext() { waiting.shift()?.(); },
  };
  return wl;
}

function makeSentinel() {
  const listeners = [];
  const s = {
    released: false,
    releases: 0,
    addEventListener(type, fn) { if (type === 'release') listeners.push(fn); },
    async release() {
      s.releases += 1;
      if (s.released) return;
      s.released = true;
      listeners.forEach((fn) => fn());
    },
    // The browser releases it (the page was hidden).
    drop() { s.released = true; listeners.forEach((fn) => fn()); },
  };
  return s;
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

// ── wantsAwake ──────────────────────────────────────────────────────

test('wantsAwake: only with a session in progress and the setting on', () => {
  const session = { id: 's1' };
  assert.equal(wantsAwake({ keepAwake: true }, session), true);
  assert.equal(wantsAwake({ keepAwake: false }, session), false);
  assert.equal(wantsAwake({ keepAwake: true }, null), false);
  assert.equal(wantsAwake({ keepAwake: false }, null), false);
});

test('wantsAwake: a missing setting counts as on (the default)', () => {
  assert.equal(wantsAwake({}, { id: 's1' }), true);
  assert.equal(wantsAwake(undefined, { id: 's1' }), true);
});

// ── createWakeLock ──────────────────────────────────────────────────

test('start: set(true) requests a screen wake lock', async () => {
  const wakeLock = fakeWakeLock();
  const lock = createWakeLock({ wakeLock, doc: fakeDoc() });
  assert.equal(lock.held, false);
  await lock.set(true);
  assert.equal(wakeLock.requests, 1);
  assert.equal(lock.held, true);
});

test('every change while held asks only once', async () => {
  const wakeLock = fakeWakeLock();
  const lock = createWakeLock({ wakeLock, doc: fakeDoc() });
  await lock.set(true);
  await lock.set(true);
  await lock.set(true);
  assert.equal(wakeLock.requests, 1);
});

test('two changes before the request settles still ask once', async () => {
  const wakeLock = fakeWakeLock({ defer: true });
  const lock = createWakeLock({ wakeLock, doc: fakeDoc() });
  const first = lock.set(true);
  const second = lock.set(true);
  await tick();   // request() runs a microtask after set()
  assert.equal(wakeLock.requests, 1);
  wakeLock.resolveNext();
  await Promise.all([first, second]);
  assert.equal(wakeLock.requests, 1);
  assert.equal(lock.held, true);
});

test('Finish / Discard: set(false) releases it', async () => {
  const wakeLock = fakeWakeLock();
  const lock = createWakeLock({ wakeLock, doc: fakeDoc() });
  await lock.set(true);
  await lock.set(false);
  assert.equal(wakeLock.sentinels[0].releases, 1);
  assert.equal(wakeLock.sentinels[0].released, true);
  assert.equal(lock.held, false);
});

test('set(false) with nothing held does nothing', async () => {
  const wakeLock = fakeWakeLock();
  const lock = createWakeLock({ wakeLock, doc: fakeDoc() });
  await lock.set(false);
  assert.equal(wakeLock.requests, 0);
});

test('turned off while the request is in flight: the lock is released when it arrives', async () => {
  const wakeLock = fakeWakeLock({ defer: true });
  const lock = createWakeLock({ wakeLock, doc: fakeDoc() });
  const asking = lock.set(true);
  await tick();
  await lock.set(false);
  wakeLock.resolveNext();
  await asking;
  assert.equal(wakeLock.sentinels[0].released, true);
  assert.equal(lock.held, false);
});

test('resume: coming back to the app asks again while a session runs', async () => {
  const wakeLock = fakeWakeLock();
  const doc = fakeDoc();
  const lock = createWakeLock({ wakeLock, doc });
  await lock.set(true);

  // Leaving the app: the browser drops the lock.
  doc.show('hidden');
  wakeLock.sentinels[0].drop();
  assert.equal(lock.held, false);
  await tick();
  assert.equal(wakeLock.requests, 1, 'no request while hidden');

  doc.show('visible');
  await tick();
  assert.equal(wakeLock.requests, 2);
  assert.equal(lock.held, true);
});

test('resume: a dropped lock without a release event is still asked for again', async () => {
  const wakeLock = fakeWakeLock();
  const doc = fakeDoc();
  const lock = createWakeLock({ wakeLock, doc });
  await lock.set(true);
  wakeLock.sentinels[0].released = true;   // released, but no event fired
  doc.show('visible');
  await tick();
  assert.equal(wakeLock.requests, 2);
  assert.equal(lock.held, true);
});

test('coming back after Finish asks for nothing', async () => {
  const wakeLock = fakeWakeLock();
  const doc = fakeDoc();
  const lock = createWakeLock({ wakeLock, doc });
  await lock.set(true);
  await lock.set(false);
  doc.show('hidden');
  doc.show('visible');
  await tick();
  assert.equal(wakeLock.requests, 1);
  assert.equal(lock.held, false);
});

test('a page loaded hidden waits until it is shown', async () => {
  const wakeLock = fakeWakeLock();
  const doc = fakeDoc('hidden');
  const lock = createWakeLock({ wakeLock, doc });
  await lock.set(true);
  assert.equal(wakeLock.requests, 0);
  doc.show('visible');
  await tick();
  assert.equal(wakeLock.requests, 1);
  assert.equal(lock.held, true);
});

test('a refused request fails silently and is tried again on the next change', async () => {
  const wakeLock = fakeWakeLock({ fail: true });
  const lock = createWakeLock({ wakeLock, doc: fakeDoc() });
  await lock.set(true);   // must not reject
  assert.equal(lock.held, false);
  await lock.set(true);
  assert.equal(wakeLock.requests, 2);
});

test('request throwing straight away also fails silently', async () => {
  const wakeLock = { request() { throw new TypeError('boom'); } };
  const lock = createWakeLock({ wakeLock, doc: fakeDoc() });
  await lock.set(true);
  assert.equal(lock.held, false);
});

test('a release that rejects fails silently', async () => {
  const wakeLock = fakeWakeLock();
  const lock = createWakeLock({ wakeLock, doc: fakeDoc() });
  await lock.set(true);
  wakeLock.sentinels[0].release = () => Promise.reject(new Error('gone'));
  await lock.set(false);
  assert.equal(lock.held, false);
});

test('no Wake Lock API: nothing happens and nothing throws', async () => {
  const doc = fakeDoc();
  const lock = createWakeLock({ wakeLock: undefined, doc });
  await lock.set(true);
  await lock.set(false);
  assert.equal(lock.held, false);
  assert.equal(doc.listeners, 0);
});

test('no document (Node): nothing throws', async () => {
  const lock = createWakeLock({ wakeLock: fakeWakeLock(), doc: undefined });
  await lock.set(true);
  assert.equal(lock.held, false);
});
