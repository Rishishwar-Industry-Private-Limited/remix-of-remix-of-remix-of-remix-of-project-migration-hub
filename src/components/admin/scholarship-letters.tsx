import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { listScholarshipLetters, saveScholarshipLetter } from "@/lib/exam/scholarship.functions";

export function ScholarshipLetters() {
  const list = useServerFn(listScholarshipLetters); const save = useServerFn(saveScholarshipLetter);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof list>>>([]);
  const [selected, setSelected] = useState<(typeof rows)[number] | null>(null);
  const [title, setTitle] = useState(""); const [content, setContent] = useState(""); const [terms, setTerms] = useState(""); const [busy, setBusy] = useState(false);
  const refresh = async () => { try { setRows(await list()); } catch (e) { toast.error(e instanceof Error ? e.message : "Letters could not load"); } };
  useEffect(() => { void refresh(); }, [list]);
  async function submit(approve: boolean) {
    if (!selected) return;
    setBusy(true);
    try { await save({ data: { id: selected.id, title, content, terms, approve } }); toast.success(approve ? "Letter approved and numbered" : "Letter saved for approval"); setSelected(null); await refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save letter"); } finally { setBusy(false); }
  }
  return <section className="space-y-4">
    <h3 className="text-lg font-bold">Scholarship Congratulations Letters</h3>
    {rows.length === 0 && <p className="text-sm text-muted-foreground">No qualifying final results awaiting letters.</p>}
    {rows.map(row => { const d = row.applicant_details as Record<string, unknown>; const letter = row.letter_gard_letters;
      return <article key={row.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-border py-4">
        <div className="space-y-1 text-sm"><p className="font-bold">{String(d["name"])} · {String(d["percentage"])}%</p><p>Reference: {String(d["reference"])} · {String(d["institution"])}</p><p>Applied for: {String(d["appliedFor"])} · {String(d["category"])} · {String(d["class"] ?? d["course"] ?? "")}</p><p>{String(d["mobile"])} · {String(d["email"])}</p><p>{letter?.letter_number ?? "Not numbered — Admin approval required"}</p></div>
        <Button variant="outline" disabled={letter?.status === "approved" || letter?.status === "revoked"} onClick={() => { setSelected(row); setTitle(row.title); setContent(row.content); setTerms(row.scholarship_terms); }}>{letter?.status === "approved" ? "Issued" : "Edit & Approve"}</Button>
      </article>;
    })}
    {selected && <div role="dialog" aria-label="Scholarship letter approval" className="fixed inset-0 z-50 grid place-items-center bg-foreground/75 p-4"><div className="max-h-[90dvh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-lg border border-border bg-card p-6 text-card-foreground">
      <h3 className="text-lg font-bold">Edit Scholarship Letter</h3>
      <Label htmlFor="sch-title">Letter subject</Label><Input id="sch-title" value={title} onChange={e => setTitle(e.target.value)} />
      <Label htmlFor="sch-content">Letter content</Label><Textarea id="sch-content" rows={8} value={content} onChange={e => setContent(e.target.value)} />
      <Label htmlFor="sch-terms">Scholarship amount & terms (Admin)</Label><Textarea id="sch-terms" rows={3} value={terms} onChange={e => setTerms(e.target.value)} />
      <div className="flex flex-wrap gap-2"><Button disabled={busy} variant="outline" onClick={() => void submit(false)}>Save Draft</Button><Button disabled={busy || !terms.trim()} onClick={() => void submit(true)}>Approve & Issue Number</Button><Button variant="ghost" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button></div>
    </div></div>}
  </section>;
}