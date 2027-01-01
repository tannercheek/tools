# Macro Planner — Design

How Macro Planner's screens and components look and behave. The look itself comes from **`docs/Playful-design-system.md`** (version 2), the style all the Average Labs apps share, and every value is in **`tokens.css`**. This file says how that style is applied here, and covers what the design system leaves out.

**Which one decides:**

- **The look:** the design system. Its colours, type, spacing, edges and icons aren't repeated here, so read both before building UI.
- **Structure, order, controls and copy:** the app as built, described here and in `SPEC.md`. The design system's Macro Planner screens are a reference for the style only. They show things this app doesn't have, like a "Meals" heading and an "eaten" check, so don't add them.
- **Settled differences from the design system:** segments that switch what's on screen slide (§9), the accent picker has no "Paid" locks (§9), and there's a provisional dark theme (§2).

**Never hard-code a colour, size, space, radius, shadow, duration or easing.** If a value you need is missing, add a token first, then use it.

Stack: vanilla HTML/CSS/JS, no frameworks. Rings and charts are hand-written inline SVG. The theme, the accent and reduced motion are all handled in `tokens.css`.

---

## 1. Principles

1. **A thick edge means press me.** Only the thing you tap has the thick bottom edge. If a card holds its own button, the card is flat and the button has the edge. If the whole card is the control, the card has it.
2. **Numbers are the content.** Every screen exists to show a few numbers clearly. They get the heaviest weight and the largest size, and sit on flat gray panels with no outline.
3. **Black, white and gray first.** One accent, picked in Settings, means "now" or "selected". Green and red are only for results. Food emoji are the bright part of the screen.
4. **At most one black button per screen or sheet.** Everything else you press is a white key.
5. **One idea per card.** Each card or panel answers one question. When in doubt, split it or cut content.
6. **Fun to tap, calm at rest.** Motion happens only in response to a tap. Nothing loops, pulses or animates on load.
7. **Never colour alone.** Every mark has a label, a letter, a shape or an icon that says the same thing.
8. **Native-ready.** Use patterns with a direct iOS equivalent: tab bar, bottom sheets, segmented controls and list rows. Avoid hover-only behaviour, custom scrollbars and web-only idioms.

---

## 2. Colour

The palette and what each colour means are in the design system, under "Color". `tokens.css` has those colours under their own names (`--ink`, `--fill`, `--accent`, …), and the app's names point at them. Use the app's name where there is one, since some of them change on the dark theme.

### Roles
| Token | Use for |
|---|---|
| `--color-bg` | Page background, the header, the inside of a field |
| `--color-surface` | Keys, outlined cards, the tab bar, sheets |
| `--color-surface-sunken` (`--fill`) | Information panels, emoji tiles, the sliding segments' track, a pressed bare control |
| `--color-border` | Outlines of rows and cards, dividers, the tab bar's top line |
| `--color-border-strong` | Outlines of keys and fields. The same gray as `--color-border` |
| `--edge` | The thick bottom edge of a white key |
| `--color-border-dashed` | Dashed outlines: flex and empty slots, "New tag" |
| `--color-text` | Primary text and **all numbers that matter** |
| `--color-text-2` | Units, eyebrows, helper text, "left" lines, inactive tabs, quiet icons |
| `--color-text-3` | Placeholders. As dark as `--color-text-2`, so they can be read |
| `--color-ink` | Focus rings, a focused field's outline, the sliding pill's outline |
| `--color-btn-face`, `--color-btn-edge`, `--color-on-ink` | The black button: its face, its edge and its label |
| `--color-scrim` | Behind bottom sheets |

### Macros
- **Order is fixed everywhere:** Calories, Protein, Fat, Carbs. This applies to rings, number lines and forms.
- **Macros have no colours of their own.** Their names, or the letters **P**, **F** and **C**, tell them apart. Calories are the "now" number, so their ring is the accent. Protein, fat and carbs are ink.
- Units: "kcal" for calories, "g" for the rest.

### Accent
Six accents, picked in Settings (SPEC §3.8): Blue (the default), Violet, Pink, Ocean, Orange and Black. `data-accent` on the root element picks one, and it's left off for Blue.

- **Always use the tokens:** `--accent`, `--accent-dark` for the edge under it, `--accent-soft` for a selected key's fill, `--accent-text` for words, and `--on-accent` for a mark on top of it.
- **The only places it appears:** the calorie ring, hero and mini; the active tab; a selected key; a switch that's on; the trend's latest point; one block of the logo; and the accent picker's own circles.
- **Never on** the black button, headings, food tiles, an information panel or a result.

### Results
- **Green is for a target that was hit or something done,** always with an icon or a word: Stats' days on target (§7), and a checked food on the grocery list (§8). `--green` is for fills and icons, `--green-dark` for words.
- **Red is for something invalid, failed or about to be deleted.** `--red` outlines a field with an error. `--color-error` (`--red-dark`) is for its message, always with an icon, and `--red-dark` for the label of a button that deletes or removes (§9).
- **Eating over the target isn't a failure.** It's ink, with a full ring and the word "over". A missed day in Stats is a plain gray outline, not red.
- **A warning isn't an error.** It's laid out like one, with a `circle-alert` icon, but stays ink: "Your calorie target is below your BMR of 1,780 kcal."

### Dark theme (provisional)
The design system is light only. Until it covers dark, `tokens.css` has provisional dark values, the same as Split's plus `--on-green`, and the same rules apply.

- **Theme setting** (SPEC §3.8): System, Light or Dark. `data-theme="light"` or `"dark"` on the root element is a picked theme. It's left off for System, which follows `prefers-color-scheme`. `color-scheme` follows the pick too, so native parts like the date picker match.
- **The dark values are in `tokens.css` twice,** once for a dark phone and once for Dark picked. Change both together. A test checks that they match.
- **What changes:** the page is black and surfaces are near-black. The black button turns white with black words, so it's still the loudest thing on the page. The accent is a lighter version of itself (`--accent-night`), with black marks on it.
- **So that dark works,** build with `--color-surface` rather than `--white`, `--color-on-ink` rather than white words, `--accent-text` for words rather than `--accent-dark`, `--on-accent` for marks on the accent, and `--on-green` for a check on green.
- **Browser bar:** the two `theme-color` tags in `index.html` hold hex values, since a meta tag can't read a token. Keep them the same as `--color-bg` in each theme.

---

## 3. Typography

One family, **Geist**, loaded from Google Fonts. `--font-display` and `--font-body` are both Geist. The names still say which job the text does: numbers, titles and labels, or sentences.

**Loud things are `--weight-heavy`, quiet things are `--weight-medium` or `--weight-semibold`.** Numerals are tabular everywhere, set once on the root with `--numeric`. **Sentence case everywhere,** eyebrows included. Nothing is in capitals.

### Type scale: roles

