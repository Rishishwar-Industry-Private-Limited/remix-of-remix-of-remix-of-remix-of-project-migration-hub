import { describe, expect, it } from "vitest";
import { z } from "zod";
import { hasOneRef, ONE_REF_REQUIRED, paymentRefsShape, primaryRef, shownTxn } from "./refs";

const schema = z.object(paymentRefsShape).refine(hasOneRef, ONE_REF_REQUIRED);

describe("transaction ID and bank reference (UTR)", () => {
  it("needs at least one of the two", () => {
    const r = schema.safeParse({ reference: "", bankReference: "" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(ONE_REF_REQUIRED);
  });
  it("accepts only a transaction ID", () => {
    expect(schema.parse({ reference: "pay_ABC123456" })).toEqual({ reference: "pay_ABC123456", bankReference: "" });
  });
  it("accepts only a UTR and keeps it as the main reference", () => {
    const v = schema.parse({ bankReference: " 4123 5678 9012 " });
    expect(v).toEqual({ reference: "", bankReference: "412356789012" });
    expect(primaryRef(v)).toBe("412356789012");
  });
  it("keeps both when both are given, the transaction ID as the main reference", () => {
    const v = schema.parse({ reference: "pay_ABC123456", bankReference: "412356789012" });
    expect(v).toEqual({ reference: "pay_ABC123456", bankReference: "412356789012" });
    expect(primaryRef(v)).toBe("pay_ABC123456");
  });
  it("rejects a malformed UTR", () => {
    expect(schema.safeParse({ reference: "pay_ABC123456", bankReference: "12<3>" }).success).toBe(false);
  });
  it("does not show the transaction ID column when it only repeats the UTR", () => {
    expect(shownTxn("412356789012", "412356789012")).toBe("");
    expect(shownTxn("pay_ABC123456", "412356789012")).toBe("pay_ABC123456");
  });
});

describe("numbers handed back by the payment page", () => {
  it("reads the UTR from the return address", async () => {
    const { bankRefFromSearch } = await import("../payment-options");
    expect(bankRefFromSearch(new URLSearchParams("payment_id=pay_1&utr=412356789012"))).toBe("412356789012");
    expect(bankRefFromSearch(new URLSearchParams("bank_ref_no=ABCD12345678"))).toBe("ABCD12345678");
    expect(bankRefFromSearch(new URLSearchParams("utr=<x>"))).toBeNull();
  });
  it("keeps both numbers for two hours, either one alone is enough", async () => {
    const { readStoredPayment } = await import("../payment-options");
    const now = 10_000_000;
    expect(readStoredPayment(JSON.stringify({ id: "pay_ABC123", utr: "412356789012", at: now - 1000 }), now)).toEqual({ id: "pay_ABC123", utr: "412356789012" });
    expect(readStoredPayment(JSON.stringify({ utr: "412356789012", at: now - 1000 }), now)).toEqual({ id: null, utr: "412356789012" });
    expect(readStoredPayment(JSON.stringify({ id: "pay_ABC123", at: now - 3 * 60 * 60 * 1000 }), now)).toBeNull();
  });
});

describe("adding to a saved (locked) payment", async () => {
  const { mergePaymentRefs } = await import("./refs");
  it("saves both when nothing was saved", () => {
    expect(mergePaymentRefs("", "", { reference: "pay_ABC123", bankReference: "412356789012" })).toEqual({ reference: "pay_ABC123", bankReference: "412356789012" });
    expect(mergePaymentRefs("", "", { reference: "", bankReference: "412356789012" })).toEqual({ reference: "412356789012", bankReference: "412356789012" });
  });
  it("adds a UTR to a saved transaction ID", () => {
    expect(mergePaymentRefs("pay_ABC123", "", { reference: "pay_ABC123", bankReference: "412356789012" })).toEqual({ reference: "pay_ABC123", bankReference: "412356789012" });
    expect(mergePaymentRefs("pay_ABC123", "", { reference: "", bankReference: "412356789012" })).toBeNull();
  });
  it("adds a transaction ID to a saved UTR", () => {
    expect(mergePaymentRefs("412356789012", "412356789012", { reference: "pay_ABC123", bankReference: "" })).toEqual({ reference: "pay_ABC123", bankReference: "412356789012" });
  });
  it("refuses a different number once one is saved", () => {
    expect(mergePaymentRefs("pay_ABC123", "", { reference: "pay_XYZ999", bankReference: "" })).toBeNull();
    expect(mergePaymentRefs("pay_ABC123", "412356789012", { reference: "pay_ABC123", bankReference: "999999999999" })).toBeNull();
  });
});
