import { describe, expect, it } from 'vitest';
import { revenueCards, revenueTotals, type RevenueMonitor } from './revenue-monitor';

const monitor: RevenueMonitor = {
  verified: 100000, unverified: 25000, total: 125000,
  refunds: 5000, expenses: 12000, payouts: 8000, deductions: 25000, net: 75000,
  counts: { verified: 12, unverified: 4, rejected: 2 }, by_source: [], by_person: [],
};

describe('revenue monitor totals', () => {
  it('adds verified and non-verified into the total revenue', () => {
    expect(revenueTotals(monitor).total).toBe(125000);
  });
  it('takes refunds, expenses and payouts out of verified revenue for the net figure', () => {
    const t = revenueTotals(monitor);
    expect(t.deductions).toBe(25000);
    expect(t.net).toBe(75000);
  });
  it('treats missing figures as zero instead of breaking the cards', () => {
    const empty = revenueTotals({ verified: null, unverified: null, refunds: null, expenses: null, payouts: null });
    expect(empty).toEqual({ verified: 0, unverified: 0, total: 0, deductions: 0, net: 0 });
  });
  it('shows the cards in the order Verified, Non-verified, Total, Paid out, Net', () => {
    expect(revenueCards(monitor).map(c => c.key)).toEqual(['verified', 'unverified', 'total', 'deductions', 'net']);
    expect(revenueCards(monitor).find(c => c.key === 'total')?.value).toBe(125000);
  });
});
