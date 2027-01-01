# PLAN.md — Split

Small steps, one per fresh Claude Code session. Each phase ends with a usable app. Steps marked **(design)** need DESIGN.md and tokens.css in the folder; steps 1.1–1.6 can run before the design chat is done.

Mark a step done by changing `[ ]` to `[x]` in its heading. **Claude ticks the box itself** as the last change of a step, once its tests pass and the "Done when" list is met. That's the only edit to PLAN.md a step makes unless it says otherwise. If something on the list couldn't be checked (an iPhone-only check, say), tick it anyway and say which item is left for me in the finish notes.

## How to run a step

```
Read these files in tools/tools/split/ before doing anything:
CLAUDE.md, SPEC.md, PLAN.md, DESIGN.md, tokens.css
(DESIGN.md and tokens.css may not exist yet; steps 1.1–1.6 don't need them).

Do step <next step of plan> of PLAN.md only.
1. Tell me in two or three lines what you'll create or change.
2. Do the step.
3. Run the tests and report the result. When they pass and the step's
   "Done when" list is met, tick its box in PLAN.md.
4. Finish with: files changed, test results, a short "how to check it" list,
   anything you were unsure about, and a suggested commit message.

Don't start the next step. Don't run any git commands that change the repo.
```

---

## Phase 1 — Log it

### [x] 1.1 Scaffold

- Create `tools/split/` with `index.html` (the four meta tags from the top of SPEC, viewport meta, Geist + Geist Mono link, `tokens.css` and `style.css`, `<div id="app">`, `app.js` as a module).
- `app.js`: a hash router with placeholder Today / Plan / History / Progress / Settings screens.
- `test/smoke.test.mjs` so the runner has something to run.

**Done when:** `localhost:8000/tools/split/` loads; each route shows its name; `node --test tools/split/test/` passes; the four meta tags are present.

### [x] 1.2 Library: source and picks

- Download free-exercise-db `dist/exercises.json` into `scripts/source/`. Record the URL, commit and Unlicense in `data/LICENSES.md`.
- Propose `scripts/library-picks.json`: about 120–150 common exercises across all equipment; no stretching.
  - Kind overrides. Timed: plank, side plank, dead hang, wall sit, farmer's carry, etc. Cardio: run, treadmill, bike, rower, etc.
  - `cardioShow` for each cardio exercise.
  - Extra entries the source lacks, each with muscles, equipment and kind.
- **Show me the list grouped by primary muscle and wait for my OK before writing the file.**

**Done when:** I've approved the list and the picks file is written.

### [x] 1.3 Library: build script

- `scripts/build-library.mjs` → `data/library.json` in the SPEC §9 exercise shape: normalised equipment, region, kind, primary/secondary muscles. No images or instructions.
- Export the normalising functions and test them.

**Done when:** the script runs clean; the output count matches the picks; every entry has a kind, a region and at least one primary muscle; tests pass.

### [x] 1.4 Units and model

- `js/units.js`:
  - lb ↔ kg, rounding values for display to 0.5
  - a deload rounding helper (down to 5 lb / 2.5 kg)
  - time formatting and parsing (m:ss, h:mm:ss)
  - pace and speed from time + distance, and distance from speed + time
- `js/model.js`: an injectable id helper, factories for routine / workout / slot / session / entry / set, default settings, `schema: 1`.

**Done when:** tests cover conversions both ways, rounding edges, time formatting and parsing, and pace/speed maths in mi and km.

### [x] 1.5 Session logic and Repeat targets

- `js/routine.js`: the next workout in a routine, from finished sessions (the one after the last finished, wrapping round; the first if there are none).
- `js/targets.js`: `nextTarget` with **Repeat** only.
  - Use the last entry for this exercise in this routine that wasn't skipped. Otherwise use the slot's start values; otherwise leave the weight blank. Empty sessions use the last time anywhere.
  - Return sets plus the why line (`Same as last time · Sep 26`, `First time · your start weight`, `First time · enter a weight`).
- `js/session.js`:
  - start from a workout (entries + pre-filled sets with target snapshots) or start empty
  - add/remove exercise, add/remove set, tick/untick, edit values
  - superset round order (which set comes next)
  - finish: drop unticked sets, mark empty entries skipped, set `finishedAt`
  - the month bucket of a session

**Done when:** tests cover rotation, Repeat targets (including routine isolation and skipped entries), superset order and the finish rules.

### [x] 1.6 Store

- `js/store.js`:
  - load `split`, `split-active` and every `split-log-YYYY-MM` in `logMonths`, through persist.js with a localStorage fallback
  - save helpers: config; the active session on every change; finish (write to the month doc and update `logMonths`); delete a session (update its month doc and drop an emptied month from `logMonths`)
  - sync status for the indicator
- Test the pure parts (month bucketing, `logMonths` updates).

**Done when:**

- a session written from the console survives a reload
- with `persist.js` blocked in devtools (Network → Block request URL), data still saves and the status reads "this device"
- tests pass

### [x] 1.7 App shell (design)

- Wire in tokens.css and the DESIGN.md base rules.
- Tab bar, screen headers, theme via `data-theme` (System / Light / Dark), accent via `data-accent`.
- Shared components from DESIGN.md in `js/ui/components.js`: buttons, inputs, stepper, chips, cards, list rows, the in-page confirmation sheet, empty state, the Lucide icons in use.

**Done when:** tabs work at 360px in light and dark; changing `data-theme` / `data-accent` in devtools restyles everything; the confirmation sheet works by tap and keyboard.

### [x] 1.8 Library sheet (design)

- `js/library.js` (pure): merge built-in + custom (hidden excluded), search by name, equipment + muscle filters, the options each filter still offers, with counts.
- Sheet UI:
  - search, equipment multi-select (remembered in settings), muscle filter, results list, a pick callback
  - New exercise form (name, primary muscle, kind, equipment)
  - hiding a custom exercise

**Done when:** filter tests pass; choosing equipment hides muscle options with no results; a new exercise appears in the list and survives a reload.

### [x] 1.9 Plan: routines and workouts (design)

- Routines list with active toggles; create, rename and delete routines.
- Workouts: add, rename, duplicate, delete, move up/down.
- Deletes go through the confirmation sheet.

**Done when:** I can build two routines with several workouts each, and everything survives a reload.

### [x] 1.10 Plan: workout editor (design)

- Slots: add from the library sheet, remove, move up/down, superset with next / ungroup.
- Slot settings by kind: sets, reps / seconds / minutes, start weight. Rule fields come in phase 2; rest in phase 3.

**Done when:** a workout with a superset and one exercise of each kind saves and reloads correctly.

### [x] 1.11 Today (design)

- Resume banner for a session in progress.
- One card per active routine: next workout, exercise count, last trained, Start, and choosing a different workout.
- Start empty workout.

**Done when:** Start opens a session with pre-filled sets; inactive routines don't appear. Rotation is checked after 1.12.

### [x] 1.11b Today: workout rows (design)

- `js/routine.js`: replace `todayCards` (and its picks) with each active routine's workouts in rotation order, next first, each with its own last finished session.
- Today: per routine, a section label and a sideways row of workout cards (name, "Next" tag on the first, "6 exercises · last Sep 26", Start), as in DESIGN §8. Strong Start on each row's first card, Secondary on the rest; all Secondary while a session is in progress.
- Start empty workout moves to the top, after the banner.
- A routine with no workouts shows the empty card with Open routine.
- Remove the workout picker sheet, its styles and the `chevrons-up-down` icon.

**Done when:**

- routine tests cover the order (nothing finished, a middle workout, wrapping round, a deleted workout's session passed over) and each workout's last session
- one tap on any card's Start opens that workout with pre-filled sets
- the row scrolls and snaps at 360px in light and dark, with the next card peeking and no sideways scroll of the page
- after 1.12, finishing a workout moves it to the end of its row

### [x] 1.12 Session: weighted, bodyweight, supersets (design)

- Header with elapsed time and Finish; each exercise with its target and why line.
- Set rows for weighted and bodyweight: tick, edit, add/remove set; add/remove exercise.
- Supersets shown together as A1/A2, following the round order.
- Finish → summary (duration, sets done) → Today. Discard goes through the confirmation sheet.
- Active session saved on every change.

**Done when:**

- I can log a full weighted workout one-handed at 360px
- closing the tab mid-session and reopening resumes exactly where I was
- the finished session lands in the right month doc and Today moves to the next workout

### [x] 1.12a Tap targets: two minimums (design)

The lower minimum's number lives only in tokens.css. Everything else refers to `--tap-min-calm` or is worked out from it, so changing 36 to 40 is a one-line edit.

- `tokens.css`: `--tap-min` keeps 44 with its comment changed to "targets in a session"; add `--tap-min-calm: 36px; /* targets everywhere else */` beside it. Don't point `--chip-h` at it: the chip visual stays 36 whatever the minimum is.
- DESIGN.md, written with the token name and never the number for the lower tier:
  - rule 3 (§0): two minimums. In a session (the Session screen and any sheet opened from it: set rows, check boxes, steppers, the dock, the effort picker, timers) every target is at least `--tap-min`, because it's used one-handed and often sweaty. Everywhere else (Today, Plan, History, Progress, Settings, and sheets opened from them) the minimum is `--tap-min-calm`. Where the visual is smaller, the button around it still meets its screen's minimum. A control that appears in both places, such as the Library sheet, uses `--tap-min`.
  - §10 checklist: "Every target meets its screen's minimum (rule 3), including chips, swatches, steppers and table cells."
  - §13: "Don't use `--tap-min-calm` on the Session screen, in a sheet opened from it, or in the Library sheet."
  - §5.4 scroll buttons: "inside a `--tap-min-calm` hit area", with "hit areas touching" and no fixed gap between the circles (the gap is the hit area minus `--icon-btn-sm`, so it follows the token).
- CLAUDE.md, Stack: "Tap targets ≥ `--tap-min` in a session, ≥ `--tap-min-calm` elsewhere (DESIGN rule 3)."
- `style.css`, first control on the lower minimum: the Today row's scroll buttons (`.rail__nav` and the small Icon button's hit area there). Every size and offset is `var()` or `calc()` from `--tap-min-calm`; no raw 36. The comment's "--space-3 apart" goes.
- Nothing else shrinks in this step. Later controls move one at a time from `--tap-min` (or the 44px tokens `--icon-btn`, `--control-h-sm`, `--swatch`) to `--tap-min-calm`, always through the token.

**Done when:**

- `grep -rn "36" tokens.css style.css DESIGN.md CLAUDE.md` finds no lower-tier tap minimum except `--tap-min-calm` in tokens.css
- the scroll buttons' hit areas measure 36 × 36 and touch, the right circle still lines up with the content edge, and the label row is no taller than the circle, in light and dark
- setting `--tap-min-calm` to 40px in tokens.css alone makes those hit areas 40 × 40 with the same alignment; put it back to 36 after checking
- Session targets (set rows, check boxes, steppers, dock) still measure 44

### [x] 1.12b Session: skipped sets (design)

- `js/session.js`: skip and unskip a set (`skipped: true`; a set is done or skipped, never both, so skipping a done set clears `done` and `doneAt`). `setOrder` / `nextSet` pass over skipped sets; the count of sets left for Finish leaves them out; `finishSession` drops them with the other sets not ticked, so no saved set has `skipped`.
- Session UI:
  - the skipped row (DESIGN §7.13: dashed, values struck through, `skip-forward` in `--state-skipped`) and its collapsed chip (§7.12)
  - "Mark skipped" in a logged set's options; "Skip set" in the dock's ⋯; tapping a skipped set's box unskips it
  - with every set done or skipped, the dock shows Finish
  - "Finish with N sets not done?" counts only sets neither done nor skipped
- The summary's "skipped" keeps counting every set not done.

**Done when:**

- tests cover skip/unskip (including a done set), the order passing over skipped sets, the Finish count, and `finishSession` dropping skipped sets
- skipping the last sets of a workout turns the dock into Finish, and Finish doesn't ask
- a skipped set survives a reload mid-session, and the finished session in its month doc has no `skipped` sets

### [x] 1.12c Today: full-width cards on wider screens (design)

Above `--app-max-w`, a Today row's next card was cut off at the content edge. There, each card now fills the row, with a `2 / 4` count and the scroll buttons to flip through them (DESIGN §5.4, §8). Phones keep the `--rail-card-w` peek and swipe.

