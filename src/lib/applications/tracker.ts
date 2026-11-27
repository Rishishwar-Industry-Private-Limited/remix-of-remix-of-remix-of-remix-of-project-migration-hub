import { z } from "zod";

export const trackerSteps = ["Form submitted", "Payment confirmed", "Under evaluation", "Jury pitch / Shortlisted"] as const;
export type StepState = "done" | "current" | "todo" | "stopped";
export type TrackerFacts = {
  paymentNeeded: boolean;
  /** Payment checked and confirmed by the team. */
  paid: boolean;
  /** A transaction ID was sent and is waiting for the check. */
  paymentSent: boolean;
  /** Passed review / jury round / selected. */
  shortlisted: boolean;
  rejected: boolean;
};
export type TrackerStep = { label: string; state: StepState; note: string };

/** Progress bar for the public tracker: Submitted → Payment confirmed → Under evaluation → Jury pitch / Shortlisted. */
export function trackerProgress(f: TrackerFacts): TrackerStep[] {
  const payDone = !f.paymentNeeded || f.paid;
  const pay: TrackerStep = !f.paymentNeeded
    ? { label: trackerSteps[1], state: "done", note: "No fee for this form." }
    : f.paid ? { label: trackerSteps[1], state: "done", note: "Payment received and checked." }
    : { label: trackerSteps[1], state: "current", note: f.paymentSent ? "We have your transaction ID; our Accounts team is checking it." : "Payment not received yet. Complete the payment on the programme page." };
  const evaluation: TrackerStep = !payDone ? { label: trackerSteps[2], state: "todo", note: "" }
    : f.rejected ? { label: trackerSteps[2], state: "stopped", note: "Not selected this time." }
    : f.shortlisted ? { label: trackerSteps[2], state: "done", note: "Evaluation complete." }
    : { label: trackerSteps[2], state: "current", note: "Our team is reviewing your application." };
  const final: TrackerStep = payDone && !f.rejected && f.shortlisted
    ? { label: trackerSteps[3], state: "done", note: "Shortlisted — our team will contact you with the next step." }
    : { label: trackerSteps[3], state: "todo", note: "" };
  return [{ label: trackerSteps[0], state: "done", note: "We have your form." }, pay, evaluation, final];
}

/** Same person check: the last 10 digits of both mobile numbers must match. */
export function phoneMatches(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = String(a ?? "").replace(/\D/g, "").slice(-10); const y = String(b ?? "").replace(/\D/g, "").slice(-10);
  return x.length === 10 && x === y;
}

export const trackerInputSchema = z.object({
  reference: z.string().trim().toUpperCase().min(4, "Enter your reference number.").max(40).regex(/^[A-Z0-9/_-]+$/, "Enter the reference number exactly as shown."),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{10,20}$/, "Enter the mobile number used on the form."),
});

/** What the applicant sees about their fee. */
export type PaymentState = "not_needed" | "paid" | "checking" | "not_paid" | "rejected";
export type PaymentSummary = { state: PaymentState; label: string; amount: number | null };
export const paymentStateLabels: Record<PaymentState, string> = {
  not_needed: "No fee for this form",
  paid: "Payment verified",
  checking: "Payment received — being checked",
  not_paid: "Payment not done yet",
  rejected: "Payment could not be verified — please contact support",
};
export type PaymentRow = { status: string; amount_paise: number; provider_reference: string | null; bank_reference: string | null; paid_at: string | null; created_at: string };

/** Paid wins over everything; then a payment waiting for the check; then rejected; else not paid. Returns the paid row for the receipt. */
export function summarisePayments(rows: readonly PaymentRow[], needed = true): { summary: PaymentSummary; paidRow: PaymentRow | null } {
  if (!needed) return { summary: { state: "not_needed", label: paymentStateLabels.not_needed, amount: null }, paidRow: null };
  const paidRow = rows.find(r => r.status === "paid") ?? null;
  const waiting = rows.find(r => r.status === "reference_submitted" || r.status === "created");
  const state: PaymentState = paidRow ? "paid" : waiting ? "checking" : rows.some(r => r.status === "rejected" || r.status === "failed") ? "rejected" : "not_paid";
  const row = paidRow ?? waiting ?? null;
  return { summary: { state, label: paymentStateLabels[state], amount: row ? row.amount_paise / 100 : null }, paidRow };
}

/** Scholarship form keeps its payment on the registration row. */
export function scholarshipPayment(status: string, fee: number | null): PaymentSummary {
  const state: PaymentState = status === "paid" ? "paid" : status === "reference_submitted" ? "checking" : status === "rejected" ? "rejected" : "not_paid";
  return { state, label: paymentStateLabels[state], amount: fee && fee > 0 ? fee : null };
}

export type ApplicantReceipt = { ref: string; date: string; party: string; amount: number; mode: string; utr: string | null; description: string; status: string };
/** Receipt only for a verified payment with an amount; never for one still being checked. Date in Indian time. */
export function applicantReceipt(f: { reference: string; programme: string; name: string; payment: PaymentSummary; transactionId: string | null; utr: string | null; paidOn: string | null }): ApplicantReceipt | null {
  if (f.payment.state !== "paid" || !f.payment.amount) return null;
  const date = new Date(f.paidOn ?? Date.now()).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  const txn = f.transactionId?.trim();
  return { ref: f.reference, date, party: f.name.trim(), amount: f.payment.amount, mode: `Online payment${txn ? ` · Transaction ID ${txn}` : ""}`, utr: f.utr?.trim() || null, description: `${f.programme} fee — application ${f.reference}`, status: "Verified" };
}
