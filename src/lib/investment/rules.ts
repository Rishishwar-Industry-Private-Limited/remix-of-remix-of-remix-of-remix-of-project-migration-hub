export type Valuation = { preMoney: number; postMoney: number };

/** Standard equity valuation: post-money = investment / (equity / 100). */
export function calculateValuation(amount: number, equity: number): Valuation {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Investment amount must be greater than zero');
  if (!Number.isFinite(equity) || equity <= 0 || equity > 100) throw new Error('Equity must be greater than 0 and at most 100');
  const postMoney = Math.round((amount / (equity / 100)) * 100) / 100;
  return { preMoney: Math.round((postMoney - amount) * 100) / 100, postMoney };
}

export type ClosureChecklist = { agreements: boolean; conditions: boolean; compliance: boolean };

/** Offer acceptance or a term sheet alone never reveals an investor. */
export function canRevealIdentity(input: {
  status: string;
  identityRevealed: boolean;
  checklist: ClosureChecklist;
  confirmedFunds: number;
  offerAmount: number;
}): boolean {
  return input.status === 'deal_closed'
    && input.identityRevealed
    && input.checklist.agreements
    && input.checklist.conditions
    && input.checklist.compliance
    && input.confirmedFunds >= input.offerAmount;
}

const startupStatuses = new Set(['startup_review', 'under_negotiation', 'counter_offer', 'clarification_requested', 'on_hold']);
export function canStartupDecideOffer(status: string): boolean {
  return startupStatuses.has(status);
}

export function canInvestorWithdraw(status: string): boolean {
  return ['rm_review', 'startup_review', 'under_negotiation', 'counter_rm_review', 'counter_offer', 'clarification_requested'].includes(status);
}

export function canInvestorSeeCounter(status: string): boolean {
  return status === 'counter_offer';
}

export function canPublishFunding(input: { adminApproved: boolean; verificationStatus: string }): boolean {
  return input.adminApproved && input.verificationStatus === 'riloyd_approved';
}

export function investmentReceived(rows: { kind: string; status: string; amount: number }[]): number {
  return rows.reduce((sum, row) => {
    if (row.status !== 'confirmed') return sum;
    if (row.kind === 'receipt' || row.kind === 'tranche') return sum + Number(row.amount);
    if (row.kind === 'refund') return sum - Number(row.amount);
    return sum;
  }, 0);
}
