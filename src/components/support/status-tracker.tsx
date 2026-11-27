import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BriefcaseBusiness, Building2, Check, CircleDot, FileSearch, GraduationCap, LoaderCircle, Search, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trackApplication, type TrackResult } from "@/lib/applications/tracker.functions";

type Tab = "application" | "scholarship" | "job" | "service";
const tabs: { key: Tab; label: string; icon: LucideIcon }[] = [
  { key: "application", label: "Application / form", icon: FileSearch },
  { key: "scholarship", label: "Scholarship form", icon: GraduationCap },
  { key: "job", label: "Job application", icon: BriefcaseBusiness },
  { key: "service", label: "Service", icon: Building2 },
];
const day = (x: string) => new Date(x).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** "Track your status" on the Help & Support page: live application progress, plus where to check scholarship, job and service status. */
export function StatusTracker({ initialReference = "" }: { initialReference?: string }) {
  const [tab, setTab] = useState<Tab>("application");
  const tabCls = (on: boolean) => `inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold transition ${on ? "border-primary bg-primary text-primary-foreground" : "border-border text-foreground hover:border-primary"}`;
  return <section id="track" aria-labelledby="track-title" className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 text-card-foreground sm:p-7">
    <p className="section-label">No sign-in needed</p>
    <h2 id="track-title" className="mt-3 text-2xl font-black uppercase leading-none sm:text-3xl">Track your <span className="text-primary">status.</span></h2>
    <p className="mt-3 text-sm leading-relaxed text-soft">Check where your application, form or service has reached.</p>
    <div role="tablist" aria-label="What do you want to track?" className="mt-5 flex flex-wrap gap-2">
      {tabs.map(t => <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tabCls(tab === t.key)} onClick={() => setTab(t.key)}><t.icon size={14} aria-hidden="true" />{t.label}</button>)}
    </div>
    <div className="mt-5" role="tabpanel">
      {tab === "application" && <ApplicationTracker initialReference={initialReference} />}
      {tab === "scholarship" && <Pointer text="Use your acknowledgement number (or Registration ID), date of birth, state and registered mobile number to reopen your scholarship form and see its status." action={<Button asChild><Link to="/education-support" hash="registration-form"><GraduationCap />Open my scholarship form</Link></Button>} />}
      {tab === "job" && <Pointer text="Check your job application with the Application ID and mobile number on the careers page, or sign in to the Candidate portal for interviews, tests and offers." action={<><Button asChild><Link to="/careers"><Search />Check on careers page</Link></Button><Button asChild variant="outline"><Link to="/candidate-portal">Candidate portal</Link></Button></>} />} 
      {tab === "service" && <Pointer text="Startups and businesses working with RILOYD follow their funding progress, documents and service requests in the Client portal. Manpower clients approve timesheets and see invoices there too." action={<Button asChild><Link to="/client-portal"><Building2 />Open the Client portal</Link></Button>} />}
    </div>
  </section>;
}

function Pointer({ text, action }: { text: string; action: React.ReactNode }) {
  return <div className="rounded-xl border border-border bg-surface p-5 text-sm text-soft"><p>{text}</p><div className="mt-4 flex flex-wrap gap-2">{action}</div></div>;
}

