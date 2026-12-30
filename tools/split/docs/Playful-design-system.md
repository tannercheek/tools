# Playful design system

Dec 26, 2026 · @T-Dawg

## How to use this document

This is the complete spec for the playful style of Average Labs: the apps (Macro Planner, Split and Rounds) and the social posts. This is version 2. It keeps the chunky buttons, rounded corners, Geist and emoji of the first version, and swaps its many colors for black, white, gray and one accent the user picks.

The feeling to aim for: plain like a good food label, fun to press like a good game. It is an original design and borrows no other company’s logo, font or colors.

The values are measured from the reference screens and drawn on the Playful design system page of the design canvas. Values are exact. Where one is missing, use the nearest token.

**For Claude Code:** restyle only. Keep each screen’s structure, order, controls, copy and behavior, and swap the surface: color, type, spacing, shape, icons and emoji. New apps build from the same components. If the app already uses version 1, start with the table at the end, “Moving from version 1”.

**For social posts:** use the Social posts section, plus Voice. App component sizes do not apply to posts.

**Units.** CSS px on a 390 px wide phone frame. Use as pt on iOS and dp on Android.

**Six rules that define the style**

1. **A thick edge means press me.** Only the thing you tap has the 4 px bottom edge. If a card holds its own button, the card is flat and the button has the edge. If the whole card is the control, the card has it.
2. **Black, white and gray first.** Panels that only show numbers are flat gray, with no outline and no edge.
3. **One accent, and it means now or selected.** The user picks it. Blue is the default.
4. **Green worked, red didn’t.** Always with an icon or a word, never as decoration.
5. **One black button per screen.** Every other button is a white key. It stays black in every accent.
6. **Emoji and photos bring the color.** The user’s own things are the bright part of the screen.

## Color

Thirteen fixed colors, plus one accent made of three values. Light theme only; dark is not designed yet.

### Neutrals

| Token | Hex | Used for | Contrast on white |
| --- | --- | --- | --- |
| `white` | #FFFFFF | Page, keys, outlined cards | — |
| `ink` | #1F1F24 | Text, icons, the black button, macro rings, current exercise outline | 16.4:1 |
| `black` | #000000 | Bottom edge of the black button | — |
| `gray` | #5F6170 | Secondary text, on white or any light fill here | 6.1:1 |
| `line` | #E3E3E8 | 2 px outline of keys and cards, bar top lines | decorative |
| `edge` | #D0D0D8 | Thick bottom edge of white keys, dotted trail | decorative |
| `fill` | #F5F5F7 | Information panels, emoji tiles, tags, rep chips | decorative |
| `track` | #E8E8ED | Empty part of rings and progress, locked steps | decorative |
| `mute` | #A3A4AF | Dashed outlines, drag grip, empty check in a set row | decorative |

### Result

| Token | Hex | Used for |
| --- | --- | --- |
| `green` | #16A05A | Done, saved, target hit. Fills and icons only, never text |
| `green-dark` | #0F7A43 | Edge of green keys, green text |
| `red` | #D4303A | Failed, missed, invalid. Fills, icons and field outlines |
| `red-dark` | #A8232B | Edge of red keys, red text, the delete button’s label |

**Eating over the target is not a failure.** Show “120 kcal over” in `ink` with a full ring. Red is for things that broke or got missed.

### Accent

The accent has three values that always change together.

| Token | Used for |
| --- | --- |
| `accent` | Calorie ring, current progress pill, selected outline, active tab, current skill step, player background |
| `accent-dark` | Bottom edge of anything filled with the accent, and accent text |
| `accent-soft` | Fill of a selected key, the “Up next” tag, the current exercise tile, the halo on the current step |

| Name | `accent` | `accent-dark` | `accent-soft` | Who gets it |
| --- | --- | --- | --- | --- |
| Blue | #2B5CE6 | #1C3FAE | #EAF0FF | Everyone, default |
| Violet | #6C4CF5 | #4B30C9 | #F0ECFF | Paid |
| Pink | #D6297B | #A01859 | #FFEBF4 | Paid |
| Ocean | #0B7C8E | #075663 | #E3F5F8 | Paid |
| Orange | #C4500A | #8F3703 | #FFEFE4 | Paid |
| Black | #1F1F24 | #000000 | #EFEFF3 | Paid |

- **Never hard-code an accent.** Every use goes through the three tokens, so one setting recolors the whole app, including the app’s logo in the header. The Average Labs logo is the one exception and stays Blue.
- **Accent never goes on** the black button, done or failed states, food tiles, headings, or the background of an information panel.
- **Adding an accent:** the solid needs 4.5:1 or better with white text. Dark is the same hue about 30% darker, and needs 4.5:1 on its own soft value. Soft is the same hue, almost white. Skip pure greens and reds, because they already mean something.

