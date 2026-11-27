import { z } from "zod";

// Browser-safe shape and access rule for the CRM AI enquiry helper (sales staff + admin).
export const enquiryCategories = ["Funding programme", "Education support / scholarship", "Young Innovators", "Prototype funding", "Business services", "Partnership / investor", "Support / complaint", "Other"] as const;
export const enquiryIntents = ["Ready to register or pay", "Asking about fees or pricing", "Wants more information", "Follow-up on an existing application", "Payment problem", "Complaint", "Partnership or investment offer", "Not relevant / spam"] as const;
export const priorityLevels = ["high", "medium", "low"] as const;

/** CRM roles that may use the AI enquiry helper: every sales role. Support staff use the AI ticket helper instead. */
export const enquiryAssistantRoles = ["admin", "SSM", "SM", "ASM", "BDM", "BDE", "JBDE", "sales"] as const;
export function canUseEnquiryAssistant(crmRole: string | null | undefined, isSiteAdmin = false): boolean {
  return isSiteAdmin || (!!crmRole && (enquiryAssistantRoles as readonly string[]).includes(crmRole));
}

export const triageInputSchema = z.object({
  message: z.string().trim().min(10, "Paste the enquiry message (at least 10 characters).").max(4000, "Keep the message under 4,000 characters."),
  senderName: z.string().trim().max(100).default(""),
  tone: z.enum(["friendly", "formal"]).default("friendly"),
  language: z.enum(["English", "Hindi"]).default("English"),
});
export type TriageInput = z.input<typeof triageInputSchema>;

export const triageResultSchema = z.object({
  intent: z.enum(enquiryIntents),
  category: z.enum(enquiryCategories),
  priority: z.enum(priorityLevels),
  priorityReason: z.string(),
  summary: z.string(),
  suggestedNextStep: z.string(),
  replySubject: z.string(),
  replyBody: z.string(),
});
export type TriageResult = z.infer<typeof triageResultSchema>;

export const triageJsonSchema = {
  type: "object", additionalProperties: false,
  required: ["intent", "category", "priority", "priorityReason", "summary", "suggestedNextStep", "replySubject", "replyBody"],
  properties: {
    intent: { type: "string", enum: [...enquiryIntents] },
    category: { type: "string", enum: [...enquiryCategories] },
    priority: { type: "string", enum: [...priorityLevels] },
    priorityReason: { type: "string" },
    summary: { type: "string" },
    suggestedNextStep: { type: "string" },
    replySubject: { type: "string" },
    replyBody: { type: "string" },
  },
} as const;
