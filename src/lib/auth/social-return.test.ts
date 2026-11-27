import { describe, expect, it } from 'vitest';
import { cloudSocialProvider, safeReturnPath } from './social-return';

describe('return page after social sign-in', () => {
  it('keeps same-site paths', () => { expect(safeReturnPath('/admin?tab=users')).toBe('/admin?tab=users'); });
  it('rejects other sites', () => {
    expect(safeReturnPath('https://evil.example')).toBeNull();
    expect(safeReturnPath('//evil.example')).toBeNull();
  });
  it('maps the Microsoft switch to Lovable Cloud Microsoft sign-in', () => { expect(cloudSocialProvider.azure).toBe('microsoft'); });
});
