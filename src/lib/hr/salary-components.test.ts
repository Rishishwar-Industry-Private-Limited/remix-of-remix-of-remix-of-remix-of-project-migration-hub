import { describe, expect, it } from 'vitest';
import { grossPay, netPay, pazyEligible } from './salary-components';

describe('salary components', () => {
  it('gross adds every earning part', () => expect(grossPay({ basic: 10000, hra: 4000, conveyance: 1600, special_allowance: 2000, wfh_desk: 500, mobile_recharge: 300, allowances: 600 })).toBe(19000));
  it('net = gross + incentive + Pazy − deductions', () => expect(netPay({ basic: 10000, performance_incentive: 2000, pazy_card: 1000, deductions: 1500 })).toBe(11500));
  it('net never goes below zero', () => expect(netPay({ basic: 100, deductions: 500 })).toBe(0));
  it('Pazy needs 3 months', () => expect(pazyEligible('2026-09-01', '2026-11-30', 95)).toBe(false));
  it('Pazy needs 80% attendance', () => expect(pazyEligible('2026-01-01', '2026-11-30', 79)).toBe(false));
  it('Pazy given after 3 months with 80%', () => expect(pazyEligible('2026-08-20', '2026-11-20', 80)).toBe(true));
});

describe('Pazy card attendance', () => {
  it('counts half days as half and leave as not attended', async () => {
    const { attendancePct, pazyEligible } = await import('./salary-components');
    const days = [...Array(7).fill('present'), 'wfh', 'half_day', 'leave'];
    expect(attendancePct(days)).toBe(85);
    expect(pazyEligible('2026-08-20', '2026-11-20', attendancePct(days))).toBe(true);
    expect(pazyEligible('2026-08-21', '2026-11-20', 85)).toBe(false);
    expect(pazyEligible('2026-01-01', '2026-11-20', attendancePct(['present', 'absent']))).toBe(false);
  });
});
