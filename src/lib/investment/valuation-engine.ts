/**
 * Browser-safe Indian Startup & Business Valuation Engine + Guided Q&A Balance Sheet & P&L Builder.
 * Combines Berkus, Scorecard, Revenue Multiple, EBITDA Multiple, 3-Year DCF, and Net Asset Value (NAV)
 * weighted by entity kind (startup vs business), category/stage, sector, and profitability.
 */

export type ValuationEntityKind = 'startup' | 'business';

export type BalanceSheetInput = {
  asOfDate: string;
  cashAndBank: number;
  accountsReceivable: number;
  inventoryAndPrepaid: number;
  fixedAssetsNet: number;
  intangibleAndIpAssets: number;
  accountsPayableAndDues: number;
  shortTermDebt: number;
  longTermDebt: number;
  paidUpCapital: number;
  annualRevenue: number;
  annualCogs: number;
  annualOpex: number;
  monthlyBurn: number;
  yoyGrowthPct: number;
};

export type ValuationInput = BalanceSheetInput & {
  companyName: string;
  entityKind: ValuationEntityKind;
  category: string;
  sector: string;
  fundingAsk: number;
  // Qualitative 1-5 pillar ratings (used for Berkus & Scorecard on pre-revenue / early startups)
  ideaQuality: number;       // 1-5
  prototypeReadiness: number;// 1-5
  teamStrength: number;      // 1-5
  marketSizeScore: number;   // 1-5
  tractionAndIp: number;     // 1-5
  // Regulatory / compliance flags
  hasCinOrReg: boolean;
  hasGst: boolean;
  hasDpiit: boolean;
  hasUdyam: boolean;
};

export type BalanceSheetSummary = {
  asOfDate: string;
  currentAssets: number;
  nonCurrentAssets: number;
  totalAssets: number;
  currentLiabilities: number;
  nonCurrentLiabilities: number;
  totalLiabilities: number;
  paidUpCapital: number;
  reservesAndSurplus: number;
  totalEquity: number;
  netAssetValue: number;
  balanced: boolean;
  grossProfit: number;
  grossMarginPct: number;
  ebitda: number;
  ebitdaMarginPct: number;
  currentRatio: number | null;
  debtToEquity: number | null;
  runwayMonths: number | null;
};

export type ValuationMethodBreakdown = {
  id: 'berkus' | 'scorecard' | 'revenue_multiple' | 'ebitda_multiple' | 'dcf' | 'nav';
  name: string;
  value: number;
  weight: number; // 0-100
  formula: string;
  rationale: string;
};

export type ValuationSummary = {
  recommendedValuation: number;
  rangeMin: number;
  rangeMax: number;
  confidence: 'High' | 'Medium' | 'Indicative';
  impliedDilutionPct: number | null;
  methods: ValuationMethodBreakdown[];
  assumptions: string[];
  limitations: string[];
  balanceSheet: BalanceSheetSummary;
};

export type VerifierSignature = {
  role: 'rm' | 'jury' | 'admin';
  user_id: string;
  signer_name: string;
  designation: string;
  decision: 'verified' | 'revision_requested' | 'rejected';
  verified_valuation: number;
  remarks: string;
  signature_text: string;
  signature_image?: string;
  stamp_image?: string;
  email?: string;
  phone?: string;
  signed_at: string;
  verification_hash: string;
};

const num = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
const clampRating = (v: number) => Math.max(1, Math.min(5, Number.isFinite(v) ? v : 3));

