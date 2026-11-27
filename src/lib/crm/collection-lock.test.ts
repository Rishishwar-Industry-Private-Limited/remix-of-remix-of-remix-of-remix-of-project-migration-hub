import { describe, expect, it } from 'vitest';
import { blockedAfterVerify, detailsLocked } from './collection-lock';

const base = {
  status: 'verified', amount: 500, collected_on: '2026-11-26', mode: 'upi',
  reference: 'pay_ABC', bank_reference: '412356789012', payer_name: 'Rahul',
};

describe('verified transaction details', () => {
  it('locks both verified and unverified payments', () => {
    expect(detailsLocked({ status: 'verified' })).toBe(true);
    expect(detailsLocked({ status: 'unverified' })).toBe(true);
    expect(detailsLocked({ status: 'rejected' })).toBe(false);
  });
  it('refuses changing the amount, transaction ID, UTR, payer, date or mode of a verified payment', () => {
    expect(blockedAfterVerify(base, { amount: 900 })).toBe(true);
    expect(blockedAfterVerify(base, { reference: 'pay_XYZ' })).toBe(true);
    expect(blockedAfterVerify(base, { bank_reference: '999999999999' })).toBe(true);
    expect(blockedAfterVerify(base, { payer_name: 'Someone else' })).toBe(true);
    expect(blockedAfterVerify(base, { collected_on: '2026-11-01' })).toBe(true);
    expect(blockedAfterVerify(base, { mode: 'cash' })).toBe(true);
  });
  it('allows unchanged details but blocks an unverified edit', () => {
    expect(blockedAfterVerify(base, { amount: 500, reference: 'pay_ABC' })).toBe(false);
    expect(blockedAfterVerify({ ...base, status: 'unverified' }, { amount: 900 })).toBe(true);
  });
});
