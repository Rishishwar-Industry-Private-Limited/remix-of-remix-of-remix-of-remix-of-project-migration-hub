/**
 * Automatic Funding Readiness & Compliance Pipeline for Startups and Businesses.
 * Checks entity profile, statutory compliances, generated Balance Sheet & Valuation Sheet,
 * cap table, and tailored document checklist — flagging missing items with direct portal actions.
 */
import { matchVentureChecklist, startupChecklist, type VentureDocLite } from '@/lib/ventures/rules';

export type ComplianceActionTarget = 'profile' | 'docs' | 'sf-valuation-calc' | 'sf-cap-table' | 'sf-documents' | 'sf-application' | 'sf-grants';

export type ComplianceCheckItem = {
  id: string;
  stage: 'entity' | 'statutory' | 'financials' | 'documents' | 'verification';
  label: string;
  required: boolean;
  status: 'complete' | 'in_progress' | 'missing';
  detail: string;
  actionLabel?: string;
  actionTarget?: ComplianceActionTarget;
};

export type CompliancePipelineInput = {
  client: {
    name?: string | null;
    kind?: string | null;
    category?: string | null;
    sector?: string | null;
    city?: string | null;
    founder_name?: string | null;
    cin?: string | null;
    gst?: string | null;
    pitch?: string | null;
  } | null;
  fundingType?: string | null;
  ventureDocs: VentureDocLite[];
  investmentDocsCount: number;
  capTableCount: number;
  latestValuation: {
    status: string;
    calculated_valuation: number;
    hasBalanceSheet: boolean;
    signaturesCount: number;
  } | null;
};

export type CompliancePipelineResult = {
  readinessScore: number;
  requiredTotal: number;
  requiredComplete: number;
  items: ComplianceCheckItem[];
  missingActions: ComplianceCheckItem[];
  readyForFunding: boolean;
};

const revenueCategories = new Set(['early_traction', 'growth', 'msme', 'manufacturing', 'trading_retail', 'services_agency', 'enterprise_export', 'franchise_expansion']);

