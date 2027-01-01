# Split — SPEC

A bare-bones hybrid workout tracker for one person (me). Plan routines, log lifts, holds and cardio, and let a progression rule set the next session's numbers.

- **Folder:** `tools/split/`
- **Audience:** just me. Synced with `shared/persist.js`. A public version, if it happens, is a separate port later.
- **Design:** the reference screens and component kit (soft, dark-first, Geist + Geist Mono). DESIGN.md and tokens.css come from the design chat.

```html
<title>Split</title>
<meta name="description" content="Hybrid workout tracker">
<meta name="icon" content="folder">  <!-- switch to "dumbbell" once added to ICONS (Lucide) -->
<meta name="tags" content="fitness, health">
```

---

## 1. Principles

1. **Fewest features that do the job.** If a feature isn't in this file, it isn't in the app.
2. **Logging a set you hit takes one tap.** Every set row opens pre-filled with its target.
3. **Numbers are derived, never stored as truth.** Targets, estimated 1RM and muscle volume are computed from the plan and the log. Nothing stores a "current weight". Editing or deleting a past session changes what comes next.
4. **Every target explains itself** in one short line.

---

## 2. Terms

| Term | Meaning |
|---|---|
| **Exercise** | A movement, from the library or made by me. Has a **kind**: `weighted` (weight × reps), `bodyweight` (reps, optional added weight), `timed` (seconds, optional weight), `cardio` (time + distance). |
| **Routine** | A named program, such as "Upper/Lower" or "Run base". Has a default progression rule and an ordered list of workouts. Several can be **active** at once. |
| **Workout** | One planned day in a routine, such as "Upper A". An ordered list of slots. |
| **Slot** | An exercise in a workout with its plan: sets, target, start weight, and optional rule/increment overrides. |
| **Superset** | Two or more adjacent slots grouped together. Logged in rounds: set 1 of each, then set 2 of each, and so on. |
| **Session** | One performed workout: a dated record of what I actually did. Can come from a workout or start empty. |
| **Solo workout** (phase 15) | A workout that isn't in any routine's rotation, such as "Arms" or "Core finisher". Solo workouts live together in one built-in container under the routines in Plan, and I start them when I choose. |

---

## 3. Screens

Navigation is a suggestion; DESIGN.md decides layout. Suggested: a bottom tab bar with **Train · Plan · History · Stats**, Settings from an icon on Train, and the Library opening as a sheet from Plan and from a session. Train and Stats are `#/today` and `#/progress` (renamed in phase 5).

### Train
- Banner for a session in progress: name, elapsed time, **Resume**.
- **Last workout:** the muscles my last strength workout trained, so I can see what to train today (pushed yesterday, so pull today). It shows that session's name and day, how many of its exercises were push, pull or static, and its most-worked muscles on the figure (§8). Tapping it opens every muscle's sets for that session, as in the session summary. Cardio-only sessions are passed over, so a logged run doesn't hide yesterday's lifting. Nothing shows until a strength session is finished.
  - **More of that session (phase 15):** the sheet also shows the session's duration, sets done and exercise count; any new estimated-1RM bests it set (compared with the sessions before it, as the summary does); each exercise with the sets it did; and a link to the session in History, where it can be edited. Everything is worked out from the log; nothing new is stored.
