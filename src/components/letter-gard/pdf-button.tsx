import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { archiveLetterPdf, downloadLetterBlob, savedLetterPdf } from "@/lib/letter-gard/pdf-browser";
import type { LetterRecord } from "@/lib/letter-gard/rules";
export function LetterPdfButton({ letter, layoutChoice = false }: { letter: LetterRecord; layoutChoice?: boolean }) {
  const [busy, setBusy] = useState(false),
    [blob, setBlob] = useState<Blob | null>(null);
  const plain = async () => { setBusy(true); try { downloadLetterBlob(await savedLetterPdf(letter, { letterhead: false }), `${letter.letter_number ?? letter.title}-plain`); } catch { toast.error("PDF could not be prepared"); } finally { setBusy(false); } };
  return (<>
    <Button
      variant="outline"
      size="sm"
      disabled={busy}
      onClick={async () => {
        if (blob) {
          downloadLetterBlob(blob, letter.letter_number ?? letter.title);
          return;
        }
        setBusy(true);
        try {
          const pdf = await savedLetterPdf(letter);
          setBlob(pdf);
          try {
            await archiveLetterPdf(letter, pdf);
          } catch {
            toast.info("PDF ready; Drive archive is pending setup.");
          }
        } catch {
          toast.error("PDF could not be prepared. Use Print / Save PDF.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Download className="size-4" />
      {busy ? "Preparing…" : blob ? "Download PDF" : "Prepare PDF"}
    </Button>
    {layoutChoice && <Button variant="outline" size="sm" disabled={busy} onClick={() => void plain()}><Download className="size-4" />PDF without letterhead</Button>}
  </>);
}
