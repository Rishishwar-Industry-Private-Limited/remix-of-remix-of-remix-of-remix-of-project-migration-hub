/** Browser-safe Ventures rules (startups, businesses, manpower, funding). Mirrors the database guards in the ventures migration. */
export const startupCategories = ['idea', 'mvp', 'early_traction', 'growth', 'deeptech', 'social_impact'] as const;
export const businessCategories = ['msme', 'manufacturing', 'trading_retail', 'services_agency', 'enterprise_export', 'franchise_expansion'] as const;
export const categories = [...startupCategories, ...businessCategories, 'other'] as const;
export type Category = (typeof categories)[number];
export const categoryLabels: Record<Category, string> = {
  idea: 'Idea stage (Pre-Seed)',
  mvp: 'MVP / Prototype stage',
  early_traction: 'Early traction / Revenue',
  growth: 'Growth / Scaling startup',
  deeptech: 'DeepTech / AI / Hardware',
  social_impact: 'Social Impact / AgriTech',
  msme: 'MSME / Small business',
  manufacturing: 'Manufacturing & Industrial',
  trading_retail: 'Trading, Retail & D2C',
  services_agency: 'Services, Consulting & Agency',
  enterprise_export: 'Enterprise & Exports',
  franchise_expansion: 'Franchise & Multi-location',
  other: 'Other',
};

export function categoriesForKind(kind?: string | null): readonly Category[] {
  if (kind === 'startup') return [...startupCategories, 'other'];
  if (kind === 'business') return [...businessCategories, 'other'];
  return categories;
}

export function categoryGroup(category?: string | null): 'startup' | 'business' | 'general' {
  if ((startupCategories as readonly string[]).includes(category ?? '')) return 'startup';
  if ((businessCategories as readonly string[]).includes(category ?? '')) return 'business';
  return 'general';
}

export function defaultCategoryForKind(kind?: string | null): Category {
  return kind === 'business' ? 'msme' : 'idea';
}

/** Maps a registration form label or raw value to a normalized Startup or Business category key. */
export function resolveVentureCategory(kind: 'startup' | 'business', raw?: string | null): Category {
  const v = (raw ?? '').trim().toLowerCase();
  if (!v) return defaultCategoryForKind(kind);
  if ((categories as readonly string[]).includes(v)) return v as Category;
  if (kind === 'startup') {
    if (/deep\s?tech|hardware|\bai\b/.test(v)) return 'deeptech';
    if (/social|impact|agri|sustain/.test(v)) return 'social_impact';
    if (/growth|scal/.test(v)) return 'growth';
    if (/traction|revenue/.test(v)) return 'early_traction';
    if (/mvp|proto/.test(v)) return 'mvp';
    return 'idea';
  }
  if (/manufactur|industrial|factory/.test(v)) return 'manufacturing';
  if (/trad|retail|d2c|e-?com/.test(v)) return 'trading_retail';
  if (/service|consult|agency/.test(v)) return 'services_agency';
  if (/enterprise|export/.test(v)) return 'enterprise_export';
  if (/franchise|multi/.test(v)) return 'franchise_expansion';
  if (/msme|small/.test(v)) return 'msme';
  return 'msme';
}