- For each active routine: its name, then its workouts in a row that scrolls sideways, starting with the **next workout** (the one after the last one I finished in that routine, wrapping round, unless I've chosen another since: see Skip below) and continuing in routine order. Each workout shows its exercise count, when I last did it, and **Start**, so any workout is one tap away.
- **Workout emoji (phase 17):** each of those workouts shows an emoji. Until I choose one, Split works it out from the workout's exercises (lifting, legs, a run, a long run). Tapping it opens a small sheet with one field: the first emoji I type saves at once and closes the sheet. **Use default** goes back to the worked-out one. Any single emoji works; letters and digits are refused. Renaming the workout never changes a chosen emoji, and a duplicate keeps it.
- **Skip** on the next workout (when the routine has two or more) makes the one after it next. **Make next** on any other workout makes that one next. The row then continues in routine order after it. The choice lasts until I next finish a session in that routine, and then the usual rotation carries on from that session. Skipping logs nothing and doesn't affect progression. (phase 11)
- **Start empty workout** for ad-hoc days (a quick accessory session). Labelled **Empty workout** from phase 11. It and Log cardio sit behind a ＋ button at the top of Train, beside Settings, which opens a small menu of the two (phase 15: three, with Start a workout).
- **Start a workout** (phase 15), in the ＋ menu, lists every workout I've made: solo workouts first, then each routine's workouts in Plan order, inactive routines included. Starting one is exactly its Start on Train: it counts for its routine's rotation and progression (and asks first if a session is in progress). It's how I start a solo workout, or a workout from a routine that isn't active. There's no "copy that doesn't count": that would need a third kind of history for targets.
- **Log cardio** (phase 11) saves cardio I did away from the app, such as a run timed on a watch, as a finished session without starting one. I enter the activity, the day (today, yesterday or an earlier date, never a future one), the time, and the distance or average speed. It goes straight to History, named after the activity, and never touches the session in progress. It's dated on the chosen day and ends at the current clock time, unless the time is longer than that day had so far: then it starts at that day's midnight. It lasts the time entered.
- **Log as done** (phase 11), in the ⋯ of a workout whose only exercise is cardio, planned as one set, does the same with that activity fixed and its target filled in. It counts as finishing that workout, so the rotation moves on and progression judges it like a session started from the workout. A workout logged for an earlier day doesn't jump ahead of a session finished after it.

### Session (full screen, no tab bar)
- Header: workout name, elapsed time, **Finish**.
- Exercises in order; supersets shown together and labelled A1/A2.
- Each exercise shows its **target** and **why line**, then its set rows.
- Set row columns by kind (effort column only when turned on in Settings or the exercise has an effort target (phase 8); never on cardio):

  | Kind | Columns |
  |---|---|
  | weighted | set · weight · reps · effort · ✓ |
  | bodyweight | set · reps · added weight (optional) · effort · ✓ |
  | timed | set · weight (optional) · seconds · effort · ✓ |
  | cardio | time · distance *or* speed · ✓ |

- **No weight column (phase 19)** for an exercise that doesn't track weight (§5 Effort target): its rows are set · reps · effort · ✓. This goes by how the session started, so changing the plan later doesn't change a logged session.
- ✓ marks the set done with the values shown. Any value can be changed before or after ticking.
- **Save and log (phase 15):** when I edit a set that isn't logged yet, the Value sheet can save the values and log the set in one tap, exactly as Log would with those values (a skipped set is unskipped first). Plain Save is still there, to change a later set without logging it. A logged set, and every set in History, has only Save.
- **Later sets (phase 15):** a new weight can also go to every later set of that exercise that isn't logged yet (on by default, with a switch that names it). Only the weight carries. Reps and time are what I did on this set, and carrying them would pre-fill a miss into the sets I haven't tried yet.
- A set can be marked **skipped** (from its set options, or Skip set in the dock). Logging passes over it, and tapping it again unskips it. A set is done or skipped, never both.
- A set can be **Normal**, a **drop set** or **myo-reps** (phase 9, §4).
- **A typed set shows as its type (phase 12).** Its row names the type ("Drop set", "Myo-reps") and lists every stage, the main set first, with one tick for all of them. Changing a set's type changes that set. It never adds sets, and the set count doesn't change.
- An exercise with an effort target shows its effort column in the target's scale, even with the setting Off (phase 8).
- Add a set, remove a set, add an exercise (library sheet), remove an exercise.
- **Order and supersets (phase 15):** an exercise's options can also move it up or down, superset it with the next exercise, or ungroup its superset, with the same rules as the workout editor. This changes only the session in progress, never the plan. Logging follows the new order and rounds straight away, sets already logged stay logged, and the superset rest rule (§7) applies from the next tick.
- **Finish** → summary: duration, sets done, new estimated-1RM bests (phase 2), the muscle map for this session (phase 4). Then back to Train.
- **Save as workout (phase 15):** an empty workout's summary offers to save it as a new workout (see Plan). The session isn't changed.
- **Discard** asks first, with an in-page confirmation.
- Only one session can be in progress. It is saved on every change and survives a reload or the app being killed.

### History
- Finished sessions grouped by month: date, name, duration, sets done.
- **In pages (phase 12):** the list shows the newest 20 sessions, and more load as I scroll. Only the list is paged. Every kept month still loads at startup (§9), because targets, stats and the calendar need the whole log.
- Tap → session detail with the same set rows. Values can be edited and sets or the whole session deleted (in-page confirmation).
- **Date and duration (phase 11):** the detail can also change a session's day and its length.
  - A new day keeps the session's start time. No future days. With Keep history set, nothing before the oldest kept month, which would be pruned at the next startup.
  - Duration sets when it finished: start plus the duration, above 0 and up to 24 hours.
  - Nothing ends later than now. If it would, it starts earlier so it ends now, but never before that day's midnight (the Log cardio rule).
  - Moving the day moves each set's logged time with it. Changing only the duration leaves them.
  - A new day in another month moves the session to that month's doc (§9).
  - The calendar, stats, targets and rotation all follow, because they're worked out from the log.
- Training calendar: the last 17 weeks, showing strength days, cardio days and days with both, plus this week's counts (phase 7). Display-only.
- **Save as workout (phase 15):** any session's detail can save it as a new workout, as the summary does.

### Plan
- Routines list with an **active** toggle on each.
- **Routine order (phase 15):** a routine can move up or down, from its editor's options. Train shows active routines in this order. **(phase 16)** In Plan's list, each routine is dragged into order by a grip at the start of its row, and the order saves when I let go. The grip also moves its routine with the arrow keys. Move up / Move down stay in the editor's options, for screen readers. There are no folders of routines: a routine already groups workouts, the active toggle hides the ones I'm not running, and Solo workouts (below) holds workouts that don't belong to a rotation.
- **Plan as cards (phase 20):** each level of Plan looks different, so I can tell where I am. Routines are tall, full-width cards that name their workouts, workouts are cards two per row, and exercises stay rows. Everything a row does today stays: open, Active, ⋯ and reordering.
  - **Routine card:** its name, "4 workouts · Linear" and the Active switch, then a line for each workout in Plan order: its name, and "6 exercises" or the cardio line. Up to four workouts show; with more, the first three and "+5 more". The lines are only text: a tap opens the routine.
  - **An inactive routine's** line under its name starts with "Off", and its workouts' names are gray.
  - **Workout card:** the emoji, the name, and "6 exercises" or the cardio line, in a routine and in Solo workouts. The emoji is a picture here: I change it on Train or in the workout editor.
- Routine editor: name, default rule (phase 2), workouts (add, rename, duplicate, delete, move up/down). **(phase 16)** Workouts are dragged into order by the same grip as routines, in the routine editor and in Solo workouts. Move up / Move down stay in each workout's options. A new order changes which workout is next only through the usual rule: the one after the last one I finished, in the new order. A workout I chose with Skip or Make next stays next.
- **Add cardio (phase 15):** a routine can add a cardio workout in one step. I pick the activity and its minutes, and Split makes a workout named after the activity (a copy name if one is taken) holding that one cardio slot, planned as one set. It's an ordinary workout: I can rename it, add exercises to it, and log it with Log as done. Its row in the routine reads like its Train card ("Run · 30:00"). A run stays a workout with one slot in the data, because a slot sitting straight in a routine would change the Routine shape and everything that reads it, with nothing different on screen.
- **Solo workouts (phase 15):** a section under the routines for workouts that aren't in any rotation.
  - Its workouts can be added (including Add cardio), renamed, duplicated, deleted and moved, and are edited in the same workout editor.
  - They have no Next, no Skip or Make next, no workouts per week and no planned-week strip, and they never get a row on Train. I start them from Start a workout.
  - They progress like a routine on **Repeat** that they all share, so an exercise's last time in any solo workout sets its next target there. A slot can still override the rule. Routines never see solo history, and solo workouts never see a routine's.
  - It's one built-in container, made the first time I add a solo workout. It can't be renamed, turned on or deleted, and it stays when its last workout is deleted.
- **Save as workout (phase 15):** from an empty workout's summary or any session in History. I give it a name (the session's, or "Workout") and choose where it goes: Solo workouts (selected first) or a routine, in Plan order.
  - Each exercise with a done set becomes a slot, in session order, keeping its supersets. The slot plans that exercise's done set count, with the first done set's reps (or time) and weight as its start values.
  - Skipped exercises are left out. Effort targets, set types, rule overrides and rest aren't carried; the slot uses the defaults.
  - The session itself doesn't change. Its next time from the new workout starts from those start values (§5, no history in that routine).
- **Workout emoji in the editor (phase 20):** the workout editor shows the workout's emoji beside its name, and tapping it changes it the same way as on Train (the same sheet and rules). It works for every workout, including an inactive routine's and a solo one, which have no card on Train.
- Workout editor: slots (add from library, remove, move up/down, **superset with next** / ungroup). Slot settings: sets, target (reps, rep range, seconds or minutes depending on rule and kind), start weight, rule override and increment override (phase 2), rest (phase 3).
- Workouts per week, and a planned-week muscle strip in the routine and workout editors (phase 6). Before phase 6: the muscle map for one full rotation of the routine (phase 4).
- Slot settings also include an effort target (phase 8) and a set type (phase 9). Rest can be Off (phase 5).
- **Under Effort target (phase 19),** slot settings have two more options, both unused until I choose them: a **rep target** (a range, such as 15–20) for weighted and bodyweight exercises, and **Track weight**, on by default, for weighted ones. Turning Track weight off keeps the start weight for when it's turned back on.
- **About the exercise (phase 12):** Exercise settings also show the exercise. That covers the muscles it works (primary and secondary), its equipment, compound or isolation, and push, pull or static. It also shows the library's step-by-step instructions. Each part shows only when the library has it, so a custom exercise shows its muscles and equipment.

### Library (sheet)
- Search by name.
- **Equipment** filter (multi-select). The selection is remembered, so it reflects what I own.
- **Muscle** filter (single select).
- Each filter only offers options that still have results under the other filter, with counts.
- **New exercise**: name + primary muscle is enough. Kind defaults to weighted; equipment optional.
- My exercises appear and behave exactly like built-in ones. Deleting one that has been used hides it instead; history keeps its name.

