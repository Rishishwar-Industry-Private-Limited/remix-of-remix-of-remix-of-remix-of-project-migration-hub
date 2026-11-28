import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Camera, FileSpreadsheet, LoaderCircle, Plus, Trash2, Upload, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { paperBlueprint, parseBulkQuestions, type QuestionTopic } from "@/lib/exam/rules";
import {
  adminBulkInsertQuestions, adminDeleteExamQuestion, adminGetProctoringProofUrl,
  adminListExamAttempts, adminListExamQuestions,
} from "@/lib/exam/admin-exam.functions";

import { ScholarshipLetters } from "./scholarship-letters";

const SAMPLE_CSV = `topic,subject,question_en,question_hi,opt1,opt2,opt3,opt4,correct_option,source,rationale
gk,General Knowledge,"Which planet is known as the Red Planet?","किस ग्रह को लाल ग्रह कहा जाता है?","Venus","Mars","Jupiter","Saturn",1,"NCERT","Mars appears red due to iron oxide."
indian-history,History,"Who wrote Arthashastra?","अर्थशास्त्र किसने लिखा?","Kalidasa","Chanakya","Banabhatta","Aryabhata",1,"NCERT","Chanakya (Kautilya) authored Arthashastra."`;

export function ExamAdmin() {
  const listQFn = useServerFn(adminListExamQuestions);
  const bulkInsertFn = useServerFn(adminBulkInsertQuestions);
  const deleteQFn = useServerFn(adminDeleteExamQuestion);
  const listAttemptsFn = useServerFn(adminListExamAttempts);
  const proofUrlFn = useServerFn(adminGetProctoringProofUrl);

  const [tab, setTab] = useState<"questions" | "bulk" | "attempts" | "letters">("questions");
  const [loading, setLoading] = useState(true);
  const [questions, setQuestions] = useState<Awaited<ReturnType<typeof listQFn>>["rows"]>([]);
  const [blueprintCounts, setBlueprintCounts] = useState<Awaited<ReturnType<typeof listQFn>>["blueprintCounts"]>([]);
  const [attempts, setAttempts] = useState<Awaited<ReturnType<typeof listAttemptsFn>>["rows"]>([]);

  const [category, setCategory] = useState<"school" | "ug" | "pg" | "diploma" | "competitive">("school");
  const [level, setLevel] = useState("4");
  const [topic, setTopic] = useState<QuestionTopic>("syllabus");
  const [subject, setSubject] = useState("Mathematics");
  const [qEn, setQEn] = useState("");
  const [qHi, setQHi] = useState("");
  const [opts, setOpts] = useState<[string, string, string, string]>(["", "", "", ""]);
  const [correctOpt, setCorrectOpt] = useState(0);
  const [source, setSource] = useState("");
  const [rationale, setRationale] = useState("");
  const [saving, setSaving] = useState(false);

  const [bulkText, setBulkText] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [proofPreview, setProofPreview] = useState<{ url: string; kind: string; note: string } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [qRes, aRes] = await Promise.all([listQFn(), listAttemptsFn()]);
      setQuestions(qRes.rows);
      setBlueprintCounts(qRes.blueprintCounts);
      setAttempts(aRes.rows);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load exam data");
    } finally {
      setLoading(false);
    }
  }, [listAttemptsFn, listQFn]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function addSingle(e: FormEvent) {
    e.preventDefault();
    if (!qEn.trim() || opts.some((o) => !o.trim())) { toast.error("Fill question and all 4 options"); return; }
    setSaving(true);
    try {
      await bulkInsertFn({
        data: {
          items: [{
            category, level, topic, subject: subject.trim() || "General", question_en: qEn.trim(), question_hi: qHi.trim() || qEn.trim(),
            options_en: [opts[0].trim(), opts[1].trim(), opts[2].trim(), opts[3].trim()],
            options_hi: [opts[0].trim(), opts[1].trim(), opts[2].trim(), opts[3].trim()],
            correct_option: correctOpt, source: source.trim(), rationale: rationale.trim(),
          }],
        },
      });
      toast.success("Question added to exam bank");
      setQEn(""); setQHi(""); setOpts(["", "", "", ""]); setSource(""); setRationale("");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save question");
    } finally {
      setSaving(false);
    }
  }

  async function importBulk() {
    const parsed = parseBulkQuestions(bulkText);
    if (parsed.errors.length) { toast.error(parsed.errors.slice(0, 3).join(" ")); return; }
    if (!parsed.items.length) { toast.error("No valid questions found"); return; }
    setBulkBusy(true);
    try {
      const res = await bulkInsertFn({ data: { items: parsed.items.map(item => ({ ...item, category, level })) } });
      toast.success(`Imported ${res.inserted} questions into exam bank`);
      setBulkText("");
      setTab("questions");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk import failed");
    } finally {
      setBulkBusy(false);
    }
  }

  async function openProof(path: string, kind: string, note: string) {
    try {
      const res = await proofUrlFn({ data: { path } });
      setProofPreview({ url: res.url, kind, note });
    } catch {
      toast.error("Could not load proctoring proof");
    }
  }

  const bulkPreview = bulkText.trim() ? parseBulkQuestions(bulkText) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black uppercase">Exam Management</h2>
          <p className="text-xs text-muted-foreground">50-question paper blueprint · Single & Bulk question bank · Candidate attempts & proctoring proof</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={tab === "letters" ? "default" : "outline"} onClick={() => setTab("letters")}>Scholarship Letters</Button>
          <Button size="sm" variant={tab === "questions" ? "default" : "outline"} onClick={() => setTab("questions")}>Question Bank ({questions.length})</Button>
          <Button size="sm" variant={tab === "bulk" ? "default" : "outline"} onClick={() => setTab("bulk")}><Upload className="size-4" /> Bulk Add Questions</Button>
          <Button size="sm" variant={tab === "attempts" ? "default" : "outline"} onClick={() => setTab("attempts")}>Attempts & Proof ({attempts.length})</Button>
        </div>
      </div>

      {tab === "letters" && <ScholarshipLetters />}
      {(tab === "questions" || tab === "bulk") && <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="bank-category">Exam Category</Label><select id="bank-category" value={category} onChange={e => setCategory(e.target.value as typeof category)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{["school", "ug", "pg", "diploma", "competitive"].map(c => <option key={c} value={c}>{c}</option>)}</select></div><div><Label htmlFor="bank-level">Registered class / course</Label><Input id="bank-level" value={level} onChange={e => setLevel(e.target.value)} /></div></div>}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {paperBlueprint.map((bp) => {
          const row = blueprintCounts.find((b) => b.topic === bp.topic);
          return (
            <div key={bp.topic} className="rounded-xl border border-border bg-card p-3 text-xs">
              <p className="font-bold">{bp.english}</p>
              <p className="text-muted-foreground">{bp.topic}</p>
              <p className="mt-1.5 font-black text-primary">Bank: {row?.approved ?? 0} · Paper needs: {bp.count}</p>
            </div>
          );
        })}
      </div>

      {loading && <p className="inline-flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" /> Loading…</p>}

      {tab === "questions" && (
        <div className="space-y-6">
          <form onSubmit={addSingle} className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
            <p className="text-sm font-bold sm:col-span-2">Add Single Question</p>
            <div>
              <Label>Blueprint Topic</Label>
              <select value={topic} onChange={(e) => setTopic(e.target.value as QuestionTopic)} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                {paperBlueprint.map((b) => <option key={b.topic} value={b.topic}>{b.english} ({b.topic})</option>)}
              </select>
            </div>
            <div><Label>Subject</Label><Input value={subject} onChange={(e) => setSubject(e.target.value)} className="mt-1" /></div>
            <div><Label>Question (English)</Label><Textarea value={qEn} onChange={(e) => setQEn(e.target.value)} rows={2} className="mt-1" required /></div>
            <div><Label>Question (Hindi)</Label><Textarea value={qHi} onChange={(e) => setQHi(e.target.value)} rows={2} className="mt-1" /></div>
            {[0, 1, 2, 3].map((i) => (
              <div key={i}>
                <Label>Option {String.fromCharCode(65 + i)}</Label>
                <Input value={opts[i]} onChange={(e) => setOpts((prev) => { const c = [...prev] as [string, string, string, string]; c[i] = e.target.value; return c; })} className="mt-1" required />
              </div>
            ))}
            <div>
              <Label>Correct Option</Label>
              <select value={correctOpt} onChange={(e) => setCorrectOpt(Number(e.target.value))} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value={0}>Option A (0)</option><option value={1}>Option B (1)</option><option value={2}>Option C (2)</option><option value={3}>Option D (3)</option>
              </select>
            </div>
            <div><Label>Source / Reference</Label><Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. NCERT Class 10" className="mt-1" /></div>
            <div className="sm:col-span-2"><Button type="submit" disabled={saving}><Plus className="size-4" /> {saving ? "Saving…" : "Add Question"}</Button></div>
          </form>

          <div className="rounded-2xl border border-border bg-card">
            <Table>
              <TableHeader><TableRow><TableHead>Category</TableHead><TableHead>Topic</TableHead><TableHead>Subject</TableHead><TableHead>Question</TableHead><TableHead>Ans</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {questions.map((q) => (
                  <TableRow key={q.id}>
                    <TableCell>{q.category} · {q.level}</TableCell>
                    <TableCell className="font-mono text-xs">{q.topic}</TableCell>
                    <TableCell>{q.subject}</TableCell>
                    <TableCell className="max-w-md truncate">{q.question_en}</TableCell>
                    <TableCell className="font-bold">{String.fromCharCode(65 + q.correct_option)}</TableCell>
                    <TableCell><Button size="icon" variant="ghost" onClick={() => void deleteQFn({ data: { id: q.id } }).then(refresh)}><Trash2 className="size-4 text-destructive" /></Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {tab === "bulk" && (
        <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold">Bulk Add Questions (CSV / TSV / JSON)</h3>
              <p className="text-xs text-muted-foreground">Topics allowed: {paperBlueprint.map((b) => b.topic).join(", ")}</p>
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setBulkText(SAMPLE_CSV)}><FileSpreadsheet className="size-4" /> Load Sample CSV</Button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-xs font-semibold hover:bg-accent">
                <Upload className="size-3.5" /> Upload CSV/JSON
                <input type="file" accept=".csv,.tsv,.json,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(setBulkText); }} />
              </label>
            </div>
          </div>
          <Textarea value={bulkText} onChange={(e) => setBulkText(e.target.value)} rows={10} placeholder="Paste CSV (with header) or JSON array of questions here..." className="font-mono text-xs" />
          {bulkPreview && (
            <div className="rounded-xl border border-border bg-surface p-3 text-xs">
              <p className="font-bold">Ready to import: {bulkPreview.items.length} questions · Errors: {bulkPreview.errors.length}</p>
              {bulkPreview.errors.slice(0, 5).map((err, i) => <p key={i} className="text-destructive">{err}</p>)}
            </div>
          )}
          <Button disabled={bulkBusy || !bulkPreview?.items.length || Boolean(bulkPreview?.errors.length)} onClick={() => void importBulk()}>
            {bulkBusy ? "Importing…" : `Import ${bulkPreview?.items.length ?? 0} Questions`}
          </Button>
        </div>
      )}

      {tab === "attempts" && (
        <div className="rounded-2xl border border-border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Reference</TableHead><TableHead>Exam</TableHead><TableHead>Score</TableHead><TableHead>Status</TableHead><TableHead>Proctoring Proof</TableHead></TableRow></TableHeader>
            <TableBody>
              {attempts.map((a) => {
                const evs = Array.isArray(a.proctoring_evidence) ? (a.proctoring_evidence as { kind: string; path?: string; note: string; mime?: string }[]) : [];
                return (
                  <TableRow key={a.id}>
                    <TableCell className="font-mono text-xs">{a.registration_reference ?? a.candidate_id.slice(0, 8)}</TableCell>
                    <TableCell className="uppercase">{a.exam_mode}</TableCell>
                    <TableCell className="font-bold">{a.score} ({a.correct_answers}✓ / {a.wrong_answers}✗)</TableCell>
                    <TableCell className="text-xs">{a.auto_submitted ? <span className="font-semibold text-destructive">Auto: {a.submission_reason}</span> : "Submitted"}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {evs.filter((e) => e.path).map((e, i) => (
                          <Button key={i} size="sm" variant="outline" className="h-7 text-xs" onClick={() => void openProof(e.path ?? "", e.mime?.startsWith("audio/") ? "sound" : "photo", e.note)}>
                            {e.kind === "sound" ? <Volume2 className="size-3" /> : <Camera className="size-3" />} {e.kind}
                          </Button>
                        ))}
                        {!evs.some((e) => e.path) && <span className="text-xs text-muted-foreground">None</span>}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {proofPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={() => setProofPreview(null)}>
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-border bg-card p-5" onClick={(e) => e.stopPropagation()}>
            <p className="text-sm font-bold">{proofPreview.note}</p>
            {proofPreview.kind === "sound" ? (
              <audio controls src={proofPreview.url} className="w-full" />
            ) : (
              <img src={proofPreview.url} alt={proofPreview.note} className="w-full rounded-xl border border-border" />
            )}
            <Button type="button" className="w-full" onClick={() => setProofPreview(null)}>Close</Button>
          </div>
        </div>
      )}
    </div>
  );
}