export const categoryDocs: Record<Category, string[]> = {
  idea: [
    'Pitch deck',
    'Founder ID proof (PAN / Aadhaar)',
    'Problem & solution note',
    'Market research & competitor brief',
    'Initial budget & fund utilisation plan',
  ],
  mvp: [
    'Pitch deck',
    'Founder ID proof (PAN / Aadhaar)',
    'MVP / prototype demo link or screenshots',
    'User validation / pilot feedback summary',
    'Product roadmap & milestones',
    'Co-founder agreement (if multiple founders)',
  ],
  early_traction: [
    'Pitch deck',
    'Company registration (CIN / LLPIN / Partnership deed)',
    'Company PAN & DPIIT / Startup India certificate',
    'Traction & revenue metrics (MIS)',
    'Bank statement (6 months)',
    'Cap table & shareholding pattern',
    'Financial projections (3 years)',
  ],
  growth: [
    'Pitch deck',
    'Certificate of Incorporation + MOA & AOA',
    'Audited financial statements (2–3 years)',
    'Cap table & previous round terms',
    'GST certificate & latest returns',
    'Bank statement (12 months)',
    'Income Tax Returns (ITR — 2 years)',
    'Key customer / vendor contracts',
  ],
  deeptech: [
    'Pitch deck',
    'Technical architecture / R&D whitepaper',
    'Patent / IP filing or prototype lab validation',
    'Company registration (CIN / LLPIN) & DPIIT certificate',
    'Cap table & R&D milestone budget',
  ],
  social_impact: [
    'Pitch deck',
    'Social / environmental impact model & beneficiary metrics',
    'Founder ID proof & entity registration (Pvt Ltd / Section 8 / LLP)',
    'Pilot results or field validation report',
    'Milestone utilisation plan & 3-year projections',
  ],
  msme: [
    'Company profile & business plan',
    'Udyam / MSME certificate',
    'GST certificate & latest returns',
    'PAN & business registration proof',
    'Audited financials / CA-certified turnover',
    'Bank statement (12 months)',
    'Income Tax Returns (ITR — 2 years)',
  ],
  manufacturing: [
    'Company profile & plant capacity brief',
    'Udyam / MSME & GST registration',
    'Factory licence / pollution & BIS quality certificates',
    'Audited financials & CA-certified turnover (2 years)',
    'Bank statement (12 months) & machinery/working capital quote',
  ],
  trading_retail: [
    'Business overview & store / D2C channel metrics',
    'GST certificate & latest GSTR filings',
    'PAN & business registration proof',
    'Inventory & monthly sales summary (12 months)',
    'Bank statement (12 months) & ITR (2 years)',
  ],
  services_agency: [
    'Company profile & service portfolio',
    'Entity registration (Pvt Ltd / LLP / Partnership) & GST',
    'Client contract summary & recurring revenue sheet',
    'Bank statement (12 months)',
    'Income Tax Returns (ITR — 2 years)',
  ],
  enterprise_export: [
    'Corporate profile & expansion plan',
    'Certificate of Incorporation + MOA & AOA',
    'IEC (Import Export Code) & GST registration',
    'Audited financial statements (3 years)',
    'Bank statement (12 months) & export order book',
  ],
  franchise_expansion: [
    'Brand & franchise unit economics deck',
    'Trademark registration & franchise agreement draft',
    'GST certificate & business registration proof',
    'Existing outlet P&L & bank statement (12 months)',
    'Expansion budget & target territory plan',
  ],
  other: ['Pitch deck', 'Founder ID proof (PAN / Aadhaar)', 'Business overview note'],
};

export type VentureChecklistItem = { docType: string; required: boolean; reason: string };

const SECTOR_DOCS: [RegExp, VentureChecklistItem][] = [
  [/food|agri|fmcg|beverage|dairy|organic|nutrition/i, { docType: 'FSSAI licence / food safety registration', required: true, reason: 'Required for food, agri and FMCG businesses' }],
  [/health|med|pharma|clinic|diagnost|bio|hospital/i, { docType: 'Clinical / CDSCO / drug licence & regulatory approvals', required: true, reason: 'Required for healthcare and pharma ventures' }],
  [/fin|nbfc|insur|pay|lending|wealth|bank|credit/i, { docType: 'RBI / SEBI / IRDAI compliance or regulated partner approval', required: true, reason: 'Required for regulated fintech models' }],
  [/deep\s?tech|ai|ml|saas|software|hardware|iot|robot|semicon|drone/i, { docType: 'IP / patent filing or technical architecture brief', required: false, reason: 'Recommended to prove defensible technology' }],
  [/edu|edtech|school|college|skill|train/i, { docType: 'Institutional affiliation / curriculum overview', required: false, reason: 'Helps reviewers assess education delivery' }],
  [/manufactur|ev|clean|energy|solar|textile|chem|industrial/i, { docType: 'Factory / BIS / pollution & quality certifications', required: true, reason: 'Required for manufacturing and industrial operations' }],
];

