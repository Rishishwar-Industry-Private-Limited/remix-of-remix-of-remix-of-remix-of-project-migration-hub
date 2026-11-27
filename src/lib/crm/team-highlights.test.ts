import { describe, expect, it } from 'vitest';
import { teamHighlights } from './team-highlights';

const base = { today: '2026-11-24', name: (id: string) => ({ a: 'Asha', b: 'Bala' })[id] ?? id, leads: [], activities: [] };
describe('team highlights', () => {
  it('shows only team members and only today', () => {
    const h = teamHighlights({ ...base, ids: ['a'], collections: [
      { owner_id: 'a', amount: 5000, status: 'verified', collected_on: '2026-11-24' },
      { owner_id: 'a', amount: 9000, status: 'verified', collected_on: '2026-11-23' },
      { owner_id: 'b', amount: 7000, status: 'verified', collected_on: '2026-11-24' },
    ] });
    expect(h).toHaveLength(1);
    expect(h[0]!.who).toBe('Asha');
    expect(h[0]!.text).toContain('₹5,000');
  });
  it('never lists rejected payments', () => {
    const h = teamHighlights({ ...base, ids: ['a'], collections: [{ owner_id: 'a', amount: 5000, status: 'rejected', collected_on: '2026-11-24' }] });
    expect(h).toHaveLength(0);
  });
  it('counts today calls per person (India day)', () => {
    const h = teamHighlights({ ...base, ids: ['b'], collections: [], activities: [
      { owner_id: 'b', kind: 'call', created_at: '2026-11-24T05:00:00Z' }, { owner_id: 'b', kind: 'call', created_at: '2026-11-24T06:00:00Z' }, { owner_id: 'b', kind: 'note', created_at: '2026-11-24T06:00:00Z' },
    ] });
    expect(h[0]!.text).toBe('made 2 calls today');
  });
});
