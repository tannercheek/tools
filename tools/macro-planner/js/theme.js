// The theme (SPEC §3.8): the three there are, and how one is read from and saved in the core doc.
// Pure: no DOM, so it can be tested in Node. shell.js puts it on the page, and tokens.css has the
// dark values.

// In the control's order.
export const THEMES = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

// Follows the phone's own setting.
export const DEFAULT_THEME = 'system';

// The theme to show. A doc saved before themes has none, and one from a newer version could name
// one this version doesn't have: both follow the system.
export function themeOf(doc) {
  const saved = doc?.settings?.theme;
  return THEMES.some(({ value }) => value === saved) ? saved : DEFAULT_THEME;
}

// A new core doc with the theme; the one passed in stays as it was.
export function setTheme(doc, theme) {
  return { ...doc, settings: { ...doc.settings, theme } };
}