### Text colors

Text is `ink`, `gray`, `accent-dark`, `green-dark`, `red-dark`, or white on a dark fill. The one exception is the active tab label, which is `accent` on white.

### Colors that live inside drawings

- **Muscle map:** the accent at 22%, 55% and 100% for least to most worked, over #DEDEE4. Muscles not worked stay #DEDEE4, other body parts #E9E9EE. Every path has a 3 px white stroke in the 200 × 440 viewBox.
- **Logos:** #34343C for the black shapes, a little lighter than `ink` so their black edge shows.

## Typography

One family: **Geist**. Apps use 500, 600 and 800, posts use 400, 500 and 600, names of apps and the studio use 700. Load `https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700;800&display=swap`, fallback `system-ui, sans-serif`. Numerals are always tabular. Loud things are 800, quiet things are 500 or 600.

| Style | Size / line | Weight | Tracking | Used for |
| --- | --- | --- | --- | --- |
| `timer` | 156 / 156 | 800 | −0.065em | Player countdown |
| `hero` | 52 / 54 | 800 | −0.04em | The one hero number (1,260) |
| `hero-s` | 34 / 36 | 800 | −0.03em | Current weight (95) |
| `title-player` | 34 / 40 | 800 | −0.03em | Exercise name in the player |
| `title-l` | 32 / 38 | 800 | −0.03em | Screen titles |
| `title-pushed` | 28 / 34 | 800 | −0.03em | Title beside a back key |
| `number-m` | 24 / 28 | 800 | −0.02em | Session timer, current set values |
| `title-m` | 22 / 28 | 800 | −0.02em | Skill name, current step name (22 / 26), empty states |
| `title-s` | 20 / 26 | 800 | −0.01em | Meals heading, day title, summary card name, weights, ring centers |
| `card-title` | 18 / 24 | 800 | −0.01em | Workout cards |
| `section` | 17 / 22 | 800 | 0 | Section headings, 52 to 56 px buttons, settings card, set values |
| `row-title` | 16 / 20 | 800 | 0 | Rows, steps, Practice button |
| `button` | 15 / 20 | 800 | 0 | 44 px keys, macro names, current exercise name |
| `label` | 13 / 16 | 600 | 0 | Dates, kickers, counts |
| `meta` | 13 / 18 | 500 | 0 | Meta lines |
| `caption` | 12 / 16 | 600, 800 selected | 0 | Table headers, chip labels, tags, tabs |
| `micro` | 11 / 13 | 600 | 0 | Unit inside a macro ring |

- **Emphasis in meta:** same size, `ink`, weight 800 (“**4/16** sets”).
- **Units** are 13 to 15 px, 600, `gray`, after a space.
- **Sentence case** everywhere in the apps.

## Spacing and layout

Side margins are 16 px. **Scale:** 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 26.

| Element | Size |
| --- | --- |
| Touch target, minimum | 44 × 44 |
| Black button in a bar / card / skill path | 56 / 52 / 46 high |
| Key | 44 high, or 56 beside the black button |
| RIR key | 48 high |
| Meal card / exercise card | 68 / 62 high, 8 gap |
| Settings card | 68 high |
| Set row: done, current, upcoming | 46, 58, 46, 6 gap |
| Gap between sections on a tab screen | 26 |
| Heading to its content | 8 to 10 |
| Gap between panels and exercise cards | 8 to 10 |
| Tab bar | 2 line + 8 + 56 item + 22 |
| Action bar | 2 line + 10 to 12 + content + 26 |

The frame has no status bar: add the top inset above the header. Use `max(22px, safe-area-bottom)` under tab bars and `max(26px, safe-area-bottom)` under action bars. Pad scrolling content by the height of the fixed bar.

## Shape and edges

| Token | Value | Applies to |
| --- | --- | --- |
| `radius-panel` | 22 | Calories panel |
| `radius-card` | 18 to 20 | Workout, summary and exercise cards, macro tiles, settings card |
| `radius-row` | 16 | Meal and exercise rows, 52–56 px buttons |
| `radius-key` | 14 | 44–48 px keys, tiles, set rows |
| `radius-circle` | 50% | Checks, filter chips, skill steps |
| `radius-pill` | 999 | Tags and progress bars |
| `radius-food` | 12 | Food tile |

**Four surfaces.** Every element is one of these.

