import { describe, expect, it } from 'vitest';
import { REQUIRED_PROFILE_FIELDS, emptyStaffProfile, profileCompleteness, splitTags, staffProfileProblem } from './staff-profile';

const full = { ...emptyStaffProfile(), photo_path: 'u/p.jpg', full_name: 'Asha Verma', headline: 'BDE', about: 'Hi', personal_phone: '9876543210', date_of_birth: '1998-04-02', gender: 'female', current_address: 'A-1', city: 'Indore', state: 'MP', pincode: '452001', emergency_name: 'Ravi', emergency_relation: 'Brother', emergency_phone: '9123456780', qualification: 'MBA', experience_years: 2, skills: ['Sales'], languages: ['Hindi'] };

describe('profile completeness', () => {
  it('an empty profile is 0% with every required detail missing', () => {
    const c = profileCompleteness(emptyStaffProfile());
    expect(c.percent).toBe(0); expect(c.missing).toHaveLength(REQUIRED_PROFILE_FIELDS.length);
  });
  it('is complete only when photo, contact, emergency and career details are filled', () => {
    expect(profileCompleteness(full).complete).toBe(true);
    expect(profileCompleteness({ ...full, photo_path: null }).missing).toEqual(['Profile photo']);
  });
  it('zero years of experience still counts as filled (freshers)', () => {
    expect(profileCompleteness({ ...full, experience_years: 0 }).complete).toBe(true);
  });
});

describe('profile checks before saving', () => {
  it('accepts a correct profile', () => { expect(staffProfileProblem(full, '2026-11-19')).toBeNull(); });
  it('needs a 6-digit PIN code and 10-13 digit phones', () => {
    expect(staffProfileProblem({ ...full, pincode: '4520' }, '2026-11-19')).toMatch(/PIN/);
    expect(staffProfileProblem({ ...full, personal_phone: '12345' }, '2026-11-19')).toMatch(/Mobile/);
  });
  it('employee must be at least 18', () => {
    expect(staffProfileProblem({ ...full, date_of_birth: '2009-01-01' }, '2026-11-19')).toMatch(/18/);
  });
  it('emergency number must differ from own number', () => {
    expect(staffProfileProblem({ ...full, emergency_phone: '98765 43210' }, '2026-11-19')).toMatch(/different/);
  });
  it('splits skills by comma without duplicates', () => { expect(splitTags('Sales, excel , ,Excel,CRM')).toEqual(['Sales', 'excel', 'CRM']); });
});
