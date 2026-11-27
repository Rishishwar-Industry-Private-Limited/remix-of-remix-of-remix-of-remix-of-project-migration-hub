import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Search, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { classifyLibraryFile } from "@/lib/files/ai-files.functions";
import { DriveCopyBadge, useDriveCopyStatus } from "./drive-copy-badge";

type Row = { id: string; owner_id: string; object_path: string; file_name: string; file_type: string; size_bytes: number; ai_category: string | null; ai_labels: string[]; ai_description: string | null; created_at: string };
const BUCKET = "staff-library";
const MAX = 50 * 1024 * 1024;

/** Staff file library: upload documents, images or videos; AI suggests a category and search labels. */
export function StaffLibrary({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const classify = useServerFn(classifyLibraryFile);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [labelling, setLabelling] = useState<string | null>(null);
  const [term, setTerm] = useState("");
  const [inputKey, setInputKey] = useState(0);
  const q = useQuery({
    queryKey: ["staff-library"],
    queryFn: async () => {
      const { data, error } = await supabase.from("staff_library_files").select("*").order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const rows = q.data ?? [];
  const status = useDriveCopyStatus(BUCKET, rows.map(r => r.object_path));
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter(r => [r.file_name, r.ai_category ?? "", r.ai_description ?? "", ...r.ai_labels].join(" ").toLowerCase().includes(t));
  }, [rows, term]);

  const label = async (id: string, quiet = false) => {
    setLabelling(id);
    try {
      const r = await classify({ data: { fileId: id } });
      if ("error" in r) toast.error(r.error); else if (!quiet) toast.success("Labels updated");
    } catch { toast.error("AI labels could not be added. Try “Suggest labels” again."); }
    finally { setLabelling(null); await qc.invalidateQueries({ queryKey: ["staff-library"] }); }
  };

  const upload = async () => {
    setBusy(true);
    for (const file of files) {
      if (file.size > MAX) { toast.error(`${file.name}: larger than 50 MB, not uploaded.`); continue; }
      const path = `${uid}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, "_").slice(-100)}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
      if (up.error) { toast.error(`${file.name}: upload failed — ${up.error.message}`); continue; }
      const { data, error } = await supabase.from("staff_library_files").insert({ owner_id: uid, object_path: path, file_name: file.name, file_type: file.type, size_bytes: file.size }).select("id").single();
      if (error || !data) { await supabase.storage.from(BUCKET).remove([path]); toast.error(`${file.name}: could not be saved — ${error?.message ?? "unknown error"}`); continue; }
      toast.success(`${file.name}: uploaded. ${file.size > 45 * 1024 * 1024 ? "Too large for Google Drive; kept in the app." : "Google Drive copy queued."}`);
      await qc.invalidateQueries({ queryKey: ["staff-library"] });
      await label(data.id, true);
    }
    setFiles([]); setInputKey(k => k + 1); setBusy(false);
  };

  const open = async (r: Row) => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(r.object_path, 120, { download: r.file_name });
    if (error || !data) toast.error("File could not be opened."); else window.open(data.signedUrl, "_blank", "noopener");
  };
  const remove = async (r: Row) => {
    if (!window.confirm(`Delete “${r.file_name}”? A copy already in Google Drive stays there.`)) return;
    await supabase.storage.from(BUCKET).remove([r.object_path]);
    const { error } = await supabase.from("staff_library_files").delete().eq("id", r.id);
    if (error) toast.error(error.message); else { toast.success("File deleted"); await qc.invalidateQueries({ queryKey: ["staff-library"] }); }
  };

  return <section className="dash-card min-w-0 space-y-4 p-4 sm:p-6">
    <div><h2 className="text-xl font-bold">File library</h2><p className="text-sm text-muted-foreground">Upload documents, images or videos (up to 50 MB each). AI suggests a category and search labels; files up to 45 MB are also copied to Google Drive.</p></div>
    <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); if (files.length) void upload(); }}>
      <Input key={inputKey} aria-label="Choose files" type="file" multiple accept="application/pdf,image/*,video/*,.doc,.docx,.xls,.xlsx,.pptx,.txt,.csv" className="min-w-0 flex-1 basis-64" onChange={e => setFiles(Array.from(e.target.files ?? []))} />
      <Button disabled={busy || !files.length}><Upload className="size-4" />{busy ? "Uploading…" : `Upload${files.length > 1 ? ` ${files.length} files` : ""}`}</Button>
    </form>
    <div className="relative max-w-sm"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Search name, category or label" value={term} onChange={e => setTerm(e.target.value)} /></div>
    {q.isError ? <p className="text-sm text-destructive">The file library could not be loaded.</p> : q.isPending ? <p className="text-sm">Loading…</p> : !shown.length ? <p className="text-sm text-muted-foreground">{rows.length ? "No files match." : "No files yet."}</p> :
      <ul className="divide-y divide-border">{shown.map(r => { const s = status?.get(r.object_path); return <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
        <div className="min-w-0 flex-1">
          <p className="break-all font-medium">{r.file_name}</p>
          <p className="text-xs text-muted-foreground">{r.ai_category ?? "Not labelled yet"} · {(r.size_bytes / 1048576).toFixed(1)} MB · {new Date(r.created_at).toLocaleDateString()}</p>
          {r.ai_description && <p className="mt-1 text-sm">{r.ai_description}</p>}
          <div className="mt-1 flex flex-wrap gap-1">{r.ai_labels.map(l => <button type="button" key={l} onClick={() => setTerm(l)} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">#{l}</button>)}</div>
          <div className="mt-2"><DriveCopyBadge status={r.size_bytes > 45 * 1024 * 1024 ? "too_large" : s?.status} error={s?.last_error} link={s?.drive_link} /></div>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" disabled={labelling === r.id} onClick={() => void label(r.id)}><Sparkles className="size-3" />{labelling === r.id ? "Labelling…" : "Suggest labels"}</Button>
          <Button size="sm" variant="outline" onClick={() => void open(r)}><Download className="size-3" />Open</Button>
          <Button size="sm" variant="ghost" aria-label={`Delete ${r.file_name}`} onClick={() => void remove(r)}><Trash2 className="size-3" /></Button>
        </div>
      </li>; })}</ul>}
  </section>;
}
