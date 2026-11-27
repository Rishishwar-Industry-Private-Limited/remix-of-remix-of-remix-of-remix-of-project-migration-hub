import { describe, expect, it } from 'vitest';
import { autoShareEligible, nextAutoReceiver, type Receiver } from './auto-share';

const lead = { source: 'enquiry', enquiryKind: 'service', ownerId: null, supportPending: false };
describe('automatic sharing of new form leads', () => {
  it('shares a new Our Services enquiry with no owner when the switch is on', () => {
    expect(autoShareEligible(lead, true)).toBe(true);
  });
  it('does nothing when Admin turns the switch off', () => {
    expect(autoShareEligible(lead, false)).toBe(false);
  });
  it('keeps the referral owner when a code was entered', () => {
    expect(autoShareEligible({ ...lead, ownerId: 'u1' }, true)).toBe(false);
  });
  it('never shares contact page messages or leads Support is handling', () => {
    expect(autoShareEligible({ ...lead, enquiryKind: 'contact' }, true)).toBe(false);
    expect(autoShareEligible({ ...lead, supportPending: true }, true)).toBe(false);
  });
  it('no longer shares paid programme forms; they wait in the claim pool', () => {
    for (const source of ['education', 'young_innovators', 'foundation', 'programme', 'registration']) expect(autoShareEligible({ ...lead, source, enquiryKind: null }, true)).toBe(false);
  });
});

const p = (userId: string, lastAutoAt: string | null, extra: Partial<Receiver> = {}): Receiver => ({ userId, role: 'BDE', active: true, eligible: true, lastAutoAt, ...extra });
describe('turn-by-turn receiver', () => {
  it('gives the lead to the BDE who received one longest ago', () => {
    expect(nextAutoReceiver([p('a', '2026-11-24T09:00:00Z'), p('b', '2026-11-24T08:00:00Z')])).toBe('b');
  });
  it('a BDE who never got an automatic lead goes first', () => {
    expect(nextAutoReceiver([p('a', '2026-11-24T08:00:00Z'), p('z', null)])).toBe('z');
  });
  it('three leads in a row go to three different BDEs', () => {
    const team = [p('a', null), p('b', null), p('c', null)];
    const got: string[] = [];
    for (let i = 0; i < 3; i++) { const id = nextAutoReceiver(team)!; got.push(id); team.find(t => t.userId === id)!.lastAutoAt = `2026-11-24T10:0${i}:00Z`; }
    expect(got).toEqual(['a', 'b', 'c']);
  });
  it('skips inactive or unverified people and managers', () => {
    expect(nextAutoReceiver([p('a', null, { active: false }), p('b', null, { eligible: false }), p('c', null, { role: 'BDM' }), p('d', '2026-11-24T10:00:00Z')])).toBe('d');
  });
  it('leaves JBDE out of the rotation', () => {
    expect(nextAutoReceiver([p('j', null, { role: 'JBDE' }), p('b', '2026-11-24T10:00:00Z')])).toBe('b');
    expect(nextAutoReceiver([p('j', null, { role: 'JBDE' })])).toBeNull();
  });
  it('returns nobody when no BDE is active, so the lead waits to be claimed', () => {
    expect(nextAutoReceiver([p('a', null, { active: false })])).toBeNull();
  });
});
