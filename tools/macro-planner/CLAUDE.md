# CLAUDE.md — Macro Planner

Rules for working on this tool. Read this file, then `SPEC.md`, before every task. For any step that touches the UI, read `docs/Playful-design-system.md` and `DESIGN.md` too.

## Source of truth

- **`SPEC.md`** defines what the app does. If a task isn't covered by it, stop and ask. Don't add features, settings or options that aren't in the spec, even small ones.
- **`PLAN.md`** defines the build order. Work on one step at a time, only the step you were given.
- **`docs/Playful-design-system.md` + `tokens.css`** decide the look: colours, type, spacing, edges, icons. Don't change existing tokens or rules. Use tokens only, never hard-coded values. If you need a value that has no token, add one to `tokens.css`, and call it out in your end-of-step summary.
- **`DESIGN.md`** describes this app's components, layout and behaviour in that look, and covers what the design system leaves out (dark theme, segments, fields, sheets, charts). It also lists the few settled differences from the design system, so there's no need to ask about those.
- **The short version:** a thick bottom edge only on things you press. Black, white and gray, with one accent for "now" and "selected". Green and red only for results. At most one black button per screen or sheet. Numbers on flat gray panels.
- **The design docs describe how things look, not what to build.** If one shows something SPEC.md doesn't include (e.g. the "Meals" heading and "eaten" check on the design system's Today), don't build it. The app's own structure, order, controls and copy win over the design system's screens.
- If two of these conflict in a way that isn't settled above, stop and ask. Don't resolve it silently.

## Where this lives

This tool sits in `tools/macro-planner/` inside my tools dashboard repo (static site on GitHub Pages). A build script reads the `<title>` and three `<meta>` tags in `index.html` (`description`, `icon`, `tags`) to make the dashboard card. Don't remove or rename them. `icon` must stay one of the dashboard's existing keys.

Never edit files outside `tools/macro-planner/`, except `shared/persist.js` when a step explicitly says so.

## Stack

- Vanilla HTML, CSS, JS with ES modules. No frameworks, no TypeScript, no bundler, no npm dependencies.
- No CDN scripts. The one font, Geist, loads from the Google Fonts `<link>` in `index.html`, which `tokens.css`'s header comment repeats. Nothing else loads from a CDN.
- Charts and rings are hand-written SVG.
- UI icons are SVGs inlined in `js/icons.js`: the design system's own where it has one, otherwise Lucide (DESIGN §12). Food and meal emoji render as native emoji (SPEC §5.1). No icon fonts.
- All imports use relative paths with the `.js` extension.
- The app must run by serving the repo root with any static server (e.g. `python3 -m http.server`) and opening `/tools/macro-planner/`.

## Code rules

- **Keep logic pure and separate from the DOM.** Math lives in `js/calc.js`, persistence in `js/store.js`, doc shapes and day/weigh-in helpers in `js/data.js`. These files must never touch `document` or `window`, so they can be tested in Node.
- **Store metric, display either.** Bodyweight, height and goal rate are stored in metric and converted only at the display layer. Food quantities aren't converted: each food is counted in its own serving unit (g, tbsp, slice, egg) and shown as entered (SPEC §5.2).
- **Snapshot rule.** An entry stores its own label, emoji and numbers at the moment it's added. Past days are locked in the same way: their planned meals are written as snapshot entries (SPEC §3.5). Nothing that edits or deletes a food, a meal or the template may change a past day. This is the most important data rule in the app.
- **Meal totals are computed, never stored.**
- **Never invent nutrition values.** Every number in `data/foods.json` must come from USDA FoodData Central with its `fdcId` recorded. If you can't source a value, leave the food out and tell me.
- **Emoji are data, stored as the character.** A food or meal's `emoji` field holds one Unicode emoji character, never an image path.
- **Build UI from the shared components** in `js/ui/` (step 0.3). Don't make one-off buttons, inputs or sheets in a view.
- **Never use `confirm()`, `prompt()` or `alert()`.** Use the shared sheets.
- **Stable ids.** Use `crypto.randomUUID()` for user-created records. Never use array indexes as ids or persistence keys.
- Small files. If a file passes ~300 lines, say so and suggest a split rather than doing it unasked.
- Plain, descriptive names. Brief comments only where the *why* isn't obvious.

## Storage

- All persistence goes through the adapter in `js/store.js` (`load`, `save`, `remove`, `list`). Views never call `localStorage` or `persist.js` directly.
- There's one build. It wraps `../../shared/persist.js`, falls back to localStorage if the import fails, gates on the passphrase and shows the sync indicator.
- A public, local-only version would be a later port to its own repo (SPEC §4.1). `createLocalStore` in `store.js` is kept, with its tests, for that port. Don't delete it, and don't use it in this app.
- Doc ids: `macro-planner` for the core doc, `macro-planner-days` for the rolling 7-day log, `macro-planner-weight` for weigh-ins. Don't change these without asking — they're live data keys.
- Never write code that deletes or overwrites user data without a confirm sheet in the UI, except the rolling 7-day prune of `macro-planner-days` described in SPEC §4.3. Weigh-ins are only ever deleted by the user.

## Testing

- Use Node's built-in runner: `node --test "tools/macro-planner/tests/*.test.js"` from the repo root (keep the quotes; passing the folder itself fails). No test libraries.
- Every pure function in `calc.js`, `store.js` and `data.js` gets tests. Use a tiny in-memory fake for localStorage.
- Run the tests before saying a step is done, and report the result. Don't mark a step done with failing tests.
- UI is checked by hand. At the end of each UI step, give me a short "how to check it" list (what to click, what should happen), including light and dark.

## Git

- All work happens on `main`. Don't create or switch branches.
- Never run git commands that change the repo: no add, commit, push, branch, checkout, merge, stash, reset or rebase. Read-only commands (status, diff, log) are fine.
- I commit after each step. At the end of every step, suggest a commit message in the format `Macro Planner: <step id> — <step title>` (e.g. `Macro Planner: 14.2 — "Added to this slot" heading`) for me to use.

## Working style

- **One PLAN.md step per task.** Finish it, then stop. Don't start the next step.
- When a step is done and its tests pass, tick its box in PLAN.md: `- [ ] **0.1 Scaffold**` becomes `- [x] **0.1 Scaffold**`. Don't tick anything else.
- At the start of a step, say in two or three lines what you're going to change.
- At the end, give me: files changed, this step's changes, test results, how to check it, anything you were unsure about, and the suggested commit message.
- If an earlier step is still uncommitted, `git diff` shows it too. Show only what this step changed. New files are untracked, so `git diff` skips them. Show those in full or list them with `git status`.
- I review each step, then commit it.
- If a step turns out bigger than expected, stop and propose splitting it rather than pushing through.
- If something in SPEC.md looks wrong once you're in the code, flag it. Don't quietly work around it.

## Out of scope

Anything listed in SPEC.md §7 or §8. If I ask for one of those mid-build, remind me it's out of scope for v1 and confirm before doing it.
