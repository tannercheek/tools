# Split — design rules

You are building **Split**, a hybrid workout tracker for one person: a phone-first web app in vanilla HTML, CSS and JS. Read this file before writing or changing any UI. **`tokens.css` holds every value.** This file explains how to use them.

> **How it looks is decided by [docs/Playful-design-system.md](docs/Playful-design-system.md) `[17]`** (PLAN Phase 17): colour, type, spacing, shape, icons and emoji. This file says how Split applies it, and describes the components, layout and behaviour. Where the two disagree about the look, the playful doc wins, except where §13 lists a deliberate difference. SPEC still decides what exists.

Text tagged `[5]`–`[20]` applies once its PLAN step is done. `[15]` is PLAN Phase 15, fixes from a week of use. `[16]` is PLAN Phase 16, drag to reorder. `[18]` is PLAN Phase 18, fixes from use. `[19]` is PLAN Phase 19, effort targets with a rep range or without a weight. `[20]` is PLAN Phase 20, Plan as cards. `[13]` is PLAN Phase 13; its glass look is gone, and what's left of it is layout. Train and Stats are the screens called Today and Progress before `[5]`; their routes are still `#/today` and `#/progress`.

---

## 0. Ten rules that override everything else

1. **Never hard-code a value.** Colours, sizes, radii, durations and fonts always come from a token in `tokens.css`. If a token is missing, add it there first. If it depends on the theme, add it to the light block and to both dark blocks. Media queries can't read tokens, so their widths are literal (§5.4, §5.6).
2. **Vanilla only.** No frameworks, no CSS-in-JS, no icon fonts. Charts and the body figure are hand-written SVG.
3. **Two tap-target minimums.** In a session (the Session screen and any sheet opened from it: set rows, check boxes, steppers, the dock, the effort picker, timers) every target is at least `--tap-min`, because it's used one-handed and often sweaty. Everywhere else (Train, Plan, History, Stats, Settings, and sheets opened from them) the minimum is `--tap-min-calm`. Both are 44 px now, as the playful doc asks everywhere; the two names stay so they can differ again. Where the visual is smaller (the 28 px check circle, a bare icon), the button around it still meets the minimum. A control that appears in both places, such as the Library sheet, uses `--tap-min`.
4. **It works at 360 px wide.** Check every screen at 360 and 390 with long names and values like `102.5`.
5. **Light and dark both work on every screen.** Light is the reference look; dark is provisional but complete (§2.2).
6. **Never rely on colour alone.** Every state also has a glyph, a text change, a weight change or a shape change.
7. **A thick bottom edge means "press me".** Every surface is one of four kinds: key, selected key, filled key or flat (§6). Only what can be pressed has an edge. No soft shadows, gradients, blur or see-through layers; the scrim behind sheets is the only overlay.
8. **One black button per screen or sheet at most, and the accent marks state, not actions.** The black button (`--strong`) is the one main action; every other button is a white key. The accent means "now" or "selected" and appears only in the places listed in §3.3. Green and red are only for results.
9. **No browser dialogs.** No `alert`, `confirm` or `prompt`; use the confirmation sheet (§7.10).
10. **Numbers are the hero.** Values are set large and heavy in `--font-num` with tabular figures, so digits line up. Units sit beside them, small and gray.

---

## 1. Who it's for and when

- **The user:** one person, using it mid-workout, one-handed, between sets, sometimes sweaty. They glance for one or two seconds; they don't read.
- **Design for the glance:**
  - The number you act on next is the biggest thing on screen.
  - The current item is obvious at arm's length.
  - Primary actions sit in the bottom 40% of the screen, in thumb reach.
  - Very little text. Labels are nouns, buttons are verbs, and there are no instructions on screen.
- **Build phases** are tagged `[1]`–`[12]`. Lay out every screen so later-phase parts drop into reserved slots without reshuffling it.

---

## 2. Theme and accent

### 2.1 How it works

| Attribute on `<html>` | Values | Missing means |
|---|---|---|
| `data-theme` | `light` · `dark` | Follow the OS (the "System" setting) |
| `data-accent` | `blue` `violet` `pink` `ocean` `orange` `black` | `blue` |

`tokens.css` uses the light values as its base and overrides them with dark when (a) the OS prefers dark and `data-theme` isn't `light`, or (b) `data-theme="dark"`. The two dark blocks must stay identical.

Set the attributes **before the stylesheet paints**, so there's no flash. The app lives in `tools/split/`, so every path below is relative. If SPEC lists meta tags, SPEC wins.

The store loads asynchronously, so the pre-paint script can't read it. When theme or accent changes, `store.js` also writes `{theme, accent}` to the localStorage key `split-theme`, and the script below reads that key:

```html
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
<link rel="icon" href="favicon-32.png" type="image/png" sizes="32x32">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Split">
<script>
  (function () {
    var s = {}; try { s = JSON.parse(localStorage.getItem('split-theme')) || {}; } catch (e) {}
    var r = document.documentElement;
    if (s.theme === 'light' || s.theme === 'dark') r.dataset.theme = s.theme;
    if (s.accent) r.dataset.accent = s.accent;
  })();
</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="tokens.css">
```

When the theme setting changes, set or remove `data-theme`. Then set both `theme-color` metas to `getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`; with "System", put back the two media-specific values.

### 2.2 Light and dark

- **Light** is the playful doc's palette, exact: a white page, `--ink` text, `--line` outlines, `--edge` bottom edges and `--fill` panels.
- **Dark is provisional:** the playful doc has no dark theme yet. It keeps the same surfaces and rules on a black page: keys and sheets are a step lighter than the page, the black button turns white (its edge goes gray), and each accent uses its brighter `--acc-night` with black on top.
- Selection, results and shape work the same way in both.

### 2.3 The accent tokens

An accent is three values that always change together. `tokens.css` holds the six accents in section 2; everything else uses the names below, so one setting recolours the whole app. The hex values are in `tokens.css` and the playful doc only.

| Token | Use it for |
|---|---|
| `--accent` | The solid: outlines of selected keys, the active tab, the current progress pill, switch on, muscle levels, the latest point or bar |
| `--accent-dark` | The bottom edge of anything selected or filled with the accent |
| `--accent-soft` | The fill of a selected key, the "Next" tag, the current exercise's tile |
| `--accent-text` | Text on `--accent-soft` (light: the dark value; dark: the solid) |
| `--on-accent` | Content on `--accent` |

There's no green or red accent, because those colours mean a result.

---

## 3. Colour

### 3.1 Semantic tokens

| Token | Use |
|---|---|
| `--bg` | Page, sticky header, dock, tab bar, cards, inputs |
| `--surface` | Sheets, chart tooltip |
| `--key-face` | The face of a white key |
| `--fill` | Information panels, empty states, emoji and exercise tiles, neutral tags, rep chips, a skipped set row |
| `--track` | Progress tracks, switch-off track, chart gridlines |
| `--line` | 2 px outlines of keys and cards, the line above bars, dividers |
| `--edge` | The 4 px bottom edge of a white key |
| `--mute` | Drawings only: empty check circles, a card's small bars. **Never text** |
| `--scrim` | Behind sheets |
| `--text` (`--ink`) | Primary text and numbers |
| `--text-2`, `--text-3` (`--gray`) | Secondary text, sub lines, units, column headers, inactive tabs. One gray today; two names, so a role can change |
| `--strong` / `--on-strong` / `--strong-edge` | The black button |

### 3.2 Results

Green worked, red didn't. Nothing else is green or red, and each one comes with an icon or a word.

| Meaning | Tokens | Non-colour cue |
|---|---|---|
| Done | `--state-done` (fills, icons), `--state-done-fg` (words), `--row-bg-done` | `check`, "Done" |
| Missed (below target) | `--state-missed`, `--state-missed-fg`, `--row-bg-missed` | `x` in the circle, the value shown as `4/5`, or `arrow-down` on a chip |
| Skipped | `--state-skipped` / `--state-skipped-bg` (gray: not a result) | `skip-forward`, values struck through |
| Destructive action | `--button-danger-fg`, `--danger` | The verb ("Delete", "Discard"), and it always asks first |
| Field error | `--input-border-error`, `--input-error-fg` | An icon and a sentence |
| Change up / hold / down | `--delta-up` / `--delta-hold` / `--delta-down` | The sign: `+5`, `±0`, `−10%` |

### 3.3 The only places the accent appears

1. **Selected keys** (§6): the current set row, the segments of a control that sets a value (§7.4), chips, effort values, picked rows, the lifted row while dragging.
2. **Now:** the current progress pill, the current exercise's tile, a running rest or hold (its number and bar), the "Next" tag on the one workout to do now, "In progress" on the session banner, today in the calendar.
3. **The active tab** and **switch on**.
4. **The latest point or bar** in a chart, and the point being scrubbed. The line and the other bars are ink or gray.
5. **Muscle levels** 1–3: the accent at 22%, 55% and 100%, in the figure, its legend, the muscle bars, the planning strip `[6]`, Train's last workout card and `[12]` Exercise settings (§8 Plan).
6. The swatches in Settings, which show the accents themselves.

Nowhere else: not buttons, headings, plain icons or links, not done or missed states, not the focus ring (`--focus-ring`, ink) and not a panel's background.

---

## 4. Typography

### 4.1 Fonts

- **Geist** for everything, from Google Fonts with `display=swap` (see §2.1). The fallbacks are in `--font-ui` / `--font-num`, which name the same font: `--font-num` marks a value.
- Figures are tabular everywhere (`font-variant-numeric: tabular-nums` on `body`).
- Three weights. **Loud is `--weight-semibold` (800):** titles, buttons, names, values. **Labels are `--weight-medium` (600). Quiet is `--weight-regular` (500):** body and meta. The token names are older than the values.

### 4.2 Scale

| Role | Size token | Weight | Colour | Notes |
|---|---|---|---|---|
| Screen title | `--fs-screen` | 800 | `--text` | "Train", "History" |
| Pushed screen's title | `--fs-screen-pushed` | 800 | `--text` | Beside or under a back key |
| Date and kicker | `--fs-caption` | 600 | `--text-3` | "Sunday, Nov 22" |
| Section heading ("section label" below) | `--fs-section` | 800 | `--text` | Sentence case; its count at the right is `--fs-caption` `--text-3` |
| Small label | `--fs-caption` | 600 | `--text-3` | Field labels, the dock's context line |
| Workout name on a card | `--fs-title` | 800 | `--text` | |
| Last workout's name | `--fs-card-name` | 800 | `--text` | |
| Sheet title | `--fs-sheet-title` | 800 | `--text` | |
| Exercise name (Session) | `--fs-button-sm` | 800 | `--text` | Not current: `--fs-caption` 600 `--text-2` |
| List row title, body | `--fs-body` | 800 / 500 | `--text` | |
| Sub line, why line, meta | `--fs-caption` | 500 | `--text-3` | Numbers that matter in it: `--text` 800 |
| Buttons | `--fs-button-lg`, 44 px keys `--fs-button-sm` | 800 | | |
| Column header, tag, tab label | `--fs-label` | 600 (tag, active tab: 800) | | |
| Chart labels | `--fs-micro` | 500 | `--chart-axis` | |

Numbers, all 800 unless the table says otherwise:

| Where | Token | Unit beside it |
|---|---|---|
| Hold timer | `--fs-num-display` | none |
| A lift's e1RM, a pace or speed (detail screens) | `--fs-num-xl` | `--fs-unit` |
| Current exercise's target, stepper value, rest countdown, Stats cards, summary stats | `--fs-num-lg` | `--fs-unit` |
| Elapsed time | `--fs-num-md` | none |
| Target of an exercise that isn't current, collapsed weight | `--fs-card-name` | `--fs-unit-sm` |
| Current set row | `--fs-num-row-current` (three wide values or a stage list: `-sm`) | none (the column header carries it) |
| Other set rows | `--fs-num-row` (upcoming: 500) | none |
| List trailing value | `--fs-num-sm` | none |

Tracking and line heights go with the size: `--tracking-*` and `--lh-*`, from the playful doc's table.

### 4.3 When to use mono

"Mono" in this file means a value: `--font-num`, 800, tabular. It's Geist, not a monospace font.

- **Mono:** any value read as data. That covers weight, reps, time, duration, distance, pace, speed, set numbers, counts in a data position (`5/16`, `12` next to a chip), deltas (`+5`), percentages, effort values and A1/A2 badges.
- **Plain:** numbers inside a phrase of words. That covers dates ("Sep 26"), "6 exercises", "3 rounds" in prose, and the why reason, so the phrase reads as one line.
- **Units are never mono.** Write `95` (mono) then `lb` smaller, 600, `--text-3`, baseline-aligned, gap `--unit-gap`.

### 4.4 Rules

- Labels are sentence case, with no `text-transform` and no tracking `[13]`. They stand apart by size and weight, not capitals.
- Names truncate on one line with an ellipsis (`min-width: 0` on flex children). **Numbers never truncate, wrap or shrink.** Shorten the label instead.
- No italics. No underlines except links in prose.

---

## 5. Layout

### 5.1 The frame

- Side padding is `--page-x` (16). Session and the Library sheet use `--page-x-dense`, which is the same today.
- Content is capped at `--app-max-w` (480) and centred on wider screens.
- Respect safe areas: the header pads by `--safe-top`; the dock and tab bar by `--safe-bottom`.

### 5.2 Anatomy of a screen

From top to bottom: title block or sticky header, then the scrolling content, then the **tab bar** or the **dock**.

