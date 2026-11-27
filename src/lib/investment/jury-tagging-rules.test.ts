import { describe, expect, it } from 'vitest';
import {
  canInvestorViewJuryResult,
  canRequestCirculation,
  canSupportTakeDecision,
  slaHoursForLevel,
} from './jury-tagging-rules';

describe('Startup Valuation, Jury Tagging & Support Escalation rules', () => {
  it('allows circulation request only when Jury approved without conflict of interest', () => {
    expect(canRequestCirculation({ jury_decision: 'approved', conflict_declared: false })).toBe(true);
    expect(canRequestCirculation({ jury_decision: 'approved', conflict_declared: true })).toBe(false);
    expect(canRequestCirculation({ jury_decision: 'info_required', conflict_declared: false })).toBe(false);
    expect(canRequestCirculation({ jury_decision: 'rejected', conflict_declared: false })).toBe(false);
  });

  it('exposes Jury tags and valuation to investors only after Admin circulation approval', () => {
    expect(canInvestorViewJuryResult({ circulation_status: 'approved', jury_decision: 'approved' })).toBe(true);
    expect(canInvestorViewJuryResult({ circulation_status: 'pending_admin', jury_decision: 'approved' })).toBe(false);
    expect(canInvestorViewJuryResult({ circulation_status: 'not_requested', jury_decision: 'approved' })).toBe(false);
    expect(canInvestorViewJuryResult({ circulation_status: 'approved', jury_decision: 'rejected' })).toBe(false);
  });

  it('restricts Support to coordination and escalation only (no commercial or valuation approvals)', () => {
    expect(canSupportTakeDecision('coordinate')).toBe(true);
    expect(canSupportTakeDecision('escalate')).toBe(true);
    expect(canSupportTakeDecision('approve_valuation')).toBe(false);
    expect(canSupportTakeDecision('approve_commercial')).toBe(false);
  });

  it('assigns strict SLA hours per escalation level (L1=24h, L2=12h, L3=4h)', () => {
    expect(slaHoursForLevel('L1')).toBe(24);
    expect(slaHoursForLevel('L2')).toBe(12);
    expect(slaHoursForLevel('L3')).toBe(4);
  });
});