// Soft colour codes for Pipeline lead cards (Proposal, Won, Lost), decided only from data the CRM already loads.
// Lost: why it was lost. Won: revenue and transaction. Proposal: where the proposal stands. Other stages stay plain.
import type { PayState } from './lead-payment';

export type LeadTone =
  | 'lost-payment' | 'lost-unreached' | 'lost-dropped'
  | 'won-high' | 'won-full' | 'won-part'
  | 'prop-payment' | 'prop-overdue' | 'prop-scheduled' | 'prop-none';

/** Verified revenue at or above this counts as a high-value Won lead. */
export const HIGH_REVENUE = 50_000;

export const leadToneLabel: Record<LeadTone, string> = {
  'lost-payment': 'Payment rejected',
  'lost-unreached': 'Never reached',
  'lost-dropped': 'Dropped after talks',
  'won-high': `High revenue (₹50k+)`,
  'won-full': 'Fully paid',
  'won-part': 'Part paid',
  'prop-payment': 'Payment to verify',
  'prop-overdue': 'Follow-up overdue',
  'prop-scheduled': 'Follow-up set',
  'prop-none': 'No follow-up date',
};

export const toneLegend: { stage: 'proposal' | 'won' | 'lost'; tones: LeadTone[] }[] = [
  { stage: 'proposal', tones: ['prop-payment', 'prop-overdue', 'prop-scheduled', 'prop-none'] },
  { stage: 'won', tones: ['won-high', 'won-full', 'won-part'] },
  { stage: 'lost', tones: ['lost-payment', 'lost-unreached', 'lost-dropped'] },
];

export function leadTone(l: { stage: string; amount: number; nextFollowUp: string | null; pay: PayState; verifiedRevenue: number; hasActivity: boolean; today: string }): LeadTone | null {
  if (l.stage === 'lost') return l.pay === 'rejected' ? 'lost-payment' : l.hasActivity ? 'lost-dropped' : 'lost-unreached';
  if (l.stage === 'won') {
    if (l.verifiedRevenue >= HIGH_REVENUE) return 'won-high';
    return l.amount > 0 && l.verifiedRevenue > 0 && l.verifiedRevenue < l.amount ? 'won-part' : 'won-full';
  }
  if (l.stage === 'proposal') {
    if (l.pay === 'unverified') return 'prop-payment';
    if (!l.nextFollowUp) return 'prop-none';
    return l.nextFollowUp.slice(0, 10) < l.today ? 'prop-overdue' : 'prop-scheduled';
  }
  return null;
}

/** Reasons the team picks when a lead is moved to Lost (saved as a "Lost reason:" note on the lead). */
export const LOST_REASONS = ['Not interested', 'Price too high', 'Chose a competitor', 'Not reachable', 'Budget / loan issue', 'Wrong or duplicate lead', 'Other'] as const;
const PREFIX = 'Lost reason: ';
export const lostReasonNote = (reason: string, detail: string) => `${PREFIX}${reason}${detail.trim() ? ` — ${detail.trim()}` : ''}`;
/** The latest reason picked for this lead (activities newest first), or null when nobody picked one. */
export function lostReasonOf(activities: { lead_id: string | null; body: string }[], leadId: string): string | null {
  const a = activities.find(x => x.lead_id === leadId && x.body.startsWith(PREFIX));
  return a ? a.body.slice(PREFIX.length).split(' — ')[0]!.trim() || null : null;
}
