/** Browser-safe Indian startup Term-Sheet calculator, clause builder and founder-friendliness evaluator. */

export type InstrumentType = 'ccps' | 'equity' | 'ccd' | 'isafe';
export type LiquidationPref = '1x_non_participating' | '1x_participating' | '1.5x_non_participating';
export type AntiDilutionType = 'broad_weighted' | 'narrow_weighted' | 'none';
export type VestingSchedule = '4yr_1yr_cliff' | '3yr_1yr_cliff' | 'none';
export type BoardStructure = 'founder_majority' | 'balanced_independent' | 'observer_only';

export type TermSheetInput = {
  companyName: string;
  founders: string;
  investorLabel: string;
  roundName: string;
  investmentAmount: number;
  preMoneyValuation: number;
  existingShares: number;
  esopPoolPercent: number;
  instrument: InstrumentType;
  liquidationPref: LiquidationPref;
  antiDilution: AntiDilutionType;
  vesting: VestingSchedule;
  boardStructure: BoardStructure;
  exclusivityDays: number;
  proRataRights: boolean;
  informationRights: boolean;
  dragAlong: boolean;
  jurisdictionCity: string;
  date: string;
  specialConditions: string;
};

export const instrumentLabels: Record<InstrumentType, string> = {
  ccps: 'Compulsorily Convertible Preference Shares (CCPS)',
  equity: 'Common Equity Shares',
  ccd: 'Compulsorily Convertible Debentures (CCD)',
  isafe: 'India SAFE (iSAFE) / Convertible Note',
};

export const liquidationLabels: Record<LiquidationPref, string> = {
  '1x_non_participating': '1x Non-Participating (India standard)',
  '1x_participating': '1x Participating (Double-dip)',
  '1.5x_non_participating': '1.5x Non-Participating',
};

export const antiDilutionLabels: Record<AntiDilutionType, string> = {
  broad_weighted: 'Broad-Based Weighted Average (Standard)',
  narrow_weighted: 'Narrow-Based Weighted Average',
  none: 'No Anti-Dilution Protection',
};

export const vestingLabels: Record<VestingSchedule, string> = {
  '4yr_1yr_cliff': '4 years monthly vesting with 1-year cliff',
  '3yr_1yr_cliff': '3 years quarterly vesting with 1-year cliff',
  none: 'No reverse vesting',
};

export const boardLabels: Record<BoardStructure, string> = {
  observer_only: 'Founder-led Board + 1 Investor Observer Seat',
  founder_majority: '2 Founder Directors + 1 Investor Nominee Director',
  balanced_independent: '1 Founder Director + 1 Investor Director + 1 Mutually Agreed Independent',
};

export type TermSheetMetrics = {
  preMoney: number;
  investment: number;
  postMoney: number;
  investorEquityPercent: number;
  esopPoolPercent: number;
  foundersPostPercent: number;
  pricePerShare: number;
  newInvestorShares: number;
  esopShares: number;
  postRoundTotalShares: number;
  friendliness: { rating: 'founder_friendly' | 'balanced' | 'investor_heavy'; notes: string[] };
};

export function calculateTermSheet(input: TermSheetInput): TermSheetMetrics {
  const investment = Number(input.investmentAmount);
  const preMoney = Number(input.preMoneyValuation);
  const existingShares = Number(input.existingShares);
  const esopPct = Number(input.esopPoolPercent);
  const exclusivity = Number(input.exclusivityDays);

  if (!Number.isFinite(investment) || investment <= 0) throw new Error('Investment amount must be greater than zero.');
  if (!Number.isFinite(preMoney) || preMoney <= 0) throw new Error('Pre-money valuation must be greater than zero.');
  if (!Number.isFinite(existingShares) || existingShares <= 0) throw new Error('Existing share count must be greater than zero.');
  if (!Number.isFinite(esopPct) || esopPct < 0 || esopPct >= 50) throw new Error('ESOP pool must be between 0% and 49%.');
  if (!Number.isFinite(exclusivity) || exclusivity < 0 || exclusivity > 180) throw new Error('Exclusivity period must be between 0 and 180 days.');

  const postMoney = preMoney + investment;
  const investorEquityPercent = (investment / postMoney) * 100;
  const foundersPostPercent = Math.max(0, 100 - investorEquityPercent - esopPct);
  if (foundersPostPercent <= 0) throw new Error('Investor equity plus ESOP pool cannot reach or exceed 100%.');

  const postRoundTotalShares = Math.round(existingShares / (foundersPostPercent / 100));
  const newInvestorShares = Math.round(postRoundTotalShares * (investorEquityPercent / 100));
  const esopShares = Math.max(0, postRoundTotalShares - existingShares - newInvestorShares);
  const pricePerShare = newInvestorShares > 0 ? investment / newInvestorShares : 0;

  const notes: string[] = [];
  let riskPoints = 0;
  if (input.liquidationPref === '1x_participating') { riskPoints += 2; notes.push('Participating preference allows double-dipping on exit; standard India seed rounds use 1x non-participating.'); }
  if (input.liquidationPref === '1.5x_non_participating') { riskPoints += 1; notes.push('1.5x liquidation multiple increases preference stack above standard 1x.'); }
  if (input.antiDilution === 'narrow_weighted') { riskPoints += 1; notes.push('Narrow-based anti-dilution dilutes founders more heavily in a down round than broad-based.'); }
  if (exclusivity > 45) { riskPoints += 1; notes.push(`${exclusivity}-day exclusivity locks out other investors longer than the usual 30–45 day window.`); }
  if (investorEquityPercent > 30) { riskPoints += 1; notes.push(`Dilution of ${investorEquityPercent.toFixed(1)}% in one round is high for early-stage founders.`); }
  if (esopPct > 15) { riskPoints += 1; notes.push(`A ${esopPct}% pre-money ESOP pool reduces founder shareholding before the round.`); }
  if (notes.length === 0) notes.push('Terms align with standard founder-friendly Indian early-stage market benchmarks.');

  const rating = riskPoints >= 3 ? 'investor_heavy' : riskPoints >= 1 ? 'balanced' : 'founder_friendly';
  return {
    preMoney,
    investment,
    postMoney,
    investorEquityPercent,
    esopPoolPercent: esopPct,
    foundersPostPercent,
    pricePerShare,
    newInvestorShares,
    esopShares,
    postRoundTotalShares,
    friendliness: { rating, notes },
  };
}

