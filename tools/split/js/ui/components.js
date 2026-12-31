// Split — shared UI components (DESIGN §7). Each returns a DOM element;
// styling lives in style.css and uses tokens only. No business rules here:
// callers pass values in and get callbacks out.
//
// Text is always set as text (never parsed as HTML), so names and other
// user input are safe to pass anywhere.

import { icon } from './icons.js';
import { stepValue, parseDecimal, formatTime, formatDistance } from '../units.js';

export { icon };

// ── Element helper ──────────────────────────────────────────────────

// h('button', { class: 'btn', onClick }, 'Save', icon('check'))
//   class:  a string, or an array (falsy entries dropped)
//   onX:    an event listener
//   others: attributes (true → present, false/null/undefined → left out)
// Children may be nodes, strings, numbers, arrays, or null/false (skipped).
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = Array.isArray(value) ? value.filter(Boolean).join(' ') : value;
    else if (/^on[A-Z]/.test(key)) el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  // append() turns strings and numbers into text nodes.
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

// The same for SVG elements. Every prop is an attribute (null and undefined
// are left out), and children are nodes or strings.
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== null && value !== undefined) el.setAttribute(key, value);
  }
  el.append(...children);
  return el;
}

let uid = 0;
export const nextId = (prefix) => `${prefix}-${++uid}`;

// ── Buttons (§7.1) ──────────────────────────────────────────────────

export const BUTTON_VARIANTS = Object.freeze(['primary', 'strong', 'secondary', 'outline', 'quiet', 'danger']);

// variant: one of BUTTON_VARIANTS (Primary: at most one per screen or sheet)
// size:    'sm' (44) | 'lg' (56, the dock) | omitted (52). Quiet is always 44.
// href makes it a link (for navigation); otherwise a <button type="button">.
// disabled keeps it focusable with aria-disabled and ignores clicks.
export function button({
  label, variant = 'secondary', size, icon: iconName, block = false,
  href, onClick, disabled = false, ariaLabel, focusKey,
} = {}) {
  if (!BUTTON_VARIANTS.includes(variant)) throw new Error(`Unknown button variant "${variant}"`);
  const cls = ['btn', `btn--${variant}`, size && `btn--${size}`, block && 'btn--block'];
  const content = [iconName && icon(iconName, 'md'), label && h('span', { class: 'btn__label' }, label)];
  const common = { class: cls, 'aria-label': ariaLabel, 'data-focus-key': focusKey };
  if (href && !disabled) return h('a', { ...common, href }, content);
  return h('button', {
    ...common,
    type: 'button',
    'aria-disabled': disabled ? 'true' : null,
    onClick: (e) => { if (!disabled) onClick?.(e); },
  }, content);
}

// Icon-only button. label is required: it becomes the aria-label.
// variant: 'plain' (a bare glyph) | 'filled' (a white key) | 'primary'
// size:    omitted (44) | 'lg' (56) | 'sm' (a face drawn inside the 44 hit
//          area, like a chip)
// disabled keeps it focusable with aria-disabled and ignores clicks; it can
// be toggled later through the aria-disabled attribute.
export function iconButton({
  icon: iconName, label, variant = 'plain', size, href, onClick, disabled = false, focusKey,
} = {}) {
  if (!label) throw new Error('An icon button needs a label');
  const cls = ['icon-btn', variant !== 'plain' && `icon-btn--${variant}`, size && `icon-btn--${size}`];
  const props = { class: cls, 'aria-label': label, 'data-focus-key': focusKey };
  const svg = icon(iconName, { lg: 'lg', sm: 'sm' }[size]);
  const glyph = size === 'sm' ? h('span', { class: 'icon-btn__face' }, svg) : svg;
  if (href) return h('a', { ...props, href }, glyph);
  return h('button', {
    ...props,
    type: 'button',
    'aria-disabled': disabled ? 'true' : null,
    onClick: (e) => { if (e.currentTarget.getAttribute('aria-disabled') !== 'true') onClick?.(e); },
  }, glyph);
}

// ── Inputs (§7.2) ───────────────────────────────────────────────────

// A labelled text field. numeric: tabular figures and a numeric keypad
// (inputmode 'decimal', or pass inputmode 'numeric' for whole numbers).
// error: what's wrong, shown under the field with an x and read with it.
// Returns the wrapper; the <input> is wrapper.input, and wrapper.setError(
// text | null) shows or clears the error.
export function field({
  label, value = '', placeholder, numeric = false, inputmode, type = 'text',
  name, onInput, onChange, error = null,
} = {}) {
  const id = nextId('field');
  const input = h('input', {
    id, name, type,
    class: ['input', numeric && 'input--num'],
    value: value ?? '',
    placeholder,
    inputmode: inputmode ?? (numeric ? 'decimal' : null),
    autocomplete: 'off',
    onInput: onInput && ((e) => onInput(e.target.value, e)),
    onChange: onChange && ((e) => onChange(e.target.value, e)),
  });
  const wrap = h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, label), input);
  wrap.input = input;
  const errorId = `${id}-error`;
  wrap.setError = (text) => {
    wrap.querySelector('.field__error')?.remove();
    if (!text) {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
      return;
    }
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', errorId);
    wrap.append(h('p', { class: 'field__error', id: errorId }, icon('x', 'xs'), h('span', {}, text)));
  };
  wrap.setError(error);
  return wrap;
}

