import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { canRetryCopy } from "@/lib/files/drive-status";
import { DriveCopyBadge } from "./drive-copy-badge";

type Row = { id: string; section: string; file_name: string; size_bytes: number; uploaded_at: string; status: string; attempts: number; last_error: string };
const KEY = ["drive-copy-review"];

/** Admin: failed and too-large Drive copies; failed ones go back in the queue (the file is still stored, so nobody uploads again). */
export function DriveCopyReview() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const q = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("uploaded_files").select("id, section, file_name, size_bytes, uploaded_at, status, attempts, last_error").in("status", ["failed", "too_large"]).order("uploaded_at", { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const counts = useQuery({
    queryKey: [...KEY, "counts"],
    queryFn: async () => {
      const out: Record<string, number> = {};
      for (const s of ["waiting", "copied", "failed", "too_large"]) {
        const { count } = await supabase.from("uploaded_files").select("id", { count: "exact", head: true }).eq("status", s);
        out[s] = count ?? 0;
      }
      return out;
    },
  });
  const retry = async (ids: string[]) => {
    if (!ids.length) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("uploaded_files_retry", { _ids: ids });
    setBusy(false);
    if (error) { toast.error(`Retry failed: ${error.message}`); return; }
    toast.success(`${data ?? 0} file(s) queued again. They copy on the next run (or press "Copy now").`);
    setPicked(new Set());
    await qc.invalidateQueries({ queryKey: KEY });
  };
  const rows = q.data ?? [];
  const failed = rows.filter(r => canRetryCopy(r.status));
  return <div className="mt-6 rounded-md border border-border p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold">Failed Drive copies</h3>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={busy || !picked.size} onClick={() => void retry([...picked])}><RotateCcw className="size-4" />Retry selected</Button>
        <Button size="sm" disabled={busy || !failed.length} onClick={() => void retry(failed.map(r => r.id))}><RotateCcw className="size-4" />Retry all failed ({failed.length})</Button>
      </div>
    </div>
    {counts.data && <p className="mt-2 text-sm text-muted-foreground">Waiting: {counts.data["waiting"]} · Copied: {counts.data["copied"]} · Failed: {counts.data["failed"]} · Too large: {counts.data["too_large"]}</p>}
    <p className="mt-1 text-xs text-muted-foreground">Retry uses the file already saved in the app. Files over 45 MB can't be copied and stay only in the app.</p>
    {q.isError ? <p className="mt-3 text-sm text-destructive">Could not load the list.</p> : q.isPending ? <p className="mt-3 text-sm">Loading…</p> : !rows.length ? <p className="mt-3 text-sm">No failed copies. 🎉</p> :
      <div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="p-2"></th><th className="p-2">File</th><th className="p-2">Section</th><th className="p-2">Status</th><th className="p-2">Problem</th><th className="p-2"></th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.id} className="border-t border-border align-top">
          <td className="p-2">{canRetryCopy(r.status) && <input type="checkbox" aria-label={`Select ${r.file_name}`} checked={picked.has(r.id)} onChange={e => { const n = new Set(picked); if (e.target.checked) n.add(r.id); else n.delete(r.id); setPicked(n); }} />}</td>
          <td className="p-2 break-all">{r.file_name}<span className="block text-xs text-muted-foreground">{(r.size_bytes / 1048576).toFixed(1)} MB · {new Date(r.uploaded_at).toLocaleString()}</span></td>
          <td className="p-2">{r.section}</td>
          <td className="p-2"><DriveCopyBadge status={r.status} /><span className="block text-xs text-muted-foreground">{r.attempts} attempt(s)</span></td>
          <td className="p-2 max-w-xs break-words text-xs">{r.last_error || "—"}</td>
          <td className="p-2">{canRetryCopy(r.status) && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void retry([r.id])}>Retry</Button>}</td>
        </tr>)}</tbody></table></div>}
  </div>;
}
