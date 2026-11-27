// Where each website form goes (mirrors `form_team_route`, `crm_intake_submission`, `crm_expire_unclaimed_leads` and `crm_claim_lead`).
export type FormTeam = 'sales' | 'support' | 'hr' | 'marketing';

/** Team for a form row. A matching referral code always wins (the referrer gets it as a CRM lead). */
export function formTeam(table: string, row: { enquiry_kind?: string | null; kind?: string | null; category?: string | null }, referralOwner: string | null = null): FormTeam {
  if (referralOwner) return 'sales';
  if (table === 'contact_submissions') {
    if (row.enquiry_kind === 'volunteer') return 'hr';
    if (row.enquiry_kind === 'service') return 'sales';
    return 'support';
  }
  if (table === 'foundation_submissions') {
    if (row.kind === 'volunteer') return 'hr';
    if (row.kind === 'partner') return 'marketing';
    if (row.kind === 'contact') return 'support';
    return 'sales';
  }
  if (table === 'registration_applications' && ['mentor', 'investor', 'startup', 'business'].includes(String(row.category ?? ''))) return 'support';
  if (table === 'customer_tickets') return 'support';
  return 'sales';
}

/** Unassigned leads may be claimed for this many days; after that they belong to Admin as Website leads. */
export const CLAIM_WINDOW_DAYS = 7;
const DAY = 86_400_000;

export function claimDaysLeft(createdAt: string, now: Date = new Date()): number {
  return Math.max(0, Math.ceil((new Date(createdAt).getTime() + CLAIM_WINDOW_DAYS * DAY - now.getTime()) / DAY));
}
export function claimWindowOpen(createdAt: string, now: Date = new Date()): boolean {
  return new Date(createdAt).getTime() + CLAIM_WINDOW_DAYS * DAY > now.getTime();
}

type LeadLike = { owner_id: string | null; website_lead_at?: string | null };
/** A Website lead: nobody claimed it in time, so it is Admin's and its payments are Website revenue. */
export const isWebsiteLead = (l: LeadLike) => l.owner_id === null && !!l.website_lead_at;
/** Still waiting for an employee (claim pool or Admin assignment). */
export const isWaitingLead = (l: LeadLike) => l.owner_id === null && !l.website_lead_at;

/** Verified payments on Website leads, for the Website revenue figure. */
export function websiteRevenue(payments: readonly { lead_id: string | null; amount: number | string; paid_on: string }[], websiteLeadIds: ReadonlySet<string>, month?: string) {
  const pick = payments.filter(p => p.lead_id && websiteLeadIds.has(p.lead_id) && (!month || p.paid_on.startsWith(month)));
  return { amount: pick.reduce((n, p) => n + Number(p.amount), 0), count: pick.length };
}