export function evaluateFundingReadiness(input: CompliancePipelineInput): CompliancePipelineResult {
  const items: ComplianceCheckItem[] = [];
  const c = input.client;
  const kind = c?.kind === 'business' ? 'business' : 'startup';
  const cat = c?.category ?? (kind === 'business' ? 'msme' : 'idea');
  const needsIncorporation = revenueCategories.has(cat) || cat === 'deeptech';
  const needsGst = kind === 'business' || ['early_traction', 'growth'].includes(cat);

  // 1. Entity profile check
  const profileComplete = Boolean(c?.name?.trim() && c?.sector?.trim() && c?.founder_name?.trim() && c?.city?.trim() && c?.category?.trim());
  items.push({
    id: 'entity-profile',
    stage: 'entity',
    label: `${kind === 'business' ? 'Business' : 'Startup'} Profile & Category`,
    required: true,
    status: profileComplete ? 'complete' : 'missing',
    detail: profileComplete ? `${c?.name} categorised under ${cat} (${c?.sector}).` : 'Complete company name, category, sector, founder & city.',
    actionLabel: 'Complete Profile',
    actionTarget: 'profile',
  });

  // 2. Statutory compliances
  const hasCin = Boolean(c?.cin && c.cin.trim().length >= 5);
  items.push({
    id: 'statutory-cin',
    stage: 'statutory',
    label: kind === 'business' ? 'CIN / LLPIN / Udyam Registration' : 'CIN / LLPIN / Entity Registration',
    required: needsIncorporation,
    status: hasCin ? 'complete' : 'missing',
    detail: hasCin ? `Registered: ${c?.cin}` : needsIncorporation ? 'Required for your category before investor / bank due diligence.' : 'Recommended once incorporated (optional at Idea stage).',
    actionLabel: 'Add Registration No.',
    actionTarget: 'profile',
  });

  const hasGst = Boolean(c?.gst && c.gst.trim().length >= 10);
  items.push({
    id: 'statutory-gst',
    stage: 'statutory',
    label: 'GST Registration Number',
    required: needsGst,
    status: hasGst ? 'complete' : 'missing',
    detail: hasGst ? `GSTIN recorded: ${c?.gst}` : needsGst ? 'Required for revenue-stage startups and businesses / MSMEs.' : 'Optional until turnover crosses GST threshold.',
    actionLabel: 'Add GSTIN',
    actionTarget: 'profile',
  });

  // 3. Auto-generated Balance Sheet & Valuation Sheet
  const hasBs = Boolean(input.latestValuation?.hasBalanceSheet);
  items.push({
    id: 'fin-balance-sheet',
    stage: 'financials',
    label: 'Balance Sheet & Financial Statement',
    required: true,
    status: hasBs ? 'complete' : 'missing',
    detail: hasBs ? 'Reconciled Balance Sheet & P&L snapshot generated in portal.' : 'Answer 8 guided financial questions to auto-generate your Balance Sheet & PDF.',
    actionLabel: 'Generate Balance Sheet',
    actionTarget: 'sf-valuation-calc',
  });

  const val = input.latestValuation;
  const hasValDraft = Boolean(val && val.calculated_valuation > 0);
  items.push({
    id: 'fin-valuation-draft',
    stage: 'financials',
    label: 'Startup / Business Valuation Sheet',
    required: true,
    status: hasValDraft ? 'complete' : 'missing',
    detail: hasValDraft ? `Calculated valuation: ₹${Math.round(val!.calculated_valuation).toLocaleString('en-IN')} (${val!.status.replaceAll('_', ' ')}).` : 'Use the auto-filled Valuation Calculator to compute your multi-method Valuation Sheet.',
    actionLabel: 'Calculate Valuation',
    actionTarget: 'sf-valuation-calc',
  });

  if (kind === 'startup') {
    items.push({
      id: 'fin-cap-table',
      stage: 'financials',
      label: 'Cap Table & Shareholding Split',
      required: cat !== 'idea',
      status: input.capTableCount > 0 ? 'complete' : 'missing',
      detail: input.capTableCount > 0 ? `${input.capTableCount} shareholder entries recorded.` : 'Record founder shares & ESOP pool before equity discussions.',
      actionLabel: 'Set up Cap Table',
      actionTarget: 'sf-cap-table',
    });
  }

  // 4. Tailored Document Checklist (auto-requested missing docs)
  const checklist = startupChecklist({ category: cat, kind, sector: c?.sector, fundingType: input.fundingType ?? 'equity' });
  const matched = matchVentureChecklist(checklist, input.ventureDocs);
  const docsOk = matched.requiredTotal === 0 || matched.requiredUploaded >= matched.requiredTotal;
  const missingDocNames = matched.rows.filter(r => r.required && (!r.doc?.file_path || r.state === 'changes_requested')).map(r => r.docType);
  items.push({
    id: 'docs-checklist',
    stage: 'documents',
    label: `Mandatory Documents (${matched.requiredUploaded}/${matched.requiredTotal} uploaded)`,
    required: true,
    status: docsOk ? 'complete' : matched.requiredUploaded > 0 ? 'in_progress' : 'missing',
    detail: docsOk ? 'All mandatory checklist documents are uploaded.' : `Missing required documents: ${missingDocNames.slice(0, 3).join(', ')}${missingDocNames.length > 3 ? ` (+${missingDocNames.length - 3} more)` : ''}.`,
    actionLabel: 'Upload Missing Docs',
    actionTarget: 'docs',
  });

  // 5. Valuation Verification & Signature Gate (RM / Jury / Admin)
  const isVerified = val?.status === 'verified' && (val?.signaturesCount ?? 0) > 0;
  const isRequested = val?.status === 'verification_requested' || val?.status === 'under_review';
  items.push({
    id: 'verify-valuation',
    stage: 'verification',
    label: 'RM / Jury / Admin Signed Valuation Verification',
    required: true,
    status: isVerified ? 'complete' : isRequested ? 'in_progress' : 'missing',
    detail: isVerified
      ? `Verified & signed (${val!.signaturesCount} authorised signature${val!.signaturesCount === 1 ? '' : 's'}).`
      : isRequested
        ? 'Verification request sent to RM, Jury & Admin — awaiting review & signature.'
        : 'Submit your Valuation Sheet so RM, Jury & Admin can review, verify and sign it.',
    actionLabel: isRequested ? 'View Status' : 'Request Verification',
    actionTarget: 'sf-valuation-calc',
  });

  const reqItems = items.filter(i => i.required);
  const requiredComplete = reqItems.filter(i => i.status === 'complete').length;
  const partialCredit = reqItems.filter(i => i.status === 'in_progress').length * 0.5;
  const readinessScore = reqItems.length > 0 ? Math.round(((requiredComplete + partialCredit) / reqItems.length) * 100) : 100;
  const missingActions = items.filter(i => i.status !== 'complete');

  return {
    readinessScore,
    requiredTotal: reqItems.length,
    requiredComplete,
    items,
    missingActions,
    readyForFunding: requiredComplete >= reqItems.length,
  };
}