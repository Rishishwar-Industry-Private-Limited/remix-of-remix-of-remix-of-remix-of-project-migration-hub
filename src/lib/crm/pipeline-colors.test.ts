import { describe, expect, it } from 'vitest';
import { leadTone, lostReasonNote, lostReasonOf } from './pipeline-colors';
const base = { amount: 20000, nextFollowUp: null, pay: 'none' as const, verifiedRevenue: 0, hasActivity: false, today: '2026-11-24' };
describe('pipeline colour codes', () => {
  it('Lost with a rejected payment shows Payment rejected', () => { expect(leadTone({ ...base, stage: 'lost', pay: 'rejected' })).toBe('lost-payment'); });
  it('Lost with no calls or notes shows Never reached; with notes, Dropped after talks', () => {
    expect(leadTone({ ...base, stage: 'lost' })).toBe('lost-unreached');
    expect(leadTone({ ...base, stage: 'lost', hasActivity: true })).toBe('lost-dropped');
  });
  it('Won with ₹50,000 or more verified is High revenue', () => { expect(leadTone({ ...base, stage: 'won', amount: 80000, verifiedRevenue: 50000 })).toBe('won-high'); });
  it('Won paid below the lead amount is Part paid, otherwise Fully paid', () => {
    expect(leadTone({ ...base, stage: 'won', verifiedRevenue: 5000 })).toBe('won-part');
    expect(leadTone({ ...base, stage: 'won', verifiedRevenue: 20000 })).toBe('won-full');
  });
  it('Proposal: payment waiting beats follow-up; overdue only when the date has passed', () => {
    expect(leadTone({ ...base, stage: 'proposal', pay: 'unverified', nextFollowUp: '2026-11-01' })).toBe('prop-payment');
    expect(leadTone({ ...base, stage: 'proposal', nextFollowUp: '2026-11-23' })).toBe('prop-overdue');
    expect(leadTone({ ...base, stage: 'proposal', nextFollowUp: '2026-11-24' })).toBe('prop-scheduled');
    expect(leadTone({ ...base, stage: 'proposal' })).toBe('prop-none');
  });
  it('New, Contacted and Qualified stay plain', () => { expect(leadTone({ ...base, stage: 'new' })).toBeNull(); });
});

describe('lost reason picked by the team', () => {
  it('reads back the newest reason for that lead only', () => {
    const acts = [{ lead_id: 'a', body: lostReasonNote('Price too high', 'wanted 20% off') }, { lead_id: 'a', body: lostReasonNote('Not interested', '') }, { lead_id: 'b', body: lostReasonNote('Chose a competitor', '') }];
    expect(lostReasonOf(acts, 'a')).toBe('Price too high');
    expect(lostReasonOf(acts, 'c')).toBeNull();
  });
});
