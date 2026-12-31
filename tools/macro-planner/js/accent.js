// The accent color (SPEC §3.8): the six there are, and how one is read from and saved in the core
// doc. Pure: no DOM, so it can be tested in Node. shell.js puts it on the page, and tokens.css has
// its colors.

// In the picker's order.
export const ACCENTS = [
  { value: 'blue', label: 'Blue' },
  { value: 'violet', label: 'Violet' },
  { value: 'pink', label: 'Pink' },
  { value: 'ocean', label: 'Ocean' },
  { value: 'orange', label: 'Orange' },
  { value: 'black', label: 'Black' },
];

export const DEFAULT_ACCENT = 'blue';

// The accent to show. A doc saved before accents has none, and one from a newer version could name
// one this version doesn't have: both are blue.
export function accentOf(doc) {
  const saved = doc?.settings?.accent;
  return ACCENTS.some(({ value }) => value === saved) ? saved : DEFAULT_ACCENT;
}

// A new core doc with the accent; the one passed in stays as it was.
export function setAccent(doc, accent) {
  return { ...doc, settings: { ...doc.settings, accent } };
}
