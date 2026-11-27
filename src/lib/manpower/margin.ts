import { payrollLine } from "./rules";

/** Manpower margin engine: profit per worker, late client invoices before salary day, and 11-month contract renewals. */
export const OVERDUE_DAYS = 30;
export const SALARY_WARNING_DAYS = 5;
export const CONTRACT_MONTHS = 11;
export const RENEWAL_NOTICE_DAYS = 30;
export const LOW_MARGIN_PERCENT = 5;

const r2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86_400_000;
const dayStart = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
const daysBetween = (from: Date, to: Date) => Math.round((dayStart(to) - dayStart(from)) / DAY);

/**
 * Monthly profit for one deployed worker (full month present):
 * revenue = billing rate + the client's service fee %; cost = salary + employer PF + employer ESIC.
 */
export function workerMargin(d: { billing_rate: number; monthly_salary: number; pf_applicable: boolean; esic_applicable: boolean }, serviceFeePercent = 0) {
  const billing = Number(d.billing_rate) || 0;
  const revenue = r2(billing + billing * (serviceFeePercent || 0) / 100);
  const cost = payrollLine({ salary: Number(d.monthly_salary) || 0, presentDays: 1, workingDays: 1, pf: d.pf_applicable, esic: d.esic_applicable }).employerCost;
  const profit = r2(revenue - cost);
  const percent = revenue > 0 ? r2(profit / revenue * 100) : 0;
  return { revenue, cost, profit, percent, level: profit < 0 ? "loss" as const : percent < LOW_MARGIN_PERCENT ? "low" as const : "ok" as const };
}

/** Next salary day (day of month, 1–28) on or after today. */
export function nextSalaryDate(salaryDay: number, today: Date): Date {
  const day = Math.min(Math.max(Math.round(salaryDay) || 1, 1), 28);
  const t = new Date(dayStart(today));
  const thisMonth = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), day));
  return thisMonth.getTime() >= t.getTime() ? thisMonth : new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, day));
}

/** Issued (unpaid) invoices older than 30 days; "urgent" when salary day is within 5 days. */
export function overdueInvoices<T extends { status: string; created_at: string }>(invoices: T[], today: Date, salaryDay: number) {
  const daysToSalary = daysBetween(today, nextSalaryDate(salaryDay, today));
  return invoices
    .filter(i => i.status === "issued")
    .map(i => ({ invoice: i, daysOpen: daysBetween(new Date(i.created_at), today) }))
    .filter(x => x.daysOpen > OVERDUE_DAYS)
    .map(x => ({ ...x, daysToSalary, urgent: daysToSalary <= SALARY_WARNING_DAYS }))
    .sort((a, b) => b.daysOpen - a.daysOpen);
}

/** Contract end = start + 11 months; remind from 30 days before that date. */
export function renewalDue(startDate: string, today: Date) {
  const s = new Date(`${startDate.slice(0, 10)}T00:00:00Z`);
  const due = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + CONTRACT_MONTHS, s.getUTCDate()));
  const daysLeft = daysBetween(today, due);
  return { due: due.toISOString().slice(0, 10), daysLeft, remind: daysLeft <= RENEWAL_NOTICE_DAYS };
}