| Surface | Recipe | Use for |
| --- | --- | --- |
| Key | White, `2px solid line`, `border-bottom: 4px solid edge` | Outlined buttons, icon buttons, chips, cards that are one big button |
| Selected key | `accent-soft`, `2px solid accent`, `border-bottom: 4px solid accent-dark` | The chosen option, the current set row |
| Filled key | Solid color, `box-shadow: inset 0 -4px 0 <edge>`, 4 px bottom padding | Black button, done meal check, skill steps, emoji tiles |
| Flat | Outline only, or `fill` only, no edge | Cards that hold a button, information panels, tags, bars |

The edge is 6 px on the pause button and the current skill step, 5 px on the goal step, 4 px everywhere else. Never blur it. **Pressed:** remove the edge and move the key down by its height. **Disabled:** 40% opacity, no edge.

## Icons

Rounded line icons on a 24 × 24 grid: no fill, `currentColor` stroke, round caps and joins.

| Where | Size | Stroke |
| --- | --- | --- |
| Icon key | 22 | 2.25 (plus 3, chevrons 2.5) |
| Tab bar, inactive and active | 24 | 2.25 and 2.5 |
| Filter chip / family chip | 26 / 20 | 2.25, selected 2.5 / 2.5 |
| 48 px tile | 26 | 2.5 |
| Row actions | 22 | 2.25 to 2.5 |
| Check: meal / set / skill step | 20 / 16 / 24 | 3.25 to 3.5 |
| Player side controls / pause | 26 / 36 | 2.5 / filled |

```
chevrons     m15 18-6-6 6-6 (left)   m9 18 6-6-6-6 (right)   m6 9 6 6 6-6 (down)
check        M20 6 9 17l-5-5
plus         M12 5v14M5 12h14
x            M18 6 6 18M6 6l12 12
more (fill)  three circles r 1.6 at x 5, 12, 19
sliders      M4 7h9M17 7h3M4 17h3M11 17h9 + circles (15,7) and (9,17) r 2
gear         Lucide "settings"
calendar     rect 3.5,4.5 17x16 rx2 + M16 2.5v4M8 2.5v4M3.5 10h17 (also the MP Plan tab)
today        circle r 8.5 + filled circle r 3
meals        M3 11h18a9 9 0 0 1-18 0Z + M8 7c0-1.5 1-2 1-3.5M12 7c0-1.5 1-2 1-3.5
stats        M5 20V12M12 20V5M19 20v-5
history      Lucide "history"          plan (Split)  Lucide "clipboard-list"
waves        M2 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0
dumbbell     M6.5 6.5l11 11M21 21l-1-1M3 3l1 1M18 22l4-4M2 6l4-4M3 10l7-7M14 21l7-7
lock         rect 5,11 14x10 rx2 + M8 11V7a4 4 0 0 1 8 0v4
star         m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z
play (fill)  M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z
pause (fill) two rects 4x16 rx1.2 at x 6 and 14, y 4
prev / next  M19 20 9 12l10-8z + M5 19V5   /   m5 4 10 8-10 8z + M19 5v14
swap         Lucide "repeat"           shuffle       Lucide "shuffle"
harder       m17 11-5-5-5 5 + m17 18-5-5-5 5
grip         six filled dots r 1.3 at x 9 and 15, y 6, 12, 18 (#A3A4AF)
none         circle r 9 + m5.6 5.6 12.8 12.8
kettlebell   M8.2 10 7.4 6.6A3 3 0 0 1 10.3 3h3.4a3 3 0 0 1 2.9 3.6L15.8 10 + M8.7 21a7 7 0 1 1 6.6 0z
bands        M7 7c-3 0-5 2.2-5 5s2 5 5 5c4 0 6-10 10-10 3 0 5 2.2 5 5s-2 5-5 5c-4 0-6-10-10-10z
pull-up bar  M2 6h20M5 3v18M19 3v18
bench        M3 10h18M3 7v6M21 7v6M7 10v9M17 10v9
suspension   M12 2v4M12 6 7 18M12 6l5 12M4.5 18h5M14.5 18h5
full body    circle (12,4.5) r 2 + M12 7v7M7 10h10M12 14l-3.5 7M12 14l3.5 7
upper body   circle (12,6.5) r 3.5 + M4 20v-1.5A5.5 5.5 0 0 1 9.5 13h5A5.5 5.5 0 0 1 20 18.5V20
lower body   M8 3h8 + M8 3l-.5 8L9 20H6 + M16 3l.5 8L15 20h3 + M12 3v5
push / pull  M3 12h13M12 7l5 5-5 5M21 4v16   /   M21 12H8M12 7l-5 5 5 5M3 4v16
core         circles r 9 and r 5 + filled r 1.2
chest        M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z
balance      circle (12,19.5) r 2 + M12 17v-7M7 14h10M12 10 8.5 3M12 10l3.5-7
```

