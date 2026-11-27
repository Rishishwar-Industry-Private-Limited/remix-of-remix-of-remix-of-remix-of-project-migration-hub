import type { LetterRecord } from "./rules";
import { savedLetterDocument } from "./document";
import { letterRpc } from "./api";
import { supabase } from "@/integrations/supabase/client";
import { paintDocumentPage, prepareDocumentPage } from "@/lib/documents/letterhead";

export type LetterPdfOptions = { letterhead?: boolean };
// DOM conversion is browser-only and reconstructs trusted templates; stored HTML is never rendered.
export async function letterPdf(documentHtml: string, options: LetterPdfOptions = {}): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const frame = document.createElement("iframe");
  frame.title = "PDF rendering";
  frame.style.cssText = "position:fixed;left:0;top:0;width:794px;height:1123px;border:0;background:white;z-index:-1000";
  frame.setAttribute("sandbox", "allow-same-origin");
  const loaded = new Promise<void>((resolve) => { frame.onload = () => resolve(); });
  frame.srcdoc = documentHtml;
  document.body.append(frame);
  try {
    await loaded;
    const doc = frame.contentDocument;
    if (!doc) throw new Error("Letter could not be rendered");
    await doc.fonts.ready;
    const source = doc.querySelector<HTMLElement>(".content") ?? doc.body;
    source.style.padding = "0";
    source.style.width = "794px";
    const withLetterhead = options.letterhead ?? doc.body.dataset["letterhead"] !== "false";
    const watermark = doc.body.dataset["watermark"] || null;
    const contact = { name: doc.body.dataset["contactName"] ?? "", designation: doc.body.dataset["contactDesignation"] ?? "", email: doc.body.dataset["contactEmail"] ?? "", phone: doc.body.dataset["contactPhone"] ?? "" };
    const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
    const art = await prepareDocumentPage(pdf, { letterhead: withLetterhead, watermark, contact });
    const width = withLetterhead ? 174 : 186;
    const left = withLetterhead ? 18 : 12;
    const top = withLetterhead ? 47 : 12;
    const pageHeight = withLetterhead ? 213 : 273;
    const pagePixels = Math.floor(pageHeight * 794 / width);
    const cuts = Array.from(source.querySelectorAll("p,h1,h2,h3,tr,li,.issue,.signature")).map((el) => Math.round(el.getBoundingClientRect().bottom - source.getBoundingClientRect().top)).filter((y) => y > 0).sort((a,b) => a-b);
    let start = 0, index = 0;
    while (start < source.scrollHeight) {
      if (index > 0) { pdf.addPage(); paintDocumentPage(pdf, art, { letterhead: withLetterhead, watermark, contact }); }
      const limit = Math.min(start + pagePixels, source.scrollHeight);
      const safe = cuts.filter((y) => y > start + pagePixels * .45 && y <= limit);
      const end = limit === source.scrollHeight ? limit : safe.at(-1) ?? limit;
      const canvas = await html2canvas(source, { scale: 2, useCORS: true, backgroundColor: null, logging: false, windowWidth: 794, windowHeight: 1123, scrollX: 0, scrollY: 0, x: 0, y: start, width: 794, height: end-start, onclone: (clone) => {
        clone.querySelectorAll(".letterhead-art,.letterhead-contact,.unverified-watermark").forEach((el) => el.remove());
        const content = clone.querySelector<HTMLElement>(".content");
        if (content) { content.style.padding = "0"; content.style.position = "static"; }
      } });
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", left, top, width, (end-start)*width/794, undefined, "FAST");
      start = end; index++;
    }
    return pdf.output("blob");
  } finally { frame.remove(); }
}

export function downloadLetterBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = name.replace(/[^\w.-]/g, "_") + ".pdf";
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function savedLetterPdf(l: LetterRecord, options: LetterPdfOptions = {}) { return letterPdf(await savedLetterDocument(l, options), options); }
export async function archiveLetterPdf(l: LetterRecord, blob: Blob) {
  const path = `${l.id}/${l.status}-v${l.revision ?? 1}-${crypto.randomUUID()}.pdf`;
  const { error } = await supabase.storage.from("letter-gard-files").upload(path, blob, { contentType: "application/pdf" });
  if (error) throw new Error("PDF downloaded; its private Drive copy is pending setup.");
  await letterRpc("letter_gard_attach", { _id: l.id, _path: path, _name: (l.letter_number ?? l.title).replace(/[^\w.-]/g, "_") + ".pdf", _type: "application/pdf", _size: blob.size, _kind: "generated_pdf" });
  return path;
}