- **Tab-bar screens** (Train, History, Stats, Plan): the content needs bottom padding of `calc(var(--tabbar-h) + var(--tabbar-pad-bottom) + var(--section-gap))`. That clears the tab bar and leaves one section gap of room, so the last card never sits tight against the bar. The page's `scroll-padding-bottom` uses the same value, so focus and `scrollIntoView` stop above the bar too.
- **Full-screen flows** (Session, Summary, detail screens, editors) have no tab bar. Session and Summary use the dock. Pushed screens have a back key (`chevron-left`) at top left.

### 5.3 Spacing

- Cards in a list: `--stack-gap`.
- Labelled sections: `--section-gap`.
- Inside a card: `--card-gap`; padding `--card-pad`, or `--card-pad-dense` for session cards and grouped list rows.
- An information panel's padding: `--card-pad-panel`.
- Heading to its content: `--label-gap`. A screen's header to its content: `--head-gap`.
- Between rows that are keys: `--row-gap-keys`. Between keys in one group: `--key-gap`.

### 5.4 Fitting 360 px

- Grid tracks use `minmax(0, 1fr)` and flex children get `min-width: 0`.
- The only fixed widths are column tokens (`--col-set`, `--col-action`), `--rail-card-w` and control sizes.
- Rows of chips that may overflow stay on one line and scroll sideways (`overflow-x: auto`, `scroll-snap-type: x proximity`, padding `--page-x`, no visible scrollbar). Don't wrap them into a second row.
- **Sideways rows on wider screens.** When the window is wider than `--app-max-w`, the column's edge is no longer the screen's edge, so a row of cards on the page stops bleeding past the side padding: it is clipped flush with the content edge, in line with everything else on the screen. A card cut off at that edge looks broken, so here each card takes the full width of the row, with no peek, and the scroll buttons flip through them one at a time. (Media queries can't read tokens, so this switches at `min-width: 481px`, one more than `--app-max-w`. Change the two together.) Rows inside sheets keep bleeding to the sheet edge, which is visible.
- **Scroll buttons.** On wider screens (the same `min-width: 481px` switch), a row with more than one card gets a pair of small Icon keys whatever the pointer, because a tablet is touch too and full-width cards need a visible way through. They are `chevron-left` and `chevron-right`, `--icon-btn-sm` white keys. They sit at the right of the row's section label, with the right one on the content edge. Each scrolls by one card plus `--stack-gap`, smooth unless reduced motion is on. At either end of the row, that end's button is disabled (`aria-disabled`, `--disabled-opacity`, still focusable). Each has an `aria-label` naming the direction and the row ("Earlier workouts in Upper/Lower", "Later workouts in Upper/Lower"). Phone-width screens never show them, and a row with one card shows none. They never replace scrolling, so swipe, trackpad and keyboard focus still work.
- **Position count.** With the scroll buttons comes a count of the card in view, `2 / 4`: the section label's count style, just before the buttons and centred on them. It follows the scroll, so swiping and the buttons both move it: the card in view is the one whose start is nearest the row's start. It shows and hides with the buttons. It's `aria-hidden`, because the list already tells a screen reader how many cards it has, and a live count on every scroll would be noise.

### 5.5 Thumb zone

The bottom 40% holds what you do repeatedly: Log, Resume, Start, Rest controls, the effort picker, sheet confirms. The top holds what you do rarely or should think about first: Finish, Minimize, Back, Settings, New routine.

Train's last workout card leads (it's for reading, not repeated tapping). `[13]` Empty workout and Log cardio sit behind the header's ＋, so they cost no room on the page: as buttons they either pushed the plan down or fell below the fold.

### 5.6 Zoomed in

A 390 px phone zoomed to 200% is a 195 px page, narrower than any phone. At `max-width: 300px`, `tokens.css` (section 5) brings the largest type and the paddings down, and the last section of `style.css` wraps or stacks what sat side by side. Targets stay 44 px. A set table that still can't fit scrolls sideways inside its card; the page never does. Change the width in both files together (a test checks).

---

## 6. Shape and elevation

There's no elevation. Every surface is one of four kinds:

| Kind | Look | Used for |
|---|---|---|
| **Key** | `--key-face`, `--line-w` `--key-border` outline, `--key-edge-w` `--key-border-edge` at the bottom | Every button, chip, stepper button and row that can be pressed, segments that set a value (§7.4), and cards that are one button |
| **Selected key** | `--key-selected-face`, `--key-selected-border`, `--key-selected-edge`, text `--key-selected-fg` | The chosen one of a group, picked rows, the current set row, a row being dragged |
| **Filled key** | `--button-primary-bg` with a `--button-primary-edge` edge | The one black button |
| **Flat** | `--fill` with no outline (information panels), or `--card-bg` with a `--card-border` outline and no edge (cards and tiles that hold controls) | Everything that can't be pressed as a whole, and the track of a sliding segmented control (§7.4) |