**Exercise tile:** 48 px, radius 14. Done is `fill` with a `green-dark` check, current is `accent-soft` with an `accent` dumbbell, upcoming is `fill` with a `gray` dumbbell.

**Emoji or icon:** emoji stand for the user’s own things, workouts and food (see Components). Controls, equipment and single exercises always use a line icon. The old workout badges made of abstract shapes are gone, so replace any you find.

## Components

Build these once. Screens only compose them.

### Buttons

- **Black button:** filled key, `ink` on `black`, white 17 / 800 (16 for Practice). One per screen.
- **Key:** white key, `ink` 800. Finish and Log 15, Mix it up 16, second Start 17.
- **Icon key:** 44 px square, radius 14. Set options is 56 px, radius 16.
- **Delete:** white key, `red-dark` label. Always ask before deleting.
- **Text button:** 44 high, `ink` 15 / 800 with a 20 px plus (Add set).

### Emoji tiles

- **Workout emoji tile:** picked by the user. A 52 px button, radius 14, 27 px emoji, `fill` with a 4 px inset `edge`. Tapping it opens the phone’s own emoji keyboard, and the new emoji saves at once.
- **Defaults:** 💪 lifting, 🦵 legs, 🏃 run, 👟 long run.
- **Food emoji tile:** 48 px, radius 12, 24 px emoji, flat `fill`. Not a button.
- **Every tile is the same gray.** The emoji is the color.
- **Font:** always the device’s own emoji: `'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif`. One emoji per tile.

### Accent picker

Lives in Settings, in every app. A flat card, radius 20, padding 16 14 14: “Accent color” 17 / 800, one line 13 / 500, then six 44 px circle filled keys, each in its own accent with its dark edge, and a 12 px name under each.

- **Chosen:** white 20 px check, a 3 px white gap and a 3 px ring in that accent, name in 800 `ink`.
- **Paid:** white 17 px lock, name in 600 `gray`.
- Picking one recolors the app at once and is saved with the user’s settings.

### Calories panel and macro tiles

- **Panel:** `fill`, radius 22, padding 14 18, no outline. Ring 116 (radius 51, stroke 14, `accent` on `track`) with 21 / 24 center and “of 2,600” 12. Then “Calories” 13, `hero`, “kcal left” 15.
- **Over the target:** the ring is full, the hero number is the amount over in `ink`, and the line under it reads “kcal over”.
- **Macro tiles:** three equal tiles, 8 px gap, `fill`, radius 18, padding 14 0 12. Ring 78 (radius 33.5, stroke 11), `ink` on `track`, center 20 / 21 over 11. Name 15 / 800, “101 g left” 13.

### Meal card

Flat white card, 2 px outline, radius 16, 68 high, padding 0 10 0 8, 12 px gap. Food tile, kicker 12, name 16 / 800, meta 13 with kcal in 800 `ink`. When eaten, the kicker adds “Eaten” in `green-dark`. The 44 px check carries the edge: green filled key when eaten, white key when not. The flex slot has a 2 px dashed `mute` outline, a waves tile and a Log key.

### Workout card and summary card

- **Workout card:** flat, 300 wide, radius 20, padding 12, 12 px gaps. Emoji tile, name 18 / 800, tag, more button, meta 13, then Start 52 high.
- **Tag:** 22 high pill, 12 / 800. “Up next” is `accent-dark` on `accent-soft`, for the one workout to do now, with the black Start. “Next” is `gray` on `fill`, for other plans, with a white Start.
- **Summary card:** one big key, radius 20, padding 12 10 12 14. Two 52 × 114 muscle figures, 18 px gap, name 20 / 800, “Yesterday” 13, 10 px, “2 push · 1 pull” in 800 `ink`, muscles in `gray`, chevron.

### Exercise cards and set table

