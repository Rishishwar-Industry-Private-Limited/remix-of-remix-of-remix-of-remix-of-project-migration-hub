/** Recorded transaction details are read-only before and after verification. */

export type CollectionDetails = {
  amount: number;
  collected_on: string;
  mode: string;
  reference: string | null;
  bank_reference: string | null;
  payer_name: string | null;
};

/** The fields that describe the transaction itself (not the approval note or the status). */
export const TRANSACTION_FIELDS = ['amount', 'collected_on', 'mode', 'reference', 'bank_reference', 'payer_name'] as const;

/** Both pending and verified recorded transactions are immutable. */
export function detailsLocked(row: { status: string }): boolean {
  return row.status === 'verified' || row.status === 'unverified';
}

/** True when the proposed edit changes any transaction detail of an already verified payment. */
export function blockedAfterVerify(before: CollectionDetails & { status: string }, after: Partial<CollectionDetails>): boolean {
  if (!detailsLocked(before)) return false;
  return TRANSACTION_FIELDS.some(field => {
    const next = after[field];
    if (next === undefined) return false;
    return String(next ?? '') !== String(before[field] ?? '');
  });
}
