import { describe, expect, it } from 'vitest';
import { buildDailyStats, canSeeDailySummary } from './daily-summary';

describe('daily collection summary', () => {
  it('is only for sales managers and admin', () => {
    for (const r of ['admin', 'BDM', 'ASM', 'SM', 'SSM']) expect(canSeeDailySummary(r)).toBe(true);
    for (const r of ['BDE', 'support', 'JBDE', null]) expect(canSeeDailySummary(r)).toBe(false);
  });
  it('totals only the team and only that day', () => {
    const team = [{ id: 'a', name: 'Asha', role: 'BDE' }, { id: 'b', name: 'Ravi', role: 'BDE' }];
    const rows = [
      { owner_id: 'a', amount: 5000, status: 'verified', mode: 'upi', collected_on: '2026-11-18' },
      { owner_id: 'b', amount: '2000', status: 'unverified', mode: 'cash', collected_on: '2026-11-18' },
      { owner_id: 'b', amount: 900, status: 'rejected', mode: 'cash', collected_on: '2026-11-18' },
      { owner_id: 'x', amount: 9999, status: 'verified', mode: 'upi', collected_on: '2026-11-18' },
      { owner_id: 'a', amount: 3000, status: 'verified', mode: 'upi', collected_on: '2026-11-17' },
    ];
    const s = buildDailyStats(rows, '2026-11-18', '2026-11-17', team);
    expect(s.verified).toBe(5000);
    expect(s.unverified).toBe(2000);
    expect(s.rejected).toBe(900);
    expect(s.yesterdayVerified).toBe(3000);
    expect(s.activeSellers).toBe(2);
    expect(s.byMode).toEqual({ upi: 5000, cash: 2000 });
  });
});
