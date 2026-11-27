// Salary-based targets, automatic attendance and incentive gates for the SALES team only
// (SSM, SM, ASM, BDM, BDE, JBDE). Browser-safe; mirrored by the crm_salary_rules table and the
// crm_collection_day_status / crm_sales_target_month / hr_generate_payroll database functions,
// which stay the source of truth. Only an admin can change the rules.

export const SALES_ROLES = ['SSM', 'SM', 'ASM', 'BDM', 'BDE', 'JBDE'] as const;
export type SalesRole = (typeof SALES_ROLES)[number];
export const MANAGER_SALES_ROLES: readonly SalesRole[] = ['SSM', 'SM', 'ASM', 'BDM'];
export const isSalesRole = (r: string | null | undefined): r is SalesRole => !!r && (SALES_ROLES as readonly string[]).includes(r);
export const isSalesManager = (r: string | null | undefined) => !!r && (MANAGER_SALES_ROLES as readonly string[]).includes(r);

/** Incentive eligibility: minimum % of the team target (null = no team part) and of the person's own target. */
export type IncentiveGate = { team: number | null; individual: number };
export type SalaryRules = {
  working_days: number;
  target_multiple: number;
  full_day_salary_multiple: number;
  full_day_target_percent: number;
  half_day_salary_multiple: number;
  manager_min_team_percent: number;
  volunteer_max_stipend: number;
  volunteer_target_multiple: number;
  gates: Record<SalesRole, IncentiveGate>;
};

export const DEFAULT_GATES: Record<SalesRole, IncentiveGate> = {
  JBDE: { team: null, individual: 20 },
  BDE: { team: null, individual: 20 },
  BDM: { team: 52.5, individual: 30 },
  ASM: { team: 65.5, individual: 45 },
  SM: { team: 75, individual: 50 },
  SSM: { team: 85, individual: 60 },
};
export const DEFAULT_SALARY_RULES: SalaryRules = {
  working_days: 22,
  target_multiple: 23.75,
  full_day_salary_multiple: 2.5,
  full_day_target_percent: 12.5,
  half_day_salary_multiple: 1,
  manager_min_team_percent: 52.5,
  volunteer_max_stipend: 10000,
  volunteer_target_multiple: 10,
  gates: DEFAULT_GATES,
};

const num = (v: unknown, fallback: number, min: number, max: number) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : fallback; };
const pct = (v: unknown, fallback: number) => num(v, fallback, 0, 100);