// An editor page's Name field (routine, workout). The heading follows the
// typing; the name saves when the field is left (or on Enter). Save quietly
// (saveConfig's silent): the heading already shows it, and a re-render
// would replace whatever was tapped to leave the field. Afterwards the
// field and heading show the saved name, so a blank one is put back.
//   heading:       the element showing the name (the screen title)
//   saved():       the name as saved now
//   onSave(value): save the typed value (the caller cleans and checks it)
export function pageNameField({ value, placeholder, heading, saved, onSave, focusKey } = {}) {
  const wrap = field({
    label: 'Name',
    value,
    placeholder,
    onInput: (v) => { heading.textContent = v.trim() || saved(); },
    onChange: (v, e) => {
      onSave(v);
      e.target.value = saved();
      heading.textContent = saved();
    },
  });
  const { input } = wrap;
  input.dataset.focusKey = focusKey;
  input.setAttribute('autocapitalize', 'sentences');
  input.setAttribute('enterkeyhint', 'done');
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  return wrap;
}

// ── Stepper (§7.3) ──────────────────────────────────────────────────

// Quick-adjust chips under a stepper (DESIGN §7.3).
export const QUICK_STEPS = Object.freeze({
  lb: Object.freeze([-5, 2.5, 5, 10]),
  kg: Object.freeze([-2.5, 1.25, 2.5, 5]),
  time: Object.freeze([-15, 15, 30]),
});

const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);

// [−] value unit [+], with optional quick chips below. Tapping the value
// turns it into a numeric input (Enter or leaving commits, Esc cancels).
//   name:   what it holds, for screen readers ("weight")
//   value:  a number, or null for blank (shown as —)
//   format: number → display text (default String)
//   parse:  typed text → number or null (default parseDecimal); it must
//           read back what format writes, since editing starts from that
//   quick:  deltas for the chips, e.g. QUICK_STEPS.lb
//   quickUnit: the chips' unit for screen readers, when the value has
//           none of its own ("seconds" for a time)
//   focusKey: keeps focus on the same button across a re-render (a stepper
//           that saves on each change, as in Settings)
// onChange(value) fires with each new value; the stepper updates itself.
// Returns the wrapper: getValue() reads the value, setValue(v) changes it
// without firing onChange.
export function stepper({
  label, name = label, value = null, unit, step = 1, min = 0, max = Infinity,
  quick, quickUnit = unit, format = String, parse = parseDecimal, inputmode = 'decimal', onChange, focusKey,
} = {}) {
  let current = value;
  const show = (v) => (v === null || v === undefined ? '—' : format(v));

  const num = h('span', { class: 'stepper__num num' });
  const key = (part) => focusKey && `${focusKey}-${part}`;
  const valueBtn = h('button', { type: 'button', class: 'stepper__value', 'data-focus-key': key('value'), onClick: edit },
    num, unit && h('span', { class: 'unit stepper__unit' }, unit));
  const box = h('div', { class: 'stepper' },
    h('button', { type: 'button', class: 'stepper__btn', 'aria-label': `Decrease ${name}`, 'data-focus-key': key('dec'), onClick: () => set(stepValue(current, -step, { min, max })) }, icon('minus')),
    valueBtn,
    h('button', { type: 'button', class: 'stepper__btn', 'aria-label': `Increase ${name}`, 'data-focus-key': key('inc'), onClick: () => set(stepValue(current, step, { min, max })) }, icon('plus')));

  function render() {
    num.textContent = show(current);
    valueBtn.setAttribute('aria-label', `${name}, ${show(current)}${unit ? ` ${unit}` : ''}. Edit`);
  }

  function set(next) {
    if (next === current) return;
    current = next;
    render();
    onChange?.(current);
  }

  function edit() {
    const input = h('input', {
      class: 'input input--num stepper__input',
      inputmode,
      value: current === null || current === undefined ? '' : format(current),
      'aria-label': name,
      autocomplete: 'off',
    });
    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      const parsed = commit ? parse(input.value) : null;
      input.replaceWith(valueBtn);
      if (parsed !== null) set(stepValue(parsed, 0, { min, max }));
      valueBtn.focus();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
    valueBtn.replaceWith(input);
    input.focus();
    input.select();
  }

  render();
  const wrap = h('div', { class: 'field' },
    label && h('span', { class: 'field__label', 'aria-hidden': 'true' }, label),
    box,
    quick?.length > 0 && h('div', { class: 'quick-chips' }, quick.map((d) =>
      h('button', { type: 'button', class: 'quick-chip num', 'aria-label': `${d < 0 ? 'Minus' : 'Plus'} ${Math.abs(d)}${quickUnit ? ` ${quickUnit}` : ''}`, onClick: () => set(stepValue(current, d, { min, max })) }, signed(d)))));
  wrap.getValue = () => current;
  wrap.setValue = (v) => { current = v; render(); };
  return wrap;
}

