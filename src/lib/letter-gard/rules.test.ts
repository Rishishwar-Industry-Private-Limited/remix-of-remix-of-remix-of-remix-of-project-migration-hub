import { describe, expect, it } from "vitest";
import { canEditLetter, canIssueNumber, letterNumbers, letterReferenceScope } from "./rules";
describe("Letter Gard approval", () => {
  it("only admin approval of a pending letter issues its numbers", () => {
    expect(canIssueNumber("pending", true)).toBe(true);
    expect(canIssueNumber("pending", false)).toBe(false);
    for (const state of ["draft", "approved", "rejected", "revoked"] as const)
      expect(canIssueNumber(state, true)).toBe(false);
  });
  it("issued letters cannot be edited", () => {
    expect(canEditLetter("approved")).toBe(false);
    expect(canEditLetter("revoked")).toBe(false);
    expect(canEditLetter("draft")).toBe(true);
  });
  it("keeps letter number centralized and reference number category and subcategory wise", () => {
    expect(letterNumbers(2026, 1, "outgoing", { category: "HR & Employee Letters", letterType: "Job Offer Letter", refSerial: 1 })).toEqual({
      letterNumber: "RILOYD/OUT/2026/000001",
      referenceNumber: "RILOYD/REF/HR/OFFER/2026/000001",
    });
    expect(letterNumbers(2026, 2, "outgoing", { category: "Administration & Office Management", letterType: "Office Circular", refSerial: 1 })).toEqual({
      letterNumber: "RILOYD/OUT/2026/000002",
      referenceNumber: "RILOYD/REF/ADMIN/CIRC/2026/000001",
    });
    expect(letterNumbers(2026, 3, "outgoing", { category: "HR & Employee Letters", letterType: "Job Offer Letter", refSerial: 2 })).toEqual({
      letterNumber: "RILOYD/OUT/2026/000003",
      referenceNumber: "RILOYD/REF/HR/OFFER/2026/000002",
    });
    expect(letterNumbers(2026, 4, "incoming", { category: "Finance / Audit", categoryCode: "FIN", subcategoryCode: "AUD", refSerial: 1 })).toEqual({
      letterNumber: "RILOYD/IN/2026/000004",
      referenceNumber: "RILOYD/REF/FIN/AUD/2026/000001",
    });
    expect(letterReferenceScope("HR / Experience")).toBe("HR/EXP");
    expect(letterReferenceScope("Finance", "Official letter")).toBe("FIN");
  });
});
