import { describe, expect, it } from 'vitest';
import { contactReferralInputSchema, marketingContactAccess, pickerContacts, normaliseContactPhone, uniqueReferralContacts } from './contact-referrals';
const input = { contacts: [{ name: 'QA recipient', phone: '9876543210' }], batchId: '11111111-1111-4111-8111-111111111111', sharingConsent: true, recipientPermission: true };
describe('selected contact referrals', () => {
  it('requires both sharing consent and permission from the recipient', () => {
    expect(contactReferralInputSchema.safeParse(input).success).toBe(true);
    expect(contactReferralInputSchema.safeParse({ ...input, sharingConsent: false }).success).toBe(false);
    expect(contactReferralInputSchema.safeParse({ ...input, recipientPermission: false }).success).toBe(false);
  });
  it('accepts only selected valid phone numbers and normalises Indian numbers', () => {
    expect(normaliseContactPhone('98765 43210')).toBe('+919876543210');
    expect(pickerContacts([{ name: ['QA'], tel: ['9876543210','+91 9876543210','123'] }, { name: ['No phone'] }])).toEqual([{ name: 'QA', phone: '+919876543210' }]);
  });
  it('deduplicates repeated contacts rather than sending twice', () => {
    expect(uniqueReferralContacts([{ name:'QA',phone:'9876543210' },{ name:'QA',phone:'+919876543210' }])).toHaveLength(1);
  });
  it('requires login-owned handoff data and caps a reviewed batch at 50 contacts', () => {
    expect(contactReferralInputSchema.safeParse({ ...input, contacts: [] }).success).toBe(false);
    expect(contactReferralInputSchema.safeParse({ ...input, contacts: Array.from({ length:51 },() => input.contacts[0]) }).success).toBe(false);
  });
  it('allows the Marketing inbox only after a successful staff check', () => {
    expect(marketingContactAccess(true,false)).toBe(true);
    expect(marketingContactAccess(false,false)).toBe(false);
    expect(marketingContactAccess(null,false)).toBe(false);
    expect(marketingContactAccess(true,true)).toBe(false);
  });
});