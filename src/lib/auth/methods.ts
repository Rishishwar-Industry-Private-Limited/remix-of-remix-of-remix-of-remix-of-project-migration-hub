/**
 * Sign-in methods the admin can switch on/off (Admin → Sign-in & security).
 * Each switch is one boolean row in `global_settings` (key = setting key, readable by everyone)
 * so login pages can read them before anyone is signed in.
 */
export type AuthOAuthProvider = 'google' | 'azure' | 'github' | 'apple' | 'linkedin_oidc' | 'facebook';
export type AuthSettingKey =
  | 'auth_email_code' | 'auth_magic_link' | 'auth_password' | 'auth_phone_code'
  | 'auth_google' | 'auth_azure' | 'auth_github' | 'auth_apple' | 'auth_linkedin_oidc' | 'auth_facebook'
  | 'auth_signup' | 'auth_password_reset' | 'auth_mfa';

export type AuthSettingDef = { key: AuthSettingKey; label: string; description: string; group: 'Email & phone' | 'Social sign-in' | 'Accounts & safety'; defaultOn: boolean; provider?: AuthOAuthProvider; needsSupabase?: string };

export const authSettingDefs: AuthSettingDef[] = [
  { key: 'auth_email_code', group: 'Email & phone', label: 'Email login code (OTP)', description: 'A one-time code is emailed and typed on the sign-in page.', defaultOn: true, needsSupabase: 'Email template "Magic Link" must contain {{ .Token }}.' },
  { key: 'auth_magic_link', group: 'Email & phone', label: 'Email login link', description: 'A sign-in link is emailed; clicking it signs the person in.', defaultOn: false, needsSupabase: 'Email template "Magic Link" must contain {{ .ConfirmationURL }} and this site must be in Redirect URLs.' },
  { key: 'auth_password', group: 'Email & phone', label: 'Email + password', description: 'Classic email and password sign-in.', defaultOn: true },
  { key: 'auth_phone_code', group: 'Email & phone', label: 'Mobile SMS code', description: 'A one-time code is sent by SMS to the mobile number.', defaultOn: false, needsSupabase: 'Turn on the Phone provider with an SMS service (Twilio, MessageBird, Vonage or TextLocal).' },
  { key: 'auth_google', group: 'Social sign-in', provider: 'google', label: 'Google', description: 'Sign in with a Google / Gmail account.', defaultOn: false, needsSupabase: 'Ready to use — managed by Lovable Cloud.' },
  { key: 'auth_azure', group: 'Social sign-in', provider: 'azure', label: 'Microsoft', description: 'Sign in with a Microsoft / Outlook / Office 365 account.', defaultOn: false, needsSupabase: 'Ready to use — managed by Lovable Cloud.' },
  { key: 'auth_github', group: 'Social sign-in', provider: 'github', label: 'GitHub', description: 'Sign in with a GitHub account.', defaultOn: false, needsSupabase: 'Not available on Lovable Cloud; this option stays hidden on sign-in pages.' },
  { key: 'auth_apple', group: 'Social sign-in', provider: 'apple', label: 'Apple', description: 'Sign in with an Apple ID.', defaultOn: false, needsSupabase: 'Ready to use — managed by Lovable Cloud.' },
  { key: 'auth_linkedin_oidc', group: 'Social sign-in', provider: 'linkedin_oidc', label: 'LinkedIn', description: 'Sign in with a LinkedIn account.', defaultOn: false, needsSupabase: 'Not available on Lovable Cloud; this option stays hidden on sign-in pages.' },
  { key: 'auth_facebook', group: 'Social sign-in', provider: 'facebook', label: 'Facebook', description: 'Sign in with a Facebook account.', defaultOn: false, needsSupabase: 'Not available on Lovable Cloud; this option stays hidden on sign-in pages.' },
  { key: 'auth_signup', group: 'Accounts & safety', label: 'Direct sign-up (Job seekers & Institutes)', description: 'Allow Job seekers on the Candidate portal and Institutes / Consultancies on the Institute portal to create their own accounts. All other accounts are generated after registration approval.', defaultOn: true, needsSupabase: 'To block sign-ups completely, also turn off "Allow new users to sign up".' },
  { key: 'auth_password_reset', group: 'Accounts & safety', label: 'Forgot password link', description: 'Let people set a new password by email.', defaultOn: true },
  { key: 'auth_mfa', group: 'Accounts & safety', label: '2-step verification (authenticator app)', description: 'People can protect their account with Google Authenticator, Microsoft Authenticator or Authy. Accounts that already set it up are always asked for the code.', defaultOn: true },
];

export type AuthSettings = Record<AuthSettingKey, boolean>;
export const emailSignInKeys: AuthSettingKey[] = ['auth_password', 'auth_email_code', 'auth_magic_link'];

/** Stored values merged with defaults. If every email-based way is off, password comes back on so nobody is locked out. */
export function readAuthSettings(stored: Record<string, unknown> | undefined | null): AuthSettings {
  const out = {} as AuthSettings;
  for (const d of authSettingDefs) { const v = stored?.[d.key]; out[d.key] = typeof v === 'boolean' ? v : d.defaultOn; }
  if (!emailSignInKeys.some(k => out[k])) out.auth_password = true;
  return out;
}

/** Why a switch change is refused (null = allowed). One email-based sign-in must stay on, or existing staff accounts could not sign in. */
export function authChangeProblem(current: AuthSettings, key: AuthSettingKey, value: boolean): string | null {
  if (!authSettingDefs.some(d => d.key === key)) return 'Unknown setting';
  const next = { ...current, [key]: value };
  if (!emailSignInKeys.some(k => next[k])) return 'Keep at least one of Email + password, Email login code or Email login link switched on, otherwise nobody can sign in.';
  return null;
}

/** Social sign-in options Lovable Cloud can run. GitHub, LinkedIn and Facebook are not offered there. */
export const cloudOAuthProviders: AuthOAuthProvider[] = ['google', 'azure', 'apple'];
export const enabledOAuthProviders = (s: AuthSettings) => authSettingDefs.filter(d => d.provider && s[d.key] && cloudOAuthProviders.includes(d.provider)).map(d => ({ provider: d.provider!, label: d.label }));

/** Phone numbers for SMS codes in international form; a bare 10-digit Indian mobile gets +91. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/[\s()-]/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^\+[1-9]\d{7,14}$/.test(digits)) return digits;
  return null;
}

/** Only Job seekers (Candidate portal) and Institutes / Consultancies (Institute portal) may sign up directly, right on their portal page. All other logins are generated by the relevant approver after registration approval. */
export const selfSignupPortals = ['/candidate-portal', '/institute-portal'] as const;
export function signupAllowedFor(path: string): boolean {
  const clean = (path.split(/[?#]/)[0] ?? '').replace(/\/$/, '');
  return (selfSignupPortals as readonly string[]).includes(clean);
}
