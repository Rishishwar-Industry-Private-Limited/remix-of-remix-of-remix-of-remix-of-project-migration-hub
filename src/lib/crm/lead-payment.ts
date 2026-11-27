// Payment state of a CRM lead, from its sales collections and its form payment.
// Won needs a verified payment; a rejected payment (with nothing else pending or verified) moves the lead to Lost;
// a lead with no payment or transaction ID stays open as "Payment pending". Mirrors database/update-2026-11-23-payments-won-lost.sql.
export type PayState = 'verified' | 'unverified' | 'rejected' | 'none';
export type PayEntry = { lead_id: string; status: string; reference?: string | null };

const norm = (s: string): Exclude<PayState, 'none'> | null => {
  const v = s.toLowerCase();
  if (v === 'verified' || v === 'paid') return 'verified';
  if (v === 'rejected' || v === 'failed') return 'rejected';
  if (v === 'unverified' || v === 'reference_submitted' || v === 'pending' || v === 'submitted') return 'unverified';
  return null;
};

/** verified beats unverified beats rejected; entries without a transaction ID (e.g. 'created') do not count. */
export function leadPaymentStates(entries: PayEntry[]): Record<string, PayState> {
  const rank: Record<PayState, number> = { none: 0, rejected: 1, unverified: 2, verified: 3 };
  const out: Record<string, PayState> = {};
  for (const e of entries) {
    const s = norm(e.status); if (!s) continue;
    if (s === 'unverified' && e.reference !== undefined && !(e.reference ?? '').trim()) continue;
    const cur = out[e.lead_id] ?? 'none';
    if (rank[s] > rank[cur]) out[e.lead_id] = s;
  }
  return out;
}

export function canMoveToStage(stage: string, state: PayState, referralCode = ''): { ok: true } | { ok: false; reason: string } {
  if (stage === 'won' && state !== 'verified') return { ok: false, reason: state === 'unverified' ? 'Payment is waiting for verification. The lead moves to Won automatically once Accounts verifies it.' : 'A lead can be Won only after its payment is verified.' };
  if (state === 'unverified' && stage !== 'proposal') return { ok: false, reason: 'An unverified transaction keeps this lead in Proposal.' };
  if (state === 'none' && stage !== 'lost' && stage !== (referralCode.trim() ? 'contacted' : 'new')) return { ok: false, reason: 'Without a transaction, referral leads stay Contacted and other leads stay New.' };
  if (state === 'rejected' && stage !== 'lost') return { ok: false, reason: 'Rejected payments keep this lead in Lost.' };
  return { ok: true };
}

/** Stage a lead should show for its payment state; null = keep the stage the team set. */
export function stageForPayment(stage: string, state: PayState, referralCode = ''): 'new' | 'contacted' | 'proposal' | 'won' | 'lost' | null {
  if (state === 'rejected' && stage !== 'lost') return 'lost';
  if (state === 'unverified' && stage !== 'proposal') return 'proposal';
  if (state === 'none' && stage !== 'lost') {
    const expected = referralCode.trim() ? 'contacted' : 'new';
    return stage === expected ? null : expected;
  }
  return null;
}

export const payStateLabel: Record<PayState, string> = { verified: 'Paid', unverified: 'Payment to verify', rejected: 'Payment rejected', none: 'Payment pending' };
