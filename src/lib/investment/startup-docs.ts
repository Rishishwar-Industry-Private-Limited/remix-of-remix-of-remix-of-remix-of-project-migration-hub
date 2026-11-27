/** Tailored investment document checklists by startup stage, investment instrument and industry. */

export type InvDocKind =
  | 'incorporation' | 'pan_gst' | 'moa_aoa' | 'cap_table' | 'financial_statement'
  | 'bank_statement' | 'tax_return' | 'investment_agreement' | 'intellectual_property'
  | 'license' | 'material_contract' | 'legal_disclosure' | 'pitch_pdf' | 'other';

export type InvChecklistItem = {
  id: string;
  label: string;
  kind: InvDocKind;
  required: boolean;
  reason: string;
};

export type InvDocLite = { id: string; name: string; kind: string; status: string; disclosure_consent?: boolean };

const STAGE_ITEMS: Record<string, InvChecklistItem[]> = {
  idea: [
    { id: 'pitch', label: 'Pitch deck (PDF)', kind: 'pitch_pdf', required: true, reason: 'Core investor presentation' },
    { id: 'kyc', label: 'Founder ID proof (PAN / Aadhaar)', kind: 'pan_gst', required: true, reason: 'Founder identity verification' },
    { id: 'overview', label: 'Problem, solution & market validation note', kind: 'other', required: true, reason: 'Shows early customer research' },
    { id: 'ip', label: 'Concept / IP / prototype design brief', kind: 'intellectual_property', required: false, reason: 'Optional for early IP protection' },
  ],
  prototype: [
    { id: 'pitch', label: 'Pitch deck (PDF)', kind: 'pitch_pdf', required: true, reason: 'Core investor presentation' },
    { id: 'kyc', label: 'Founder PAN & entity proof (if formed)', kind: 'pan_gst', required: true, reason: 'Identity & entity check' },
    { id: 'ip', label: 'Prototype demo / IP / technical brief', kind: 'intellectual_property', required: true, reason: 'Validates working prototype' },
    { id: 'inc', label: 'Company registration / DPIIT certificate', kind: 'incorporation', required: false, reason: 'Recommended before investor pitch' },
    { id: 'cap', label: 'Founder shareholding / initial cap table', kind: 'cap_table', required: false, reason: 'Clarifies founder equity split' },
  ],
  early: [
    { id: 'pitch', label: 'Investor pitch deck (PDF)', kind: 'pitch_pdf', required: true, reason: 'Core investor presentation' },
    { id: 'inc', label: 'Certificate of Incorporation (CIN / LLPIN)', kind: 'incorporation', required: true, reason: 'Confirms legal entity' },
    { id: 'pan', label: 'Company PAN & GST / DPIIT registration', kind: 'pan_gst', required: true, reason: 'Tax and startup registration check' },
    { id: 'cap', label: 'Current cap table & shareholding pattern', kind: 'cap_table', required: true, reason: 'Required for equity dilution review' },
    { id: 'bank', label: 'Company bank statement (last 6 months)', kind: 'bank_statement', required: true, reason: 'Verifies early cashflow and burn' },
    { id: 'fin', label: 'Provisional financials & 3-year projections', kind: 'financial_statement', required: true, reason: 'Shows unit economics and runway' },
    { id: 'moa', label: 'MOA & AOA / Partnership deed', kind: 'moa_aoa', required: false, reason: 'Needed during due diligence' },
  ],
  growth: [
    { id: 'pitch', label: 'Investor pitch deck (PDF)', kind: 'pitch_pdf', required: true, reason: 'Core investor presentation' },
    { id: 'inc', label: 'Certificate of Incorporation', kind: 'incorporation', required: true, reason: 'Confirms legal entity' },
    { id: 'moa', label: 'MOA & AOA', kind: 'moa_aoa', required: true, reason: 'Charter & share-issue powers' },
    { id: 'pan', label: 'Company PAN & GST registration / returns', kind: 'pan_gst', required: true, reason: 'Tax compliance check' },
    { id: 'cap', label: 'Detailed cap table & prior round terms', kind: 'cap_table', required: true, reason: 'Existing investors and ESOP pool' },
    { id: 'fin', label: 'Audited financial statements (last 2 years)', kind: 'financial_statement', required: true, reason: 'Audited revenue and profitability' },
    { id: 'bank', label: 'Company bank statement (last 12 months)', kind: 'bank_statement', required: true, reason: 'Reconciles cash inflows' },
    { id: 'itr', label: 'Income Tax Returns (ITR — 2 years)', kind: 'tax_return', required: true, reason: 'Statutory filing verification' },
    { id: 'contracts', label: 'Key customer / vendor agreements', kind: 'material_contract', required: false, reason: 'Validates recurring revenue quality' },
  ],
  expansion: [
    { id: 'pitch', label: 'Investor pitch deck (PDF)', kind: 'pitch_pdf', required: true, reason: 'Core investor presentation' },
    { id: 'inc', label: 'Certificate of Incorporation', kind: 'incorporation', required: true, reason: 'Confirms legal entity' },
    { id: 'moa', label: 'MOA & AOA', kind: 'moa_aoa', required: true, reason: 'Corporate governance terms' },
    { id: 'pan', label: 'Company PAN & GST compliance summary', kind: 'pan_gst', required: true, reason: 'Tax compliance check' },
    { id: 'cap', label: 'Full cap table & SHA / previous agreements', kind: 'cap_table', required: true, reason: 'Investor rights and liquidation stack' },
    { id: 'fin', label: 'Audited financial statements (last 3 years)', kind: 'financial_statement', required: true, reason: 'Multi-year audited track record' },
    { id: 'bank', label: 'Company bank statement (last 12 months)', kind: 'bank_statement', required: true, reason: 'Banking and treasury review' },
    { id: 'itr', label: 'Income Tax Returns (ITR — 3 years)', kind: 'tax_return', required: true, reason: 'Statutory filing verification' },
    { id: 'contracts', label: 'Material customer & supply contracts', kind: 'material_contract', required: true, reason: 'Verifies revenue durability' },
    { id: 'legal', label: 'Legal & litigation disclosure', kind: 'legal_disclosure', required: true, reason: 'Mandatory due diligence disclosure' },
  ],
};