- **Done:** one big key that expands. Check tile, “Bench press · Done” 13, weight 20 / 800 and 28 px `fill` rep chips.
- **Current:** flat, 2 px `ink` outline, radius 20, padding 12 10 4. Accent tile, name 15 / 800, `hero-s` weight, target 17, then the note with its gain in `green-dark`.
- **Next:** flat, 2 px outline, gray tile.
- **Table columns:** `40px 1fr 1fr 1fr 32px`, 10 px side padding (8 on the outlined current row, so values line up).
- **Set rows:** logged rows are flat, radius 14, with a faint result color behind them. A hit has green at 10% and a 28 px green check. Current is a selected key, 58 high, values 24 / 800. Upcoming is `gray` with an empty circle. A miss has red at 10% and a 28 px red circle with an x, and says by how much. The current RIR cell shows the value picked in the action bar.

### Chips and choices

- **Filter chip:** 68 px column, 58 px circle key, label 12 / 16. Selected: selected key, `accent` icon, `accent-dark` label.
- **Family chip:** 44 high key, radius 14, 20 px icon, 14 / 800.
- **RIR key:** 48 high, at least 44 wide, radius 14, 17 / 800, 6 px gap.

### Progress

10 px pills. Done `green`, current `accent`, rest `track`. 4 px gap. Always beside a written count.

### Rounds rows and settings

- **Settings card:** one big white key, radius 18, 68 high.
- **Exercise row:** one key you can drag, radius 16. Grip, name 16 / 800, target 13, bare swap and harder buttons.

### Skill path

- **Skill panel:** flat `fill`, radius 18, padding 10 14 14. Kicker 13, name 22 / 800, “3 of 7”, progress pills.
- **Trail:** a smooth 7 px curve. Done part solid `green`; the rest dotted `edge` (`stroke-dasharray: 0.1 13`).
- **Steps:** done 52 green key with a check; current 72 accent key with a play icon and an 8 px `accent-soft` halo; locked 52 `track` with a lock; goal 60 white key with a 2 px `ink` outline and a star.
- **Labels** start at x 176: name 16 / 800 (`gray` when locked), meta 13. The current step uses 22 / 800 and a black Practice button, 46 high.
- **Branches:** two dashed 46 px circles with their names beside them.
- **Step centers in the reference (x, y):** 72 248, 100 316, 114 384, 92 478, 64 568, 74 634, 92 704; branches 56 790 and 176 790.

### Workout player

The only full-color screen. Background `accent`, text white.

1. One 10 px bar per round (white on 22% black), then “Round 2 of 3” 18 / 800 over 10 px exercise dots. Done is white, current is a 24 px white pill, the rest are 22% black.
2. Centered in the space left: white Work tag (16 / 800, `accent-dark`), `timer`, name 34 / 800, target 20 / 600, cue 15 / 500.
3. Flat next strip: 18% black, radius 16, “Next”, name 16 / 800, target.
4. Previous and next 64 px translucent keys, radius 20. Pause 88 px white key, radius 28, 6 px `edge` edge, `accent` icon.

Translucent keys are 18% black with a 20% black edge.

### Headers and bars

- **Day header:** logo 28 left, day switcher centered on the screen, settings key right.
- **Tab screen header:** date 13 over `title-l`, icon keys on the right, bottom aligned.
- **Session header:** minimize key, workout name 13 over timer 24, Finish key, then the set pills.
- **Tab bar:** white, 2 px top line. Active item `accent` 800, others `gray` 600.
- **Action bar:** context line 13, RIR keys, then the black button and a 56 px key. Replaces the tab bar during a workout.

### Messages

- **Toast:** `fill`, radius 16, at least 56 high, padding 12 14. A 28 px circle, green with a check or red with an x, then the message 15 / 600 and one action 15 / 800, such as Undo or Retry.
- **Field error:** 2 px `red` outline, and under the field an x icon with a 13 / 600 `red-dark` message.
- **Say what happened, then what to do.** “Couldn’t save. You’re offline.” Never blame the user.

### Empty, resting and finished

A flat `fill` panel, radius 22, padding 24. Title in `title-m`, one line 15 / 500 `gray`, and at most one white key.

This is the one place the apps get to be funny. One dry line at most:

- Rest day: “You’re already good at this.”
- Nothing logged yet: “Coffee counts.”
- 16 sets, done: “The stairs will be interesting tomorrow.”

Never joke on errors, on numbers, or about eating less.

## Screens

Each list is the order from top to bottom.

| Screen | Order |
| --- | --- |
| Macro Planner Today | Day header · calories panel · macro tiles · Meals heading · meal cards · tab bar |
| Split Train | Header · last workout · Hybrid 4-day carousel · Running carousel · tab bar |
| Split workout | Session header · done card · current card · next card · action bar |
| Rounds home | Title and two keys · equipment · focus · settings card · exercise rows · Mix it up and Start |
| Rounds player | As in Workout player |
| Rounds skills | Back key, title, count · family chips · skill panel · path |

