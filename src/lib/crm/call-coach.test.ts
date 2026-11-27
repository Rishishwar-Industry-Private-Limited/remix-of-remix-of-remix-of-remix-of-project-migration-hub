import { describe, expect, it } from 'vitest';
import { activityBody, callCoachInputSchema, followUpDate, followUpPriority, safeCoachText } from './call-coach';

describe('call notes AI helper rules', () => {
  it('accepts lead information alongside conversation notes', () => {
    const input = callCoachInputSchema.parse({ leadDetails: 'Needs manpower, decision due Friday', notes: 'Asked for a proposal and prefers email' });
    expect(input.leadDetails).toBe('Needs manpower, decision due Friday');
    expect(input.notes).toBe('Asked for a proposal and prefers email');
    expect(callCoachInputSchema.safeParse({ leadDetails: 'x'.repeat(2001), notes: input.notes }).success).toBe(false);
  });
  it('removes contact identifiers in free-text AI context without removing prices', () => {
    expect(safeCoachText('Email ravi@example.com, call +91 98765 43210; budget INR 5000')).toBe('Email [email removed], call [number removed]; budget INR 5000');
    expect(safeCoachText('Follow up on 2026-11-25')).toBe('Follow up on 2026-11-25');
  });
  it('saves the reviewed follow-up draft with the conversation', () => {
    expect(activityBody('Asked about timing', { summary: 'Needs dates', nextStep: 'Confirm availability' }, 'We will confirm tomorrow.')).toBe('Asked about timing\n\nSummary: Needs dates\nNext step: Confirm availability\nFollow-up draft: We will confirm tomorrow.');
  });
  it('follow-up date counts days from today and caps at 30', () => {
    expect(followUpDate('2026-11-28', 3)).toBe('2026-12-01');
    expect(followUpDate('2026-11-17', 0)).toBe('2026-11-17');
    expect(followUpDate('2026-11-17', 90)).toBe('2026-12-17');
  });
  it('hot leads get a high-priority follow-up, others normal', () => {
    expect(followUpPriority('hot')).toBe('high');
    expect(followUpPriority('warm')).toBe('normal');
    expect(followUpPriority('cold')).toBe('normal');
  });
  it('rejects notes shorter than 15 characters', () => {
    expect(callCoachInputSchema.safeParse({ notes: 'too short' }).success).toBe(false);
    expect(callCoachInputSchema.safeParse({ notes: 'Customer wants a proposal by Friday' }).success).toBe(true);
  });
  it('saved activity keeps the BDE notes first and fits the 3000-character limit', () => {
    const body = activityBody('x'.repeat(3500), { summary: 's', nextStep: 'n' });
    expect(body.startsWith('xxx')).toBe(true); expect(body.length).toBe(3000);
    expect(activityBody('Spoke to Ravi', { summary: 'Interested', nextStep: 'Send deck' })).toBe('Spoke to Ravi\n\nSummary: Interested\nNext step: Send deck');
  });
});