const MANPOWER_DOCS: VentureChecklistItem[] = [
  { docType: 'Company registration (CIN / GST)', required: true, reason: 'Verifies the hiring entity' },
  { docType: 'Authorized signatory ID & board resolution', required: true, reason: 'Confirms contract signing authority' },
  { docType: 'PF / ESIC compliance details', required: true, reason: 'Required for statutory manpower deployment' },
  { docType: 'Manpower requirement brief & site details', required: false, reason: 'Clarifies roles, shifts and locations' },
];

/** Builds a tailored document checklist for a startup / business from its stage, entity kind, funding type and sector. */
export function startupChecklist(input: {
  category?: string | null | undefined;
  kind?: string | null | undefined;
  sector?: string | null | undefined;
  fundingType?: string | null | undefined;
}): VentureChecklistItem[] {
  const items: VentureChecklistItem[] = [];
  const add = (item: VentureChecklistItem) => {
    if (!items.some(x => x.docType.toLowerCase() === item.docType.toLowerCase())) items.push(item);
  };
  if (input.kind === 'manpower_client') {
    MANPOWER_DOCS.forEach(add);
    return items;
  }
  const cat = (categories.includes(input.category as Category) ? input.category : 'other') as Category;
  const base = categoryDocs[cat];
  base.forEach((docType, idx) => add({
    docType,
    required: idx < (cat === 'idea' || cat === 'other' ? 3 : cat === 'mvp' ? 4 : 5),
    reason: `Standard for ${categoryLabels[cat].toLowerCase()}`,
  }));
  const ft = (input.fundingType ?? '').toLowerCase();
  if (ft === 'debt') {
    add({ docType: 'Existing debt schedule & repayment track record', required: true, reason: 'Required for debt underwriting' });
    add({ docType: 'Collateral / security details (if applicable)', required: false, reason: 'Helpful for secured credit lines' });
  } else if (ft === 'grant') {
    add({ docType: 'Itemised milestone budget & utilisation plan', required: true, reason: 'Required before grant disbursement' });
  } else if (['equity', 'ccps', 'convertible', 'convertible_note'].includes(ft) && !items.some(x => /cap table/i.test(x.docType))) {
    add({ docType: 'Cap table & founder shareholding split', required: cat !== 'idea', reason: 'Required for equity / convertible funding' });
  }
  const sector = (input.sector ?? '').trim();
  if (sector) {
    for (const [pattern, item] of SECTOR_DOCS) if (pattern.test(sector)) add(item);
  }
  return items;
}

export type VentureDocLite = { id: string; doc_type: string; status: string; file_path: string | null; file_name: string; review_note: string };