**New screens:** put information on flat gray, make only tappable things keys, and keep one hero number and one black button.

## Voice

Everyone else sells being exceptional. We’re the average one, for people with jobs, tacos and one good knee.

- **In the apps:** sentence case, short and plain. “2 of 3 eaten”, “Set logged”.
- **In posts:** all lowercase, like a text to a friend. “the hardest part of any run is finding the other sock.”
- **The joke is on** laundry, stairs, burritos and us. Never on bodies, food guilt, or earning a meal.
- **Say less.** If a line works without a word, cut the word. No exclamation marks, no hype.
- **Check food and training facts** before posting. Never invent a number.

## Social posts

A post should look like it took five minutes, and be funny enough that nobody minds. White page, black text, one idea. Color only comes from real photos and emoji.

### Six formats

| Format | What it is | Example |
| --- | --- | --- |
| Just words | One or two short lines, centered top to bottom, set to the left | average athlete. above average snacker. |
| Real photo | A raw phone photo at full size, with a plain caption in a white box | chicken. again. |
| Honest log | A list or table that looks like it came from a tracking app. This is our signature | the plan: legs. what happened: moved a couch |
| Bad chart | A meme chart with black lines and gray fills, labeled like we mean it | training advice, over time |
| Notes | A checklist from someone’s phone. The ticks are the joke | done: write down goals |
| Emoji | A short list where the emoji is the punchline | mile 4 💀, mile 5 🌮 |

### Layout

| Element | Value |
| --- | --- |
| Post | 1080 × 1440, `white` |
| Padding | 96 on every side |
| Text | Left aligned, `ink`, all lowercase |
| Studio name | “Average Labs” bottom left in `gray`. Left off photos and the app slide |
| Title to list | 40 to 56 |
| List row | `post-row`, 2 px `line` under each |
| Table | Column names 36 / 44, 500, `gray`, with a 4 px `ink` rule under them. Rows `post-cell` with a 2 px `line`, results in 600 |
| Note row | `post-row` beside a 52 px circle: `ink` with a white check when done, 4 px `mute` outline when not |
| Chart | 6 px `ink` line, round caps, no grid. Labels `post-label`, axis words 34 px, 500, `gray`. Fills `ink`, `mute`, `edge` |
| Emoji | 88 px, line 104, one per row, right aligned |
| Photo | Fills the whole post. Not cut out, not filtered, no gradient |
| Photo caption | `post-caption` in a white box, padding 12 24, square corners, 72 from the left and 150 from the bottom |

### Type

| Style | Size / line | Weight | Tracking | Used for |
| --- | --- | --- | --- | --- |
| `post-words` | 72 / 88 | 500 | −0.03em | Posts that are just words |
| `post-title` | 72 / 88 | 600 | −0.03em | Title on logs, notes, charts |
| `post-caption` | 60 / 76 | 600 | −0.02em | Caption on a photo |
| `post-row` | 56 / 72 | 400 | −0.02em | List and note rows |
| `post-cell` | 48 / 60 | 400 | −0.02em | Table rows. Results are 600 |
| `post-label` | 40 / 48 | 500 | −0.02em | Labels on a chart |
| `post-foot` | 30 / 40 | 500 | 0 | Studio name |

### Carousels

Three to six slides in one format.

1. **First slide:** the setup.
2. **Middle slides:** one line or one row each.
3. **Last slide:** “anyway, we made an app.” in `post-words` at the top left, with the real app screen under it at 2×. The phone is 780 wide with a 12 px `ink` outline and radius 92, starts 296 from the top and runs off the bottom. Or skip it and end on the joke.

### Leave out

Drawn illustrations, cutouts, gradients, colored backgrounds, stickers, arrows, logos, stock photos of fit people, and emoji used as decoration.

## Brand marks

### Average Labs

The studio logo is the **loaded bar**: a white barbell over a white x, on a blue button. An x with a line over it is the math sign for “average”, and here the line is a barbell.

| Version | Use for | Colors |
| --- | --- | --- |
| Main | Everywhere by default, on light and dark | Button #2B5CE6, edge #1C3FAE, white barbell and x |
| Black | When color isn’t an option, on light | Button #34343C, edge #000000, white barbell and x |
| White | When color isn’t an option, on dark | Button #FFFFFF, edge #D0D0D8, barbell and x #34343C |
| Small | 20 px and under, and browser tab icons | Main colors, with a plain bar and no plates |
| Flat | Profile picture and app icon | Full #2B5CE6 square, no edge or rounded corners. The phone or site rounds it |

