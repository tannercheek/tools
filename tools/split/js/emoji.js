// Split — a workout's emoji (SPEC §3 Train, docs/Playful-design-system.md,
// Emoji tiles). Pure. A chosen one is stored on the workout; the default is
// worked out from the plan each time and never stored.

export const WORKOUT_EMOJI = Object.freeze({
  lifting: '💪', legs: '🦵', cardio: '🏃', longRun: '👟',
});

// The emoji to show: the chosen one, else the default. Blank while the
// library loads (no exercises yet) and there's no chosen one.
export function workoutEmoji(workout, exercises) {
  return workout.emoji ?? (exercises ? defaultEmoji(workout, exercises) : '');
}

// Cardio only: the runner, or the shoe when its name says it's a long one.
// Otherwise the leg when most of its strength exercises are lower body, else
// the arm. An exercise that isn't known counts as upper body.
//   exercises: Map of exercise id → exercise (library + custom)
export function defaultEmoji(workout, exercises) {
  const planned = workout.slots.map((slot) => exercises.get(slot.exerciseId));
  const strength = planned.filter((exercise) => exercise?.kind !== 'cardio');
  if (planned.length > 0 && strength.length === 0) {
    return /\blong\b/i.test(workout.name) ? WORKOUT_EMOJI.longRun : WORKOUT_EMOJI.cardio;
  }
  const lower = strength.filter((exercise) => exercise?.region === 'lower').length;
  return lower > strength.length / 2 ? WORKOUT_EMOJI.legs : WORKOUT_EMOJI.lifting;
}

// ── Reading typed emoji ─────────────────────────────────────────────

// One picture, with its emoji style mark (U+FE0F) or skin tone if it has
// one. Extended_Pictographic also covers symbols that aren't emoji, so it
// has to be an emoji too, or a code this browser doesn't know yet (\p{Cn}):
// an emoji newer than the browser, from a newer phone's backup, still counts.
const PICTURE = String.raw`(?=\p{Emoji}|\p{Cn})\p{Extended_Pictographic}(?!\uFE0E)(?:\uFE0F|\p{Emoji_Modifier})?`;

// One emoji, as one symbol on screen: a flag, a keycap (1️⃣), or a picture,
// with the tags of a region's flag, or several joined into one (U+200D).
const EMOJI = String.raw`\p{Regional_Indicator}{2}|[0-9#*]\uFE0F\u20E3`
  + String.raw`|${PICTURE}(?:[\u{E0020}-\u{E007E}]+\u{E007F})?(?:\u200D${PICTURE})*`;

// "☺" and "❤" alone are drawn as text unless marked as emoji.
const TEXT_STYLE = /^(?=\p{Emoji})\P{Emoji_Presentation}$/u;

function emojiIn(text) {
  return [...String(text ?? '').matchAll(new RegExp(EMOJI, 'gu'))]
    .map(([emoji]) => (TEXT_STYLE.test(emoji) ? `${emoji}\uFE0F` : emoji));
}

// The first emoji in some text, or null. Letters and digits never count.
export function readEmoji(text) {
  return emojiIn(text)[0] ?? null;
}

// Whether a value is exactly one emoji, and nothing else.
export function isEmoji(value) {
  return typeof value === 'string' && value !== '' && readEmoji(value) === value;
}

// The emoji typed into a field that opened with `shown` in it, or null when
// there isn't one yet. The one it opened with only counts when it's all
// there is: typed again over itself.
export function typedEmoji(text, shown) {
  const found = emojiIn(text);
  const at = found.indexOf(shown);
  if (at !== -1 && text.trim() !== shown) found.splice(at, 1);
  return found[0] ?? null;
}
