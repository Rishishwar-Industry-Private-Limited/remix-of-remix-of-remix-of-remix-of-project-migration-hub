import { describe, expect, it } from 'vitest';
import { formOverview, overviewRevenueRows, supportOverview, volunteerOverview } from './overview';
import { revenuePeriods } from './revenue-periods';

const today = '2026-11-23';
const ticket = { id: 't1', enquiry_lead_id: 'l1', created_at: '2026-11-22T20:00:00Z', status: 'open', first_response_at: null, resolved_at: null };
describe('CRM overview sections', () => {
  it('includes credited volunteer and company unassigned payments in the four verified revenue periods without counting unverified', () => {
    const rows = overviewRevenueRows([
      { owner_id: 'a', amount: 100, collected_on: today, status: 'verified' },
      { owner_id: 'a', amount: 900, collected_on: today, status: 'unverified' },
      { owner_id: 'a', amount: 50, collected_on: '2026-11-22', status: 'verified' },
    ], [{ employee_id: 'a', day: today, revenue: 20, forms: 1 }],
    [{ source: 'education', record_id: 'r', lead_id: null, lead_title: '', payer: '', reference: '', amount: 30, paid_on: today }], true);
    expect(revenuePeriods(rows, null, today).map(r => r.verified)).toEqual([150, 50, 150, 200]);
    expect(revenuePeriods(rows, ['a'], today)[0]?.verified).toBe(120);
  });
  it('computes six Support metrics from recorded timestamps and excludes resolved tickets from pending contact', () => {
    expect(supportOverview([ticket,
      { ...ticket, id: 't2', created_at: '2026-11-22T10:00:00Z', status: 'in_progress', first_response_at: '2026-11-22T11:00:00Z' },
      { ...ticket, id: 't3', status: 'resolved', resolved_at: '2026-11-22T21:00:00Z' },
    ], today)).toEqual({ today: 2, yesterday: 1, open: 2, inProgress: 1, resolvedToday: 1, contactPending: 1 });
  });
  it('counts each form today/yesterday and only recorded Support contact, not assignment or a sales call', () => {
    const leads = [{ id: 'l1', source: 'education', created_at: ticket.created_at }, { id: 'l2', source: 'education', created_at: '2026-11-22T10:00:00Z' }];
    expect(formOverview(leads, [ticket, { ...ticket, id: 't2', enquiry_lead_id: 'l2', first_response_at: ticket.created_at }], today, ['education'])[0])
      .toEqual({ source: 'education', total: 2, today: 1, yesterday: 1, contacted: 1, pending: 1, tracked: 2 });
    expect(formOverview(leads, null, today, ['education'])[0]?.contacted).toBeNull();
  });
  it('shows four Volunteer metrics using India days and active status', () => {
    expect(volunteerOverview([{ status: 'active', created_at: ticket.created_at }, { status: 'pending', created_at: '2026-11-22T10:00:00Z' }], today))
      .toEqual({ total: 2, active: 1, today: 1, yesterday: 1 });
  });
});
import { overviewRevenueRows as rowsFor } from './overview';
import { revenuePeriods as periodsFor } from './revenue-periods';
describe('unverified form payments in revenue cards', () => {
  it('counts a waiting form payment as unverified with its count, never as verified', () => {
    const rows = rowsFor([{ owner_id: 'u1', collected_on: '2026-11-23', amount: 500, status: 'unverified' }], [], [], false,
      [{ lead_id: 'l1', owner_id: 'u1', amount: 1200, collected_on: '2026-11-23', reference: 'TXN9' }, { lead_id: 'l2', owner_id: null, amount: 900, collected_on: '2026-11-23', reference: 'TXN8' }]);
    const today = periodsFor(rows, ['u1'], '2026-11-23')[0]!;
    expect(today).toEqual({ key: 'today', verified: 0, unverified: 1700, unverifiedCount: 2 });
  });
  it('unassigned waiting payments appear only in company totals', () => {
    const rows = rowsFor([], [], [], true, [{ lead_id: 'l2', owner_id: null, amount: 900, collected_on: '2026-11-23', reference: 'TXN8' }]);
    expect(periodsFor(rows, null, '2026-11-23')[0]!.unverifiedCount).toBe(1);
  });
});

import { inDayRange, validRange } from './overview';
describe('custom overview dates', () => {
  it('includes both end days', () => {
    expect(inDayRange('2026-11-01', '2026-11-01', '2026-11-15')).toBe(true);
    expect(inDayRange('2026-11-15', '2026-11-01', '2026-11-15')).toBe(true);
    expect(inDayRange('2026-11-16', '2026-11-01', '2026-11-15')).toBe(false);
    expect(inDayRange('', '2026-11-01', '2026-11-15')).toBe(false);
  });
  it('a range needs from on or before to', () => {
    expect(validRange('2026-11-10', '2026-11-01')).toBe(false);
    expect(validRange('2026-11-01', '2026-11-01')).toBe(true);
  });
});