/** Reference number + the mobile number used on the form → progress bar. Works for Scholarship, Funding Programme, Prototype Funding and Young Innovators. */
function ApplicationTracker({ initialReference }: { initialReference: string }) {
  const track = useServerFn(trackApplication);
  const [reference, setReference] = useState(initialReference);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<TrackResult | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setResult(null);
    try { setResult(await track({ data: { reference, phone } })); }
    catch (x) { setError(x instanceof Error && x.message.length < 200 ? x.message : "We couldn't check right now. Please try again."); }
    finally { setBusy(false); }
  }
  return <div>
    <p className="text-sm text-soft">Scholarship, Funding Programme, Prototype Funding or Young Innovators: enter the reference number you got after submitting and the mobile number you used on the form.</p>
    <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="grid gap-2"><Label htmlFor="track-ref">Reference number</Label><Input id="track-ref" value={reference} onChange={e => setReference(e.target.value)} placeholder="e.g. RIL-261118-05-00012" required maxLength={40} autoComplete="off" /></div>
      <div className="grid gap-2"><Label htmlFor="track-phone">Mobile number</Label><Input id="track-phone" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="10-digit mobile" required maxLength={20} /></div>
      <div className="sm:col-span-2"><Button type="submit" disabled={busy} className="h-11 rounded-full px-6 font-bold">{busy ? <LoaderCircle className="animate-spin" /> : <Search />}{busy ? "Checking…" : "Check status"}</Button></div>
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
    </form>
    {result && <div aria-live="polite" className="mt-6 border-t border-border pt-5">
      <TrackResultView result={result} />
      <p className="mt-5 text-sm text-muted-foreground">See your payment and download your receipt in <Link to="/my-application" search={{ reference: result.reference }} className="font-semibold text-primary hover:underline">your applicant portal</Link>. Still have a question? <a href="#support-ticket" className="font-semibold text-primary hover:underline">Raise a support ticket</a> below.</p>
    </div>}
  </div>;
}

/** Progress, jury rounds and investor activity for one application (Help page tracker and applicant portal). */
export function TrackResultView({ result }: { result: TrackResult }) {
  const doneCount = result.steps.filter(s => s.state === "done").length;
  return <>

      <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">{result.programme}</p>
      <h3 className="mt-2 text-xl font-black">{result.firstName ? `Hello ${result.firstName}, ` : ""}here is your progress</h3>
      <p className="mt-1 text-xs text-muted-foreground">Reference {result.reference} · submitted {day(result.submittedOn)}</p>
      <div className="mt-5" role="progressbar" aria-valuemin={0} aria-valuemax={result.steps.length} aria-valuenow={doneCount} aria-label="Application progress">
        <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(doneCount / result.steps.length) * 100}%` }} /></div>
      </div>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2">
        {result.steps.map((s, i) => <li key={s.label} className={`rounded-lg border p-3 ${s.state === "current" ? "border-primary bg-primary/10" : s.state === "stopped" ? "border-destructive/50 bg-destructive/5" : "border-border"}`}>
          <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-black ${s.state === "done" ? "bg-primary text-primary-foreground" : s.state === "stopped" ? "bg-destructive text-destructive-foreground" : s.state === "current" ? "border-2 border-primary text-primary" : "border border-border text-muted-foreground"}`}>
            {s.state === "done" ? <Check size={14} /> : s.state === "stopped" ? <X size={14} /> : s.state === "current" ? <CircleDot size={14} /> : i + 1}
          </span>
          <p className="mt-2 text-sm font-bold">{s.label}</p>
          {s.note && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{s.note}</p>}
        </li>)}
      </ol>
      {result.jury.length > 0 && <div className="mt-5 rounded-lg border border-border p-4">
        <h4 className="text-xs font-bold uppercase tracking-wider">Jury rounds</h4>
        <ul className="mt-2 grid gap-2">{result.jury.map(j => <li key={j.round} className="text-sm"><b>{j.round}:</b> {j.result === "pass" ? "Passed" : j.result === "fail" ? "Not passed" : "Pending"}{j.feedback.length > 0 && <ul className="mt-1 list-disc pl-5 text-muted-foreground">{j.feedback.map((f, i) => <li key={i}>{f}</li>)}</ul>}</li>)}</ul>
      </div>}
      {(result.investors?.length ?? 0) > 0 && <div className="mt-5 rounded-lg border border-border p-4">
        <h4 className="text-xs font-bold uppercase tracking-wider">Investor activity</h4>
        <ul className="mt-2 grid gap-2 text-sm">{result.investors!.map((i, n) => <li key={n}><b>{i.investor}</b>{i.ndaSignedAt ? ` signed the NDA on ${day(i.ndaSignedAt)}` : " was invited"}{i.deckOpenedAt ? ` · viewed your pitch deck on ${day(i.deckOpenedAt)}` : " · has not opened your deck yet"}{i.videoOpenedAt ? ` · watched your pitch video on ${day(i.videoOpenedAt)}` : ""}.</li>)}</ul>
      </div>}
  </>;
}
