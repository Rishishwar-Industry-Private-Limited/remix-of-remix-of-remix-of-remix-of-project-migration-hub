import { describe, expect, it } from 'vitest';
import { isSetupMissing, setupAwareMessage, SETUP_MISSING_MESSAGE } from './setup-missing';

describe('isSetupMissing', () => {
  it('spots a missing table', () => expect(isSetupMissing({ code: 'PGRST205', message: "Could not find the table 'public.staff_profiles' in the schema cache" })).toBe(true));
  it('spots a missing function', () => expect(isSetupMissing({ code: 'PGRST202', message: 'Could not find the function public.referral_link_stats without parameters in the schema cache' })).toBe(true));
  it('spots a missing column', () => expect(isSetupMissing({ code: '42703', message: 'column crm_memberships.requested_by does not exist' })).toBe(true));
  it('spots a missing storage folder', () => expect(isSetupMissing({ message: 'Bucket not found' })).toBe(true));
  it('leaves ordinary errors alone', () => {
    expect(isSetupMissing({ code: 'P0001', message: 'This person does not exist in your team' })).toBe(false);
    expect(isSetupMissing(new Error('Only Admin or HR can verify employees.'))).toBe(false);
    expect(isSetupMissing(null)).toBe(false);
  });
  it('swaps in the setup note only when setup is missing', () => {
    expect(setupAwareMessage({ code: 'PGRST202', message: 'x' }, 'Could not save.')).toBe(SETUP_MISSING_MESSAGE);
    expect(setupAwareMessage({ code: '23505', message: 'duplicate' }, 'Could not save.')).toBe('Could not save.');
  });
});