- **Always Blue.** This logo never follows the user’s accent. Only the app logos do.
- **With the name:** “Average Labs” in Geist 700 at −0.035em, to the right of the logo. The text size is 0.68 of the logo’s height, and the gap is 0.3 of it. The name is `ink` on light and white on dark.
- **Clear space:** at least a quarter of the logo’s width on every side.
- **In posts,** the profile picture carries the logo. The post itself keeps the plain text name.
- **Do not** make the barbell or x bigger, tilt the bar, or change the colors.

```
Average Labs (viewBox 0 0 100 100), main version
<rect x="3" y="9" width="94" height="88" rx="25" fill="#1C3FAE"/><rect x="3" y="3" width="94" height="88" rx="25" fill="#2B5CE6"/>
<rect x="29" y="22" width="42" height="8" rx="4" fill="#FFFFFF"/>
<rect x="24" y="16" width="10" height="20" rx="5" fill="#FFFFFF"/><rect x="66" y="16" width="10" height="20" rx="5" fill="#FFFFFF"/>
<path d="M34 48 66 71M66 48 34 71" fill="none" stroke="#FFFFFF" stroke-width="14" stroke-linecap="round"/>

Small version: replace the three barbell rects with one plain bar
<rect x="24" y="20" width="52" height="12" rx="6" fill="#FFFFFF"/>
```

### App logos

App logos are a few simple shapes, each on a darker copy of itself shifted down. Two shapes are black and one is the accent (Split has one of each). In the app header the accent shape follows the user’s accent. Everywhere else it is Blue. App names are Geist 700 at −0.01em.

```
ACCENT and ACCENT-DARK are the current accent values. For Blue: #2B5CE6 and #1C3FAE

Macro Planner (viewBox 0 0 100 100)
<rect x="6" y="12" width="40" height="84" rx="12" fill="#000000"/><rect x="6" y="6" width="40" height="84" rx="12" fill="#34343C"/>
<rect x="54" y="12" width="40" height="38" rx="12" fill="#000000"/><rect x="54" y="6" width="40" height="38" rx="12" fill="#34343C"/>
<rect x="54" y="58" width="40" height="38" rx="12" fill="ACCENT-DARK"/><rect x="54" y="52" width="40" height="38" rx="12" fill="ACCENT"/>

Split (viewBox 20 20 60 62)
<path d="M38 50A19 19 0 0 1 76 50Z" fill="#000000"/><path d="M38 47A19 19 0 0 1 76 47Z" fill="#34343C"/>
<path d="M24 56A19 19 0 0 0 62 56Z" fill="ACCENT-DARK"/><path d="M24 53A19 19 0 0 0 62 53Z" fill="ACCENT"/>

Rounds (viewBox 0 0 100 100): a thick ring in three parts, one per round
All paths: stroke = fill color, stroke-width="12" stroke-linejoin="round"
Wrap everything in <g transform="translate(0 -3)">. Draw all three in their edge color with transform="translate(0 6)", then all three in their solid color
<path d="M60 14.4A37 37 0 0 1 85.9 59.2L75.8 53.3A26 26 0 0 0 60 26Z"/>            edge ACCENT-DARK, solid ACCENT
<path d="M75.9 76.5A37 37 0 0 1 24.1 76.5L34.2 70.7A26 26 0 0 0 65.8 70.7Z"/>    edge #000000, solid #34343C
<path d="M14.1 59.2A37 37 0 0 1 40 14.4L40 26A26 26 0 0 0 24.2 53.3Z"/>            edge #000000, solid #34343C
```

**New marks:** use two or three solid shapes that fill the 100-unit box, with rounded corners, gaps of about 8 units and a 6-unit edge. One shape is the accent. Avoid thin strokes, which look lighter than the rest of the set.

Sizes: 28 in a header, 40 beside an app name. Home screen icons for the three apps are not designed yet.

## Accessibility

- Every allowed text color passes WCAG AA (4.5:1) on the surfaces listed here, in all six accents.
- `green` is 3.4:1 on white, so it is for fills and icons only. Use `green-dark` for words.
- Never color alone: selected keys change outline, edge and fill; done has a check; missed has an x and says so; locked shows a lock.
- Targets are 44 × 44, not counting the edge.
- Use real buttons and links. Icon-only keys need a label. Tabs use `aria-current`, chips `aria-pressed`, RIR and the accent picker a radiogroup. Read a locked accent as “Violet, paid”.
- Toasts use `role="status"`. Field errors are tied to their field with `aria-describedby`.
- Do not nest buttons. If a card holds a control, the card itself is not a button.
- Hide rings, pills, food emoji and muscle maps from screen readers; the text beside them carries the value. A workout emoji tile is a button, so label it “Change emoji for Upper A”.
- Let text scale. Cards grow and never clip.
- On posts, describe emoji and photos in the alt text, joke included.

