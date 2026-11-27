import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { paymentOptionsQuery } from "@/lib/payment-options-query";
import { CheckCircle2, CreditCard, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaymentOptionButton } from "@/components/payment-option-button";
import { useFees } from "@/hooks/use-fees";
import { PAYMENT_RETURN_KEY, readPaymentReturnMessage, readStoredPayment, type ReturnedPayment } from "@/lib/payment-options";
import { expectedAmountPaise, programmePaymentInfo, programmePaymentSchema, type ProgrammePaymentKey } from "@/lib/programme-payments/rules";
import { submitProgrammePayment } from "@/lib/programme-payments/payments.functions";
import { findZohoPayment } from "@/lib/payments/zoho.functions";

type Payer = { name?: string; email?: string; phone?: string };

/**
 * Step 1: pay through the admin's embed code / payment link (Admin → Fees & payment).
 * Step 2: send the transaction ID and/or bank reference (UTR) — at least one — so the team can match and verify the payment.
 * Both are filled in automatically when the payment page hands them back, and are then locked.
 */
export function ProgrammePaymentBox({ options, value, onChange, applicationCode, payer, id }: {
  options: { key: ProgrammePaymentKey; label: string }[];
  value?: ProgrammePaymentKey; onChange?: (key: ProgrammePaymentKey) => void;
  applicationCode?: string | undefined; payer?: Payer | undefined; id?: string | undefined;
}) {
  const [own, setOwn] = useState<ProgrammePaymentKey>(options[0]!.key);
  const key = value ?? own;
  const choose = (k: ProgrammePaymentKey) => { setOwn(k); onChange?.(k); };
  const fees = useFees();
  const total = expectedAmountPaise(key, fees(key)) / 100;
  const label = options.find(o => o.key === key)?.label ?? programmePaymentInfo[key].label;
  const [form, setForm] = useState({ name: payer?.name ?? "", email: payer?.email ?? "", phone: payer?.phone ?? "", reference: "", bankReference: "" });
  const [auto, setAuto] = useState<{ id: boolean; utr: boolean }>({ id: false, utr: false });
  const [state, setState] = useState<{ busy: boolean; error?: string; done?: string; autoVerified?: boolean }>({ busy: false });
  const save = useServerFn(submitProgrammePayment);
  const optionsQuery = useQuery(paymentOptionsQuery);
  const configured = optionsQuery.data?.find(o => o.key === key);
  const notSetUp = optionsQuery.isSuccess && !configured?.payment_link && !configured?.embed_code?.trim();

  // Payment ID and UTR handed back by the payment return page (inside the frame or another tab) fill the boxes and lock them.
  useEffect(() => {
    const pick = (v: ReturnedPayment | null) => {
      if (!v) return;
      setForm(f => ({ ...f, reference: f.reference || v.id || "", bankReference: f.bankReference || v.utr || "" }));
      setAuto(a => ({ id: a.id || !!v.id, utr: a.utr || !!v.utr }));
    };
    try { pick(readStoredPayment(localStorage.getItem(PAYMENT_RETURN_KEY))); } catch { /* storage blocked */ }
    const onMessage = (e: MessageEvent) => { if (e.origin === window.location.origin) pick(readPaymentReturnMessage(e.data)); };
    const onStorage = (e: StorageEvent) => { if (e.key === PAYMENT_RETURN_KEY) pick(readStoredPayment(e.newValue)); };
    window.addEventListener("message", onMessage); window.addEventListener("storage", onStorage);
    return () => { window.removeEventListener("message", onMessage); window.removeEventListener("storage", onStorage); };
  }, []);

  // Zoho Checkout / Billing reports each payment to the server; the form fetches this payer's payment and locks the IDs.
  const lookup = useServerFn(findZohoPayment);
  const [zoho, setZoho] = useState<{ configured: boolean | null; looking: boolean; note?: string }>({ configured: null, looking: false });
  async function fetchPayment(quiet = false) {
    if (state.done) return;
    setZoho(z => ({ ...z, looking: true }));
    try {
      const r = await lookup({ data: { email: form.email.trim(), phone: form.phone.trim(), amountPaise: expectedAmountPaise(key, fees(key)) } });
      if (r.payment) {
        setForm(f => ({ ...f, reference: r.payment!.reference, bankReference: r.payment!.utr }));
        setAuto({ id: true, utr: true });
      }
      setZoho({ configured: r.configured, looking: false, ...(r.configured && !r.payment && !quiet ? { note: "Payment not received yet. Finish paying on the payment page, wait a minute, then try again." } : {}) });
    } catch { setZoho(z => ({ ...z, looking: false, ...(quiet ? {} : { note: "Could not check the payment right now. Please try again." }) })); }
  }
  useEffect(() => {
    if (state.done || auto.id) return;
    void fetchPayment(true);
    const t = window.setInterval(() => void fetchPayment(true), 10_000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, form.email, form.phone, auto.id, state.done]);
  // Auto + manual: Zoho's own payment fills and locks the IDs; without a Zoho confirmation they are typed as before and the team checks them.
  const zohoOn = zoho.configured === true;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const parsed = programmePaymentSchema.safeParse({ key, ...form, applicationCode: applicationCode || undefined });
    if (!parsed.success) { setState({ busy: false, error: parsed.error.issues[0]?.message ?? "Please check the details." }); return; }
    setState({ busy: true });
    try {
      const r = await save({ data: parsed.data });
      try { localStorage.removeItem(PAYMENT_RETURN_KEY); } catch { /* ignore */ }
      setState({ busy: false, done: [parsed.data.reference && `Transaction ID ${parsed.data.reference}`, parsed.data.bankReference && `UTR ${parsed.data.bankReference}`].filter(Boolean).join(" · "), autoVerified: r.autoVerified });
    } catch (err) { setState({ busy: false, error: err instanceof Error ? err.message : "Please try again." }); }
  }

  return <div id={id} className="scroll-mt-24 rounded-xl border border-border bg-background p-4 sm:p-5">
    {options.length > 1 && <div role="radiogroup" aria-label="What are you paying for?" className="mb-4 flex flex-wrap gap-2">{options.map(o =>
      <button key={o.key} type="button" role="radio" aria-checked={o.key === key} disabled={!!state.done} onClick={() => choose(o.key)}
        className={`rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${o.key === key ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/60"}`}>{o.label}</button>)}</div>}
    <p className="flex items-center gap-2 text-sm font-bold"><CreditCard className="size-4 text-primary" aria-hidden="true" />Step 1 · Pay {label}: ₹{total.toLocaleString("en-IN", { maximumFractionDigits: 2 })}{programmePaymentInfo[key].gstPercent ? ` (incl. ${programmePaymentInfo[key].gstPercent}% GST)` : ""}</p>
    {notSetUp ? <p className="mt-3 rounded-lg bg-muted p-3 text-sm text-muted-foreground">Online payment for this fee is being set up. Email <a className="font-semibold underline" href="mailto:info@riloyd.in">info@riloyd.in</a> for payment details, then send your transaction ID below.</p> : null}
    <div className="mt-3"><PaymentOptionButton key={key} optionKey={key} label={`Pay ${label}`} embed prefill={{ name: form.name, email: form.email, mobile: form.phone }} /></div>
    <div className="mt-5 border-t border-border pt-4">
      <p className="flex items-center gap-2 text-sm font-bold"><ReceiptText className="size-4 text-primary" aria-hidden="true" />Step 2 · Send your transaction ID / UTR number</p>
      {state.done ? <div role="status" className="mt-3 flex gap-3 rounded-lg bg-primary/10 p-4 text-sm">
        <CheckCircle2 className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <div><p className="font-semibold"><span className="select-all font-mono">{state.done}</span> received.</p><p className="mt-1 text-muted-foreground">{state.autoVerified ? "Payment verified automatically from Zoho. Keep your payment receipt." : "Our team will match it with the payment and confirm by email. Keep your payment receipt."}</p></div>
      </div> : <form onSubmit={e => void send(e)} className="mt-3 grid gap-3 sm:grid-cols-2">
        {!payer?.name && <div className="space-y-1"><Label htmlFor={`${key}-pay-name`}>Payer name</Label><Input id={`${key}-pay-name`} value={form.name} maxLength={100} autoComplete="name" onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required /></div>}
        {!payer?.email && <div className="space-y-1"><Label htmlFor={`${key}-pay-email`}>Email</Label><Input id={`${key}-pay-email`} type="email" value={form.email} maxLength={254} autoComplete="email" onChange={e => setForm(f => ({ ...f, email: e.target.value }))} required /></div>}
        {!payer?.phone && <div className="space-y-1"><Label htmlFor={`${key}-pay-phone`}>Mobile number</Label><Input id={`${key}-pay-phone`} type="tel" value={form.phone} maxLength={15} autoComplete="tel" onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} required /></div>}
        <div className="space-y-1"><Label htmlFor={`${key}-pay-ref`}>Transaction / payment ID</Label><Input id={`${key}-pay-ref`} value={form.reference} maxLength={60} placeholder="pay_XXXXXXXXXXXX" readOnly={auto.id} aria-describedby={`${key}-pay-refs-note`} onChange={e => setForm(f => ({ ...f, reference: e.target.value }))} />{auto.id && <p className="text-xs text-muted-foreground">Filled in from the payment page</p>}</div>
        <div className="space-y-1"><Label htmlFor={`${key}-pay-utr`}>Bank reference / UTR number</Label><Input id={`${key}-pay-utr`} value={form.bankReference} maxLength={60} placeholder="e.g. 412356789012" readOnly={auto.utr} aria-describedby={`${key}-pay-refs-note`} onChange={e => setForm(f => ({ ...f, bankReference: e.target.value }))} />{auto.utr && <p className="text-xs text-muted-foreground">Filled in from the payment page</p>}</div>
        <p id={`${key}-pay-refs-note`} className="sm:col-span-2 text-xs text-muted-foreground">{auto.id ? "Filled in from your Zoho payment — it will be verified automatically." : zohoOn ? "These fill in by themselves once Zoho confirms your payment. If they don't, type them from your receipt — our team will check it." : "At least one is required. If your receipt shows both, fill both."}</p>
        {zohoOn && !auto.id && <div className="sm:col-span-2 flex flex-wrap items-center gap-3"><Button type="button" variant="outline" disabled={zoho.looking} onClick={() => void fetchPayment()}>{zoho.looking ? "Checking…" : "Fetch my payment"}</Button>{zoho.note && <span role="status" className="text-xs text-muted-foreground">{zoho.note}</span>}</div>}
        <div className="sm:col-span-2 flex flex-wrap items-center gap-3"><Button type="submit" disabled={state.busy || (form.reference.trim().length < 6 && form.bankReference.trim().length < 6)}>{state.busy ? "Sending…" : "Send payment details"}</Button>
          <span className="text-xs text-muted-foreground">Find it in the payment receipt email/SMS{applicationCode ? <> · Reference <b>{applicationCode}</b> is attached</> : null}.</span></div>
        {state.error && <p role="alert" className="sm:col-span-2 text-sm font-semibold text-destructive">{state.error}</p>}
      </form>}
    </div>
    <p className="mt-3 text-xs text-muted-foreground">Registration and payment do not guarantee an award, funding or placement. Every application is reviewed on merit.</p>
  </div>;
}