| Role | Size / line | Weight | Tracking | Example |
|---|---|---|---|---|
| Hero number (max **one** per screen) | `5xl` | heavy | hero | "1,260" over "kcal left" |
| Stat number | `4xl` | heavy | tight | "5" of 7 days on target |
| Tab screen title | `title` | heavy | tight | "Plan", "Stats" |
| Pushed screen title | `title-pushed` | heavy | tight | "Settings", beside Back |
| Empty state heading | `empty` | heavy | snug | "No saved meals yet" |
| Day title | `xl` | heavy | snug | "Today", in the header |
| Section title, sheet title | `2xl` | heavy | snug | "Weight", "Dinner · Log" |
| Ring centre, calories | `3xl` | heavy | snug | "1,340" |
| Ring centre, macro | `ring` | heavy | snug | "89" |
| Latest weight | `xl` | heavy | snug | "81.6 kg" |
| Number in a field | `xl` | heavy | normal | "82.6" |
| Black button, accent card title | `btn` | heavy | normal | "Log weigh-in" |
| Row title, field label, mini ring total | `lg` | heavy | normal | "Rice & beef bowl" |
| Key, segment, macro name, text link | `md` | heavy | normal | "Swap", "Protein" |
| Unit in a field, off-plan line | `md` | semibold | normal | "kg" |
| Sentence | `base` | medium | normal | A confirm sheet's message |
| Text in a field | `base` | the browser's own, 400 | normal | A food's name |
| Quiet sentence | `md` | medium | normal | An empty state's sentence, "kcal left" |
| Tag pill | `sm` | heavy | normal | "High protein" |
| Eyebrow | `sm`, on `--line-xs` | semibold | normal | "Breakfast · Swapped" |
| Error or warning | `sm` | semibold | normal | "Enter an amount above 0" |
| Secondary info | `sm` | medium | normal | "101 g left", "P 34" |
| Compact button, active tab | `xs` | heavy | normal | "Weigh in" |
| Inactive tab, accent name, weekday letter | `xs` | semibold | normal | "Plan" |
| Calorie ring sub-label, chart axis | `xs` | medium | normal | "of 2,600" |
| Macro ring unit | `2xs` | semibold | normal | "/190g" |

Each size is a pair: `--font-size-*` with the `--line-*` of the same name.

### Number formatting
- Thousands separator: 2,600. Show kcal and grams as integers. Show bodyweight to one decimal.
- **The unit follows the number, smaller and in `--color-text-2`:** "1,260" then "kcal left".
- **In a line of secondary info, the number that matters is ink and heavy:** "**1,597 kcal** left for flex", "**560 kcal**  P 34  F 28  C 42".
- **Remaining values never go negative.** Write "120 g over" instead of "−120 g left".
- Format as total / target in rings ("89 /190g") and as "N of M" in prose ("5 of the last 7 days").

---

## 4. Spacing and layout

