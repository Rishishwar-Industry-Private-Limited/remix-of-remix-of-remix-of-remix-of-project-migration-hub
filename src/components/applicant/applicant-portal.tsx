import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Award, CheckCircle2, Download, GraduationCap, LifeBuoy, LoaderCircle, Lock, LogOut, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TrackResultView } from "@/components/support/status-tracker";
import { trackApplication, type TrackResult } from "@/lib/applications/tracker.functions";

import { ApplicantScholarshipLetter } from "./scholarship-letter";

const REF_KEY = "riloyd-applicant-reference";
const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
const tone: Record<TrackResult["payment"]["state"], string> = {
  paid: "border-primary bg-primary/10 text-primary", checking: "border-border bg-muted text-foreground", not_paid: "border-destructive/50 bg-destructive/5 text-destructive",
  rejected: "border-destructive/50 bg-destructive/5 text-destructive", not_needed: "border-border bg-muted text-foreground",
};

/** Applicant's own page: reference number + the mobile used on the form → status, payment and a downloadable receipt. Nothing is stored except the reference on this phone. */
export function ApplicantPortal({ initialReference = "" }: { initialReference?: string }) {
  const track = useServerFn(trackApplication);
  const [reference, setReference] = useState(initialReference);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [result, setResult] = useState<TrackResult | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false); const [receiptError, setReceiptError] = useState("");
  useEffect(() => { if (!initialReference) { try { const saved = localStorage.getItem(REF_KEY); if (saved) setReference(saved); } catch { /* private mode */ } } }, [initialReference]);

  async function check(e?: FormEvent) {
    e?.preventDefault(); setBusy(true); setError("");
    try { const r = await track({ data: { reference, phone } }); setResult(r); try { localStorage.setItem(REF_KEY, r.reference); } catch { /* ignore */ } }
    catch (x) { setResult(null); setError(x instanceof Error && /^(We couldn't find|Enter |Too many)/.test(x.message) ? x.message : "We couldn't check right now. Please try again in a few minutes."); }
    finally { setBusy(false); }
  }
  async function downloadReceipt() {
    if (!result?.receipt) return; setReceiptBusy(true); setReceiptError("");
    try { const { receiptPdf } = await import("@/lib/receipt-pdf"); await receiptPdf(result.receipt); }
    catch { setReceiptError("The receipt could not be prepared. Please try again."); }
    finally { setReceiptBusy(false); }
  }
  const signOut = () => { setResult(null); setPhone(""); setError(""); };

  if (!result) return <section aria-labelledby="portal-signin" className="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-5 text-card-foreground sm:p-7">
    <p className="section-label">Applicant portal</p>
    <h1 id="portal-signin" className="mt-3 text-3xl font-black uppercase leading-none">My <span className="text-primary">application.</span></h1>
    <p className="mt-3 text-sm leading-relaxed text-soft">See your form status, payment and receipt. Enter the reference number you got after submitting and the mobile number you used on the form.</p>
    <form onSubmit={check} className="mt-5 grid gap-4">
      <div className="grid gap-2"><Label htmlFor="portal-ref">Reference / acknowledgement number</Label><Input id="portal-ref" value={reference} onChange={e => setReference(e.target.value)} placeholder="e.g. RIL-261118-05-00012" required maxLength={40} autoComplete="off" autoCapitalize="characters" className="h-12 text-base" /></div>
      <div className="grid gap-2"><Label htmlFor="portal-phone">Mobile number</Label><Input id="portal-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="10-digit mobile" required maxLength={20} className="h-12 text-base" /></div>
      <Button type="submit" disabled={busy} className="h-12 rounded-full text-base font-bold">{busy ? <LoaderCircle className="animate-spin" /> : <ShieldCheck />}{busy ? "Checking…" : "Open my application"}</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
    <p className="mt-5 text-xs leading-relaxed text-muted-foreground">Works for Scholarship (Education Support), Funding Programme, Prototype Funding and Young Innovators. Lost your reference number? Check the WhatsApp or email we sent, or <Link to="/help" hash="support-ticket" className="font-semibold text-primary hover:underline">ask Support</Link>.</p>
  </section>;

  const pay = result.payment;
  return <div className="mx-auto grid w-full max-w-3xl gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="section-label">Applicant portal</p>
      <div className="flex gap-2"><Button variant="outline" size="sm" disabled={busy} onClick={() => void check()}>{busy ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}Refresh</Button><Button variant="ghost" size="sm" onClick={signOut}><LogOut />Sign out</Button></div>
    </div>
    <section aria-labelledby="portal-pay" className="rounded-2xl border border-border bg-card p-5 text-card-foreground sm:p-6">
      <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Wallet className="size-5" aria-hidden="true" /></span><h2 id="portal-pay" className="text-lg font-black uppercase">Payment</h2></div>
      <p className={`mt-4 inline-flex rounded-full border px-3 py-1 text-sm font-bold ${tone[pay.state]}`}>{pay.label}</p>
      {pay.amount !== null && <p className="mt-3 text-2xl font-black tabular-nums">{money(pay.amount)}</p>}
      {result.receipt && <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm"><dt className="text-muted-foreground">Paid on</dt><dd>{result.receipt.date}</dd><dt className="text-muted-foreground">Mode</dt><dd className="break-all">{result.receipt.mode}</dd>{result.receipt.utr && <><dt className="text-muted-foreground">Bank ref. (UTR)</dt><dd className="break-all">{result.receipt.utr}</dd></>}</dl>}
      {result.receipt ? <div className="mt-4"><Button onClick={() => void downloadReceipt()} disabled={receiptBusy} className="h-11 w-full rounded-full font-bold sm:w-auto">{receiptBusy ? <LoaderCircle className="animate-spin" /> : <Download />}{receiptBusy ? "Preparing…" : "Download receipt (PDF)"}</Button>{receiptError && <p role="alert" className="mt-2 text-sm text-destructive">{receiptError}</p>}<p className="mt-2 text-xs text-muted-foreground">This receipt confirms the payment we received. It is not a tax invoice.</p></div>
        : pay.state === "checking" ? <p className="mt-3 text-sm text-soft">Your receipt will be ready here as soon as our team verifies the payment.</p>
        : pay.state === "not_paid" ? <p className="mt-3 text-sm text-soft">Your application counts only after the fee is paid. Open the programme page to complete the payment.</p>
        : pay.state === "rejected" ? <p className="mt-3 text-sm text-soft">We could not match your payment. Please raise a support ticket with your payment screenshot.</p> : null}
    </section>
    <section aria-label="Application progress" className="rounded-2xl border border-border bg-card p-5 text-card-foreground sm:p-6"><TrackResultView result={result} /></section>
    {result.exam && (
      <section aria-labelledby="portal-exam" className="space-y-4 rounded-2xl border border-border bg-card p-5 text-card-foreground sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><GraduationCap className="size-5" aria-hidden="true" /></span>
          <div>
            <h2 id="portal-exam" className="text-lg font-black uppercase">Online Examination & Results</h2>
            <p className="text-xs text-muted-foreground">1 Mock Exam + 1 Final Exam · Camera & Microphone Proctored</p>
          </div>
        </div>

        <p className="text-sm font-semibold">{result.exam.category.label} · Applied for: {result.exam.category.applicationLabel}{result.exam.category.sector && ` · ${result.exam.category.sector}`}</p>
        {!result.exam.paymentVerified ? (
          <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
            <Lock className="mt-0.5 size-4 shrink-0" />
            <p><strong>Payment Verification Required:</strong> Mock Exam aur Final Exam sirf unhi applicants ke liye khulta hai jinka Education Support fee payment verify ho chuka hai.</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {(["mock", "final"] as const).map((mode) => {
              const saved = mode === "mock" ? result.exam?.mockResult : result.exam?.finalResult;
              const title = mode === "mock" ? "Mock Exam (1 Attempt)" : "Final Exam (1 Attempt)";
              return (
                <div key={mode} className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-black uppercase">{title}</h3>
                      {saved ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-600"><CheckCircle2 className="size-3.5" /> Completed</span>
                      ) : (
                        <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">Available</span>
                      )}
                    </div>
                    {saved ? (
                      <div className="space-y-1.5 pt-1 text-xs">
                        <p className="flex items-center gap-1.5 text-base font-black text-foreground"><Award className="size-4 text-primary" /> Score: {saved.score} / {saved.total_questions * 2}</p>
                        <p className="text-muted-foreground">Correct: <strong>{saved.correct_answers}</strong> · Wrong: <strong>{saved.wrong_answers}</strong> · Unanswered: <strong>{saved.unanswered_questions}</strong></p>
                        {saved.auto_submitted && <p className="font-semibold text-destructive">Auto-submitted: {saved.submission_reason}</p>}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">50 questions · 35 min + 5 min grace · 6-key controls & live camera/mic proctoring.</p>
                    )}
                  </div>
                  {!saved && (
                    <Button asChild className="w-full rounded-full font-bold">
                      <Link to="/exam" search={{ token: result.exam?.token ?? "", mode }}>Start {mode === "mock" ? "Mock Exam" : "Final Exam"}</Link>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {result.exam.paymentVerified && <ApplicantScholarshipLetter token={result.exam.token} />}
      </section>
    )}
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface p-5 text-sm"><LifeBuoy className="size-5 text-primary" aria-hidden="true" /><span className="flex-1">Question about your application?</span><Button asChild variant="outline"><Link to="/help" hash="support-ticket">Raise a support ticket</Link></Button></section>
  </div>;
}
