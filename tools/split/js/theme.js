// Split — theme and accent: settings → attributes on <html> (DESIGN §2.1).
// Pure: no DOM, storage, clock or randomness.
//
//   data-theme   'light' | 'dark', or absent for "System" (follow the OS)
//   data-accent  one of ACCENTS; absent would also mean lime
//
// The store loads asynchronously, so a small script in index.html's <head>
// sets the attributes before first paint from a copy in localStorage
// (THEME_CACHE_KEY). store.js keeps that copy up to date with themeCache().

import { ACCENTS } from './model.js';

export const THEME_CACHE_KEY = 'split-theme';

// { theme: 'light' | 'dark' | null, accent }. Unknown values fall back to
// System and the first accent, so a bad setting can't break the page.
export function themeAttributes(settings = {}) {
  const theme = settings?.theme === 'light' || settings?.theme === 'dark' ? settings.theme : null;
  const accent = ACCENTS.includes(settings?.accent) ? settings.accent : ACCENTS[0];
  return { theme, accent };
}

// What the pre-paint script reads: { theme: 'system' | 'light' | 'dark', accent }.
export function themeCache(settings) {
  const { theme, accent } = themeAttributes(settings);
  return { theme: theme ?? 'system', accent };
}
