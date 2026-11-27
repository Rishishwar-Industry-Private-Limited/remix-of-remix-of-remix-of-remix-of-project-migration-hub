import { describe, expect, it } from 'vitest';
import { buildBalanceSheet, computeValuation, type ValuationInput } from './valuation-engine';

const baseStartup: ValuationInput = {
  companyName: 'KrishiPulse AI',
  entityKind: 'startup',
  category: 'mvp',
  sector: 'AgriTech & AI',
  fundingAsk: 5_000_000,
  asOfDate: '2026-11-27',
  cashAndBank: 1_200_000,
  accountsReceivable: 300_000,
  inventoryAndPrepaid: 100_000,
  fixedAssetsNet: 400_000,
  intangibleAndIpAssets: 500_000,
  accountsPayableAndDues: 200_000,
  shortTermDebt: 0,
  longTermDebt: 300_000,
  paidUpCapital: 1_500_000,
  annualRevenue: 0,
  annualCogs: 0,
  annualOpex: 1_200_000,
  monthlyBurn: 150_000,
  yoyGrowthPct: 80,
  ideaQuality: 4,
  prototypeReadiness: 4,
  teamStrength: 4,
  marketSizeScore: 5,
  tractionAndIp: 3,
  hasCinOrReg: true,
  hasGst: false,
  hasDpiit: true,
  hasUdyam: false,
};

describe('valuation engine & balance sheet builder', () => {
  it('always balances Assets = Liabilities + Equity and calculates ratios', () => {
    const bs = buildBalanceSheet(baseStartup);
    expect(bs.totalAssets).toBe(2_500_000);
    expect(bs.totalLiabilities).toBe(500_000);
    expect(bs.totalEquity).toBe(2_000_000);
    expect(bs.reservesAndSurplus).toBe(500_000);
    expect(bs.balanced).toBe(true);
    expect(bs.runwayMonths).toBe(8);
  });

  it('uses Berkus & Scorecard methods for a pre-revenue MVP startup and normalizes weights to 100%', () => {
    const val = computeValuation(baseStartup);
    expect(val.recommendedValuation).toBeGreaterThan(10_000_000);
    expect(val.methods.some(m => m.id === 'berkus')).toBe(true);
    expect(val.methods.some(m => m.id === 'scorecard')).toBe(true);
    expect(val.methods.reduce((s, m) => s + m.weight, 0)).toBe(100);
    expect(val.rangeMin).toBeLessThan(val.recommendedValuation);
    expect(val.rangeMax).toBeGreaterThan(val.recommendedValuation);
  });

  it('uses EBITDA, Revenue, DCF and NAV floor for a profitable manufacturing business', () => {
    const biz = computeValuation({
      ...baseStartup,
      companyName: 'Shree Precision Components',
      entityKind: 'business',
      category: 'manufacturing',
      sector: 'Manufacturing',
      fixedAssetsNet: 18_000_000,
      cashAndBank: 4_000_000,
      longTermDebt: 5_000_000,
      annualRevenue: 40_000_000,
      annualCogs: 24_000_000,
      annualOpex: 8_000_000,
      yoyGrowthPct: 22,
      hasGst: true,
      hasUdyam: true,
    });
    expect(biz.methods.some(m => m.id === 'ebitda_multiple')).toBe(true);
    expect(biz.methods.some(m => m.id === 'dcf')).toBe(true);
    expect(biz.methods.some(m => m.id === 'nav')).toBe(true);
    expect(biz.methods.some(m => m.id === 'berkus')).toBe(false);
    expect(biz.recommendedValuation).toBeGreaterThanOrEqual(biz.balanceSheet.netAssetValue);
    expect(biz.confidence).toBe('High');
  });
});