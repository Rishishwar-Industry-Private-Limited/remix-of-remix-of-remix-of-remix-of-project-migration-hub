import { describe, expect, it } from 'vitest';
import { chartSince, collectionBySource, conversionByOwner, dailyRevenue, stageFunnel } from './charts';

describe('dailyRevenue', () => {
  const rows = [
    { owner_id: 'a', collected_on: '2026-11-23', amount: 1000, status: 'verified' },
    { owner_id: 'a', collected_on: '2026-11-23', amount: '500', status: 'unverified' },
    { owner_id: 'a', collected_on: '2026-11-22', amount: 700, status: 'rejected' },
    { owner_id: 'b', collected_on: '2026-11-22', amount: 300, status: 'verified' },
    { owner_id: 'a', collected_on: '2026-10-01', amount: 9999, status: 'verified' },
  ];
  it('makes one bar per day ending today and leaves rejected money out', () => {
    const d = dailyRevenue(rows, null, '2026-11-23', 7);
    expect(d).toHaveLength(7);
    expect(d[0]?.day).toBe('2026-11-17');
    expect(d[6]).toEqual({ day: '2026-11-23', verified: 1000, unverified: 500 });
    expect(d[5]).toEqual({ day: '2026-11-22', verified: 300, unverified: 0 });
  });
  it('counts only the chosen employees', () => {
    const d = dailyRevenue(rows, ['b'], '2026-11-23', 2);
    expect(d.map(r => r.verified)).toEqual([300, 0]);
  });
});

describe('conversionByOwner', () => {
  const lead = (owner_id: string | null, stage: string, created_at = '2026-11-20T10:00:00Z') => ({ owner_id, stage, source: 'education', created_at });
  it('divides Won leads by all leads, best rate first, unassigned skipped', () => {
    const r = conversionByOwner([lead('a', 'won'), lead('a', 'new'), lead('a', 'lost'), lead('a', 'won'), lead('b', 'won'), lead(null, 'won')]);
    expect(r).toEqual([{ owner_id: 'b', leads: 1, won: 1, rate: 100 }, { owner_id: 'a', leads: 4, won: 2, rate: 50 }]);
  });
  it('ignores leads before the chosen start day', () => {
    expect(conversionByOwner([lead('a', 'won', '2026-01-01T00:00:00Z'), lead('a', 'new')], '2026-11-01')).toEqual([{ owner_id: 'a', leads: 1, won: 0, rate: 0 }]);
  });
});

describe('collectionBySource', () => {
  it('adds only verified money per form, highest first', () => {
    const r = collectionBySource([
      { lead_id: 'l1', amount: 500, status: 'verified', collected_on: '2026-11-20', owner_id: 'a' },
      { lead_id: 'l2', amount: 2000, status: 'verified', collected_on: '2026-11-21', owner_id: 'a' },
      { lead_id: 'l1', amount: 400, status: 'unverified', collected_on: '2026-11-21', owner_id: 'a' },
      { lead_id: null, amount: 100, status: 'verified', collected_on: '2026-11-21', owner_id: 'a' },
    ], { l1: 'education', l2: 'programme' }, null);
    expect(r).toEqual([{ source: 'programme', amount: 2000, payments: 1 }, { source: 'education', amount: 500, payments: 1 }, { source: 'other', amount: 100, payments: 1 }]);
  });
});

describe('stageFunnel and chartSince', () => {
  it('counts leads per stage in pipeline order', () => {
    const l = (stage: string) => ({ owner_id: 'a', stage, source: 'x', created_at: '2026-11-20T00:00:00Z' });
    expect(stageFunnel([l('won'), l('new'), l('new')], ['new', 'won', 'lost'])).toEqual([{ stage: 'new', count: 2 }, { stage: 'won', count: 1 }, { stage: 'lost', count: 0 }]);
  });
  it('30 days back includes today', () => {
    expect(chartSince('2026-11-30', '30')).toBe('2026-11-01');
    expect(chartSince('2026-11-30', 'all')).toBe('');
  });
});
