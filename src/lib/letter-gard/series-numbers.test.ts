import { describe, expect, it } from "vitest";
import { financialYear, seriesLetterNumbers } from "./rules";
describe("RIPL/RBRD numbering", () => {
  it("uses Indian financial year", () => {
    expect(financialYear("2026-11-27")).toBe("2026-27");
    expect(financialYear("2027-03-31")).toBe("2026-27");
    expect(financialYear("2027-04-01")).toBe("2027-28");
  });
  it("formats letter and reference numbers", () => {
    expect(seriesLetterNumbers({ issueDate: "2026-11-27", series: "RIPL", serial: 1, refSerial: 1, category: "HR & Employee Letters", letterType: "Job Offer Letter", documentType: "Letter" }))
      .toEqual({ letterNumber: "RIPL/2026-27/000001", referenceNumber: "HRD/2026-27/OFFE/L/000001" });
    expect(seriesLetterNumbers({ issueDate: "2026-12-01", series: "RBRD", serial: 1, refSerial: 1, department: "Finance", category: "Administration", letterType: "Internal Circular", documentType: "Circular" }))
      .toEqual({ letterNumber: "RBRD/2026-27/000001", referenceNumber: "FIN/2026-27/CIRC/C/000001" });
  });
  it("prefixes received letters with RCV/", () => {
    expect(seriesLetterNumbers({ issueDate: "2026-11-27", series: "RIPL", serial: 1, refSerial: 1, category: "HR & Employee Letters", letterType: "Job Offer Letter", incoming: true }))
      .toEqual({ letterNumber: "RCV/RIPL/2026-27/000001", referenceNumber: "RCV/HRD/2026-27/OFFE/L/000001" });
  });
});
