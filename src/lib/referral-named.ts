// Named referral links (one per college, institute, event…): browser-safe helpers, tested. The database decides who owns a code.
import { referralForms, referralLink } from './referral';

export type NamedLinkStats = { forms_total: number; completed: number; in_progress: number; payment_pending: number; paid: number; leads_open: number; leads_won: number };

/** The link(s) to share: one for the chosen form, or one per form when the link is for all forms. */
export function namedLinkUrls(origin: string, code: string, formKey: string | null): { key: string; label: string; url: string }[] {
  const forms = formKey ? referralForms.filter(f => f.key === formKey) : referralForms;
  return forms.map(f => ({ key: f.key, label: f.label, url: referralLink(origin, f.path, code) }));
}

/** Totals across links for the summary cards. */
export function namedLinkTotals(rows: Partial<Record<keyof NamedLinkStats, number | string | null>>[]): NamedLinkStats {
  const sum = (k: keyof NamedLinkStats) => rows.reduce((n, r) => n + (Number(r[k]) || 0), 0);
  return { forms_total: sum('forms_total'), completed: sum('completed'), in_progress: sum('in_progress'), payment_pending: sum('payment_pending'), paid: sum('paid'), leads_open: sum('leads_open'), leads_won: sum('leads_won') };
}

/** Name rules mirrored from referral_link_create: 2–120 characters after trimming. */
export function namedLinkNameProblem(name: string): string | null {
  const n = name.trim();
  if (n.length < 2) return 'Give the link a name, e.g. the college or institute.';
  if (n.length > 120) return 'Keep the name under 120 characters.';
  return null;
}