export function buildBalanceSheet(input: BalanceSheetInput): BalanceSheetSummary {
  const cash = num(input.cashAndBank);
  const rec = num(input.accountsReceivable);
  const inv = num(input.inventoryAndPrepaid);
  const fixed = num(input.fixedAssetsNet);
  const ip = num(input.intangibleAndIpAssets);

  const payables = num(input.accountsPayableAndDues);
  const stDebt = num(input.shortTermDebt);
  const ltDebt = num(input.longTermDebt);
  const paidUp = num(input.paidUpCapital);

  const currentAssets = cash + rec + inv;
  const nonCurrentAssets = fixed + ip;
  const totalAssets = currentAssets + nonCurrentAssets;

  const currentLiabilities = payables + stDebt;
  const nonCurrentLiabilities = ltDebt;
  const totalLiabilities = currentLiabilities + nonCurrentLiabilities;

  const netAssetValue = totalAssets - totalLiabilities;
  const reservesAndSurplus = netAssetValue - paidUp;
  const totalEquity = paidUp + reservesAndSurplus;
  const balanced = Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01;

  const rev = num(input.annualRevenue);
  const cogs = num(input.annualCogs);
  const opex = num(input.annualOpex);
  const grossProfit = rev - cogs;
  const grossMarginPct = rev > 0 ? (grossProfit / rev) * 100 : 0;
  const ebitda = grossProfit - opex;
  const ebitdaMarginPct = rev > 0 ? (ebitda / rev) * 100 : 0;

  const totalDebt = stDebt + ltDebt;
  const currentRatio = currentLiabilities > 0 ? Math.round((currentAssets / currentLiabilities) * 100) / 100 : null;
  const debtToEquity = totalEquity > 0 ? Math.round((totalDebt / totalEquity) * 100) / 100 : null;
  const burn = num(input.monthlyBurn);
  const runwayMonths = burn > 0 ? Math.round((cash / burn) * 10) / 10 : null;

  return {
    asOfDate: input.asOfDate || new Date().toISOString().slice(0, 10),
    currentAssets,
    nonCurrentAssets,
    totalAssets,
    currentLiabilities,
    nonCurrentLiabilities,
    totalLiabilities,
    paidUpCapital: paidUp,
    reservesAndSurplus,
    totalEquity,
    netAssetValue,
    balanced,
    grossProfit,
    grossMarginPct,
    ebitda,
    ebitdaMarginPct,
    currentRatio,
    debtToEquity,
    runwayMonths,
  };
}

function sectorMultiples(sector: string, kind: ValuationEntityKind): { revMultiple: number; ebitdaMultiple: number; label: string } {
  const s = sector.trim().toLowerCase();
  if (kind === 'business') {
    if (/manufactur|industrial|pharma|chem|ev|energy/.test(s)) return { revMultiple: 1.4, ebitdaMultiple: 6.5, label: 'Manufacturing / Industrial' };
    if (/it|software|saas|tech|consult|agency/.test(s)) return { revMultiple: 2.2, ebitdaMultiple: 7.5, label: 'Tech / Professional Services' };
    if (/food|fmcg|retail|d2c|consumer|trade|ecommerce/.test(s)) return { revMultiple: 1.5, ebitdaMultiple: 6.0, label: 'Consumer / Retail / Trading' };
    if (/health|hospital|clinic|diagnost/.test(s)) return { revMultiple: 2.0, ebitdaMultiple: 8.0, label: 'Healthcare Business' };
    return { revMultiple: 1.3, ebitdaMultiple: 5.5, label: 'MSME / General Business' };
  }
  if (/ai|deep\s?tech|saas|software|cloud|cyber|semicon/.test(s)) return { revMultiple: 7.0, ebitdaMultiple: 14.0, label: 'SaaS / AI / DeepTech' };
  if (/fin|insur|wealth|pay|bank/.test(s)) return { revMultiple: 5.5, ebitdaMultiple: 12.0, label: 'FinTech' };
  if (/health|med|bio|pharma/.test(s)) return { revMultiple: 5.0, ebitdaMultiple: 11.0, label: 'HealthTech / BioTech' };
  if (/agri|clean|energy|ev|climate|sustain|edu/.test(s)) return { revMultiple: 4.0, ebitdaMultiple: 9.5, label: 'Agri / CleanTech / EdTech' };
  if (/d2c|consumer|food|retail|commerce/.test(s)) return { revMultiple: 2.8, ebitdaMultiple: 8.5, label: 'D2C / Consumer Startup' };
  return { revMultiple: 3.5, ebitdaMultiple: 9.0, label: 'Indian Startup Benchmark' };
}

