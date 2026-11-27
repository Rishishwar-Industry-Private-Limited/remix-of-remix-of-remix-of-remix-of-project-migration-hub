import { OFFER_TEMPLATES, fillOffer, offerValues, salaryTableHtml } from "@/lib/hr/offer-letter";
import { offerSnapshotSchema, type OfferSnapshot } from "./offers";
import type { LetterRecord } from "./rules";
import { letterSigner, safeSignature } from "./signatories";
import regular from "@/assets/letter-fonts/regular.asset.json";
import bold from "@/assets/letter-fonts/bold.asset.json";
import letterheadAsset from "@/assets/riloyd-letterhead-clean.png.asset.json";
import { normaliseContact, type DocumentContact } from "@/lib/documents/letterhead";
import { letterVerifyUrl, qrVerificationHtml } from "./qr";

export const escapeLetter = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
const loaders: Record<string, () => Promise<{ default: string }>> = {
  "provisional-bde": () => import("@/lib/hr/offer-templates/provisional-bde.html?raw"),
  "sales-bde": () => import("@/lib/hr/offer-templates/sales-bde.html?raw"),
  "social-media-manager": () => import("@/lib/hr/offer-templates/social-media-manager.html?raw"),
};
const css = `@font-face{font-family:Letter;src:url('${regular.url}')}@font-face{font-family:Letter;src:url('${bold.url}');font-weight:700}html,body{margin:0;background:#fff}body{font-family:Letter,Arial,sans-serif;color:#111;font-size:12px;line-height:1.55;overflow-wrap:anywhere}.content{position:relative;z-index:2;padding:180px 64px 150px}.plain .content{padding:52px 64px}header.lh{border-bottom:2px solid #b91c1c;padding-bottom:8px;margin-bottom:18px;font-size:11px}header.lh b{font-size:16px;color:#b91c1c}h1{font-size:17px;text-align:center;text-decoration:underline;margin:18px 0}h2{font-size:15px}h3{font-size:13.5px}p{margin:9px 0}table{border-collapse:collapse;width:100%;margin:10px 0}td,th{border:1px solid #999;padding:5px 7px;vertical-align:top;text-align:left}tr{break-inside:avoid}table.ctc tr.total td{font-weight:700;background:#f3f4f6}.issue{border-bottom:1px solid #ddd;padding:0 0 12px;margin-bottom:16px;font-size:11px}.body-text{white-space:pre-wrap}.letterhead-art{position:fixed;inset:0;width:794px;height:1123px;z-index:0}.letterhead-contact{position:fixed;z-index:1;left:26px;bottom:18px;font:10px Arial,sans-serif;line-height:1.5;color:#eeeeee}.unverified-watermark{position:fixed;z-index:1;left:50%;top:47%;transform:translate(-50%,-50%) rotate(32deg);font:700 64px Arial,sans-serif;color:rgba(180,30,40,.12);white-space:nowrap}.signature{break-inside:avoid;margin-top:26px}.signature img{display:block;object-fit:contain}.verification-code{font-size:9px;color:#555;margin-top:5px}.qr-verify{break-inside:avoid;margin-top:18px;padding:10px 12px;border:1px solid #d4d4d8;border-radius:6px;display:inline-flex;align-items:center;gap:12px;font-size:10px;line-height:1.45;color:#333}.qr-verify img{display:block;width:84px;height:84px}.qr-verify span{font-family:monospace;font-size:9px;color:#555}@page{size:A4;margin:0}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`;
const plainHeader = (contact: DocumentContact) => `<header class="lh"><b>Riloyd Business Research &amp; Development Services</b><br>162, Mahadaji Nagar, Shivpuri Link Road, Lashkar, Gird, Gwalior, Madhya Pradesh – 474001<br>${escapeLetter(contact.name)} · ${escapeLetter(contact.email)} · ${escapeLetter(contact.phone)}</header>`;

export async function offerBody(snapshot: OfferSnapshot, letter?: Pick<LetterRecord, "letter_number" | "reference_number" | "status">) {
  const t = OFFER_TEMPLATES.find((x) => x.id === snapshot.template_id);
  const load = loaders[snapshot.template_id];
  if (!t || !load) throw new Error("Offer template unavailable");
  const source = await load();
  const form = { ...snapshot.form, letter_no: letter?.letter_number ?? "DRAFT — AWAITING ADMIN APPROVAL", offer_no: letter?.reference_number ?? "Not issued" };
  return fillOffer(source.default, offerValues(t, form, snapshot.gross), { salary_table: salaryTableHtml(snapshot.gross) });
}

