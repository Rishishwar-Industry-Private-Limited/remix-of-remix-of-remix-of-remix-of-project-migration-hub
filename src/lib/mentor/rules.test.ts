import { describe, expect, it } from 'vitest';
import { canSetAccess, mentorBalance, splitFee } from './rules';

describe('mentor access', () => {
  it('startup can approve, limit, reject and revoke', () => {
    expect(canSetAccess('startup', 'pending', 'approved')).toBe(true);
    expect(canSetAccess('startup', 'pending', 'limited')).toBe(true);
    expect(canSetAccess('startup', 'approved', 'revoked')).toBe(true);
  });
  it('mentor cannot approve own access', () => { expect(canSetAccess('mentor', 'pending', 'approved')).toBe(false); });
  it('mentor may re-ask only after rejection or revoke', () => {
    expect(canSetAccess('mentor', 'revoked', 'pending')).toBe(true);
    expect(canSetAccess('mentor', 'approved', 'pending')).toBe(false);
  });
});
describe('mentor money', () => {
  it('20% commission on 5000 leaves 4000', () => { expect(splitFee(5000, 20)).toEqual({ gross: 5000, platform: 1000, net: 4000 }); });
  it('only verified fees count and pending withdrawals are held', () => {
    expect(mentorBalance([{ kind: 'fee', net: 4000, status: 'verified' }, { kind: 'fee', net: 900, status: 'pending' }, { kind: 'withdrawal', net: 1000, status: 'pending' }])).toEqual({ earned: 4000, withdrawn: 1000, available: 3000 });
  });
});