## Tokens as code

```css
:root {
  --white: #FFFFFF; --ink: #1F1F24; --black: #000000; --gray: #5F6170;
  --line: #E3E3E8; --edge: #D0D0D8; --fill: #F5F5F7; --track: #E8E8ED; --mute: #A3A4AF;
  --green: #16A05A; --green-dark: #0F7A43; --red: #D4303A; --red-dark: #A8232B;
  --accent: #2B5CE6; --accent-dark: #1C3FAE; --accent-soft: #EAF0FF; /* Blue, the default */
  --muscle-base: #DEDEE4; --muscle-body: #E9E9EE; --logo-ink: #34343C; /* drawings only */
  --font: 'Geist', system-ui, sans-serif;
  --font-emoji: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
  --radius-panel: 22px; --radius-card: 20px; --radius-row: 16px; --radius-key: 14px; --radius-food: 12px; --radius-pill: 999px;
  --margin-x: 16px; --gap-section: 26px; --gap-list: 8px; --tap: 44px;
}
[data-accent='violet'] { --accent: #6C4CF5; --accent-dark: #4B30C9; --accent-soft: #F0ECFF; }
[data-accent='pink']   { --accent: #D6297B; --accent-dark: #A01859; --accent-soft: #FFEBF4; }
[data-accent='ocean']  { --accent: #0B7C8E; --accent-dark: #075663; --accent-soft: #E3F5F8; }
[data-accent='orange'] { --accent: #C4500A; --accent-dark: #8F3703; --accent-soft: #FFEFE4; }
[data-accent='black']  { --accent: #1F1F24; --accent-dark: #000000; --accent-soft: #EFEFF3; }

html { font-family: var(--font); font-variant-numeric: tabular-nums; color: var(--ink); background: var(--white); }

.key      { background: var(--white); border: 2px solid var(--line); border-bottom: 4px solid var(--edge); }
.key-on   { background: var(--accent-soft); border: 2px solid var(--accent); border-bottom: 4px solid var(--accent-dark); }
.key-fill { border: 0; padding-bottom: 4px; background: var(--k, var(--ink)); box-shadow: inset 0 -4px 0 var(--k-edge, var(--black)); }
.flat     { background: var(--white); border: 2px solid var(--line); }
.panel    { background: var(--fill); }
```

Put `data-accent` on the root element. Leave it off for Blue.

**Native:** keep the accent as one theme object with three colors and read it everywhere. Draw the edge as a darker shape 4 px below the face, or an inner shadow with no blur. Elevation shadows blur, so do not use them.

### Checklist for converting an app

- [ ] Add the tokens, load Geist and set tabular numerals at the root.
- [ ] Sort every surface into key, selected key, filled key or flat. Nothing else gets an edge.
- [ ] Move information panels onto `fill` with no outline.
- [ ] Route now and selected through the accent tokens. Search the code for accent hex values: they should only appear in the token file.
- [ ] Use green and red only for results, each with an icon or a word.
- [ ] Make every emoji tile gray, and let the user change workout emoji.
- [ ] Build the accent picker and look at each screen in all six accents.
- [ ] Check there is one black button per screen.
- [ ] Check text contrast, 44 px targets, icon labels and larger text sizes.
- [ ] Compare each screen with its reference on the design canvas at 390 px wide.

### Moving from version 1

| Version 1 | Version 2 |
| --- | --- |
| Violet for now and selected | `accent`, `accent-dark`, `accent-soft` |
| Coral, amber and blue macro rings, tiles and dots | `ink` rings on `track`, `fill` tiles, no dots |
| Pale violet panels | `fill` |
| Tinted workout and food emoji tiles | `fill`, with an `edge` edge on workout tiles |
| Violet settings card | White key |
| Yellow goal step | White key with an `ink` outline |
| Yellow current dot in the player | White pill |
| Pale green set rows and rep chips | Rows with green or red at 10%, `fill` chips |
| Violet muscle map | The accent at 22%, 55% and 100% |
| No error color | `red` and `red-dark` |
| Weights 700 for labels, 600 for meta | 600 for labels, 500 for meta |
| Full-color app logos | Black shapes with one accent shape |
| Colored, illustrated and cutout social posts | The six formats in Social posts |
