import { expect, it } from 'vitest';
import { transactionsForLead, type LeadTransaction } from './transaction-details';
const row: LeadTransaction = { id: 'c', lead_id: 'lead', owner_id: null, amount: 500, collected_on: '2026-11-26', mode: 'upi', reference: 'TX1', bank_reference: 'UTR1', payer_name: 'Payer', status: 'unverified', verified_at: null, verify_note: '' };
it('includes an unverified form payment without a collection', () => {
  expect(transactionsForLead('lead', [], [row])).toEqual([row]);
});
it('deduplicates only the same reference, retaining different pending payments', () => {
  expect(transactionsForLead('lead', [row], [{ ...row, id: 'form' }, { ...row, id: 'other', reference: 'TX2', bank_reference: 'UTR2' }]).map(r => r.id)).toEqual(['c', 'other']);
});
it('cash collections remain transactions even without an ID', () => {
  expect(transactionsForLead('lead', [{ ...row, mode: 'cash', reference: '', bank_reference: '' }], [])).toHaveLength(1);
});