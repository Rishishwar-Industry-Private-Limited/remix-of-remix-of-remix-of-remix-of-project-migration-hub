import { describe, expect, it } from 'vitest';
import { canGenerateCredentials, directSignupTypes, isDirectSignupType, readSignupType, registrationApprovalTypes, registrationFormPaths, signupAccess, signupTypeForPath, signupTypes } from './signup-types';

describe('sign-up and registration approval rules', () => {
  it('offers only public user types, never employees or staff', () => {
    expect([...signupTypes]).toEqual(['startup', 'business', 'investor', 'mentor', 'volunteer', 'candidate', 'institute']);
    for (const t of ['employee', 'admin', 'staff', 'hr', 'sales']) expect(readSignupType(t)).toBeNull();
  });
  it('allows direct self sign-up ONLY for job seekers and institutes / consultancies', () => {
    expect([...directSignupTypes]).toEqual(['candidate', 'institute']);
    expect(isDirectSignupType('candidate')).toBe(true);
    expect(isDirectSignupType('institute')).toBe(true);
    for (const t of registrationApprovalTypes) expect(isDirectSignupType(t)).toBe(false);
  });
  it('routes volunteer, mentor, investor, startup and business through their registration forms', () => {
    expect([...registrationApprovalTypes]).toEqual(['volunteer', 'mentor', 'investor', 'startup', 'business']);
    expect(registrationFormPaths.volunteer).toBe('/become-a-volunteer#apply');
    expect(registrationFormPaths.mentor).toBe('/register/mentor');
    expect(registrationFormPaths.investor).toBe('/register/investor');
    expect(registrationFormPaths.startup).toBe('/register/startup');
    expect(registrationFormPaths.business).toBe('/register/business');
  });
  it('unlocks Generate Now only after approval and before credentials are generated', () => {
    expect(canGenerateCredentials({ admin_status: 'pending', user_id: null, credentials_generated_at: null })).toBe(false);
    expect(canGenerateCredentials({ admin_status: 'rejected', user_id: null, credentials_generated_at: null })).toBe(false);
    expect(canGenerateCredentials({ admin_status: 'approved', user_id: null, credentials_generated_at: null })).toBe(true);
    expect(canGenerateCredentials({ admin_status: 'approved', user_id: 'u1', credentials_generated_at: '2026-11-26T00:00:00Z' })).toBe(false);
  });
  it('maps portal addresses to their sign-up type', () => {
    expect(signupTypeForPath('/investor')).toBe('investor'); expect(signupTypeForPath('/become-a-volunteer')).toBe('volunteer');
    expect(signupTypeForPath('/login')).toBeNull(); expect(signupTypeForPath('/admin')).toBeNull();
  });
  it('keeps portal closed until Admin approves, even after employee setup approval', () => {
    expect(signupAccess({ mapped_staff_id: 'e1', staff_status: 'pending', admin_status: 'pending' })).toBe('waiting_staff');
    expect(signupAccess({ mapped_staff_id: 'e1', staff_status: 'approved', admin_status: 'pending' })).toBe('waiting_admin');
    expect(signupAccess({ mapped_staff_id: null, staff_status: 'not_needed', admin_status: 'pending' })).toBe('waiting_admin');
    expect(signupAccess({ mapped_staff_id: null, staff_status: 'not_needed', admin_status: 'approved' })).toBe('open');
    expect(signupAccess({ mapped_staff_id: null, staff_status: 'not_needed', admin_status: 'rejected' })).toBe('rejected');
  });
  it('leaves older accounts without a request open', () => expect(signupAccess(null)).toBe('open'));
});

import { mayCreateClientAccounts } from './signup-types';
describe('sales-created accounts', () => {
  it('lets sales roles create accounts but not Support or non-CRM users', () => {
    for (const r of ['BDE', 'BDM', 'ASM', 'SM', 'SSM', 'admin', 'sales']) expect(mayCreateClientAccounts(r)).toBe(true);
    expect(mayCreateClientAccounts('support')).toBe(false); expect(mayCreateClientAccounts(null)).toBe(false);
  });
});