/** Cleans whatever the database returns; anything missing or out of range falls back to the default. */
export function readSalaryRules(raw: Record<string, unknown> | null | undefined): SalaryRules {
  if (!raw) return DEFAULT_SALARY_RULES;
  const g = (raw['gates'] && typeof raw['gates'] === 'object' ? raw['gates'] : {}) as Record<string, Partial<IncentiveGate> | undefined>;
  const gates = Object.fromEntries(SALES_ROLES.map(r => {
    const d = DEFAULT_GATES[r]; const x = g[r] ?? {};
    return [r, { team: d.team === null ? null : pct(x.team, d.team), individual: pct(x.individual, d.individual) }];
  })) as Record<SalesRole, IncentiveGate>;
  const D = DEFAULT_SALARY_RULES;
  return {
    working_days: Math.round(num(raw['working_days'], D.working_days, 1, 31)),
    target_multiple: num(raw['target_multiple'], D.target_multiple, 0.01, 1000),
    full_day_salary_multiple: num(raw['full_day_salary_multiple'], D.full_day_salary_multiple, 0.01, 100),
    full_day_target_percent: num(raw['full_day_target_percent'], D.full_day_target_percent, 0.01, 100),
    half_day_salary_multiple: num(raw['half_day_salary_multiple'], D.half_day_salary_multiple, 0.01, 100),
    manager_min_team_percent: pct(raw['manager_min_team_percent'], D.manager_min_team_percent),
    volunteer_max_stipend: num(raw['volunteer_max_stipend'], D.volunteer_max_stipend, 0, 1_000_000),
    volunteer_target_multiple: num(raw['volunteer_target_multiple'], D.volunteer_target_multiple, 0.01, 1000),
    gates,
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Daily salary = monthly salary ÷ working days (₹40,000 ÷ 22 = ₹1,818.18). */
export const dailySalary = (monthly: number, rules = DEFAULT_SALARY_RULES) => monthly > 0 ? r2(monthly / rules.working_days) : 0;
/** Round figure for targets: up to the next ₹10,000, so it never falls below the salary rule (mirrors crm_round_target). */
export const roundTarget = (n: number) => n > 0 ? Math.ceil(n / 10000) * 10000 : 0;
/** Company monthly target = monthly salary × 23.75, as a round figure (₹18,000 → ₹4,27,500 → ₹4,30,000). Set automatically every month. */
export const companyMonthlyTarget = (monthly: number, rules = DEFAULT_SALARY_RULES) => monthly > 0 ? roundTarget(monthly * rules.target_multiple) : 0;
/** A monthly target split over the working days. */
export const dailyTargetOf = (monthlyTarget: number, rules = DEFAULT_SALARY_RULES) => monthlyTarget > 0 ? r2(monthlyTarget / rules.working_days) : 0;
/** The target a person works to: their month's target row (automatic, Admin/HR, after transfers) when it exists, else the salary target. */
export const effectiveTarget = (company: number, assigned: number | null) => assigned === null ? Math.max(0, company || 0) : Math.max(0, assigned);
/** Admin lowering a target below the salary-based figure gets a warning (still allowed). */
export const belowSalaryTarget = (newTarget: number, salaryTarget: number) => salaryTarget > 0 && newTarget < salaryTarget;

export type DayThresholds = { dailySalary: number; dailyTarget: number; fullDay: number; halfDay: number };
/**
 * Full day = the lower of 12.5% of the daily company target and 2.5 × daily salary.
 * Half day = 1 × daily salary (the salary is "justified"). Below that the day is absent.
 */
export function dayThresholds(monthlySalary: number, rules = DEFAULT_SALARY_RULES): DayThresholds {
  return thresholdsFrom(dailySalary(monthlySalary, rules), companyMonthlyTarget(monthlySalary, rules), rules);
}
/** Same limits from a known daily salary and company monthly target (what the dashboard receives). */
export function thresholdsFrom(ds: number, companyTarget: number, rules = DEFAULT_SALARY_RULES): DayThresholds {
  const dt = dailyTargetOf(companyTarget, rules);
  const fullDay = r2(Math.min(dt * rules.full_day_target_percent / 100, ds * rules.full_day_salary_multiple));
  const halfDay = Math.min(fullDay, r2(ds * rules.half_day_salary_multiple));
  return { dailySalary: ds, dailyTarget: dt, fullDay, halfDay };
}

export type DayStatus = 'present' | 'half_day' | 'absent';
/** Attendance for one day from that day's VERIFIED collection. No salary on record → null (old rule applies). */
export function dayStatus(verified: number, t: DayThresholds): DayStatus | null {
  if (!(t.dailySalary > 0)) return null;
  if (verified >= t.fullDay) return 'present';
  if (verified >= t.halfDay) return 'half_day';
  return 'absent';
}

/** Month total: full days count 1, half days 0.5; paid days never exceed the working days. */
export function monthAttendance(statuses: (DayStatus | null)[], rules = DEFAULT_SALARY_RULES) {
  const full = statuses.filter(s => s === 'present').length; const half = statuses.filter(s => s === 'half_day').length;
  const earned = full + half / 2;
  return { full, half, earned, paidDays: Math.min(rules.working_days, earned), lopDays: Math.max(0, rules.working_days - earned) };
}

/** Salary for the month = daily salary × paid days (at most the working days). */
export function salaryForMonth(monthlySalary: number, earnedDays: number, rules = DEFAULT_SALARY_RULES) {
  const daily = dailySalary(monthlySalary, rules); const paidDays = Math.min(rules.working_days, Math.max(0, earnedDays));
  return { daily, paidDays, lopDays: r2(rules.working_days - paidDays), pay: r2(daily * paidDays) };
}

export const achievedPercent = (achieved: number, target: number) => target > 0 ? Math.floor(achieved / target * 1000) / 10 : 0;

/** Incentive eligibility for a role: both the team % (managers) and the individual % must be reached. */
export function incentiveGate(role: SalesRole, individualPct: number, teamPct: number, rules = DEFAULT_SALARY_RULES) {
  const g = rules.gates[role];
  const individualOk = individualPct >= g.individual;
  const teamOk = g.team === null || teamPct >= g.team;
  return { eligible: individualOk && teamOk, individualOk, teamOk, needIndividual: g.individual, needTeam: g.team };
}

/** BDM, ASM, SM and SSM must reach at least 52.5% of their whole team's target. BDE/JBDE have no team minimum. */
export function managerMinimum(role: SalesRole, teamPct: number, rules = DEFAULT_SALARY_RULES) {
  if (!isSalesManager(role)) return null;
  return { need: rules.manager_min_team_percent, met: teamPct >= rules.manager_min_team_percent };
}

/** Volunteer stipend: set by a BDM or senior (or admin), at most ₹10,000; target at least 10 × the stipend. */
export const volunteerMinTarget = (stipend: number, rules = DEFAULT_SALARY_RULES) => r2(Math.max(0, stipend) * rules.volunteer_target_multiple);
export function stipendProblem(stipend: number, target: number, rules = DEFAULT_SALARY_RULES): string | null {
  if (!(stipend > 0)) return 'Enter the stipend amount.';
  if (stipend > rules.volunteer_max_stipend) return `The stipend can be at most ₹${rules.volunteer_max_stipend.toLocaleString('en-IN')} a month.`;
  if (target < volunteerMinTarget(stipend, rules)) return `The target must be at least ${rules.volunteer_target_multiple} × the stipend (₹${volunteerMinTarget(stipend, rules).toLocaleString('en-IN')}).`;
  return null;
}
/** Who may set a volunteer's stipend: admin, or a BDM or anyone senior over that volunteer. */
export const canSetStipend = (crmRole: string | null | undefined) => crmRole === 'admin' || isSalesManager(crmRole);

/** Salary entered while adding an employee. Sales staff must get a monthly salary the first time they are added
 *  (the daily salary, targets and attendance all come from it); later saves may leave it blank to keep the current one. */
export function newEmployeeSalaryProblem(role: string, monthlySalary: number | undefined, hasSalaryAlready: boolean): string | null {
  if (monthlySalary !== undefined && (!Number.isFinite(monthlySalary) || monthlySalary < 0)) return 'Enter a valid monthly salary.';
  if (isSalesRole(role) && !hasSalaryAlready && !(monthlySalary && monthlySalary > 0)) return 'Enter the monthly salary for this sales employee.';
  return null;
}
