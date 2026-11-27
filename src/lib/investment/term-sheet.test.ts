import { describe, expect, it } from 'vitest';
import { buildTermSheetClauses, calculateTermSheet, termSheetPlainText, type TermSheetInput } from './term-sheet';

const base: TermSheetInput = {
  companyName: 'AgroNext Pvt Ltd',
  founders: 'Aarav Sharma, Meera Nair',
  investorLabel: 'Lead Seed Syndicate',
  roundName: 'Seed Round',
  investmentAmount: 10_000_000,
  preMoneyValuation: 40_000_000,
  existingShares: 100_000,
  esopPoolPercent: 10,
  instrument: 'ccps',
  liquidationPref: '1x_non_participating',
  antiDilution: 'broad_weighted',
  vesting: '4yr_1yr_cliff',
  boardStructure: 'founder_majority',
  exclusivityDays: 30,
  proRataRights: true,
  informationRights: true,
  dragAlong: true,
  jurisdictionCity: 'Bengaluru',
  date: '2026-11-27',
  specialConditions: '',
};

describe('term-sheet calculator & clauses', () => {
  it('computes post-money, equity dilution, ESOP pool and founder-friendly rating', () => {
    const m = calculateTermSheet(base);
    expect(m.postMoney).toBe(50_000_000);
    expect(m.investorEquityPercent).toBeCloseTo(20, 4);
    expect(m.foundersPostPercent).toBeCloseTo(70, 4);
    expect(m.friendliness.rating).toBe('founder_friendly');
    expect(m.newInvestorShares).toBeGreaterThan(0);
    expect(m.esopShares).toBeGreaterThan(0);
  });

  it('flags investor-heavy terms when participating preference and long exclusivity are set', () => {
    const m = calculateTermSheet({ ...base, liquidationPref: '1x_participating', antiDilution: 'narrow_weighted', exclusivityDays: 75 });
    expect(m.friendliness.rating).toBe('investor_heavy');
    expect(m.friendliness.notes.some(n => /double-dipping/i.test(n))).toBe(true);
  });

  it('rejects invalid zero or negative inputs and excessive ESOP pool', () => {
    expect(() => calculateTermSheet({ ...base, investmentAmount: 0 })).toThrow();
    expect(() => calculateTermSheet({ ...base, preMoneyValuation: -500 })).toThrow();
    expect(() => calculateTermSheet({ ...base, esopPoolPercent: 60 })).toThrow();
  });

  it('builds numbered clauses including special conditions and plain text summary', () => {
    const input = { ...base, specialConditions: 'Tranche 2 linked to ₹10L MRR.' };
    const m = calculateTermSheet(input);
    const clauses = buildTermSheetClauses(input, m);
    expect(clauses.length).toBe(11);
    expect(termSheetPlainText(input, m)).toContain('AgroNext Pvt Ltd');
    expect(termSheetPlainText(input, m)).toContain('Tranche 2 linked to');
  });
});