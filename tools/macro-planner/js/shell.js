// App shell: header (DESIGN §11) and the fixed bottom tab bar.

import { DEFAULT_ACCENT } from './accent.js';
import { icon } from './icons.js';
import { TABS, hashFor, isPushed, routeLabel, tabFor } from './routes.js';
import { saveThemeCopy } from './store.js';
import { DEFAULT_THEME } from './theme.js';
import { iconButton, iconLink } from './ui/buttons.js';

const todayDateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const monthDayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const spokenDateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

// The brand mark (docs/Playful-design-system.md, App logos), with fills from tokens in style.css,
// so one shape follows the accent. Decorative; the title beside it names the screen.
const LOGO_MARK =
  '<svg class="logo-mark" viewBox="0 0 100 100" aria-hidden="true">' +
  '<rect class="logo-mark__edge" x="6" y="12" width="40" height="84" rx="12"/>' +
  '<rect class="logo-mark__shape" x="6" y="6" width="40" height="84" rx="12"/>' +
  '<rect class="logo-mark__edge" x="54" y="12" width="40" height="38" rx="12"/>' +
  '<rect class="logo-mark__shape" x="54" y="6" width="40" height="38" rx="12"/>' +
  '<rect class="logo-mark__accent-edge" x="54" y="58" width="40" height="38" rx="12"/>' +
  '<rect class="logo-mark__accent" x="54" y="52" width="40" height="38" rx="12"/>' +
  '</svg>';

// Shows the app in a theme, through tokens.css, and keeps this device's copy of it for the next
// load. System takes the attribute off, so the phone's setting decides.
export function showTheme(theme) {
  const root = document.documentElement;
  if (theme === DEFAULT_THEME) delete root.dataset.theme;
  else root.dataset.theme = theme;
  showBarColor(theme);
  try {
    saveThemeCopy(localStorage, theme);
  } catch (err) {
    // Only the next load's first moment depends on it.
    console.warn('[macro-planner] this device’s copy of the theme didn’t save:', err);
  }
}

// The browser bar's color comes from index.html's two theme-color tags, one for a light phone and
// one for a dark one. A picked theme puts its own color in both; System gives each its own back.
function showBarColor(theme) {
  const tags = [...document.querySelectorAll('meta[name="theme-color"]')];
  for (const tag of tags) tag.dataset.ownColor ??= tag.content;
  const picked = tags.find((tag) => theme !== DEFAULT_THEME && tag.media.includes(theme));
  for (const tag of tags) tag.content = (picked ?? tag).dataset.ownColor;
}

// Recolors the whole app, through the accent tokens (tokens.css). Blue is the tokens' default, so
// it takes the attribute off.
export function showAccent(accent) {
  const root = document.documentElement;
  if (accent === DEFAULT_ACCENT) delete root.dataset.accent;
  else root.dataset.accent = accent;
}

function screenTitle(text) {
  const title = document.createElement('h1');
  title.className = 'screen-title';
  title.textContent = text;
  return title;
}

function span(className) {
  const element = document.createElement('span');
  element.className = className;
  return element;
}

// 'YYYY-MM-DD' as local midnight, for formatting.
function calendarDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

// Today's date switcher (SPEC §3.6): previous and next day around the date stack, whose title is
// a button back to today (DESIGN §11). The Today view drives it: connect() for the taps, show()
// for the date.
function dateSwitcher() {
  const previous = iconButton('chevron-left', 'Previous day');
  const next = iconButton('chevron-right', 'Next day');
  const title = span('date-stack__title');
  const dateLine = span('date-stack__date');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'date-stack__button';
  button.append(title, dateLine);
  const heading = document.createElement('h1');
  heading.className = 'date-stack';
  heading.append(button);
  const element = document.createElement('div');
  element.className = 'date-switcher';
  element.append(previous, heading, next);

  let handlers = {};
  previous.addEventListener('click', () => handlers.onPrevious?.());
  next.addEventListener('click', () => handlers.onNext?.());
  button.addEventListener('click', () => handlers.onToday?.());

  return {
    element,

    // { onPrevious, onNext, onToday }, each called when its control is tapped.
    connect(callbacks) {
      handlers = callbacks;
    },

    // date: 'YYYY-MM-DD'. isToday titles it "Today" rather than the weekday. canGoBack is false
    // at the oldest day kept, which disables previous.
    show({ date, isToday, canGoBack }) {
      const day = calendarDate(date);
      title.textContent = isToday ? 'Today' : weekdayFormat.format(day);
      // The weekday is already the title on any other day.
      dateLine.textContent = (isToday ? todayDateFormat : monthDayFormat).format(day);
      const spoken = spokenDateFormat.format(day);
      button.setAttribute('aria-label', isToday ? `Today, ${spoken}` : `${spoken}, go to today`);
      // A disabled button drops focus, so it moves to the date first.
      if (!canGoBack && document.activeElement === previous) button.focus();
      previous.disabled = !canGoBack;
    },
  };
}

// syncStatus: the header's sync status element (js/sync-status.js). Returns { dateSwitcher } on
// Today, for the view to drive, and {} on every other screen.
export function renderHeader(header, route, { onBack, syncStatus }) {
  const start = document.createElement('div');
  start.className = 'app-header__start';
  const end = document.createElement('div');
  end.className = 'app-header__end';

  const parts = {};
  if (route === 'today') {
    parts.dateSwitcher = dateSwitcher();
    start.append(parts.dateSwitcher.element);
  } else if (isPushed(route)) {
    const back = iconButton('chevron-left', 'Back');
    back.addEventListener('click', onBack);
    start.append(back, screenTitle(routeLabel(route)));
  } else {
    start.append(screenTitle(routeLabel(tabFor(route))));
  }
  // Pushed screens lead with Back instead.
  if (!isPushed(route)) start.insertAdjacentHTML('afterbegin', LOGO_MARK);

  if (syncStatus) end.append(syncStatus);
  if (!isPushed(route)) end.append(iconLink('sliders', 'Settings', hashFor('settings')));

  header.dataset.layout = route === 'today' ? 'today' : isPushed(route) ? 'pushed' : 'tab';
  header.replaceChildren(start, end);
  return parts;
}

// Built once so focus on a tab survives navigation; updateTabBar only moves aria-current.
export function buildTabBar(nav) {
  nav.replaceChildren(
    ...TABS.map((tab) => {
      const link = document.createElement('a');
      link.className = 'tab';
      link.href = hashFor(tab.id);
      link.dataset.route = tab.id;
      link.innerHTML = `${icon(tab.icon)}<span class="tab__label">${tab.label}</span>`;
      return link;
    }),
  );
}

export function updateTabBar(nav, route) {
  nav.hidden = isPushed(route);
  for (const link of nav.querySelectorAll('.tab')) {
    if (link.dataset.route === tabFor(route)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}