| Gap | Token |
|---|---|
| Page side padding | `--gutter` |
| Between sections (a title and what's under it) | `--section-gap` |
| Between slots, each a name over its card, and between Settings' fields | `--space-4` |
| Between panels, form fields and stacked buttons | `--stack-gap` |
| Between list rows, and between macro tiles | `--row-gap` |
| A label or an eyebrow to what it names | `--space-2` |
| Between keys in one group, like segments | `--key-gap` |
| Inside a row: tile ↔ text ↔ control | `--inline-gap` |
| Information panel padding | `--panel-pad-y` and `--panel-pad-x` |
| Row padding | `--row-pad`, and `--row-pad-end` after its trailing control |
| Empty state padding, the top of a sheet | `--card-pad-lg` |

- **Single column.** On screens wider than `--content-max`, centre the column. The header and the tabs match the column width, while the tab bar's background spans the window. Don't add multi-column layouts at desktop size. The phone layout is the layout.
- **No horizontal scroll at 360px.** Long names truncate with an ellipsis on one line. Number rows use `flex-wrap: wrap`.
- **Layout siblings with flex or grid plus `gap`,** not with margins on children. A pressed key's margin (§5) is the exception.
- Stacking order: header `--z-header`, tab bar `--z-tabbar`, sheets `--z-sheet`. No other z-index values.
- The tab bar's bottom padding is `--tabbar-pad-bottom`, which covers the safe area. Scrollable content gets enough bottom padding to clear the bar, and a control scrolled into view on focus stops clear of the header and the bar. In a sheet or a filter row, it stops far enough from the edge for its whole focus ring to show.

---

## 5. Surfaces and shape

### The four surfaces
Every element is one of these. The recipes are in the design system, under "Shape and edges".

| Surface | How it's built here | Used for |
|---|---|---|
| **Key** | `--color-surface`, a `--border-width` `--color-border-strong` outline, and a `--key-edge-w` bottom in `--edge` | Every button but the black one, rows that are one button, tag pills, segments that set a value, the emoji picker's emoji |
| **Selected key** | `--accent-soft`, an `--accent` outline, an `--accent-dark` bottom, and `--accent-text` words | The chosen segment, tag, unit, category, emoji or meal |
| **Filled key** | A solid colour with its edge drawn inside (`box-shadow: inset`), and `--key-edge-w` of bottom padding so its label is centred on the face | The black button, the accent picker's circles, the emoji tile you tap to change |
| **Flat** | No edge. Either `--color-surface-sunken` with no outline, or a `--color-border` outline | Information panels and emoji tiles. Rows and cards that hold their own controls |

- **Panels that only show numbers** are flat gray: the rings, Plan total, a meal's total, the daily averages, days on target and the weight trend.
- **Dashed** is a flat outline in `--color-border-dashed`, with no fill and no edge, for a place that's still empty: a flex slot, an empty slot, "New tag". It has no edge even when it's a button. Pressing it fills it with `--color-surface-sunken`, and it stays put and stays dashed.
- **Bare controls,** icon buttons in rows and headers and a field's unit button, have no surface until they're pressed (§9).

### Pressed and disabled
- **Pressed:** the edge goes and the key moves down by the edge's height, `--key-drop` on a white key and `--key-edge-w` on a filled one. It gets shorter by that much and a top margin takes up the difference, so nothing around it moves.
- **Disabled:** `--disabled-opacity`, no edge and no press. Its label stays level with the keys beside it.

### Radius and outlines
| Token | For |
|---|---|
| `--radius-panel` | The calorie panel, Plan total, Stats' panels, empty states |
| `--radius-card-lg` | The accent picker's card |
| `--radius-card` | Macro tiles, a meal's total, the off-plan line |
| `--radius-md` | Rows, the black button |
| `--radius-key` | Every other key, fields, tag pills, segments that set a value |
| `--radius-food` | Emoji tiles |
| `--radius-lg` | A sheet's top corners only |
| `--radius-pill` | Switches, sliding segments, circles |

- **Outlines** are always `--border-width`.
- **Focus:** `outline: var(--focus-width) solid var(--color-ink); outline-offset: var(--focus-offset)`, on `:focus-visible` only. A field shows focus with its own outline instead (§10).
- **Edges are never blurred.** There are no other shadows.

### Bottom sheets
- **Panel:** `--color-surface` with a `--color-border` outline on the top and sides and `--radius-lg` top corners, as wide as the column at most. It stops `--header-h` short of the top of the screen and scrolls inside itself. The page behind it doesn't scroll.
- **Order:** the title, then the content, `--stack-gap` apart. There's no close button: tapping the scrim or pressing Escape closes it.
- **Full height:** the sheets that search or switch between panes (Log, Swap, Add food and Plan's slot sheet) are always full height, so they don't resize as their content changes.
- **Focus:** it starts on the panel, so no keyboard opens unasked, unless the sheet is there for typing. Tab stays in the sheet, and focus goes back to what opened it.
- **Confirm sheet:** a title that asks, one sentence on what will happen, the action with an explicit verb ("Delete meal"), then Cancel. Focus starts on Cancel, so a stray Enter never confirms. An action that deletes or removes is a white key with a red label (§9). Any other, like "Replace weigh-in", is the black button.
- How each sheet is laid out is in §8, the keyboard is in §10, and the motion is in §14.

---

## 6. Rings

All rings are inline SVG with `viewBox="0 0 100 100"`, rotated −90° so progress starts at 12 o'clock.

```
r = 50 − stroke / 2            circumference C = 2πr
track: circle, stroke = --ring-track
arc:   circle, stroke = --ring-kcal for calories, --ring-macro for the rest,
       stroke-linecap: round, stroke-dasharray: 2C 2C,
       stroke-dashoffset: C × (2 − min(total / target, 1))
```

- **Why the doubled dash:** `--ease-spring` overshoots by about 10%. With dashes and gaps twice the circumference, an arc that springs past full stays full instead of opening a gap at 12 o'clock.

| Ring | Size | Stroke | Where |
|---|---|---|---|
| Hero | `--ring-hero-size` | `--ring-hero-stroke` | Calories on Today, on one panel |
| Macro | `--ring-macro-size` | `--ring-macro-stroke` | Protein, Fat and Carbs on Today, a gray tile each, three across |
| Mini | `--ring-mini-size` | `--ring-mini-stroke` | Four in a row on one panel, calories first: Plan total and Stats' daily averages |

The stroke tokens are in the viewBox's units, not px.

- **The SVG is `aria-hidden="true"`.** The label and numbers beside it are real text. The container's accessible name reads like "Protein, 89 of 190 grams, 101 left".
- **Hero:** the day's total over "of 2,600" in the centre. Beside the ring, "Calories", then what's left as the hero number, then "kcal left".
- **Macro:** the total over "/190g" in the centre. Below the ring, the macro's name, then "N g left" or "N g over".
- **Mini rings** have no centre text. Under each: the macro name, the total, then "of N g", or "N g over" once over target. Calories go without a unit there, so four fit at 360px. On Stats the total is the daily average; "of target" suits days already over better than what's left.
- **Plan total** has one line under its rings: "**1,597 kcal** left for flex", or "left" with no flex slot. Over the target it's "Nothing left for flex", or no line with no flex slot, since the Calories ring already says "over".
- **Over target:** the arc stays full and the text switches to "over", in the same colours. Don't use a second lap, a colour change or a warning colour.
- **Zero:** show the track only. Don't draw a rounded-cap dot at 0%.
- **No targets yet:** tracks only, with one link under them (§13).
- **Animate only `stroke-dashoffset`:** `transition: stroke-dashoffset var(--dur-ring) var(--ease-spring)`.

---

## 7. Charts (Stats)

Each of Stats' parts is one flat gray panel. The design system doesn't cover charts, so this section is their spec.

**Weight trend:**

- **No chart library.** It's inline SVG, `--chart-height` tall and the full width of the panel, with `preserveAspectRatio="none"` on the plot only. Strokes don't scale, and the point and every label are HTML placed over the plot, so no text is ever stretched.
- **Line:** a single `--chart-line` path at `--chart-line-width` with round joins and caps, and no area fill. The x-axis is time, so each weigh-in sits at its date. Weigh-ins are occasional, so the uneven spacing shows the gaps, and nothing is drawn where there was no weigh-in.
- **Latest point:** the chart's one accent. A `--chart-point-size` dot in `--chart-point`, with a thin ring of the panel's gray around it, only on the latest weigh-in. Its number is beside it, `sm` heavy in ink.
- **Goal pace:** dashed (`--chart-target-dash`) in `--chart-target`. It starts at the first weigh-in in the window and follows the goal rate, labelled "Goal pace" at the right end. For maintain it's flat.
- **Gridlines:** at most 3 horizontal lines, `--chart-grid-width` in `--chart-grid`, at round values shown to the left of the plot. No vertical gridlines and no chart border.
- **Axis text:** `xs` in `--chart-axis-text`. Label only the first, middle and last days.
- **Labels over the plot** have a `--chart-label-gap` stroke in the panel's gray behind the letters, so a line passing under one doesn't run through it.
- **Under the chart:** the latest weight, its unit, and its date in `--color-text-2`. Then the rate line, "−0.3 kg/week · goal −0.5", `md` in `--color-text-2`. Plain text, with no colour or icon for ahead or behind.

**Days on target:** a stat number ("5"), then "of 7 days on target" in `--color-text-2`, then a row of day markers.

- **Each marker** is a `--marker-size` circle under its weekday letter. **Shape carries the meaning, not just colour:**
  - **Hit:** a `--green` circle with a check in `--on-green`: white, or black on the dark theme, where white is too faint.
  - **Miss:** a plain `--marker-line` outline. Never red, since eating over the target isn't a failure.
  - **Uncounted:** the same outline, dashed.
- The marker's accessible name is the full weekday plus the result ("Monday, on target" / "missed" / "not counted").
- Below the row, the streak: "4 days in a row on target", in `sm` `--color-text-2`, hidden at 0.

**Daily averages:** the mini rings (§6).

Daily calorie bars and stacked macro bars aren't built (SPEC §7) and have no design. The old one told the macros apart by colour, which this style doesn't have.

---

## 8. List rows

All rows are at least `--row-h` high, with `--radius-md` corners, `--row-pad` padding and `--row-gap` between them. Which surface a row is (§5) says what you can press:

- **A row that's one button or link is a key,** thick edge included, and as tall as a flat one.
- **A row that holds its own control, or none, is flat:** `--color-surface` with a `--color-border` outline.
- **The meal picked now,** in a list of them, is a selected key with a trailing `check` icon. Its words keep their own colours.
- **An open slot is dashed,** with no fill and no edge.

**Anatomy, left to right:** emoji tile → text stack (flex 1, `min-width: 0`) → one trailing control.

**Slot rows (Today and Plan):** each slot's eyebrow, its name and any change, sits above its row as a heading, not inside it, like a locked day's slot (SPEC §3.4, §3.6), so the row holds only what's in the slot and the three screens match. Heading and row are `--space-2` apart, and the slots sit `--space-4` apart, so each name reads with its own card. The row keeps its own look (solid, dashed or muted), with no second outline around it. A row that's a button keeps the eyebrow as visually hidden text at the start of its accessible name, so moving between buttons still says which slot it is.

A row with lines under its numbers (Today's slots) keeps its tile at the top, level with its title, since the slot's name is above the card, rather than centred, so the tile stays beside what the slot holds as the row grows. The trailing control stays centred on the row.

**Text stack:**
1. Eyebrow (optional): the slot's name or an amount, plus any change, in sentence case ("Breakfast · Swapped", "Lunch · Skipped", "Dinner · 1.5×", "Breakfast · Edited"). Several changes go in the order swapped, edited, portion: "Breakfast · Swapped · Edited · 1.5×". A Today or Plan slot's eyebrow sits above its row instead (slot rows, above).
2. Title: meal or food name, row-title style (§3), one line with ellipsis.
3. Numbers line: kcal in `--color-text` heavy, then `P n  F n  C n` in `--color-text-2` medium, separated by `--space-2`.

**Variants:**
- **Meal slot (Today):** a planned slot, under its eyebrow. The whole row opens the slot actions sheet. Trailing: a chevron. It holds its planned items, after the day's changes, then what's been added (SPEC §3.6). Holding one thing, it shows that as itself: its planned meal, food or what was swapped in, as the title, and the numbers line is what it adds. With more than one, it shows 🍽️ and "N items", the whole slot's total on the numbers line, then a plain text line each (emoji, label, kcal): the planned items in order, a meal at its own portion and a food at its amount, then what's been added. While the slot plans one item, the eyebrow carries that item's changes ("Breakfast · Swapped · Edited · 1.5×"), even with things added beside it, and its line under "N items" shows none. With several planned items, the eyebrow is just the slot's name ("Lunch"), and each planned item's line carries its own changes after its label, in the same order and words as an eyebrow ("Tofu rice bowl · Edited · 1.5×"), in the line's `--color-text-2`, `--space-1` from the label. The changes keep their place, like the kcal, so a long label truncates first. Added items have no changes on their lines.
- **Edited meal slot (Today):** a meal slot holding one edited meal and nothing else, "Edited" in its eyebrow, lists every ingredient under the numbers line, as plain text lines like extras: emoji, name, then the amount and unit at the slot's portion ("3 egg", as the Ingredients sheet shows it) in place of kcal, in `--color-text-2`. A long name truncates; the amount always shows. In an "N items" row, its ingredients go under its own line instead, at its portion, like an edited extra. A slot with no ingredient change shows no ingredient lines. A filled flex slot whose one entry is an edited added meal lists that meal's ingredients the same way, at the amounts in its Ingredients sheet.
- **Edited extra (Today):** an edited meal that's one of the lines under a slot (a planned meal or a meal added in an "N items" row, or one of the items in a filled flex slot or Other) lists its ingredients under its own line, in the same style as an edited meal slot's, indented so they line up with that line's label rather than its emoji. Other lines stay one line.
- **Skipped slot:** under "Lunch · Skipped", with nothing added, the row shows what the slot plans, as the template has it: its one planned item's title and tile, or 🍽️ and "N items" for several, with no lines under it. The title and numbers line are in `--color-text-2`, the numbers line reading "Skipped". No strike-through and no colour. A skipped slot's planned items aren't among its items: once anything is added, the row shows that instead, as one thing or "N items", not muted, with "Skipped" still in the eyebrow above it. Removing a slot's last planned item for the day skips it (SPEC §3.5), so it shows the same way.
- **Entry row (locked past day):** a locked day lists its entries in one card per slot (SPEC §3.6), in today's slot order, then any slot since removed, then Other. The slot's saved name sits above its card as an eyebrow, `--space-2` above it. In the card, a line per entry: its emoji, label and numbers, with no eyebrow of its own, since the card's names the slot. Trailing: a 44px remove icon button. The lines share one flat card, `--color-surface` with a `--border-width` `--color-border` outline, with a `--border-width` `--color-border` divider between them, so they read as one group. Cards sit `--space-4` apart, with Add after them.
- **Added entry (slot sheets):** an entry row without the eyebrow, since the sheet's title names the slot. Every one is one row button with a trailing chevron that opens its item sheet. The chevron's hidden text says what it holds: "Swap, portion, edit or remove" on a meal added with its ingredients, "Swap, portion or remove" on a food, "Swap or remove" on anything else, a meal added before entries kept their ingredients included.
- **Flex slot (open):** under its eyebrow ("Snack · Flex"), **dashed** (§5), with the `waves` icon in its flat gray tile instead of an emoji. Title: "N kcal to fill", or "N kcal over" when the rest of the day is already over target, with nothing left on the numbers line. The numbers line shows what's left for the day. With a pinned budget, the title is "Budget" and the numbers line shows the budget. With no targets, or on a past day, the title is "Open", with no numbers line and no Log. The row itself isn't a button. Trailing control: a secondary "Log" button that opens the add sheet, named for its slot ("Log to Snack").
- **Filled flex slot (Today):** once something is added, it's no longer a placeholder: a solid row like a meal slot, under "Dinner · Flex". One entry shows its own emoji and label. Several show 🍽️ and "N items", each listed under it as plain text lines like a meal slot's extras. The numbers line is their total. Trailing: a chevron. The whole row opens the filled flex sheet.
- **Swapped-in food or quick numbers (Today):** a planned item swapped for a food or quick numbers (SPEC §3.5) is a meal slot's item like any other, in the item's place: one thing shows its own emoji and label under "Lunch · Swapped"; in "N items", its line says "· Swapped" when the slot plans several items. The whole row opens the slot actions sheet.
- **Other (Today):** after the slots, only once it holds something (SPEC §3.6): a filled flex slot row under "Other", its whole eyebrow. Trailing: a chevron. The whole row opens the Other sheet.
- **Empty slot (Plan):** the same dashed treatment with a `plus` icon, under "Dinner · Flex". Title: "Add a meal", or "Budget" with the budget on the numbers line when one is pinned. The whole row is the button, but it stays dashed with no edge, and pressing it fills it (§5). Only a flex slot, one with nothing planned, shows it.
- **Planned slot (Plan):** under the slot's name ("Lunch"), and, while it plans one item at a portion other than 1×, that portion too ("Lunch · 1.5×"), a solid row showing what the slot plans, like a Today meal slot. One thing shows as itself: its meal, like a saved meal, or its one planned food, with its emoji and name and the numbers for its amount, both at its portion. More than one shows 🍽️ and "N items", the slot's total on the numbers line, then a plain text line each (emoji, label, kcal, its own portion mark if it has one): the planned items in order, each at its portion. Trailing: a chevron. The whole row opens the slot sheet.
- **Food search result:** title plus the food's default portion and its weight in the eyebrow ("1 cup · 158 g"), or its serving ("100 g") when it has no portions, with the numbers for that amount (SPEC §3.2). Trailing: a 44px add icon button.
- **Food row (Foods list):** like a food search result, but the whole row is one button. A custom food's eyebrow starts with "Custom" ("Custom · 150 g"). Trailing: an `--icon-size-key` icon in `--color-text-2` that shows what a tap does, a pencil on custom foods (edit) and a copy icon on bundled foods (duplicate). It's a hint inside the row button, not a button of its own, and the action is also in the row's accessible name. Adding a food here means "Add custom food", a full-width secondary button above the search field.
- **Saved meal:** trailing chevron. The row navigates to the editor.
- **Ingredient row (meal editor):** a flat row, since it holds its own controls. The title wraps instead of truncating, and the quantity field always sits on its own line under the numbers line, so every row has the same layout and the fields line up down the list. The tile stays beside the title. The field is `--qty-input-w` wide plus its unit. Trailing: a 44px swap icon button (§12), centred on the row, labelled like "Swap Bread, white", which opens the ingredient swap sheet, where the food's remove is. Live totals sit in a flat gray panel above the list, which sticks under the header while the foods scroll, with nothing showing through its corners.
- **Ingredient row (Ingredients sheet):** the meal editor's ingredient row, for one food in the day's version of a meal: its own emoji, name and numbers, and its amount at the slot's portion. The quantity field is `--qty-input-w-lg` wide, since a portion makes amounts like "262.5". Trailing: a 44px swap icon button (§12), centred on the row, labelled like "Swap Bread, white".
- **Recent entry (add sheet):** like a food search result: the entry's emoji, label and numbers, with "Yesterday" or the weekday in the eyebrow. Trailing: a 44px add icon button.
- **Weigh-in row (Stats):** a flat row, since it holds a delete button. No emoji tile, because emoji only identify foods and meals (§12). Eyebrow: the date ("Tue, Oct 14"). Title: the weight to one decimal with its unit, tabular figures. Trailing: a 44px delete icon button labelled with the date in full.
- **Grocery row (grocery list):** a checkable row, one key with a real checkbox underneath, so VoiceOver reads the food and whether it's checked. The emoji tile, the name alone, then a `--check-size` circle, outlined in `--marker-line`. Checked, the name is crossed out in `--color-text-2` and the circle is `--green` with a check in `--on-green`. The row keeps its place and its edge, since tapping it again unchecks it. The name wraps instead of truncating, since the row opens nothing that would show the rest, and the end is what tells "cooked" from "dry".
- **Off-plan line (Today):** one flat gray panel above the slots, `--color-surface-sunken` with no outline and `--radius-card`, no tile. Text: "Off plan until Fri, Oct 23" (or "Off plan today"), `md` semibold, which wraps rather than truncating so the date always shows. Trailing: a secondary "Back on plan" button.

**Streak (Today):** under the rings, once the streak (§7) is 2 or more and only today, a centred text link styled like §9's text link, carrying Lucide's `flame` icon (§12) before the label: "4 days in a row on target". Tapping it opens Stats.

**Quick actions (Today):** a row of four equal compact buttons (§9), `--space-2` apart, between the rings and the slots: "Add food" (Lucide `apple`), "Quick" (`hash`), "Weigh in" (`weight`) and "Off plan" (`calendar-off`). "Quick" is quick numbers, named after the add sheet segment it opens on, since "Quick numbers" doesn't fit at 360px; its accessible name is "Quick numbers". Add food and Quick open the locked day's slot chooser ("Add to which slot?"), then the add sheet on its Food or Quick segment. Weigh in opens the Stats "Log weigh-in" sheet. Off plan opens the "Off plan until [date]" sheet. A button that doesn't apply is disabled (§5) rather than hidden, so the row keeps its four places: Add food and Quick on a past day that isn't locked, and Off plan before today, more than 30 days ahead or on a day already off plan, whose off-plan line sits under the row.

**Slot actions sheet:** a bottom sheet (§5) opened by a planned slot's row on Today, laid out by how many planned items the slot has for the day, or, while it's skipped, how many the template plans (SPEC §3.6).
  - **One planned item:** titled with the slot and the item ("Breakfast · Oats & whey"), what was swapped in ("Lunch · Banana") or the planned food ("Snack · Banana"). First, a row of three equal secondary buttons on one line, `--inline-gap` apart, "Swap", "Skip" and "Edit" (short labels, since the title names the slot and item), then Portion for a meal or a food.
  - **Several planned items:** titled with the slot alone ("Lunch"). First, "Skip" as a full-width secondary button, then a row per planned item, in order, each one row button with a trailing chevron that opens its item sheet (below). An item row is like a food search result: its emoji, label and numbers, with its changes in the eyebrow in an eyebrow's order ("Swapped · Edited · 1.5×"), then a food's amount ("1 banana", "1 cup · 158 g"); a meal as planned has no eyebrow. The chevron's hidden text says what it opens: "Swap, portion, edit or remove for today" on a meal, "Swap, portion or remove for today" on a food, "Swap or remove for today" on quick numbers. There's no heading, since Skip and "Added to this slot" bracket them. A skipped slot lists none.

  Then, in both, the slot's added entries under the heading "Added to this slot" (a field label's style), "Add to this slot" as a full-width secondary button, then As planned as a full-width secondary button once the slot has a change: a skip, or the day's own version of its planned items (SPEC §3.5). The heading, the entries and Add are one group, spaced like Portion's label and control: what's above acts on the planned items, and the group sits apart because it acts on the slot. With nothing added, only Add shows, with no heading. A button that doesn't apply is disabled (§5) rather than hidden, so the row keeps its three places: Skip on a skipped slot, and Edit on a food or quick numbers, which have no ingredients, or on a skipped slot. Swap always applies, and on a skipped slot takes the skip back. Portion shows for a meal or a food, not quick numbers. Portion is a segmented control, a row of keys (§9): 0.5× · 1× · 1.5× · Custom. Custom shows a numeric input. On a skipped slot nothing is selected, and any pick takes the skip back. A preset applies as it's picked and the sheet stays open; Custom's "Set portion" applies and closes. Skip and As planned apply and close straight away, with no confirm sheet, because either one undoes the other. Added entries are added entry rows (above), each a row button with a chevron, opening its item sheet. Removing an added entry asks first with the confirm sheet.

**Swap sheet:** a bottom sheet for swapping a planned item for the day, titled with the slot ("Lunch · Swap") when opened by the slot actions sheet's Swap, or with the item ("Tofu rice bowl · Swap") when opened by a planned item's item sheet. A sliding segmented control (Meal · Food · Quick) picks what to swap in, each laid out as in the add sheet: the meal picker with its tag filter row, the item's meal a selected key with a check when it's a meal; food search then an amount, starting at the item's amount when it's a food counted in the same unit; or quick numbers. The sheet opens on Meal, or on Food when there's no other saved meal. Tapping a meal swaps it in. Food and Quick each end in one primary button: "Swap food", "Swap numbers". Between the segmented control and Meal or Food sits a "Make this the default" switch (§9), off each time the sheet opens; Quick hides it, since the template plans meals and foods, not numbers. With it on, the pick also takes the item's place in the template, so Plan shows it and the next day starts from it. Each applies and closes with no confirm sheet, since As planned undoes the day's swap and Plan's slot sheet undoes the template's.

**Swap sheet (from an entry):** the same sheet, opened by the item sheet's Swap for something added to a slot or to Other (SPEC §3.5), and titled with the entry ("Banana · Swap"). It has no "Make this the default", since nothing added is part of the template, and no meal is checked, since an entry doesn't record the meal it came from. It opens on Meal, or on Food when there are no saved meals. Tapping a meal, "Swap food" or "Swap numbers" puts what's picked in the entry's place, in its slot, and closes with no confirm sheet. It isn't an add, so nothing hops (§14).

**Ingredients sheet:** a bottom sheet titled with the meal ("Breakfast sandwich · Ingredients"), opened by the slot actions sheet's Edit or a meal's item sheet's Edit ingredients, planned or added, holding the day's version of the meal (SPEC §3.5), at its portion. In order: the meal editor's totals panel, an ingredient row per food, "Add food" as a full-width secondary button that opens the meal editor's add food sheet, then "Reset to original meal" as a full-width secondary button once something has changed. Each change saves as it's made, with no Save button, and the rings move behind the sheet. Reset applies and closes, like As planned. Opened from a meal added to a slot, it holds that entry's ingredients at its portion, and Reset goes back to the meal as it was added, at 1×. The sheet scrolls on its own, so the totals panel sticks to its top edge instead of under the header, a `--stack-gap` down, with the gap above it filled in `--color-surface`.

**Ingredient swap sheet:** opened by an ingredient row's swap button, in the meal editor or the Ingredients sheet, and titled with the food ("Bread, white · Swap"): "Remove from meal" as a full-width destructive button (§9), then food search as in the add food sheet. In the Ingredients sheet, Remove from meal is disabled on the meal's last ingredient, since the day's meal keeps at least one (SPEC §3.5); in the meal editor, a saved meal can lose its last food. A picked food's amount starts at the old amount when it's counted in the same unit, otherwise at one serving, and its primary button is "Swap food". Removing and swapping apply with no confirm sheet: in the Ingredients sheet, Reset to original meal undoes either, and in the meal editor they save as they're made, like any other change to the meal.

**Filled flex sheet:** a bottom sheet titled with the slot ("Dinner · Flex"): its entries as added entry rows, as in the slot actions sheet, then Add to this slot.

**Other sheet:** the filled flex sheet, titled "Other", ending in "Add to Other".

**Item sheet:** a bottom sheet titled with the entry ("Banana"), opened by an added entry row in the slot actions sheet, the filled flex sheet or the Other sheet. In order: "Swap", then Portion for a meal added with its ingredients or a food, then "Edit ingredients" for a meal added with its ingredients, then "Remove from slot", a destructive button (§9), each button full width, laid out like a planned item's (below). Swap closes it and opens the swap sheet for the entry. Portion is the slot actions sheet's, and applies the same way, starting at 1× on a meal or a food that hasn't had one. Edit ingredients closes it and opens the Ingredients sheet. Remove from slot closes it and asks first with the confirm sheet. Anything else, quick numbers or a meal added before entries kept their ingredients included, has only Swap and Remove from slot.
  - **From a planned item** (the slot actions sheet of a slot planning several), it's titled with the item ("Tofu rice bowl"). In order: "Swap", then Portion for a meal or a food, then "Edit ingredients" for a meal, then "Remove for today", a destructive button, each button full width. Swap closes it and opens the swap sheet (above) for the item. Portion is the slot actions sheet's, and applies the same way. Edit ingredients closes it and opens the Ingredients sheet. Remove for today closes it and removes the item for the day; removing a slot's last planned item skips the slot (SPEC §3.5). None asks first, since As planned undoes each. Like the entry's swap, a swap isn't an add, so nothing hops (§14).

**Slot chooser:** a bottom sheet titled "Add to which slot?", opened by a locked day's Add and Today's Add food and Quick: a full-width secondary button per slot, in order, then "Other".

**Add sheet:** a bottom sheet titled with the slot ("Dinner · Log"), opened by Log, by the slot actions sheet's Add to this slot, by the filled flex sheet's Add to this slot and by a locked day's Add. A sliding segmented control (Recent · Meal · Food · Quick) picks what to add: Recent entries, the meal picker with its tag filter row, food search then an amount, or quick numbers (an optional label, then the four numbers laid out like the custom food form's). It opens on Recent when Recent has entries, otherwise on Meal; an empty Recent shows one line of `--color-text-2` body text. Tapping a meal, or a Recent entry's add button, adds it. Food and Quick each end in one primary button: "Log food", "Log numbers".

**Slot sheet (Plan):** a bottom sheet titled with the slot ("Snack"), opened by any Plan slot's row. In order: the slot's planned items, a row each — a meal at its portion, like a saved meal row, or a food like a food search result with its portion mark and amount in the eyebrow ("2 banana", "1.5× · 1 cup · 158 g") — with a trailing 44px remove icon button (`x`) labelled like "Remove Rice & beef" or "Remove Banana". The row is flat, since it holds that button. Tapping the rest of it, which turns gray while it's pressed, opens a small Portion sheet for that item: the item sheet's Portion control (above) alone, titled with the item. A preset applies and closes it straight away; Custom's "Set portion" applies and closes. Its row, back in the slot sheet, and Plan total behind it both follow. Then, while the slot is flex, with nothing planned, one full-width secondary button, "Pin a budget" (or "Change budget"); then a sliding Meal · Food segmented control, laid out like the add sheet's (§8), without Recent and Quick: the meal picker with its tag filter row, every meal already planned a selected key with a check, or food search then an amount (§10). The sheet opens on Meal, or on Food with no saved meals. Picking a meal, or submitting a food's amount, plans it in the slot at 1× and saves as it's made, with the rows above moving, like the Ingredients sheet; a meal already planned isn't added twice, and a food already planned gets the amount added to its row. The sheet stays open. After a remove, focus goes to the next row's remove button, or Pin a budget once none are left, since the slot is then flex. "Build a meal" (when there are no saved meals) closes it.

**Grocery list:** a pushed screen (§11), opened by "Grocery list", a full-width secondary button under Plan's slots. Each category's name is an eyebrow above its grocery rows, spaced like Plan's slots. After the last, "Send to Reminders" is a full-width secondary button, disabled while everything's checked, with a "How to set it up" text link centered under it. Last, "Uncheck all" is a full-width secondary button, there only while something's checked. It asks first with the confirm sheet, whose "Uncheck all" is the black button, since nothing is deleted.

**Reminders setup sheet:** a bottom sheet titled "Set up Reminders", opened by "How to set it up". One sentence, then the steps as a numbered list, `--space-3` apart, with what to find or type in Shortcuts in heavy. Then a sentence on what sending doesn't do, and a full-width secondary "Done".

**Budget sheet (Plan):** opened from a flex slot's "Pin a budget" (or "Change budget"), above its meal list. Titled "Dinner · Budget": one sentence, the four numbers laid out like the custom food form's, a primary "Pin budget", and a destructive "Remove budget" (§9) when one is pinned.

---

## 9. Buttons and controls

| Type | Surface | Label | Height |
|---|---|---|---|
| **Primary** (the black button) | Filled key, `--color-btn-face` on `--color-btn-edge` | `--color-on-ink`, `btn` | `--btn-h` |
| **Secondary** | Key | `--color-text`, `md` | `--control-h-sm` |
| **Destructive** | Key | `--red-dark`, `md` | `--control-h-sm` |
| **Compact** | Key | An `--icon-size-key` icon over an `xs` label | `--control-h-compact` |
| **Icon button** | Bare | An `--icon-size-key` icon in `--color-text` | `--tap-min` square |
| **Icon key** | Key | An `--icon-size-key` icon in `--color-text` | `--tap-min` square |
| **Text link** | None | `--color-text`, `md`, underlined | At least `--tap-min` |

Every label is heavy. How keys press and look when disabled is in §5.

- **At most one primary per screen or sheet,** for the thing it's there to do: "Log weigh-in" on Stats, "Log food", "Create meal". Many screens have none: Today, Plan, the grocery list, Meals, Foods, the meal editor and Settings only have white keys.
- **Destructive:** anything that deletes or removes: "Delete meal", "Remove from slot", "Remove budget", "Reset everything". Always a white key with an explicit verb, never the black button and never a red fill. Deleting for good asks first with the confirm sheet (§5).
- **Icon button:** bare, for a control inside a row or a header (previous day, Back, swap, remove). Pressed, it gets a `--color-surface-sunken` background and shrinks to `--icon-press-scale`. **Icon key:** only Settings, in the header.
- **Compact button** (Today's quick actions, §8): a key for a row too narrow for its padding and `md` label, such as four across at 360px, about 76px each. Keep the label short enough to fit at 360px. If one ever runs out of room it truncates with an ellipsis rather than wrapping.
- **Text link:** for going somewhere from a line of text, like "Set your targets in Settings" and Today's streak, or for opening help, like the grocery list's "How to set it up", which is a real button. Ink rather than the accent, since it's neither now nor selected. The underline is `--border-width` thick.
- **Segmented control:** two looks, by what it does. Both are native radios, so arrow keys move through them, and labels are short enough for four across at 360px.
  - **It switches what's shown below it: it slides.** Meals / Foods, Log, Swap and Plan's slot sheet. A `--color-surface-sunken` track with a `--color-border-strong` outline and `--radius-pill`, and a `--color-surface` pill with a `--color-ink` outline that slides to the chosen label. The chosen label is ink, the rest `--color-text-2`. No edge and no accent.
  - **It sets a value: it's a row of keys,** `--key-gap` apart, the chosen one a selected key. Portion, Units, Sex, Goal, Rate per week, Macro split and Theme. With nothing chosen yet (a profile field not filled in, or a skipped slot's portion), every key is a plain white one.
- **Switch** (the Foods list's "Custom foods only" filter and the swap sheet's "Make this the default"): `--switch-w` by `--switch-h`. Off, a `--track` track with a `--mute` knob. On, an `--accent` track with an `--on-accent` knob. The knob's side says which it is without colour. It always has a visible text label, and the whole row is the target.
- **Tag pill** (meal tags, SPEC §3.3, and food categories): a toggle button with `aria-pressed`, a white key when off and a selected key when on, with a heavy `sm` label on one line. Despite the name, its corners are a key's, `--radius-key`. Pills sit `--space-2` apart.
  - **Filter row** (Meals list, meal pickers, food pickers, the Foods list, by tag or by category, SPEC §3.2): "All" first, then the tags or the categories in use. One line that scrolls sideways inside its own strip, with no visible scrollbar, so the page never scrolls sideways (§4). The strip bleeds to the screen edges and pads its content by `--gutter`, so the first pill lines up with the column. It's a single-select group: selecting one deselects the rest, and one is always on. On the Foods list it sits above the results, under "Custom foods only".
  - **Meal editor:** the meal's tags as "on" pills on a wrapping row under the name, each one removing its tag when tapped, then a "New tag" pill, dashed (§5) with a plus icon. "New tag" opens a bottom sheet with a text field and the existing tags as "off" pills to pick from; typing filters them.
- **Theme** (Settings, SPEC §3.8): a "Theme" segmented control, System · Light · Dark, just above the accent picker. It sets a value, so it's a row of keys. What each does is in §2.
- **Accent picker** (Settings, SPEC §3.8): the design system's "Accent picker", without the "Paid" locks. A flat card with "Accent color", one line under it ("Shows what's selected and what's now."), then six `--swatch-size` circles, each a filled key in its own accent with its name under it. The chosen one has a check, a ring in its accent (`--swatch-ring`, with a gap as wide inside it), and a heavy ink name. It's a radio group. Focus shows round the name, clear of the chosen circle's ring.

---

## 10. Inputs

The design system only covers a field's error, so this section is their spec.

- **Box:** flat, since you type in it rather than press it. Height `--control-h`, `--radius-key`, a `--border-width` `--color-border-strong` outline, `--color-bg` fill, padding `0 var(--space-4)`. The same box holds text, numbers, a select, a date, search and the Category field.
- **Label:** a visible `<label>` above the input, `lg` heavy, `--space-2` above the box. Never use the placeholder as the label.
- **Numeric fields** (kcal, P, F, C, weight, quantity): `inputmode="decimal"`, `xl` heavy, and the unit as a suffix inside the box in `md` semibold `--color-text-2`. A placeholder isn't a number yet, so it's as quiet as a text field's.
- **Focus:** the outline becomes `--color-ink`. No ring outside the box and no glow.
- **Error:** the outline becomes `--red`. Under the box, an `x` icon and the message in `sm` semibold `--color-error`, linked with `aria-describedby`. A focused field's outline is ink even with an error, and the message stays. A message for a whole form or screen, like a save that failed, looks the same, with `role="alert"`.
- **Select and date:** they open the platform's own picker. A select has a `chevron-down` at the end.
- **Keyboard in a sheet:** while a bottom sheet is open, it fits the space above the on-screen keyboard (`window.visualViewport`), keeping its `--header-h` gap at the top, and the focused field scrolls into view inside the sheet, a `--stack-gap` clear of the keyboard. Only the sheet scrolls, never the page behind it. Closing the keyboard brings the sheet back to its full height. Every sheet gets this from the shared component; where `visualViewport` is missing, sheets stay as they are.
- **Search field:** a search icon in `--color-text-2` as a prefix and a clear (×) icon button as a suffix when it has a value.
- **Unit choice:** when a food has more than one unit (SPEC §3.2), an amount field's unit suffix becomes a bare button: the unit, then an `--icon-size-sm` `chevron-down`, in the suffix's own style, with a hit area of at least `--tap-min`. Its accessible name says what it does ("Unit: cup, change"). It opens a bottom sheet titled "Unit" with a full-width key per unit, in the food's order. The current one is a selected key, with `aria-current="true"` and a trailing `check` icon. Picking one applies and closes. The number in the field stays and the numbers update, so "2" is 2 cups after switching from g. With one unit, the suffix is plain text.
- **Custom food form:** the order is Emoji and Name → Category → Serving (amount and unit) → kcal → Protein → Fat → Carbs → Serving weight → Other units. The emoji sits beside the name, and the number fields are in a 2-column grid.
  - **Category:** a field box as a button, the current category (or "None") at the start in `--color-text` (`--color-text-3` for None), a chevron at the end, opening a bottom sheet titled "Category" with a full-width key per category (SPEC §3.2) and "None" first. The current one is marked as the Unit sheet's is. Picking one applies and closes.
  - **Serving weight:** a numeric field with a "g" suffix, hidden while the serving's own unit is already g, since its weight is then its own quantity, known without being entered.
  - **Other units:** shown once the weight's known (the serving already in g, or Serving weight filled in above 0). A row per unit, in the same 2-column grid as the serving: a text field for the unit's name, a numeric field for its weight with a "g" suffix ("cup", "158"), and a trailing 44px remove icon button (`x`). The fields carry no visible label of their own, screen-reader only ("Unit", "Weight in grams"), since the heading and the "g" suffix already say what they're for. A unit already in a saved meal or planned in a slot shows its remove button disabled, with one line of `sm` `--color-text-2` below the row naming what uses it ("Used in Rice bowl"). "Add unit" is a full-width secondary button below the rows that appends a blank one and focuses its name field.
- **Macro split (Settings):** a "Macro split" segmented control, a row of keys, "By bodyweight · By percent", above the target overrides. By bodyweight, a note in `sm` `--color-text-2` under the control says how the split works (the bodyweight, percent-of-calories and remainder rules, and the carbs-clamped case), since nothing else on the screen does. By percent, that note is replaced by three numeric fields with a "%" suffix, Protein, Fat and Carbs, side by side in a 3-column grid. Under them, one line of `sm` `--color-text-2`: "Adds up to 100%". When the total isn't 100, that line becomes the error message, with its icon ("Adds up to 95%. Make it 100%."), and all three fields take the error outline.
- **Emoji field:** the emoji tile as a filled key, `--fill` on `--edge`, since here you tap it to change it. It opens the emoji picker.
- **Emoji picker:** a bottom sheet with a grid of white keys, `--key-gap` apart and at least `--tap-min` square, each an emoji at `--emoji-size-sm`. The current one is a selected key.

---

## 11. Header and tab bar

**Header** (`--header-h`, `--color-bg`, no outline, stays at the top as the page scrolls):
- Today: previous-day icon button, date stack (title "Today" or the weekday, over an `sm` `--color-text-2` date), next-day icon button. Settings on the right.
- Other tabs: the screen title on the left, Settings on the right.
- Meals: like other tabs. Its Meals / Foods segmented control is a full-width control at the top of the content, under the header, not part of it.
- Pushed screens (Settings, a meal, the grocery list): a Back icon button and a slightly smaller title, with no Settings.
- **Settings** is an icon key with the `sliders` icon, the only key in the header. The others are bare icon buttons.
- **Brand mark:** the four tab screens start with the logo (§17), lined up with the content gutter. Pushed screens start with Back instead.
- Tapping the date title jumps back to today.
- **Sync status:** one `--icon-size` outline icon in `--color-text-2`, just left of Settings, and at the right end of a pushed screen. A cloud with a check (Lucide `cloud-check`) means synced. A cloud with an up arrow (`cloud-upload`) means saving, shown only if a save is still in flight after a second, so normal saves don't flicker. A crossed-out cloud (`cloud-off`) means offline, with changes kept on this device. It isn't a button. It sits in a `role="status"` element with visually hidden text ("Synced", "Saving", "Offline, saved on this device"). The icon swaps with no animation. Shape carries the meaning, not colour.

**Tab bar:**
- Fixed to the bottom, `--color-surface` fill, `--border-width` `--color-border` top outline, `--z-tabbar`.
- 4 equal columns: Today, Plan, Meals, Stats. Each item is `--tabbar-h` high: an `--icon-size` icon over an `xs` label.
- **Active item:** `aria-current="page"`, `--accent` icon and label, the label heavy and the icon at `--icon-stroke-strong`. No fill, outline or edge.
- **Inactive items:** `--color-text-2`, semibold.
- Labels are always visible. Never show icon-only tabs.
- Settings opens as a pushed screen with a back button, not a tab. Pushed screens have no tab bar.

---

## 12. Icons and emoji

- **UI icons:** line icons from a 24×24 viewBox, `fill="none"`, `stroke="currentColor"`, round caps and joins. Inline SVG, `aria-hidden="true"`. Icon-only buttons carry an `aria-label`.
- **Icon source:** `js/icons.js`. `today`, `calendar`, `meals`, `stats`, `sliders` and `waves` are the design system's own drawings. The rest are Lucide, which matches them. For a new icon, look in the design system's "Icons" list first, then Lucide.
- **Size and stroke come from tokens in CSS,** never from SVG attributes:

| Where | Size | Stroke |
|---|---|---|
| Tab bar, search, sync status | `--icon-size` | `--icon-stroke` (active tab: `--icon-stroke-strong`) |
| On a key: compact buttons, Settings | `--icon-size-key` | `--icon-stroke` |
| Icon buttons, a row's trailing icon, a chosen unit's check | `--icon-size-key` | `--icon-stroke-strong` |
| Small ones: a field's chevron, an error, "New tag" | `--icon-size-sm` | `--icon-stroke-strong` |
| In a flex or empty slot's tile | `--icon-size-tile` | `--icon-stroke-strong` |
| A check on a filled circle | `--icon-size-sm` | `--icon-stroke-check` |
| A check on a grocery row's smaller circle | `--icon-size-check` | `--icon-stroke-check` |

- **Tab icons:** Today (`today`, a ring), Plan (`calendar`), Meals (`meals`, a bowl), Stats (`stats`, bars). Settings is `sliders`.
- **Swap icon:** two opposed arrows (Lucide `arrow-left-right`), on an ingredient row's swap button in the meal editor and the Ingredients sheet (§8).
- **Unit choice icons:** a down chevron (`chevron-down`) on an amount field's unit button, and a check (`check`) on the current unit in the Unit sheet (§10).
- **Streak icon:** a flame (Lucide `flame`), before Today's streak line (§8).
- **Emoji only identify foods and meals.** Never use them as UI icons, decoration, status or empty-state art.
- **Emoji tile:** `--tile-size` square, `--radius-food`, flat `--color-surface-sunken` with no outline, emoji at `--emoji-size`, centred. Every tile is the same gray, since the emoji is the colour. It only gets an edge where it's a button (§10).
- Generic foods have a fixed emoji in the database. Custom foods and meals default to 🍽️ until the user picks one.
- **Emoji source:** native OS emoji, as text in `--font-emoji`. Data stores the character. In a list row the tile is `aria-hidden="true"`, because the title beside it names the item. (Bundled Fluent Emoji SVGs are a v2 candidate, SPEC §8.)

---

## 13. Empty states

An empty state is a single flat gray panel, `--radius-panel`, everything centred:
- a `--tile-size` tile in `--color-surface` holding a line icon in `--color-text-2`
- a heading, `empty` size
- one sentence, `md` in `--color-text-2`
- at most **one** button, a white key

No illustrations and no emoji. The design system allows one dry line in an empty state. This app's are plain, and copy only changes when it's asked for.

| Where | Icon | Heading | Button |
|---|---|---|---|
| Today, nothing planned | `calendar` | "No meals planned" | "Plan today" |
| Grocery list, nothing planned in the next 7 days | `calendar` | "Nothing to buy" | "Go to Plan" |
| Meals, and the meal pickers in Log and Plan's slot sheet, none saved | `meals` | "No saved meals yet" | "Build a meal" |
| Foods, and the food pickers, search with no results | `search` | "No match for '…'" | "Add custom food" |
| Foods, "Custom foods only" with none yet | `apple` | "No custom foods yet" | "Add custom food" |
| Stats, under 2 days counted in the last 7 | `stats` | "Your 7-day averages show up after a couple of days" | none (no action makes sense) |
| Stats, under 2 weigh-ins in 12 weeks | `chart-line` | "Weigh in a couple of times to see a trend" | "Log weigh-in" |

With no targets set, rings show tracks only, with a single text link: "Set your targets in Settings". Plan total has the same link under its rings, and Days on target shows it in place of its panel.

---

## 14. Motion

Only animate in response to a user action. Every duration is a token, and reduced motion collapses them all to near zero in `tokens.css`, so no extra media queries are needed. Gate any JS-driven animation on `matchMedia('(prefers-reduced-motion: reduce)')`.

| Moment | What moves | Timing |
|---|---|---|
| Press a key | It drops by its edge's height and the edge goes (§5) | At once, no transition |
| Press a bare icon button | It shrinks to `--icon-press-scale` and its gray background fades in | `--dur-press`, `--ease-out` |
| Add to a slot | The slot's emoji tile "hops": translateY `--hop-lift` and rotate `--hop-tilt`, then back | `--dur-hop`, `--ease-spring` |
| Ring value changes | `stroke-dashoffset` | `--dur-ring`, `--ease-spring` |
| Sliding segments | The pill slides to the chosen label | `--dur-base`, `--ease-spring` |
| Switch | The knob slides | `--dur-base`, `--ease-spring` |
| Bottom sheet | translateY in from the bottom while the scrim fades in. Closing uses `--ease-in-out` | `--dur-base`, `--ease-out` |
| Colour change | Fill, outline or label | `--dur-fast`, `--ease-out` |

- **The hop** runs only when something is added to a slot, not on a swap, remove, skip or As planned.
- **Never** loop, pulse, shimmer, auto-play, parallax or animate on page load.
- **Only animate `transform`, `opacity`, `stroke-dashoffset` and colours.** Never animate layout properties.

---

## 15. Accessibility checklist

- [ ] Every hit target is ≥ `--tap-min` in both axes.
- [ ] Works at 360px with no horizontal scroll, and at 200% browser zoom on a desktop-width window. Zoom on a phone isn't covered: type sizes are px tokens, so 200% on a 360px phone lays out at 180px, narrower than the tab bar and ring grid allow.
- [ ] Text contrast is ≥ 4.5:1, in all six accents. `--green`, `--mute` and `--line` are never used for words.
- [ ] Every ring has a text label next to it, and every P, F or C number its letter.
- [ ] Nothing rests on colour alone: a selected key changes its fill, outline and edge, a hit has a check, an error has an icon and a message.
- [ ] Rings and charts are `aria-hidden`, with the same numbers available as text.
- [ ] Toggles use `aria-pressed`, tabs use `aria-current`, icon buttons have an `aria-label`, and inputs have a `<label>`.
- [ ] Focus is visible on every control (§5).
- [ ] Real `<button>`, `<a>`, `<input>` and `<label>` elements are used. Never a clickable `<div>`, and never a button inside a button.

---

## 16. Mapping to iOS

| Web | iOS |
|---|---|
| `--font-display`, `--font-body` | Geist, bundled with the app |
| Tab bar | `TabView` |
| Settings push | `NavigationStack` push |
| Bottom sheets | `.sheet` with detents |
| Sliding segments | `Picker(.segmented)` |
| Segments that set a value | A row of buttons in the key style |
| Light/dark tokens | Asset-catalog colour sets with Any/Dark appearances, same names minus `--` |
| Accent | One theme object with the accent's colours, read everywhere |
| `--ease-spring` | `.spring(response: 0.4, dampingFraction: 0.6)` |
| Key edge | A `ButtonStyle` that draws a darker shape below the face, never a shadow, and drops the face onto it when `isPressed` |
| Haptics (iOS only) | light impact on press, success notification on adding to a slot |

---

## 17. Brand mark

The mark is three rounded blocks, a tall one beside two short ones, each on a darker copy of itself, like a key with its edge. Two are black and one is the accent. It's the brand, not an emoji or a UI icon. The drawing is in the design system, under "App logos".

### Assets

Served from `icons/`.

| File | For |
|---|---|
| `favicon.svg` | Browser tab icon |
| `favicon-32.png` | Tab icon for browsers without SVG favicons |
| `apple-touch-icon.png` | iOS "Add to Home Screen" icon, 180×180 |
| `icon-192.png`, `icon-512.png` | Manifest icons, purpose `any` |
| `icon-maskable-512.png` | Manifest icon, purpose `maskable`; Android crops it to its own shape |
| `og-image.png` | Link preview, 1200×630. `og:image` needs its absolute URL. **Still the old mark:** no new file has been made |

- **The icon files are always Blue, on white,** in both themes and whatever the accent.
- The two Today mockups in `design/` show the look before this one. Don't build from them.

### In the header

- Inline SVG, `--logo-size` high, with its fills from tokens: `--logo-ink` on `--logo-edge` for the two black blocks, and `--accent` on `--accent-dark` for the third. So it follows the accent and the theme.
- It's `aria-hidden`; the title beside it names the screen.
- **Never redraw, reorder or recolour it.** The accent block is always the bottom right one.
- Emoji rules are unchanged (§12). The mark isn't an emoji or a UI icon, and neither stands in for it.

---

## Don'ts

- Don't give a thick edge to anything you can't press.
- Don't use the accent for anything but now and selected, or green and red for anything but results.
- Don't bring back a colour per macro.
- Don't use more than one black button, or more than one hero number, per screen.
- Don't use gradients, blur, glows, soft shadows or transparency effects (except `--color-scrim` and `--disabled-opacity`).
- Don't use emoji outside food and meal tiles, and the lines that list them.
- Don't hard-code values. Don't add new colours outside `tokens.css`.
