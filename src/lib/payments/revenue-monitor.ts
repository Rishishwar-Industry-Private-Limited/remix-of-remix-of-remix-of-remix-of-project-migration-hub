/** Revenue monitor numbers: verified + non-verified = total, and net = verified minus what was paid out. */

export type RevenueMonitor = {
  verified: number | null;
  unverified: number | null;
  total: number | null;
  refunds: number | null;
  expenses: number | null;
  payouts: number | null;
  deductions: number | null;
  net: number | null;
  counts: { verified?: number; unverified?: number; rejected?: number } | null;
  by_source: { source: string; verified: number; unverified: number; transactions: number }[] | null;
  by_person: { owner: string | null; verified: number; unverified: number; transactions: number }[] | null;
};

const n = (v: unknown) => Number(v ?? 0) || 0;

/** The five headline figures, always recomputed from the parts so the cards can never disagree. */
export function revenueTotals(m: Pick<RevenueMonitor, 'verified' | 'unverified' | 'refunds' | 'expenses' | 'payouts'>) {
  const verified = n(m.verified);
  const unverified = n(m.unverified);
  const deductions = n(m.refunds) + n(m.expenses) + n(m.payouts);
  return { verified, unverified, total: verified + unverified, deductions, net: verified - deductions };
}

/** Card order and wording shown on the Admin screen. */
export function revenueCards(m: RevenueMonitor) {
  const t = revenueTotals(m);
  return [
    { key: 'verified', label: 'Verified revenue', value: t.verified, note: `${n(m.counts?.verified)} transactions checked` },
    { key: 'unverified', label: 'Non-verified revenue', value: t.unverified, note: `${n(m.counts?.unverified)} transactions waiting for a check` },
    { key: 'total', label: 'Total revenue', value: t.total, note: 'Verified + non-verified' },
    { key: 'deductions', label: 'Paid out', value: t.deductions, note: `Refunds ${n(m.refunds)} · expenses ${n(m.expenses)} · payouts ${n(m.payouts)}` },
    { key: 'net', label: 'Net revenue', value: t.net, note: 'Verified revenue minus refunds, expenses and payouts' },
  ];
}
