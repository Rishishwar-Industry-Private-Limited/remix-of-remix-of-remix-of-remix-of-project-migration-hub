import { describe, expect, it } from 'vitest';
import { periodRanges, revenuePeriods } from './revenue-periods';

describe('revenue periods', () => {
  it('week starts on Monday', () => { expect(periodRanges('2026-11-20').week).toEqual(['2026-11-16', '2026-11-20']); });
  it('splits verified and unverified, ignores rejected', () => {
    const rows = [
      { owner_id: 'a', collected_on: '2026-11-20', amount: 500, status: 'verified' },
      { owner_id: 'a', collected_on: '2026-11-20', amount: 300, status: 'unverified' },
      { owner_id: 'a', collected_on: '2026-11-19', amount: 200, status: 'verified' },
      { owner_id: 'a', collected_on: '2026-11-02', amount: 900, status: 'rejected' },
    ];
    const p = revenuePeriods(rows, ['a'], '2026-11-20');
    expect(p[0]).toEqual({ key: 'today', verified: 500, unverified: 300, unverifiedCount: 1 });
    expect(p[1]?.verified).toBe(200);
    expect(p[3]).toEqual({ key: 'month', verified: 700, unverified: 300, unverifiedCount: 1 });
  });
});