// A quick chip that's an option, not a delta ("Off", "Default (2:00)").
// Selected, it's a selected key with a check. Returns the button; change aria-pressed to
// move the selection without a redraw.
export function quickOption({ label, selected = false, ariaLabel, onClick, focusKey } = {}) {
  return h('button', {
    type: 'button',
    class: 'quick-chip',
    'aria-pressed': String(selected),
    'aria-label': ariaLabel,
    'data-focus-key': focusKey,
    onClick,
  }, icon('check', 'sm'), h('span', {}, label));
}

// ── Effort picker (§7.5) ────────────────────────────────────────────

const EFFORT_NAMES = Object.freeze({ rir: 'Reps in reserve', rpe: 'Rate of perceived exertion' });

// A row of effort values with the scale's name at the left. RIR's six
// values share the width; RPE's nine scroll sideways on one line. Tapping
// the selected value deselects it, unless `required` (a target always has
// a value).
//   scale:    'rir' | 'rpe'
//   values:   the values in order (session.EFFORT_VALUES[scale])
//   selected: the selected value, or null
//   format:   value → text ("5+")
//   center:   the value to centre when nothing is selected (RPE: 8.5, so
//             7–10 show)
// onChange(value | null) fires on each tap; the picker updates itself.
export function effortPicker({
  scale, values, selected = null, format = String, center, required = false, onChange, focusKey,
} = {}) {
  let current = selected;
  const label = scale.toUpperCase();
  const pills = values.map((v) => h('button', {
    type: 'button',
    class: 'pick__value num',
    'aria-label': `${label} ${format(v).replace('+', ' or more')}`,
    'data-focus-key': focusKey && `${focusKey}-${v}`,
    onClick: () => {
      if (required && current === v) return;
      current = current === v ? null : v;
      paint();
      onChange?.(current);
    },
  }, format(v)));

  function paint() {
    pills.forEach((pill, i) => pill.setAttribute('aria-pressed', values[i] === current ? 'true' : 'false'));
  }
  paint();

  const scrolls = scale === 'rpe';
  const track = h('div', { class: ['pick__values', scrolls && 'pick__values--scroll'] }, pills);
  if (scrolls) {
    // Once it's on screen: centre the selected value, or `center`.
    requestAnimationFrame(() => {
      const pill = pills[values.indexOf(current ?? center)];
      if (!pill || !track.isConnected) return;
      track.scrollLeft = pill.offsetLeft - (track.clientWidth - pill.offsetWidth) / 2;
    });
  }
  return h('div', { class: 'pick', role: 'group', 'aria-label': EFFORT_NAMES[scale] },
    h('span', { class: 'pick__label', 'aria-hidden': 'true' }, label),
    track);
}

// ── Segmented control (§7.4) ────────────────────────────────────────

