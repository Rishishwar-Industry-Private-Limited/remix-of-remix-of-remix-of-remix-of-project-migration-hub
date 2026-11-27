import { describe, expect, it } from "vitest";
import { leadSummaryInput, leadSummaryResultSchema, priorityRank, type LeadFacts } from "./lead-summary";

const facts: LeadFacts = {
  title: "Funding Programme — call 9876543210", source: "registration", stage: "new", amount: 4999, createdAt: "2026-11-24T05:00:00Z",
  referralCode: "BDE12", notes: "Wants seed funding, mail rahul@example.com or +91 98765 43210", customerName: "Rahul Kumar Sharma",
  company: "Rahul Agro", paymentState: "pending",
  activities: Array.from({ length: 7 }, (_, i) => ({ kind: "call", body: `Call ${i} on 9123456789`, created_at: "2026-11-24T06:00:00Z" })),
};

describe("lead summary input", () => {
  it("never sends phone numbers, emails or the full name to the AI", () => {
    const text = JSON.stringify(leadSummaryInput(facts));
    expect(text).not.toMatch(/9876543210|98765 43210|9123456789|rahul@example\.com|Kumar|Sharma/);
    expect(leadSummaryInput(facts).customerFirstName).toBe("Rahul");
  });
  it("keeps only the five latest history items and says whether a referral code came with it", () => {
    const input = leadSummaryInput(facts);
    expect(input.recentHistory).toHaveLength(5);
    expect(input.cameWithReferralCode).toBe(true);
  });
});

describe("lead priority", () => {
  it("orders high, normal, low, then not summarised", () => {
    expect(["low", null, "high", "normal"].sort((a, b) => priorityRank(a) - priorityRank(b))).toEqual(["high", "normal", "low", null]);
  });
  it("accepts only high, normal or low from the AI", () => {
    expect(leadSummaryResultSchema.safeParse({ summary: "x", priority: "urgent", reason: "", nextStep: "" }).success).toBe(false);
    expect(leadSummaryResultSchema.safeParse({ summary: "x", priority: "high", reason: "paid", nextStep: "call" }).success).toBe(true);
  });
});
