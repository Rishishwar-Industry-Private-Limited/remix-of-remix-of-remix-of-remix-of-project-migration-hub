import { describe, expect, it } from 'vitest';
import { reportMessage } from './report-message';

describe('daily WhatsApp work report', () => {
  it('shows hours, work counts and verified money', () => {
    const t = reportMessage('Asha', '2026-11-23', 'evening', { open_minutes: 425, active_minutes: 390, leads_created: 4, calls_logged: 12, tasks_done: 3, collections_recorded: 2, verified_amount: 23600 });
    expect(t).toContain('till 7 PM');
    expect(t).toContain('Dashboard open: 7h 05m · Active: 6h 30m');
    expect(t).toContain('New leads: 4 · Calls logged: 12 · Tasks done: 3');
    expect(t).toContain('Verified: ₹23,600');
  });
  it('night edition covers the full day and missing numbers read as zero', () => {
    const t = reportMessage('', '2026-11-23', 'night', {});
    expect(t).toContain('full day');
    expect(t).toContain('New leads: 0');
  });
});