### Stats (phase 2; muscle map in phase 4)
- A card per weighted exercise with an estimated 1RM: name, e1RM, small history bars, date of the best.
- Exercise detail: e1RM, **the set it came from** ("from 225 × 5 · Sep 24"), the curve, a rep-max table (1–12) and the calculator.
- **Chart range (phase 14):** 3M / 1Y / All above the curve. It opens on All and lasts until the app reloads, like the other Stats choices; one choice covers every lift and cardio activity. 3M and 1Y show the sessions from the last 3 or 12 months, by local start date. Only the curve changes: the e1RM, its source set, the rep-max table and the calculator stay on the best in kept history.
- **Muscles / Lifts** (Muscles first, from phase 5; **Muscles / Lifts / Cardio** from phase 11) switches between the muscle map, the lift cards and cardio, and works even with no lift cards. Muscles has Week / Month / All time (phase 4; labelled Week / Month / All from phase 11).
- Lifts has chips to filter by primary muscle (phase 5).
- Muscles groups trained muscles into Focus, Grow and Maintain, with untrained muscles in their own card (phase 6).
- **Cardio (phase 11):**
  - **This week:** total cardio time and sessions across every activity, plus bars for the last 8 weeks' time (this week included). Distance is never added across activities.
  - **A card per cardio exercise**, most recently done first: this week's distance (or time, for an activity with no distances logged), 8 weekly bars of the same, and the latest pace or speed with its date.
  - **Exercise detail:** pace or speed per session as a curve (with the same 3M / 1Y / All range as a lift's, phase 14; only the curve follows it), weekly distance as bars, and bests: longest distance, longest time, and fastest pace or speed (with its distance and date). The earliest session wins a tie.
  - **How it's counted:** weeks run Sunday to Saturday, like the calendar. Only done sets in finished sessions count, by local start date. A session's sets of one exercise add up. Pace and speed come from the sets with a distance. Distances show in the current unit (mi with lb, km with kg). Hidden custom exercises still count; unknown ones are left out.

### Settings
| Setting | Values | Default |
|---|---|---|
| Units | lb / kg | lb |
| Effort column | Off / RIR / RPE | Off |
| Theme | System / Light / Dark | System |
| Accent | 6 swatches: Blue, Violet, Pink, Ocean, Orange, Black | Blue |
| Library equipment | multi-select (remembered from the Library sheet) | any |
| Keep screen awake during workouts | on / off (phase 3) | on |
| Default rest | Off, or 15–600 seconds in 15 s steps (phase 3; Off: phase 5) | 120 |
| Keep history | 6 months / 1 year / Forever (pruning: §9) | Forever |
| Data | Export JSON · Import JSON · Delete history (§9) | — |

Plus the persist.js indicator: "synced" or "this device".

---

## 4. Logging rules

- **Hit set:** done, and reps ≥ target reps (or seconds ≥ target seconds). An AMRAP set's target is its minimum.
- **Hit cardio set:** distance ≥ target distance when the target has one, otherwise seconds ≥ target seconds.
- **Hit exercise (for a session):** at least the planned number of sets done, and every done set hit.
- **Planned sets (phase 5):** an exercise is judged by the set count planned when its session started (`planned`). Entries without it use the slot's current count. Changing the plan later never changes whether a session with `planned` was a hit.
- On **Finish**, sets not ticked (skipped or never logged) are dropped. An exercise with no done sets is saved as **skipped** and doesn't count as an attempt for progression.
- **Units:** each set stores its weight *with its unit*, and so does a slot's start weight. Values in the other unit are converted for display and rounded to 0.5. Cardio distance uses mi with lb, km with kg.
- **Cardio:** I enter time plus *either* distance or average speed. Time + distance is stored; speed and pace are derived. Each cardio exercise shows **pace** (running, walking) or **speed** (everything else), set in the library.
- **Cardio targets:** time, plus distance under Repeat (last time's distance). Add time targets time only (distance blank). First time: the slot's minutes, distance blank.
- **Effort:** RIR is 0–5 (5 shown as "5+"); RPE is 6–10 in 0.5 steps. Stored as `{ scale, value }`, so old sets keep their own scale if I switch. It can be shown as a target or in a why line (phase 8), but **never changes any numbers:** progression and e1RM ignore it.
- **Effort targets (phase 8):** an effort target is never hit or missed, whatever effort is logged. Effort never changes weights, reps or e1RM. A rep range beside it (phase 19) is never hit or missed either.
- **No weight (phase 19):** a set of an exercise that doesn't track weight can be logged without one, and so can its drops. It has no e1RM, and still counts for muscle volume.
- **Set types (phase 9):** a drop or myo-rep set is one set, with 1–8 parts saved inside it. Only the main set counts for progression, hit/miss, e1RM and volume. Logging saves them all together, with one rest after. Weighted and bodyweight only.
  - **Stages (phase 12):** on screen, the main set and its parts are the set's stages, the main set first. A drop set with 2 parts has 3 stages. This is only how it reads; the saved shape doesn't change.
  - **Drop set parts** have a weight and reps. With no history: 2 parts, each 20% lighter than the one before, rounded down to 5 lb / 2.5 kg (never below one step), with the main set's reps. Bodyweight sets with no added weight leave it blank.
  - **Drops follow the main weight (phase 15):** when a drop set's main weight changes (in its Value sheet, carried from an earlier set, or in History), each drop moves by the same amount, so the same plates come off. A drop never goes below one step or above the stage before it. Clearing a bodyweight set's added weight clears its drops.
  - **Myo-rep parts** have reps only and use the main set's weight. With no history: 3 parts of 5 reps.

---

## 5. Progression (phase 2)

Phase 1 uses only **Repeat**: targets are what I did last time.

### Inputs
`nextTarget({ slot, exercise, rule, history, settings }) → { sets: [...], why }`, a pure function.

- `history` = past entries for **this exercise in this routine**, newest first, skipped entries excluded. A routine's history doesn't leak into another routine's targets. Empty sessions use the last time anywhere, with Repeat.
- Only **kept** history counts (Keep history, §9). Pruned months are gone, so deload and stall counts only look at what's left.
- No history → the slot's start values, why = "First time · your start weight" (or a blank weight and "First time · enter a weight"). Bodyweight, timed and cardio exercises with no start weight: "First time". That includes an exercise last done before the kept window: it starts again from its start weight.

### Rules
A routine picks one rule; a slot can override it. **Bodyweight** exercises use **Add reps**, whatever the routine says, unless their slot or routine uses Effort target (phase 8). **Timed** and **cardio** use **Add time** or **Repeat**.

| Rule | Target shape | Hit | Miss | Deload |
|---|---|---|---|---|
| **Repeat** | last time | same | same | never |
| **Linear** | N × reps | + increment | same weight | 3 misses in a row at the same weight → −10% |
| **Greyskull LP** | (N−1) × reps + 1 × reps+ (AMRAP last set) | + increment; AMRAP ≥ 10 → + 2× increment | reset −10% straight away | — (a miss *is* the reset) |
| **Double progression** | N × rep range, e.g. 3 × 8–12 | every set at the top → + increment, reps back to the bottom | same weight; each set aims for last time + 1 (capped at the top) | 3 sessions at the same weight and planned sets without total reps rising → −10%, reps to the bottom |
| **Add time** | N × seconds (timed) or minutes (cardio) | + 5 s per set (timed) / + 60 s (cardio) | same | 3 misses in a row → −10% time |
| **Add reps** (bodyweight) | N × reps | + 1 rep every set | same | 3 misses in a row → −10% reps (at least −1) |
| **Effort target** (phase 8) | N sets at an RPE or RIR | no hit or miss | no hit or miss | never |

- **Effort target** is for weighted and bodyweight exercises, set on the routine or the slot. A bodyweight exercise uses it when its slot or routine does; otherwise it uses Add reps. Timed and cardio exercises fall back to their slot's allowed rule, else Repeat.
  - The slot's effort target is used first. Without one, it's 2 RIR when Settings uses RIR, otherwise RPE 8.
  - It has no weight or rep targets (phase 19: unless the slot has a rep range, below). Last time's weight and reps pre-fill each set; the first time, the slot's start weight and reps do.
  - After switching to another rule, the first session repeats the last weight or reps, and the plan supplies any other target. Streaks stop at entries logged with an effort target.
  - Its why lines use the heaviest done set (the last one if tied) and leave out effort if none was logged. First time: the usual first-time lines. After a switch: `Same as last time · Sep 26`.
  - **Rep range (phase 19):** optional, and only when the slot has both `repMin` and `repMax`. Start reps alone are never a target. Each set aims for the range at that effort, but it's never hit or missed. Last time's reps pre-fill each set; the first time, the bottom of the range does. A range left from Double progression counts.
  - **No weight (phase 19):** a weighted exercise can stop tracking weight. Its sets pre-fill without one, even when last time had one, its drops start with reps only, and its why lines never mention one: they use the last done set, and the first time is `First time`. Under any other rule the option is kept but ignored. An exercise added during a session always tracks weight.
  - **Tracking weight again (phase 19),** by turning it back on or switching rule: when last time tracked no weight, each set uses the slot's start weight. Without one it's blank, and Log asks for it.
- **Missed reps never add load.**
- **Rounding:** weight deloads are rounded *down* to 5 lb / 2.5 kg and are at least one step lighter, but never below 5 lb / 2.5 kg, or the empty bar (45 lb / 20 kg) for barbell exercises. A weight already at or below that floor doesn't deload. Time deloads round down to 5 s, never below 5 s. Rep deloads never go below 1 rep.
- **Increments:** default by region (set per exercise in the library build): upper 2.5 lb / lower 5 lb (1.25 / 2.5 kg). A slot can override, stored with its unit. In the other unit an override is converted and rounded to the nearest 2.5 lb / 1.25 kg, at least one step (not to 0.5 like other weights). *Open question: see §12.*
- **Comparing weights** across units: convert to the current unit and round before comparing.
- If I change a weight mid-session, that's what gets logged, and the next target builds on it.

### Why lines (examples)
- `+5 · hit 3×5 on Sep 26`
- `+10 · AMRAP 11 on Sep 26, double jump`
- `Same · missed set 3 on Sep 26 (2 of 3)`
- `Deload −10% · 3 misses at 225`
- `Reset −10% · AMRAP 4 on Sep 26`
- `Same · can't go below 45` (a deload or reset stopped by its floor)
- `Same weight · got 12/11/10, all sets need 12`
- `+5 s · held 3×45 s`
- `Same as last time · Sep 26` (Repeat)
- `Last time 185×5 at RPE 9 · Sep 26` (Effort target)
- `Last time 185×5 · Sep 26` (Effort target, no effort logged)
- `Last time 8 reps at 2 RIR · Sep 26` (Effort target, bodyweight)
- `Last time 18 reps at RPE 8 · Sep 26` (Effort target, no weight)

---

## 6. Estimated 1RM (phase 2)

- **Formula:** Epley, `w × (1 + r/30)`; 1 rep = the weight itself.
- **Eligible sets:** weighted kind, done, weight > 0, 1–12 reps (AMRAP sets count). Above 12 reps: no estimate.
- **Best:** the highest e1RM across *all kept* history (all routines and empty sessions; pruned months don't count, §9). Always shown with its source set and date.
- **Curve:** one point per session (that session's best eligible set), across all kept history. Hand-written SVG.
- **Rep-max table:** for 1–12 reps, `e1RM / (1 + r/30)` rounded down to 5 lb / 2.5 kg.
- **Calculator:** weight × reps → e1RM. Reps above 12 → "Too many reps to estimate."
- The session summary lists any exercise whose best e1RM went up.

---

## 7. Timers and screen (phase 3)

- **Rest timer:** starts when a set is ticked, or for a superset only after the last exercise in the round. Length: the slot's rest, else the Settings default. Shows a countdown with −15 s / +15 s / Skip. At zero: a short beep (Web Audio, unlocked by the Start tap) and a visual change. Don't rely on vibration. Off (0) starts no rest and stops any rest already running, with no Go or beep. A slot can be Off even when the default isn't (phase 5).
- **Work timer (timed sets):** tap ▶ for a 3-second count-in, then it counts *up* with the target marked; tap ■ to stop, and the elapsed seconds fill the set. Separate from the rest timer. A hold is for one set, so ▶ works on any timed set, not only the next one. A timed set can still be logged with its typed time, without the timer.
- **Both timers store timestamps** (start/end) in the active session, not ticks, so they stay right after a reload or the phone sleeping.
- **Keep screen awake:** when the setting is on, request a screen wake lock when a session starts or resumes. Request it again when the page becomes visible while a session is running (it is released when I leave the app). Release it on Finish or Discard. Feature-detect and fail silently.

---

## 8. Muscle map (phase 4)

- **Muscles:** the library's 17 muscle names are canonical: abdominals, abductors, adductors, biceps, calves, chest, forearms, glutes, hamstrings, lats, lower back, middle back, neck, quadriceps, shoulders, traps, triceps.
- **Bars (the base view):** one line per trained muscle: its name, a bar and its sets. The bar's length is its share of the most-worked muscle; its shade is its level. Before phase 6, the untrained muscles are named first and the lines run fewest sets first; from phase 6, see Order below.
- **Figure (the main view):** one figure of our own, drawn from scratch, front and back. Each muscle is filled with its level's shade, and a legend gives each level's range of sets. It's display-only: its shapes can't be tapped, though Plan's whole strip can (phase 6). It never replaces the bars, and it only shows when at least one muscle has sets. Before phase 6, it always sits directly above the bars; from phase 6, that's only in the session summary. If it can't load, the bars show without it.
- **Volume:** done sets per muscle, with a primary muscle counting 1 and a secondary counting 0.5. Cardio sets count like any other set (from phase 6, only in the session summary).
- **Whole sets (phase 12):** every count the map shows is rounded to the nearest whole set, with a half rounding up, and a trained muscle shows at least 1. That covers the bars, legends, zones and strips. Secondary muscles still count 0.5 before rounding. Levels and zones use the rounded count. Before phase 12, counts showed in half sets (`12.5`).
- **Relative shading** (everywhere before phase 6; then only in the session summary): 0 = untrained, then 3 levels by share of the most-worked muscle in the window (≤ ⅓, ≤ ⅔, > ⅔).
- **Zones (phase 6)** replace relative shading on Stats and in Plan. They use weekly sets:

  | Zone | Weekly sets | Level |
  |---|---|---|
  | Untrained | 0 | 0 |
  | Maintain | 1–5 | 1 |
  | Grow | 6–11 | 2 |
  | Focus | 12 or more | 3 |

  These are whole sets (phase 12). Before phase 12 they were half sets: Maintain 0.5–5.5 and Grow 6–11.5. Above 20 is still Focus, marked "over 20". It's a note, not a warning. Zones are rough guides based on research into hard sets; they don't judge how hard a set was.
- **Weekly sets (phase 6):** Week is the 7-day total. Month and All time are averages: the range's sets × 7 ÷ its days. Month's days run from the first kept session to today, at least 7 and at most 30. All time's run from the first kept session to today, at least 7. Both include today, and breaks count. Round to the nearest whole set before choosing a zone, and a trained muscle is at least 1 (phase 12; before that, the nearest 0.5 and at least 0.5).
- **Planned weekly sets (phase 6):** one rotation's sets × workouts per week ÷ number of workouts, rounded the same way. In Plan, this covers one routine.
- **Last workout on Train:** the finished session that started last and has a done set of a strength exercise (any kind but cardio). Its sets count as in the session summary but without cardio, rounded the same way, with relative shading (one session isn't a week, so no zones). Push, pull and static count exercises with a done set, by the library's `force`; custom exercises have none, so they don't count there, though their muscles do.
- **Cardio doesn't count towards zones (phase 6).** The session summary still counts it and keeps its relative shading.
- **Order (phase 6):** most sets first, everywhere. On Stats and in Plan's sheet, chips show one zone at a time, starting with the highest that has muscles. Untrained muscles get their own card there; the summary keeps its untrained line.
- **In Plan (phase 6):** a small strip shows the figure and the number of muscles in each zone as text. Tapping it opens the zone chips, bars and Untrained card. This replaces the rotation map.
- **Never colour alone:** before phase 6, and still in the session summary, the figure never shows without the bars. They **name the untrained muscles** first and show each trained muscle's name and sets as text. With zones (phase 6), every zone has a name, and each muscle's name and sets are in its zone's list. Without the figure, the zone counts, chips and lists still work.
- **Five places, one component.** Before phase 6, the figure is above the bars in 1, 3 and 4, and 2 is part of the bars:
  1. Stats: rolling 7 days / 30 days / all time. 7 / 30 days means today plus the previous 6 / 29 local dates, by the session's local start date. "All time" means all kept history (§9).
  2. Untrained muscles: the line that starts the bars, wherever they appear. From phase 6, that's only in the summary; Stats and Plan's sheet use the Untrained card.
  3. Routine editor: planned sets for one full rotation of the routine. From phase 6, the planned-week strip, in the routine and workout editors.
  4. Session summary: this session.
  5. Train: the last strength workout, as a small card that opens the summary's map in a sheet.

---

## 9. Data

### Library build
- **Source:** `free-exercise-db` `dist/exercises.json` (Unlicense), one pinned copy committed under `scripts/source/`.
- **Picks:** `scripts/library-picks.json` lists the ~120–150 ids to keep, per-id overrides (`kind`, `name`, `cardioShow`, `equipment`, `muscles`) and a few extra entries the source lacks (e.g. dead hang, wall sit). Claude Code proposes the list; I review it. From phase 12, a pick can set `"instructions": null` to drop source steps that don't fit what it was picked as, and an extra entry may give `mechanic` and `force`.
- **Script:** `scripts/build-library.mjs` → `data/library.json`. No images, and no instructions until phase 12 (below). Nothing hand-typed in the output.
- **Mechanics and instructions (phase 12):**
  - `library.json` also gets each exercise's `mechanic` and `force` when the source has a known value.
  - The source's step-by-step instructions go to a second generated file, `data/instructions.json` (`{ [exerciseId]: ['Step one…', …] }`), trimmed, with any leading step number ("6. ") removed and empty steps dropped.
  - Instructions are kept apart because they're about four times the size of the library, and only Exercise settings needs them. That file is loaded the first time it's needed. If it can't load, the app works without it.
  - Images stay out.
- **Normalised equipment:** barbell, dumbbell, kettlebell, cable, machine, bands, ez bar, bodyweight, other.
- **Region** (for default increments): lower if the primary muscle is quadriceps, hamstrings, glutes, calves, adductors, abductors or lower back; otherwise upper.

### Shapes
```js
// Exercise (library or custom)
{ id, name, kind: 'weighted'|'bodyweight'|'timed'|'cardio',
  equipment: 'barbell'|…|null, region: 'upper'|'lower',
  muscles: { primary: ['chest'], secondary: ['shoulders','triceps'] },
  cardioShow?: 'pace'|'speed', custom?: true, hidden?: true,
  mechanic?: 'compound'|'isolation',           // phase 12; library only, from the source
  force?: 'push'|'pull'|'static' }             // phase 12; library only, from the source
// Library ids come from the source (e.g. "Barbell_Squat"); custom ids are "c-<random>".
// Instructions aren't on the exercise: they live in data/instructions.json (phase 12).

// Routine
{ id, name, active: true, rule: 'repeat'|'linear'|'greyskull'|'double'|'time'|'effort',   // 'effort': phase 8
  perWeek?: null,                               // phase 6; workouts per week, 1–14; null or missing = number of workouts
  nextOverride?: { workoutId, at },             // phase 11; Skip / Make next. at: ISO timestamp. Sets the next workout only while
                                                // at is later than the routine's last finished session and the workout still exists
  solo?: true,                                  // phase 15; the Solo workouts container. At most one. Stored with active: false,
                                                // rule: 'repeat', perWeek: null and no nextOverride; its name is never shown
  workouts: [ { id, name, slots: [Slot],
                emoji?: '🏋️' } ] }              // phase 17; exactly one emoji. Missing = the default worked out in
                                                // js/emoji.js, which is never stored

// Slot
{ id, exerciseId, group: null|'g-<random>',   // same group on adjacent slots = superset
  sets: 3, reps?: 5, seconds?: 45,
  repMin?: 8, repMax?: 12,                      // Double progression; also the rep target under 'effort' (phase 19)
  startWeight?: 135, startUnit?: 'lb'|'kg',     // startUnit comes with startWeight
  increment?: null, incrementUnit?: 'lb'|'kg',   // incrementUnit comes with increment
  rule?: null,                                  // an override, 'effort' included (phase 8)
  rest?: null,                                  // null = default; 0 = Off (phase 5); else 15–600
  effortTarget?: { scale: 'rir'|'rpe', value }, // phase 8
  setType?: 'drop'|'myo',                       // phase 9; missing = Normal
  setTypeOn?: 'last'|'all',                     // phase 9; only with setType
  noWeight?: true }                             // phase 19; weight isn't tracked. Only read for a weighted exercise under 'effort'

// Session
{ id, routineId: null|id, workoutId: null|id, name,
  startedAt, finishedAt,                        // ISO timestamps
  timers?: { restStartedAt, restEndsAt, workStartedAt, workSetId },   // phase 3, active session only; dropped on Finish
  entries: [ { id, exerciseId, group, why, skipped?: true,
    planned?: 3,                                // phase 5; the slot's set count at Start; none if added mid-session
    noWeight?: true,                            // phase 19; weight wasn't tracked, as of Start
    sets: [ { id, target: { weight, reps, seconds, distance, amrap,     // distance: cardio only, same unit pairing as the set
                            effort?: { scale: 'rir'|'rpe', value },     // phase 8
                            repMin?, repMax? },       // phase 19; both or neither, only beside effort. reps stays null
              weight, unit, reps, seconds, distance,
              effort: null | { scale: 'rir'|'rpe', value },
              done: true, doneAt,
              type?: 'drop'|'myo',                    // phase 9; missing = Normal
              parts?: [ { id, weight, unit, reps } ],  // phase 9; only with type; myo: weight and unit are null
              skipped?: true } ] } ] }                // active session only; dropped on Finish
```

### Storage (persist.js, localStorage fallback with the same ids)
| Doc id | Holds |
|---|---|
| `split` | `schema`, `settings`, `routines`, `customExercises`, `logMonths` (list of `YYYY-MM`) |
| `split-active` | `{ session }`: the session in progress, or `null`. Saved on every change. |
| `split-log-YYYY-MM` | `{ sessions: { [id]: Session \| null } }` for that month (by local start date). A deleted session is written as `null` (persist.js merges, so a missing key would come back); readers skip nulls. |

- Startup loads `split`, `split-active` and every month in `logMonths`, then prunes (below). (At personal scale that's a few dozen small docs; revisit if it gets slow.)
- Ids are random and stable; nothing is keyed by array index.
- `schema: 1` on the config doc and in exports, for future migrations. The fields added in phases 5–19 are optional, so it stays 1.
- Last write wins between devices; no conflict handling.

### Keep history (pruning)
- **Setting:** `settings.keepHistory` = `6`, `12` or `null` (Forever), in months. Default `null`.
- **Whole months**, to match the month docs. A month is deleted once *all* of it is older than the limit. With a limit of N months, every month before (this month − N) goes. On 2026-11-22 with 6 months, 2026-05 is kept (its last days are under 6 months old) and 2026-04 and earlier are deleted. "This month" uses the local date.
- **When:** on startup, after loading, silently; and right after the setting changes.
- **Switching to a shorter limit** first opens the in-page confirmation sheet. It says how many sessions and which months will be deleted, and has an **Export** button. Nothing is deleted until I confirm. Cancel leaves the setting as it was. If nothing would be deleted, the setting just changes. Switching to a longer limit or Forever deletes nothing and brings nothing back.
- **Deleting a month:** write `sessions: {}` to its `split-log-YYYY-MM` doc, then remove it from `logMonths`. persist.js can't delete a doc, so the empty doc stays, but nothing loads it again. Empty the doc first, so an interrupted prune never leaves a full doc that `logMonths` doesn't list.
- **Never touches `split-active`.** The session in progress is never read or changed by pruning.

### Delete history
- **Settings → Data → Delete history** deletes every finished session. Routines, custom exercises, settings and the session in progress stay.
- It first opens the in-page confirmation sheet. It says how many sessions and months will be deleted, and has an **Export** button. Nothing is deleted until I confirm.
- Each month is deleted as in Keep history: `sessions: {}` to its doc first, then out of `logMonths`. **Never touches `split-active`.**
- Afterwards History is empty and targets start again from each slot's start values (§5, no history).
- With no finished sessions there's nothing to delete, and the button is disabled.

### Export / import
- **Export:** downloads `split-YYYY-MM-DD.json` = `{ app: 'split', schema, exportedAt, config, sessions: [...] }`.
- **Import:** validate (`app`, `schema`, shape) → in-page confirmation stating what will be replaced (routines, sessions) → **auto-export current data first** → replace config and all log months.

---

## 10. Build phases

Each phase ends with a usable app.

1. **Log it.** Data layer + persistence, library build + Library sheet (filters, custom exercises), Plan (routines, workouts, slots, supersets), Session logging for all four kinds (timed sets typed in), **effort column**, Repeat targets with why lines, History with edit/delete, Settings (units, effort, theme, accent, keep history), export/import, delete history, home-screen manifest.
2. **Rules.** Progression engine + rule pickers/overrides + deloads + why lines; estimated 1RM, Stats screen, curve, rep-max table, calculator, new-best callout in the summary.
3. **Timers.** Rest timer, work timer, superset rest after the round, keep screen awake.
4. **Map.** Muscle volume, then bars in the four places, then our own figure above them.
5. **Quick wins.** Train and Stats, a frosted tab bar, rest Off, lift filters, and planned sets saved with each session.
6. **Zones.** Weekly muscle zones on Stats and while planning.
7. **Calendar.** Strength and cardio days on History.
8. **Effort targets.** RPE / RIR in place of weight and rep targets.
9. **Set types.** Drop sets and myo-reps.
10. **Focus muscles (optional).** Compare a routine with its focus muscles.
11. **Polish and cardio.** Where you are in Plan, a compact Stats range, Skip and Make next, logging cardio afterwards, cardio stats, and (optional) editing a session's date and duration.
12. **Tweaks.** Set types that read as their type, Train's start buttons with icons, whole sets on the muscle map, planned weekly sets on Train, History in pages, and exercise info in Exercise settings.
14. **Chart range.** 3M / 1Y / All on a lift's e1RM curve and a cardio activity's pace or speed curve. (Phase 13, the premium polish, changed only the look, so it isn't listed here.)
15. **A week of use.** Fixes from logging real workouts: the date under Train's title, routine order, the Library above the keyboard, Save and log, order and supersets in a session, later sets, Add cardio, more of the last workout, Start a workout, solo workouts and Save as workout.
16. **Drag to reorder.** Routines in Plan's list, then workouts, dragged by a grip.
17. **Playful.** The look of `docs/Playful-design-system.md` on every screen, its six accents, and an emoji for each workout on Train, which I can change.
19. **Effort targets: rep range, no weight.** Two options for an exercise on Effort target: a rep range to aim for, and not tracking weight. (Phase 18 was small fixes and the new app icon, so it isn't listed here.)
20. **Plan as cards.** Routines as tall cards that name their workouts, workouts as cards two per row, dragging in that grid, and changing a workout's emoji in its editor.

Text tagged with a phase applies once its step is done. Until then, the app keeps its current behaviour.

---

## 11. Out of scope

Warm-up sets · rest-pause sets other than myo-reps · plate calculator · session or set notes · bodyweight tracking · GPS, routes, heart rate, Health sync · notifications · exercise images (instructions arrive in phase 12) · progress charts for bodyweight and timed exercises (cardio has its own, phase 11) · drag-to-reorder of exercises (up/down buttons instead; routines and workouts drag from phase 16) · folders of routines (phase 15: Solo workouts instead) · a cardio slot directly in a routine, outside a workout (phase 15: Add cardio makes the workout) · a copy of a workout that doesn't count for its routine · more than one session at a time · multi-device conflict handling · import merge · offline launch (service worker) · a public build.

### v2 ideas
- Warm-up sets (excluded from progression and e1RM)
- Plate calculator
- Offline launch with a service worker
- Load progression for bodyweight and timed exercises (add weight when reps/time reach a cap)
- Swap an exercise mid-session for one that hits the same muscle with my equipment
- Import merge
- Public build (`MODE = 'public'`)
- More lift filters: by routine, workout or main/accessory
- Suggestions for focus-muscle gaps ("Add 1 set to Bench press"), applied only after I confirm. Needs limits per workout, recovery limits and exercise-choice rules.
- Weight suggestions from RPE
- A "Top of range last time · try heavier" why line for an effort target with a rep range. It would be the first time logged effort affects what the app suggests.
- A short timer between myo-rep parts

---

## 12. Open questions

1. **Microplates?** Default jumps are Greyskull's 2.5 lb upper / 5 lb lower. Without 1.25 lb plates, upper should default to 5 lb.

---

## 13. Decisions log

| Date | Decision |
|---|---|
| 2026-11-22 | Name: **Split**. |
| 2026-11-22 | Personal tool on persist.js. A public version would be a separate port. |
| 2026-11-22 | Design follows the reference screens and component kit; not brutalist. |
| 2026-11-22 | Four phases: Log → Rules → Timers → Map. Effort column is in phase 1; rest timer and wake lock moved to phase 3 (my priority). |
| 2026-11-22 | Progression is a pure function of plan + log; no stored "current weight". |
| 2026-11-22 | Progression history is per routine + exercise; e1RM and muscle map use all history. |
| 2026-11-22 | Bodyweight exercises always progress in reps. |
| 2026-11-22 | Greyskull resets on any miss; linear, double progression, time and reps deload after 3 stalled sessions. −10%, rounded down to 5 lb / 2.5 kg. |
| 2026-11-22 | e1RM: Epley, 1–12 reps only, 1 rep = the weight. |
| 2026-11-22 | Effort is stored with its own scale and read by nothing else. Not shown on cardio. |
| 2026-11-22 | Weights are stored with their unit; conversion is display-only. |
| 2026-11-22 | Library from free-exercise-db (Unlicense), trimmed by script. Muscle map paths from react-native-body-highlighter (MIT), extracted by script. |
| 2026-11-22 | Muscle map windows are rolling 7 / 30 days / all time; secondary muscles count half. |
| 2026-11-22 | Sets not ticked are dropped on Finish; an exercise with none done is "skipped" and isn't an attempt. |
| 2026-11-22 | Keep history: 6 months / 1 year / Forever (default Forever). Pruned in whole months on startup and when the setting changes. A shorter limit asks first, with Export. Progression, e1RM and the muscle map see kept history only; this replaces "all history" above. |
| 2026-11-22 | Library picks can also override `equipment` and `muscles`, to fix wrong source data (e.g. dips listed as "other", the rower's muscles). |
| 2026-11-22 | Cardio targets carry distance under Repeat; a cardio set hits on distance if the target has one, else on time. |
| 2026-11-22 | Deloads have floors: weight 5 lb / 2.5 kg (barbell: the empty bar, 45 lb / 20 kg), time 5 s, reps 1. A deload stopped by its floor keeps the weight and says so. |
| 2026-11-22 | A slot's start weight is stored with its unit (`startUnit`), so switching units converts it for display instead of reinterpreting it. |
| 2026-11-22 | First-time why line for bodyweight, timed and cardio with no start weight is "First time": a blank weight is normal there, so "enter a weight" would be wrong. |
| 2026-11-24 | Today shows each routine's workouts in a sideways row, next one first, instead of one card with a workout picker: any workout is one tap from Today. Start empty workout moves to the top of Today. |
| 2026-11-25 | A set can be marked skipped during a session, so logging moves past it. It only lives in the session in progress: on Finish it's dropped like any set not ticked, so history and progression don't change. |
| 2026-11-25 | On screens wider than the app column, Today's workout cards are full width, flipped with arrows and a `2 / 4` count; phones keep the peeking swipe row. |
| 2026-11-26 | Delete history: one Settings action deletes every finished session, after a confirmation with Export. Plan, settings and the session in progress stay. Deleting only older history stays with Keep history. |
| 2026-11-27 | A slot's increment override is stored with its unit (`incrementUnit`), like the start weight, so switching units converts it instead of reading 5 lb as 5 kg. |
| 2026-11-27 | A converted increment snaps to the nearest 2.5 lb / 1.25 kg (at least one step), so 2.5 kg reads +5 lb, not +5.5. The defaults convert into each other exactly. |
| 2026-11-28 | The rest timer stores `restStartedAt` beside `restEndsAt`, so the countdown bar's total survives a reload and −15 / +15. Both are timestamps; `timers` is dropped on Finish. |
| 2026-11-28 | The work timer stores `workSetId` beside `workStartedAt`, so a hold started from any timed set comes back to that set after a reload. Typed-in logging stays for timed sets, from the dock's ⋯. |
| 2026-11-28 | The muscle map's 7 / 30 days are whole local dates: today plus the previous 6 / 29, by the session's local start date. |
| 2026-11-28 | Bars are the muscle map's base view in all four places. A figure or other visual is optional and has no source yet; this replaces the react-native-body-highlighter decision above. |
| 2026-11-28 | Muscle map: our own figure (drawn from scratch, front and back) is the main view, above the bars, on Progress, in the routine editor and in the session summary. No body tiles, borrowed figure or week dots. |
| 2026-11-28 | The figure is display-only, and there's no Male / Female setting. It only shows when at least one muscle has sets, so an empty range keeps just its empty state. |
| 2026-11-29 | Today becomes Train and Progress becomes Stats; routes don't change. Stats opens on Muscles. "Workout" still means one day in a routine. |
| 2026-11-29 | The tab bar is the one frosted surface, with a solid fallback. |
| 2026-11-29 | Rest 0 is Off. `null` on a slot still follows the default. |
| 2026-11-29 | Entries save their planned set count, so adding a set later can't turn a hit into a miss. |
| 2026-11-29 | Zones use weekly sets: Maintain under 6, Grow 6 to under 12, Focus 12+. Above 20 is only noted. Month and All time are averages. Cardio doesn't count. The summary keeps relative shading. This replaces the older rules for Stats and Plan. |
| 2026-11-29 | Plan uses workouts per week, because a rotation isn't always a week. |
| 2026-11-29 | The calendar uses shape as well as colour for strength and cardio. |
| 2026-11-29 | Effort target replaces weight and rep targets, and never works out a weight. Bodyweight exercises can use it, so they no longer always progress in reps. |
| 2026-11-29 | A drop or myo-rep set is one set with parts; only its main set counts. |
| 2026-11-29 | Focus muscles are guidance only. Split never changes a plan by itself. |
| 2026-12-02 | Skip and Make next choose a routine's next workout until I next finish a session in it. Nothing gets cleared: the choice just stops applying once a newer session is finished. Skipping logs nothing, so history and progression don't change. |
| 2026-12-03 | Stats gets a Cardio view: weekly time and sessions across activities, a card per activity, and a detail with pace or speed per session, weekly distance and bests. Distance is never added across activities. Cardio trends leave the v2 list; bodyweight and timed exercises still have no charts. |
| 2026-12-03 | Cardio done away from the app can be logged afterwards from Train as a finished session, dated on the chosen day and ending at the current clock time (or starting at that day's midnight if it wouldn't fit). No new fields. Log as done on a one-set cardio workout counts as finishing it, for the rotation and for progression; a cardio slot with more sets would count as a miss every time, so it doesn't offer it. |
| 2026-12-03 | A finished session's day and duration can be edited in History. The day keeps its start time; the duration sets the finish. Nothing ends after now or starts before the oldest kept month. A new month moves the session between month docs. No new fields. |
| 2026-12-04 | A drop or myo-rep set reads as its type. Its row says "Drop set" or "Myo-reps" and lists every stage, the main set first, with one tick for all of them. Changing a set's type never adds sets. Data and counting don't change. |
| 2026-12-04 | The muscle map shows whole sets. Counts round to the nearest whole (a half rounds up), and a trained muscle shows at least 1. Secondary muscles still count half before rounding. Zones become Maintain 1–5, Grow 6–11, Focus 12+. |
| 2026-12-04 | Train shows planned weekly sets for every active routine together, each routine's sets added up before rounding once. This takes "Planned weekly sets across all active routines" off the v2 list. Plan's strips still show one routine. |
| 2026-12-04 | History lists 20 sessions at a time and loads more as I scroll. Only the list is paged. Every kept month still loads at startup, because targets, stats and the calendar need the whole log. |
| 2026-12-04 | Exercise settings show the exercise: muscles, equipment, compound or isolation, push, pull or static, and the source's instructions. `mechanic` and `force` go in the library. Instructions get their own generated file, loaded when needed, because they're about four times the size of the library. Images stay out. |
| 2026-12-05 | Train opens with the last strength workout's muscles instead of the planned week, because what I trained last decides what I train today. Empty workout and Log cardio move below the routines. Cardio-only sessions are passed over. Push, pull and static come from the library's `force`. No new fields. Plan's editors keep their planned-week strips. |
| 2026-12-06 | Empty workout and Log cardio move into a menu behind a ＋ at the top of Train, beside Settings. As full-width buttons they either pushed the plan below the fold (at the top, stacked at 360) or needed a scroll (below the routines). One extra tap is worth having the whole page for the plan. |
| 2026-12-06 | A lift's e1RM curve gets a 3M / 1Y / All range. DESIGN had asked for it since phase 2, but SPEC never listed it, so it wasn't built. With Keep history on Forever, years of sessions would otherwise flatten into one small chart. Only the curve follows the range; the e1RM, rep maxes and calculator stay on the best in kept history. The cardio detail keeps its full curve. No new fields. |
| 2026-12-06 | The cardio pace or speed curve gets the same 3M / 1Y / All range, with one choice shared with the lifts. This replaces "the cardio detail keeps its full curve" above. Weekly distance and bests don't follow it. No new fields. |
| 2026-12-10 | Supersets were already built, but only in Plan's workout editor (an exercise's ⋯ → Superset with next). A session's exercise ⋯ only offered Remove, so an empty workout could never have one. A session's exercise options get Move up, Move down, Superset with next and Ungroup. They change only that session. |
| 2026-12-10 | The Value sheet saves and logs a set that isn't logged yet in one tap, with plain Save beside it for editing a later set. Logged sets and History keep plain Save. |
| 2026-12-10 | "Apply to later sets" only ever carried weight, by design, which read as "doesn't always work" after changing reps. It keeps carrying weight alone, and its label says so. Reps and time stay on the set, because they record what I did. |
| 2026-12-10 | Routines move up and down. No folders: routines already group workouts, the active toggle hides the rest, and Solo workouts holds workouts outside a rotation. |
| 2026-12-10 | A run is still a workout with one cardio slot. Letting a slot sit straight in a routine would change the Routine shape and every reader of it (rotation, targets, session start, planned sets, import, Plan and Train) for no difference on screen, since a one-cardio workout already shows as "Run · 30:00" with Log as done. Add cardio makes that workout in one step instead. |
| 2026-12-10 | Solo workouts are one built-in routine (`solo: true`), not a new list, so they reuse workout editing, the `#/plan/<routineId>/<workoutId>` route, session start, Repeat targets and per-routine history. They're started from Start a workout and never show as rows on Train, which stays about the rotation. |
| 2026-12-10 | Start a workout starts any workout as itself, so it counts for its routine. A copy that doesn't count would need a third kind of target history. |
| 2026-12-10 | Save as workout is offered at the summary and in History, not mid-session, because the session's sets and weights aren't final until Finish. It defaults to Solo workouts. |
| 2026-12-10 | The last workout sheet adds that session's stats, new bests, sets per exercise and a link to History. All derived; no new fields. |
| 2026-12-13 | A drop set's drops kept their weights when the main weight changed, so they could end up heavier than the main set. They now keep their gaps to it. |
| 2026-12-14 | Workouts get the routines' grip, in the routine editor and in Solo workouts, so all of Plan's lists reorder the same way. Exercises keep Move up / Move down for now, because a superset has to move as one. |
| 2026-12-14 | Routines are dragged into order by a grip on Plan's rows, as in Daily Flow. Move up / Move down took four taps a place, off the list, so I couldn't see where the routine was going. The ⋯ items stay for screen readers. No new fields: the order is still the `routines` array. |
| 2026-12-29 | The 8 accents become the playful design system's 6. A saved or imported old name becomes its nearest: Aqua is Ocean, White is Black, Lime and Sand are Blue, so old backups still import. The design system marks five of them "Paid", but there are no locks here, because this is my personal app; those are for the full release version. No new fields. |
| 2026-12-29 | A workout's emoji can be changed from Train. A web page can't open the phone's emoji keyboard, only the normal one, so it's picked in a sheet with one field that saves as soon as an emoji is typed, not from a grid that would limit the choice. Only a chosen emoji is stored (`emoji` on the workout); the default is worked out each time, so it keeps following the exercises. Optional, so `schema` stays 1. |
| 2026-12-31 | An exercise on Effort target can have a rep range to aim for, and a weighted one can stop tracking weight, because for some exercises (curls, say) only the reps and the effort matter and the weight rarely changes. Both are off until chosen, so other effort exercises don't change. A session keeps whether it tracked weight, as it keeps `planned`. New optional fields: `noWeight` on a slot and an entry, and `repMin` / `repMax` beside a set target's effort, so `schema` stays 1. |
| 2027-01-01 | In Plan, routines become full-width cards with a cover and workouts become cards two per row, because every level was the same kind of row. The cover is the workouts' emoji, which needs no new data and follows the workouts. A colour would have needed a field, a picker and an exception to where colour can appear; a photo would have needed its own storage, sync and export. An inactive routine keeps its card, with a gray cover and "Off", so nothing moves when I flip its switch. No new fields. |
| 2027-01-01 | Routine cards drop the emoji cover and name their workouts instead, one line each. Once built, the cover took half the card to say less than the workouts' names do. This replaces the cover in the entry above. No new fields. |
| 2027-01-01 | A workout's emoji can also be changed in the workout editor. Train only shows active routines' workouts, so a solo workout's emoji, or an inactive routine's, couldn't be changed at all. It sits beside the name, with Train's tile and sheet. On Plan's workout cards it stays a picture, so a tap anywhere there still opens the workout. No new fields. |
