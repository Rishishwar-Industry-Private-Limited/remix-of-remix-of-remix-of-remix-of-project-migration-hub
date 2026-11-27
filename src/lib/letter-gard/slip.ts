import { escapeLetter, wrapLetter } from "./document";
import type { DeliverySlip, LogisticsData } from "./logistics";
import { letterVerifyUrl, qrVerificationHtml, slipVerifyUrl } from "./qr";
export const deliveryLabels: Record<keyof LogisticsData, string> = { mode: "Mode", occurred_at: "Receiving / dispatch date & time", person: "Sender / recipient", organisation: "Organisation", address: "Address", email: "Party email", phone: "Phone / WhatsApp", handler: "Received / dispatched by", location: "Receiving / delivery location", carrier: "Postal service / courier", tracking: "Tracking / consignment number", message_id: "Email message ID / reference", sender_email: "Sending mailbox", documents: "Documents & enclosures", condition: "Condition / missing items", proof: "Proof / acknowledgement reference", notes: "Remarks", status: "Delivery status" };
export async function slipDocument(s: DeliverySlip, origin?: string) {
  const e = escapeLetter;
  const title = s.direction === "incoming" ? "Receiving Acknowledgement Slip" : "Dispatch Slip";
  const fields = Object.entries(s.data).filter(([,v]) => Boolean(v)).map(([k,v]) => `<tr><th>${e(deliveryLabels[k as keyof LogisticsData] || k)}</th><td>${e(String(v))}</td></tr>`).join("");
  const verifyUrl = s.receipt_token
    ? slipVerifyUrl(s.receipt_token, origin)
    : s.letter_number && s.reference_number
      ? letterVerifyUrl({ letter_number: s.letter_number, reference_number: s.reference_number, issue_date: s.created_at.slice(0, 10) }, origin)
      : "";
  const qr = verifyUrl ? await qrVerificationHtml(verifyUrl, "Verify this slip", s.receipt_number || s.letter_number || "") : "";
  return wrapLetter(`<h1>${title}</h1><p><b>Subject:</b> ${e(s.title)}</p><p><b>Letter:</b> ${e(s.letter_number || "Not yet issued")}<br><b>Reference:</b> ${e(s.reference_number || s.external_reference || "—")}</p><table>${fields}</table><p>Recorded by: ${e(s.actor_name)}<br>Recorded at: ${e(s.created_at)}</p>${qr}<p>${s.direction === "incoming" ? "Acknowledges receipt only; does not constitute acceptance or approval of the contents." : "Records dispatch/delivery status as entered; a sent record is not confirmation of recipient delivery."}</p>`, title, "approved", s.receipt_number, s.reference_number, { watermark: null });
}