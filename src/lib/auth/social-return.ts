/**
 * Social sign-in (Google, Microsoft, Apple) goes through Lovable Cloud's sign-in broker, which must return to a
 * public page (the site root). The page the person started on is remembered here and opened once the session exists.
 */
const KEY = "riloyd.postLoginPath";

/** Only same-site paths such as "/admin" or "/volunteer?tab=1" are kept; anything else is ignored. */
export function safeReturnPath(path: string | null | undefined): string | null {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;
  return path;
}

export function rememberReturnPath(path: string) {
  const safe = safeReturnPath(path);
  try { if (safe) window.sessionStorage.setItem(KEY, safe); } catch { /* storage blocked */ }
}

export function takeReturnPath(): string | null {
  try {
    const v = window.sessionStorage.getItem(KEY);
    window.sessionStorage.removeItem(KEY);
    return safeReturnPath(v);
  } catch { return null; }
}

/** Sign-in options from Admin → Sign-in & security mapped to what Lovable Cloud offers. Others are not available. */
export const cloudSocialProvider = { google: "google", azure: "microsoft", apple: "apple" } as const;
export type CloudSocialKey = keyof typeof cloudSocialProvider;
export const isCloudSocial = (p: string): p is CloudSocialKey => p in cloudSocialProvider;
