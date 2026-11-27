import { z } from "zod";

/**
 * A payment is identified by its transaction / payment ID and/or the bank reference (UTR) number.
 * At least one is required; when both are known both are saved. The database keeps the transaction ID
 * (or the UTR when there is no ID) in the main reference column so every older rule keeps working,
 * and the UTR in its own column. Mirrors `payment_key_count` / `payment_txn_entries` in the database.
 */
export const paymentRefPattern = /^[A-Za-z0-9_-]{6,60}$/;
export function normaliseRef(v: string | null | undefined): string { return String(v ?? "").trim().replace(/\s+/g, ""); }

export const ONE_REF_REQUIRED = "Enter the transaction / payment ID or the bank reference (UTR) number — at least one is required.";
const optionalRef = (label: string) => z.string().optional().default("").transform(normaliseRef)
  .refine(v => v === "" || paymentRefPattern.test(v), `${label}: use 6–60 letters, numbers, - or _ exactly as on your receipt.`);

export const paymentRefsShape = {
  reference: optionalRef("Transaction ID"),
  bankReference: optionalRef("Bank reference / UTR"),
};
export const hasOneRef = (v: { reference: string; bankReference: string }) => v.reference !== "" || v.bankReference !== "";

/** The value kept in the main reference column: the transaction ID, else the UTR. */
export function primaryRef(v: { reference: string; bankReference: string }): string { return v.reference || v.bankReference; }

/** The transaction ID worth showing next to a UTR (none when the main column only repeats the UTR). */
export function shownTxn(txn: string | null | undefined, utr: string | null | undefined): string {
  const t = normaliseRef(txn); const u = normaliseRef(utr);
  return t && t.toUpperCase() !== u.toUpperCase() ? t : "";
}

/**
 * Combines what is already saved with what was sent. Saved numbers are locked: a different one is refused (null).
 * A UTR can be added to a saved transaction ID, and a transaction ID to a saved UTR (it then becomes the main reference).
 */
export function mergePaymentRefs(existingRef: string, existingUtr: string, sent: { reference: string; bankReference: string }): { reference: string; bankReference: string } | null {
  const same = (a: string, b: string) => a.replace(/\s+/g, "").toUpperCase() === b.replace(/\s+/g, "").toUpperCase();
  if (existingUtr && sent.bankReference && !same(existingUtr, sent.bankReference)) return null;
  const utr = existingUtr || sent.bankReference;
  if (!existingRef) return { reference: sent.reference || utr, bankReference: utr };
  const refIsUtrOnly = !!utr && same(existingRef, utr) && !!existingUtr;
  if (same(existingRef, sent.reference || sent.bankReference) || (sent.bankReference && same(existingRef, sent.bankReference)) || (sent.reference && same(existingRef, sent.reference)))
    return { reference: refIsUtrOnly && sent.reference ? sent.reference : existingRef, bankReference: utr };
  if (refIsUtrOnly && sent.reference && (!sent.bankReference || same(sent.bankReference, existingUtr))) return { reference: sent.reference, bankReference: utr };
  return null;
}
