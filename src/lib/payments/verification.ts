import Papa from "papaparse";

/** Same rule as the database (`payment_txn_norm`): spaces removed, capital letters, so "utr 12ab" matches "UTR12AB". */
export function normaliseTxn(v: string | null | undefined): string {
  return String(v ?? "").replace(/\s+/g, "").toUpperCase();
}

export type PaymentSource = "programme" | "education" | "crm";
export const paymentSourceLabel: Record<PaymentSource, string> = { programme: "Programme form", education: "Education Support", crm: "Sales collection" };
export type PaymentState = "verified" | "unverified" | "rejected";
export const paymentStateLabel: Record<PaymentState, string> = { verified: "Verified", unverified: "Unverified", rejected: "Rejected" };

export type DirectoryRow = {
  source: PaymentSource; record_id: string; txn_id: string; ref_code: string; payer: string; phone: string; programme: string;
  amount: number; state: PaymentState; submitted_at: string; same_txn_count: number; in_gateway: boolean; verified_by_bulk: boolean; utr: string;
};
/** Two or more live entries with the same transaction ID: never verified automatically. */
export function isSuspect(r: Pick<DirectoryRow, "same_txn_count" | "state">): boolean {
  return r.state !== "rejected" && r.same_txn_count > 1;
}

export type GatewayColumns = { txn: number; amount: number; date: number; payer: number; status: number; utr: number };
const find = (headers: string[], words: string[]) => {
  const h = headers.map(x => x.trim().toLowerCase());
  for (const w of words) { const i = h.findIndex(x => x === w); if (i >= 0) return i; }
  for (const w of words) { const i = h.findIndex(x => x.includes(w)); if (i >= 0) return i; }
  return -1;
};
/** Picks the likely columns in a payment-gateway or bank export (Razorpay, PayU, Cashfree, Instamojo, bank statement…). */
export function guessColumns(headers: string[]): GatewayColumns {
  // A bank reference / UTR column is read separately; when the file has no transaction ID column, the UTR column is the ID.
  let utr = find(headers, ["utr", "utr number", "utr no", "bank reference", "bank_reference", "bank ref no", "bank ref", "rrn"]);
  let txn = find(headers.map((h, i) => i === utr ? "" : h), ["transaction id", "transaction_id", "txn id", "txnid", "payment id", "payment_id", "reference no", "reference number", "reference"]);
  if (txn < 0) txn = headers.findIndex((x, i) => i !== utr && x.trim().toLowerCase() === "id");
  if (txn < 0) { txn = utr; utr = -1; }
  return {
    txn, utr,
    amount: find(headers, ["amount", "amt", "net amount", "total", "value", "credit"]),
    date: find(headers, ["date", "created_at", "created at", "captured", "time"]),
    payer: find(headers, ["customer name", "payer", "name", "email", "contact"]),
    status: find(headers, ["status", "payment status", "state"]),
  };
}

export function parseGatewayCsv(text: string): { headers: string[]; rows: string[][] } {
  const out = Papa.parse<string[]>(text.replace(/^\ufeff/, ""), { skipEmptyLines: true });
  const all = (out.data ?? []).filter(r => Array.isArray(r) && r.some(c => String(c).trim()));
  const [headers = [], ...rows] = all;
  return { headers: headers.map(h => String(h).trim()), rows: rows.map(r => r.map(c => String(c ?? "").trim())) };
}

const FAILED = /fail|refund|cancel|declin|reject|revers|pending|created|initiat|abandon|dropped/i;
export function cleanAmount(v: string | undefined): string {
  const s = String(v ?? "").replace(/[₹,\s]|INR|Rs\.?/gi, "");
  return /^\d+(\.\d+)?$/.test(s) ? s : "";
}

export type BulkRow = { txn: string; amount: string; date: string; payer: string; utr?: string };
/**
 * Rows to send for matching: rows without a transaction ID (or shorter than 4 characters) are left out,
 * and so are failed / refunded / pending gateway rows when the file has a status column.
 */
export function buildBulkRows(rows: string[][], cols: GatewayColumns): { rows: BulkRow[]; skipped: number } {
  const out: BulkRow[] = []; let skipped = 0;
  for (const r of rows) {
    let txn = normaliseTxn(cols.txn >= 0 ? r[cols.txn] : "");
    let utr = normaliseTxn(cols.utr >= 0 ? r[cols.utr] : "");
    if (txn.length < 4) { txn = utr; utr = ""; }
    const status = cols.status >= 0 ? r[cols.status] ?? "" : "";
    if (txn.length < 4 || (status && FAILED.test(status))) { skipped++; continue; }
    out.push({ txn: txn.slice(0, 80), ...(utr.length >= 4 && utr !== txn ? { utr: utr.slice(0, 80) } : {}), amount: cleanAmount(cols.amount >= 0 ? r[cols.amount] : ""), date: (cols.date >= 0 ? r[cols.date] ?? "" : "").slice(0, 40), payer: (cols.payer >= 0 ? r[cols.payer] ?? "" : "").slice(0, 120) });
  }
  return { rows: out, skipped };
}

/** Transaction IDs that appear more than once in the uploaded file (these are marked Suspect). */
export function duplicateTxns(rows: BulkRow[]): Set<string> {
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(r.txn, (seen.get(r.txn) ?? 0) + 1);
  return new Set([...seen].filter(([, n]) => n > 1).map(([t]) => t));
}

export const BULK_LIMIT = 5000;
export function chunk<T>(list: T[], size = BULK_LIMIT): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Bulk entry: transaction IDs typed or pasted one per line, optionally followed by the amount
 * ("pay_ABC123, 599", "261118070100035<TAB>599" or "UTR123456 599"). Lines too short to be an ID are skipped.
 */
export function parsePastedTxns(text: string): { rows: BulkRow[]; skipped: number } {
  const rows: BulkRow[] = []; let skipped = 0;
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    let txnPart = line; let amountPart = "";
    const amountLike = /^(₹|rs\.?|inr)?(\d{1,3}(,\d{2,3})+|\d{1,8})(\.\d{1,2})?$/i;
    const words = line.split(/\s+/); const last = words[words.length - 1] ?? "";
    if (/[\t;|]/.test(line)) {
      const cells = line.split(/[\t;|]/).map(c => c.trim()).filter(Boolean);
      txnPart = cells[0] ?? ""; amountPart = cells[1] ?? "";
    } else if (words.length > 1 && amountLike.test(last)) {
      // "ID 599", "ID, 1,000": the last word is the amount (a comma inside an amount stays part of it).
      amountPart = last; txnPart = words.slice(0, -1).join("").replace(/,+$/, "");
    } else if (line.includes(",")) {
      const i = line.indexOf(","); txnPart = line.slice(0, i); amountPart = line.slice(i + 1);
    }
    const txn = normaliseTxn(txnPart);
    if (txn.length < 4) { skipped++; continue; }
    rows.push({ txn: txn.slice(0, 80), amount: cleanAmount(amountPart), date: "", payer: "" });
  }
  return { rows, skipped };
}
