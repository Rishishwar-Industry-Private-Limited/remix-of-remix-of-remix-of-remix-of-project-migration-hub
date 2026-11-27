import { describe, expect, it } from 'vitest';
import { canMoveToStage, leadPaymentStates, stageForPayment } from './lead-payment';

describe('lead payment rules', () => {
  it('Won is allowed only with a verified payment', () => {
    expect(canMoveToStage('won', 'verified').ok).toBe(true);
    expect(canMoveToStage('won', 'unverified').ok).toBe(false);
    expect(canMoveToStage('won', 'none').ok).toBe(false);
    expect(canMoveToStage('won', 'rejected').ok).toBe(false);
    expect(canMoveToStage('proposal', 'none').ok).toBe(false);
  });
  it('recorded unverified payments stay in Proposal even on referral leads', () => {
    expect(stageForPayment('new', 'unverified')).toBe('proposal');
    expect(stageForPayment('contacted', 'unverified', 'BDE01')).toBe('proposal');
    expect(canMoveToStage('contacted', 'unverified', 'BDE01').ok).toBe(false);
    expect(canMoveToStage('proposal', 'unverified').ok).toBe(true);
  });
  it('unpaid non-referral leads stay New', () => {
    expect(stageForPayment('qualified', 'none')).toBe('new');
    expect(canMoveToStage('new', 'none').ok).toBe(true);
  });
  it('unpaid referral leads stay Contacted instead of New', () => {
    expect(stageForPayment('new', 'none', 'BDE01')).toBe('contacted');
    expect(canMoveToStage('new', 'none', 'BDE01').ok).toBe(false);
    expect(canMoveToStage('contacted', 'none', 'BDE01').ok).toBe(true);
  });
  it('a rejected payment moves the lead to Lost', () => {
    expect(stageForPayment('proposal', 'rejected')).toBe('lost');
    expect(stageForPayment('lost', 'rejected')).toBeNull();
    expect(stageForPayment('new', 'none')).toBeNull();
  });
  it('verified beats pending beats rejected; no transaction ID means pending', () => {
    const s = leadPaymentStates([
      { lead_id: 'a', status: 'failed' }, { lead_id: 'a', status: 'paid' },
      { lead_id: 'b', status: 'rejected' }, { lead_id: 'b', status: 'reference_submitted', reference: 'TXN1' },
      { lead_id: 'c', status: 'rejected' },
      { lead_id: 'd', status: 'created' }, { lead_id: 'd', status: 'pending', reference: '' },
    ]);
    expect(s).toEqual({ a: 'verified', b: 'unverified', c: 'rejected' });
    expect(s['d']).toBeUndefined();
  });
});
