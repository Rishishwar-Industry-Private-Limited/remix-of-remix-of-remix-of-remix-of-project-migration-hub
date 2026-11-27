export const VALUATION_METHODS = [
  'DCF (Discounted Cash Flow)',
  'Comparable Company Analysis (CCA)',
  'Asset-Based Valuation',
  'Revenue / EBITDA Multiple',
  'Venture Capital (VC) Method',
] as const;

export const JURY_DECISIONS = [
  'approved',
  'rejected',
  'info_required',
  'deferred',
  'na',
] as const;

export const SUPPORT_MODULES = [
  'startup',
  'investor',
  'rm',
  'jury',
  'mentor',
  'funding',
  'general',
] as const;

export const SUPPORT_ESCALATION_LEVELS = {
  L1: { label: 'L1 — Support Executive', defaultSlaHours: 24, target: 'support' },
  L2: { label: 'L2 — Department Lead / RM / Finance', defaultSlaHours: 12, target: 'sales_rm' },
  L3: { label: 'L3 — Department Head / Admin', defaultSlaHours: 4, target: 'admin' },
} as const;

export type SupportLevel = keyof typeof SUPPORT_ESCALATION_LEVELS;

export function canRequestCirculation(req: {
  jury_decision?: string | null;
  conflict_declared?: boolean;
}): boolean {
  if (req.conflict_declared) return false;
  return req.jury_decision === 'approved';
}

export function canInvestorViewJuryResult(req: {
  circulation_status?: string | null;
  jury_decision?: string | null;
}): boolean {
  return req.circulation_status === 'approved' && req.jury_decision === 'approved';
}

export function canSupportTakeDecision(action: 'coordinate' | 'escalate' | 'approve_valuation' | 'approve_commercial'): boolean {
  return action === 'coordinate' || action === 'escalate';
}

export function slaHoursForLevel(level: SupportLevel): number {
  return SUPPORT_ESCALATION_LEVELS[level].defaultSlaHours;
}