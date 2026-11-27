import { describe, expect, it } from 'vitest';
import { repMetrics, teamQuestionSchema } from './team-insights';
const leads = [
  { owner_id: 'a', stage: 'won', amount: 6000, created_at: '2026-11-02', updated_at: '2026-11-10', next_follow_up: null },
  { owner_id: 'a', stage: 'lost', amount: 0, created_at: '2026-11-03', updated_at: '2026-11-11', next_follow_up: null },
  { owner_id: 'a', stage: 'new', amount: 0, created_at: '2026-11-05', updated_at: '2026-11-05', next_follow_up: '2026-11-20' },
  { owner_id: 'b', stage: 'won', amount: 9000, created_at: '2026-10-01', updated_at: '2026-10-09', next_follow_up: null },
];
describe('team insight metrics', () => {
  it('counts revenue, attainment and conversion for the chosen month', () => {
    const m = repMetrics('a', 'Asha', 'BDE', '2026-11', '2026-11-26', leads, [{ actor_id: 'a', kind: 'call', created_at: '2026-11-04' }], [{ owner_id: 'a', month: '2026-11-01', revenue_target: 12000 }]);
    expect(m).toMatchObject({ leads: 3, won: 1, lost: 1, revenue: 6000, attainmentPct: 50, conversionPct: 50, calls: 1, overdueFollowUps: 1 });
  });
  it('leaves attainment empty when no target is set', () => expect(repMetrics('b', 'B', 'BDE', '2026-11', '2026-11-26', leads, [], []).attainmentPct).toBeNull());
  it('rejects empty questions', () => expect(teamQuestionSchema.safeParse({ question: ' ', month: '2026-11' }).success).toBe(false));
});
