/** Local-only rules. Quiet hours: 22:00–09:00 IST; meals have a 30-minute window. */
export const MINUTE = 60_000;
export function istClock(now: number) {
  const d = new Date(now + 330 * MINUTE);
  return { day: d.toISOString().slice(0, 10), minute: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
export const jokes = [
  'Meeting ka conclusion: ek aur meeting rakh lete hain! 😄',
  'Excel bhi kehta hai: life mein thoda SUM toh hona chahiye!',
  'Office plant sabse calm hai — uske bhi growth targets hain!',
  'Printer ka mood aur Monday ka traffic, dono unpredictable hain!',
  'Chai break: team bonding ka sabse tasty agenda!',
  'Calendar bola: mere paas dates hi dates hain, phir bhi busy hoon!',
  'Keyboard ki favourite exercise? Space bar!',
  'Mouse ne promotion maanga — bola, main toh roz click karta hoon!',
  'Spreadsheet ki party mein sab apni cells mein khush the!',
  'Wi-Fi strong ho ya weak, chai ka connection strong rehna chahiye!',
  'Office clock bhi punctual hai — kabhi overtime ka bill nahi bhejti!',
  'Coffee boli: main team ko grounds par support karti hoon!',
  'File ne folder se kaha: tumhare saath sab organised lagta hai!',
  'Laptop ko break chahiye tha, usne khud ko sleep mode de diya!',
  'Sticky note ki superpower? Har baat yaad dila dena!',
  'Monday ka plan: pehle chai, phir priorities ki chai-pe-charcha!',
  'Boss, aapki mehnat dekh ke coffee machine ne bhi overtime le liya ☕😂',
  'Ek call aur — kya pata agla customer aapka fan nikle! 📞✨',
  'Target ko itna pyaar do ki wo khud aapke paas chal ke aaye 💘🎯',
  'Kaam aisa karo ki Monday bhi aapse milne ko excited ho jaye! 😎',
  'Duniya kehti hai paise ped pe nahi ugte — par follow-up se zaroor ugte hain 🌱💰',
  'Aaj ke champion ka naam? Abhi likha nahi gaya… aapka ho sakta hai! 🏆',
  'Keyboard thak gaya, aap nahi! Chalo, ek aur lead ko khush karte hain 💪',
  'Salary ka secret mantra: Call karo, smile karo, close karo 😁',
] as const;
export const praise = [
  'Shabash boss! Aapki mehnat rang la rahi hai 🌟',
  'Kamaal kar diya! Team ko aap par proud hai 🙌',
  'Ek aur achha step — aise hi steadily aage badhte raho! 🎉',
  'Bahut badhiya! Aaj ki mehnat ko ek smile toh banti hai 😊',
];
export type Reminder = 'water' | 'break' | 'lunch' | 'snack' | 'dinner' | 'idle' | 'joke';
export type CareState = {
  day: string; waterMs: number; continuousMs: number; jokeMs: number;
  meals: Partial<Record<'lunch' | 'snack' | 'dinner', boolean>>;
  lastNudge: number; mutedDay?: string | undefined;
};
export function freshCare(now: number): CareState {
  return { day: istClock(now).day, waterMs: 0, continuousMs: 0, jokeMs: 0, meals: {}, lastNudge: 0 };
}
export function rollDay(state: CareState, now: number): CareState {
  return state.day === istClock(now).day ? state : { ...freshCare(now), mutedDay: state.mutedDay };
}
export function dueReminder(state: CareState, now: number, idleMs: number): Reminder | null {
  const s = rollDay(state, now), { day, minute } = istClock(now);
  if (s.mutedDay === day || minute < 9 * 60 || minute >= 22 * 60) return null;
  const meals = [['lunch', 810], ['snack', 1020], ['dinner', 1230]] as const;
  for (const [meal, at] of meals) if (!s.meals[meal] && minute >= at && minute < at + 30) return meal;
  if (s.waterMs >= 60 * MINUTE) return 'water';
  if (s.continuousMs >= 90 * MINUTE) return 'break';
  if (minute >= 600 && minute < 1140 && idleMs >= 20 * MINUTE && now - s.lastNudge >= 30 * MINUTE) return 'idle';
  if (s.jokeMs >= 60 * MINUTE) return 'joke';
  return null;
}
export function consumeReminder(state: CareState, kind: Reminder, now: number): CareState {
  const s = { ...rollDay(state, now), meals: { ...rollDay(state, now).meals } };
  if (kind === 'water') s.waterMs = 0;
  if (kind === 'break') s.continuousMs = 0;
  if (kind === 'joke') s.jokeMs = 0;
  if (kind === 'idle') s.lastNudge = now;
  if (kind === 'lunch' || kind === 'snack' || kind === 'dinner') s.meals[kind] = true;
  return s;
}
export function advanceCare(state: CareState, now: number, elapsed: number, idleMs: number): CareState {
  const s = rollDay(state, now);
  // A five-minute pause resets continuous work, never the hydration clock.
  const active = idleMs < MINUTE ? Math.max(0, Math.min(elapsed, 30_000)) : 0;
  return { ...s, waterMs: s.waterMs + active, jokeMs: s.jokeMs + active,
    continuousMs: idleMs >= 5 * MINUTE ? 0 : s.continuousMs + active };
}
export function randomLine(lines: readonly string[], random = Math.random) {
  return lines[Math.min(lines.length - 1, Math.floor(random() * lines.length))];
}
export function reminderText(kind: Reminder): string {
  const messages: Record<Exclude<Reminder, 'joke'>, string> = {
    water: 'Paani pi lo boss 💧 — insaan 60% paani hai, target 100% aapka hai!',
    break: '90 minute non-stop? Aap insaan ho ya robot? 🤖 5 minute stretch karo, phir dhamaka!',
    lunch: 'Lunch time! 🍱 Khaali pet deal close nahi hoti — pehle khaana, phir kamaana!',
    snack: 'Snack break 🍎 — energy full, phir follow-up ka full on show!',
    dinner: 'Aaj aapne kamaal kar diya 🌟 Dinner miss mat karna, kal phir dhoom machani hai!',
    idle: 'Hello? Kahan kho gaye? 👀 Ek chhota sa call kar lo — kaam bhi khush, target bhi khush!',
  };
  return (kind === 'joke' ? randomLine(jokes) : messages[kind]) ?? '';
}
/** Call only after the current person's new collection has been saved. No customer data. */
export function celebrateCollection(amount: number) {
  if (typeof window !== 'undefined' && Number.isFinite(amount) && amount > 0)
    window.dispatchEvent(new CustomEvent('riloyd:collection', { detail: { amount } }));
}
