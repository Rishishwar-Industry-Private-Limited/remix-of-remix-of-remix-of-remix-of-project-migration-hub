import { describe, expect, it } from 'vitest';
import { businessCategories, categoriesForKind, categoryGroup, defaultCategoryForKind, juryBlock, matchVentureChecklist, resolveVentureCategory, roundScore, stageProgress, startupCategories, startupChecklist, type Stage } from './rules';

const stages: Stage[] = [
  { id: 's1', name: 'Screening', position: 10, jury_round: null, active: true },
  { id: 'j1', name: 'Jury 1', position: 20, jury_round: 1, active: true },
  { id: 'j2', name: 'Jury 2', position: 30, jury_round: 2, active: true },
  { id: 'dd', name: 'Due diligence', position: 40, jury_round: null, active: true },
];
const ev = (round: number, decision: string) => ({ round, decision, innovation: 8, market: 7, team: 9, feasibility: 6 });

describe('mandatory jury rounds', () => {
  it('allows moving into Jury Round 1 without any evaluation', () => { expect(juryBlock(stages, [], stages[1]!)).toBeNull(); });
  it('blocks Jury Round 2 until Round 1 is cleared', () => { expect(juryBlock(stages, [ev(1, 'revise')], stages[2]!)).toBe(1); });
  it('blocks due diligence until Round 2 is cleared too', () => { expect(juryBlock(stages, [ev(1, 'cleared')], stages[3]!)).toBe(2); });
  it('allows due diligence after both rounds are cleared', () => { expect(juryBlock(stages, [ev(1, 'cleared'), ev(2, 'cleared')], stages[3]!)).toBeNull(); });
  it('blocks marking funded until both rounds are cleared', () => { expect(juryBlock(stages, [ev(1, 'cleared')], 'funded')).toBe(2); });
});

describe('scores and progress', () => {
  it('averages the 40-point jury score per juror', () => { expect(roundScore([ev(1, 'cleared'), { ...ev(1, 'revise'), innovation: 4 }], 1)).toEqual({ count: 2, average: 28 }); });
  it('shows progress through active stages', () => { expect(stageProgress(stages, 'j2', 'active')).toBe(75); expect(stageProgress(stages, 's1', 'funded')).toBe(100); });
});

describe('tailored startup document checklists', () => {
  it('adds sector and funding-type documents for a food startup raising equity', () => {
    const list = startupChecklist({ category: 'early_traction', kind: 'startup', sector: 'Food & AgriTech', fundingType: 'equity' });
    expect(list.some(i => /CIN/i.test(i.docType))).toBe(true);
    expect(list.some(i => /FSSAI/i.test(i.docType) && i.required)).toBe(true);
  });
  it('uses statutory hiring checklist for manpower clients', () => {
    const list = startupChecklist({ category: 'growth', kind: 'manpower_client', sector: 'IT' });
    expect(list.some(i => /PF \/ ESIC/i.test(i.docType))).toBe(true);
    expect(list.some(i => /Pitch deck/i.test(i.docType))).toBe(false);
  });
  it('adds debt schedule for debt funding and matches uploaded vs approved counts', () => {
    const list = startupChecklist({ category: 'idea', kind: 'startup', fundingType: 'debt' });
    expect(list.some(i => /debt schedule/i.test(i.docType) && i.required)).toBe(true);
    const matched = matchVentureChecklist(list, [
      { id: '1', doc_type: 'Pitch deck', status: 'approved', file_path: 'a/b.pdf', file_name: 'deck.pdf', review_note: '' },
      { id: '2', doc_type: 'Founder ID proof (PAN / Aadhaar)', status: 'pending_review', file_path: 'a/id.pdf', file_name: 'id.pdf', review_note: '' },
    ]);
    expect(matched.requiredApproved).toBe(1);
    expect(matched.requiredUploaded).toBe(2);
  });

  it('separates startup and business categories and returns tailored checklists', () => {
    expect(categoriesForKind('startup')).toContain('deeptech');
    expect(categoriesForKind('startup')).not.toContain('manufacturing');
    expect(categoriesForKind('business')).toContain('manufacturing');
    expect(categoriesForKind('business')).not.toContain('idea');
    expect(categoryGroup('deeptech')).toBe('startup');
    expect(categoryGroup('franchise_expansion')).toBe('business');
    expect(defaultCategoryForKind('business')).toBe('msme');
    expect(startupCategories.length).toBeGreaterThanOrEqual(6);
    expect(businessCategories.length).toBeGreaterThanOrEqual(6);
    const mfg = startupChecklist({ category: 'manufacturing', kind: 'business' });
    expect(mfg.some(i => /Factory licence/i.test(i.docType))).toBe(true);
    expect(resolveVentureCategory('startup', 'DeepTech / AI / Hardware')).toBe('deeptech');
    expect(resolveVentureCategory('startup', 'Prototype')).toBe('mvp');
    expect(resolveVentureCategory('business', 'Manufacturing & Industrial')).toBe('manufacturing');
    expect(resolveVentureCategory('business', '')).toBe('msme');
  });
});
