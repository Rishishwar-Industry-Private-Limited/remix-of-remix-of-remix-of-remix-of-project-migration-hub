import { describe, expect, it } from 'vitest';
import { sqlUpdates, updateStatus } from './setup-updates';
describe('SQL update status', () => {
  it('lists all four updates', () => expect(sqlUpdates).toHaveLength(4));
  it('marks an update installed only when every object exists', () => {
    const all = sqlUpdates.flatMap(u => [...u.functions]), trg = sqlUpdates.flatMap(u => [...u.triggers]);
    expect(updateStatus(all, trg).every(s => s.installed)).toBe(true);
    const r = updateStatus(all.filter(f => f !== 'crm_role_leaderboard'), trg);
    expect(r[2]).toMatchObject({ installed: false, missing: ['crm_role_leaderboard'] });
    expect(r[0]!.installed).toBe(true);
  });
  it('reports missing triggers', () => expect(updateStatus([], [])[0]!.missing).toContain('collection_won'));
});
