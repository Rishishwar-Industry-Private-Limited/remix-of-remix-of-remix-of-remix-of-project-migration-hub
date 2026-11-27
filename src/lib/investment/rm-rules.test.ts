import { describe, expect, it } from 'vitest';
import { canRmPerformAction, isTaskOverdue, matchInvestorsForStartup, sortWorkQueue } from './rm-rules';

describe('RM operations rules', () => {
  it('blocks prohibited RM actions unless admin', () => {
    expect(canRmPerformAction('award_jury_tag', false)).toBe(false);
    expect(canRmPerformAction('publish_without_admin', false)).toBe(false);
    expect(canRmPerformAction('reveal_investor_before_closure', false)).toBe(false);
    expect(canRmPerformAction('mark_payment_received', false)).toBe(false);
    expect(canRmPerformAction('recommend_jury', false)).toBe(true);
    expect(canRmPerformAction('forward_anonymous_offer', false)).toBe(true);
    expect(canRmPerformAction('award_jury_tag', true)).toBe(true);
  });

  it('detects overdue tasks and ignores completed or cancelled ones', () => {
    expect(isTaskOverdue('2026-11-20', 'in_progress', '2026-11-25')).toBe(true);
    expect(isTaskOverdue('2026-11-25', 'in_progress', '2026-11-25')).toBe(false);
    expect(isTaskOverdue('2026-11-20', 'completed', '2026-11-25')).toBe(false);
    expect(isTaskOverdue('2026-11-20', 'cancelled', '2026-11-25')).toBe(false);
  });

  it('sorts work queue by overdue first, then priority, then due date', () => {
    const sorted = sortWorkQueue(
      [
        { id: '1', priority: 'low', due_date: '2026-11-28', status: 'new' },
        { id: '2', priority: 'critical', due_date: '2026-11-26', status: 'in_progress' },
        { id: '3', priority: 'medium', due_date: '2026-11-20', status: 'waiting_startup' },
        { id: '4', priority: 'critical', due_date: '2026-11-19', status: 'completed' },
      ],
      '2026-11-25',
    );
    expect(sorted.map((x) => x.id)).toEqual(['3', '2', '1', '4']);
  });

  it('matches only verified investors and ranks industry + ticket fits highest', () => {
    const ranked = matchInvestorsForStartup(
      { industry: 'Climate Tech', funding_required: 2000000 },
      [
        { id: '1', investor_code: 'INV-1', full_name: 'Pending', kyc_status: 'pending', preferred_industries: ['Climate Tech'], min_ticket: 1000000, max_ticket: 5000000 },
        { id: '2', investor_code: 'INV-2', full_name: 'Verified General', kyc_status: 'verified', preferred_industries: ['Fintech'], min_ticket: 100000, max_ticket: 500000 },
        { id: '3', investor_code: 'INV-3', full_name: 'Verified Match', kyc_status: 'verified', preferred_industries: ['Climate Tech'], min_ticket: 1000000, max_ticket: 5000000 },
      ],
    );
    expect(ranked.map((r) => r.investor_code)).toEqual(['INV-3', 'INV-2']);
    expect(ranked[0]?.score).toBe(100);
  });
});