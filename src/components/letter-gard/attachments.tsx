import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Paperclip, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { letterRpc } from "@/lib/letter-gard/api";
import type { LetterRecord } from "@/lib/letter-gard/rules";
import { DriveCopyBadge, useDriveCopyStatus } from '@/components/files/drive-copy-badge';
type FileRow = {
  id: string;
  path: string;
  file_name: string;
  kind: string;
  size_bytes: number;
  artifact_state: string;
};
export function LetterAttachments({ letter }: { letter: LetterRecord }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploadResult, setUploadResult] = useState<{ ok: boolean; text: string } | null>(null);
  const q = useQuery({
    queryKey: ["letter-files", letter.id],
    queryFn: () => letterRpc<FileRow[]>("letter_gard_files_for", { _id: letter.id }),
    retry: false,
  });
  const statuses = useDriveCopyStatus('letter-gard-files', (q.data ?? []).map(f => f.path));
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 font-semibold">
        <Paperclip className="size-4" />
        Files & PDF archive
      </h3>
      {q.isError ? (
        <p className="text-xs text-muted-foreground">Private file archive setup is pending.</p>
      ) : (
        q.data?.map((f) => (
          <div
            key={f.id}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2"
          >
            <div className="min-w-0 break-words text-sm">
              {f.file_name}
              <span className="ml-2 text-xs text-muted-foreground">
                {f.kind === "generated_pdf" ? f.artifact_state : "Attachment"} ·{" "}
                {(f.size_bytes / 1024).toFixed(0)} KB
              </span>
              <span className="ml-2"><DriveCopyBadge status={statuses?.get(f.path)?.status} error={statuses?.get(f.path)?.last_error} link={statuses?.get(f.path)?.drive_link} /></span>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const win = window.open("about:blank", "_blank");
                try {
                  const { data, error } = await supabase.storage
                    .from("letter-gard-files")
                    .createSignedUrl(f.path, 120, { download: f.file_name });
                  if (error || !data) throw error;
                  if (win) {
                    win.opener = null;
                    win.location.href = data.signedUrl;
                  }
                } catch {
                  win?.close();
                  toast.error("File could not be opened.");
                }
              }}
            >
              <Download className="size-4" />
              Download
            </Button>
          </div>
        ))
      )}
      {!["approved", "revoked"].includes(letter.status) && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!file) return;
            if (file.size > 45 * 1024 * 1024) {
              toast.error("Choose a file up to 45 MB.");
              return;
            }
            setBusy(true);
            setUploadResult(null);
            try {
              const path = `${letter.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_").slice(-100)}`;
              const { error } = await supabase.storage.from("letter-gard-files").upload(path, file);
              if (error) throw error;
              await letterRpc("letter_gard_attach", {
                _id: letter.id,
                _path: path,
                _name: file.name,
                _type: file.type || "application/octet-stream",
                _size: file.size,
                _kind: "attachment",
              });
              await qc.invalidateQueries({ queryKey: ["letter-files", letter.id] });
              setFile(null);
              const text = `${file.name}: uploaded successfully. Waiting for Google Drive copy.`;
              setUploadResult({ ok: true, text });
              toast.success(text);
              void qc.invalidateQueries({ queryKey: ['drive-copy-status'] });
            } catch (error) {
              const reason = error instanceof Error ? error.message : (error as { message?: string })?.message || 'Please check storage access and try again.';
              const text = `${file.name}: upload failed. ${reason}`;
              setUploadResult({ ok: false, text });
              toast.error(text);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Input
            aria-label="Letter attachment"
            type="file"
            accept="application/pdf,image/*,video/*,.doc,.docx,.xlsx,.txt"
            className="min-w-0 flex-1 basis-56"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <Button size="sm" variant="outline" disabled={busy || !file}>
            <Upload className="size-4" />
            {busy ? "Uploading…" : "Attach file"}
          </Button>
        </form>
      )}
      {uploadResult && <p role={uploadResult.ok ? 'status' : 'alert'} className={uploadResult.ok ? 'text-sm text-primary' : 'text-sm text-destructive'}>{uploadResult.text}</p>}
    </section>
  );
}
