import { describe, expect, it } from 'vitest';
import { evaluateFundingReadiness } from './compliance-pipeline';

describe('auto-compliance & funding readiness pipeline', () => {
  it('prompts missing GST, Balance Sheet, Valuation Sheet and mandatory docs for an early traction startup', () => {
    const res = evaluateFundingReadiness({
      client: { name: 'AgroNext', kind: 'startup', category: 'early_traction', sector: 'Food & AgriTech', city: 'Jaipur', founder_name: 'Aarav', cin: '', gst: '' },
      fundingType: 'equity',
      ventureDocs: [],
      investmentDocsCount: 0,
      capTableCount: 0,
      latestValuation: null,
    });
    expect(res.readyForFunding).toBe(false);
    expect(res.missingActions.some(a => a.id === 'statutory-cin')).toBe(true);
    expect(res.missingActions.some(a => a.id === 'statutory-gst')).toBe(true);
    expect(res.missingActions.some(a => a.id === 'fin-balance-sheet')).toBe(true);
    expect(res.missingActions.some(a => a.id === 'fin-valuation-draft')).toBe(true);
    expect(res.missingActions.some(a => a.id === 'verify-valuation')).toBe(true);
  });

  it('marks funding ready when profile, compliances, docs, balance sheet and signed valuation are complete', () => {
    const res = evaluateFundingReadiness({
      client: { name: 'IdeaBox', kind: 'startup', category: 'idea', sector: 'SaaS', city: 'Pune', founder_name: 'Meera', cin: 'U72900MH2025PTC123456', gst: '' },
      fundingType: 'equity',
      ventureDocs: [
        { id: '1', doc_type: 'Pitch deck', status: 'approved', file_path: 'a.pdf', file_name: 'deck.pdf', review_note: '' },
        { id: '2', doc_type: 'Founder ID proof (PAN / Aadhaar)', status: 'approved', file_path: 'b.pdf', file_name: 'id.pdf', review_note: '' },
        { id: '3', doc_type: 'Problem & solution note', status: 'approved', file_path: 'c.pdf', file_name: 'note.pdf', review_note: '' },
      ],
      investmentDocsCount: 2,
      capTableCount: 2,
      latestValuation: { status: 'verified', calculated_valuation: 25_000_000, hasBalanceSheet: true, signaturesCount: 1 },
    });
    expect(res.readyForFunding).toBe(true);
    expect(res.readinessScore).toBe(100);
  });
});