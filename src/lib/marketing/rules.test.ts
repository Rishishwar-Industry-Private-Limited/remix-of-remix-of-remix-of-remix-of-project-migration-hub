import { describe, expect, it } from 'vitest';
import { addDays, addMonths, approvalMinutesLeft, campaignMetrics, canApprove, canClaimSlots, canPlanCalendar, captionFor, countdownText, monthGrid, opensSupportTicket, overLimit, posterFooter, slotStatus, weekDays } from './rules';

describe('marketing calendar colours', () => {
  it('is grey when no post is linked and ignores rejected posts', () => {
    expect(slotStatus([])).toBe('empty');
    expect(slotStatus([{ status: 'rejected' }])).toBe('empty');
  });
  it('is yellow for drafts / submitted, green when approved, blue when approved with a time', () => {
    expect(slotStatus([{ status: 'submitted' }])).toBe('draft');
    expect(slotStatus([{ status: 'draft' }, { status: 'approved' }])).toBe('approved');
    expect(slotStatus([{ status: 'approved', scheduled_at: '2026-12-01T04:30:00Z' }])).toBe('scheduled');
    expect(slotStatus([{ status: 'approved', scheduled_at: 'x' }, { status: 'published' }])).toBe('published');
  });
  it('builds a Monday-first month grid', () => {
    const g = monthGrid('2026-12-15');
    expect(g.length % 7).toBe(0);
    expect(g[0]).toBeNull(); // 1 Dec 2026 is a Tuesday
    expect(g[1]).toBe('2026-12-01');
    expect(g.filter(Boolean)).toHaveLength(31);
    expect(weekDays('2026-12-03')[0]).toBe('2026-11-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addMonths('2026-12-20', 1)).toBe('2027-01-01');
  });
});

describe('approval rules', () => {
  it('only the Marketing Manager (or Admin) approves and plans the calendar; content staff claim slots', () => {
    const asm = { manager: false, staff: false, team: true };
    const writer = { manager: false, staff: true, team: true };
    const manager = { manager: true, staff: true, team: true };
    expect(canApprove(asm)).toBe(false);
    expect(canApprove(writer)).toBe(false);
    expect(canApprove(manager)).toBe(true);
    expect(canPlanCalendar(writer)).toBe(false);
    expect(canClaimSlots(writer)).toBe(true);
    expect(canClaimSlots(asm)).toBe(false);
  });
  it('gives the manager 24 hours to decide', () => {
    const now = new Date('2026-12-02T10:00:00Z');
    expect(approvalMinutesLeft('2026-12-02T09:00:00Z', now)).toBe(23 * 60);
    expect(countdownText(approvalMinutesLeft('2026-12-01T08:00:00Z', now))).toBe('2h 0m overdue');
  });
});

describe('platform captions', () => {
  it('uses a platform variant when written, otherwise the main caption and hashtags', () => {
    const post = { caption: 'Main', hashtags: '#riloyd', variants: { x: { caption: 'Short for X' } } };
    expect(captionFor(post, 'x')).toBe('Short for X\n\n#riloyd');
    expect(captionFor(post, 'linkedin')).toBe('Main\n\n#riloyd');
  });
  it('flags X posts over 280 characters', () => {
    expect(overLimit('x', 'a'.repeat(281))).toBe(1);
    expect(overLimit('instagram', 'a'.repeat(281))).toBe(0);
  });
});

describe('campaign ROI', () => {
  it('measures cost per lead and return on ad spend from verified revenue', () => {
    const m = campaignMetrics({ spend: 10000, budget: 20000, target_leads: 100 }, { leads: 50, won: 5, revenue: 45000 });
    expect(m.costPerLead).toBe(200);
    expect(m.roas).toBe(4.5);
    expect(m.budgetUsedPct).toBe(50);
    expect(m.leadTargetPct).toBe(50);
    expect(m.conversionPct).toBe(10);
    expect(campaignMetrics({ spend: 0, budget: 0, target_leads: 0 }, { leads: 0, won: 0, revenue: 0 }).roas).toBeNull();
  });
});

describe('reviews and posters', () => {
  it('opens a Support ticket only for 1★ and 2★ reviews', () => {
    expect(opensSupportTicket(1)).toBe(true);
    expect(opensSupportTicket(2)).toBe(true);
    expect(opensSupportTicket(3)).toBe(false);
  });
  it('prints name, mobile and referral code on the poster footer, skipping blanks', () => {
    expect(posterFooter({ name: 'Asha Verma', mobile: '9876543210', code: 'ril0007' })).toEqual(['Asha Verma', 'Call / WhatsApp: 9876543210', 'Referral code: RIL0007']);
    expect(posterFooter({ name: 'Asha', mobile: '', code: '' })).toEqual(['Asha']);
  });
});