export type LetterDocumentOptions = { contact?: Partial<DocumentContact> | null; letterhead?: boolean; watermark?: string | null };
export function wrapLetter(body: string, title: string, status = "draft", letterNumber: string | null = null, reference: string | null = null, options: LetterDocumentOptions = {}) {
  const contact = normaliseContact(options.contact);
  const letterhead = options.letterhead !== false;
  const watermark = options.watermark === undefined ? (status === "approved" ? "" : status === "revoked" ? "REVOKED" : "UNVERIFIED") : options.watermark;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeLetter(title)}</title><style>${css}</style></head><body class="${letterhead ? "letterhead" : "plain"}" data-letterhead="${letterhead}" data-watermark="${escapeLetter(watermark ?? "")}" data-contact-name="${escapeLetter(contact.name)}" data-contact-designation="${escapeLetter(contact.designation)}" data-contact-email="${escapeLetter(contact.email)}" data-contact-phone="${escapeLetter(contact.phone)}">${letterhead ? `<img class="letterhead-art" src="${letterheadAsset.url}" alt=""><div class="letterhead-contact">${escapeLetter(contact.phone)} &nbsp;|&nbsp; ${escapeLetter(contact.email)}</div>` : plainHeader(contact)}${watermark ? `<div class="unverified-watermark">${escapeLetter(watermark)}</div>` : ""}<main class="content">${letterhead ? "" : ""}<div class="issue"><b>${escapeLetter(status.toUpperCase())}</b><br>${escapeLetter(letterNumber ?? "DRAFT — NOT ISSUED")}<br>Reference: ${escapeLetter(reference ?? "Not issued")}</div>${body}</main></body></html>`;
}

function standardBody(l: LetterRecord) {
  return `<p>Issue date: ${escapeLetter(l.letter_number ? l.issue_date : "On Admin approval")} · Release date: ${escapeLetter(l.release_date ?? "On issue")} · Version: ${l.revision ?? 1}</p><p>To<br><b>${escapeLetter(l.party)}</b>${l.recipient_address ? `<br>${escapeLetter(l.recipient_address).replaceAll("\n", "<br>")}` : ""}</p><h1>${escapeLetter(l.letter_type)}<br>Subject: ${escapeLetter(l.title)}</h1><p>${escapeLetter(l.salutation || "Dear Sir/Madam,")}</p><div class="body-text">${escapeLetter(l.content)}</div><p>${escapeLetter(l.closing_text || "Thanking you,")}</p>${l.cc ? `<p><b>CC:</b> ${escapeLetter(l.cc)}</p>` : ""}${l.enclosures ? `<p><b>Enclosures:</b> ${escapeLetter(l.enclosures)}</p>` : ""}`;
}

function verificationBlock(l: LetterRecord, fallback: Awaited<ReturnType<typeof letterSigner>>) {
  const verified = Boolean(l.verifier_name || l.verifier_signature_image || l.verifier_signature_text);
  const signer = verified ? { name: l.verifier_name || "Verifying authority", designation: l.verifier_designation || "Verifying authority", signature: l.verifier_signature_image || null } : fallback;
  if (l.status !== "approved" || (!signer && !verified)) return "";
  const image = l.status === "approved" && safeSignature(signer?.signature) ? `<img src="${safeSignature(signer?.signature)}" alt="Signature" style="max-height:58px;max-width:190px">` : signer?.name ? `<div style="font:italic 25px 'Times New Roman';color:#172554">${escapeLetter(signer.name)}</div>` : "";
  const stamp = l.status === "approved" && safeSignature(l.verifier_stamp_image) ? `<img src="${safeSignature(l.verifier_stamp_image)}" alt="Stamp" style="height:82px;width:82px;margin-left:18px">` : "";
  return `<div class="signature"><div style="display:flex;align-items:end">${image}${stamp}</div><b>${escapeLetter(signer?.name ?? "Verifying authority")}</b><br>${escapeLetter(signer?.designation ?? "Verifying authority")}<br>For Riloyd Business Research &amp; Development Services${l.verification_hash ? `<div class="verification-code">Digitally verified · ${escapeLetter(l.verification_hash)} · ${escapeLetter(l.approved_at ?? "")}</div>` : ""}</div>`;
}

export async function savedLetterDocument(l: LetterRecord, options: LetterDocumentOptions = {}) {
  const parsed = offerSnapshotSchema.safeParse(l.offer_snapshot);
  const body = parsed.success ? await offerBody(parsed.data, l) : standardBody(l);
  const signer = await letterSigner(l).catch(() => null);
  const isVerified = l.status === "approved" || l.status === "revoked";
  const contact = options.contact ?? (isVerified && (l.verifier_email || l.verifier_name)
    ? { name: l.verifier_name || "Verifying authority", designation: l.verifier_designation || "Verifying authority", email: l.verifier_email || "", phone: l.verifier_phone || "" }
    : null);
  const fontSize = Math.max(10, Math.min(18, Number(l.letter_details?.["fontSize"]) || 12));
  const lineHeight = Math.max(1.2, Math.min(2, Number(l.letter_details?.["lineHeight"]) || 1.55));
  const styled = `<style>.body-text{font-size:${fontSize}px;line-height:${lineHeight}}</style>` + body;
  const qr = l.letter_number && l.reference_number
    ? await qrVerificationHtml(
        letterVerifyUrl({ letter_number: l.letter_number, reference_number: l.reference_number, issue_date: l.issue_date }),
        "Official document verification",
        `${l.letter_number} · ${l.reference_number}`,
      )
    : "";
  return wrapLetter(styled + verificationBlock(l, signer) + qr, l.title, l.status, l.letter_number, l.reference_number, { ...options, contact });
}
