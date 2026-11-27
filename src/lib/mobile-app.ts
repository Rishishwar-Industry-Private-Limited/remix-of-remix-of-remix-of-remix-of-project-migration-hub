import { dashboardForPath } from './dashboards';
import { cleanReferralCode, REFERRAL_PARAM } from './referral';

export const INSTALL_DISMISSED_KEY = 'riloyd-install-dismissed';
export const INSTALL_REFERRAL_KEY = 'riloyd-install-referral';
export const APP_WELCOME_KEY = 'riloyd-app-welcome';

/** Never restore another origin's link or attribute contact enquiries. */
export function installReferralUrl(raw: string, origin: string): string {
  try {
    const url = new URL(raw, origin);
    if (url.origin !== origin || url.pathname.replace(/\/$/, '') === '/contact') return '';
    const code = cleanReferralCode(url.searchParams.get(REFERRAL_PARAM));
    return code ? `${origin}${url.pathname}?${REFERRAL_PARAM}=${encodeURIComponent(code)}` : '';
  } catch { return ''; }
}

export function installReferralCode(raw: string, origin: string): string {
  const safe = installReferralUrl(raw, origin);
  return safe ? cleanReferralCode(new URL(safe).searchParams.get(REFERRAL_PARAM)) : '';
}

export function mobileInstallPlatform(userAgent: string, touchPoints = 0): 'ios' | 'android' | 'other' {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && touchPoints > 1)) return 'ios';
  return /Android/i.test(userAgent) ? 'android' : 'other';
}

/** Install offer: only on phones, only on the sign-in page and dashboards (never on the public website). */
export function showMobileInstall(mobile: boolean, standalone: boolean, dismissed: boolean, pathname = '/login'): boolean {
  return mobile && !standalone && !dismissed && installPath(pathname);
}
export function installPath(pathname: string) {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return clean === '/login' || dashboardForPath(clean) !== null;
}