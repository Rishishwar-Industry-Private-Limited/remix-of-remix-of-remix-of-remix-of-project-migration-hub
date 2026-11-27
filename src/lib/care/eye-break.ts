// Eye break: after every 5 minutes of dashboard time on screen, a short fun pop-up asks the employee to rest
// their eyes. It stays at least 3 seconds; only then can the employee close it themselves.
export const EYE_BREAK_EVERY_MS = 5 * 60_000;
export const EYE_BREAK_MIN_MS = 3_000;

/** Screen time since the last break reaches 5 minutes → a break is due. */
export const eyeBreakDue = (visibleSinceBreakMs: number) => visibleSinceBreakMs >= EYE_BREAK_EVERY_MS;
/** The close button unlocks only after 3 seconds of the break. */
export const canEndEyeBreak = (shownAt: number, now: number) => now - shownAt >= EYE_BREAK_MIN_MS;
/** Whole seconds left before the break can be closed (0 = can close). */
export const eyeBreakSecondsLeft = (shownAt: number, now: number) => Math.max(0, Math.ceil((EYE_BREAK_MIN_MS - (now - shownAt)) / 1000));

export const eyeBreakTips = [
  'Aankhein band karo aur 3 tak gino… 1… 2… 3 😌',
  'Door kisi cheez ko dekho — khidki, deewar, ya chai ka cup ☕',
  'Palkein 10 baar jhapkao — aankhon ka mini gym 💪👀',
  'Gol gol aankhein ghumao, jaise screen saver 🌀',
  'Kandhe upar-neeche karo, gardan dheere se ghumao 🙆',
];
export const pickTip = (n: number) => eyeBreakTips[Math.abs(Math.floor(n)) % eyeBreakTips.length]!;
