import { describe, expect, it } from 'vitest';
import { canDecideClaim, canOpenClaimProof, filterClaimableLeads, isOwnProofPath, shapeClaimableLead } from './lead-claims';

const claim = { claimantId: 'bde-1', proofPath: 'claims/bde-1/proof.pdf' };
const user = (userId: string, isAdmin = false, isSupport = false) => ({ userId, isAdmin, isSupport });

describe('lead claim proof access', () => {
  it('claimant can open own proof', () => expect(canOpenClaimProof(user('bde-1'), claim)).toBe(true));
  it('another sales person cannot open it', () => expect(canOpenClaimProof(user('bde-2'), claim)).toBe(false));
  it('Admin can review it', () => expect(canOpenClaimProof(user('adm', true), claim)).toBe(true));
  it('Support can review it', () => expect(canOpenClaimProof(user('sup', false, true), claim)).toBe(true));
  it('nothing to open without a file', () => expect(canOpenClaimProof(user('bde-1'), { ...claim, proofPath: null })).toBe(false));
  it('only Admin/Support decide', () => { expect(canDecideClaim(user('bde-1'))).toBe(false); expect(canDecideClaim(user('sup', false, true))).toBe(true); });
  it('upload path must be own folder', () => { expect(isOwnProofPath('bde-1', 'claims/bde-1/a.png')).toBe(true); expect(isOwnProofPath('bde-1', 'claims/bde-2/a.png')).toBe(false); expect(isOwnProofPath('bde-1', 'claims/bde-1/../bde-2/a')).toBe(false); });
});

describe('claimable lead rows and search', () => {
  const lead = shapeClaimableLead({ id: 'lead-1', title: 'Education application', created_at: '2026-01-01T10:00:00Z', source: 'education' },
    { full_name: '  Asha Sharma  ', phone: '+91 98765 43210' }, ['TXN-AbC123', 'UTR-456', 'TXN-AbC123', null, ' '], { name: 'Meera Singh', phone: '+91 90000 11111' });
  const other = shapeClaimableLead({ id: 'lead-2', title: 'Programme application', created_at: '2026-01-02T10:00:00Z', source: 'programme' },
    { full_name: 'Ravi Kumar', phone: '8123456789' }, ['PAY-999'], null);
  const rows = [lead, other];
  it('uses the customer name and removes repeated references', () => {
    expect(lead.name).toBe('Asha Sharma');
    expect(lead.references).toEqual(['TXN-AbC123', 'UTR-456']);
  });
  it('finds by mobile digits whatever the formatting', () => expect(filterClaimableLeads(rows, '9876543210').map(r => r.id)).toEqual(['lead-1']));
  it('finds by transaction ID ignoring case', () => expect(filterClaimableLeads(rows, 'txn-abc123').map(r => r.id)).toEqual(['lead-1']));
  it('finds by coordinator name', () => expect(filterClaimableLeads(rows, 'meera singh').map(r => r.id)).toEqual(['lead-1']));
  it('empty search shows all, unknown shows none', () => {
    expect(filterClaimableLeads(rows, '  ')).toHaveLength(2);
    expect(filterClaimableLeads(rows, 'not-present')).toEqual([]);
  });
  it('falls back to the lead title without customer details', () => {
    expect(shapeClaimableLead({ id: 'x', title: 'Original title', created_at: '2026-01-01', source: 'manual' }, null, [], null)).toMatchObject({ name: 'Original title', mobile: '', references: [] });
  });
});
