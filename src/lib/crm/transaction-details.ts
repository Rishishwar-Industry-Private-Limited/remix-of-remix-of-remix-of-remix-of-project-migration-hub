import { shownTxn } from '../payments/refs';

export type LeadTransaction = {
  id: string; lead_id: string | null; owner_id: string | null; amount: number;
  collected_on: string; mode: string; reference: string | null; bank_reference: string | null;
  payer_name: string | null; status: string; verified_at: string | null; verify_note: string | null;
};
const key = (value: string | null) => (value ?? '').trim().toLowerCase().replace(/\s+/g, '');
/** Form payments and their mirrored collections describe the same transaction, not two payments. */
export function transactionsForLead(leadId: string, collections: LeadTransaction[], forms: LeadTransaction[]): LeadTransaction[] {
  const rows = collections.filter(c => c.lead_id === leadId && c.status !== 'rejected');
  return [...rows, ...forms.filter(f => f.lead_id === leadId && f.status !== 'rejected' && !rows.some(c => {
    const refs = [key(c.reference), key(c.bank_reference)].filter(Boolean);
    return [key(f.reference), key(f.bank_reference)].some(r => r !== '' && refs.includes(r));
  }))];
}
export function transactionSummary(row: LeadTransaction): string {
  return [shownTxn(row.reference, row.bank_reference) || 'Cash / no ID', row.bank_reference ? `UTR ${row.bank_reference}` : '',
    `₹${row.amount.toLocaleString('en-IN')}`, row.mode, row.collected_on, row.payer_name || '', row.status, 'Locked'].filter(Boolean).join(' · ');
}