/** Matches a startup's tailored checklist against uploaded/requested venture_documents rows. */
export function matchVentureChecklist(items: VentureChecklistItem[], docs: VentureDocLite[]) {
  const matchedIds = new Set<string>();
  const rows = items.map(item => {
    const key = item.docType.toLowerCase();
    const doc = docs.find(d => d.doc_type.toLowerCase() === key)
      ?? docs.find(d => d.doc_type.toLowerCase().includes(key.split(' (')[0]!) || key.includes(d.doc_type.toLowerCase()));
    if (doc) matchedIds.add(doc.id);
    const state = !doc ? 'missing' : doc.status;
    return { ...item, doc: doc ?? null, state };
  });
  const req = rows.filter(r => r.required);
  const requiredUploaded = req.filter(r => r.doc?.file_path && r.state !== 'changes_requested').length;
  const requiredApproved = req.filter(r => r.state === 'approved').length;
  const extras = docs.filter(d => !matchedIds.has(d.id));
  return { rows, extras, requiredTotal: req.length, requiredUploaded, requiredApproved };
}
export const kinds = { startup: 'Startup', business: 'Business', manpower_client: 'Manpower client' } as const;
export const appStatusLabels = { active: 'In progress', on_hold: 'On hold', rejected: 'Not selected', funded: 'Funded', withdrawn: 'Withdrawn' } as const;
export const docStatusLabels = { requested: 'Upload needed', pending_review: 'Under review', approved: 'Approved', changes_requested: 'Changes requested' } as const;
export const orderStatusLabels = { requested: 'Requested', quoted: 'Quoted', active: 'In progress', delivered: 'Delivered', cancelled: 'Cancelled' } as const;
export const manpowerStatusLabels = { open: 'Open', sourcing: 'Sourcing candidates', interviewing: 'Client interviews', deployed: 'Deployed', replacement: 'Replacement needed', closed: 'Closed' } as const;

export type Stage = { id: string; name: string; position: number; jury_round: number | null; active: boolean };
export type Evaluation = { round: number; decision: string; innovation: number; market: number; team: number; feasibility: number };

/** Active stages in order. */
export const orderedStages = <T extends Stage>(s: T[]) => s.filter(x => x.active).sort((a, b) => a.position - b.position);

/** The first mandatory jury round that is not yet cleared before `target`, or null when the move is allowed. */
export function juryBlock(stages: Stage[], evals: Evaluation[], target: Stage | 'funded'): number | null {
  const limit = target === 'funded' ? Infinity : target.position;
  const need = stages.filter(s => s.jury_round != null && s.position < limit).sort((a, b) => a.position - b.position);
  for (const s of need) if (!evals.some(e => e.round === s.jury_round && e.decision === 'cleared')) return s.jury_round;
  return null;
}

/** Total score out of 40 and average per juror for one round. */
export function roundScore(evals: Evaluation[], round: number): { count: number; average: number | null } {
  const list = evals.filter(e => e.round === round);
  if (!list.length) return { count: 0, average: null };
  const sum = list.reduce((t, e) => t + e.innovation + e.market + e.team + e.feasibility, 0);
  return { count: list.length, average: Math.round((sum / list.length) * 10) / 10 };
}

/** Progress (0–100) of a file through the active stages. */
export function stageProgress(stages: Stage[], stageId: string | null, status: string): number {
  if (status === 'funded') return 100;
  const list = orderedStages(stages); const i = list.findIndex(s => s.id === stageId);
  return i < 0 || !list.length ? 0 : Math.round(((i + 1) / list.length) * 100);
}

/** How the jury voted in one round. */
export function juryTally(evals: Evaluation[], round: number): { cleared: number; revise: number; rejected: number } {
  const t = { cleared: 0, revise: 0, rejected: 0 };
  for (const e of evals) if (e.round === round && e.decision in t) t[e.decision as keyof typeof t]++;
  return t;
}

/** Average days files spent in each stage, from the stage history (time until the next move; the current stage counts until `now`). */
export function averageDaysPerStage(history: { application_id: string; to_stage: string | null; created_at: string }[], now = Date.now()): Record<string, number> {
  const byApp = new Map<string, typeof history>();
  for (const h of history) byApp.set(h.application_id, [...(byApp.get(h.application_id) ?? []), h]);
  const sums: Record<string, { days: number; n: number }> = {};
  for (const list of byApp.values()) {
    const sorted = [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
    sorted.forEach((h, i) => {
      if (!h.to_stage) return;
      const end = i + 1 < sorted.length ? new Date(sorted[i + 1]!.created_at).getTime() : now;
      const s = (sums[h.to_stage] ??= { days: 0, n: 0 }); s.days += (end - new Date(h.created_at).getTime()) / 86_400_000; s.n++;
    });
  }
  return Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, Math.round((v.days / v.n) * 10) / 10]));
}
