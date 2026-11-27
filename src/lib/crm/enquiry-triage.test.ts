import { describe, expect, it } from "vitest";
import { canUseEnquiryAssistant, triageResultSchema } from "./enquiry-triage";

describe("AI enquiry helper access", () => {
  it("lets every sales role use it", () => {
    for (const role of ["SSM", "SM", "ASM", "BDM", "BDE", "JBDE", "sales"]) expect(canUseEnquiryAssistant(role)).toBe(true);
  });
  it("lets CRM admins and site admins use it", () => {
    expect(canUseEnquiryAssistant("admin")).toBe(true);
    expect(canUseEnquiryAssistant(null, true)).toBe(true);
  });
  it("keeps support staff and people without a CRM role out", () => {
    expect(canUseEnquiryAssistant("support")).toBe(false);
    expect(canUseEnquiryAssistant(null)).toBe(false);
    expect(canUseEnquiryAssistant(undefined)).toBe(false);
  });
});

describe("AI enquiry helper answer", () => {
  const answer = { intent: "Asking about fees or pricing", category: "Funding programme", priority: "medium", priorityReason: "r", summary: "s", suggestedNextStep: "n", replySubject: "Re", replyBody: "Hi" };
  it("accepts intent + priority high/medium/low", () => {
    expect(triageResultSchema.safeParse(answer).success).toBe(true);
  });
  it("rejects an unknown priority or intent", () => {
    expect(triageResultSchema.safeParse({ ...answer, priority: "urgent" }).success).toBe(false);
    expect(triageResultSchema.safeParse({ ...answer, intent: "Something else" }).success).toBe(false);
  });
});
