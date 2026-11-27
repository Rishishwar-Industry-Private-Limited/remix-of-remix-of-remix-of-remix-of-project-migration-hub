import { describe, expect, it } from "vitest";
import { buildBulkRows, chunk, cleanAmount, duplicateTxns, guessColumns, isSuspect, normaliseTxn, parseGatewayCsv } from "./verification";

describe("payment verification rules", () => {
  it("matches transaction IDs regardless of spaces and capital letters", () => {
    expect(normaliseTxn(" utr 12ab 34 ")).toBe("UTR12AB34");
  });
  it("marks an ID on two or more live entries as suspect", () => {
    expect(isSuspect({ same_txn_count: 2, state: "unverified" })).toBe(true);
    expect(isSuspect({ same_txn_count: 1, state: "unverified" })).toBe(false);
    expect(isSuspect({ same_txn_count: 2, state: "rejected" })).toBe(false);
  });
  it("finds the transaction ID, amount and status columns of a Razorpay export", () => {
    const c = guessColumns(["id", "amount", "currency", "status", "order_id", "method", "email", "contact", "created_at"]);
    expect(c).toMatchObject({ txn: 0, amount: 1, status: 3, date: 8 });
  });
  it("prefers a UTR column in a bank statement", () => {
    expect(guessColumns(["Date", "Narration", "UTR", "Credit"]).txn).toBe(2);
  });
  it("reads the transaction ID and the UTR columns separately when a file has both", () => {
    const { headers, rows } = parseGatewayCsv("Payment ID,UTR,Amount\npay_AAA111,412356789012,599\n,998877665544,599\n");
    const cols = guessColumns(headers);
    expect(cols).toMatchObject({ txn: 0, utr: 1 });
    expect(buildBulkRows(rows, cols).rows).toEqual([
      { txn: "PAY_AAA111", utr: "412356789012", amount: "599", date: "", payer: "" },
      { txn: "998877665544", amount: "599", date: "", payer: "" },
    ]);
  });
  it("leaves out failed or refunded gateway rows and blank IDs", () => {
    const { headers, rows } = parseGatewayCsv("id,amount,status\npay_AAA111,4999,captured\npay_BBB222,4999,failed\n,100,captured\npay_CCC333,\"5,898.82\",refunded\n");
    const out = buildBulkRows(rows, guessColumns(headers));
    expect(out.rows).toEqual([{ txn: "PAY_AAA111", amount: "4999", date: "", payer: "" }]);
    expect(out.skipped).toBe(3);
  });
  it("reads rupee amounts with symbols and commas", () => {
    expect(cleanAmount("₹ 5,898.82")).toBe("5898.82");
    expect(cleanAmount("abc")).toBe("");
  });
  it("flags an ID that is twice in the same file", () => {
    expect([...duplicateTxns([{ txn: "A1B2", amount: "", date: "", payer: "" }, { txn: "A1B2", amount: "", date: "", payer: "" }, { txn: "C3D4", amount: "", date: "", payer: "" }])]).toEqual(["A1B2"]);
  });
  it("sends at most 5,000 rows per upload", () => {
    expect(chunk(Array.from({ length: 12001 }, (_, i) => i)).map(c => c.length)).toEqual([5000, 5000, 2001]);
  });
});

describe("bulk entry of pasted transaction IDs", () => {
  it("reads one ID per line with an optional amount after a comma, tab or space", async () => {
    const { parsePastedTxns } = await import("./verification");
    const r = parsePastedTxns("pay_TzdVig3qDzscOv, 599\n261118070100035\t1,000\nUTR123456 599\n\nab");
    expect(r.rows).toEqual([
      { txn: "PAY_TZDVIG3QDZSCOV", amount: "599", date: "", payer: "" },
      { txn: "261118070100035", amount: "1000", date: "", payer: "" },
      { txn: "UTR123456", amount: "599", date: "", payer: "" },
    ]);
    expect(r.skipped).toBe(1);
  });
  it("reads an amount with a thousands comma after a space", async () => {
    const { parsePastedTxns } = await import("./verification");
    expect(parsePastedTxns("261118070100035 1,000\nUTR99887766,1500").rows).toEqual([
      { txn: "261118070100035", amount: "1000", date: "", payer: "" },
      { txn: "UTR99887766", amount: "1500", date: "", payer: "" },
    ]);
  });
  it("keeps a long numeric UTR on its own line as the ID, not an amount", async () => {
    const { parsePastedTxns } = await import("./verification");
    expect(parsePastedTxns("261118070100035").rows[0]).toMatchObject({ txn: "261118070100035", amount: "" });
  });
});
