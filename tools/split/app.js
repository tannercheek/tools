// Split — boot, theme/accent and the hash router with the app shell.
// The shell (tab bar, headers, theme) is step 1.7, Plan is steps 1.9–1.10,
// Train is step 1.11, Session is step 1.12, History is step 1.14, Settings
// is step 1.15, Stats is steps 2.5 and 4.2, keeping the screen awake is
// step 3.4, the muscle map's figure is step 4.7. Train and Stats got their
// names in step 5.1; their routes are still #/today and #/progress.

import { loadStore } from './js/store.js';
import { themeAttributes } from './js/theme.js';
import { h, tabBar } from './js/ui/components.js';
import { planView } from './js/ui/plan.js';
import { todayView } from './js/ui/today.js';
import { sessionView } from './js/ui/session.js';
import { historyView } from './js/ui/history.js';
import { progressView } from './js/ui/progress.js';
import { settingsView } from './js/ui/settings.js';
import { loadBuiltIn } from './js/ui/library-sheet.js';
import { loadBody } from './js/ui/muscles.js';
import { createWakeLock, wantsAwake } from './js/wakelock.js';

export const SCREENS = {
  today: 'Train',
  plan: 'Plan',
  history: 'History',
  progress: 'Stats',
  settings: 'Settings',
  session: 'Session',
};

export const DEFAULT_SCREEN = 'today';

// The tab bar, in DESIGN §7.9 order.
export const TABS = Object.freeze([
  { id: 'today', label: 'Train', icon: 'dumbbell', href: '#/today' },
  { id: 'history', label: 'History', icon: 'history', href: '#/history' },
  { id: 'progress', label: 'Stats', icon: 'chart-column', href: '#/progress' },
  { id: 'plan', label: 'Plan', icon: 'clipboard-list', href: '#/plan' },
]);

// '#/plan/r1/w2' → { screen: 'plan', params: ['r1', 'w2'] }.
// Anything unknown or empty falls back to Train.
export function parseRoute(hash) {
  const parts = String(hash || '')
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map(safeDecode);
  const [screen, ...params] = parts;
  if (!Object.hasOwn(SCREENS, screen ?? '')) {
    return { screen: DEFAULT_SCREEN, params: [], known: false };
  }
  return { screen, params, known: true };
}

// Top-level routes of the tab screens show the tab bar. Settings and every
// sub-route (#/plan/<id>, #/history/<id>…) are pushed screens with a back
// button instead; Session is full screen (SPEC §3).
export function isTabScreen({ screen, params }) {
  return params.length === 0 && screen !== 'settings' && screen !== 'session';
}

// Where a pushed screen's back button goes.
export function backHref({ screen, params }) {
  if (screen === 'settings' || screen === 'session') return '#/today';
  return `#/${[screen, ...params.slice(0, -1)].map(encodeURIComponent).join('/')}`;
}

function safeDecode(part) {
  try { return decodeURIComponent(part); } catch { return part; }
}

// ── Theme ───────────────────────────────────────────────────────────

// Set data-theme / data-accent on <html> (DESIGN §2.1). index.html's
// pre-paint script does the same from the cached copy before first paint.
function applyTheme(settings) {
  const root = document.documentElement;
  const { theme, accent } = themeAttributes(settings);
  if (theme) root.dataset.theme = theme;
  else delete root.dataset.theme;
  root.dataset.accent = accent;
  syncThemeColor(theme);
}

// The browser bar follows the theme: a forced theme uses its --bg in both
// metas; System puts back each meta's own colour (index.html's light and
// dark values).
function syncThemeColor(theme) {
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  const bg = theme ? getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() : null;
  for (const meta of metas) {
    meta.dataset.systemColor ??= meta.content;
    meta.content = bg || meta.dataset.systemColor;
  }
}

// ── Render ──────────────────────────────────────────────────────────

let store = null;

// Each screen: { header, content, screenClass?, scrollY?, focus? } or
// { redirect }. After a route change, scrollY is where to scroll (default
// the top) and focus is the focus key of the element to focus. Train,
// Session and Settings have no sub-routes.
function screenView(route) {
  if (route.screen === 'plan') return planView(route, store);
  if (route.screen === 'history') return historyView(route, store, { rerender: render });
  if (route.screen === 'progress') return progressView(route, store, { rerender: render });
  if (route.params.length > 0 && ['today', 'session', 'settings'].includes(route.screen)) {
    return { redirect: `#/${route.screen}` };
  }
  if (route.screen === 'today') return todayView(store);
  if (route.screen === 'session') return sessionView(store, { rerender: render });
  return settingsView(store, { rerender: render });
}

// Returns the view drawn, or null after a redirect.
function render() {
  const route = parseRoute(location.hash);
  if (!route.known) {
    // Normalise the URL without adding a history entry.
    location.replace(`#/${DEFAULT_SCREEN}`);
    return null;
  }

  const view = screenView(route);
  if (view.redirect) {
    location.replace(view.redirect);
    return null;
  }

  // Re-rendering replaces the DOM; put focus back on the same control, and
  // keep a text field's unsaved typing and caret (a sync status change can
  // re-render mid-word).
  const focused = document.activeElement;
  const focusKey = focused?.dataset?.focusKey;
  const draft = focused instanceof HTMLInputElement
    ? { value: focused.value, start: focused.selectionStart, end: focused.selectionEnd }
    : null;
  const tabs = isTabScreen(route);
  const app = document.getElementById('app');
  const main = h('main', { class: ['screen', tabs && 'screen--tabs', view.screenClass] }, view.header, view.content);
  if (tabs) app.replaceChildren(main, tabBar(TABS, route.screen));
  else app.replaceChildren(main);
  if (!focusKey) return view;
  const next = app.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`);
  next?.focus({ preventScroll: true });
  if (draft && next instanceof HTMLInputElement) {
    next.value = draft.value;
    try { next.setSelectionRange(draft.start, draft.end); } catch { /* not a text field */ }
  }
  return view;
}

async function boot() {
  window.addEventListener('hashchange', () => {
    // Leave any text field first, so its change (a name saved on blur)
    // lands before the screen it belongs to goes.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    // A new screen starts at the top, unless it asks to go back to where it
    // was (History's list, on Back from a session, with focus on the row
    // that was opened; gone if the session was deleted).
    const view = render();
    window.scrollTo(0, view?.scrollY ?? 0);
    if (view?.focus) {
      document.querySelector(`[data-focus-key="${CSS.escape(view.focus)}"]`)?.focus({ preventScroll: true });
    }
  });
  render();
  // The workout editor and the session name their exercises from the
  // library; draw again once it's here.
  loadBuiltIn().then(render);
  // The same for the muscle map's figure. Without it, the bars still show.
  loadBody().then(render);
  store = await loadStore();
  // A console handle for checking saves by hand (PLAN 1.6).
  window.split = store;
  applyTheme(store.state.config.settings);
  // Keep the screen awake while a session is in progress (SPEC §7): held
  // from the Start tap or a reload mid-session, and released when Finish or
  // Discard clears the session or the setting goes off.
  const awake = createWakeLock();
  const syncAwake = (state) => awake.set(wantsAwake(state.config.settings, state.active));
  syncAwake(store.state);
  store.onStatus(render);
  store.onChange((state) => { applyTheme(state.config.settings); syncAwake(state); render(); });
}

if (typeof window !== 'undefined') boot();
