import { describe, expect, it } from 'vitest';
import { capTableSummary, fundingValuation } from './cap-table';

const holders = [
  { holder_name: 'Founder', holder_type: 'founder' as const, shares: 8000 },
  { holder_name: 'ESOP', holder_type: 'esop' as const, shares: 2000 },
];

describe('Startup cap table and valuation', () => {
  it('calculates current percentages and dilution after a new investment', () => {
    const result = capTableSummary(holders, 4_000_000, 1_000_000);
    expect(result.postMoney).toBe(5_000_000);
    expect(result.investorPercent).toBe(20);
    expect(result.holders[0]).toMatchObject({ currentPercent: 80, dilutedPercent: 64 });
    expect(result.holders[1]).toMatchObject({ currentPercent: 20, dilutedPercent: 16 });
  });
  it('keeps total diluted ownership including the new investor at 100%', () => {
    const result = capTableSummary(holders, 9_000_000, 1_000_000);
    expect(result.holders.reduce((sum, holder) => sum + holder.dilutedPercent, 0) + result.investorPercent).toBeCloseTo(100);
  });
  it('derives pre-money and post-money from funding demand and offered equity', () => {
    expect(fundingValuation(1_000_000, 10)).toEqual({ postMoney: 10_000_000, preMoney: 9_000_000 });
  });
  it('rejects missing holders, invalid shares and impossible equity', () => {
    expect(() => capTableSummary([], 100, 10)).toThrow('at least one');
    expect(() => capTableSummary([{ ...holders[0]!, shares: 0 }], 100, 10)).toThrow('positive shares');
    expect(fundingValuation(100, 0)).toBeNull();
    expect(fundingValuation(100, 100)).toBeNull();
  });
});