// A radio group. Arrow keys move and select, as in a native one; only the
// selected segment is in the tab order.
//   label:   the group's name for screen readers (shown above when visible)
//   options: [{ value, label, name? }]; name is the segment's accessible
//            name when it says more than the label ("Month, 30-day
//            average"). It starts with the label, so voice control works.
//   value:   the selected value
//   focusKey: a prefix for the segments' focus keys, so focus survives a
//            re-render caused by onChange (Settings)
//   slides:  which of the two looks it has. A control that switches what's
//            shown below it slides: a track with a pill that moves to the
//            chosen segment. One that sets a value is a row of keys, the
//            chosen one a selected key.
//   size:    'sm' for the compact control that sits in a label row, on
//            calm screens only (§7.4 [11])
//   labelledBy: the id of a label already on screen (a section label).
//            The group is named by it and has no label of its own.
// onChange(value) fires on each change; the control updates itself.
// Returns the wrapper (with labelledBy, the group itself);
// .getValue() reads the current value.
export function segmented({
  label, options = [], value, visibleLabel = true, onChange, focusKey, slides = false, size, labelledBy,
} = {}) {
  let current = value;
  const labelId = labelledBy ?? nextId('seg');
  const pill = slides ? h('span', { class: 'seg__pill', 'aria-hidden': 'true' }) : null;
  const segs = options.map((o) => h('button', {
    type: 'button',
    class: ['seg', slides ? 'seg--slides' : 'seg--key'],
    role: 'radio',
    'aria-label': o.name,
    'data-focus-key': focusKey && `${focusKey}-${o.value}`,
    onClick: () => select(o.value),
    onKeydown: (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const i = options.findIndex((x) => x.value === current);
      const next = options[(i + step + options.length) % options.length];
      // Focus first: onChange may re-render, and the new segment's focus
      // key is what brings focus back.
      segs[options.indexOf(next)].focus();
      select(next.value);
    },
  }, o.label));

  function paint() {
    segs.forEach((seg, i) => {
      const on = options[i].value === current;
      seg.setAttribute('aria-checked', on ? 'true' : 'false');
      seg.tabIndex = on || (current === undefined && i === 0) ? 0 : -1;
      // Inside the chosen segment, the pill always has its size and place.
      if (on && pill) seg.append(pill);
    });
  }

  function select(next) {
    if (next === current) return;
    const from = pill?.isConnected ? pillPlace(pill) : null;
    current = next;
    paint();
    onChange?.(current);
    if (from) slidePill(segs[options.findIndex((o) => o.value === current)], from);
  }

  paint();
  const group = h('div', {
    class: ['segmented', slides && 'segmented--slides', size === 'sm' && 'segmented--sm'],
    role: 'radiogroup',
    'aria-labelledby': labelId,
  }, segs);
  if (labelledBy) {
    group.getValue = () => current;
    return group;
  }
  const wrap = h('div', { class: 'field' },
    h('span', { class: ['field__label', !visibleLabel && 'visually-hidden'], id: labelId }, label),
    group);
  wrap.getValue = () => current;
  return wrap;
}

// Where a pill is now, mid-slide included, from its control's left edge.
function pillPlace(pill) {
  const { left, width } = pill.getBoundingClientRect();
  return { left: left - pill.closest('.segmented').getBoundingClientRect().left, width };
}

// Slide the pill in a segment there from its old place. onChange may have
// drawn the whole screen again (Stats): the segment is then a new one, found
// by its focus key, as app.js finds it to put focus back.
function slidePill(seg, from) {
  const key = seg.dataset.focusKey;
  const shown = seg.isConnected || !key ? seg : document.querySelector(`[data-focus-key="${CSS.escape(key)}"]`);
  const pill = shown?.querySelector('.seg__pill');
  if (!pill) return;
  // Off while measuring, and so the animation starts again on a reused pill.
  pill.classList.remove('seg__pill--moved');
  pill.style.setProperty('--from-x', `${from.left - pillPlace(pill).left}px`);
  pill.style.setProperty('--from-w', `${from.width}px`);
  pill.classList.add('seg__pill--moved');
}

// ── Switch (§7.6) ───────────────────────────────────────────────────

// A bare switch with its own 44px target, for a list row's trailing edge
// (the Plan list's Active). Thumb position is the non-colour cue.
//   label: the accessible name ("Active: Greyskull")
// onChange(checked) fires on each tap; the switch updates itself.
export function switchControl({ label, checked = false, onChange, focusKey } = {}) {
  if (!label) throw new Error('A switch needs a label');
  let on = checked;
  const btn = h('button', {
    type: 'button',
    class: 'switch',
    role: 'switch',
    'aria-checked': on ? 'true' : 'false',
    'aria-label': label,
    'data-focus-key': focusKey,
    onClick: () => {
      on = !on;
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      onChange?.(on);
    },
  }, h('span', { class: 'switch__track', 'aria-hidden': 'true' }, h('span', { class: 'switch__thumb' })));
  return btn;
}

// A switch tile (§7.6): the whole row is the switch, label at the left.
// onChange(checked) fires on each tap; the row updates itself.
export function switchRow({ label, checked = false, onChange, focusKey } = {}) {
  let on = checked;
  const btn = h('button', {
    type: 'button',
    class: 'switch switch-row',
    role: 'switch',
    'aria-checked': on ? 'true' : 'false',
    'data-focus-key': focusKey,
    onClick: () => {
      on = !on;
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      onChange?.(on);
    },
  },
  h('span', { class: 'switch-row__label' }, label),
  h('span', { class: 'switch__track', 'aria-hidden': 'true' }, h('span', { class: 'switch__thumb' })));
  return btn;
}

// ── Chips and tags (§7.7) ───────────────────────────────────────────

