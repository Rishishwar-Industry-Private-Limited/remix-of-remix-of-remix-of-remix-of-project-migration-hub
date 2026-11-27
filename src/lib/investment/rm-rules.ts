export type RmPriority = 'critical' | 'high' | 'medium' | 'low';

export const RM_PRIORITY_ORDER: Record<RmPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export const RM_TASK_STATUSES = [
  'new',
  'in_progress',
  'waiting_startup',
  'waiting_investor',
  'waiting_jury',
  'waiting_admin',
  'waiting_finance',
  'waiting_legal',
  'completed',
  'overdue',
  'escalated',
  'cancelled',
] as const;

export const RM_WORK_CATEGORIES = [
  'new_assignment',
  'startup_application',
  'investor_application',
  'document_verification',
  'jury_forward',
  'jury_query',
  'jury_decision',
  'publication_approval',
  'offer_review',
  'qa_moderation',
  'counter_offer',
  'due_diligence',
  'negotiation_followup',
  'legal_documentation',
  'funding_confirmation',
  'deal_closure',
  'post_investment',
] as const;

export const RM_ESCALATION_CATEGORIES = [
  'fraud_suspicion',
  'incorrect_documents',
  'financial_discrepancy',
  'legal_concern',
  'conflict_of_interest',
  'investor_complaint',
  'startup_complaint',
  'confidentiality_breach',
  'offer_dispute',
  'valuation_dispute',
  'jury_dispute',
  'funding_delay',
  'payment_discrepancy',
  'deal_cancellation',
] as const;

export const RM_DD_CATEGORIES = [
  'business',
  'financial',
  'legal',
  'market',
  'management',
  'technical',
  'ip',
  'compliance',
  'risk',
] as const;

export const RM_COMM_TEMPLATES: Record<string, { label: string; subject: string; body: string }> = {
  welcome: {
    label: 'Welcome Message',
    subject: 'Welcome to RILOYD Relationship Management',
    body: 'Your assigned Relationship Manager will coordinate your application, documents, and next milestones.',
  },
  doc_request: {
    label: 'Document Request',
    subject: 'Additional Documents Required',
    body: 'Please upload the pending verification and financial documents in your portal so we can move your review forward.',
  },
  jury_forwarded: {
    label: 'Jury Application Forwarded',
    subject: 'Startup Forwarded for Jury Valuation & Tagging',
    body: 'Your application has been forwarded to the Jury panel for independent evaluation. We will share updates once reviewed.',
  },
  offer_received: {
    label: 'Anonymous Offer Released',
    subject: 'New Anonymous Investment Offer Available',
    body: 'An approved anonymous investment offer is now available in your portal for review and comparison.',
  },
  dd_request: {
    label: 'Due Diligence Request',
    subject: 'Due Diligence Checklist & Access',
    body: 'Please review the due diligence checklist and confirm document disclosure consent for the active deal.',
  },
  post_investment: {
    label: 'Post-Investment Reminder',
    subject: 'Upcoming Quarterly Startup Report',
    body: 'This is a reminder to submit your scheduled milestone and financial update for investor reporting.',
  },
};

export type RmAction =
  | 'recommend_jury'
  | 'award_jury_tag'
  | 'publish_without_admin'
  | 'reveal_investor_before_closure'
  | 'mark_payment_received'
  | 'forward_anonymous_offer'
  | 'moderate_qa'
  | 'create_escalation';

const RM_PROHIBITED_ACTIONS = new Set<RmAction>([
  'award_jury_tag',
  'publish_without_admin',
  'reveal_investor_before_closure',
  'mark_payment_received',
]);

export function canRmPerformAction(action: RmAction, isAdmin = false): boolean {
  if (isAdmin) return true;
  return !RM_PROHIBITED_ACTIONS.has(action);
}

export function isTaskOverdue(dueDate: string | null | undefined, status: string, todayIso: string): boolean {
  if (!dueDate) return false;
  if (status === 'completed' || status === 'cancelled') return false;
  return dueDate < todayIso;
}

export function sortWorkQueue<T extends { priority: string; due_date: string | null; status: string }>(
  items: T[],
  todayIso: string,
): T[] {
  return [...items].sort((a, b) => {
    const aDone = a.status === 'completed' || a.status === 'cancelled' ? 1 : 0;
    const bDone = b.status === 'completed' || b.status === 'cancelled' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const aOver = isTaskOverdue(a.due_date, a.status, todayIso) ? 0 : 1;
    const bOver = isTaskOverdue(b.due_date, b.status, todayIso) ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;
    const aPri = RM_PRIORITY_ORDER[(a.priority as RmPriority)] ?? 2;
    const bPri = RM_PRIORITY_ORDER[(b.priority as RmPriority)] ?? 2;
    if (aPri !== bPri) return aPri - bPri;
    return (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31');
  });
}

export type MatchInvestorInput = {
  id: string;
  investor_code: string;
  full_name: string;
  kyc_status: string;
  preferred_industries?: string[] | null;
  min_ticket?: number | null;
  max_ticket?: number | null;
};

export type MatchStartupInput = {
  industry: string | null;
  funding_required: number;
};

export function matchInvestorsForStartup(
  startup: MatchStartupInput,
  investors: MatchInvestorInput[],
): Array<MatchInvestorInput & { score: number; reasons: string[] }> {
  const targetIndustry = (startup.industry ?? '').trim().toLowerCase();
  const amount = Number(startup.funding_required || 0);

  return investors
    .filter((inv) => inv.kyc_status === 'verified')
    .map((inv) => {
      let score = 40;
      const reasons: string[] = ['Verified KYC'];
      const inds = (inv.preferred_industries ?? []).map((x) => x.toLowerCase());
      if (targetIndustry && inds.some((i) => i.includes(targetIndustry) || targetIndustry.includes(i))) {
        score += 35;
        reasons.push('Industry match');
      }
      const min = Number(inv.min_ticket ?? 0);
      const max = Number(inv.max_ticket ?? 0);
      if (amount > 0 && ((min <= amount && (max === 0 || amount <= max)) || (min === 0 && max >= amount))) {
        score += 25;
        reasons.push('Ticket range fit');
      }
      return { ...inv, score, reasons };
    })
    .sort((a, b) => b.score - a.score);
}