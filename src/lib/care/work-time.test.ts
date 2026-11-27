import { describe, expect, it } from 'vitest';
import { clampSeconds, isMissingSetup, timeSlice } from './work-time';
describe('work-time increments', () => {
  it('clamps invalid, negative, fractional and oversized increments', () => {
    expect([NaN, Infinity, -5, 2.9, 200].map(n => clampSeconds(n))).toEqual([0, 0, 0, 2, 120]);
  });
  it('counts only visible time and recent-input overlap', () => {
    expect(timeSlice(0, 60_000, 0, true)).toEqual({ open: 60, active: 60 });
    expect(timeSlice(60_000, 120_000, 30_000, true)).toEqual({ open: 60, active: 30 });
    expect(timeSlice(60_000, 120_000, 0, true)).toEqual({ open: 60, active: 0 });
    expect(timeSlice(0, 60_000, 0, false)).toEqual({ open: 0, active: 0 });
    expect(timeSlice(60_000, 60_000, 0, true)).toEqual({ open: 0, active: 0 });
    expect(timeSlice(0, 600_000, 0, true)).toEqual({ open: 120, active: 60 });
  });
  it('preserves subsecond activity for frequent input sampling', () => {
    expect(timeSlice(0, 250, 0, true)).toEqual({ open: 0.25, active: 0.25 });
  });
  it('recognizes each optional schema error', () => {
    for (const code of ['42P01', 'PGRST205', '42883', 'PGRST202']) expect(isMissingSetup({ code })).toBe(true);
    expect(isMissingSetup({ code: '42501' })).toBe(false);
  });
});
