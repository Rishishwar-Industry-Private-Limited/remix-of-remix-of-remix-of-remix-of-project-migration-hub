import { describe, expect, it } from 'vitest';
import { claimDaysLeft, claimWindowOpen, formTeam, isWaitingLead, isWebsiteLead, websiteRevenue } from './form-routing';

describe('every form reaches its own team', () => {
  it('contact page messages and support tickets go to Support', () => {
    expect(formTeam('contact_submissions', { enquiry_kind: 'contact' })).toBe('support');
    expect(formTeam('customer_tickets', {})).toBe('support');
    expect(formTeam('foundation_submissions', { kind: 'contact' })).toBe('support');
  });
  it('volunteer applications go to HR', () => {
    expect(formTeam('contact_submissions', { enquiry_kind: 'volunteer' })).toBe('hr');
    expect(formTeam('foundation_submissions', { kind: 'volunteer' })).toBe('hr');
  });
  it('Foundation partnership enquiries go to Marketing', () => {
    expect(formTeam('foundation_submissions', { kind: 'partner' })).toBe('marketing');
  });
  it('Our Services enquiries and paid programme forms are Sales leads', () => {
    expect(formTeam('contact_submissions', { enquiry_kind: 'service' })).toBe('sales');
    expect(formTeam('education_support_registrations', {})).toBe('sales');
    expect(formTeam('registration_applications', { category: 'funding' })).toBe('sales');
  });
  it('a referral code sends the form to the referrer even for HR or Marketing forms', () => {
    expect(formTeam('contact_submissions', { enquiry_kind: 'volunteer' }, 'emp-1')).toBe('sales');
    expect(formTeam('foundation_submissions', { kind: 'partner' }, 'emp-1')).toBe('sales');
  });
});

describe('7-day claim window', () => {
  const now = new Date('2026-11-24T12:00:00Z');
  it('a lead from just under 7 days ago can still be claimed with 1 day left', () => {
    expect(claimWindowOpen('2026-11-17T13:00:00Z', now)).toBe(true);
    expect(claimDaysLeft('2026-11-17T13:00:00Z', now)).toBe(1);
  });
  it('a lead older than 7 days can no longer be claimed', () => {
    expect(claimWindowOpen('2026-11-17T11:00:00Z', now)).toBe(false);
    expect(claimDaysLeft('2026-11-17T11:00:00Z', now)).toBe(0);
  });
  it('a moved lead is a Website lead, not waiting', () => {
    const l = { owner_id: null, website_lead_at: '2026-11-24T10:00:00Z' };
    expect(isWebsiteLead(l)).toBe(true);
    expect(isWaitingLead(l)).toBe(false);
    expect(isWaitingLead({ owner_id: null, website_lead_at: null })).toBe(true);
  });
  it('only payments on Website leads count as Website revenue', () => {
    const pays = [{ lead_id: 'w', amount: 599, paid_on: '2026-11-20' }, { lead_id: 'x', amount: 249, paid_on: '2026-11-20' }, { lead_id: 'w', amount: 149, paid_on: '2026-10-02' }];
    expect(websiteRevenue(pays, new Set(['w']), '2026-11')).toEqual({ amount: 599, count: 1 });
  });
});
