// Split — keep the screen awake during a session (SPEC §7, PLAN 3.4).
//
// While a session is in progress and Settings → Keep screen awake is on,
// hold a screen wake lock. The browser drops it whenever the page is
// hidden (leaving the app, locking the phone), so it's requested again when
// the page becomes visible while it's still wanted. Finish and Discard end
// the session, which releases it; so does turning the setting off.
//
// Feature-detected: without navigator.wakeLock nothing happens. Every
// failure (no permission, low battery mode, page not visible) is silent.
//
// app.js calls set(wantsAwake(...)) after load and on every state change,
// so start, resume, a reload mid-session, Finish, Discard and the setting
// all go through one place.

// Whether the screen should stay awake: a session is in progress and the
// setting is on. A missing setting counts as on (the SPEC §3 default).
export function wantsAwake(settings, session) {
  return Boolean(session) && settings?.keepAwake !== false;
}

// A wake lock controller.
//   wakeLock: navigator.wakeLock, or a stand-in in tests
//   doc:      document (visibilityState and visibilitychange)
// set(want) → a promise that settles once the request or release is done;
// it never rejects. held: whether a lock is held now.
export function createWakeLock({
  wakeLock = globalThis.navigator?.wakeLock,
  doc = globalThis.document,
} = {}) {
  const supported = typeof wakeLock?.request === 'function';
  let want = false;
  let sentinel = null;   // the WakeLockSentinel held, or null
  let pending = null;    // the request in flight, or null

  const visible = () => doc?.visibilityState === 'visible';
  const quietRelease = (s) => Promise.resolve().then(() => s.release()).catch(() => {});

  function acquire() {
    if (sentinel?.released) sentinel = null;
    if (!supported || !want || sentinel || !visible()) return Promise.resolve();
    if (pending) return pending;
    pending = Promise.resolve()
      .then(() => wakeLock.request('screen'))
      .then((s) => {
        // Turned off (or the session ended) while the request was in flight.
        if (!want) return quietRelease(s);
        sentinel = s;
        // The browser releases it when the page is hidden.
        s.addEventListener?.('release', () => { if (sentinel === s) sentinel = null; });
        return undefined;
      })
      .catch(() => {})
      .finally(() => { pending = null; });
    return pending;
  }

  function release() {
    const s = sentinel;
    sentinel = null;
    return s ? quietRelease(s) : Promise.resolve();
  }

  if (supported) {
    doc?.addEventListener?.('visibilitychange', () => { if (visible()) acquire(); });
  }

  return {
    set(next) {
      want = Boolean(next);
      return want ? acquire() : release();
    },
    get held() { return sentinel !== null && !sentinel.released; },
  };
}