export function computeValuation(input: ValuationInput): ValuationSummary {
  if (!input.companyName.trim()) throw new Error('Enter your company or startup name.');
  const bs = buildBalanceSheet(input);
  const mult = sectorMultiples(input.sector, input.entityKind);
  const rev = num(input.annualRevenue);
  const growth = Math.max(-50, Math.min(300, Number.isFinite(input.yoyGrowthPct) ? input.yoyGrowthPct : 0));
  const cash = num(input.cashAndBank);
  const totalDebt = num(input.shortTermDebt) + num(input.longTermDebt);

  const rIdea = clampRating(input.ideaQuality);
  const rProto = clampRating(input.prototypeReadiness);
  const rTeam = clampRating(input.teamStrength);
  const rMarket = clampRating(input.marketSizeScore);
  const rTraction = clampRating(input.tractionAndIp);

  const isPreRevenue = rev < 300_000;
  const isStartup = input.entityKind === 'startup';
  const methods: ValuationMethodBreakdown[] = [];

  // 1. Berkus Method (Indian seed calibration: up to ₹45L per risk pillar = max ₹2.25 Cr, scaled up for DeepTech)
  if (isStartup && (isPreRevenue || ['idea', 'mvp', 'deeptech', 'social_impact'].includes(input.category))) {
    const perPillarMax = input.category === 'deeptech' ? 6_000_000 : 4_500_000;
    const berkusVal = Math.round(((rIdea + rProto + rTeam + rMarket + rTraction) / 25) * (perPillarMax * 5));
    methods.push({
      id: 'berkus',
      name: 'Berkus Risk-Factor Method',
      value: berkusVal,
      weight: isPreRevenue ? 45 : 15,
      formula: `5 pillars (${rIdea}+${rProto}+${rTeam}+${rMarket}+${rTraction})/25 × ₹${(perPillarMax * 5 / 10_000_000).toFixed(2)} Cr cap`,
      rationale: 'Values pre-revenue / early startups by scoring idea soundness, prototype, founding team, market & IP/pilots.',
    });
  }

  // 2. Scorecard Method (Indian angel/seed median benchmark)
  if (isStartup && (isPreRevenue || ['idea', 'mvp', 'early_traction', 'deeptech', 'social_impact'].includes(input.category))) {
    const baseMedian = input.category === 'deeptech' ? 60_000_000 : input.category === 'early_traction' ? 50_000_000 : input.category === 'mvp' ? 35_000_000 : 20_000_000;
    const weightedFactor = (rTeam / 3) * 0.30 + (rMarket / 3) * 0.25 + (rProto / 3) * 0.20 + (rIdea / 3) * 0.15 + (rTraction / 3) * 0.10;
    const complianceBonus = (input.hasCinOrReg ? 1.04 : 0.96) * (input.hasDpiit ? 1.05 : 1.0);
    const scorecardVal = Math.round(baseMedian * weightedFactor * complianceBonus);
    methods.push({
      id: 'scorecard',
      name: 'Scorecard Benchmark Method',
      value: scorecardVal,
      weight: isPreRevenue ? 40 : 15,
      formula: `₹${(baseMedian / 10_000_000).toFixed(1)} Cr India median × ${weightedFactor.toFixed(2)} score × ${complianceBonus.toFixed(2)} readiness`,
      rationale: 'Compares your startup against median funded Indian peers across team (30%), market (25%), product (20%) and compliance.',
    });
  }

  // 3. Revenue Multiple Method
  if (rev > 0) {
    const growthAdj = growth >= 100 ? 1.35 : growth >= 50 ? 1.2 : growth >= 20 ? 1.05 : growth < 0 ? 0.8 : 1.0;
    const effectiveMultiple = Math.round(mult.revMultiple * growthAdj * 100) / 100;
    const revVal = Math.max(0, Math.round(rev * effectiveMultiple + cash - totalDebt));
    methods.push({
      id: 'revenue_multiple',
      name: 'Revenue Multiple (EV + Cash − Debt)',
      value: revVal,
      weight: isStartup ? (bs.ebitda > 0 ? 35 : 55) : (bs.ebitda > 0 ? 25 : 50),
      formula: `₹${Math.round(rev).toLocaleString('en-IN')} ARR × ${effectiveMultiple}x (${mult.label}) + Cash − Debt`,
      rationale: `Applies ${mult.label} revenue multiple adjusted for ${growth}% YoY growth, plus net cash position.`,
    });
  }

  // 4. EBITDA Multiple Method (when profitable)
  if (bs.ebitda > 0) {
    const ebitdaVal = Math.max(0, Math.round(bs.ebitda * mult.ebitdaMultiple + cash - totalDebt));
    methods.push({
      id: 'ebitda_multiple',
      name: 'EBITDA Multiple (Profitability Method)',
      value: ebitdaVal,
      weight: isStartup ? 30 : 40,
      formula: `₹${Math.round(bs.ebitda).toLocaleString('en-IN')} EBITDA × ${mult.ebitdaMultiple}x (${mult.label}) + Cash − Debt`,
      rationale: 'Standard Indian investor and MSME valuation benchmark based on operating cash-profit multiple.',
    });
  }

  // 5. 3-Year Simplified DCF (when revenue or positive operating margin exists)
  if (rev > 0) {
    const wacc = isStartup ? (['growth'].includes(input.category) ? 0.22 : 0.28) : 0.16;
    const targetMargin = bs.ebitdaMarginPct > 10 ? Math.min(0.35, bs.ebitdaMarginPct / 100) : isStartup ? 0.15 : 0.12;
    const g1 = Math.min(1.0, Math.max(0.08, growth / 100));
    const g2 = Math.max(0.08, g1 * 0.75);
    const g3 = Math.max(0.06, g2 * 0.75);
    const rev1 = rev * (1 + g1);
    const rev2 = rev1 * (1 + g2);
    const rev3 = rev2 * (1 + g3);
    const cf1 = rev1 * targetMargin * 0.75;
    const cf2 = rev2 * targetMargin * 0.75;
    const cf3 = rev3 * targetMargin * 0.75;
    const terminalGrowth = 0.05;
    const tv = (cf3 * (1 + terminalGrowth)) / Math.max(0.08, wacc - terminalGrowth);
    const pv = cf1 / (1 + wacc) + cf2 / (1 + wacc) ** 2 + (cf3 + tv) / (1 + wacc) ** 3;
    const dcfVal = Math.max(0, Math.round(pv + cash - totalDebt));
    methods.push({
      id: 'dcf',
      name: 'DCF (3-Year Discounted Cash Flow)',
      value: dcfVal,
      weight: isStartup ? 20 : 25,
      formula: `3-Yr FCFF discounted at ${(wacc * 100).toFixed(0)}% WACC + 5% terminal growth + Net Cash`,
      rationale: 'Projects 3-year cash flows with tapered growth and discounts to present value using Indian stage-risk WACC.',
    });
  }

  // 6. Net Asset Value (NAV / Book Value from Balance Sheet)
  if (bs.totalAssets > 0 || !isStartup) {
    const navVal = Math.max(0, Math.round(bs.netAssetValue));
    methods.push({
      id: 'nav',
      name: 'Net Asset Value (Balance Sheet NAV)',
      value: navVal,
      weight: isStartup ? (isPreRevenue ? 15 : 10) : (bs.ebitda > 0 ? 15 : 35),
      formula: `Total Assets (₹${Math.round(bs.totalAssets).toLocaleString('en-IN')}) − Total Liabilities (₹${Math.round(bs.totalLiabilities).toLocaleString('en-IN')})`,
      rationale: 'Establishes the tangible & IP book-value floor directly reconciled from your Balance Sheet.',
    });
  }

  // Normalize weights to 100%
  const totalW = methods.reduce((s, m) => s + m.weight, 0) || 1;
  const normalized = methods.map(m => ({ ...m, weight: Math.round((m.weight / totalW) * 100) }));
  const wDiff = 100 - normalized.reduce((s, m) => s + m.weight, 0);
  if (normalized[0]) normalized[0].weight += wDiff;

  const weighted = Math.round(normalized.reduce((s, m) => s + m.value * (m.weight / 100), 0));
  const recommendedValuation = Math.max(weighted, !isStartup && bs.netAssetValue > 0 ? Math.round(bs.netAssetValue) : weighted);
  const spread = isPreRevenue ? 0.2 : 0.15;
  const rangeMin = Math.max(0, Math.round(recommendedValuation * (1 - spread)));
  const rangeMax = Math.round(recommendedValuation * (1 + spread));

  const confidence: ValuationSummary['confidence'] =
    rev > 0 && bs.totalAssets > 0 && input.hasCinOrReg ? 'High' : rev > 0 || bs.totalAssets > 0 ? 'Medium' : 'Indicative';

  const ask = num(input.fundingAsk);
  const impliedDilutionPct = ask > 0 && recommendedValuation > 0 ? Math.round((ask / (recommendedValuation + ask)) * 10000) / 100 : null;

  const assumptions = [
    `Entity classified as ${isStartup ? 'Startup' : 'Business / MSME'} (${input.category}) in ${mult.label}.`,
    rev > 0 ? `Annual revenue of ₹${Math.round(rev).toLocaleString('en-IN')} with ${growth}% projected YoY growth.` : 'Pre-revenue valuation anchored on Indian angel/seed Berkus & Scorecard benchmarks.',
    `Balance Sheet reconciled as of ${bs.asOfDate} (Assets = Liabilities + Equity: ₹${Math.round(bs.totalAssets).toLocaleString('en-IN')}).`,
  ];
  const limitations = [
    'Draft valuation generated from founder-submitted numbers; subject to RM, Jury & Admin verification and supporting documentary proof.',
    'For statutory share allotment under Income Tax Rule 11UA / Companies Act, a Merchant Banker or IBBI Registered Valuer certificate may be required separately.',
  ];

  return {
    recommendedValuation,
    rangeMin,
    rangeMax,
    confidence,
    impliedDilutionPct,
    methods: normalized,
    assumptions,
    limitations,
    balanceSheet: bs,
  };
}