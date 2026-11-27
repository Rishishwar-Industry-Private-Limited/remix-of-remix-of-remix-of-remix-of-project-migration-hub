/** Mirrors the `hr_salary_compute` database trigger. */
export const earningKeys = ['basic', 'hra', 'conveyance', 'special_allowance', 'wfh_desk', 'mobile_recharge', 'allowances'] as const;
export const earningLabels: Record<(typeof earningKeys)[number], string> = {
  basic: 'Basic', hra: 'HRA', conveyance: 'Conveyance allowance', special_allowance: 'Special allowance',
  wfh_desk: 'Co-working / WFH desk', mobile_recharge: 'Mobile recharge', allowances: 'Other allowances',
};
export type SalaryParts = Partial<Record<(typeof earningKeys)[number] | 'performance_incentive' | 'pazy_card' | 'deductions', number>>;
const v = (x: number | undefined) => Math.max(0, Number(x) || 0);
export function grossPay(p: SalaryParts): number { return earningKeys.reduce((s, k) => s + v(p[k]), 0); }
export function netPay(p: SalaryParts): number { return Math.max(0, grossPay(p) + v(p.performance_incentive) + v(p.pazy_card) - v(p.deductions)); }
/** Pazy shopping card: only after 3 full months of service and at least 80% attendance. */
export function pazyEligible(joinedOn: string, today: string, attendancePct: number): boolean {
  const j = new Date(`${joinedOn}T00:00:00Z`); const t = new Date(`${today}T00:00:00Z`);
  const three = new Date(j); three.setUTCMonth(three.getUTCMonth() + 3);
  return t >= three && attendancePct >= 80;
}
/** Attendance % used for the Pazy card (mirrors `hr_attendance_pct`): present/WFH = 1, half day = ½, leave/absent = 0, over marked days. */
export function attendancePct(statuses: string[]): number {
  const marked = statuses.filter(s => ['present', 'wfh', 'half_day', 'absent', 'leave'].includes(s));
  if (!marked.length) return 0;
  const got = marked.reduce((n, s) => n + (s === 'present' || s === 'wfh' ? 1 : s === 'half_day' ? 0.5 : 0), 0);
  return Math.round(1000 * got / marked.length) / 10;
}
