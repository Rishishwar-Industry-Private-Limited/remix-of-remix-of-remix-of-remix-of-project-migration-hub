import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { summarizeInvestmentDocument } from "@/lib/files/ai-files.functions";
import type { DocSummary } from "@/lib/files/ai-files";

const sev: Record<string, string> = { high: "text-destructive", medium: "text-foreground", low: "text-muted-foreground" };

/** RM/Admin button: AI summary of key terms and risk flags for one uploaded investment document. Nothing is saved. */
export function InvestmentDocSummary({ documentId, name }: { documentId: string; name: string }) {
  const run = useServerFn(summarizeInvestmentDocument);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<DocSummary | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const go = async () => {
    setOpen(true); if (res) return;
    setBusy(true); setErr("");
    try { const r = await run({ data: { documentId } }); if ("error" in r) setErr(r.error); else setRes(r.result); }
    catch { setErr("Could not reach the AI helper. Please try again."); }
    finally { setBusy(false); }
  };
  return <>
    <Button size="sm" variant="outline" disabled={busy} onClick={() => (open ? setOpen(false) : void go())}><Sparkles className="size-3" />{busy ? "Reading…" : open ? "Hide AI summary" : "AI summary"}</Button>
    {open && !busy && (err || res) && <div className="mt-2 w-full max-w-xl rounded-md border border-border p-3 text-left text-sm whitespace-normal">
      {err ? <p role="alert" className="text-destructive">{err}</p> : res && <>
        <p className="text-xs text-muted-foreground">AI review of “{name}” — {res.documentType}. Check against the document before acting.</p>
        <p className="mt-2">{res.summary}</p>
        {res.keyTerms.length > 0 && <><p className="mt-3 font-semibold">Key terms</p><ul className="mt-1 space-y-1">{res.keyTerms.map((t, i) => <li key={i}><strong>{t.term}:</strong> {t.value}</li>)}</ul></>}
        <p className="mt-3 font-semibold">Possible risks</p>
        {res.risks.length ? <ul className="mt-1 space-y-1">{res.risks.map((r, i) => <li key={i} className={sev[r.severity]}><strong>[{r.severity.toUpperCase()}] {r.area}:</strong> {r.detail}</li>)}</ul> : <p className="text-muted-foreground">No risks spotted.</p>}
        {res.missingInfo.length > 0 && <><p className="mt-3 font-semibold">Ask the startup for</p><ul className="mt-1 list-disc pl-5">{res.missingInfo.map((m, i) => <li key={i}>{m}</li>)}</ul></>}
      </>}
    </div>}
  </>;
}