// A filter chip: a 44px key. multi adds the leading
// check when selected. count (optional) follows the label, in tabular figures.
export function chip({ label, count, selected = false, multi = false, onClick, ariaLabel, focusKey } = {}) {
  return h('button', {
    type: 'button',
    class: 'chip',
    'aria-pressed': selected ? 'true' : 'false',
    'aria-label': ariaLabel,
    'data-focus-key': focusKey,
    onClick,
  }, h('span', { class: 'chip__face' },
    multi && selected && icon('check', 'sm'),
    h('span', {}, label),
    count !== undefined && count !== null && h('span', { class: 'chip__count num' }, count)));
}

// Chips in one line that scrolls sideways (never wraps, DESIGN §5.4).
// wrap: true only for the New exercise form's muscle chips.
export function chipRow(chips, { label, wrap = false } = {}) {
  return h('div', { class: ['chip-row', wrap && 'chip-row--wrap'], role: 'group', 'aria-label': label }, chips);
}

// A tag (not interactive). tone: 'neutral' | 'now' (up next) | 'pr'.
// num: tabular figures.
export function tag({ text, tone = 'neutral', icon: iconName, num = false, small = false } = {}) {
  return h('span', { class: ['tag', `tag--${tone}`, num && 'num', small && 'tag--sm'] },
    iconName && icon(iconName, 'xs'), text);
}

// ── Cardio line (DESIGN §8 Train [11], Plan [15]) ───────────────────

// "Run · 30:00 · 5 km · last Sep 26": a cardio-only workout's exercise and
// target, read the same on its Train card and its Plan row. The time and
// distance are values (mono, unit in Geist; DESIGN §4.3). Only the
// exercise name truncates; numbers never do (§4.4).
//   target:    session.cardioTarget's { exercise, seconds, distance, distanceUnit }
//   tag:       the element ('p' on Train, 'span' in a row)
//   className: the wrapper's own classes (its type size and colour)
//   extra:     text after the target ("last Sep 26"), or null
export function cardioLine({ exercise, seconds, distance, distanceUnit }, { tag = 'p', className, extra = null } = {}) {
  // Each dot stays with the part before it, so a line that wraps never
  // starts with one.
  const parts = [
    seconds !== null && [h('span', { class: 'num' }, formatTime(seconds))],
    distance !== null && [h('span', { class: 'num' }, formatDistance(distance)), h('span', { class: 'unit' }, distanceUnit)],
    extra && [extra],
  ].filter(Boolean);
  return h(tag, { class: ['cardio-line', className] },
    h('span', { class: 'cardio-line__exercise' }, exercise.name),
    parts.length > 0 && h('span', { class: 'cardio-line__part' }, ' · '),
    parts.map((children, i) => h('span', { class: 'cardio-line__part' },
      children, i < parts.length - 1 && ' · ')));
}

// ── Cards, lists and section labels (§7.8) ──────────────────────────

// A card. current: the stronger border; empty: dashed, transparent;
// dense: --card-pad-dense. className: extra classes for the caller's layout.
export function card({ current = false, empty = false, dense = false, tag: tagName = 'div', className } = {}, ...children) {
  return h(tagName, { class: ['card', current && 'card--current', empty && 'card--empty', dense && 'card--dense', className] }, children);
}

// A list. Rows that link or act are keys, a gap apart; rows that only show
// something share one flat gray panel (style.css).
export function list(rows, { label } = {}) {
  return h('ul', { class: 'list', 'aria-label': label }, rows.map((row) => h('li', {}, row)));
}

// One list row: [icon tile] title / sub [trailing] [chevron].
// href → <a>, onClick → <button>, neither → a plain row.
// trailing: a string (tabular value) or a node. chevron defaults to on for
// rows that navigate.
export function listRow({ title, sub, icon: iconName, trailing, href, onClick, chevron = Boolean(href), focusKey } = {}) {
  const content = [
    iconName && h('span', { class: 'row__tile' }, icon(iconName)),
    h('span', { class: 'row__text' },
      h('span', { class: 'row__title' }, title),
      sub && h('span', { class: 'row__sub' }, sub)),
    typeof trailing === 'string' || typeof trailing === 'number'
      ? h('span', { class: 'row__trail num' }, trailing)
      : trailing,
    chevron && h('span', { class: 'row__chev' }, icon('chevron-right', 'md')),
  ];
  const props = { class: 'row', 'data-focus-key': focusKey };
  if (href) return h('a', { ...props, href }, content);
  if (onClick) return h('button', { ...props, type: 'button', onClick }, content);
  return h('div', props, content);
}

// A section label (sentence case) with an optional trailing count (tabular)
// or node (e.g. a Quiet "See all").
// id: the heading's id, for a trailing control named by it.
export function sectionLabel(text, trailing, { id } = {}) {
  return h('div', { class: 'section-label' },
    h('h2', { class: 'label', id }, text),
    typeof trailing === 'string' || typeof trailing === 'number'
      ? h('span', { class: 'section-label__count num' }, trailing)
      : trailing);
}