const REGULATED_INDUSTRY = /food|agri|fmcg|health|med|pharma|fin|nbfc|insur|manufactur|ev|energy|clean|chem|hospital|diagnost/i;
const IP_INDUSTRY = /deep\s?tech|ai|ml|saas|software|hardware|iot|robot|semicon|drone|bio|pharma/i;

function stageKey(stage?: string | null): keyof typeof STAGE_ITEMS {
  const s = (stage ?? '').toLowerCase();
  if (s.includes('idea')) return 'idea';
  if (s.includes('proto') || s.includes('mvp')) return 'prototype';
  if (s.includes('growth')) return 'growth';
  if (s.includes('expan') || s.includes('mature') || s.includes('scale')) return 'expansion';
  return 'early';
}

/** Returns a tailored investment document checklist for a startup's stage, investment type and industry. */
export function investmentChecklistForStartup(input: {
  stage?: string | null | undefined;
  investmentType?: string | null | undefined;
  industry?: string | null | undefined;
}): InvChecklistItem[] {
  const key = stageKey(input.stage);
  const items: InvChecklistItem[] = [...(STAGE_ITEMS[key] ?? STAGE_ITEMS['early']!)];
  const add = (item: InvChecklistItem) => {
    if (!items.some(x => x.kind === item.kind)) items.push(item);
  };
  const t = (input.investmentType ?? '').toLowerCase();
  if (['equity', 'ccps', 'convertible_note'].includes(t) && key !== 'idea') {
    add({ id: 'agmt', label: 'Draft term sheet / SHA / prior funding agreement', kind: 'investment_agreement', required: key === 'growth' || key === 'expansion', reason: `Relevant for ${t.replaceAll('_', ' ')} funding` });
  } else if (t === 'debt') {
    add({ id: 'bank', label: 'Company bank statement (12 months)', kind: 'bank_statement', required: true, reason: 'Required for debt servicing review' });
    add({ id: 'itr', label: 'Income Tax Returns (ITR)', kind: 'tax_return', required: true, reason: 'Required for credit underwriting' });
    add({ id: 'legal', label: 'Existing loan & collateral disclosure', kind: 'legal_disclosure', required: true, reason: 'Confirms current liabilities' });
  }
  const ind = (input.industry ?? '').trim();
  if (ind && REGULATED_INDUSTRY.test(ind)) {
    add({ id: 'lic', label: `Sector licence / regulatory approval (${ind})`, kind: 'license', required: true, reason: `Required for ${ind} operations` });
  }
  if (ind && IP_INDUSTRY.test(ind)) {
    add({ id: 'ip', label: 'Patent / trademark / IP ownership proof', kind: 'intellectual_property', required: false, reason: `Recommended for ${ind} startups` });
  }
  return items;
}

/** Evaluates a startup's uploaded inv_documents against its tailored checklist. */
export function evaluateInvestmentChecklist(items: InvChecklistItem[], docs: InvDocLite[]) {
  const rows = items.map(item => {
    const matches = docs.filter(d => d.kind === item.kind);
    const verified = matches.find(d => d.status === 'verified' || d.status === 'approved');
    const pending = matches.find(d => d.status !== 'rejected');
    const doc = verified ?? pending ?? matches[0] ?? null;
    const state = !doc ? 'missing' : (doc.status === 'verified' || doc.status === 'approved') ? 'verified' : doc.status === 'rejected' ? 'rejected' : 'uploaded';
    return { ...item, doc, state };
  });
  const req = rows.filter(r => r.required);
  const requiredUploaded = req.filter(r => r.state === 'uploaded' || r.state === 'verified').length;
  const requiredVerified = req.filter(r => r.state === 'verified').length;
  const readyPct = req.length ? Math.round((requiredUploaded / req.length) * 100) : 100;
  return { rows, requiredTotal: req.length, requiredUploaded, requiredVerified, readyPct };
}