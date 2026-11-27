// Senior → junior target transfers (mirrors crm_target_transfer / crm_target_transfer_edit in the database,
// which stay the source of truth). A senior passes all or part of their own monthly target to direct juniors
// exactly one level down; their own target goes down by the same amount. Incentive follows whoever does the work.
export const NEXT_ROLE: Record<string, string> = { SSM: 'SM', SM: 'ASM', ASM: 'BDM', BDM: 'BDE', BDE: 'JBDE' };
export const nextRoleOf = (role: string | null | undefined) => (role ? NEXT_ROLE[role] ?? null : null);

/** Equal split in whole rupees; any leftover rupees go to the first people so the total is exact (₹20 lakh ÷ 4 = ₹5 lakh each). */
export function splitEqually(total: number, people: number): number[] {
  if (!(total > 0) || people < 1) return [];
  const t = Math.floor(total); const base = Math.floor(t / people); const extra = t - base * people;
  return Array.from({ length: people }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Why a transfer cannot go ahead (null = fine). */
export function transferProblem(amounts: number[], myTarget: number): string | null {
  if (!amounts.length) return 'Pick at least one junior.';
  if (amounts.some(a => !(a > 0))) return 'Every amount must be more than zero.';
  const total = amounts.reduce((n, a) => n + a, 0);
  if (total > myTarget) return `You can transfer at most your remaining target (₹${Math.round(myTarget).toLocaleString('en-IN')}).`;
  return null;
}
