/** Public user types in RILOYD. Only Job seekers and Institutes / Consultancies may sign up directly on their own portal;
 *  volunteers, mentors, investors, startups and businesses register through their forms and receive generated credentials after approval. */
export const signupTypes = ['startup', 'business', 'investor', 'mentor', 'volunteer', 'candidate', 'institute'] as const;
export type SignupType = (typeof signupTypes)[number];
export const directSignupTypes = ['candidate', 'institute'] as const;
export type DirectSignupType = (typeof directSignupTypes)[number];
export const registrationApprovalTypes = ['volunteer', 'mentor', 'investor', 'startup', 'business'] as const;
export type RegistrationApprovalType = (typeof registrationApprovalTypes)[number];

export const signupTypeInfo: Record<SignupType, { label: string; note: string; portal: string }> = {
  startup: { label: 'Startup', note: 'Client portal: funding, valuation, mentors', portal: '/client-portal' },
  business: { label: 'Business', note: 'Client portal: advisory, funding, services', portal: '/client-portal' },
  investor: { label: 'Investor', note: 'Investor marketplace and blind bidding', portal: '/investor' },
  mentor: { label: 'Mentor', note: 'Mentor dashboard and startup requests', portal: '/mentor' },
  volunteer: { label: 'Volunteer', note: 'Volunteer work and stipend', portal: '/volunteer' },
  candidate: { label: 'Job seeker', note: 'Apply for jobs and track interviews', portal: '/candidate-portal' },
  institute: { label: 'Institute / Consultancy', note: 'Institute partner portal', portal: '/institute-portal' },
};

export const registrationFormPaths: Record<RegistrationApprovalType, string> = {
  volunteer: '/become-a-volunteer#apply',
  mentor: '/register/mentor',
  investor: '/register/investor',
  startup: '/register/startup',
  business: '/register/business',
};

export function readSignupType(v: unknown): SignupType | null {
  return typeof v === 'string' && (signupTypes as readonly string[]).includes(v) ? (v as SignupType) : null;
}
/** Which sign-up type a portal address belongs to (used for "Sign up" links on login boxes). */
export function signupTypeForPath(path: string): SignupType | null {
  const clean = (path.split(/[?#]/)[0] ?? '').replace(/\/$/, '');
  if (clean === '/become-a-volunteer') return 'volunteer';
  return signupTypes.find(t => signupTypeInfo[t].portal === clean) ?? null;
}

export function isDirectSignupType(t: SignupType | null | undefined): t is DirectSignupType {
  return Boolean(t && (directSignupTypes as readonly string[]).includes(t));
}

export type SignupRequestState = { staff_status: string; admin_status: string; mapped_staff_id: string | null };
/** Portal access opens only after Admin approves. A mapped employee's approval covers account setup only, never access. */
export function signupAccess(r: SignupRequestState | null): 'open' | 'waiting_staff' | 'waiting_admin' | 'rejected' {
  if (!r) return 'open'; // accounts made before central sign-up keep working
  if (r.admin_status === 'approved') return 'open';
  if (r.admin_status === 'rejected' || r.staff_status === 'rejected') return 'rejected';
  if (r.mapped_staff_id && r.staff_status === 'pending') return 'waiting_staff';
  return 'waiting_admin';
}

/** Credentials ("Generate Now") are unlocked immediately after the relevant person approves the registration. */
export function canGenerateCredentials(r: { admin_status: string; user_id?: string | null; credentials_generated_at?: string | null }): boolean {
  return r.admin_status === 'approved' && !r.credentials_generated_at && !r.user_id;
}

/** Sales team members (any CRM role except Support) may create public-user accounts from the CRM; Administrator approval still opens the portal. */
export function mayCreateClientAccounts(crmRole: string | null | undefined): boolean {
  return Boolean(crmRole) && crmRole !== 'support';
}
