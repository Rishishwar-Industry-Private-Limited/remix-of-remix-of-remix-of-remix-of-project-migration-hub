// Browser-safe facts about who may read/change the sales salary rules (mirrors the crm_salary_rules
// policies) and helpers for the Admin change history. Tested in salary-access.test.ts.

/** Plain-language access rules given to the AI advisor; keep in sync with the database policies. */
export const SALARY_RULES_ACCESS_FACTS = [
  'The sales salary rules are one settings record: working days, target multiple, full-day and half-day multiples, manager minimum team %, volunteer stipend limits and incentive minimums (gates) per sales role.',
  'Only Admin can change them. The database refuses changes from anyone else, and every change is written to the audit log with who made it, when, and the old and new values.',
  'Who can read them: Admin, HR staff, and active, verified sales team members (BDE, JBDE, BDM, ASM, SM, SSM).',
  'Sales team members can read them because their CRM shows their daily salary, salary justification, automatic full/half/absent attendance, monthly target and incentive minimum from these rules.',
  'Who cannot read them: volunteers, job candidates, partner institutes, manpower clients, the public, other staff who are not HR or in the sales team, and sales people still waiting for Admin/HR verification or switched off.',
  'Payroll, daily wage, attendance status, company targets and volunteer rewards are calculated inside the database, so they keep working no matter who is signed in.',
  'Only Admin can see the change history (audit log). HR can read the rules but cannot change them.',
] as const;

/** Only Admin and HR staff may ask the advisor. */
export const canAskSalaryAdvisor = (p: { admin: boolean; hr: boolean }) => p.admin || p.hr;

/** Validates an advisor question: 3–500 characters. Returns an error message or null. */
export function advisorQuestionProblem(q: string): string | null {
  const t = q.trim();
  if (t.length < 3) return 'Please type a question.';
  if (t.length > 500) return 'Please keep the question under 500 characters.';
  return null;
}

export type SalaryRuleChange = { field: string; label: string; from: string; to: string };
const LABELS: Record<string, string> = {
  working_days: 'Working days', target_multiple: 'Target multiple', full_day_salary_multiple: 'Full day × salary',
  full_day_target_percent: 'Full day % of daily target', half_day_salary_multiple: 'Half day × salary',
  manager_min_team_percent: 'Manager minimum team %', volunteer_max_stipend: 'Volunteer max stipend',
  volunteer_target_multiple: 'Volunteer target multiple',
};
const show = (v: unknown) => v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);

/** Fields that differ between the old and new salary rules row (gates compared per role). */
export function salaryRuleChanges(oldRow: Record<string, unknown> | null | undefined, newRow: Record<string, unknown> | null | undefined): SalaryRuleChange[] {
  const a = oldRow ?? {}; const b = newRow ?? {}; const out: SalaryRuleChange[] = [];
  for (const k of Object.keys(LABELS)) if (show(a[k]) !== show(b[k]) && (k in a || k in b)) out.push({ field: k, label: LABELS[k]!, from: show(a[k]), to: show(b[k]) });
  const ga = (a['gates'] ?? {}) as Record<string, unknown>; const gb = (b['gates'] ?? {}) as Record<string, unknown>;
  for (const role of [...new Set([...Object.keys(ga), ...Object.keys(gb)])].sort()) {
    if (show(ga[role]) !== show(gb[role])) out.push({ field: `gates.${role}`, label: `${role} incentive minimum`, from: show(ga[role]), to: show(gb[role]) });
  }
  return out;
}
