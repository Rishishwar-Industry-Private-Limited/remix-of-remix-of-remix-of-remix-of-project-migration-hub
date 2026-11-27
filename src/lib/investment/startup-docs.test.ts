import { describe, expect, it } from 'vitest';
import { evaluateInvestmentChecklist, investmentChecklistForStartup } from './startup-docs';

describe('investment startup document checklist', () => {
  it('tailors required documents to stage (Idea vs Growth)', () => {
    const idea = investmentChecklistForStartup({ stage: 'Idea', investmentType: 'equity' });
    const growth = investmentChecklistForStartup({ stage: 'Growth', investmentType: 'equity' });
    expect(idea.some(i => i.kind === 'pitch_pdf' && i.required)).toBe(true);
    expect(idea.some(i => i.kind === 'tax_return')).toBe(false);
    expect(growth.some(i => i.kind === 'tax_return' && i.required)).toBe(true);
    expect(growth.some(i => i.kind === 'financial_statement' && i.required)).toBe(true);
  });

  it('adds regulated sector licence and debt disclosure when applicable', () => {
    const fintechDebt = investmentChecklistForStartup({ stage: 'Early stage', investmentType: 'debt', industry: 'FinTech Lending' });
    expect(fintechDebt.some(i => i.kind === 'license' && i.required)).toBe(true);
    expect(fintechDebt.some(i => i.kind === 'legal_disclosure' && i.required)).toBe(true);
  });

  it('computes uploaded and verified readiness accurately', () => {
    const items = investmentChecklistForStartup({ stage: 'Idea', investmentType: 'equity' });
    const evalRes = evaluateInvestmentChecklist(items, [
      { id: 'd1', name: 'Deck', kind: 'pitch_pdf', status: 'verified' },
      { id: 'd2', name: 'PAN', kind: 'pan_gst', status: 'pending' },
      { id: 'd3', name: 'Note', kind: 'other', status: 'rejected' },
    ]);
    expect(evalRes.requiredTotal).toBe(3);
    expect(evalRes.requiredUploaded).toBe(2);
    expect(evalRes.requiredVerified).toBe(1);
    expect(evalRes.readyPct).toBe(67);
  });
});