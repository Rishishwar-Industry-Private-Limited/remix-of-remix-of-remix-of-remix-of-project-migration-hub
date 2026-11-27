import { describe, expect, it } from 'vitest';
import { installReferralCode, installReferralUrl, mobileInstallPlatform, showMobileInstall } from './mobile-app';

describe('mobile app installation', () => {
  it('offers installation on mobile, not desktop, already installed or dismissed', () => {
    expect(showMobileInstall(true, false, false)).toBe(true);
    expect(showMobileInstall(false, false, false)).toBe(false);
    expect(showMobileInstall(true, true, false)).toBe(false);
    expect(showMobileInstall(true, false, true)).toBe(false);
  });
  it('is offered only on the sign-in page and dashboards, not the public site', () => {
    expect(showMobileInstall(true, false, false, '/login')).toBe(true);
    expect(showMobileInstall(true, false, false, '/crm')).toBe(true);
    expect(showMobileInstall(true, false, false, '/support-desk/')).toBe(true);
    expect(showMobileInstall(true, false, false, '/')).toBe(false);
    expect(showMobileInstall(true, false, false, '/education-support')).toBe(false);
  });
  it('keeps the originating referral path and code for voluntary sharing', () => {
    expect(installReferralUrl('https://riloyd.in/education-support?ref=bde-01&private=secret', 'https://riloyd.in')).toBe('https://riloyd.in/education-support?ref=BDE-01');
    expect(installReferralCode('/education-support?ref=BDE-01', 'https://riloyd.in')).toBe('BDE-01');
  });
  it('rejects outside links, invalid codes and attribution on contact enquiries', () => {
    expect(installReferralUrl('https://other.example/?ref=BDE-01', 'https://riloyd.in')).toBe('');
    expect(installReferralUrl('/?ref=bad%20code', 'https://riloyd.in')).toBe('');
    expect(installReferralUrl('/contact/?ref=BDE-01', 'https://riloyd.in')).toBe('');
  });
  it('uses the appropriate installation instructions for Android and iOS', () => {
    expect(mobileInstallPlatform('Android Chrome')).toBe('android');
    expect(mobileInstallPlatform('iPhone Safari')).toBe('ios');
    expect(mobileInstallPlatform('Macintosh Safari', 5)).toBe('ios');
    expect(mobileInstallPlatform('Windows Chrome')).toBe('other');
  });
});