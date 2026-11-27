import { describe, expect, it } from 'vitest';
import { canEndEyeBreak, eyeBreakDue, eyeBreakSecondsLeft } from './eye-break';

describe('eye break', () => {
  it('is due after 5 minutes of screen time, not before', () => {
    expect(eyeBreakDue(4 * 60_000 + 59_000)).toBe(false);
    expect(eyeBreakDue(5 * 60_000)).toBe(true);
  });
  it('cannot be closed before 3 seconds', () => {
    expect(canEndEyeBreak(1000, 3999)).toBe(false);
    expect(canEndEyeBreak(1000, 4000)).toBe(true);
    expect(eyeBreakSecondsLeft(1000, 1000)).toBe(3);
    expect(eyeBreakSecondsLeft(1000, 4500)).toBe(0);
  });
});