- One rule in `style.css` makes keys and one makes selected keys. Add a new kind of key to those lists instead of drawing it again.
- A card that holds a button is flat, because controls don't nest. The Library's and Plan's rows look like keys but aren't buttons: their button is stretched over the row, and the check circle, switch, grip or ⋯ sits on top of it. `[20]` Plan's routine and workout cards are built the same way.
- Pressing a key: §9.
- **Radii:** `--radius-card` (cards), `--radius-panel` (information panels, empty states), `--radius-sheet` (sheet top corners), `--radius-key` (44–48 px keys), `--radius-key-lg` (52–56 px keys and rows), `--radius-tile`, `--radius-row`, `--radius-input`, `--radius-tag` (A1/A2 badges), `--radius-check` (a chart's label). `--radius-pill` is only for switches, sliding segments (§7.4), tags, progress, check circles, rep chips and swatches.
- **Lines** are `--line-w` (2 px). `--hairline` (1 px) is only for dividers inside an information panel and chart gridlines.

---

## 7. Components

Markup snippets show structure. Styling always goes through tokens.

### 7.1 Buttons

| Variant | Look | Size | When |
|---|---|---|---|
| **Primary** | Filled key (black) | `--btn-h` (dock: `--control-h-lg`) | The one main action: Log, Resume, Done, Add N, Save. **At most one per screen or sheet.** |
| **Strong** | Filled key (black) | `--btn-h` / `--control-h-lg` | Hero moments with no Primary: Start on the first routine's next workout (Train), Stop a hold, Skip rest. It looks the same as Primary; the variants stay separate so either can change on its own. |
| **Secondary** | White key | `--btn-h`, 44 px (`--control-h-sm`), dock `--control-h-lg` | Finish, Save beside Save and log, −15 / +15, every other Start |
| **Outline** | White key | `--btn-h` / `--control-h-sm` | Add exercise, Add workout and Add cardio `[18]`, Import, Export in a confirmation |
| **Quiet** | Text only, no key: a plus or icon, then the label in `--button-quiet-fg` | `--control-h-sm` tall | Add set, Add round, New, Show older |
| **Danger** | White key, label in `--button-danger-fg` | `--btn-h` / `--control-h-sm` | Delete, Discard; always confirmed through a sheet |
| **Icon** | Filled: a white key. Otherwise bare | `--icon-btn` / `--icon-btn-lg` | Back, Minimize, close, ＋, Settings and a row's scroll buttons (§5.4) are keys; ⋯ is bare. Always has `aria-label`. |

- Labels are 800 in `--fs-button-lg`, or `--fs-button-sm` at 44 px tall. Side padding is `--btn-pad-x` / `--btn-pad-x-sm`; corners `--radius-key-lg` / `--radius-key`.
- An icon goes before the label, with a gap of `--space-2`.
- Press feedback: the key drops by its edge (§9).
- Disabled buttons lose their edge, use `--disabled-opacity` and `aria-disabled="true"`, and stay focusable.
- Always use real `<button type="button">`, or `<a href>` for navigation.

### 7.2 Inputs

- A label sits above the field, never inside it: `--fs-caption` 600 `--input-label`, gap `--space-2`.
- The field is `--control-h` tall, `--radius-input`, `--input-bg` with a `--line-w` `--input-border` outline and no edge: it's typed in, not pressed. It looks the same on the page and in a sheet. Text is `--fs-body`, and never smaller (iOS zooms below 16).
- Focus turns the outline `--input-border-focus` (ink), with no focus ring in addition.
- An error turns it `--input-border-error`, with an icon and the reason under the field in `--input-error-fg`, tied to the field with `aria-describedby`.
- Placeholders (`--input-placeholder`) are **general, never one specific value**:
  - A name field names the kind of thing: "Exercise name", "Workout name", "Routine name".
  - A search field lists a few broad terms that each match many results: "Squat, row, run…".
  - Never a single real-looking entry ("Bench press", "Seal row", "Upper A", `95`). It reads as a suggestion, or as data already typed in.
  - Numeric fields have no placeholder. A blank value shows as `—`.
- Numeric fields use `inputmode="decimal"` (`"numeric"` for reps) and the mono font.

### 7.3 Stepper and the Value sheet

- **Stepper:** [− button] value [+ button] in one row, `--space-2` apart, with no box around them.
  - The buttons are `--icon-btn-lg` keys.
  - The value is mono `--fs-num-lg` with its unit `--fs-unit`. Tapping the value turns it into a numeric input.
- **Quick chips** sit under a weight stepper: a row of equal `--control-h-sm` keys, mono `--fs-button-sm`.
  - lb: `−5` `+2.5` `+5` `+10`
  - kg: `−2.5` `+1.25` `+2.5` `+5`
  - time: `−15` `+15` `+30` (seconds)
- **Value sheet:** opens when you tap any value cell in a set row.
  - Title: "Set 3 · Overhead press". `[12]` A typed set's title names its type: "Drop set 4 · Overhead press", "Myo-reps 4 · Overhead press".
  - Steppers: weight (or added weight), then reps (or time; cardio: time, then distance or speed).
  - A switch row "Apply to later sets", on by default for weight. `[15]` It reads "Apply weight to later sets" ("Apply added weight to later sets" on bodyweight), because weight is all it carries (SPEC §3 Session). It shows only while a later set of the exercise isn't logged, and never on cardio.
  - Primary "Save".
  - `[15]` **Save and log:** in a session, for a set that isn't logged (upcoming, current or skipped), the footer is one row: Secondary "Save", then Primary "Save and log" (`check`) taking the rest of the width, `--space-3` apart. Save and log closes the sheet and logs the set as the dock's Log does: the rest starts, the live region announces it, and the current ring moves on. A logged set, and every set in History, keeps the single Primary "Save". The Blank weight path (§7.13, "Enter weight") opens this same sheet, so typing the weight and logging is one tap.
- **Parts `[9]`:** under the main values, one row per part: number, weight (drop sets only), reps and a remove button in a fixed right-hand column. Tapping a value opens its stepper below the row, one at a time. Quiet "Add drop" or "Add mini-set" sits under the list, up to 8 parts. The last part can't be removed; change the set to Normal instead. In a session, targets use `--tap-min`.
- `[19]` **No weight:** for an exercise that doesn't track weight, there's no weight stepper and no "Apply weight to later sets". A drop set's part rows are number, reps and remove, like a mini-set's.

### 7.4 Segmented control

It has two looks. **A control that switches what's shown below it slides. A control that sets a value is a row of keys.**

- **Sliding:** a pill that moves along a track.
  - Used for Muscles/Lifts/Cardio, the Stats range (Week/Month/All, compact), the chart range (3M/1Y/All), and Distance/Speed in the cardio value fields.
  - The track is `--fill` with a `--line-w` `--line` outline and `--radius-pill`. Segments are equal, `--control-h-sm` tall inside it, unless a label needs more room.
  - The pill is `--key-face` with a `--line-w` `--ink` outline, exactly as big as its segment. No thick edge and no accent.
  - The chosen label is `--text`, the others `--text-2`, all `--fs-body-sm` 800. The pill is the non-colour cue.
  - The pill slides over `--dur-base` `--ease-out`, from wherever it was, on a tap or an arrow key. That holds when the choice draws the whole screen again (Stats, the chart range). With reduced motion on, it jumps.
  - Zoomed in (§5.6), it stays on one line, with its labels in `--fs-label`.
- **Keys:** a row of keys, `--key-gap` apart, with no track behind them.
  - Used for units, effort column, theme, keep history, effort target, set type, use on and kind.
  - Each is `--control-h-sm` tall and grows with its label, in `--fs-body-sm` 800.
  - The selected segment is a selected key. Its outline, edge and fill all change, so it never rests on colour alone.
- Both use `role="radiogroup"` with `role="radio"` and `aria-checked` on each segment.
- **Compact `[11]`:** for a control that sits in a label row, on calm screens only. The sliding look, but with segments sized to their labels, at least `--tap-min-calm` wide. Used for the Stats range (§7.17).

### 7.5 Effort picker (RIR / RPE)

- It lives in the dock (§7.14), one tap from Log.
- It shows when the effort setting isn't Off, or when the set has an effort target `[8]`. A target's scale wins over the setting's, and its value is pre-selected.
- A label at the left ("RIR" or "RPE", `--fs-label` 600 `--text-3`) is `aria-hidden`, and the group has an `aria-label`. Then the values, `--key-gap` apart, with no track behind them.
- Each value is a key, `--control-h` tall and at least `--tap-min` wide, in mono `--fs-button-lg`. The chosen one is a selected key.
- **RIR:** `0 1 2 3 4 5+`. Six values, flex 1, which fits at 360.
- **RPE:** `6 6.5 7 7.5 8 8.5 9 9.5 10`. **One line that scrolls sideways**:
  - Values are fixed at `--control-h` wide, with `scroll-snap-align: center`.
  - On open, scroll so 7–10 are visible.
  - Never wrap to two rows.
- **Pre-selection:**
  - Default to the target effort, or else the last value used for this exercise.
  - If neither exists, nothing is selected and the set logs without effort.
  - Tapping the selected value deselects it.

### 7.6 Switch row

- The whole tile is the target: a `<button role="switch" aria-checked>` spanning the row.
  - At least `--list-row-h` tall, outlined with `--card-border` and no edge: the switch, not an edge, says what it does.
  - The label is `--fs-body` 800.
- The switch is `--switch-w` × `--switch-h` with a `--switch-thumb` thumb.
  - Off: `--switch-off-track` / `--switch-off-thumb`, thumb left.
  - On: `--switch-on-track` / `--switch-on-thumb`, thumb right.
  - Thumb position is the non-colour cue.

### 7.7 Chips and tags

- **Filter chip:** a `--chip-h` (44) key, text `--fs-body-sm` 800.
  - Selected: a selected key, with a leading `check` when multi-select.
  - Counts follow the label in mono `--chip-count-fg`; on a selected chip they take its colour.
- **Tag** (not interactive): `--tag-h` (cards: `--tag-h-sm`), `--radius-pill`, `--fs-label` 800, no outline.
  - Neutral: `--tag-neutral-bg` / `--tag-neutral-fg` ("Superset", "Next" on a routine that isn't first, Drop, Myo).
  - Now: `--tag-now-bg` / `--tag-now-fg`, only for "Next" on the one workout to do now.
  - **PR:** plain `--tag-pr-fg` text, "PR". A best is news, not a state, so it has no colour.

### 7.8 Cards, lists and section labels

- **Card** (holds controls, or is one): `--card-bg`, `--line-w` `--card-border`, `--radius-card`, padding `--card-pad`. Only a card that is one button has an edge.
- **Information panel** (nothing to press): `--fill`, no outline, `--radius-panel`, padding `--card-pad-panel`. The calendar, summary, muscle bars, charts, figure and calculator's card.
- **Current card** (the exercise holding the current set, the session banner): its outline is `--card-border-current` (ink).
- **Empty card:** an information panel with centred content (§7.18).
- **Lists you can press** ("grouped list" below): each row is its own key, `--row-gap-keys` apart. A row in one that can't be pressed is flat `--fill`.
- **Lists you can't:** one information panel, its rows separated by hairlines.
  - Each row: at least `--list-row-h` tall, side padding and gap `--row-pad-y`.
  - Contents in order: an optional bare icon (`--icon-lg` box, `--text-2`), then title `--fs-body` 800 with sub line below (gap `--gap-hair`), then trailing value (`--fs-num-sm` `--text-3`), then `chevron-right` in `--text-2`.
  - The whole row is the `<a>` or `<button>`.
- **Section label row:** the heading at left, and a count or a control at right.

### 7.9 Tab bar

- Fixed to the bottom edge, as wide as the content column: `--tabbar-bg` (solid) with a `--line-w` `--line` line on top. Padding `--tabbar-pad-top`, and `--tabbar-pad-bottom` for the home indicator.
- Each item is an `<a>`, `--tab-h` tall and at least `--tab-min-w` wide, sharing the width: icon `--icon-tab` over label `--fs-label`.
  - Active: `--tab-active`, label 800, a heavier icon stroke, and `aria-current="page"`. The weight is the non-colour cue.
  - Inactive: `--tab-inactive`, label 600.
- Tabs: **Train** (`dumbbell`), **History** (`history`), **Stats** (`chart-column`) `[2]`, **Plan** (`clipboard-list`). Hide Stats until phase 2. Settings opens from a round icon button (`settings`) at the top right of Train.
- **Labels `[5]`:** Train, History, Stats, Plan. Icons and routes don't change.

### 7.10 Sheets

- **Bottom sheet:**
  - `--sheet-bg`, top corners `--radius-sheet`, at the full app width, with no outline or edge.
  - A grabber (`--grabber-w` × `--grabber-h`, `--sheet-grabber`, `--radius-pill`) sits 8 px from the top.
  - Padding `--page-x`, with `--dock-pad-bottom` at the bottom; maximum height `--sheet-max-h`.
  - The header holds the title (`--fs-sheet-title` 800) and a close key (`x`).
  - `[18]` `--space-3` of clear space under the header belongs to the header, so scrolled content never touches its keys. The content adds no space of its own at the top, except `--space-1` where a key or chip comes first, so its focus ring isn't clipped.
  - Fields, lists and switch rows inside it look as they do on the page.
  - The sheet's Primary action is pinned at its bottom.
  - Behind it: `--scrim`. A modal dialog is in the top layer, so it needs no z-index.
  - Use `<dialog>` with `showModal()`, so focus is trapped and Esc closes it, and style it yourself.
  - A tap on the scrim or Esc cancels.
  - `[15]` **Above the keyboard:** while the on-screen keyboard is up, the sheet's bottom sits on the keyboard's top edge and its maximum height shrinks by the keyboard's height, so the focused field and the content under it stay in view. The inset comes from `visualViewport` at runtime (a measurement, not a design value), set as a custom property on the sheet. With no `visualViewport`, nothing changes.
  - `[15]` A sheet never focuses a text field as it opens, so the keyboard only comes up when I tap one. Initial focus goes to the sheet's first control that isn't a text field, or its close button. Name sheets and the emoji sheet, whose whole job is typing, are the exception.
- **Action sheet** (the ⋯ menus): a sheet whose body is a grouped list of actions. Each row has an icon, a label and nothing trailing. Destructive rows go last, in `--danger`.
- **Confirmation sheet** (replaces every browser dialog):
  - A title that asks the question ("Discard this workout?").
  - One line of consequence in `--text-2` ("16 logged sets will be lost.").
  - Two full-width buttons stacked with `--space-3` between them: the **Danger** verb ("Discard"), then **Secondary** "Keep going" or "Cancel".
  - When there's data to save first (Keep history, Delete history), an Outline "Export" (`download`), `--control-h-sm`, sits under the line. It downloads without closing the sheet.
  - Initial focus goes on the safe button.
  - It's also used for a set type change that deletes parts `[9]`.
  - No checkbox and no "Don't ask again".

### 7.11 Session header and progress

- **Sticky header** (`--header-bg`, no line under it, `--z-header`).
  - Row 1 is a 3-column grid (`minmax(0,1fr) auto minmax(0,1fr)`):
    - Left: Minimize, a key (`chevron-down`).
    - Centre: the workout name as a small label over the elapsed time (mono `--fs-num-md`).
    - Right: **Finish** (Secondary, `--control-h-sm`).
  - Row 2 is the progress segments plus a count: `5/16` in mono, then "sets" in `--text-2`, both `--fs-caption`.
- **Segments:** one per planned set, height `--progress-h`, gap `--progress-gap`, flex 1, `--radius-pill`.
  - Logged sets (done or missed) are `--progress-fill` (green), the current one `--progress-current` (the accent), and the rest `--progress-track`.
  - The segments are `aria-hidden`; the count text carries the meaning.
  - Above 30 sets, draw a single continuous bar instead.

### 7.12 Exercise card (Session)

```
┌ card (--card-pad-dense) ──────────────────────────┐
│ [tile] Overhead press                       [⋯]  │  name + options
│        95 lb  3 × 5                              │  target hero
│ +5 · hit 3×5 on Sep 26                           │  why line
│ Set  lb   Reps  RIR                              │  column headers
│ [ set rows … ]                                   │
│ + Add set                                        │  Quiet button
└──────────────────────────────────────────────────┘
```

- **Tile:** an `--ex-tile` square before the name with the kind's icon: gray, `--ex-tile-bg-current` with an accent icon for the exercise being done, and a green `check` when it's done. `aria-hidden`: the name line says "Done".
- **Only the current exercise is loud.** The others show their name and hero smaller (§4.2).
- **Target hero:** the number you act on, then the set structure.

  | Kind | Hero (mono `--fs-num-lg` + unit) | After it (mono `--fs-section` `--text-2`) |
  |---|---|---|
  | Weighted | `95` lb | `3 × 5` |
  | Bodyweight | `8` reps | `3 sets · BW` or `3 sets · +10 lb` |
  | Timed | `0:45` | `3 sets` or `3 sets · +25 lb` |
  | Cardio | `20:00` | `5.0 km` or `10.0 km/h` |

  For a rep range `[2]`, the hero is the target for today and after it comes `3 × 8–12`.
- **Effort target hero `[8]`:** `RPE` or `RIR` as the unit before the value (mono `--fs-num-lg`), then `3 sets`. Weight and reps stay in the set rows as normal values, never as targets or misses. Rows use the effort columns in the target's scale. In a mixed workout, each exercise shows its own scale.
  `[19]` With a rep range, `3 × 15–20` takes the place of `3 sets`. It's a range to aim for, so the rows still never read as a miss.
- **Why line:** one line, truncates. See §12.2.
- **The ⋯ action sheet:** Swap exercise, Exercise settings, Remove from this session; in the plan: Move up, Move down, Superset with next. (Only Remove was built: Swap is a SPEC v2 idea and SPEC has no Exercise settings in a session.)
  `[15]` In a session: **Move up** (`arrow-up`), **Move down** (`arrow-down`), **Superset with next** (`link`) or **Ungroup** (`unlink`), then **Remove from this session** (`trash-2`, last, in `--danger`). The rules match the workout editor's: a lone exercise hops over a superset instead of landing inside it, and Move up / Move down are disabled at the ends (`aria-disabled`). On a superset card each block's label row has its own ⋯. After a change, focus goes to the moved exercise's ⋯, and the current set's ring follows the new order without scrolling.
- **Collapsed exercise:** when every set is logged or skipped, the card collapses after `--dur-base`.
  - Line 1: the name, then "· Done" in `--state-done-fg`, beside the tile's green check.
  - Line 2: the weight (mono `--fs-card-name` + unit), then one **rep chip** per set (`--rep-chip` tall, `--radius-pill`, `--rep-chip-bg`, mono `--fs-caption`). At the right, a `chevron-down` key to expand.
  - `[19]` **No weight:** line 2 is only the rep chips.
  - Done chip: just the reps. Missed chip: reps plus `arrow-down` (`--icon-xs`) in `--state-missed-fg`. Skipped chip: `skip-forward` in `--state-skipped`.
  - The card stays flat, because its expand button is its own control.
- **Superset:**
  - One card with a "Superset" neutral tag and `3 rounds` (mono `--fs-caption` `--text-3`) at the top.
  - Then each exercise in its own block, separated by a `--line-w` `--divider` line.
  - Each block starts with a badge (`A1`, `A2`, …: `--radius-tag`, `--fill`, mono `--fs-num-xs`) before the name, then the hero, the why line and its own set rows.
  - The card ends with Quiet "Add round".
  - Letters run A, B, C… in workout order.

### 7.13 Set rows

The row is a CSS grid using the column token for its kind. Weighted and bodyweight use the `-plain` variant when the effort setting is Off and the set has no effort target `[8]`. Timed has four tokens: with effort or without, and for each a `-plain` variant for rows with no weight column. Cells are `<button>`s (value cells open the Value sheet), and the last column is a 44 px button around a `--check-box` circle.

| Kind | Columns (headers) | Token |
|---|---|---|
| Weighted | Set · lb/kg · Reps · RIR/RPE · ✓ | `--cols-weighted` |
| Weighted, no weight `[19]` | Set · Reps · RIR/RPE · ✓ | `--cols-timed-effort-plain` (the same four columns); without effort: `--cols-timed-plain` |
| Bodyweight | Set · Reps · +lb · RIR/RPE · ✓ (`—` when no added weight) | `--cols-bodyweight` |
| Timed | Set · +lb · Time · RIR/RPE · ▶ (the weight column is dropped if no set has weight) | `--cols-timed-effort` / `--cols-timed-effort-plain`; effort Off: `--cols-timed` / `--cols-timed-plain` |
| Cardio | Set · Time · Dist (or Speed) · Pace (or Speed), read-only in `--text-3` · ✓ | `--cols-cardio` |

Effort appears on every kind except cardio (SPEC §3).

States:

| State | Row | Set number | Values | Action box | Non-colour cue |
|---|---|---|---|---|---|
| **Upcoming** | `--row-h`, no fill or outline, text `--row-fg-upcoming` | gray | Targets, `--fs-num-row` 500; effort `–` | Empty circle, `--outline-w` `--check-empty` (timed: `play`) | Lighter weight, empty circle |
| **Current** | `--row-h-current`, a selected key | `--key-selected-fg` | `--fs-num-row-current`; effort pre-filled in gray | Empty circle outlined in the accent | Outline and edge, bigger numbers, named in the dock |
| **Done** | `--row-h`, `--row-bg-done` (green at 10%) | `--state-done-fg` | `--fs-num-row` | `--state-done` circle, white `check` | ✓ |
| **Missed** | `--row-h`, `--row-bg-missed` (red at 10%) | `--state-missed-fg` | The short value in `--state-missed-fg`, then `/5` in `--fs-caption` gray. When both don't fit the column (a missed time, `28:20/30:00`, at 360), the `/target` wraps under the value; neither part ever breaks | `--state-missed` circle, white `x` | `4/5`, ✕ |
| **Skipped** | `--row-h`, `--row-bg-skipped` | gray | Targets in gray with `line-through` | `--state-skipped-bg` circle, `skip-forward` | Icon and strike-through |

- Padding-left is `--row-pad-left`, less the outline's width on the current row, so the columns line up.
- Rows are separated by `--row-gap`. The columns touch: each cell fills its column, so there's no dead space between targets.
- **The current set** is the first set, in workout order, that isn't logged or skipped. Inside a superset the order is A1·1, A2·1, A1·2, A2·2…
  - Only one row is current on the whole screen.
  - When it changes, scroll it into the middle third: `scrollIntoView({block: 'center'})`, smooth unless reduced motion is on.
- **Logging** sets the values shown in the row. Then the row is done if every target is met, and missed otherwise. For timed sets, compare time; for cardio, compare distance, or else time.
- **Action box by state:**
  - Upcoming or current: logs that set; logging out of order is allowed. Timed `[3]`: ▶ starts a hold on that set (§7.14), in or out of order; the set being held shows `square` instead, and tapping it stops the hold like Stop.
  - Done or missed: opens set options (Edit, Mark skipped, Unlog, Remove set).
  - Skipped: unskips it.
- Every row gets an `aria-label` such as "Set 3, current, 95 pounds, 5 reps".
- **Blank weight** (first time, no start weight): the cell shows `—` in `--text-3`. On the current row, the dock's Log button reads "Enter weight" and opens the Value sheet, not logging.
- **No weight `[19]`:** an exercise that doesn't track weight has no weight column, in a session or in History, so there's no `—` either. The entry's `noWeight` decides it, never a blank weight (SPEC §3 Session). No label mentions a weight: "Set 2, current, 18 reps, RPE 8".
- **AMRAP sets** `[2]` show their target as `5+`: the `+` is in the same mono at `--text-3`. Logging records the actual reps.
- **Set types `[9]`:** a D or M badge (§7.12's badge style) sits under the set number. Below the values, a full-width button in mono `--fs-num-sm` `--text-2` lists the parts, e.g. `75 × 8 · 60 × 8` or `5 · 4 · 3`. It opens the Value sheet and is at least `--tap-min` tall. It wraps between parts, never inside one. Its `aria-label` gives the type and every part. In History, it follows the calm minimum. A collapsed set chip adds D or M before its value.
- **Set types `[12]`** replace `[9]`'s badge and parts line. A typed set reads as its type, not as a Normal set followed by extras. It's still one set: one number, one box and one tick.

  ```
  SET  LB    REPS
   3   95    5                [✓]
   4   Drop set               [ ]
       95 × 5 · 75 × 8 · 60 × 8
  ```

  - **Type line:** the set number stays in the Set column. Where the value cells were, "Drop set" or "Myo-reps" (`--fs-button-sm`, in the colour the row's values have in its state) spans the value columns. It's a button that opens the Value sheet. The effort cell keeps its column, and the box keeps its place.
  - **Stage list:** under the type line, a full-width button lists every stage (SPEC §4), the main set first. It's mono at the row's number size for its state (`--fs-num-row-current-sm` when current, else `--fs-num-row`):
    - Drop: `95 × 5 · 75 × 8 · 60 × 8`.
    - Bodyweight drop: `BW × 8 · BW × 6`, or `+20 × 8 · +10 × 8` with added weight.
    - Myo-reps: `95 × 12 · 5 · 4 · 3`, the main weight and reps, then each mini-set's reps.
    - `[19]` No weight: each stage is its reps only, `18 · 12 · 10`, for drops and myo-reps alike. The list's label reads "Drop set: 18 reps; then 12 reps; then 10 reps. Edit".
    - A blank value is `—`.
  - The list wraps between stages, never inside one. It opens the Value sheet and is at least `--tap-min` tall (in History, the calm minimum).
  - **State:** the list follows the row's state like any value.
    - Only the main set is judged, so a miss shows on the first stage only: `4/5`, as in a missed cell. The other stages stay plain.
    - Skipped strikes the whole list through in `--text-3`.
    - An AMRAP main set shows `5+` until it's logged.
  - **Names:**
    - The box's `aria-label` says the type, the stage count and the main values: "Set 4, current, drop set, 3 stages, 95 pounds, 5 reps".
    - The list's `aria-label` reads every stage: "Drop set: 95 pounds, 5 reps; then 75 pounds, 8 reps; then 60 pounds, 8 reps. Edit".
  - A collapsed set chip still adds D or M before its value.

### 7.14 The dock (Session)

The dock is fixed to the bottom and always visible. It's the home of the main mid-workout action.

- `--dock-bg` with a `--line-w` `--dock-border` line on top, `--z-dock`.
- Padding `--space-3`, `--page-x-dense` at the sides and `--dock-pad-bottom`; children stacked `--label-gap` apart.
- It must stay **190 px or less** with effort on. Content scrolling under it needs matching bottom padding.

**Log state** (default):
1. A context label (section-label style, `--text-3`): "Overhead press · Set 3 of 3". In a superset: "A1 · Chin-up · Round 2 of 3".
2. The effort picker (§7.5), if effort is on or the set has an effort target `[8]`.
3. A row with **Primary** `check` + "Log" + the values in mono (`95 × 5`, `8 reps`, `0:45`, `20:00 · 5.0 km`), flex 1 and `--control-h-lg` tall. Beside it, an `ellipsis` key (`--icon-btn-lg`) for set options: Skip set, Add set, Edit values. For a timed set with a time `[3]`, "Log 0:45" comes first: it logs the values shown without the timer.

What the Primary button becomes:
- Timed sets in phase 3: **Start hold** (`play` + `0:45`).
- When no set remains: **Finish** (Primary).
- In an empty session: **Add exercise**.

Also:
- **Dock `[9]`:** Log shows the main values, then `+2` for two parts. Its label says "plus 2 drops" or "plus 2 mini-sets". The dock still has to stay within its height limit.
- **Dock `[12]`:** for a typed set, the context label names the type in place of "Set": "Overhead press · Drop set 4 of 4", "A1 · Chin-up · Myo-reps, round 2 of 3". Log doesn't change.
- **No weight `[19]`:** Log reads `18 reps`, as for bodyweight, and logs in one tap: it never becomes "Enter weight". The rest's next set reads "Curl 18 reps".
- **Rest Off `[5]`:** after Log, the dock stays in its Log state, with no Rest or Go.

**Rest state** `[3]` (after logging, when rest is set):
- The context line becomes "Rest", then the next set: "Rest · Next · Overhead press 95 × 5".
- One row: the countdown at the left (mono `--fs-num-lg` in `--accent`: it's what's happening now), then **−15** and **+15** (Secondary) and **Skip** (Strong), all `--control-h-lg`.
- Under it, a `--progress-h` bar that empties (`--progress-current` on `--progress-track`).
- At 0:00 the number and the label turn `--state-done-fg` and the label becomes "Go". Vibrate where supported (iOS won't, so don't depend on it), then return to Log state.
- Keep the end time as a timestamp, not a counting interval, so it survives backgrounding and reloads.

**Hold state** `[3]` (from ▶ on a timed row or Start hold):
- A count-in of 3 · 2 · 1 in `--fs-num-display`, one per second, text only.
- Then a count-up `0:12`, in `--accent`, with `/ 0:45` after it in `--text-2` and a bar that fills.
- At the target the number and bar turn green and a `check` appears; counting continues.
- **Stop** (Strong, full width, `--control-h-lg`, `square` icon) logs the elapsed time, then the rest starts as after any log. Stopped before a whole second is held (in the count-in), the hold is cancelled and nothing is logged.
- The context label names the set being held, which may not be the current one. The hold takes the dock over a rest that's running; the rest's timestamps stay.

Announce state changes in a visually hidden `aria-live="polite"` region ("Set 3 logged. Rest 2 minutes.").

### 7.15 Lift card (Stats) `[2]`

One full-width key per row with `--stack-gap` between them. The name runs across the top; the hero and footer stack on the left, with the mini bars beside them on the right.

- Row 1: the name, plus a PR tag if the latest session set a new best.
- The hero: e1RM in `--fs-num-lg` plus the unit.
- **Mini bars:**
  - The last 7 sessions, `--bars-h` tall with `--bars-gap` between them, each bar flex 1 with `--bar-radius`.
  - Heights scale from 90% of the minimum to the maximum. `aria-hidden`.
  - Colours: `--chart-bar-card`; the latest is `--chart-bar-latest`. A PR shows in its tag, not in the bar.
- **Footer:**
  - Left: either the change (an `arrow-up` icon plus `10` mono, then "· today", in `--delta-up`) or just the date in `--text-3`.
  - Right: the date when it isn't already shown.
- **Filter `[5]`:** "All 12", then each primary muscle with lift cards and its count. Single-select chips in one scrolling row above the cards, in the Library's muscle order. No row when there's only one muscle.
- **Cardio cards `[11]`:** the same card layout, in Stats → Cardio, under one section label, "This week", which names every hero below it. A visually hidden "this week" follows each hero, so each card makes sense to a screen reader on its own. No PR tag, no up/down change and no filter.
  - **All cardio** comes first: the label "All cardio", the week's total time as the hero (`2:45:00`), the sub line "4 sessions" ("1 session"), and 8 weekly bars of time. It isn't a link.
  - **Then one card per activity**, most recently done first. Each card links to its detail and shows the name, this week's distance (`12.4` km), and 8 weekly bars of the same. An activity with no distances logged shows its time instead (`1:30:00`). The footer is the latest pace or speed with its date, `5:12` /km · Nov 28 (value in mono, unit plain, all `--text-3`). With no pace or speed, the footer is just the date the activity was last done.
  - The hero is `--fs-num-lg` with `--fs-unit`, as on lift cards. The hero's column is as wide as the hero, and the bars take the rest.
  - **Weekly bars:** always 8 slots, oldest on the left and this week on the right. This week's bar is `--chart-bar-latest`, the others `--chart-bar-card`. Heights are a share of the highest week, measured from zero (not from 90% of the lowest, as on lift cards), so a week off is an empty slot. Any week with cardio is at least `--bar-h-sm` tall. `aria-hidden`.

### 7.16 Charts `[2]`

- **e1RM line chart:**
  - Inline SVG, drawn in JS to the container's width, `--chart-h` tall, on a gray panel (`--chart-bg`). No `preserveAspectRatio="none"` (it distorts text).
  - Three horizontal gridlines in `--chart-grid`.
  - Y labels: mono `--fs-micro` `--chart-axis`, right-aligned inside the plot. `[13]` They're drawn over the line with a `--chart-bg` knockout round each glyph (`paint-order: stroke`, twice `--chart-line-w`), so the line never runs through a label.
  - X labels: the first and last dates.
  - The line is `--chart-line-w` `--chart-line` (ink), round joins, no fill under it.
  - **Points `[13]`:** every session is an open circle on the line: `--chart-point-r`, a `--chart-bg` fill and a `--chart-line-w` `--chart-line` ring. Circles may touch but never overlap: when two neighbouring sessions would sit closer than a circle's outer width (twice `--chart-point-r` plus `--chart-line-w`), the open circles are left out and only the line and the latest point show.
  - The latest point: `--chart-point-r`, filled `--chart-point` (the accent) with a 2 px `--chart-bg` stroke.
  - Touch-drag scrubbing: a vertical `--chart-rule` line, with a value label (mono) above it. `[13]` The scrubbed session's point fills like the latest one, and the label sits on a small flat card: `--chart-tip-bg` with a `--chart-tip-border` outline, radius `--radius-check`, padding `--space-1` × `--space-2`, centred over the rule and kept inside the chart's width. It covers the top gridline's label while it shows.
  - Give the SVG `role="img"` and an `aria-label` summary ("Estimated 1RM, 185 to 231 lb, Jun to Nov").
- **Pace or speed chart `[11]`:** looks, sizes and scrubs like the e1RM chart, with one point per session that has a distance.
  - Pace puts **faster at the top**: the y axis is flipped so lower paces sit higher, and up always means better. Speed puts higher values at the top as usual.
  - Gridlines snap to 15 s for pace and 0.5 for speed, an even number of steps apart, so the middle line lands on a step. Labels have no unit (`5:15`, `10.5`); the hero above the chart names it.
  - Scrub label: `5:12` /km · Nov 28.
  - `aria-label`: "Pace, 5:12 to 5:48 per km, Sep to Nov" (fastest first, units spelled out for speech), or "Speed, 18.5 to 24.0 km/h, Sep to Nov".
- **Weekly distance bars `[11]`:** 8 bars in a box of the chart's height, with the chart's three gridlines and right-aligned labels. The bottom line is `0`. The top line rounds up to 1, 2 or 5 times a power of ten, and the middle line sits halfway. Bars are shaped like the cardio card bars, `--bars-gap` apart, in `--chart-bar`, with this week in `--chart-bar-latest`. Under them, the first week's Sunday sits on the left ("Oct 12") and "This week" on the right. The drawing is `aria-hidden`; a visually hidden list gives each week ("Week of Oct 12, 5.2 km"). No scrubbing.
- **Rep-max table:** a grouped list card with rows 1–12, each `--tap-min` tall: reps (mono `--text-2`) · weight (mono `--text`) · % of 1RM (mono `--text-3`). The row matching the source set's reps gets a `--track` fill with its reps in `--text` 800.
- **Calculator:** a weight stepper and a reps stepper (1–12). The result is "e1RM" as a section label over the hero in `--fs-num-xl` plus the unit, using the same formula as everywhere else (Epley: `w × (1 + r/30)`, with `w` when r = 1).

### 7.17 Muscle map `[4]`

The figure is the main view. **Set counting, shares, levels, order and the legend's ranges come from SPEC §8 and `js/muscles.js`**; a view only draws them. Levels 0–3 use `--muscle-0` to `--muscle-3`.

#### Zones `[6]`: Stats and Plan

The summary keeps the relative version below, sorted by most sets first.

- **Label:** Week: "Sets, last 7 days". Month: "Sets per week, 30-day average". All time: "Sets per week, all-time average". Planning: "Planned sets per week".
  `[11]` Stats uses one label, "Sets per week", for all three ranges, with the compact range control (§7.4) at the right of its label row. The label row grows to the control's height, with the label centred on it. When the label and the control don't fit on one line (200% zoom), the row wraps as a whole: the control gets its own line under the label, full width with equal segments like the full-size control, and the label's text never breaks. The control is a radiogroup named by that label. Each segment's accessible name starts with what it shows and then adds the range: "Week, last 7 days", "Month, 30-day average", "All, all-time average". A screen reader hears "Sets per week … Month, 30-day average".
- **Stats, top to bottom:** the label row, the figure card, zone chips, the chosen zone's bars card, then the Untrained card. Use `--stack-gap` between them. With nothing trained, show only the empty state (`[11]`: under the label row, so an empty range can still be switched).
- **Legend:** swatch, zone name and range: "Untrained 0", "Maintain 0.5–5.5", "Grow 6–11.5", "Focus 12+". `[12]` Whole sets: "Maintain 1–5", "Grow 6–11". Ranges are mono. Show all four; items wrap but never split.
- **Chips:** Focus, Grow, Maintain, each with its number of muscles. Single-select, in one scrolling row, with empty zones hidden. They keep their accessible pressed state.
- **Bars:** most sets first. A bar's length is its share of the most-worked muscle in **all** zones. Above 20 sets, "over 20" follows the name in `--fs-caption` `--text-3`, never in a status colour.
- **Untrained card:** an "Untrained" section label with its count, then the names in `--fs-body-sm` `--text-2`. No card when there are none.

#### Planning strip `[6]`

```
┌ card, one button ─────────────────────────────┐
│ [front] [back]   ■ Focus       2              │
│                  ■ Grow        5            › │
│                  ■ Maintain    4              │
│                  ■ Untrained   6              │
└───────────────────────────────────────────────┘
```

- It sits under the Name field, with the section label "Planned sets per week". Each figure is `--figure-w-xs` wide. The numbers count muscles, so the button's label says so: "2 muscles in Focus, 5 in Grow, 4 in Maintain, 6 untrained. Show sets".
- The whole card is the button, with `chevron-right` at the end. The figure's shapes still can't be tapped.
- It opens a "Planned sets per week" sheet: zone chips, bars, then the Untrained card. Without the figure, the four counts fill the card.
- With no planned strength sets, there's no strip.
- Train no longer has a planning strip; it has the last workout card below instead.

#### Last workout (Train)

```
Last workout
┌ card, one button ─────────────────────────────┐
│ [f] [b]   Upper Body Power                    │
│           Yesterday · 1 push · 3 pull       › │
│           Middle back, shoulders, biceps      │
└───────────────────────────────────────────────┘
```

- The planning strip's card and chevron, with the section label "Last workout". The figures are shaded by relative level (SPEC §8: one session, so no zones).
- **The figures are a thumbnail:** each view is `--figure-w-2xs`, so the card stays compact. The text and chevron are centred on it.
- **Text column:**
  - The session's name (`--fs-card-name` 800), up to two lines, then an ellipsis. The day isn't beside it, so the name gets the column's whole width.
  - The day, then the push, pull and static counts: "Yesterday · 3 push · 1 pull" (`--fs-caption` `--text-3`, the counts in `--text` 800), zeros left out. Just the day when none of its exercises has a force.
  - The 3 most-worked muscles as a phrase, "Middle back, shoulders, biceps" (`--fs-caption` `--text-3`), up to two lines. No sets here: the figure shows where the work went, and the sheet has the numbers.
- **Label:** "Push, yesterday. 3 push, 1 pull. Most sets: triceps 7, shoulders 5, chest 4. Show sets".
- It opens a sheet titled with the session's name: the relative map (below) with the label "Sets per muscle · Yesterday", the small figure and compact bars, as in the summary.
- `[15]` **The sheet shows more of the session**, top to bottom, `--section-gap` between sections:
  - **Hero card**, the summary's (§8 Session summary) in three columns: Duration (`52:10`), Sets (`15`) and Exercises (`6`), each mono `--fs-num-lg` over its label, so a duration past an hour still fits all three on one row at 360. No "/16" or missed line: the planned count isn't kept once a session is finished.
  - **New bests**, as in the summary: one row per exercise whose e1RM in this session beat every session before it, with the trailing `231 lb` and PR tag and the sub line "from 205 × 5". No section when there are none.
  - **Sets per muscle** (unchanged).
  - **Exercises:** an information panel (§7.8), one row per exercise with a done set, in session order, with A1/A2 badges for supersets. The title is the name; the sub line lists the done sets in mono, with plain units, wrapping between sets and never inside one: `185 × 5, 5, 4` when the weight doesn't change, else `185 × 5 · 175 × 6`; `BW × 8, 8, 7` or `+20 × 8`; `0:45, 0:40`; `30:00 · 5 km`. A drop or myo set adds `D` or `M` before it. `[19]` Without a tracked weight, the sets are reps alone: `20, 19, 18 reps`. The rows aren't buttons.
  - **Open in History:** Secondary, full width, `chevron-right` after the label, going to `#/history/<sessionId>`. Back from there returns to History, not to the sheet.
- Without the figure, the text fills the card. With no finished strength session, there's no card.

#### Relative map

Before `[6]`, this is used everywhere. From `[6]`, only the session summary (and Train's last workout sheet) uses its label, legend, untrained line and layout (the figure with the bars under it). The figure, muscle line and missing-figure rules apply to zones too, except where Zones says otherwise.

```
Sets per muscle
┌ card (--card-pad-dense) ──────────────────────────┐
│         [figure]                 [figure]         │
│          Front                     Back           │
│      ■ 0   ■ 0.5–4   ■ 4.5–8   ■ 8.5–12           │
└───────────────────────────────────────────────────┘
┌ card (--card-pad-dense) ──────────────────────────┐
│ Untrained · Abductors, adductors, forearms, neck… │
│ Calves       ▬▬                               1.5 │
│ Middle back  ▬▬▬▬▬▬▬▬▬▬▬                        6 │
│ …                                                 │
│ Chest        ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬        12.5 │
└───────────────────────────────────────────────────┘
```

- **Label:** a section label above both cards: "Sets per muscle" on Stats before `[6]`; §8 gives the others. It names the unit once, so the legend and the rows show only numbers. `--stack-gap` between the cards.
- **Figure:** front and back side by side at the same scale, with centred "Front" and "Back" section labels under them. Full size (Stats), each is half the card's content width. Small (the summary, and the routine editor before `[6]`), each is `--figure-w-sm` wide, centred as a pair.
  - Inline SVG drawn from `data/body.js`, in its order, `viewBox="0 0 200 440"` per view. A shape is the left half, followed by its mirror (an SVG transform), unless it's `whole`.
  - Each muscle is a `<path data-muscle="…">`, filled with its level's token through a class. Other parts use `--figure-base`. Every shape has a `--muscle-gap-w` `--muscle-gap` stroke.
  - **Display-only:** its shapes are too small to tap. Both views together are one `role="img"` labelled "Front and back of the body, shaded by sets", so screen readers hear one short label and get the detail from the bars.
  - **If `data/body.js` can't load,** there's no figure card. Everything else shows as usual.
- **Legend:** under the figure, a swatch (`--legend-swatch` square, `--bar-radius`) and its set range for each level, in mono `--fs-caption` `--text-2`. `[12]` The ranges are whole sets, so the example above reads `0`, `1–4`, `5–8`, `9–12`. A level no count can reach is left out. Items are centred, `--space-4` apart. Long ranges (All time) wrap the items onto a second line, `--space-1` below, but never break a range. `aria-hidden`: the bars give every count as text.
- **Untrained line:** first in the bars card, then `--space-3`. "Untrained" (600, `--text`), then `·` and the names in `--text-2`, alphabetical with commas, all `--fs-body-sm`. It wraps and never truncates. With no untrained muscles, there's no line.
- **Muscle lines:** a list with one line per trained muscle, most sets first (before `[6]`, fewest first; ties alphabetical), `--space-2` apart with no dividers. They aren't buttons.
  - **Name:** `--fs-body-sm` `--text`, on one line.
  - **Bar:** `--bar-h` tall, `--radius-pill`, filled with its level's token, with no track behind it. Its length is its share of the bar column, but never less than its height, so half a set still shows. `aria-hidden`.
  - **Sets:** mono `--fs-num-sm` `--text`, right-aligned, with half sets as `.5` (`12.5`, `0.5`). `[12]` Whole sets only (SPEC §8), so `12.5` shows as `13`. Hidden text adds "sets" ("set" for 1).
  - The name and sets columns are as wide as their widest entry, so every bar starts at the same place. The bar column takes the rest. Gaps are `--space-3`.
- **The bars need no legend** (with zones `[6]`, the chips name the zone)**:** each has its count beside it, and length, order and count carry the meaning without colour.
- **Empty range:** §7.18 instead of the label and both cards, with no figure. Its line is the untrained line, naming all 17 muscles, in the empty state's own line style.

### 7.18 Empty states

- An information panel (§7.8), centred, `--empty-pad-y` above and below, `--space-3` between items.
- Contents: a title (`--fs-empty-title` 800), one line (`--fs-button-sm` `--text-3`), and at most one white key, 44 px tall.
- No illustrations, no emoji, no jokes, no exclamation marks.

| Where | Title | Line | Button |
|---|---|---|---|
| Train, no active routines | No active routines | Turn one on in Plan, or start an empty workout. | Open Plan |
| Train, routine with no workouts | No workouts | Add the days you train. | Open routine |
| Session, empty workout | No exercises yet | Add one to start logging. | Add exercise (the dock Primary) |
| History | No sessions yet | Finished workouts show up here. | — |
| Plan | No routines | Make one to plan your week. | New routine |
| Start a workout sheet, no workouts `[15]` | No workouts yet | Make one in Plan, or start an empty workout. | Open Plan |
| Routine, no workouts | No workouts | Add the days you train. | Add workout |
| Workout, no exercises | No exercises | Pick from the library. | Add exercise |
| Library, no results | No match for "…" | Check the spelling or make it. | Create "…" |
| Stats, no data `[2]` | No lifts yet | Log a weighted set to see it here. | — |
| Stats, Cardio, no data `[11]` | No cardio yet | Log a cardio session to see it here. | — |
| Muscle map, empty range `[4]`, before `[6]` | Nothing trained this week / this month / yet | The untrained line (§7.17) | — |
| Muscle map, empty range `[6]` | No strength sets this week / No strength sets this month / No strength sets yet | The untrained line, with all 17 muscles | — |

### 7.19 Sync indicator

A settings row: an icon, then a label, then a trailing mono time.

| State | Icon | Label | Colour |
|---|---|---|---|
| Synced | `cloud-check` | "Synced", trailing `2 min ago` | `--ok` for icon and label |
| Syncing | `refresh-cw` | "Syncing" | `--text-2` |
| Local only | `hard-drive` | "This device only" | `--text-2` |
| Error | `cloud-off` | "Not synced", plus a button "Retry" | `--warn` (gray: it's not a result) |

### 7.20 Training calendar `[7]`

An information panel on History, above the months, with the section label "Training".

- **Grid:** 17 columns of weeks, oldest on the left, by 7 rows starting on Sunday. Columns use `minmax(0, 1fr)`; cells are square and `--calendar-gap` apart. It always fits and never scrolls. Month labels above use `--fs-label` `--text-3`; leave one out if it would touch the next.
- **Days:** each is a small SVG of centred circles. None is a tiny `--calendar-none` dot; strength is a `--calendar-strength` dot (ink); cardio is a `--calendar-cardio` ring (gray). The shapes carry the kind, not the colour. Both is a smaller strength dot inside the cardio ring. Days after today are empty. Today has a thin `--calendar-today` ring (the accent) around it, which reaches into the gap.
- **Tokens:** sizes, line widths and the gap are the calendar's own tokens, kept together in `tokens.css` with its colours. Sizes and line widths are a share of a day's width, so the grid and legend scale together.
- **Legend:** Strength, Cardio and Both, with the same shapes.
- **This week:** "This week · 3 strength days · 2 cardio days", with the numbers in mono. A day with both counts once in each.
- **Display-only:** the cells are too small to tap, and the sessions are listed below. The grid is one `role="img"` with a label such as "Last 17 weeks: 41 strength days, 18 cardio days". The legend is `aria-hidden`; the This week line is normal text.

---

## 8. Screens

Phases are in brackets. Every screen exists in light and dark.

### Train `[1]`
- **Title block:** "Train", with the date under it as a sub line ("Thursday, Dec 10", `--fs-caption` 600 `--text-3`, `--space-1` below the title), so "Train" sits on the same line as History, Stats and Plan, which have no kicker. The header's buttons stay centred on the title, not on the title and date together. Pushed screens keep their kickers above the title.
- **Session banner** (only while a session is running), first in the list.
  - A current card: the label "In progress" (`--tag-next-fg`), the workout name (`--fs-title`), and mono `38:12 · 5/16 sets` in `--text-2`.
  - **Primary "Resume"**, full width.
  - While the banner shows, every Start button below becomes Secondary.
- **Last workout:** the card from §7.17, after the banner (or first, with no banner), `--section-gap` below it. Nothing until a strength session is finished.
- **Header `[13]`:** at the right of the title, two Icon keys `--space-2` apart: **＋** (`plus`, labelled "Empty workout or log cardio"), then Settings. The ＋ opens an action sheet (§7.10) titled "Start or log" with **Empty workout** (`plus`) and **Log cardio** (`activity`). Empty workout starts as before (confirming first if a session is in progress); Log cardio opens its sheet. The ＋ only appears once the store has loaded. 
  - `[15]` The menu gets a third row, **Start a workout** (`list`), between Empty workout and Log cardio. The ＋'s label becomes "Start or log".
  - `[15]` **Start a workout sheet:** a bottom sheet titled "Start a workout", from Train, so `--tap-min-calm`.
    - One section per group, each a section label over a grouped list (§7.8): "Solo workouts" first (when it has any), then every routine with workouts in Plan order, inactive ones included. An inactive routine's label adds "· Off" in `--text-3`.
    - Each row: the workout's name, the sub line as on its Train card ("6 exercises · last Sep 26", or the cardio line), and `play` (`--icon-md`, `--text-3`) at the trailing edge. The whole row is the button.
    - A tap closes the sheet and starts that workout, as its Start on Train does, confirming first while a session is in progress. Then the Session screen opens.
    - With no workouts anywhere, the sheet shows its empty state (§7.18).
- **A row per active routine**, in Plan order:
  - A section label with the routine name.
  - Below it, the routine's workouts as cards in one line that scrolls sideways (§5.4): `scroll-snap-type: x mandatory`, each card `scroll-snap-align: start`, padding `--page-x`, no visible scrollbar. On a phone, cards are `--rail-card-w` of the row wide, so the next one peeks in. A routine with one workout shows one full-width card.
  - On wider screens every card is full width, the row is clipped at the content edge, and the section label gets the position count and the scroll buttons to flip through them (§5.4).
  - **Order:** the next workout first (the one after the last one finished in this routine, wrapping round, or the one chosen with Skip or Make next `[11]`), then the rest in routine order after it. The workout just done ends up last.
  - **Card:** the workout's emoji at the left, a gray filled key (`--emoji-tile`, `--tile-bg`, `--tile-edge`) labelled "Change emoji for Upper A", which opens the emoji sheet below; the workout name (`--fs-title` 800, one line, ellipsis); on the first card, a tag "Next" after it (the accent's on the first routine, neutral on the others); the sub line "6 exercises · last Sep 26" (when *this workout* was last finished; no "last" if never); a full-width **Start**.
  - **Emoji sheet:** tapping the tile opens a sheet titled "Emoji for Upper A" with one field. The field opens focused, with its emoji selected, so the next emoji typed replaces it. The first emoji typed saves and closes the sheet; a letter or digit shows "That isn't an emoji." and saves nothing. **Use default** (Secondary) brings the worked-out emoji back and is disabled while the default shows. The row keeps its place, and focus returns to the tile.
  - **Card menu `[11]`:** a ⋯ at the right end of the head row. It's a bare Icon button (`ellipsis`) labelled "More for Upper A". Its hit area spills into the padding, so the head row doesn't grow. The name truncates before the tag and the ⋯.
    - It opens an action sheet (§7.10) titled with the workout's name: **Skip** (`skip-forward`) on the Next card when the routine has two or more workouts, **Make next** (`arrow-left-to-line`) on the others, then **Log as done** (`check`) `[11]` on a workout whose only exercise is cardio planned as one set, then **Edit workout** (`pencil`), which opens the workout editor. Back from there goes up to the routine.
    - Skip and Make next only change the order. They work while a session is in progress and never touch it. Afterwards focus goes to the new Next card's Start, and the row is scrolled back to the start.
    - Log as done opens the Log cardio sheet with that activity fixed and its next target's time and distance filled in. After Save, focus goes to the new Next card's Start, as after Skip.
  - **Cardio sub line `[11]`:** a workout whose only exercise is cardio shows that exercise and its next target in place of the count: "Run · 30:00 · last Sep 26", with the distance after the time when the target has one ("Run · 30:00 · 5 km · last Sep 26"). Time and distance are mono with plain units (§4.3). Only the exercise name truncates.
  - **Start:** Strong on the first routine's first (next) card only, Secondary on every other card, so the screen has one black button.
  - A routine with no workouts: an empty card (§7.18) instead of a row.
- **Empty:** no active routines, see §7.18.
- **Log cardio sheet `[11]`:** a bottom sheet (§7.10) titled "Log cardio", or the workout's name for Log as done. It opens from Train, so its minimum is `--tap-min-calm`; the reused steppers keep their size.
  - **Activity:** single-select chips in one line that scrolls sideways (§7.7): every cardio exercise except hidden custom ones. The most recently logged come first, then the rest by name. None is selected at first. With Log as done, the activity's name shows as text, not chips.
  - **Date:** Today / Yesterday chips, then a date field (§7.2, native date input, latest date today). Today starts selected. A chip sets the field. A date picked in the field selects its matching chip, or none.
  - **Time:** the Value sheet's time stepper (± 1 minute, typed `m:ss` or `h:mm:ss`), blank at first.
  - **Distance or speed:** the Value sheet's cardio fields (§7.3), opening on the activity's pace/speed setting. Blank at first, and optional.
  - **Save:** Primary, pinned at the bottom. Disabled (§7.1) until there's an activity, a date and a time. It closes the sheet and focus goes back to the button that opened it. There's no toast (§13): the session shows up in History and the calendar.
  - It works while a session is in progress and never touches it.

### Session `[1]`, rest and hold `[3]`
- Full screen, no tab bar, using `--page-x-dense`.
- The header (§7.11), then the exercise cards in workout order (§7.12–7.13), then:
  - Outline "Add exercise", which opens the Library sheet in pick mode.
  - Danger "Discard workout", centred and `--control-h-sm` tall, which opens a confirmation sheet.
- The dock (§7.14).
- **Set options `[9]`:** both menus have a Set type row, which opens a sheet of radio rows. If a change would delete parts, the confirmation sheet asks first.
- **Minimize** returns to Train, where the session banner shows.
- **Finish:** if any sets aren't logged, it opens a confirmation sheet ("Finish with 9 sets not done?" → Primary "Finish" · Secondary "Keep going"). Then it goes to Summary.
- Keep the screen awake (Wake Lock API) when the setting is on `[3]`.

### Session summary `[1]`, PRs `[2]`, muscle map `[4]`
- Full screen, no tab bar.
- **Title block:** the kicker is the workout name and date; the title is "Workout done".
- **Hero card:** two columns.
  - Duration (mono `--fs-num-lg`, label "Duration").
  - Sets (`15` in mono `--fs-num-lg`, then `/16` in `--fs-num-md` `--text-3`, label "Sets").
  - A sub line "1 missed · 1 skipped".
- `[2]` **New bests:** a grouped list with one row per exercise that set a new e1RM. Each row has the name, a trailing `231 lb` in mono plus a PR tag, and a sub line "from 205 × 5".
- `[4]` **Sets this session:** the muscle map (§7.17) for this session, after New bests, compact: the small figure, with muscle lines `--space-1` apart and bars `--bar-h-sm` tall. Text sizes don't change, and the legend and untrained line stay. With no done sets, there's no label or cards.
- `[15]` **Save as workout:** for an empty workout with at least one done set, a Secondary "Save as workout" (`copy-plus`), full width, after the muscle map. It opens the Save as workout sheet (§8 Plan). After saving, the button turns disabled and reads "Saved to Solo workouts" (or the routine's name), so it can't save twice and needs no toast.
- **Dock:** Primary "Done" (back to Train).

### History `[1]`
- **Title:** "History".
- **Training calendar `[7]`:** §7.20, before the months.
- **Months:** a section label ("November 2026") with a trailing mono count (`9`).
- **Sessions:** a grouped list per month. Each row has an icon (`activity` for a session of only cardio, otherwise `dumbbell`), the workout name, the sub line "Fri, Nov 20 · 6 exercises", a trailing mono duration `52:10` and a chevron.
- `[12]` **In pages:**
  - The months show the newest 20 sessions at first. While more remain, a Quiet "Show older" button sits centred after the last month.
  - It shows the next 20. It also does that by itself once it's within a screen's height of view, so scrolling just keeps going. The button is the visible, keyboard and screen-reader way to do the same thing.
  - It goes away when everything is shown.
  - A month split between two pages keeps its full count in its label, and its rows carry on under that label. The label never appears twice.
  - What's shown lasts until a reload, so Back from a session returns to the same list.
  - The calendar always covers its 17 weeks, whatever the list shows.
- **Session detail** (pushed screen):
  - Back button, the workout name as title, and the date as kicker.
  - A stats row: duration and sets, both mono. `[11]` It becomes a grouped list (§7.8) instead:
    - **Date:** trailing "Fri, Nov 20", with a chevron. Opens the Date sheet.
    - **Duration:** trailing `52:10` in mono, with a chevron. Opens the Duration sheet.
    - **Sets:** trailing `15` in mono. Not a button and no chevron.
  - `[11]` **Date sheet:** a bottom sheet titled "Date". It has Today / Yesterday chips and a date field (as in the Log cardio sheet, §8 Train), set to the session's day, with the latest date today and the earliest the oldest kept day. Primary "Save" is disabled until the date is valid. Save closes the sheet, and the kicker, the row and History's months update.
  - `[11]` **Duration sheet:** a bottom sheet titled "Duration". It has the Value sheet's time stepper (± 1 minute, typed `m:ss` or `h:mm:ss`), from 0:01 to 24:00:00, and Primary "Save".
  - Both sheets open from History, so their minimum is `--tap-min-calm`, and the reused controls keep their size.
  - Exercise cards with editable set rows in their logged states. There's never a current row here. Edits save immediately.
  - `[15]` Secondary "Save as workout" (`copy-plus`), `--control-h-sm` and centred, after the exercise cards, as in the summary (and disabled with "Saved to …" after saving, until the screen is left). Not shown for a session with no done sets.
  - At the bottom, Danger "Delete session", which opens a confirmation sheet.

### Plan `[1]`, rules `[2]`, rest `[3]`, muscle preview `[4]`
- **Routines list:**
  - Title "Plan", with a `plus` Icon key at the top right for New routine.
  - A grouped list: name, the sub line "4 workouts · Linear", and a switch at the trailing edge for Active. The switch has its own 44 px target. A tap anywhere else on the row opens the editor.
  - `[16]` **Drag to reorder:** with two or more routines, each row starts with a grip (`grip-vertical`) in a `--tap-min-calm` column the full height of the row, its glyph on the row's padding edge. It's a real button labelled "Reorder Upper/Lower".
    - A press on the grip lifts the row (it becomes a selected key, on top of the others) and it follows the pointer, kept within the list. The other rows slide out of its way (`--dur-move`, `--ease-out`) once its leading edge passes their middle. Near the top of the screen or the tab bar, the page scrolls.
    - Letting go saves the new order once and the list settles with no animation. Escape, or a cancelled touch, slides the row back and saves nothing. With reduced motion on, rows jump instead of sliding.
    - Only the grip starts a drag (`touch-action: none` on it alone), so swiping elsewhere on a row scrolls, the name opens the editor and the switch toggles.
    - On the keyboard, ArrowUp / ArrowDown on a grip move its routine one place; focus stays on its grip and the live region says "Upper/Lower, 2 of 4". Nothing happens at the ends.
    - `[16]` Solo workouts' rows get the same grip, labelled "Reorder Arms", before the name; the ⋯ stays at the trailing edge.
  - `[15]` **Solo workouts:** after the routines, `--section-gap` below them, the section label "Solo workouts" with its count, then a grouped list of its workouts: name, "6 exercises" (or the cardio line, below), and ⋯ with Rename, Duplicate, Move up, Move down and Delete, as in the routine editor. A tap opens the workout editor. Under the list sit Outline "Add workout" and Outline "Add cardio" (the routine editor's pair, below). With none yet, only the label (no count) and the pair show. The container has no switch, no rule, no name field and no editor page of its own.
- **Routine cards `[20]`:** in the routines list, each row becomes a full-width card, `--row-gap-keys` apart. It's still one key with a stretched link (§6), now with `--radius-card`, and lifts as a selected key when dragged.

  ```
  ┌──────────────────────────────────────┐
  │ ⠿  Upper/Lower                 (  O) │
  │    4 workouts · Linear               │
  │                                      │
  │    Upper A               6 exercises │
  │    Lower A               5 exercises │
  │    Upper B               6 exercises │
  │    Run           Outdoor Run · 30:00 │
  └──────────────────────────────────────┘
  ```

  - **Top line:** the row as it was: grip, name and sub line, switch. The name is `--fs-card-name` 800, on one line.
  - **Workouts:** `--space-3` below, one line each in Plan order, starting where the name starts, `--space-1` apart. The name at the left (`--fs-caption` 600 `--text`), and "6 exercises" or the cardio line at the right (`--fs-caption` `--text-3`). When the two don't fit, the name shortens with an ellipsis, and so does a cardio line's exercise; counts and times never do. Up to four workouts show; with five or more, the first three and then "+5 more". It's only text: a tap on it opens the routine.
  - **With no workouts:** "Add the days you train." (`--fs-caption` `--text-3`) in their place.
  - **Height:** it follows the lines, and is never less than `--routine-card-h` (136 px), so a card with few workouts is still taller than a row. With four workouts it's about 170 px.
  - **Inactive:** the sub line starts with "Off": "Off · 3 workouts · Add time", and the workouts' names are `--text-3`. Nothing changes size, so flipping the switch moves nothing.
  - **Order:** a screen reader meets the grip, the name with its sub line, the switch, then the workouts as a list. The Tab key stops at the first three.
  - Zoomed in (§5.6): the switch goes under the name, the workouts start at the card's padding, and names wrap. The name is `--fs-body`, so fewer names split mid-word.
- **Workout cards `[20]`:** in a routine's Workouts and in Solo workouts, the rows become a grid of two equal columns, `--row-gap-keys` apart. Each card is a key with a stretched link, `--radius-card` and `--card-pad`.

  ```
  ┌────────────────┐ ┌────────────────┐
  │⠿ [💪]       ⋯ │ │⠿ [🔥]       ⋯ │
  │   Push         │ │   Upper Body   │
  │   7 exercises  │ │   Hypertrophy  │
  │                │ │   7 exercises  │
  └────────────────┘ └────────────────┘
  ```

  - **Top row:** the emoji in an `--emoji-tile` square at the left, flat `--tile-bg` with no edge, because it isn't a button. ⋯ is in the card's top right corner, at the padding edge, its dots level with the grip's.
  - **Grip:** in the card's top left corner, its dots near the left edge and level with the top of the emoji's tile. The emoji, name and sub line all move `--space-4` to the right to make room. Its 44 px target fills the corner and lies over the tile's near edge, never over ⋯. With only one workout there's no grip, and nothing moves over.
  - **Under it,** `--space-2` below: the name (`--fs-body` 800), up to two lines and then an ellipsis, and the sub line (`--fs-caption` `--text-3`): "6 exercises" or the cardio line, which wraps between its parts, as on Train.
  - Cards in a row are the same height, with any spare room at the bottom. At 360 px a card is 160 wide, and 130 tall with a one-line name or 150 with two (18 more when a cardio line wraps).
  - An odd last card, or a workout on its own, keeps its half width.
  - **Order:** it's still one list, read across each row and then down. In a card: the grip, the name with its sub line, then ⋯.
  - Two columns become one at `max-width: 300px` (§5.6).
  - **Dragging in the grid `[20]`:** as in the lists above (only the grip starts it, one save on release, Escape or a cancelled touch puts it back, the page scrolls near the edges, reduced motion), with these differences:
    - The card follows the pointer in both directions, kept within the list.
    - It takes the place whose centre is nearest its own. The empty space beside a lone last card counts as the last place. The cards in between each slide one place along, to the other end of the next or previous row where the grid turns.
    - On the keyboard, ArrowLeft / ArrowRight move the card one place, on to the next row at a row's end. ArrowUp / ArrowDown move it one row. ArrowDown into a last row that has no card in that column takes the last place. Nothing happens at the ends, and the live region says the same "Upper A, 2 of 4".
    - One column, such as zoomed in, drags and uses the arrow keys as the lists do.
- **Routine editor:**
  - **Title block `[11]`:** the back button, the kicker "Routine", the routine's name as title, and ⋯ at the top right.
  - `[15]` The ⋯ action sheet gets **Move up** (`arrow-up`) and **Move down** (`arrow-down`) before Delete routine, disabled at the ends of the list (`aria-disabled`). They move the routine in Plan's list, and so on Train. Focus returns to the ⋯.
  - **Order `[6]`:** Name, planning strip, Progression, Workouts, then Workouts per week (a stepper, 1–14, with a "Same as workouts (4)" chip). This replaces Sets per rotation. Progression sits above Workouts, so the routine's rule is read before its days.
  - A Name input.
  - A Workouts section: a grouped list with rows of name, "6 exercises" and ⋯. The action sheet offers Rename, Duplicate, Move up, Move down and Delete; at the ends, Move up and Move down are disabled with `aria-disabled`.
  - `[16]` With two or more workouts, each row starts with the routines' grip (labelled "Reorder Upper A") and drags the same way: lift, slide, one save on release, Escape to cancel, arrow keys with an announcement ("Upper A, 2 of 4"). Train's row and the Start a workout sheet follow the new order.
  - Outline "Add workout" (`plus`) `[18]`.
  - `[15]` **Add cardio:** Outline "Add cardio" (`activity`) sits under Add workout. `[20]` The two are stacked at every width, each full width, `--space-3` apart, and `--space-5` below the workout cards: side by side they lined up with the grid's columns and looked like two more workouts. With no solo workouts yet, they sit `--label-gap` under the heading. In the routine's empty state, the card keeps its Add workout button and Add cardio sits under the card, full width.
    - It opens an "Add cardio" sheet (`--tap-min-calm`): **Activity**, single-select chips in one scrolling line, as in the Log cardio sheet (most recently logged first, hidden custom exercises left out, none selected at first); **Time**, the Exercise settings minutes stepper, starting at the cardio slot default; Primary **Add**, disabled until an activity is chosen.
    - Add closes the sheet and adds the workout at the end of the list. Focus goes to its row's ⋯.
  - `[15]` **Cardio rows:** a workout whose only exercise is cardio shows that exercise and its target in place of the count, as its Train card does: "Run · 30:00" (time mono, unit-less). This applies in the routine editor and in Solo workouts.
  - `[2]` A "Progression" row that opens the rule picker sheet: radio rows, each with the rule name, one line describing it, and a `check` on the selected one.
  - `[4]` **Sets per rotation** (before `[6]`): the muscle map (§7.17), after Progression, with the small figure and full-size bars. It counts the planned sets for one full rotation (every workout once), not weekly sets. With no planned sets, there's no label or cards.
- **Workout editor:**
  - **Title block `[11]`:** the back button, the kicker "Workout · Upper/Lower" (its routine's name), and the workout's name as title. This kicker and the routine editor's stay on one line, so a long routine name truncates with an ellipsis. Other kickers wrap.
  - **Order `[6]`:** Name, the whole routine's planning strip, then Exercises.
  - `[15]` **A solo workout's editor:** the kicker is "Workout · Solo workouts", Back goes to `#/plan`, and there's no planning strip, because a solo workout has no week.
  - A Name input.
  - **Emoji `[20]`:** Train's tile (§8 Train: a filled key, labelled "Change emoji for Upper A") to the left of the Name input, `--card-gap` between them, their bottom edges level. The Name label stays above the input. It opens Train's emoji sheet, and focus returns to the tile.
    - While the default shows, it follows the exercises and the name: adding, removing or renaming can change the tile. A chosen one stays.
    - Zoomed in (§5.6) they stay side by side.
  - The exercise list: each row has the label and a mono target (`3 × 5 · 95 lb`), with supersets grouped and badged A1/A2. Each row's ⋯ offers Settings, Move up, Move down, Superset with next (or Ungroup) and Remove.
  - **Rows `[8]` `[9]`:** effort targets read `3 sets · RPE 8`. Drop and Myo follow the target as neutral tags.
    - `[19]` With a rep target, `3 × 15–20 · RPE 8`. Like the start weight, Track weight being off isn't shown.
  - Outline "Add exercise", which opens the Library sheet.
- **Exercise settings** (a sheet, with no kicker) uses steppers:
  - Sets.
  - Reps, seconds or minutes, by kind.
  - Start weight.
  - `[2]` Rep range (two steppers, min and max), Rule (a row: "Same as routine" or an override), Increment (a stepper with quick chips).
  - `[3]` Rest, in 15 s steps, with a "Default (2:00)" option. `[5]` It can be Off and has an "Off" chip.
  - `[8]` Effort target shows an RPE / RIR control, the effort picker and Start reps, and hides Increment.
  - `[19]` **Rep target and Track weight,** two switch rows (§7.6) under Effort target only. The order is Sets, Effort target, Rep target, Start reps (or Min reps and Max reps), Track weight, Start weight, then the rest as before.
    - **Rep target:** weighted and bodyweight, off unless the exercise has a rep range. On, Double progression's two steppers take Start reps' place, both starting at the start reps. Off clears the range.
    - **Track weight:** weighted only, on by default. Off hides Start weight, and on brings it back with its value.
    - A switch adds or removes only the fields it controls. The switch keeps focus and the sheet doesn't scroll. Nothing saves until Save.
  - `[9]` Set type, then Use on (Last set / All sets) for Drop and Myo.
  - Primary "Save".
- **Exercise settings: the exercise `[12]`:**

  ```
  ┌ card (--card-pad-dense), not a button ────────┐
  │ [front] [back]   ■ Primary                    │
  │                    Chest                      │
  │                  ■ Secondary                  │
  │                    Shoulders, triceps         │
  │                  Barbell · Compound · Push    │
  └───────────────────────────────────────────────┘
  Sets, reps, … (the settings above)
  How to                                        ⌄
  ```

  - **The muscles card** comes first, before Sets:
    - The two figures are `--figure-w-xs` wide, as in the planning strip. Primary muscles are filled at `--muscle-3`, secondary at `--muscle-1`, and the rest at `--muscle-0`. The figures are `aria-hidden`, because the text names every muscle.
    - Beside the figures, one group per role: a swatch and "Primary" or "Secondary" (`--fs-body-sm` 800 `--text`), with the names on the line below, lined up with the label (`--fs-body-sm` `--text-2`, alphabetical, wrapping). An exercise with no secondary muscles has no Secondary line.
    - Under them is a caption (`--fs-caption` `--text-3`) with what the library knows, in this order: equipment, compound or isolation, push, pull or static. Example: "Barbell · Compound · Push". A custom exercise shows only its equipment, and with none of these there's no caption.
    - Without `data/body.js`, the text fills the card on its own.
  - **How to** comes last, after the settings and above the pinned Save:
    - A full-width key: "How to" (`--fs-body` 800) with `chevron-down` at the end, turning to point up when open, and `aria-expanded`. Closed at first.
    - Opening it shows the numbered steps as an `<ol>` in `--fs-body-sm` `--text-2`, `--space-2` apart. It fades in over `--dur-base`, with no height animation (§9).
    - There's no How to when the library has no steps for the exercise, or `data/instructions.json` can't load.
  - The sheet opens from Plan, so its targets meet `--tap-min-calm`.
- **Save as workout sheet `[15]`:** a bottom sheet titled "Save as workout", opened from the session summary or History, so `--tap-min-calm`.
  - **Name:** an input (§7.2), filled with the session's name, or "Workout" for an unnamed empty workout. Not focused on open (§7.10).
  - **Add to:** radio rows in a grouped list, as in the rule picker: "Solo workouts" first and selected, then every routine in Plan order. Each row has the name and a `check` when selected; an inactive routine's row adds the sub line "Off".
  - A line in `--fs-body-sm` `--text-3` under the list: "6 exercises · 18 sets" (what will be saved).
  - Primary **Save**, disabled while the name is blank. It closes the sheet and focus goes back to the button that opened it (§8 Session summary).

### Library sheet `[1]`
- A full-height sheet with `--page-x-dense` padding.
- **Header:** the title "Library" and a Quiet "New" button (`plus`).
- **Search input** with a `search` icon at its start. It's sticky at the top of the sheet.
  `[15]` It isn't focused when the sheet opens, so Add exercise shows the filters and results with no keyboard in the way. Initial focus goes to the close button. Tapping search brings the keyboard up, and the sheet sits above it (§7.10), so the sticky search and the first results stay in view.
- **Equipment:** multi-select chips in one scrolling line: Barbell, Dumbbell, Cable, Machine, Bodyweight, Kettlebell, Band, Other.
- **Muscle:** single-select chips with counts in one scrolling line ("All 86", "Chest 14", …).
- **Results:** a grouped list. Each row has a kind icon (`dumbbell` weighted, `person-standing` bodyweight, `timer` timed, `activity` cardio), the name, and the sub line "Chest · Barbell".
  - In pick mode, a trailing check circle (`--check-box`) shows selection, a picked row is a selected key, and the sheet's Primary reads "Add 2".
- **New exercise form** (it replaces the sheet body, with a back button):
  - Name input.
  - Muscle: single-select chips that wrap; this is the one place chips wrap.
  - Kind: segmented Weighted / Bodyweight / Timed / Cardio.
  - Equipment: multi-select chips.
  - Primary "Save exercise".

### Stats `[2]`, muscle map `[4]`
- **Title:** "Stats" (before `[5]`, "Progress").
- **Lift cards** (§7.15), one per row, under the filter chips `[5]`.
- **Exercise detail** (pushed screen):
  - The label, then the e1RM hero (`--fs-num-xl`).
  - The source line "from 225 × 5 · Sep 24" in `--fs-caption` `--text-3`.
  - `[14]` A segmented 3M / 1Y / All control (full size, §7.4) above the chart card, `--stack-gap` apart. Its label "Range" is for screen readers only, like "Show". Each segment's accessible name starts with its label and adds the range: "3M, last 3 months", "1Y, last 12 months", "All, all kept history". It opens on All; the choice is shared by every lift and cardio activity and lasts until the app reloads.
    - Only the curve follows it: its scale, dates and `aria-label` come from the sessions in range. The hero, source line, rep-max table and calculator stay on the best in kept history.
    - A range with no sessions keeps the card at the chart's height and shows one centred line in `--fs-body-sm` `--text-3`: "No sessions in the last 3 months" (or "… 12 months"). The control stays above it.
  - The rep-max table, then the calculator (§7.16).
- **Muscles / Lifts** `[4]`: a segmented control under the title, always shown, even with no lift cards. Muscles comes first and it opens there `[5]` (before `[5]`, Lifts came first and it opened on Lifts).
  - **Lifts:** the lift cards, or their empty state.
  - **Muscles:** a segmented Week / Month / All time (opens on Week), then the muscle map (§7.17; with zones from `[6]`).
    `[11]` Muscles / Lifts is the only control under the title. Week / Month / All (was "All time") moves into the map's label row as the compact control (§7.4, §7.17), opening on Week.
  - Both controls' labels are for screen readers only ("Show", "Range"). `--stack-gap` between the two controls, and `--section-gap` before the muscle map. `[11]` Muscles / Lifts keeps its hidden "Show" label; the range control is named by the map's label. `--section-gap` between Muscles / Lifts and what's under it. Both choices last until the app reloads; they aren't saved.
- `[11]` **Muscles / Lifts / Cardio:** three segments, always all shown. Stats still opens on Muscles.
  - **Cardio:** the "This week" section label, All cardio, then the activity cards (§7.15), `--stack-gap` apart. With no cardio in kept history, only the empty state shows (§7.18).
- **Cardio detail `[11]`** (a pushed screen at `#/progress/<id>`, back to Stats):
  - The activity's name is the title.
  - Hero: the label "Pace" or "Speed", the latest value in `--fs-num-xl` with `/km` or `km/h`, then the source line "5 km in 26:00 · Nov 28" in `--fs-caption` `--text-3`.
  - The pace or speed chart in a card (§7.16). `[14]` With the lift detail's 3M / 1Y / All control above it, working the same way: only the curve follows it, and the hero, source line, distance bars and bests don't.
  - "Distance per week": the weekly distance bars (§7.16).
  - "Bests": a grouped list of Longest distance (`21.1` km), Longest time (`1:52:10`), and Fastest pace or Fastest speed (`4:58` /km). The date is each row's sub line; Fastest adds its distance ("5 km · Sep 30"). Values are mono `--fs-num-sm` `--text` with plain units in `--text-3`. The rows aren't links.
  - An activity with no distances logged has no hero, chart or distance bars, and Bests shows only Longest time.

### Settings `[1]`, `[3]`
A pushed screen titled "Settings", with groups of switch and segmented tiles under section labels. A tile is an outlined card with no edge, because the controls inside it are what's pressed; a switch row is one control (§7.6):
- **Units:** segmented lb / kg.
- **Logging:**
  - Effort column: segmented Off / RIR / RPE.
  - `[3]` Default rest: a stepper. `[5]` It shows "Off" at 0 and has an "Off" chip.
  - `[3]` Keep screen awake: a switch.
- **Appearance:**
  - Theme: segmented System / Light / Dark.
  - Accent: the six accents as `--swatch` circles in one row, each a `role="radio"` button with its name underneath (`--fs-label`, `--text-2`). Each is filled with its own `--accent` and has its own dark edge. The selected one gets a ring in its accent (`--swatch-ring` wide, `--swatch-ring-offset` away), a `check` in `--on-accent` and its name in `--text` 800.
- **Data:**
  - Keep history: segmented 6 months / 1 year / Forever. A shorter limit that would delete something opens a confirmation sheet first.
  - The sync indicator (§7.19).
  - "Export" (`download`) and "Import" (`upload`), two white keys side by side.
  - Import replaces data, so it goes through a confirmation sheet.
  - Danger "Delete history", centred and `--control-h-sm` tall, last on the screen (like History's Delete session). Disabled when there's no history. It opens a confirmation sheet.

### Confirmation sheet `[1]`
See §7.10. It's used for Discard workout, Delete session, Delete routine/workout/exercise, Import, a shorter Keep history, Delete history, Finish with unlogged sets, and a set type change that deletes parts `[9]`.

---

## 9. Motion and feedback

- **Purpose only.** Motion confirms a change or shows where a layer came from. Nothing loops, pulses or bounces.
- **Press:** a key drops by its edge at once: the 4 px edge becomes 2 px and the face moves down by the difference (the black button loses its whole edge). The space it takes doesn't change, so nothing around it moves. Bare icons and quiet buttons fade to `--pressed-opacity`.
- **Toggles, chips:** over `--dur-fast` `--ease-out`.
- **Sliding segments:** the pill moves over `--dur-base` `--ease-out` (§7.4). Segments that are keys change at once.
- **Sheets:** slide from `translateY(var(--move-sheet))` over `--dur-move` `--ease-sheet`; the scrim fades over `--dur-fade`.
- **Expand and collapse:** fade over `--dur-base`. Don't animate `height`.
- **Logging a set:** the check circle fills over `--dur-fast`. The next row becomes the current one instantly, then scrolls into view.
- **Numbers never animate** (no count-ups and no rolling digits); timers just update each second.
- **Reduced motion:** the tokens already collapse movement. In JS, also check `matchMedia('(prefers-reduced-motion: reduce)')` and pass `behavior: 'auto'` to scrolling.

---

## 10. Accessibility checklist

- [ ] Every interactive element is a real `<button>`, `<a href>` or `<input>`, never a `div` or `span` with a click handler.
- [ ] Icon-only buttons have `aria-label`. Decorative SVGs have `aria-hidden="true"`; meaningful ones have `role="img"` plus a label.
- [ ] `:focus-visible` shows `outline: var(--focus-w) solid var(--focus-ring); outline-offset: var(--focus-offset)`.
- [ ] Text meets 4.5 : 1 against its background in both themes, with any accent. `--mute`, `--edge`, `--green` and `--red` are never used for text (words use `--green-dark` and `--red-dark`).
- [ ] Every state passes a greyscale check: you can still tell done, missed, skipped, current and upcoming apart.
- [ ] Every target meets its screen's minimum (rule 3), including chips, swatches, steppers and table cells.
- [ ] Segmented controls and pickers are radio groups; switches use `role="switch"`.
- [ ] Sheets use `<dialog>` with `showModal()`. Focus starts on the safe action and returns to the trigger when the sheet closes.
- [ ] Set logging and timers announce through one polite live region in the dock.
- [ ] It works zoomed to 200% (§5.6). Rows grow or wrap and nothing scrolls the page sideways. Sizes are in px, as the playful doc gives them, so a phone's text-size setting doesn't change them; zoom does.

---

## 11. Icons

- **Lucide**, inline SVG: `viewBox="0 0 24 24"`, `fill="none"`, `stroke="currentColor"`, round caps and joins. Copy the paths from lucide.dev into `js/ui/icons.js`.
- **Stroke:** `--icon-stroke` (2.25). Chevrons, the active tab and exercise tiles use `--icon-stroke-strong` (2.5). A plus on a key, the ⋯, the grip and checks have their own `--icon-stroke-*`, heavier so they hold up at small sizes.
- **Sizes:** `--icon-xs` / `-sm` / `-md` / default / `-lg`, `--icon-tab` in the tab bar and `--icon-ex` in an exercise's tile.
- Never use emoji or text glyphs as icons. Emoji appear only in a workout's tile (`--emoji-tile`, always gray `--tile-bg`), next to the workout's name. The tile is a button, so its label names the workout. `[20]` In Plan, the workout editor has the same tile beside the Name input, and emoji also appear on a workout's card (§8 Plan). On the cards they're pictures: flat `--tile-bg` with no edge, and `aria-hidden`.

| Purpose | Icon |
|---|---|
| Back · Minimize / expand · Row disclosure · Close | `chevron-left` · `chevron-down` · `chevron-right` · `x` |
| Scroll a row of cards back / forward | `chevron-left` · `chevron-right` |
| Add · More · Log/done · Start hold · Stop · Skipped | `plus` · `ellipsis` · `check` · `play` · `square` · `skip-forward` |
| Skip workout · Make next `[11]` | `skip-forward` · `arrow-left-to-line` |
| Log as done `[11]` | `check` |
| Empty workout · Log cardio `[12]` (`[13]`: Train's ＋ and its menu rows) | `plus` · `activity` |
| How to (closed / open) `[12]` | `chevron-down` · `chevron-up` |
| Start a workout (menu row) · its rows · Save as workout · Add cardio `[15]` | `list` · `play` · `copy-plus` · `activity` |
| Drag to reorder `[16]` | `grip-vertical` |
| Edit · Duplicate · Move · Superset / ungroup · Delete | `pencil` · `copy` · `arrow-up` / `arrow-down` · `link` / `unlink` · `trash-2` (only in action sheets, next to the word) |
| Missed chip · Change up / down | `arrow-down` · `arrow-up` / `arrow-down` |
| Tabs | `dumbbell` · `history` · `chart-column` · `clipboard-list` |
| Settings · Search · Export · Import | `settings` · `search` · `download` · `upload` |
| Kinds | `dumbbell` · `person-standing` · `timer` · `activity` |
| Sync | `cloud-check` · `refresh-cw` · `hard-drive` · `cloud-off` |

---

## 11a. Brand mark

- The mark is the **Split disc**: two half-discs offset into an S. `[18]` The top one is charcoal and the bottom one blue, each with a thick bottom edge like a key's, on white. It's the playful doc's Split logo (App logos), in its Blue:

  | Part | Face | Edge |
  |---|---|---|
  | Top half | `#34343C` | `#000000` |
  | Bottom half | `#2B5CE6` | `#1C3FAE` |

- The icons' colours are fixed: they don't follow the accent, as the playful doc says for everywhere outside the app's header. They don't follow the theme either: the white ground keeps the mark readable on a dark tab bar.
- **In the app:** nothing shows the mark today. If a screen needs it, inline the playful doc's Split logo, with its blue half in `--accent` and `--accent-dark`. Next to the name: the mark at 28 px, a gap of `--space-2`, then "Split" in Geist 800, `--fs-title`, `--tracking-screen`.
- The app icons (`apple-touch-icon.png`, `assets/icons/*`) are full-bleed squares on `#FFFFFF`; the operating system rounds the corners. Never add your own rounded corners or padding to them. The maskable one draws the mark smaller, inside the middle 80% that Android's round mask keeps. Only the favicons have their own rounded corners, because a browser tab doesn't round them.
- The manifest's `background_color` and `theme_color` are the light `--bg`, so Android's launch screen matches the icon.
- Keep clear space of half the mark's height on every side. Don't rotate, outline, recolour or add effects.

| File | Where it's used |
|---|---|
| `favicon.svg` | Browser tabs |
| `favicon-32.png` | Browsers without SVG favicons |
| `apple-touch-icon.png` (180) | Safari → Add to Home Screen |
| `manifest.webmanifest` + `assets/icons/icon-*.png` | Android and Chrome install (192/512, plus maskable at 512) |

---

## 12. Words and numbers

### 12.1 Writing
- Sentence case everywhere ("Add exercise", not "Add Exercise"), labels included.
- Buttons are a verb, plus an object if needed: Log, Start, Resume, Finish, Add set, Discard workout. Never "OK", "Submit" or "Yes".
- No exclamation marks, emoji, "please" or encouragement copy.
- Separators: `·` (U+00B7) between facts, `×` (U+00D7) for sets × reps and weight × reps, `−` (U+2212) for minus, `–` (U+2013) for ranges and empty effort.

### 12.2 The why line
**The wording comes from `nextTarget` (SPEC §5). This file only decides how it looks.**

- One line in `--fs-caption` `--text-3`, truncating with an ellipsis.
- If the text starts with a change (`+5`, `+1`, `+5 s`, `±0`, `−10%`), set that part in mono, coloured `--delta-up`, `--delta-hold` or `--delta-down`. Text with no change at the start (`Same as last time · Sep 26`, `First time · your start weight`, `First time · enter a weight`) is plain `--text-3` throughout.
- Never rewrite or shorten the engine's text in the UI.

### 12.3 Number formats

| Thing | Format | Examples |
|---|---|---|
| Weight | Up to 1 decimal (kg 2), trailing zeros dropped, no thousands separator under 10,000 | `95` · `102.5` · `61.25` |
| Reps | Integer | `5` |
| Time / duration | `m:ss`; `h:mm:ss` from 1 h | `0:45` · `38:12` · `1:02:09` |
| Distance | Up to 2 decimals, trailing zeros dropped | `5` · `3.2` · `13.11` |
| Pace | `m:ss` + `/km` or `/mi` | `5:12 /km` |
| Speed | 1 decimal + `km/h` or `mph` | `10.0 km/h` |
| Effort | RIR `0`–`4`, `5+`; RPE `6`–`10` in halves | `2` · `8.5` |
| Dates | `MMM D`; add the year if it isn't this year; "Today" and "Yesterday" | `Sep 26` · `Sep 26, 2025` |
| Sets × reps | `3 × 5` (spaced) in heroes; `3×5` (tight) inside why lines | |

---

## 13. Don'ts

- Don't use the accent for anything outside §3.3, and never on a button, a heading, or a done or missed state.
- Don't use soft shadows, gradients, blur, glows, see-through fills or tinted backgrounds behind sections. The scrim behind sheets is the only overlay, and the 10% result fills behind logged set rows are the only tints.
- Don't use left-border accent stripes on cards. The current set is shown as a selected key.
- Don't style units like values: a unit is smaller, lighter and `--text-3` (§4.3).
- Don't make swipe-only actions. Everything reachable by swipe is also reachable by a visible button or a ⋯ menu.
- Don't open browser dialogs, toasts that need dismissing, or modals for information.
- Don't wrap chips onto two rows, except muscle chips in the New exercise form. Don't wrap the effort picker.
- Don't use placeholder-only labels, specific example values as placeholders (§7.2), or inputs under 16 px.
- Don't put Finish, Discard or Delete in the thumb zone.
- Don't use `--tap-min-calm` on the Session screen, in a sheet opened from it, or in the Library sheet.
- `[11]` Don't use the compact segmented control in a session or in any sheet opened from one.
- Don't give an edge to anything that can't be pressed, or an outline to an information panel (§6).
- Don't nest controls. A card that holds a button isn't a button itself.

### Where this deliberately differs from the playful doc
- **Train's date sits under the title**, not over it, so "Train" lines up with History, Stats and Plan.
- **Dark theme:** the playful doc is light only. The app keeps a provisional dark theme with the same surfaces and rules (§2.2).
- **No locked accents.** All six are free: this is a personal app.
- **Some segments slide.** A control that switches what's shown below it has a track and a sliding pill, not a selected key (§7.4), so it reads as changing the view rather than setting a value.
- **Radii, sizes and colours inside charts, the calendar, the Value sheet and Plan** aren't in the playful doc. They follow its rules, with the values in `tokens.css`.
- **Empty states are plain**, with no jokes: SPEC's copy stands.
- **The app icon and favicon** are the playful doc's Split logo, on white (§11a). The doc has no home-screen icons for the apps yet, so the white ground is ours.
