import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { applicantScholarshipLetter } from "@/lib/exam/scholarship.functions";
import type { LetterRecord } from "@/lib/letter-gard/rules";
export function ApplicantScholarshipLetter({ token }: { token: string }) {
  const load = useServerFn(applicantScholarshipLetter);
  const [data, setData] = useState<Awaited<ReturnType<typeof load>> | null>(null);
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { void load({ data: { token } }).then(setData).catch(() => setError("Letter status could not load.")); }, [token, load]);
  async function download() {
    if (!data?.letter) return;
    setBusy(true); setError("");
    try { const letter = JSON.parse(data.letter) as LetterRecord; const { savedLetterPdf, downloadLetterBlob } = await import("@/lib/letter-gard/pdf-browser"); downloadLetterBlob(await savedLetterPdf(letter), letter.letter_number ?? "Congratulations"); }
    catch { setError("Letter PDF could not be prepared."); } finally { setBusy(false); }
  }
  if (!data || data.status === "none") return error ? <p className="text-sm text-destructive">{error}</p> : null;
  return <div className="space-y-2 border-t border-border pt-4"><h3 className="font-bold">Congratulations Letter</h3>{data.letter ? <Button disabled={busy} onClick={() => void download()}>{busy ? "Preparing…" : "Download Congratulations Letter (PDF)"}</Button> : <p className="text-sm text-muted-foreground">Your qualifying final result is awaiting Admin scholarship approval.</p>}{error && <p className="text-sm text-destructive">{error}</p>}</div>;
}