// ── Sideways rows of cards (§5.4) ───────────────────────────────────

// Cards in one line that scrolls sideways and snaps, plus a position count
// (`2 / 4`) and scroll buttons. Returns { row, nav }: put nav in the row's
// section label. CSS shows nav only on screens wider than the app column,
// where each card fills the row; it's hidden while the row fits or has one
// card, and each end's button is disabled there.
//   items:   card nodes, one per list item
//   label:   the row's accessible name ("Upper/Lower")
//   back / forward: the buttons' aria-labels
//   focusKey: a prefix for the buttons' focus keys
export function rail(items, { label, back, forward, focusKey } = {}) {
  const row = h('ul', { class: 'rail', 'aria-label': label }, items.map((item) => h('li', {}, item)));
  const step = (dir) => {
    const first = row.firstElementChild;
    if (!first) return;
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollBy({ left: dir * (first.getBoundingClientRect().width + gap), behavior: reduce ? 'auto' : 'smooth' });
  };
  const prev = iconButton({
    icon: 'chevron-left', label: back, variant: 'filled', size: 'sm', disabled: true,
    onClick: () => step(-1), focusKey: focusKey && `${focusKey}-back`,
  });
  const next = iconButton({
    icon: 'chevron-right', label: forward, variant: 'filled', size: 'sm',
    onClick: () => step(1), focusKey: focusKey && `${focusKey}-forward`,
  });
  // aria-hidden: the list already says how many cards it has, and a live
  // count on every scroll would be noise.
  const count = h('span', { class: 'section-label__count num rail__count', 'aria-hidden': 'true' });
  const nav = h('div', { class: 'rail__nav', hidden: true }, count, prev, next);

  // The card in view is the one whose start is nearest the row's start.
  // Offsets are taken from the first card, so the row's padding and its
  // offset parent drop out. A pixel of slack absorbs sub-pixel scroll
  // positions.
  const update = () => {
    const cards = row.children;
    const max = row.scrollWidth - row.clientWidth;
    nav.hidden = cards.length < 2 || max <= 1;
    prev.setAttribute('aria-disabled', row.scrollLeft <= 1 ? 'true' : 'false');
    next.setAttribute('aria-disabled', row.scrollLeft >= max - 1 ? 'true' : 'false');
    if (cards.length === 0) return;
    const origin = cards[0].offsetLeft;
    let current = 0;
    let nearest = Infinity;
    for (let i = 0; i < cards.length; i++) {
      const distance = Math.abs(cards[i].offsetLeft - origin - row.scrollLeft);
      if (distance < nearest) { nearest = distance; current = i; }
    }
    count.textContent = `${current + 1} / ${cards.length}`;
  };
  row.addEventListener('scroll', update, { passive: true });
  // Fires once the row is laid out, and again whenever its size changes.
  // Once the row has left the page, nothing holds the observer, so it goes
  // with it.
  if (typeof ResizeObserver === 'function') new ResizeObserver(update).observe(row);
  return { row, nav };
}

// ── Empty state (§7.18) ─────────────────────────────────────────────

// action: { label, href } or { label, onClick }, shown as a 44px Secondary.
export function emptyState({ title, line, action } = {}) {
  return card({ empty: true },
    h('p', { class: 'empty__title' }, title),
    line && h('p', { class: 'empty__line' }, line),
    action && button({ ...action, variant: 'secondary', size: 'sm' }));
}

// ── Live region (§7.14) ─────────────────────────────────────────────

// One polite live region for the whole app. It lives on <body>, outside the
// re-rendered screen, so an announcement isn't lost when the DOM is
// replaced right after it (a set logged, a routine moved).
let live = null;

export function announce(text) {
  if (!live) {
    live = h('div', { class: 'visually-hidden', role: 'status', 'aria-live': 'polite' });
    document.body.append(live);
  }
  live.textContent = '';
  // A fresh text node after clearing makes screen readers repeat a phrase.
  requestAnimationFrame(() => { live.textContent = text; });
}

// ── Sheets (§7.10) ──────────────────────────────────────────────────

