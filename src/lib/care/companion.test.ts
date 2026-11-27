import { describe, expect, it } from 'vitest';
import { MINUTE as M, advanceCare, consumeReminder, dueReminder, freshCare, istClock, jokes } from './companion';
const at = (time: string, day = '2026-11-23') => Date.parse(`${day}T${time}:00+05:30`);
describe('care rules (IST)', () => {
  it('water is due at 60 minutes, not 59', () => {
    const n = at('11:00'), s = freshCare(n);
    expect(dueReminder({ ...s, waterMs: 59 * M }, n, 0)).toBeNull();
    expect(dueReminder({ ...s, waterMs: 60 * M }, n, 0)).toBe('water');
    expect(dueReminder(consumeReminder(s, 'water', n), n, 0)).toBeNull();
  });
  it('break is due at 90 continuous minutes and resets on a five-minute pause', () => {
    const n = at('11:00'), s = freshCare(n);
    expect(dueReminder({ ...s, continuousMs: 89 * M }, n, 0)).toBeNull();
    expect(dueReminder({ ...s, continuousMs: 90 * M }, n, 0)).toBe('break');
    expect(advanceCare({ ...s, continuousMs: 90 * M }, n, 1000, 5 * M).continuousMs).toBe(0);
  });
  for (const [time, meal] of [['13:30', 'lunch'], ['17:00', 'snack'], ['20:30', 'dinner']] as const) {
    it(`${meal} at ${time}, once per IST day`, () => {
      const n = at(time), s = freshCare(n);
      expect(dueReminder(s, n, 0)).toBe(meal);
      const consumed = consumeReminder(s, meal, n);
      expect(dueReminder(consumed, n + M, 0)).toBeNull();
      expect(dueReminder(consumed, at(time, '2026-11-24'), 0)).toBe(meal);
      expect(dueReminder(s, n - M, 0)).toBeNull();
    });
  }
  it('requires 20 minutes idle, then a full 30 minute nudge gap during 10–19 only', () => {
    const n = at('11:00'), s = freshCare(n);
    expect(dueReminder(s, n, 19 * M)).toBeNull();
    expect(dueReminder(s, n, 20 * M)).toBe('idle');
    const used = consumeReminder(s, 'idle', n);
    expect(dueReminder(used, n + 29 * M, 60 * M)).toBeNull();
    expect(dueReminder(used, n + 30 * M, 60 * M)).toBe('idle');
    expect(dueReminder(s, at('09:59'), 20 * M)).toBeNull();
    expect(dueReminder(s, at('19:00'), 20 * M)).toBeNull();
  });
  it('respects quiet hours and today-only mute', () => {
    const n = at('11:00'), s = { ...freshCare(n), waterMs: 60 * M };
    expect(dueReminder(s, at('08:59'), 0)).toBeNull();
    expect(dueReminder(s, at('22:00'), 0)).toBeNull();
    expect(dueReminder({ ...s, mutedDay: istClock(n).day }, n, 0)).toBeNull();
    expect(dueReminder({ ...s, mutedDay: istClock(n).day }, at('13:30', '2026-11-24'), 0)).toBe('lunch');
  });
  it('has 15+ clean jokes and waits one hour between jokes', () => {
    const n = at('12:00'), s = freshCare(n);
    expect(jokes.length).toBeGreaterThanOrEqual(15);
    expect(dueReminder({ ...s, jokeMs: 59 * M }, n, 0)).toBeNull();
    expect(dueReminder({ ...s, jokeMs: 60 * M }, n, 0)).toBe('joke');
    expect(dueReminder(consumeReminder(s, 'joke', n), n, 0)).toBeNull();
  });
});
