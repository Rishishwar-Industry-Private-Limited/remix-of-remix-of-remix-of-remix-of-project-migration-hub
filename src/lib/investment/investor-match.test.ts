import { describe, expect, it } from 'vitest';
import { resolveInvestorPicks, ticketFits } from './investor-match';

const list = ['A', 'B', 'C'];
describe('investor match', () => {
  it('drops unknown labels and repeats', () => {
    const r = resolveInvestorPicks([{ investor: 'I9', score: 90, reasons: [], concerns: '' }, { investor: 'I2', score: 70, reasons: ['x'], concerns: '' }, { investor: 'I2', score: 60, reasons: [], concerns: '' }], list);
    expect(r.map(p => p.item)).toEqual(['B']);
  });
  it('clamps scores to 0-100 and sorts best first', () => {
    const r = resolveInvestorPicks([{ investor: 'I1', score: 40, reasons: [], concerns: '' }, { investor: 'I3', score: 150, reasons: [], concerns: '' }], list);
    expect(r.map(p => [p.item, p.score])).toEqual([['C', 100], ['A', 40]]);
  });
  it('amount inside ticket range fits', () => expect(ticketFits(5_000_000, 1_000_000, 10_000_000)).toBe(true));
  it('amount above max ticket does not fit', () => expect(ticketFits(20_000_000, 1_000_000, 10_000_000)).toBe(false));
  it('zero limits mean no limit', () => expect(ticketFits(1, 0, 0)).toBe(true));
});
