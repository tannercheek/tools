// Split — the rest timer's beep (SPEC §7: Web Audio, unlocked by the
// Start tap; DESIGN §7.14). Browsers only let a page make sound after a
// tap, so unlockSound() runs inside one: Start on Train, and every Log tap
// (that's the tap that starts a rest, and it covers a reload mid-session,
// when there was no Start). Everything fails silently: no Web Audio, no
// beep, and the visual change at zero still shows.

// A short two-tone beep: frequency (Hz), start and length (s) of each tone.
const TONES = Object.freeze([
  Object.freeze({ hz: 880, at: 0, length: 0.12 }),
  Object.freeze({ hz: 1320, at: 0.16, length: 0.18 }),
]);
const VOLUME = 0.4;
const FADE = 0.01;   // s, so a tone doesn't click on and off

let ctx = null;

export function unlockSound() {
  try {
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return;
    ctx ??= new AudioContext();
    // iOS suspends (or "interrupts") the context in the background; a tap
    // brings it back. A silent buffer played inside the tap unlocks it.
    if (ctx.state !== 'running') ctx.resume();
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    source.connect(ctx.destination);
    source.start();
  } catch { /* no sound */ }
}

export function beep() {
  try {
    if (!ctx) return;
    if (ctx.state !== 'running') ctx.resume();
    const t0 = ctx.currentTime;
    for (const { hz, at, length } of TONES) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0, t0 + at);
      gain.gain.linearRampToValueAtTime(VOLUME, t0 + at + FADE);
      gain.gain.setValueAtTime(VOLUME, t0 + at + length - FADE);
      gain.gain.linearRampToValueAtTime(0, t0 + at + length);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + length);
    }
  } catch { /* no sound */ }
}