export type TermClause = { title: string; body: string };

const fmtInr = (n: number) => `INR ${Math.round(n).toLocaleString('en-IN')}`;

export function buildTermSheetClauses(input: TermSheetInput, m: TermSheetMetrics): TermClause[] {
  const company = input.companyName.trim() || '[Startup / Company Name]';
  const investor = input.investorLabel.trim() || '[Lead Investor / Syndicate]';
  const city = input.jurisdictionCity.trim() || 'New Delhi';
  const clauses: TermClause[] = [
    { title: '1. Issuer & Round', body: `${company} ("Company"), promoted by ${input.founders.trim() || '[Founders]'}, proposes to raise ${fmtInr(m.investment)} in its ${input.roundName.trim() || 'Seed'} financing round from ${investor} ("Investor").` },
    { title: '2. Valuation & Instrument', body: `Pre-money valuation of ${fmtInr(m.preMoney)} and post-money valuation of ${fmtInr(m.postMoney)} via issuance of ${instrumentLabels[input.instrument]}. Investor shall hold ${m.investorEquityPercent.toFixed(2)}% on a fully diluted basis (${m.newInvestorShares.toLocaleString('en-IN')} shares at ~INR ${m.pricePerShare.toFixed(2)}/share).` },
    { title: '3. ESOP Pool', body: m.esopPoolPercent > 0 ? `An unallocated Employee Stock Option Pool of ${m.esopPoolPercent.toFixed(1)}% (${m.esopShares.toLocaleString('en-IN')} shares) shall be created/topped-up on a pre-money basis, leaving Founders at ${m.foundersPostPercent.toFixed(2)}% post-closing.` : `No additional pre-money ESOP pool expansion is contemplated in this round. Founders retain ${m.foundersPostPercent.toFixed(2)}% post-closing.` },
    { title: '4. Liquidation Preference', body: `${liquidationLabels[input.liquidationPref]}. In the event of a liquidity event or winding up, preference holders receive proceeds per this waterfall before distribution to common shareholders.` },
    { title: '5. Anti-Dilution Protection', body: `${antiDilutionLabels[input.antiDilution]} applicable to qualified down-round issuances, subject to customary carve-outs (ESOPs, stock splits, strategic debt warrants).` },
    { title: '6. Founder Vesting & Lock-in', body: `${vestingLabels[input.vesting]}. Unvested shares are subject to repurchase at face value upon voluntary resignation or termination for Cause.` },
    { title: '7. Board & Governance', body: `${boardLabels[input.boardStructure]}. Customary affirmative voting rights (reserved matters) shall be detailed in the Shareholders' Agreement (SHA).` },
    { title: '8. Investor Rights', body: [input.proRataRights ? 'Pro-rata participation rights in future qualified financing rounds.' : null, input.informationRights ? 'Monthly MIS, quarterly financials and annual audited accounts within statutory timelines.' : null, input.dragAlong ? 'Customary Tag-Along and Drag-Along rights exercisable after the exit horizon.' : null].filter(Boolean).join(' ') || 'Standard statutory shareholder rights under the Companies Act, 2013.' },
    { title: '9. Exclusivity & Confidentiality', body: `For ${input.exclusivityDays} days from execution of this Term Sheet, the Company shall not solicit or negotiate competing equity offers. Confidentiality and Exclusivity clauses are binding; all commercial terms remain non-binding subject to due diligence and definitive agreements (SSA & SHA).` },
    { title: '10. Governing Law & Dispute Resolution', body: `Governed by the laws of India. Any disputes shall be resolved by arbitration under the Arbitration and Conciliation Act, 1996, seated in ${city}.` },
  ];
  if (input.specialConditions.trim()) {
    clauses.push({ title: '11. Special Conditions & Milestones', body: input.specialConditions.trim() });
  }
  return clauses;
}

export function termSheetPlainText(input: TermSheetInput, m: TermSheetMetrics): string {
  const clauses = buildTermSheetClauses(input, m);
  return [
    'NON-BINDING INDICATIVE TERM SHEET',
    `Company: ${input.companyName || '—'} | Round: ${input.roundName || 'Seed'} | Date: ${input.date}`,
    `Investment: ${fmtInr(m.investment)} | Pre-Money: ${fmtInr(m.preMoney)} | Post-Money: ${fmtInr(m.postMoney)} | Investor Equity: ${m.investorEquityPercent.toFixed(2)}%`,
    '',
    ...clauses.flatMap(c => [c.title, c.body, '']),
    'Disclaimer: Indicative summary generated on the RILOYD Client Portal for discussion purposes only. Consult qualified legal counsel before execution.',
  ].join('\n');
}