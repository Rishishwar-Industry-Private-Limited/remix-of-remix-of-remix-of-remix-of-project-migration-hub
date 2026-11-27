import { describe, expect, it } from "vitest";
import { digestText, totalForms, totalReceived, totalVerified, type Digest } from "./digest";

const d: Digest = {
  day: "2026-11-18",
  forms: { "Education Support": 3, "Funding Programme": 2, Enquiries: 0 },
  money: { sales_recorded: 10000, sales_verified: 5000, programme_received: 5898.82, programme_verified: 5898.82, education_received: 1000, education_verified: 0, waiting_check: 4 },
  sales: { achieved: [{ name: "Asha", role: "BDE" }], zero_broken: [{ name: "Ravi", role: "BDE", amount: 2000 }], still_zero: [{ name: "Neha", role: "BDE" }], team_size: 3 },
  hr: { absent: 2, on_leave: 1, present: 10, not_marked: 0 },
  finance: { volunteer_payouts: 1, volunteer_payouts_amount: 3000, referral_payouts: 0, referral_payouts_amount: 0 },
};

describe("evening admin digest", () => {
  it("adds up forms across categories", () => expect(totalForms(d)).toBe(5));
  it("adds sales, programme and scholarship money", () => {
    expect(totalReceived(d)).toBeCloseTo(16898.82);
    expect(totalVerified(d)).toBeCloseTo(10898.82);
  });
  it("lists who achieved target, who broke zero and HR absences", () => {
    const t = digestText(d);
    expect(t).toContain("New forms today: 5");
    expect(t).toContain("Target achieved (month): Asha");
    expect(t).toContain("Zero broken today: Ravi");
    expect(t).toContain("HR: 2 absent");
    expect(t).not.toContain("Enquiries: 0");
  });
});