// A bottom sheet on <dialog> + showModal(): focus is trapped, Esc or a tap
// on the scrim cancels. Focus goes back to the opener when it closes.
//   title:        the heading
//   back:         onClick for a back button before the title (optional)
//   actions:      nodes in the header before the × (e.g. a Quiet "New")
//   content:      nodes for the body (it scrolls)
//   footer:       nodes pinned at the bottom (the sheet's Primary)
//   closeButton:  show the × in the header (default true)
//   initialFocus: (dialog) → element to focus first. Never a text field,
//                 except in a name sheet (§7.10 [15]): the keyboard comes
//                 up only when one is tapped. Without it, showModal()
//                 focuses the first control, a header button.
//   onClose(result): after the sheet has gone; result is what close() got,
//                    or undefined for Esc / scrim / ×
// Returns { dialog, close(result), show(view) }. show() swaps the title,
// back, actions, content and footer in place, for a sheet with more than
// one view (the Library's New exercise form).
export function openSheet({ closeButton = true, initialFocus, onClose, className, ...view } = {}) {
  const opener = document.activeElement;
  const titleId = nextId('sheet-title');
  let closed = false;

  const head = h('div', { class: 'sheet__head' });
  const body = h('div', { class: 'sheet__content' });
  const foot = h('div', { class: 'sheet__foot' });
  const dialog = h('dialog', { class: ['sheet', className], 'aria-labelledby': titleId },
    h('div', { class: 'sheet__inner' },
      h('div', { class: 'sheet__grabber', 'aria-hidden': 'true' }),
      head, body, foot));

  function show({ title, back, actions = [], content = [], footer = [] } = {}) {
    head.replaceChildren(...[
      back && iconButton({ icon: 'chevron-left', label: 'Back', variant: 'filled', onClick: back }),
      h('h2', { class: 'sheet__title', id: titleId }, title),
      h('div', { class: 'sheet__actions' }, actions,
        closeButton && iconButton({ icon: 'x', label: 'Close', variant: 'filled', focusKey: 'sheet-close', onClick: () => close() })),
    ].filter(Boolean));
    body.replaceChildren(...[content].flat(Infinity).filter(Boolean));
    body.scrollTop = 0;
    foot.replaceChildren(...[footer].flat(Infinity).filter(Boolean));
  }
  show(view);

  // Above the on-screen keyboard (§7.10 [15]): --kb-inset is the
  // keyboard's height, measured from visualViewport while the sheet is
  // open. A runtime measurement, not a design value. No visualViewport:
  // nothing is set and the sheet sits at the bottom as before.
  const viewport = window.visualViewport;
  function fitKeyboard() {
    const inset = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
    dialog.style.setProperty('--kb-inset', `${inset}px`);
  }
  if (viewport) {
    viewport.addEventListener('resize', fitKeyboard);
    viewport.addEventListener('scroll', fitKeyboard);
    fitKeyboard();
  }

  function finish(result) {
    if (closed) return;
    closed = true;
    if (viewport) {
      viewport.removeEventListener('resize', fitKeyboard);
      viewport.removeEventListener('scroll', fitKeyboard);
    }
    if (dialog.open) dialog.close();
    dialog.remove();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    onClose?.(result);
  }

  function close(result) {
    if (closed) return;
    // Closed before the slide-in started: nothing to animate.
    if (!dialog.classList.contains('is-open')) { finish(result); return; }
    dialog.classList.remove('is-open');
    // Wait for the slide-out; the timer covers a transition that never runs.
    const ms = parseFloat(getComputedStyle(dialog).transitionDuration) * 1000 || 0;
    const timer = setTimeout(() => finish(result), ms + 50);
    dialog.addEventListener('transitionend', (e) => {
      if (e.target === dialog && e.propertyName === 'transform' && !e.pseudoElement) {
        clearTimeout(timer);
        finish(result);
      }
    });
  }

  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });   // Esc
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); }); // scrim
  dialog.addEventListener('close', () => finish());                           // forced close

  document.body.append(dialog);
  dialog.showModal();
  initialFocus?.(dialog)?.focus();
  // Two frames, so the closed position paints before the slide-in starts.
  requestAnimationFrame(() => requestAnimationFrame(() => dialog.classList.add('is-open')));
  return { dialog, close, show };
}

// An action sheet (the ⋯ menus): a key per action, each an icon and a
// label. Destructive ones go last and read in --danger.
//   actions: [{ id, label, icon, danger?, disabled? }]
// Resolves the chosen action's id, or null when cancelled.
export function actionSheet({ title, actions = [] } = {}) {
  return new Promise((resolve) => {
    let sheet;
    const rows = actions.map(({ id, label, icon: iconName, danger = false, disabled = false }) =>
      h('button', {
        type: 'button',
        class: ['row', 'action-row', danger && 'action-row--danger'],
        'aria-disabled': disabled ? 'true' : null,
        onClick: () => { if (!disabled) sheet.close(id); },
      }, icon(iconName), h('span', { class: 'row__title' }, label)));
    sheet = openSheet({
      title,
      className: 'sheet--actions',
      content: [list(rows)],
      onClose: (result) => resolve(result ?? null),
    });
  });
}

