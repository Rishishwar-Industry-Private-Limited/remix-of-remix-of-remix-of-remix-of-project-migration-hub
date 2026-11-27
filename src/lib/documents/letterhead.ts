import type { jsPDF } from "jspdf";
import letterheadAsset from "@/assets/riloyd-letterhead-clean.png.asset.json";

export type DocumentContact = {
  name: string;
  designation: string;
  email: string;
  phone: string;
};

export const DEFAULT_DOCUMENT_CONTACT: DocumentContact = {
  name: "Riloyd Business Research & Development Services",
  designation: "Issuing authority",
  email: "info@navvkhushbharat.org",
  phone: "8292548903",
};

export const normaliseContact = (contact?: Partial<DocumentContact> | null): DocumentContact => ({
  name: contact?.name?.trim() || DEFAULT_DOCUMENT_CONTACT.name,
  designation: contact?.designation?.trim() || DEFAULT_DOCUMENT_CONTACT.designation,
  email: contact?.email?.trim() || DEFAULT_DOCUMENT_CONTACT.email,
  phone: contact?.phone?.trim() || DEFAULT_DOCUMENT_CONTACT.phone,
});

let artPromise: Promise<string> | null = null;
export function loadLetterheadArt(): Promise<string> {
  artPromise ??= fetch(letterheadAsset.url)
    .then((response) => {
      if (!response.ok) throw new Error("Letterhead artwork could not be loaded");
      return response.blob();
    })
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Letterhead artwork could not be read"));
          reader.readAsDataURL(blob);
        }),
    )
    .catch((error) => {
      artPromise = null;
      throw error;
    });
  return artPromise;
}

export type DocumentPageOptions = {
  letterhead?: boolean;
  watermark?: string | null;
  contact?: Partial<DocumentContact> | null;
};

/** Paint before page content: the artwork is opaque and must stay behind text. */
export function paintDocumentPage(doc: jsPDF, art: string | null, options: DocumentPageOptions = {}) {
  const withLetterhead = options.letterhead !== false;
  if (withLetterhead && art) doc.addImage(art, "PNG", 0, 0, 210, 297, undefined, "FAST");
  if (options.watermark) {
    doc.setTextColor(225, 185, 185);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(46);
    doc.text(options.watermark, 105, 158, { align: "center", angle: 32 });
  }
  if (withLetterhead) {
    const contact = normaliseContact(options.contact);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(238);
    doc.text(`${contact.phone}  |  ${contact.email}`, 7, 290);
  }
}

export async function prepareDocumentPage(doc: jsPDF, options: DocumentPageOptions = {}) {
  const art = options.letterhead === false ? null : await loadLetterheadArt();
  paintDocumentPage(doc, art, options);
  return art;
}
