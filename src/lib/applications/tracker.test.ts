import { describe, expect, it } from "vitest";
import { applicantReceipt, phoneMatches, scholarshipPayment, summarisePayments, trackerInputSchema, trackerProgress, type PaymentRow } from "./tracker";

const base = { paymentNeeded: true, paid: false, paymentSent: false, shortlisted: false, rejected: false };
const states = (f: typeof base) => trackerProgress(f).map(s => s.state);

describe("public application tracker", () => {
  it("shows the four steps in order", () => {
    expect(trackerProgress(base).map(s => s.label)).toEqual(["Form submitted", "Payment confirmed", "Under evaluation", "Jury pitch / Shortlisted"]);
  });
  it("waits at payment until the payment is confirmed", () => {
    expect(states(base)).toEqual(["done", "current", "todo", "todo"]);
    expect(trackerProgress({ ...base, paymentSent: true })[1]?.note).toMatch(/checking/);
  });
  it("moves to evaluation after the payment is confirmed", () => {
    expect(states({ ...base, paid: true })).toEqual(["done", "done", "current", "todo"]);
  });
  it("completes every step when shortlisted", () => {
    expect(states({ ...base, paid: true, shortlisted: true })).toEqual(["done", "done", "done", "done"]);
  });
  it("stops at evaluation when not selected", () => {
    expect(states({ ...base, paid: true, rejected: true })).toEqual(["done", "done", "stopped", "todo"]);
  });
  it("skips payment for free forms", () => {
    expect(states({ ...base, paymentNeeded: false })).toEqual(["done", "done", "current", "todo"]);
  });
  it("matches mobile numbers on the last 10 digits", () => {
    expect(phoneMatches("+91 98765 43210", "9876543210")).toBe(true);
    expect(phoneMatches("9876543210", "9876543211")).toBe(false);
    expect(phoneMatches("12345", "12345")).toBe(false);
  });
  it("needs a reference and a mobile number", () => {
    expect(trackerInputSchema.safeParse({ reference: " fnd-2026-00001 ", phone: "9876543210" }).data?.reference).toBe("FND-2026-00001");
    expect(trackerInputSchema.safeParse({ reference: "", phone: "9876543210" }).success).toBe(false);
  });
});

const row = (status: string, extra: Partial<PaymentRow> = {}): PaymentRow => ({ status, amount_paise: 99900, provider_reference: "TXN1", bank_reference: null, paid_at: null, created_at: "2026-11-20T05:00:00Z", ...extra });
describe("applicant portal payment and receipt", () => {
  it("a verified payment wins over an older waiting one", () => {
    const r = summarisePayments([row("reference_submitted"), row("paid", { amount_paise: 150000 })]);
    expect(r.summary).toEqual({ state: "paid", label: "Payment verified", amount: 1500 });
  });
  it("a payment waiting for the check shows as being checked, with no receipt", () => {
    const r = summarisePayments([row("reference_submitted")]);
    expect(r.summary.state).toBe("checking");
    expect(applicantReceipt({ reference: "R1", programme: "Funding Programme", name: "Asha", payment: r.summary, transactionId: "TXN1", utr: null, paidOn: null })).toBeNull();
  });
  it("only rejected payments show as rejected; none shows not paid", () => {
    expect(summarisePayments([row("rejected")]).summary.state).toBe("rejected");
    expect(summarisePayments([]).summary.state).toBe("not_paid");
  });
  it("forms without a fee say so", () => {
    expect(summarisePayments([], false).summary.state).toBe("not_needed");
  });
  it("scholarship payment status maps the same way", () => {
    expect(scholarshipPayment("paid", 499)).toEqual({ state: "paid", label: "Payment verified", amount: 499 });
    expect(scholarshipPayment("pending", 499).state).toBe("not_paid");
  });
  it("receipt for a verified payment carries the reference, amount, transaction ID and UTR", () => {
    const r = applicantReceipt({ reference: "RIL-1", programme: "Funding Programme", name: " Asha Verma ", payment: { state: "paid", label: "", amount: 1500 }, transactionId: "TXN9", utr: "UTR55", paidOn: "2026-11-23T20:00:00Z" });
    expect(r).toEqual({ ref: "RIL-1", date: "24 Nov 2026", party: "Asha Verma", amount: 1500, mode: "Online payment · Transaction ID TXN9", utr: "UTR55", description: "Funding Programme fee — application RIL-1", status: "Verified" });
  });
});