// The in-page confirmation sheet, replacing every browser dialog.
//   title:   the question ("Discard this workout?")
//   line:    one line of consequence ("16 logged sets will be lost.")
//   confirm: the verb ("Discard")
//   cancel:  the safe choice ("Cancel" or "Keep going")
//   tone:    'danger' (default) or 'primary' (e.g. Finish with sets not done)
//   extra:   nodes under the line that don't close the sheet (Keep
//            history's Export)
// Resolves true for confirm; false for cancel, Esc or a tap on the scrim.
// Focus starts on the safe button.
export function confirmSheet({ title, line, confirm, cancel = 'Cancel', tone = 'danger', extra = [] } = {}) {
  return new Promise((resolve) => {
    let sheet;
    const safe = button({ label: cancel, variant: 'secondary', block: true, onClick: () => sheet.close(false) });
    sheet = openSheet({
      title,
      className: 'sheet--confirm',
      closeButton: false,
      content: [line && h('p', { class: 'sheet__line' }, line), extra],
      footer: [
        button({ label: confirm, variant: tone, block: true, onClick: () => sheet.close(true) }),
        safe,
      ],
      initialFocus: () => safe,
      onClose: (result) => resolve(result === true),
    });
  });
}

// A sheet with one text field and a Primary, for naming things (New
// routine, Add workout, Rename). Enter saves too.
//   valid(value): whether the Primary is enabled (the caller's rule)
// Resolves the typed value as is (the caller cleans it), or null when
// cancelled. Focus starts in the field.
export function nameSheet({
  title, label = 'Name', value = '', placeholder, confirm = 'Save', valid = () => true,
} = {}) {
  return new Promise((resolve) => {
    let sheet;
    let current = value;
    const saveSlot = h('div', { class: 'slot' });
    const submit = () => { if (valid(current)) sheet.close({ value: current }); };
    const renderSave = () => saveSlot.replaceChildren(button({
      label: confirm, variant: 'primary', block: true, disabled: !valid(current), onClick: submit,
    }));
    const nameField = field({ label, value, placeholder, onInput: (v) => { current = v; renderSave(); } });
    const { input } = nameField;
    input.setAttribute('autocapitalize', 'sentences');
    input.setAttribute('enterkeyhint', 'done');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    renderSave();
    sheet = openSheet({
      title,
      className: 'sheet--name',
      content: [h('div', { class: 'form' }, nameField)],
      footer: [saveSlot],
      initialFocus: () => input,
      onClose: (result) => resolve(result ? result.value : null),
    });
    // Ready to retype or edit the end, whichever is wanted.
    input.select();
  });
}

// ── Shell: screen headers and the tab bar (§5.2, §7.9) ──────────────

// The title block. back: href for a pushed screen's back button (top left).
// action: a node for the top right (e.g. the Settings icon button).
// truncateKicker: keep the kicker on one line with an ellipsis (Plan's
// editors, where it holds a routine name); other kickers wrap.
// sub: a line under the title (Train's date, DESIGN §8 Train [15]), so the
// title sits at the same height as tab screens with nothing above it.
export function screenHeader({ title, kicker, sub, back, action, truncateKicker = false } = {}) {
  const kickerLine = kicker
    && h('p', { class: ['screen-head__kicker', truncateKicker && 'screen-head__kicker--truncate'] }, kicker);
  const heading = h('h1', { class: 'screen-head__title' }, title);
  const subLine = sub && h('p', { class: 'screen-head__sub' }, sub);
  // Tab screen with a sub line: the action shares a row with the title
  // alone, so it centres on the title, not on the title and sub together.
  if (sub && !back) {
    return h('header', { class: 'screen-head' },
      h('div', { class: 'screen-head__titles' },
        kickerLine,
        h('div', { class: 'screen-head__row screen-head__row--title' }, heading, action),
        subLine));
  }
  const titles = h('div', { class: 'screen-head__titles' }, kickerLine, heading, subLine);
  // Pushed: [back … action] above the title. Tab screen: title … action.
  if (back) {
    return h('header', { class: 'screen-head' },
      h('div', { class: 'screen-head__bar' },
        iconButton({ icon: 'chevron-left', label: 'Back', variant: 'filled', href: back, focusKey: 'back' }),
        action),
      titles);
  }
  return h('header', { class: 'screen-head' }, h('div', { class: 'screen-head__row' }, titles, action));
}

// The floating tab bar. tabs: [{ id, label, icon, href }]; active: the id
// of the current tab, or null.
export function tabBar(tabs, active) {
  return h('nav', { class: 'tabbar', 'aria-label': 'Main' },
    tabs.map(({ id, label, icon: iconName, href }) =>
      h('a', { class: 'tab', href, 'aria-current': id === active ? 'page' : null, 'data-focus-key': `tab-${id}` },
        icon(iconName, 'lg'),
        h('span', { class: 'tab__label' }, label))));
}