- `style.css`, inside the existing `min-width: 481px` block: `.rail > li` takes `flex-basis: 100%`, and `.rail__nav` shows from there instead of under `(hover: hover) and (pointer: fine)`. Below 481px it stays hidden.
- `js/ui/components.js`, `rail()`:
  - add the count (`aria-hidden`, the section label's count style) to the start of `nav`, so it shows and hides with the buttons
  - `update()` also sets the count: the card in view is the one whose start is nearest the row's start, plus the total
  - the nav hides when the row has one card (it already hides when the row fits, which covers phones' lone full-width card)
  - the function comment says the buttons show on wider screens, not "with a fine pointer". Stepping by one card plus the gap stays as it is.

**Done when:**

- at 360px and 390px nothing changes: cards at `--rail-card-w` with the next one peeking, no count or buttons, swipe snaps
- at 768px and on desktop one card fills the row with nothing cut off, each click moves one card, the count follows (`1 / 4` → `2 / 4` …) and the end buttons disable, in light and dark
- a trackpad swipe or touch swipe at tablet width (DevTools device mode, touch) snaps a whole card and moves the count too
- a routine with one workout shows one full-width card with no count or buttons at every width
- Tab to a Start button in a card off to the side scrolls that card into view and updates the count

### [x] 1.13 Session: timed, cardio, effort (design)

- Timed rows: seconds typed in, optional weight.
- Cardio row: time plus distance _or_ speed (a toggle); shows pace or speed per the exercise.
- Effort column for RIR / RPE per Settings (not on cardio), stored with its scale.

**Done when:** each kind logs and reloads correctly; switching the effort scale in Settings leaves old sets showing their own scale.

### [x] 1.14 History (design)

- Sessions grouped by month; session detail with editable set rows; skipped exercises labelled.
- Delete a set or a whole session, with confirmation.

**Done when:** editing last session's weight changes the next Repeat target; deleting the only session in a month removes that month from `logMonths`.

### [x] 1.15 Settings, export and import (design)

- `js/io.js` (pure): build the export object; validate an import (`app`, `schema`, shapes) with readable errors.
- Settings screen:
  - units, effort column, theme, accent, the sync indicator
  - Export
  - Import: confirmation with counts → auto-export current data → replace everything

**Done when:**

- io tests pass
- export → change some things → import puts everything back as exported
- a bad file shows an error and changes nothing

### [x] 1.15b History retention (design)

- `js/retention.js` (pure):
  - `monthsToPrune(logMonths, keepHistory, today)` → the `YYYY-MM` months to delete, oldest first. `today` is a local date passed in; `keepHistory` is `6`, `12` or `null` (SPEC §9).
  - a summary for the sheet: session count and month list for those months, from the loaded month docs
- `js/model.js`: `keepHistory: null` in the default settings.
- `js/store.js`: prune the given months. Write `sessions: {}` to each month doc first, then remove the months from `logMonths` and drop their sessions from app state. Never read or write `split-active`. Run it silently after load at startup.
- Settings UI:
  - "Keep history" row: 6 months / 1 year / Forever
  - shorter limit with something to delete → confirmation sheet with the session count, the months, an Export button (same export as Settings), Delete and Cancel. Cancel keeps the old value.
  - nothing to delete, or a longer limit → save straight away

**Done when:**

- retention tests pass, covering 6 months, 1 year, Forever (nothing) and month boundaries: the 1st and last day of a month, a window that crosses New Year, the edge month kept, empty `logMonths`
- with fake old months in localStorage (persist.js blocked) and `keepHistory: 6` saved, a reload deletes exactly the months before (this month − 6): their docs hold `sessions: {}`, they're gone from `logMonths` and History
- with Forever saved, a reload deletes nothing
- switching Forever → 6 months shows the sheet with the right session count and months; Cancel changes nothing; Export downloads a file; Delete removes exactly those months
- a session in progress is untouched by all of the above

### [x] 1.15c Delete history (design)

- `js/retention.js`: the sheet's line for deleting everything ("All 52 sessions in 9 months will be deleted.", with one-month and one-session forms), from `pruneSummary` over every month in `logMonths`.
- `js/store.js`: nothing new. `prune(logMonths)` deletes every month the way Keep history does: docs emptied first, then `logMonths`, and `split-active` is never touched.
- Settings → Data: a Danger "Delete history" button, `--control-h-sm` and centred, under Export and Import, as History's Delete session is. Disabled when there are no finished sessions.
  - It opens the confirmation sheet with the line, Export (the sheet stays open), Delete and Cancel.
- Keep history is unchanged.

**Done when:**

- retention tests cover the line: several months, one month, one session
- Delete removes every finished session: the month docs hold `sessions: {}`, `logMonths` is empty, and History shows its empty state, also after a reload
- routines, custom exercises, settings and a session in progress are unchanged
- Export in the sheet downloads a file and leaves the sheet open; Cancel changes nothing
- with no history the button is disabled
- the next workout's targets fall back to start weights ("First time · your start weight"), in light and dark at 360px

### [x] 1.16 Home screen + phase 1 check

- `manifest.webmanifest`: name, short_name, `start_url: "./"`, `display: "standalone"`, colours from tokens.
- `apple-touch-icon` (the PNG from the design chat) and `<meta name="theme-color">`.
- On my phone: add Split to the home screen, build a real routine, log a real workout, reload mid-session, finish, fix a set in History.

**Done when:** it opens full screen from the home screen and that checklist passes.

---

## Phase 2 — Rules

### [x] 2.1 Engine: Linear and Greyskull

- Extend `js/targets.js`:
  - hit/miss rules
  - default increments by region, with slot override
  - **Linear** (deload after 3 misses) and **Greyskull** (AMRAP last set, double jump at ≥ 10, immediate reset)
  - deload rounding, unit-safe weight comparison, why lines

**Done when:** tests cover every Linear and Greyskull row and why example in SPEC §5, including kg, rounding edges, first time and skipped entries.

### [x] 2.2 Engine: Double progression, Add time, Add reps

- **Double progression**: each set aims for last time + 1, capped at the top; all sets at the top → + increment and reps back to the bottom; a 3-session stall deloads.
- **Add time**: + 5 s timed, + 60 s cardio; deload after 3 misses.
- **Add reps**: bodyweight exercises always use it.
- Rule resolution: slot override → routine rule → what the exercise kind allows.

**Done when:** tests cover every remaining rule row and why example in SPEC §5.

### [x] 2.3 Rules in Plan and Session (design)

- Routine rule picker.
- Slot rule and increment overrides, rep-range fields for Double, "5+" display for AMRAP sets.
- Session uses `nextTarget` for every rule and shows its why line.

**Done when:** a Greyskull routine shows the right next weights across three logged sessions (including a miss → reset); a Double slot shows per-set targets.

### [x] 2.4 Estimated 1RM

- `js/e1rm.js` (pure):
  - Epley, with which sets are eligible
  - the best e1RM with its source set and date
  - per-session curve points
  - the rep-max table, and the calculator (above 12 reps → message)

**Done when:** tests cover the formula, 1 rep, the 12/13 boundary, eligibility and the table's rounding.

### [x] 2.5 Progress screen (design)

- A card per weighted exercise: e1RM, mini history bars, date.
- Exercise detail: the source-set line, SVG curve, rep-max table, calculator.
- A new-best callout in the session summary.

**Done when:** numbers match a hand calculation for two exercises; the curve renders at 360px in both themes.

---

## Phase 3 — Timers

### [x] 3.1 Timer logic

- `js/timers.js` (pure):
  - rest end from tick time + length, time remaining, −15 / +15 s, skip
  - whether a tick ends a superset round
  - work-timer elapsed time with a 3-second count-in

**Done when:** tests cover each of those, including a reload partway through (state rebuilt from timestamps).

### [x] 3.2 Rest timer (design)

- Starts on tick, or at the end of a superset round.
- Length comes from the slot's rest or the default rest; the slot rest field goes in the Plan editor and the default in Settings.
- Countdown with −15 / +15 / Skip; a beep and a visual change at zero.
- No rest after the workout's last set: with no set left, the dock goes straight to Finish (DESIGN §7.14). `timers.endsRound` still returns true there, so the UI checks `nextSet` first.
- The bar's total: SPEC §9 stores only `restEndsAt`, so the full rest length isn't saved. **Ask me before building it:** either use the rest length as the total (and keep the bar full when +15 takes it past that), or propose `restStartedAt` as a SPEC §9 edit.
- `js/session.js`: `finishSession` drops `timers` (SPEC §9: active session only), with a test.

**Done when:** the timer is right after a reload; a superset only rests after its last exercise; the beep plays on my iPhone; the finished session in its month doc has no `timers`.

### [x] 3.3 Work timer (design)

- ▶ → 3-second count-in → counts up with the target marked → ■ fills the set's seconds.

**Done when:** a plank set logs the seconds actually held; a reload mid-hold carries on correctly.

### [x] 3.4 Keep screen awake

- `js/wakelock.js`: request on start/resume, request again on `visibilitychange` while a session runs, release on Finish/Discard; feature-detected; obeys the Settings toggle.

**Done when:** in the home-screen app on my iPhone, the screen stays on for 5+ minutes in a session and sleeps normally after Finish or with the setting off.

---

## Phase 4 — Map

Bars come first and need no artwork. After 4.3 the phase is usable, and it can end there. Steps 4.4–4.5 try visuals that need no outside artwork. 4.6 is optional, and 4.7 adds only what I pick.

### [x] 4.1 Muscle volume

- **Propose this SPEC §8 edit and wait for my OK:** 7 / 30 days means today plus the previous 6 / 29 local dates, by the session's local start date.
- `js/muscles.js` (pure; pass in today's local date and the exercise lookup):
  - sets per muscle (primary 1, secondary 0.5), for a list of finished sessions or one planned rotation of a routine. Only done sets count in sessions. A muscle listed as both primary and secondary counts 1. Unknown exercises are passed over; hidden custom exercises still count.
  - 7 days / 30 days / all kept history
  - for all 17 muscles: sets, share of the most-worked muscle, and level 0–3 (SPEC §8); also the untrained list and the set range for each level
  - sets per muscle per day for the 7-day window; each muscle's days add up to its total

**Done when:** tests cover counting (including half sets, cardio, skipped entries, and unknown and hidden exercises), a planned rotation, window edges (first day in, day before out, local midnight, a clock change), level edges at ⅓ and ⅔, no data, the untrained list, and days adding up to totals.

### [x] 4.2 Muscle bars on Progress (design)

The fallback view: HTML and CSS, with no figure or outside artwork.

- **Propose these edits as a diff and wait for my OK:**
  - SPEC §3 and §8: bars are the base view in all four places; a figure or other visual is optional.
  - DESIGN §3.3, §7.17 and §8, plus `tokens.css`: levels 0–3 (remove `--muscle-4`; level 3 is `--accent-ink`), the bars, and a Lifts / Muscles control on Progress.
- `js/ui/muscles.js`: a muscle bars component.
  - First, one wrapping line names the untrained muscles.
  - Then one compact line per trained muscle: name, bar, sets (mono; half sets as `.5`), fewest first. Bar length is its share of the most-worked muscle; its fill is its level's token. Bars are `aria-hidden`; the names and counts are real text.
- Progress: Lifts / Muscles under the title, then Week / Month / All time in Muscles. Both choices survive a re-render but aren't saved. Muscles also works when there are no lift cards (only cardio or bodyweight logged).
- Empty range: "Nothing trained" with the range ("this week", "this month", "yet"), with the untrained muscles still named.

**Done when:** a week of sessions matches a hand count; all three ranges work; a cardio-only history shows its muscles; long names and `12.5` fit at 360px and 390px in light and dark; the bars make sense in greyscale and to a screen reader.

### [x] 4.3 Bars in the routine editor and session summary (design)

- **Propose the DESIGN §8 edit as a diff and wait for my OK:** the routine preview shows one full rotation, not weekly sets; the summary shows compact bars.
- Reuse the 4.2 component: the routine editor shows one full rotation, and the summary shows this session. Both name the untrained muscles.
- A routine with no planned sets shows no preview; a session with no done sets shows no bars.

**Done when:** editing a routine updates its preview; finishing a session shows what it hit; both match a hand count at 360px in light and dark. **Phase 4 is now usable without a figure.**

### [x] 4.4 Draw our own figure

- Draw a simple, neutral mannequin **from scratch. Don't trace or adapt anyone's artwork.** Sources: `scripts/figure/front.svg` and `scripts/figure/back.svg`, `viewBox="0 0 200 440"`.
  - Draw the left half (x 0–100). The app mirrors it with an SVG transform; midline base parts such as the head are drawn whole.
  - Use only `<path>` elements, with no transforms. Each has `data-muscle` (one of the 17 names) or `data-base`; whole parts also have `data-whole`. Each muscle has at least one shape across the two views, and can have more. If Figma or Inkscape drops these attributes, add them back before building.
- `scripts/build-body.mjs` → `data/body.js`: ordered front and back shapes. It stops with a clear error on an unknown muscle, a missing muscle, any drawing element other than a path, or a transform. Test its parsing and checks.
- `_body-check.html`: front and back, full size and small, at levels 0–3, plus a way to highlight one muscle at a time. Change a shape's level with a class and fill it from the `--muscle-N` tokens.
- Show me the first draft, then do up to two rounds of changes. If it still isn't good enough, keep it as a candidate for 4.5 and stop.

**Done when:** the script and its tests pass; all 17 muscles highlight correctly on both sides of the body; both sizes are readable at 360px in light and dark with all 8 accents; I've seen the draft and any changes.

### [x] 4.5 Compare and choose

- Add to `_body-check.html`, using the same fixed sample week for every view:
  - **Bars** from 4.2
  - **Our figure** from 4.4, above the bars
  - **Body tiles:** a CSS grid from head to toe, front on the left and back on the right, with wide tiles for muscles seen from both sides. Each of the 17 appears once, with its full name, sets and a level meter. Text goes on `--raised`, never on a level fill (it fails 4.5 : 1 with some accents).
  - **Week dots** (Week only): muscles × 7 local dates ending today; dot size shows that day's sets, with the 7-day total at the end. Add a text version for screen readers.
- Include an untrained week, a one-muscle week and a busy week.
- For a borrowed figure, I'll look at the `body-muscles` demo separately. Don't download its artwork in this step.
- **Ask me to choose:** a main view (our figure, tiles, a borrowed figure or bars only), and whether to add week dots. Propose the choice for SPEC §13 and wait for my OK. If I choose bars only with no week dots, mark 4.6–4.7 as not needed.

**Done when:** every view shows the same totals and fits at 360px and 390px in light and dark; I've chosen; the approved decision is in SPEC §13.

### [x] 4.6 Borrowed figure (not needed: I chose our own figure in 4.5)

- Compare the sources' coverage, look and license again before pinning one:
  - `body-muscles` (Apache-2.0) is the first choice: it can cover all 17 if abductors use gluteus medius and middle back uses mid traps. One figure.
  - `react-native-body-highlighter` (MIT) has male and female figures but **no lats or abductors**. It needs approved shared regions and a rule for combining their sets without counting a set twice.
- **Propose the source, the muscle → region table and any combining rule as SPEC §8 edits, plus any needed CLAUDE.md source edit, and wait for my OK.**
- Pin the chosen version's path data in `scripts/source/`. Record its URL, commit, SHA-256 and license in `data/LICENSES.md`, and ship the license text (and the NOTICE file, if there is one).
- Adapt `scripts/build-body.mjs` to write the same `data/body.js` shape from it, keeping the source's proportions. Nothing loads from the source at runtime.

**Done when:** every muscle has an approved region; the build and mapping tests pass; `_body-check.html` shows every figure and region correctly; the license files are complete.

### [x] 4.7 Add the chosen views (design)

- **Propose the matching SPEC, DESIGN, CLAUDE.md and token edits as a diff and wait for my OK.** Cover only what I chose:
  - Our figure, or any single figure: remove the Male / Female setting. Keep it only for a source with both figures; then add it to Settings, the default settings and import validation, with tests.
  - Any figure: it's display-only (`role="img"` with a short label), because its shapes are too small to tap. If it's borrowed, keep its proportions instead of forcing 200 × 440.
- Add the main view above the bars on Progress, in the routine editor and in the session summary. Keep the bars in all of them, except that tiles replace them, since tiles already show every name and count; the untrained line stays.
- If I chose week dots, add them only to Progress → Muscles → Week.
- Every view uses the results from `js/muscles.js`; there's no counting in UI code. If the figure can't load, the bars still show.

**Done when:** every chosen view matches a hand count in each place it appears; it works at 360px and 390px in light and dark, in greyscale and with a screen reader; with `data/body.js` blocked (if there's a figure), the rest of the app works and the bars still show; any figure setting survives a reload and export → import.

---

## Phase 5 — Quick wins

The SPEC and DESIGN text for phases 5–10 is already agreed and tagged by phase. Until a step is done, the app keeps its current behaviour. Steps still make their own `tokens.css` and code changes.

### [x] 5.1 Train, Stats and Muscles first (design)

- Change the tab labels and screen titles: Today → **Train**, Progress → **Stats**. Keep route ids, file names, icons and the date word "Today".
- Stats: put Muscles before Lifts, and open on Muscles.
- `test/smoke.test.mjs`: check the tab labels.

**Done when:** tests pass; old `#/today` and `#/progress` links work; Stats opens on Muscles, and the choice lasts until a reload; both names fit at 360px.

### [x] 5.2 Frosted tab bar (design)

- `tokens.css`: in the light block and both dark blocks, add `--tabbar-glass`, the theme's `--surface` colour at 86%. Point `--tabbar-bg` at `--surface` and `--tab-inactive` at `--text-2`. Remove `--overlay` if nothing else uses it.
- `style.css`: the bar is solid by default. Inside `@supports` for either `backdrop-filter` or `-webkit-backdrop-filter`, use `--tabbar-glass` and declare both properties with a literal `blur(20px)`. Don't use `var()` there (Safari); comment why. Under `prefers-reduced-transparency: reduce`, go back to solid with no blur.

**Done when:** no sharp edges show through the bar as Strong, Primary and Danger buttons scroll under it; labels are at least 4.5 : 1 over each, in both themes with all 8 accents; it's solid without blur support or with reduced transparency; I've checked it in Safari on my iPhone and in Chrome.

### [x] 5.3 Rest can be Off (design)

- `0` means no rest. A slot's `null` still means "use the default", so keep `??` and never swap it for `||`.
- `js/model.js`, `js/plan.js`: `REST_LIMITS.min` is 0. `snapRest` keeps 0 as 0, and typed values of 1–14 s become 15 s. Update the import limits and error text.
- `js/timers.js`: with a length of 0, `restAfterTick` clears any running rest and starts none. It must not start a 0-second rest, which would show "Go" and beep.
- Settings and Exercise settings: 0 shows as "Off". The stepper's parser must read "Off" back as 0, because editing starts from the shown text. Add an "Off" quick chip to both; the slot's default chip can read "Default (Off)".

**Done when:** tests cover Off by default, a slot set to Off with a 2:00 default, a slot with its own rest when the default is Off, supersets, holds, a rest already running, typing (0, 1, 14, "Off") and export → import; Off never shows Rest or Go, beeps or announces a rest.

### [x] 5.4 Lift filter chips (design)

- `js/progress.js` (pure): filter lift cards by one **primary** muscle, using `matchesMuscle` from `library.js`. Return All and each muscle that has cards, with counts. If the chosen muscle has no cards left, use All.
- Stats → Lifts: single-select chips in one scrolling row above the cards. Hide them when there's only one muscle. The choice lasts until a reload.

**Done when:** tests cover counts, exercises with several primary muscles, unknown exercises and a choice that disappears; card order doesn't change; the row scrolls without moving the page at 360px, and keeps keyboard focus when the choice changes.

### [x] 5.5 A new planned set isn't a miss

- `js/session.js`: at Start, save the slot's set count on its entry as `planned`. Adding or removing sets mid-session doesn't change it. Exercises added mid-session don't have it.
- `js/targets.js`: judge each past entry against its own `planned`, else the slot's current count. Use this for hits, misses and streaks, and for Double's "every set at the top" check and why line. The slot's current count still decides how many sets come next.
- `js/io.js`: accept a missing `planned`; otherwise require a whole number of at least 1.

**Done when:** tests cover raising and lowering the count under Linear, Greyskull, Double, Add time and Add reps, plus a real missed set, a streak across a change, old entries and export → import; a perfect 3 × 5 followed by a 4-set plan goes up, not down.

---

## Phase 6 — Muscle zones

### [x] 6.1 Zone logic

- `js/muscles.js` (pure):
  - Zones: 0 untrained; under 6 Maintain; 6 to under 12 Grow; 12+ Focus; above 20 also sets `over`.
  - Let `sessionSets` and `routineSets` leave out cardio. They still include it by default, for the summary.
  - Weekly counts (SPEC §8): Week is the 7-day total. Month and All time are averages. Round to the nearest 0.5 **before** choosing the zone; anything trained is at least 0.5.
  - Zone results in the shape the views already use (levels 0–3), plus the zone, `over`, the muscles in each zone, and the zone to open.
- Sort trained muscles by most sets first everywhere, with ties alphabetical. Keep the relative levels for the summary.

**Done when:** tests cover 0, 0.5, 5.5, 6, 11.5, 12, 20 and 20.5; rounding across an edge and up to 0.5; history of 1, 7, 10, 30 and 100 days; a training break; no history; future-dated sessions; mixed, cardio-only and unknown exercises; ties; and the zone to open.

### [x] 6.2 Zones on Stats (design)

- Build the Stats muscle map from DESIGN §7.17: the figure and its named legend, zone chips, that zone's bars, then a separate Untrained card. Reuse `muscleMap`, `chip`, `chipRow` and `--muscle-0` to `--muscle-3`.
- Bar lengths stay a share of the most-worked muscle overall, so they don't change with the chip.
- Keep the chosen zone until a reload. If it's empty in a new range, open the highest zone with muscles.
- The routine editor (until 6.3) and the summary keep relative shading and have no chips.

**Done when:** all three ranges match a hand count; a week with Chest at 14 opens on Focus with Chest listed; "over 20" fits beside Middle back at 360px; cardio-only and empty ranges show the right empty state; zones are clear in greyscale and to a screen reader; with `data/body.js` blocked, the chips, bars and Untrained card still work.

### [x] 6.3 Zones while planning (design)

- Routine `perWeek` (SPEC §9): a factory default, a pure edit function and import checks. `null` follows the number of workouts.
- `js/muscles.js`: planned weekly sets = sets in one rotation × workouts per week ÷ number of workouts, without cardio. Every workout counts, even an empty one. Round as in 6.1.
- Routine editor: a "Workouts per week" stepper (1–14) with a "Same as workouts (4)" chip.
- Put the muscle strip (DESIGN §7.17) under the name in the **routine and workout editors**. Both show the **whole routine's** planned week. Tapping it opens a sheet with the zone chips, bars and Untrained card. Remove the old map from the bottom of the routine editor.

**Done when:** tests cover 3 workouts done 6 times a week, 4 done 3 times, 1 done twice, an empty workout, no workouts, following a changed workout count, and export → import; editing a slot updates the strip in both editors; a cardio-only plan has no strip; without the figure, the strip still shows its counts and opens the sheet; at 390 × 844, Workouts starts without scrolling; all of it fits at 360px.

---

## Phase 7 — Training calendar

### [x] 7.1 Calendar logic

- `js/calendar.js` (pure): given sessions, today's local date and the exercise lookup, return 17 Sunday-first weeks ending this week. Each day is none, strength, cardio or both; days after today are blank. Include month labels, this week's strength and cardio day counts, and the totals for the screen-reader label.
- Only done sets in finished sessions count, by local start date. Cardio exercises are cardio; every other kind is strength, and so are unknown exercises. One mixed session, or two sessions on one day, can make a day "both".

**Done when:** tests cover each type of day, mixed sessions, two sessions in a day, skipped entries, unknown exercises, the first and last day shown, future days, local midnight, New Year and a clock change.

### [x] 7.2 Calendar on History (design)

- Add the calendar (DESIGN §7.20) above the months. With no sessions, show only History's empty state.
- `tokens.css`: add each accent's cardio partner, using existing accent values, then `--calendar-strength` and `--calendar-cardio` for both themes: lime → violet, orange → blue, blue → orange, white → blue, pink → aqua, violet → lime, aqua → pink, sand → blue.

**Done when:** it matches a hand count and updates after a session is deleted; all 17 weeks fit at 360px without sideways scrolling; strength, cardio and both are easy to tell apart in greyscale, in both themes with all 8 accents; a screen reader gets one summary, then this week's counts.

---

## Phase 8 — Effort targets

### [x] 8.1 Effort target logic

- Add the `effort` rule for weighted and bodyweight exercises (SPEC §5), with the slot's `effortTarget` and the set target's `effort` (SPEC §9). Update rule resolution, including bodyweight, plus the factories, slot edits and import checks.
- `nextTarget` returns the targets and, for this rule, separate values to pre-fill. `buildEntry` uses those values, so pre-filled weight and reps never become targets. Other rules don't change.
- The effort scale comes from the set's target first, then Settings. `effortDefault` starts from the target.
- Other rules don't judge entries logged with an effort target. After a switch, the first session repeats the last weight or reps, and streaks stop at that entry.

**Done when:** tests cover every SPEC §5 Effort target line and why example; weighted and bodyweight; RPE and RIR; default targets with the effort setting Off, RIR and RPE; routine and slot rules; timed and cardio falling back to Repeat; exercises added mid-session; a unit change; no hits or misses; switching to every other rule; and export → import. All older rule tests still pass.

### [x] 8.2 Effort targets in Plan and Session (design)

- Rule picker: add "Effort target". Bodyweight slots get a Rule row with Same as routine and Effort target.
- Exercise settings: an RPE / RIR control and picker, then "Start reps" in place of Reps. Hide Increment.
- Session: show the target as the hero ("RPE 8"). Show that set's effort column and picker, in its own scale, even when Settings has effort Off. History also shows it.

**Done when:** I can log an RPE 8 exercise in one tap, or change its weight, reps and effort first; low reps never show as missed; a workout mixing RPE, RIR and Linear shows the right scale on each; it survives a reload and shows correctly in History; everything fits at 360px, and the dock stays within its height limit.

---

## Phase 9 — Set types

### [x] 9.1 Set type logic

- `js/set-types.js` (pure): change a set's type; add, edit and remove parts; set the starting parts (SPEC §4). New part ids are passed in.
- Add the set and slot fields (SPEC §9) to the factories, session start, slot edits and import checks. Start each typed set from the last set of that type in the same history its target uses, else from the defaults.
- Blank drop weights fill in once the main weight is set. Until then, Log asks for the weight. Bodyweight drops can stay blank.
- Progression, e1RM, set counts, volume, set order and rest timers keep reading only the main set.

**Done when:** tests cover both types on weighted and bodyweight exercises; last set and all sets; starting parts with and without history, in lb and kg; blank weights; changing type back to Normal; Add set adding a Normal set; supersets; skip, unlog and Finish; import errors; and that adding parts never changes targets, e1RM, set counts, volume or rest.

### [x] 9.2 Set types in Session and History (design)

- Set options and the dock's ⋯: "Set type" opens Normal / Drop set / Myo-reps. Changing a type that would delete parts asks first.
- Set rows: a D or M badge and a line listing the parts (DESIGN §7.13). The Value sheet edits the parts. History can edit them too.
- Log saves the main set and its parts together, then starts the normal rest. There's no timer between parts.

**Done when:** I can log both types in one tap with the pre-filled values, or edit the parts first; changes survive a reload and can be edited in History; 8 parts and `102.5` fit at 360px; types are clear without colour and to a screen reader; session controls still meet `--tap-min`.

### [x] 9.3 Set types in Plan (design)

- Exercise settings, weighted and bodyweight only: Set type (Normal / Drop set / Myo-reps). Drop and Myo also show Use on (Last set / All sets), with Last set selected.
- Workout rows add "Drop" or "Myo" after the target.

**Done when:** a plan with both types starts with the right sets typed; changing the plan doesn't change a session in progress or history; set counts, zones and the next targets match the same plan with normal sets; everything fits at 360px.

---

## Phase 10 — Focus muscles (optional)

Decide after using phase 6 for a few weeks.

### [deferredVV] 10.1 Focus muscles and gaps (design)

- **Propose the SPEC §3, §8 and §9 edits and the DESIGN edits as a diff, and wait for my OK.**
- Choose up to 3 focus muscles per routine. Compare each with 12 planned weekly sets ("Chest 8 of 12"), using 6.3's counts, with the gaps in the strip's sheet.
- This is guidance only: it never changes a slot, exercise or target.

**Done when:** gaps match a hand count and update with the plan; choices survive a reload and export → import; nothing in the plan changes by itself.

---

## Phase 11 — Polish and cardio

From the 2026-12-02 ideas list. Each step that changes SPEC or DESIGN proposes the edit as a diff first and waits for my OK. Monospace routine names on Train were considered and dropped: mono is for values (DESIGN rule 10, §4.3).

### [x] 11.1 Where you are in Plan (design)

- **Propose the DESIGN §8 Plan edit and wait for my OK:** the routine editor's kicker is "Routine"; the workout editor's is "Workout · Upper/Lower" (its routine's name). The Exercise settings sheet gets none.
- `js/ui/plan.js` (`routineEditor`) and `js/ui/workout.js` (`workoutEditor`): pass the kicker to `screenHeader`.
- `style.css`, `.screen-head__kicker`: one line with an ellipsis, so a long routine name truncates instead of wrapping.

**Done when:** both kickers show at 360px and 390px in light and dark; a 40-character routine name truncates the kicker on one line; Train's date kicker and History's session kicker don't change.

### [x] 11.2 Stats: range beside the map's label (design)

- **Propose these edits as a diff and wait for my OK:**
  - DESIGN §7.4: a compact segmented variant, `--tap-min-calm` tall with `--fs-label` text, for calm screens only; §13: never in a session.
  - DESIGN §7.17 Zones: one label, "Sets per week", for all three ranges. The control's screen-reader label keeps each range's full wording ("Sets per week, 30-day average").
  - DESIGN §8 Stats: Muscles / Lifts is the only control under the title; Week / Month / All (was "All time") sits at the right of the map's label row.
- `js/ui/components.js`: `segmented({ size: 'sm' })`.
- `js/ui/muscles.js`: `muscleMap` takes a trailing control for its label row. The label row stays above the empty state, so an empty range can still be switched.
- `js/ui/progress.js`: move the range control into the map.

**Done when:** the label and the range control fit on one line at 360px; switching out of an empty week works; the control is a radiogroup a screen reader hears with the full wording; the choice still lasts until a reload; light and dark.

### [x] 11.3 Skip and Make next: logic

- **Propose the SPEC §3 Train, §9 Routine and §13 edits and wait for my OK:** an optional routine field `nextOverride: { workoutId, at }` (`at` an ISO timestamp). It sets the next workout only while `at` is later than the routine's last finished session, so finishing any session in the routine goes back to the usual rotation without clearing anything. Skipping logs nothing and doesn't affect progression.
- `js/routine.js`: the rotation uses the override when it applies and its workout still exists, then continues in routine order after it.
- `js/plan.js`: `setNextWorkout(routines, routineId, workoutId, now)` (pure).
- `js/io.js`: accept a missing `nextOverride`; otherwise require a string `workoutId` and an ISO `at`.

**Done when:** tests cover an override newer and older than the last finish, no sessions yet, a deleted workout, skipping past the last workout (wrapping round), a one-workout routine, export → import and a bad import.

### [x] 11.4 Train: workout card menu (design)

- **Propose the DESIGN §8 Train edit and wait for my OK.**
- A ⋯ on every card, at the right end of its head row: a small Icon button (`--icon-btn-sm` circle in a `--tap-min-calm` hit area, `--text-3`). The name truncates before it.
- The action sheet: **Skip** (`skip-forward`) on the Next card when the routine has 2+ workouts, **Make next** on the others, then **Edit workout** (`pencil`) → `#/plan/<routineId>/<workoutId>`. Back from there goes up to the routine.
- A workout with one cardio slot shows its target in the sub line instead of the exercise count: "Run · 30:00 · last Sep 26".

**Done when:** Skip moves Next to the following card and wraps round; Make next puts the chosen card first; finishing a session in that routine goes back to the usual order; it works with a session in progress; the ⋯ hit area measures `--tap-min-calm` and the name truncates before it at 360px, in light and dark.

### [x] 11.5 Cardio logged afterwards: logic

- **Propose the SPEC §3 Train and §13 edits and wait for my OK.** No new fields.
- `js/session.js`: a pure factory for a finished cardio session from an activity, a local date, a time and a distance (or speed, converted to distance). `startedAt` is the chosen date at the current clock time minus the time, never earlier than that date's local midnight, so it always lands on the chosen day. `finishedAt` is `startedAt` plus the time. One entry with one done set.
- From a routine workout (one cardio slot), the entry is built like a started session's (target snapshot, why line, `planned`) with the routine and workout ids, so the rotation moves on and progression judges it.

**Done when:** tests cover today, yesterday, an older date, a run longer than the time since midnight, a month boundary, time + distance and time + speed in mi and km, a routine workout, and the next target after it under Add time and Repeat.

### [x] 11.6 Log cardio on Train (design)

- **Propose the DESIGN §8 Train edit and wait for my OK.**
- Train: "Start empty workout" becomes **Empty workout**, beside **Log cardio**, both Outline and half width, with no icons (with one, "Empty workout" doesn't fit at 360).
- The Log cardio sheet:
  - Activity: single-select chips of the cardio exercises, most recently used first (hidden custom exercises left out).
  - When: Today / Yesterday chips and a date field, with no future dates.
  - Time: a stepper that also takes typed `m:ss` and `h:mm:ss`.
  - Distance or speed: reuse the Value sheet's cardio fields.
  - Primary **Save**, disabled until there's an activity and a time.
- Save writes a finished session through the store's finish path (month doc and `logMonths`). It never reads or writes `split-active`.
- The card ⋯ (11.4) adds **Log as done** for a workout with exactly one slot, when that slot is cardio and plans one set (`canLogAsDone`, 11.5). It opens the same sheet with the activity fixed and the target filled in.

**Done when:** logging a run takes activity → time → distance → Save; it shows on the chosen day in History and the calendar with the right duration, and in the right month doc; a minimized session is untouched; Log as done moves the rotation and the next target; it survives a reload; 360px and 390px, light and dark.

### [x] 11.7 Cardio stats: logic

- **Propose the SPEC §3 Stats, §10, §11 (cardio charts allowed; "Cardio trends" leaves v2 ideas) and §13 edits and wait for my OK.**
- `js/cardio.js` (pure; pass in today's local date, the exercise lookup and the units):
  - this week and the last 8 weeks, Sunday-first like the calendar: total cardio time and session count across all activities. Distance is never added across activities.
  - a card per cardio exercise, most recent first: this week's distance (or time when it has no distances), 8 weekly bars, and the latest pace or speed with its date
  - an exercise's detail: per-session points (pace or speed from that session's total time and distance), weekly distance, and bests (longest distance, longest time, fastest pace or speed with its distance and date)
- Only done sets in finished sessions count, by local start date. A session's sets of one exercise add up. Distances convert between mi and km for display.

**Done when:** tests cover no cardio, one session, two activities in one week, a mixed lift-and-run session, the Sunday boundary, local midnight, New Year, mixed mi and km, sets with no distance, skipped entries, unknown and hidden exercises, and ties for the bests.

### [x] 11.8 Cardio on Stats (design)

- **Propose the DESIGN §7.15, §7.16, §7.18 and §8 Stats edits and wait for my OK.** The pace chart's axis puts faster at the top. There's no up/down change on cardio cards.
- Stats: **Muscles | Lifts | Cardio**. Cardio is always there, with the empty state "No cardio yet" / "Log a cardio session to see it here."
- `js/ui/cardio.js`: the This week card, a card per exercise, and the detail at `#/progress/<id>` for cardio exercises (the pace or speed line, weekly distance bars, bests). Reuse the lift card layout, bars and chart.

**Done when:** a run and a ride match a hand count; three segments fit at 360px; the cards and chart fit at 360px and 390px in light and dark; the chart has a screen-reader summary; weighted exercise links still work.

### [x] 11.9 Edit a session's date and duration (optional, design)

- **Propose the SPEC §3 History and DESIGN §8 History edits and wait for my OK.**
- History detail: Date and Duration fields. A new date keeps the clock time, and no future dates are allowed. Duration sets `finishedAt`.
- `js/store.js`: a date in another month moves the session: `null` in the old month doc, the session in the new one, and `logMonths` updated both ways.

**Done when:** tests cover the move's pure parts; moving a session to another month updates both docs, `logMonths`, the calendar and the rotation, also after a reload.

---

## Phase 12 — Tweaks

From the 2026-12-04 ideas list. The SPEC and DESIGN text is already agreed and tagged `[12]` / (phase 12). Until a step is done, the app keeps its current behaviour. Steps still make their own code, CLAUDE.md and test changes.

### [x] 12.1 Set types read as their type (design)

A drop set or myo-reps read as a Normal set with extras under it. It should read as its type (SPEC §3 Session, §4 Stages; DESIGN §7.3, §7.13, §7.14 `[12]`). Only the display changes: data, counting, logging and rest stay as they are.

- `js/set-types.js`: `stagesText(set, kind, units)` replaces `partsText`. It returns:
  - every stage, the main set first (`95 × 5 · 75 × 8 · 60 × 8`, `BW × 8`, `+20 × 8`, `95 × 12 · 5 · 4 · 3`), with `—` for a blank value
  - the main stage on its own, so the UI can show a miss (`4/5`) or AMRAP (`5+`) on it
  - the spoken line ("Drop set: 95 pounds, 5 reps; then 75 pounds, 8 reps; …")
  - null for a Normal set
- `js/ui/session-cards.js`, `setRow`: for a typed set, the type line takes the place of the value cells (effort keeps its column), and the stage list takes the place of the D/M badge and the parts line. Both open the Value sheet. The list follows the row's state. The box label adds the type and the stage count. Collapsed chips don't change.
- `js/ui/session.js`: the dock's context label names the type ("Overhead press · Drop set 4 of 4"); the Value sheet's title does too ("Drop set 4 · Overhead press").
- `style.css`: the typed row's grid; remove `.set-row__type`.

**Done when:**

- set-types tests cover:
  - drop sets: weighted, bodyweight with and without added weight, a blank weight, and a part in the other unit
  - myo-reps
  - Normal (null)
  - 8 parts
  - the spoken line
- Add set, then the dock's ⋯ → Set type → Drop set, shows "Drop set" and its stages, with no Normal values beside the box. The header's set count doesn't change.
- one tick logs every stage, and the whole row shows as done
- a missed main set shows `4/5` on the first stage only; an AMRAP main set shows `5+` until logged
- upcoming, current, done, missed and skipped typed rows are clear in greyscale and to a screen reader
- 8 parts and `102.5` wrap between stages at 360px, and session targets still meet `--tap-min`
- History shows and edits the same rows at the calm minimum
- light and dark

### [x] 12.2 Train: start buttons with icons (design)

- `js/ui/today.js`: Empty workout gets `plus`, Log cardio gets `activity` (both already in `icons.js`).
- `style.css`, `.today-start`: a wrapping flex row. Each button is `flex: 1 1 0` and never narrower than its content (`min-width: max-content`), so they sit side by side when both fit and stack full width when they don't. There's no width breakpoint, so text size and zoom stack them too. Side padding stays `--space-3`.

**Done when:**

- no label truncates at any width from 320px to desktop, or at 200% zoom and with large system text
- the buttons are side by side wherever both fit, and stacked (Empty workout first) everywhere else
- they still come right after the banner while a session is in progress
- each target is at least `--tap-min-calm`
- light and dark

### [x] 12.3 Whole sets on the muscle map

- `js/muscles.js` (SPEC §8 Whole sets):
  - `STEP` becomes 1: weekly and planned counts round to the nearest whole set (a tie rounds up), and anything trained is at least 1
  - `muscleVolume` rounds the summary's counts the same way before working out levels
  - `ZONES` become Maintain 1–5, Grow 6–11, Focus 12+
  - `levelRanges` steps by 1 (12 → `0`, `1–4`, `5–8`, `9–12`)
  - update the header comment about half sets
- Secondary muscles still count 0.5 before rounding.
- The legend, bars and strip read these results. Check that no view formats halves itself.

**Done when:**

- the updated muscles tests pass and cover:
  - rounding: 0.5 → 1, 1.5 → 2, 5.5 → 6 (Grow), 11.5 → 12 (Focus)
  - edges: 5 (Maintain), 20 (not over), 20.5 → 21 (over)
  - a summary with one secondary set
  - relative legends for a top count of 1, 2 and 12, and the zone legend
- no `.5` shows on Stats → Muscles (all three ranges), in the session summary, or in the planning strip and its sheet
- a week matches a hand count at 360px, in light and dark

### [x] 12.4 Planned week on Train (design)

- `js/muscles.js`: `activePlannedWeeklySets(routines, exerciseOf)` (pure), in `plannedWeeklySets`' shape. For each active routine with workouts, it takes one rotation's strength sets × its workouts per week ÷ its number of workouts. It adds those up over a common denominator, so a tie is exact, then rounds once as in 12.3. Inactive routines and cardio add nothing.
- `js/ui/today.js`: after the last routine row, `planStrip(zoneVolume(…))` from `js/ui/muscles.js`. There's no strip with no active routines or no planned strength sets. It needs the library (`builtInNow`), and app.js already re-renders when that lands.

**Done when:**

- tests cover:
  - one routine, which equals `plannedWeeklySets`
  - two routines adding up, and a tie that only appears in the sum
  - an inactive routine, a cardio-only routine, a routine with no workouts
  - `perWeek` set and following
- the strip opens the zone sheet, and turning a routine off in Plan updates it
- without `data/body.js`, the strip still shows its counts and opens the sheet
- it fits at 360px and 390px, in light and dark

### [x] 12.5 History in pages (design)

- `js/history.js` (pure): `historyPage(months, limit)` → `{ months: [{ month, total, sessions }], more }`. It returns the newest `limit` sessions in their months, and each month keeps its full count as `total`.
- `js/ui/history.js`:
  - `HISTORY_PAGE = 20`
  - after the last month, while `more` is true, a centred Quiet "Show older" shows 20 more
  - an `IntersectionObserver` with a one-screen `rootMargin` does the same as soon as the button comes near
  - how many are shown lives in module state until a reload
  - the calendar doesn't change
- Every kept month still loads at startup (SPEC §9); only the list is paged.

**Done when:**

- tests cover a limit inside a month, on a month boundary, at and above the total, and no sessions
- with 60 seeded sessions, History first draws 20 rows, and scrolling to the end loads the next 20 without a tap
- "Show older" works by tap and keyboard and goes away when everything shows
- a month split between pages has one label with its full count
- Back from a session in the second page comes back to it
- deleting a session still updates the list
- 360px, in light and dark

### [x] 12.6 Exercise info: library build

- `scripts/build-library.mjs` (SPEC §9 Mechanics and instructions):
  - `mechanic` (`compound` / `isolation`) and `force` (`push` / `pull` / `static`) into `data/library.json`, when the source has a known value
  - a new generated `data/instructions.json`, `{ [id]: [steps] }`, with trimmed steps and empty ones dropped
  - a pick's `"instructions": null` drops its steps
  - an extra entry may give `mechanic` and `force`
- **Show me the first step of every pick whose name or kind was overridden** (Outdoor Run's starts "Running or hiking on trails…"), and wait for my OK on which to drop. Then set those to `null` in the picks file.
- `data/LICENSES.md`: the instructions come from the same pinned source.
- CLAUDE.md: add `data/instructions.json` to Files and to the rule about generated files.

**Done when:**

- the script runs clean
- tests cover mechanic and force (known, missing, unknown), the instructions file's shape, a dropped pick and the extras
- `library.json` only gains the two short fields
- the app still loads, and nothing loads `instructions.json` yet

### [x] 12.7 Exercise info in Exercise settings (design)

- `js/library.js` (pure): `exerciseDetails(exercise)` → `{ primary, secondary, facts }`:
  - muscle names, alphabetical, with a muscle listed as both counted as primary
  - `facts` is equipment, mechanic, force, in that order, whichever it has
- `js/ui/library-sheet.js`: `loadInstructions()` beside `builtInNow`. It fetches `data/instructions.json` once, the first time Exercise settings opens. It never rejects, and a failed fetch isn't cached.
- `js/ui/muscles.js`: export an exercise figure built on `figureView`, with primary at level 3 and secondary at level 1.
- `js/ui/workout.js`, `slotSheet`: the muscles card first and How to last (DESIGN §8 Plan `[12]`).
- `js/ui/icons.js`: copy `chevron-up` from Lucide.

**Done when:**

- tests cover a library exercise, a custom exercise, no secondary muscles, a muscle listed as both, and no facts
- 3 exercises' sheets match `library.json` and `instructions.json`
- How to opens and closes by tap and keyboard, with `aria-expanded`
- with `instructions.json` blocked there's no How to; with `data/body.js` blocked the card is text only; Save stays pinned either way
- 360px and 390px, in light and dark

### [x] 12.8 Last workout on Train (design)

From the 2026-12-05 decision (SPEC §3 Train and §8, DESIGN §7.17 and §8 Train).

- `js/muscles.js` (pure): `lastWorkout(sessions, exerciseOf)` → `{ session, sets, forces }` or null. It takes the finished session that started last with a done strength set, so cardio-only sessions are passed over. `sets` is that session's `sessionSets` without cardio. `forces` counts its strength exercises with a done set by push, pull and static, in that order, leaving out zeros.
- `js/ui/muscles.js`: `lastWorkoutCard(last, { name, day })` built on the planning strip's card. It shows the figure at relative levels, the name and day, the push/pull line and the 3 most-worked muscles, and it opens the summary's map in a sheet. Export `lastWorkoutLabel` for its `aria-label`.
- `js/ui/today.js`: order is banner, last workout, routine rows, then Empty workout and Log cardio. The planned-week strip comes off Train. `activePlannedWeeklySets` and its tests stay.
- `style.css`: the card's text column.

**Done when:**

- tests cover:
  - the newest session whatever the order, with cardio-only, skipped-only and unfinished sessions passed over
  - cardio in a mixed session adding no sets and no force
  - force counts in order with zeros left out, and custom exercises not counted
  - an unknown exercise still counting as strength
  - no sessions
  - the label with and without forces and muscles
- a run logged today leaves yesterday's lifting on the card, and the card opens its sheet
- no card until a strength session is finished
- 360px and 390px, in light and dark

---

## Phase 13 — Premium polish

From the 2026-12-05 design decision: a sleeker, more premium look, from reference shots of other apps. Decided: values use Geist with tabular figures instead of Geist Mono; the 8 accents stay, but Primary buttons go white (Strong); round icon buttons, the tab bar, sheet tops and the rest pill get a faint top-lit glass edge, and floating layers get one soft shadow (cards stay flat). Each step changes DESIGN.md and tokens.css where it says to. SPEC is unchanged: no features, fields or screens change.

### [x] 13.1 Foundations: tokens, type and the rules (design)

- `DESIGN.md`: rule 7 (flat, with a short list of exceptions), rule 8 and §3.3 (Primary is white), rule 10, §4.1 and §4.3 (Geist tabular numbers), §4.2 and §4.4 (labels in sentence case), §6 (radii).
- `tokens.css`:
  - dark: near-black `--bg`, neutral opaque surface steps, translucent-white lines, white `--text`, and neutral `--text-2`/`--text-3`
  - light: cool neutral page and greys
  - `--ok`/`--warn` nearer iOS green and yellow
  - new `--edge-hi`, `--edge-lo`, `--glass-fill` and `--shadow-float`
  - `--font-num` → Geist, number tracking near 0, a bolder screen title, and radii (card 24, sheet 32, row 16, input 14)
- `style.css` base: `.num`, `.label` and the set-table header lose mono, uppercase and tracking.
- `index.html`: drop Geist Mono from the font link.
- `test/tokens.test.mjs`: text contrast ≥ 4.5 : 1 on `--bg`, `--surface` and `--raised`, in light and dark.

**Done when:** tests pass; every screen at 360px and 390px, in light and dark, shows no mono, no uppercase labels and no overflow with `102.5`.

### [x] 13.2 Controls: buttons, icon buttons, chips, inputs (design)

- Primary uses `--strong`.
- Round icon buttons get `--glass-fill` and the glass edge.
- Secondary and quiet pills get `--raised` fills.
- Chips, segments and tags become pills.
- Inputs get a `--raised` fill with the border only on focus.
- `_kit.html` shows them all.

**Done when:** the kit and every screen look right at 360px, in light and dark, with tap targets unchanged, and the glass edge is checked in WebKit.

### [x] 13.3 The frame: headers, sections, cards, lists, tab bar, sheets (design)

- Sentence-case section labels.
- Cards at the new radius.
- Grouped list rows with bare icons and inset dividers.
- The tab bar gets an active capsule instead of the dot, plus the glass edge and shadow.
- Sheets get the glass top, the shadow and a larger title.
- Empty states get a solid fill instead of dashes.

**Done when:** every tab screen and sheet looks right at 360px and 390px, in light and dark, and the blur and edge are checked in WebKit.

### [x] 13.3b Train: Empty workout and Log cardio behind a ＋ (design)

From the 2026-12-06 decision (SPEC §3 Train and the decision log; DESIGN §5.5, §7.1 and §8 Train). As full-width buttons they either pushed the plan below the fold or needed a scroll.

- `js/ui/today.js`: the header's action holds a filled ＋ icon button and Settings. The ＋ opens an action sheet "Start or log" with Empty workout and Log cardio. The page's button pair and its sizer go.
- `style.css`: `.screen-head__actions`; remove `.today-start`.

**Done when:**

- ＋ → Empty workout starts a session (and confirms first when one is running)
- ＋ → Log cardio opens its sheet and saves
- focus returns to the ＋ on cancel
- the plan starts higher on the page
- the header fits at 360px and 390px, in light and dark

### [x] 13.4 Session: exercise card, set rows and dock (design)

- Exercise names in sentence case, with glass ⋯ buttons.
- Set numbers in circles.
- Upcoming values in pills (no dashes).
- Done and missed rows tinted whole, with a filled glyph circle.
- Units in cells if `102.5 lb` fits at 360px; otherwise sentence-case headers.
- The dock's Log is the white pill, and rest becomes a floating pill.

**Done when:**

- every row state is clear in greyscale and to a screen reader
- targets meet `--tap-min`
- there's no overflow at 360px with `102.5` and long names
- light and dark both work

### [x] 13.5 Screen pass: Train, Plan, History, Stats, Settings (design)

- Fix what 13.1–13.3 left on each screen.
- Stats' chart gets open-circle points and a `--raised` tooltip card.
- DESIGN §7–8 updated wherever a component's look changed.

**Done when:** every screen and sheet looks right at 360px and 390px, in light and dark, with one non-lime accent.

---

## Phase 14 — Chart range

From the 2026-12-06 decision (SPEC §3 Stats and the decision log). DESIGN §8 Stats had asked for a 3M / 1Y / All control since phase 2, but SPEC never listed it, so step 2.5 left it out.

### [x] 14.1 Range on a lift's e1RM curve (design)

- `js/progress.js`: a pure function that keeps the chart points inside a range (`3m`, `1y`, `all`) for a given `now`, by local start date. 3M starts on the same day 3 months back (clamped to the month's last day, so May 31 → Feb 28); 1Y the same day a year back.
- `js/ui/progress.js`: a segmented 3M / 1Y / All control above the chart card on the lift detail. It opens on All, and the choice lasts until reload and is shared by every lift. The curve, its scale, its dates and its `aria-label` follow the range. The e1RM hero, source line, rep-max table and calculator don't change.
- A range with no sessions keeps the card's height and shows one line in its place, "No sessions in the last 3 months" / "… 12 months".
- The cardio detail is unchanged.
- `DESIGN.md` §8 Stats: tag the 3M / 1Y / All line `[14]` and add the control's label (screen-reader only, like "Show"), its spacing and the empty line.
- `test/progress.test.mjs`: each range's edges (a session on the first day in, and the day before out), the month-end clamp, and an empty range.

**Done when:**

- tests pass
- switching ranges redraws the curve with the right first date and scale at 360px and 390px, in light and dark
- an empty range shows its line and can be switched out of
- the choice survives going back to Stats and into another lift, and resets on reload

### [x] 14.2 Range on the cardio curve (design)

From the second 2026-12-06 decision (SPEC §3 Stats, Cardio).

- `js/ui/chart.js`: the range control, its options and the chosen range move here from `js/ui/progress.js` as `rangedChart()`, so the lift and cardio details share one control and one choice.
- `js/ui/cardio.js`: the pace or speed chart goes through `rangedChart()`. The hero, source line, distance bars and bests don't follow the range.
- `DESIGN.md` §8 Stats: the cardio detail's chart line tagged `[14]`; the lift line says the choice is shared.

**Done when:**

- tests pass
- on a run, each range redraws the pace curve with the right first date and scale, and a range with no runs shows its line
- a range chosen on a lift is still chosen on a run, and the other way round, until reload
- 360px and 390px, light and dark

---

## Phase 15 — A week of use

From the 2026-12-10 notes after a week of logging real workouts (SPEC §2, §3, §9, §11 and the decision log; DESIGN `[15]`). The SPEC and DESIGN text is written and tagged (phase 15) / `[15]`. Until a step is done, the app keeps its current behaviour. Steps run from smallest to largest. The one exception is 15.11, which needs 15.10's Solo workouts as its default home.

Two notes turned out not to be missing features:

- **Supersets** were built in 1.10, but only in Plan: workout editor → an exercise's ⋯ → Superset with next. A session's ⋯ only has Remove, which is why an empty workout can't make one (15.5).
- **Apply to later sets** has only ever carried weight (`editSetValues`). Changing reps never carried, which reads as "doesn't always work" (15.6).

### [x] 15.1 Train: the date under the title (design)

- `js/ui/components.js`, `screenHeader`: a `sub` option renders a line under the title (`screen-head__sub`). `kicker` is unchanged for pushed screens.
- `js/ui/today.js`, `trainHeader`: the date moves from `kicker` to `sub`.
- `style.css`: `.screen-head__sub` (`--fs-body-sm`, `--text-3`, `--space-1` above). The actions stay centred on the title row.

**Done when:**

- "Train", "History", "Stats" and "Plan" sit at the same height when switching tabs at 360px and 390px
- the ＋ and Settings line up with the title, not the title and date together
- pushed screens' kickers (workout editor, History detail) don't change
- light and dark

### [x] 15.2 Plan: routine order (design)

- `js/plan.js`: `moveRoutine(routines, routineId, delta)` with `moveItem`. `canMove` already covers the ends.
- `js/ui/plan.js`, `routineMenu`: Move up and Move down before Delete routine, disabled at the ends. Focus returns to the ⋯.
- Train already follows `config.routines` order. Check that it does after a move.

**Done when:**

- tests cover a move up, a move down, both ends and an unknown id
- moving a routine reorders Plan's list and Train's rows, and survives a reload
- the ends' items are disabled but focusable
- 360px, light and dark

### [x] 15.3 Sheets above the keyboard (design)

- `js/ui/library-sheet.js`: `initialFocus` goes to the close button, not `search`. The keyboard appears only when search is tapped.
- `js/ui/components.js`, `openSheet`: while open, listen to `visualViewport` `resize` and `scroll`. Set `--kb-inset` on the dialog to the keyboard's height (`innerHeight - visualViewport.height - visualViewport.offsetTop`, never below 0). Remove the listener on close. Feature-detect.
- `style.css`, `.sheet`: `bottom: var(--kb-inset, 0px)` and `max-height: calc(var(--sheet-max-h) - var(--kb-inset, 0px))`. Comment that `--kb-inset` is a runtime measurement, not a design token (CLAUDE.md: no hard-coded values).
- Check every sheet's `initialFocus` against DESIGN §7.10 `[15]`: name sheets keep focusing their field, and no other sheet focuses a text field.

**Done when:**

- on my iPhone, session → Add exercise opens with the filters and first results visible and no keyboard
- tapping search shows the keyboard with search, the filter rows and at least two results above it
- the Value sheet with a typed weight keeps its field and Save above the keyboard
- closing the sheet with the keyboard up leaves no gap at the bottom of the screen
- desktop Chrome is unchanged; light and dark

### [x] 15.4 Save and log (design)

- `js/ui/value-sheet.js`: an `onLog` option. When it's given (session, set not logged), the footer is Secondary "Save" and Primary "Save and log" (`check`). The result says which was tapped (`{ …, log: true }`).
- `js/ui/session.js`, `editValues`: pass `onLog` for upcoming, current and skipped sets. On `log`, apply the edits and then run the same path as the dock's Log in one `update`: `logSet` (which clears `skipped`), the rest timer, the live-region line and the ring moving on. Effort is the sheet's choice if it has one, otherwise what the dock would use.
- The dock's "Enter weight" (blank weight) opens the same sheet, so it gets Save and log too.
- History's Value sheet doesn't pass `onLog`.

**Done when:**

- the current set: change reps to 4 → Save and log logs it as `4/5` (missed) and the rest starts
- an upcoming set out of order: Save keeps it unlogged; Save and log logs it and the current ring doesn't jump back
- a skipped set: Save and log unskips and logs it
- a blank-weight first set: type the weight → Save and log logs it
- a drop set logs every stage; a timed set logs the typed time
- a logged set and History show only Save
- session targets meet `--tap-min`, and the footer fits at 360px; light and dark

### [x] 15.5 Session: order and supersets (design)

- `js/session.js` (pure): `moveEntry`, `canMoveEntry`, `supersetEntryWithNext`, `canSupersetEntryWithNext` and `ungroupEntry`. Move the generic block helpers (`moveSlotIn`, `supersetWithNextIn`, `ungroupIn`) somewhere both `plan.js` and `session.js` can import them, since they already work on any list of `{ id, group }`. Don't copy them. New group ids come from `ids.group()`.
- `js/ui/session.js`, the exercise ⋯: Move up, Move down, Superset with next or Ungroup, then Remove from this session (DESIGN §7.12 `[15]`). On a superset card, each block's label row gets its own ⋯.
- Round order, the current set, "Round 2 of 3", A1/A2 letters and rest after the round all come from `group` already, so nothing else needs changing. Check that they follow.

**Done when:**

- tests cover:
  - moving past a superset as a block, and inside one
  - superset with next for two lone entries, a lone entry and a superset, and two supersets merging
  - ungroup
  - an empty session
  - entries with logged sets: their sets stay logged and `nextSet` follows the new rounds
  - the plan in `config` is never changed
- in an empty workout: add two exercises → Superset with next → the card shows A1/A2 and logging alternates; rest starts only after A2
- ungrouping mid-round carries on from the next set not logged
- a running rest isn't cancelled by a move
- it survives a reload mid-session; the finished session keeps the groups and History shows them
- session targets meet `--tap-min`; 360px, light and dark

### [x] 15.6 Apply weight to later sets

Investigate first, then fix. Each part of what the note describes is something the code does on purpose. That doesn't rule out a real bug.

- **Ask me for the failing case** (the exercise kind, which set, and whether I typed the value or used the buttons) before changing behaviour. Then reproduce it in a test.
- Candidates to check:
  1. reps or time changed: never carried (SPEC 2026-12-10 keeps it that way)
  2. a later set already logged: not changed, by design
  3. a value typed into the stepper, then Save tapped with the keyboard up: does `blur` → `finish(true)` → `onChange` run before the click, or does `input.replaceWith(valueBtn)` move Save so the tap misses?
  4. bodyweight added weight cleared to blank (`null`) not carrying
  5. a set in the other unit
  6. a drop set's main weight carrying while its drops stay as they were
- Fix any real bug, with a test.
- `js/ui/value-sheet.js`: the switch reads "Apply weight to later sets", or "Apply added weight to later sets" on bodyweight (DESIGN §7.3 `[15]`).

**Done when:**

- `editSetValues` tests cover every kind with a weight, a blank added weight, a unit change, a logged later set, a skipped later set, a typed set, and reps not carrying
- the case I reported works on my iPhone, typed and with the buttons
- the label fits at 360px; light and dark

### [x] 15.7 Add cardio to a routine (design)

- `js/plan.js` (pure): `cardioWorkout(ids, { exercise, seconds, names })`: a workout named after the activity (`copyName` when the name is taken), holding one cardio slot with `sets: 1` and `seconds`. `slotFor` and `SLOT_DEFAULTS.cardio` give the rest.
- `js/ui/plan.js`, routine editor: Quiet "Add workout" and "Add cardio" side by side, stacking when they don't fit (the `[12]` Train pair's CSS). In the empty state, Add cardio sits under the card.
- An "Add cardio" sheet: activity chips (reuse the Log cardio sheet's chip row and `cardioActivities`), the minutes stepper from Exercise settings, and Primary Add.
- Workout rows: a workout whose only exercise is cardio shows "Run · 30:00" in place of "1 exercise". Reuse Train's cardio sub line formatter (11.4), so both read the same.
- Copy nothing new from Lucide (`activity` is in `icons.js`).

**Done when:**

- tests cover the factory: name, a taken name, the slot's shape and defaults
- Add cardio → Run → 30:00 → Add makes a workout that Train shows as "Run · 30:00" with Log as done in its ⋯
- adding a second exercise to it turns its row back to "2 exercises"
- the next target after Log as done follows the routine's rule
- it survives a reload and export → import
- 360px and 390px, light and dark

### [x] 15.7b Cardio over an hour

Found in 15.7. Exercise settings' Time stepper for cardio goes to 600 min (`SLOT_LIMITS.minutes`), but saving more than 60 min throws: `withSettings` checks every `seconds` against `SLOT_LIMITS.seconds` (5–3600), the timed hold's limits. Add cardio already makes slots up to 600 min, so a 90-minute run can be made but its time can't be changed.

- `js/plan.js`, `withSettings`: a cardio slot's `seconds` is checked as whole minutes within `SLOT_LIMITS.minutes` (60–36000 s), as `cardioWorkout` does. Timed slots keep `SLOT_LIMITS.seconds`. `withSettings` doesn't know the kind today: pass it in (`updateSlot` gets it from the workout editor, which has the exercise), or keep one check that takes both. Pick the smaller change and say which.
- Share the "whole minutes within the limits" check between `withSettings` and `cardioWorkout` rather than writing it twice.
- No change to import (`io.js` only checks that `seconds` is a number) or to SPEC.

**Done when:**

- tests cover:
  - a cardio slot saved at 61, 90 and 600 min
  - 601 min refused
  - a cardio time that isn't whole minutes refused
  - a timed slot still refused above 3600 s
  - every existing `withSettings` and `updateSlot` test unchanged
- on my phone, Exercise settings on a cardio slot → 90 min → Save keeps 90 min, and the row reads "1:30:00"
- the Add time rule still adds 60 s to a 90-minute run's next target

### [x] 15.8 Last workout: more of the session (design)

- `js/history.js` (pure): `setsLine(entry, kind, units)`: the done sets as text and as a spoken line, by DESIGN §7.17 `[15]`. Same weight: `185 × 5, 5, 4`. Changing weight: `185 × 5 · 175 × 6`. `BW × 8`, `+20 × 8`, `0:45, 0:40`, `30:00 · 5 km`, and a `D` / `M` prefix for typed sets.
- `js/progress.js`: reuse `newBests({ before, session, … })` with `before` set to the sessions that started before this one.
- `js/ui/muscles.js`, `openLast`: the hero card (Duration, Sets and Exercises from `sessionStats`), New bests (the summary's list, extracted from `js/ui/session.js` so both use it), Sets per muscle, Exercises, then Secondary "Open in History" → `#/history/<id>`. `lastWorkoutCard` gets the session, sessions and units it now needs from `today.js`.

**Done when:**

- `setsLine` tests cover each kind, a weight change, a unit change, blank values, typed sets and skipped entries
- new-bests tests cover a PR in that session, a tie (not a PR), and an earlier session that beat it
- the sheet matches the session's History detail for duration, sets and exercises
- Open in History lands on that session, and Back goes to History
- a long session scrolls in the sheet; 8 exercises with `102.5` fit at 360px; light and dark; the list makes sense to a screen reader

### [x] 15.9 Train: Start a workout (design)

- `js/routine.js` (pure): `startableWorkouts(routines, sessions)` → groups `[{ routine, workouts: [{ workout, last }] }]`. Solo first (from 15.10; until then there's none), then routines in Plan order, active or not, leaving out routines with no workouts.
- `js/ui/today.js`: the ＋ menu adds Start a workout (`list`, copied from Lucide) between Empty workout and Log cardio, and the ＋'s label becomes "Start or log". The sheet follows DESIGN §8 Train `[15]`. Starting goes through the same function as a card's Start, including the confirmation while a session is in progress.
- An empty state for no workouts (DESIGN §7.18).

**Done when:**

- tests cover the order, an inactive routine, a routine with no workouts, no routines, and each workout's last session
- starting a workout from an inactive routine opens it with that routine's targets, and finishing it moves that routine's rotation (check in Plan → turning it on)
- starting an active routine's workout matches its Start on Train
- the confirmation shows while a session is in progress
- 360px and 390px, light and dark

### [x] 15.10 Solo workouts (design)

- `js/model.js`: `createSoloRoutine(ids)`: `solo: true`, `active: false`, `rule: 'repeat'`, `perWeek: null`, no name shown.
- `js/plan.js` (pure): `soloRoutine(routines)` (or null), and `ensureSolo(routines, ids)`, which returns the routines with one added if there's none. Every routine list read by the UI leaves the solo container out unless it asks for it:
  - Plan's routines list, Train's rows (`todayRows`)
  - `activePlannedWeeklySets`
  - Skip, Make next and `nextOverride`
  - the rule picker and workouts per week
- `js/io.js`: accept a missing `solo`. Otherwise require `true`, at most one per file, `active: false` and no `nextOverride`.
- `js/ui/plan.js`: the Solo workouts section (DESIGN §8 Plan `[15]`): list, ⋯ (Rename, Duplicate, Move up, Move down, Delete), Add workout and Add cardio (15.7). Adding the first one creates the container.
- `js/ui/workout.js`: for a solo workout, the kicker is "Workout · Solo workouts", Back goes to `#/plan`, and there's no planning strip.
- `js/ui/plan.js`: `#/plan/<soloId>` (the routine editor) redirects to `#/plan`.
- 15.9's Start a workout lists Solo workouts first.

**Done when:**

- tests cover:
  - `ensureSolo` (none, one already)
  - the solo container left out of Train rows, planned weekly sets, the routine list and rotation
  - Repeat targets shared between two solo workouts and kept apart from a routine's history for the same exercise
  - import: missing, valid, two solo containers, `active: true`
- a solo workout is made, edited, started from Start a workout, finished, and shows in History and on the Last workout card
- it never appears as a Train row, in Plan's routine list, or in the planned-week strip
- deleting the last solo workout keeps an empty section
- it survives a reload and export → import
- 360px and 390px, light and dark

### [x] 15.11 Save a session as a workout (design)

After 15.10, so Solo workouts is always somewhere to save to.

- `js/plan.js` (pure): `workoutFromSession(session, { ids, exerciseOf, name })`. Each entry with a done set, in session order, becomes a slot through `slotFor`:
  - `sets` = its done count
  - `reps` (weighted and bodyweight) or `seconds` (timed and cardio) from the first done set
  - `startWeight` and `startUnit` from the first done set's weight and unit, when it has one
  - superset groups kept, with new group ids
  - skipped entries and unknown exercises left out
  - no rule, rest, effort target or set type
- `js/ui/`: the Save as workout sheet (DESIGN §8 Plan `[15]`), opened from:
  - the summary, for an empty workout with a done set
  - History detail, for any session with a done set

  Save runs `ensureSolo` when Solo workouts is chosen, adds the workout to the end of the chosen routine's workouts, and turns the button into the disabled "Saved to …".

- Copy `copy-plus` from Lucide.

**Done when:**

- tests cover each kind, a superset, a skipped entry, an unknown exercise, a weight in kg, a typed set saved as Normal, and a session with nothing done (not offered)
- an empty workout of 4 exercises with a superset → Save as workout → Solo workouts → starts again from Start a workout with the same exercises, supersets and start weights ("First time · your start weight")
- saving into a routine adds the workout at its end without changing its rotation
- the session in History is unchanged
- it survives a reload; 360px and 390px, light and dark

---

## Phase 16 — Drag to reorder

Move up / Move down in the routine's ⋯ takes four taps per place and leaves Plan's list, so I can't see where the routine lands. Daily Flow (`tools/daily-flow/app.js`, `enableSortable`) does it better: a grip on each row, the row follows the finger, the other rows make room as it passes their middle, and the order saves once on release. This phase brings that to Plan's routine list. SPEC and DESIGN aren't written for it yet, so the step writes them first.

### [x] 16.1 Plan: drag routines into order (design)

- **SPEC and DESIGN first** (this step may edit them):
  - SPEC §3 Plan, Routine order: routines are dragged into order by a grip on each row in Plan's list. Move up / Move down stay in the routine's ⋯ for screen readers.
  - SPEC §11: "drag-to-reorder (up/down buttons instead)" now covers workouts and exercises only.
  - SPEC §13: a 2026-12-14 entry: Move up / Move down was four taps per place, off the list, and I couldn't see where the routine was going. A grip on Plan's rows, as in Daily Flow.
  - DESIGN §8 Plan (tagged `[16]`): the grip, the lifted row, keyboard use and the announcement (below). Add `grip-vertical` to the icon table.
- `js/plan.js` (pure): `reorderRoutines(routines, orderedIds)`. It puts the Plan routines in `orderedIds`' order and leaves the Solo workouts container where it is. If the ids aren't exactly Plan's routines (one missing, an extra or unknown one, a repeat), it returns the same array. `moveRoutine` stays for the ⋯ items.
- `js/ui/sortable.js`: a reusable helper, `sortable(listEl, { handle, onDrop })`, based on Daily Flow's `enableSortable`, using pointer events so it works with both mouse and touch:
  - Only a press on the handle starts a drag, so swiping elsewhere on a row still scrolls the page, the name still opens the editor and the switch still toggles. The handle has `touch-action: none` and takes pointer capture.
  - While dragging, the row is lifted (`--raised-2`, `--shadow-float`), and the other rows slide out of its way as it crosses their midpoints (`--dur-move`, `--ease-out`). With reduced motion on, they move without animating.
  - Near the top or bottom of the viewport, the page scrolls so a long list can still be reordered.
  - Release calls `onDrop(orderedIds)` once, and only if the order changed. `pointercancel` or Escape puts the rows back and saves nothing.
  - It works by `data-id`, never by index, like Daily Flow.
- `js/ui/plan.js`, `routineRow`: a `grip-vertical` handle at the leading edge, `--icon-sm` in `--text-3`, inside a `--tap-min-calm` hit area, before the name. The list calls `sortable` and saves with `reorderRoutines`. With one routine, no grip shows.
- **Keyboard and screen reader:** the grip is a button labelled "Reorder Upper/Lower". ArrowUp and ArrowDown on it move the routine one place and keep focus on its grip. A polite live region says "Upper/Lower, 2 of 4". The ⋯'s Move up / Move down stay as they are.
- Copy `grip-vertical` from Lucide into `js/ui/icons.js`.
- Write `sortable` so the routine editor's workouts and Solo workouts can use it later. Exercises are harder because of supersets (`blocks.moveIn`), so they're left for a later step.

**Done when:**

- tests cover `reorderRoutines`: a new order, the same order, with and without Solo workouts (which never moves), a missing id, an unknown id, a repeated id and an empty list
- dragging a routine from last to first in one movement reorders Plan's list and Train's rows, saves once, and survives a reload and export → import
- the row stays under the finger in Safari in the home-screen app on my iPhone, and the page doesn't scroll during the drag
- swiping on a row's name scrolls the page; tapping the name opens the editor; the switch still toggles
- a cancelled drag (Escape, or a `pointercancel`) leaves the order unchanged and saves nothing
- ArrowUp / ArrowDown on a grip reorder the list and are announced; the ⋯'s Move up / Move down still work
- with reduced motion on, rows jump into place rather than sliding
- 360px and 390px, light and dark

### [x] 16.2 Plan: drag workouts into order (design)

After 16.1, which builds `sortable` and the grip.

- **SPEC and DESIGN first** (this step may edit them):
  - SPEC §3 Plan: in the routine editor and in Solo workouts, workouts are dragged into order by the same grip. Move up / Move down stay in each workout's ⋯.
  - SPEC §11: "drag-to-reorder" now covers exercises only.
  - SPEC §13: a 2026-12-14 entry: workouts get the routines' grip, so all of Plan's lists reorder the same way.
  - DESIGN §8 Plan (`[16]`): the routine editor's Workouts list and Solo workouts use 16.1's grip, lift, keyboard use and announcement.
- `js/plan.js` (pure): `reorderWorkouts(routines, routineId, orderedIds)` through `updateWorkouts`. If the ids aren't exactly that routine's workouts (one missing, an extra or unknown one, a repeat), or the routine is unknown, it returns the same array. It works for the Solo workouts container too. `moveWorkout` stays for the ⋯ items.
- `js/ui/plan.js`, `workoutRow`: the `grip-vertical` handle at the leading edge, as on routine rows, labelled "Reorder Upper A". The routine editor's Workouts list and the Solo workouts list each call `sortable` and save with `reorderWorkouts`. A list with one workout shows no grip.
- **Rotation:** reordering doesn't change any data the rotation is based on. After a reorder, the next workout is the one after the last finished workout in the new order, as with Move up / Move down today. A chosen next workout (`nextOverride`) stays chosen. Train's row follows the new order.

**Done when:**

- tests cover `reorderWorkouts`: a new order, the same order, the Solo workouts container, an unknown routine, a missing id, an unknown id, a repeated id, and that other routines are unchanged
- tests cover the rotation after a reorder: the next workout follows the new order, and a `nextOverride` is kept
- dragging a workout in a routine reorders the editor's list and that routine's row on Train, saves once, and survives a reload and export → import
- the same works in Solo workouts, and the Start a workout sheet lists them in the new order
- tapping a workout's name opens the workout editor, its ⋯ still opens the menu, and swiping on the row scrolls the page
- ArrowUp / ArrowDown on a grip reorder the list and are announced
- the routine editor's planning strip doesn't change after a reorder
- 360px and 390px, light and dark

---

## Phase 17 — Playful re-skin

From the 2026-12-28 design decision: Split moves to the playful style in `docs/Playful-design-system.md` (version 2). It replaces the uncommitted minimal style and phase 13's look. One screen per session.

For every step in this phase:

- **Also read `docs/Playful-design-system.md`.** Where it and DESIGN.md disagree about the look, it wins. SPEC still decides what exists.
- **Restyle only**, until 17.9. Keep each screen's structure, order, controls, copy and behaviour. Change colour, type, spacing, shape, icons and emoji. Where the app's layout differs from the doc or its reference images, the app's layout wins.
- **Every surface is one of four:** key, selected key, filled key or flat. Only something you press gets the thick edge. If a card holds its own buttons, the card is flat.
- **One black button per screen.** Accent only for now and selected. Green and red only for results, with an icon or a word.
- **Reuse 17.1's pieces** (the Keys block in `style.css`, the tokens). Use tokens only; a missing one goes in `tokens.css`, which these steps may edit.
- **Dark stays provisional:** the doc is light only, so keep the dark theme working with the same rules.
- **Screenshots use sample data with Firebase blocked,** so my synced data is never touched.
- **Every step is done when,** besides its own list: tests pass; the screen looks right at 360px and 390px, in light and dark, and at 390px in all six accents; no sideways scroll; targets are at least 44px; and I've been shown a 390px screenshot.

### [x] 17.1 Tokens, shared pieces and Train (design)

- `tokens.css`: the doc's colours, three-value accents, type, spacing, radii and icon strokes. Component tokens point at them.
- Shared: black button, white key, icon key, tags, cards, section headings, empty state, screen header, tab bar.
- Train: the last workout as one big key, flat workout cards, and a black Start only on the first routine's next workout.
- `js/emoji.js` (pure): each workout's default emoji, worked out from its exercises and never stored.

**Done when:** I've approved the Train screenshot (2026-12-28).

### [x] 17.2 Controls and sheets (design)

Every later screen uses these, so they come first. The doc doesn't cover most of them; build them from the four surfaces.

- **Docs first** (this step may edit them): CLAUDE.md "Which doc wins" and a note at the top of DESIGN.md both say `docs/Playful-design-system.md` decides the look, and DESIGN.md still describes components and behaviour.
- **Controls:**
  - segmented control and chips: white keys, with the chosen one a selected key
  - RIR / RPE picker: 48px keys, 6px apart, the chosen one a selected key
  - stepper: − and + as icon keys, the value at `hero-s`; quick chips as keys
  - switch: accent when on, `track` when off
  - inputs: flat, 2px outline, radius 14, `ink` outline on focus, and the doc's field error
  - list rows and check circles
- **Sheets:** the shell (radius 22 on top, title 20 / 800, no glass edge), then the ⋯ menus, confirm, name, Start a workout, Log cardio, Last workout and Library sheets.
- Remove what this replaces: the hairline ring on steppers and sheets, and its `--edge-hi`, `--edge-lo`, `--edge-w` and `--glass-fill` tokens.
- `_kit.html` shows every control and state.

**Done when:** the kit and every sheet listed look right; each sheet has at most one black button; focus, Escape, a tap on the scrim and the on-screen keyboard still work.

### [x] 17.3 Session (design)

Paste the Session reference image with this step.

- **Header:** minimize and Finish as keys, the name at 13, the timer at 24, 10px progress pills (done green, current accent) beside the written count.
- **Done card:** flat, because its expand button is its own control and stays one. `fill` tile with a green check, weight 20 / 800, `fill` rep chips.
- **Current card:** flat, 2px `ink` outline, accent tile, `hero-s` weight, why line with its gain in dark green and its drop in dark red.
- **Next card:** flat, 2px outline, gray tile.
- **Set rows:** done has green at 10%; missed has red at 10%, a red circle with an x, and still says "4/5"; current is a selected key, 58 high; upcoming is gray. Skipped, drop and myo sets and supersets follow the same rows.
- **Action bar:** context line, effort keys, the black Log button and a 56px ⋯ key. Then the rest and hold states: a running countdown is accent, and reaching the target is green with its check.
- **Value sheet**, session time sheets, and the **Workout done** summary: stats on `fill` panels, New bests, muscle map.

**Done when:** each kind (weighted, bodyweight, timed, cardio), a superset, a drop set, a miss and a skipped set look right; values line up in every row; `102.5` and `1:12:30` fit at 360px; Log is the only black button while logging.

### [x] 17.4 History (design)

- The training calendar becomes a flat `fill` panel. Strength, cardio and today stay told apart by shape, not only colour.
- Session rows become keys, 8px apart, with the month headings as sections.
- Session detail: the Date / Duration / Sets list, and the exercise cards in 17.3's logged state. Delete session is a white key with a dark red label.
- The empty state, with the doc's voice left out: copy doesn't change.

**Done when:** the list, paging and a session's detail look right with several months of sessions; Back returns to the same row.

### [x] 17.5 Stats (design)

- The muscle map, its bars and Untrained go on flat `fill` panels, shaded by the accent at 22%, 55% and 100%. The strokes between muscles match the panel.
- Lift and cardio cards become keys, since the whole card is the link. Numbers at 800.
- Exercise detail: the e1RM hero, the line chart and weekly bars, the rep-max table and the calculator on `fill` panels. Charts use `ink` on `track`, with the accent only for the latest or chosen point. PR keeps its word.

**Done when:** Muscles, Lifts and Cardio, a lift's detail and a cardio detail look right; scrubbing the chart still works; labels read at 4.5 : 1 on the panel.

### [x] 17.6 Plan (design)

- Routine, solo workout and exercise rows become keys, radius 16, with the grip in `mute` and a bare ⋯. The switch keeps its own target.
- The planning strip becomes a big key with the accent muscle map.
- The routine editor, the workout editor (A1/A2 badges, a superset's rows together in one flat card) and their sheets: Exercise settings, rule picker and Save as workout.
- Add workout and Add cardio stay text buttons or white keys as they are now; at most one black button per screen.

**Done when:** all three levels of Plan look right; dragging by the grip, the arrow keys and the ⋯'s Move up / Move down still work, and the lifted row reads as lifted without a blurred shadow.

### [x] 17.7 Settings and the six accents (design)

This step changes stored values, so it's the one exception to restyle only before 17.9.

- **SPEC first** (this step may edit it):
  - §3 Settings, Accent: 6 swatches: Blue, Violet, Pink, Ocean, Orange, Black. Default Blue.
  - §13: a dated entry: the 8 accents become the design system's 6, and there are no "Paid" locks, because this is my personal app. Those are for the full release version.
- `js/model.js`: `ACCENTS` becomes `['blue', 'violet', 'pink', 'ocean', 'orange', 'black']`.
- A pure function converts the old names: Aqua → Ocean, White → Black, Lime and Sand → Blue. It runs when saved settings load, and on an imported file **before** it's checked, so old backups still import. Any other unknown name is still refused on import.
- `tokens.css`: remove the lime, sand, aqua and white blocks and the `--swatch-*` tokens they need.
- **Accent picker:** one row of six 44px circles, each in its own accent with its dark edge and its name under it. The chosen one has a white check and a ring. No locks.
- The rest of Settings: flat cards, the sync row, Export and Import as white keys, Delete history as a white key with a dark red label.

**Done when:**

- tests cover each old name on load and on import, a new name left alone, and an unknown name refused
- picking an accent recolours the app at once and survives a reload and export → import
- arrow keys still move through the picker, and each colour is read by name

### [x] 17.8 Checklist and clean-up (design)

- Go through "Checklist for converting an app" in the doc, item by item, over the whole app, and report each one. "Let the user change workout emoji" waits for 17.9.
- Search for leftovers of the glass, premium and minimal styles: unused tokens and classes, "minimal" comments, colours outside `tokens.css`. Remove them.
- Check at 200% text size, with reduced motion, and in WebKit.
- DESIGN.md: bring its colour, type, shape and component sections in line with the app, or point them at the doc (this step may edit it).
- List what I still have to check on my iPhone.

**Done when:** every checklist item passes or is listed with a reason; Train still matches its approved screenshot.

### [x] 17.9 Change a workout's emoji

A new feature, not part of the restyle.

- **SPEC first** (this step may edit it):
  - §3 Train: tapping a workout's emoji changes it.
  - §9 Routine: a workout gets `emoji?`, one emoji. Missing means the default from `js/emoji.js`, which is never stored. It's optional, so `schema` stays 1.
  - §10 and §13: phase 17's line and a dated entry.
- **Ask me first how it's picked.** The doc says a tap opens the phone's emoji keyboard, but a web page can't open that keyboard directly, only the normal one. Suggested: a small sheet with one field that saves as soon as an emoji is typed, and a "Use default" button.
- Pure functions, with tests: read one emoji out of typed text (skin tones, flags and joined emoji count as one; letters and digits are refused), and set or clear a workout's emoji by id.
- `js/io.js`: an imported workout's `emoji` can be missing, else must be exactly one emoji.
- Train: the tile becomes a real button with the 4px edge, labelled "Change emoji for Upper A".
- Duplicating a workout or its routine keeps its emoji. Renaming never changes a chosen one.

**Done when:**

- tests cover the rules above, and an old export without `emoji` still imports
- a chosen emoji shows on Train, saves once, and survives a reload and export → import
- Use default brings the worked-out emoji back
- it works in the home-screen app on my iPhone; 360px and 390px, light and dark

---

## Phase 18 — Fixes from use

From my 2026-12-29 notes. Look only: no behaviour, copy or stored data changes, so SPEC stays as it is. Phase 17's rules for every step still apply (the four surfaces, tokens only, the screen checks).

### [x] 18.1 Sheets: space under the header (design)

Scrolled content is cut off right against the × key's bottom edge (seen in the "Full Body A" sheet from Train).

- `style.css`: `.sheet__head` gets `--space-3` of padding below it. The header sits outside the scroll area, so the gap stays clear while the content scrolls.
- One fix for every sheet, not one per sheet. Where a sheet already adds its own space at the top of its content (confirmations, action sheets, the Library's sticky search), take it off there if the two together look too loose.
- DESIGN §7.10 gets the gap (this step may edit it).

**Done when:** in every kind of sheet (planned week, Library, Exercise settings, value, action, confirm, name), scrolled content never touches the × or Back key; short sheets don't look loose at the top; a title that wraps, and 200% text, keep the gap; the Library still works above the keyboard.

### [x] 18.2 Plan: Add workout and Add cardio as keys (design)

They're text buttons, left-aligned in their halves, so the pair looks off-centre. It's the same in both places: under Solo workouts on Plan, and under Workouts on a routine's page. They become white keys like Add exercise, with the icon and label centred.

- `js/ui/plan.js`: `addPair` (which draws the pair on both pages) and the lone Add cardio under a routine's empty state go from `quiet` to `outline`. The lone one is full width, like Add exercise.
- The layout stays: side by side, each half the width, stacking full width with Add workout first when either label wouldn't fit.
- Both stay white keys, so Plan's black-button count doesn't change. Add set, Add round, New and Show older stay text buttons.
- DESIGN §7.1's button table and §8 Plan say Outline for these two (this step may edit it).

**Done when:** the pair looks right on both pages: under Solo workouts (with and without workouts) and on a routine's page; so does the lone Add cardio on an empty routine's page; the pair stacks cleanly when it doesn't fit (360px and 200% text); focus still returns to the button after its sheet closes.

### [x] 18.3 New app icon and favicon (design)

The new mark is a charcoal half-disc over a blue one, each with a thick edge, on white. My files are in `assets/brand/new/`.

- **Move them into place:** `favicon.svg`, `favicon-32.png` and `apple-touch-icon.png` in `tools/split/`; `icon-192.png`, `icon-512.png` and `icon-maskable-512.png` in `assets/icons/`. Then remove `assets/brand/new/`.
- **Remove what they replace:** `favicon.ico`, `icon-maskable-192.png`, and the old masters `app-icon.svg` and `app-icon-maskable.svg`. The `logo-mark` files went too, just after this step (2026-12-29): nothing in the app used them.
- **Paths stay relative.** The head tags and manifest that came with the icons use `/favicon.svg` and `"start_url": "/"`, which would point at the site's root, not `tools/split/`. Keep the current manifest's `./` start and scope, description and orientation, and change only its icons and colours.
- **Manifest colours** become white, the light `--bg`, so Android's launch screen matches the icon.
- **`index.html`:** the favicon links become the SVG and the 32px PNG. The two theme-color tags stay (white in light, black in dark), not the single white one supplied, so dark mode keeps its dark bar.
- `test/home-screen.test.mjs`: the new colours, the icon list and the favicon links.
- DESIGN §2.1's head tags, §11a and the closing note on the app icon describe the new mark (this step may edit it).

**Done when:** tests pass; the favicon reads at 16px on a light and a dark tab bar; no old icon is referenced anywhere; Android's round mask doesn't clip the mark; on my iPhone, the new icon shows after adding Split to the home screen again. **Before removing the old one, check that Settings says synced, and export a backup:** removing it can delete what's stored only on the phone.

---

## Phase 19 — Effort targets: rep range, no weight

From my 2026-12-31 ideas. For some exercises (bicep curls, say) I only care about hitting 15–20 reps at a certain effort. I know roughly where to start, I go heavier when it's too easy, and the weight rarely changes, so tracking it is pointless. Today an effort target has no rep target, and a weighted set can't be logged without a weight.

This adds two options to an exercise on **Effort target**, each off until I choose it, so my heavier RPE lifts don't change:

- **Rep target:** a range to aim for, "15–20 reps at RPE 8". Weighted and bodyweight.
- **Track weight, turned off:** no weight anywhere for that exercise. Weighted only; a bodyweight exercise's added weight is already optional.

Plan gets its switches last (19.3), so neither option can be turned on before the session can show it. Until then, 19.1 and 19.2 are checked with tests and sample data.

**Left out on purpose:** a "Top of range last time · try heavier" why line. It would be the first time logged effort affects what the app suggests. 19.1 adds it to SPEC's v2 ideas.

### [x] 19.1 Rep range and no weight: logic

- **SPEC first** (this step may edit it), tagged (phase 19):
  - §3 Session: no weight column when the exercise doesn't track weight. §3 Plan: the two options in slot settings.
  - §4: a set of an exercise that doesn't track weight can be logged without one. A rep range under Effort target is never hit or missed, like the effort itself.
  - §5 Effort target: the optional rep range, what pre-fills, and the rules below. Add why examples: `Last time 18 reps at RPE 8 · Sep 26`.
  - §9 Slot: `noWeight?: true`. `repMin` / `repMax` are also read under Effort target. Session entry: `noWeight?: true`. Set target: `repMin?`, `repMax?`, only beside `effort`. All optional, so `schema` stays 1.
  - §10 (phase 19's line), §11 v2 ideas (the "try heavier" line) and a dated §13 entry.
- **Rep range:**
  - It counts only when the slot has both `repMin` and `repMax`. Don't use `repRange()`'s fallback to `reps` here: it would turn every existing exercise's start reps into a target.
  - Each set's target holds `effort`, `repMin` and `repMax`, and its `reps` stays null, so nothing starts reading as a miss.
  - Pre-fill: last time's reps; the first time, the bottom of the range.
  - An exercise that was on Double progression may still have its old range. It shows as the rep target, and can be turned off.
- **No weight:**
  - `noWeight` only counts for a weighted exercise under Effort target. Under any other rule it's kept on the slot but ignored, and so is the slot's start weight while weight is off.
  - Start copies it to the entry (as `planned` is), so a later plan change never changes how a logged session reads.
  - Its sets pre-fill with no weight, even when last time had one. `missingValue` doesn't ask for a weight, or for a drop's. Drop set parts start with reps only.
  - The first-time why line doesn't mention a weight.
- **Turning weight back on, or switching to another rule:** last time has no weight, so each set uses the slot's start weight. With none, it's blank and Log asks for it, as today. It never becomes 0. Check `afterEffort` and `workWeight`.
- **An exercise added during a session** has no slot, so it always tracks weight. If last time had none, its weight starts blank.
- `js/plan.js`: `withSettings` takes `noWeight`, and can clear the rep range. `slotFields` and `slotTarget` wait for 19.3.
- `js/io.js`: check the new fields on import. An old export still imports.

**Done when:** tests cover every rule above; weighted and bodyweight; an effort exercise with neither option gives exactly the same targets, pre-fill and why line as before; each option alone and both together; last time with a weight and this time without, and the reverse; a switch to each other weighted rule, with and without a start weight; drop sets and myo-reps without a weight; e1RM and new bests skip sets with no weight, while the muscle map still counts them; and export → import. All older tests still pass.

### [x] 19.2 Session and History (design)

After 19.1. Plan can't turn these on yet, so check with sample data and Firebase blocked.

- **DESIGN first** (this step may edit it), tagged `[19]`: §7.3 Value sheet, §7.12 Exercise card, §7.13 Set rows, §7.14 The dock.
- **Target:** the effort stays the big value ("RPE 8"). With a rep range, the line beside it reads "3 × 15–20" in place of "3 sets".
- **No weight:** decided by the entry's `noWeight`, never by a blank weight.
  - No weight column: the rows are set · reps · effort · ✓, with the columns still lined up. No "—" where the weight was.
  - Log reads "Log 18 reps", and logs in one tap.
  - The Value sheet has no weight stepper and no "Apply weight to later sets".
  - Drop sets show each stage as reps only.
  - Screen readers don't hear "no weight".
- **Everywhere else a logged set shows:** the collapsed Done card, History's session detail and its Value sheet, and Train's Last workout sheet.
- Save as workout still doesn't carry effort targets, so it doesn't carry these options either. An exercise without a weight becomes a slot without a start weight.

**Done when:** I can log "18 reps at RPE 8" in one tap with no weight on screen; a workout mixing one of these, a normal RPE lift, a Linear lift and a superset lines up and reads correctly; drop sets and myo-reps read correctly; it survives a reload and looks the same in History after the slot changes; everything fits at 360px, light and dark, and at 200% text.

### [x] 19.3 Exercise settings and Plan rows (design)

After 19.2. This is the step that makes both options available.

- **DESIGN first** (this step may edit it), tagged `[19]`: §8 Plan, Exercise settings and Rows.
- **Exercise settings,** under Effort target only, after the effort picker:
  - **Rep target** (switch). Off: Start reps, as now. On: the two rep range steppers from Double progression in its place, both starting at the start reps. Turning it off clears the range.
  - **Track weight** (switch, weighted only, on by default). Off hides Start weight, but keeps its value for when it's turned back on.
  - Changing the rule in the sheet shows or hides these straight away, like the other fields. Nothing saves until Save.
- `js/plan.js`: `slotFields` decides which fields show, and `slotTarget` gives the row's text. No rules in the UI files.
- **Plan rows:** `3 × 15–20 · RPE 8` with a rep target, and `3 sets · RPE 8` without one, as now.
- **Rule picker:** Effort target's line says "with no weight or rep target", which is no longer true. Suggested: "Aim for an RPE or RIR. Reps and weight are optional".

**Done when:** I can set a curl to 3 × 15–20 at RPE 8 with no weight, start the workout and log it without seeing a weight; turning Track weight back on brings back the start weight; an existing effort exercise is unchanged until I flip a switch; Double progression's own rep range still works; it survives a reload and export → import; 360px and 390px, light and dark.

---

## Phase 20 — Plan as cards

From my 2026-12-31 ideas. In Plan, routines, workouts and exercises are all the same kind of row, so it's hard to tell which level I'm on. My starting idea:

- **Routines:** taller cards, with a cover photo or colour?
- **Workouts:** a grid, two per row, square-ish cards?
- **Exercises:** rows, as they are now.

Only Plan changes. Train, the Start a workout sheet and the routes stay as they are. So does everything a row can do today: open, Active, ⋯, and reordering by grip, arrow keys and Move up / Move down. Phase 17's rules for every step still apply (the four surfaces, tokens only, the screen checks).

### [x] 20.1 Compare and choose (design)

I'm not sure about the look yet, so this step builds options, not the feature.

- A throwaway page, `_plan-cards.html`, with sample data and the app's real tokens and styles. Show it at 390px, with a light / dark switch, and include long names, an inactive routine, an empty routine, a cardio workout ("Run · 30:00"), and odd numbers of workouts.
- **Routine card covers,** side by side:
  1. **Emoji (suggested):** its workouts' emoji on a gray `fill` cover. It follows the playful doc ("Emoji and photos bring the color"), and needs no new data.
  2. **Colour:** a cover colour I pick. It goes against DESIGN §13 (no tinted backgrounds) and §3.3 (where the accent can appear), so choosing it means writing an exception.
  3. **Photo:** fits the doc, but it's the most work: photos need their own storage, and have to go through sync and export (20.5).
- **Workout cards,** two per row: emoji, name, and "6 exercises" or the cardio line. Show two places for the grip and ⋯. Each needs its own 44px target, and a long name still has to fit at 360px. The emoji is a picture here, not a button: I change it on Train.
- **Ask me to choose** the cover, the workout card layout, and how an inactive routine looks. Then write the choice into SPEC and DESIGN (this step may edit both), tagged (phase 20) / `[20]`:
  - SPEC §3 Plan, §10 and a dated §13 entry; §9 only if the cover stores something.
  - DESIGN §8 Plan: both cards, their sizes, the order things are read in, and when two columns become one.
- If I don't choose Photo, mark 20.5 as dropped.

**Done when:** I've chosen all three, SPEC and DESIGN describe them, and `_plan-cards.html` is removed. The app itself hasn't changed.

### [x] 20.2 Dragging in a grid

Before the workout grid: `js/ui/sortable.js` only moves rows up and down, so its drag wouldn't work with two columns.

- `sortable` also works on a list laid out in columns. It reads the layout from where the items are, so the caller doesn't have to say.
- **Dragging:** the card follows the pointer both ways, kept within the list. It takes the place whose centre is nearest its own, and the other cards slide to their new places, including across rows.
- Working out the place from the cards' positions is a pure function with its own tests. It covers one column, two columns, and a last row with one card.
- **Keyboard:** ArrowLeft / ArrowRight move a card one place in a grid, and ArrowUp / ArrowDown move it one row. In a single column, the arrow keys work as they do now. The announcement stays the same ("Upper A, 2 of 4").
- Unchanged: one save on release, Escape or a cancelled touch puts it back, scrolling near the edges, reduced motion, and only the grip starting a drag.
- Try the grid on `_kit.html`.
- DESIGN §8 Plan: the grid's drag and arrow keys, tagged `[20]` (this step may edit it).

**Done when:** tests pass; dragging works in a two-column sample in any direction, including into and out of a last row with one card; Plan's current lists drag exactly as before, by mouse, touch and keyboard.

### [x] 20.3 Workout cards (design)

After 20.2.

- `js/ui/plan.js`: `workoutsUl` and `workoutRow` draw the chosen card, two per row. This covers both places: a routine's Workouts and Solo workouts.
- It's still a list for screen readers, in the same order, and each card's link, grip and ⋯ stay separate controls.
- The emoji comes from `workoutEmoji` in `js/emoji.js`, as on Train. It's hidden from screen readers.
- Cards in a row are the same height. Two columns become one when a card would get too narrow, such as at 200% text.
- Add workout and Add cardio stay under the grid. One workout on its own stays half width, so it still looks like a workout.

**Done when:** it looks right with 0, 1, 2, 5 and 8 workouts, in a routine and in Solo workouts; open, ⋯, drag, arrow keys and Move up / Move down all work, and focus comes back after a sheet closes; a new emoji on Train shows in Plan; 360px and 390px, light and dark, and 200% text.

### [x] 20.3b Add workout and Add cardio apart from the grid (design)

After 20.3. Side by side at half width, the two buttons line up with the grid's columns, so they look like two more workouts.

- **Stacked, full width, at every width:** Add workout first, then Add cardio, `--space-3` apart. At 360px they already stack this way, and there they don't look like part of the grid. Both stay white keys with the same labels and icons.
- **More room above them:** `--space-5` between the grid and Add workout, so the gap is clearly bigger than the one between cards (`--row-gap-keys`). With no solo workouts yet, they keep today's gap under the heading.
- Both places: a routine's Workouts and Solo workouts. `addPair` in `js/ui/plan.js` already draws both, so this is mostly `.plan-add--pair` in `style.css`. The side-by-side rules go.
- The lone Add cardio under a routine's empty state, and Add exercise in the workout editor, don't change.
- DESIGN §8 Plan: Solo workouts and Add cardio both describe the pair as side by side (this step may edit it), tagged `[20]`.

**Done when:** the buttons don't read as part of the grid with 1, 2 and 5 workouts, in a routine and in Solo workouts; Solo workouts with none yet still looks right; focus still returns to the button after its sheet closes; 360px and 390px, light and dark, and 200% text.

### [x] 20.4 Routine cards (design)

After 20.3, so the two levels can be judged together.

- `js/ui/plan.js`: `routinesUl` and `routineRow` draw the chosen card: full width, taller, with its cover, the name, and "4 workouts · Linear".
- The Active switch and the grip keep their own targets. A tap anywhere else opens the routine.
- An inactive routine looks the way I chose in 20.1, and its switch still says so, so it's never shown by colour alone.
- Exercise rows in the workout editor don't change.
- If I chose Colour, this step also adds its field, import check and picker, as SPEC §9 describes. If I chose Photo, use the emoji cover here; 20.5 adds the photo.

**Done when:** I can tell a routine, a workout and an exercise apart at a glance in screenshots of all three levels; it looks right with one routine, several, an inactive one, an empty one and a long name; open, Active, drag and arrow keys still work; with four routines, Solo workouts is still easy to reach; 360px and 390px, light and dark, and 200% text.

### [x] 20.4b Routine cards without the cover (design)

After seeing 20.4: the emoji cover goes, and the cards stay tall.

- The card's name is bigger, with "4 workouts · Linear" and the switch beside it as before. Under it is a line per workout: its name, and "6 exercises" or the cardio line. With five or more, the first three and "+5 more".
- `cardWorkouts` in `js/plan.js` decides which workouts show, with tests. `coverEmoji` and `--cover-h` go.
- An inactive routine still says "Off"; its workouts' names turn gray. An empty one says "Add the days you train."
- SPEC §3, §10 and §13, and DESIGN §8 Plan and §11 (this step may edit both).

**Done when:** it looks right with one routine, several, an inactive one, an empty one, one with eight workouts and a long name; open, Active, drag and arrow keys still work; 360px and 390px, light and dark, and 200% text.

### [x] 20.5 Cover photo (dropped: I chose the emoji cover in 20.1)

Only if I choose Photo in 20.1.

- **Propose the SPEC §3, §9 and §13 edits and wait for my OK,** mainly on storage:
  - The photo goes in its own doc per routine, never in `split`, because Firestore docs stop at 1 MB. The routine only records that it has one.
  - It's made smaller on the phone before saving. Suggested: 1200px wide, JPEG, 300 KB at most.
  - Decide whether exports include photos, and what import does with them.
- The routine's ⋯ gets Add photo (Change photo and Remove photo once there is one).
- Without a photo, or while it loads, the card shows the emoji cover. If saving fails (storage full, or offline), say so and keep the old cover.
- Deleting the routine, or replacing everything with an import, removes its photo too.

**Done when:** tests cover the size limit, the import check and the clean-up; a large iPhone photo saves the right way up, syncs, and survives a reload; text on or beside the photo stays readable in light and dark; removing it brings the emoji cover back.

### [x] 20.6 Change the emoji in the workout editor (design)

After 20.4. Today a workout's emoji can only be changed on Train. Solo workouts never get a card there, and neither do an inactive routine's workouts, so those can't be changed at all.

- **SPEC and DESIGN first** (this step may edit both), tagged (phase 20) / `[20]`:
  - SPEC §3 Plan: the workout editor can change the workout's emoji, the same way Train does. "The emoji is a picture here: I change it on Train" becomes "on Train or in the workout editor". §10 and a dated §13 entry. No new fields.
  - DESIGN §8 Plan, Workout editor, and §11's line on where emoji appear.
- **Where:** suggested, Train's emoji tile (a button with the 4px edge, labelled "Change emoji for Upper A") to the left of the Name input and level with it, so the emoji and the name are edited together. The Name label stays above its input.
- It opens the same emoji sheet, with the same rules: the first emoji typed saves and closes, letters and digits are refused, and Use default brings the worked-out one back.
- Share Train's code instead of copying it: the sheet (`js/ui/emoji-sheet.js`), `setWorkoutEmoji`, and the tile and its save, which are in `js/ui/today.js` now.
- While the default shows, it follows the exercises: adding or removing them here can change the tile. A chosen one stays.
- The emoji on Plan's workout cards stay pictures. A tap on a card still opens the workout.

**Done when:** I can change the emoji, and go back to the default, for a workout in an active routine, an inactive routine and Solo workouts; the new one shows on the workout's card and Train, saves once, and survives a reload; typing a name and then changing the emoji keeps both; focus returns to the tile after the sheet closes; Train's tile works as before; it works in the home-screen app on my iPhone; a long name, 360px and 390px, light and dark, and 200% text.
