import { describe, expect, it } from "vitest";
import { nextSalaryDate, overdueInvoices, renewalDue, workerMargin } from "./margin";

describe("profit per worker", () => {
  it("bill minus salary when no PF/ESIC", () => expect(workerMargin({ billing_rate: 20000, monthly_salary: 16000, pf_applicable: false, esic_applicable: false })).toMatchObject({ revenue: 20000, cost: 16000, profit: 4000, percent: 20, level: "ok" }));
  it("adds the service fee to revenue", () => expect(workerMargin({ billing_rate: 20000, monthly_salary: 16000, pf_applicable: false, esic_applicable: false }, 10).revenue).toBe(22000));
  it("counts employer PF (12% up to 15,000) and ESIC (3.25%) as cost", () => expect(workerMargin({ billing_rate: 20000, monthly_salary: 18000, pf_applicable: true, esic_applicable: true }).cost).toBe(18000 + 1800 + 585));
  it("flags a loss", () => expect(workerMargin({ billing_rate: 15000, monthly_salary: 16000, pf_applicable: false, esic_applicable: false }).level).toBe("loss"));
});

describe("late client invoice before salary day", () => {
  const today = new Date("2026-11-03T08:00:00Z");
  const inv = [
    { id: "a", status: "issued", created_at: "2026-10-01T00:00:00Z" },
    { id: "b", status: "issued", created_at: "2026-10-10T00:00:00Z" },
    { id: "c", status: "paid", created_at: "2026-09-01T00:00:00Z" },
  ];
  it("lists only unpaid invoices older than 30 days", () => expect(overdueInvoices(inv, today, 7).map(x => x.invoice.id)).toEqual(["a"]));
  it("is urgent when salary day is 5 days away or less", () => expect(overdueInvoices(inv, today, 7)[0]).toMatchObject({ daysToSalary: 4, urgent: true }));
  it("is not urgent when salary day is far", () => expect(overdueInvoices(inv, today, 25)[0]?.urgent).toBe(false));
  it("rolls the salary day into next month once passed", () => expect(nextSalaryDate(1, today).toISOString().slice(0, 10)).toBe("2026-12-01"));
});

describe("11-month renewal", () => {
  it("due date is 11 months after start", () => expect(renewalDue("2026-01-15", new Date("2026-11-18T00:00:00Z")).due).toBe("2026-12-15"));
  it("reminds 30 days before", () => expect(renewalDue("2026-01-15", new Date("2026-11-15T00:00:00Z"))).toMatchObject({ daysLeft: 30, remind: true }));
  it("does not remind 31 days before", () => expect(renewalDue("2026-01-15", new Date("2026-11-14T00:00:00Z")).remind).toBe(false));
});
