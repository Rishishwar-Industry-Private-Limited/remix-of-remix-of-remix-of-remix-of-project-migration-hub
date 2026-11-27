// Rules and AI answer shapes for the investment document summary and the staff file classifier. Pure and tested.
import { z } from "zod";

export const RISK_LEVELS = ["low", "medium", "high"] as const;
export const FILE_CATEGORIES = ["Agreement / contract", "Financial", "Legal / compliance", "Identity / KYC", "Pitch / presentation", "Report", "Invoice / receipt", "Marketing image", "Marketing video", "Event photo", "Training material", "Letter", "Other"] as const;

export const MAX_AI_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_AI_PDF_BYTES = 15 * 1024 * 1024;

/** What the AI can look at: the picture, the PDF, or (videos, office files, big files) only the file name and type. */
export function aiInputKind(mime: string, size: number): "image" | "pdf" | "name-only" {
  if (mime.startsWith("image/") && size <= MAX_AI_IMAGE_BYTES) return "image";
  if (mime === "application/pdf" && size <= MAX_AI_PDF_BYTES) return "pdf";
  return "name-only";
}

/** Lower-case, trimmed, de-duplicated, at most 8 labels of up to 30 characters. */
export function normalizeLabels(labels: string[]): string[] {
  const out: string[] = [];
  for (const raw of labels) {
    const l = raw.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, " ").slice(0, 30);
    if (l && !out.includes(l)) out.push(l);
    if (out.length === 8) break;
  }
  return out;
}

export const docSummarySchema = z.object({
  documentType: z.string().min(1).max(120),
  summary: z.string().min(1).max(1500),
  keyTerms: z.array(z.object({ term: z.string().min(1).max(120), value: z.string().min(1).max(400) })).max(15),
  risks: z.array(z.object({ area: z.string().min(1).max(120), severity: z.enum(RISK_LEVELS), detail: z.string().min(1).max(500) })).max(10),
  missingInfo: z.array(z.string().min(1).max(300)).max(8),
});
export type DocSummary = z.infer<typeof docSummarySchema>;

export const DOC_SUMMARY_JSON_SCHEMA = {
  type: "object", additionalProperties: false, required: ["documentType", "summary", "keyTerms", "risks", "missingInfo"],
  properties: {
    documentType: { type: "string" },
    summary: { type: "string" },
    keyTerms: { type: "array", items: { type: "object", additionalProperties: false, required: ["term", "value"], properties: { term: { type: "string" }, value: { type: "string" } } } },
    risks: { type: "array", items: { type: "object", additionalProperties: false, required: ["area", "severity", "detail"], properties: { area: { type: "string" }, severity: { type: "string", enum: [...RISK_LEVELS] }, detail: { type: "string" } } } },
    missingInfo: { type: "array", items: { type: "string" } },
  },
} as const;

export const fileClassSchema = z.object({
  category: z.enum(FILE_CATEGORIES),
  description: z.string().min(1).max(400),
  labels: z.array(z.string()).max(12),
});
export type FileClass = z.infer<typeof fileClassSchema>;

export const FILE_CLASS_JSON_SCHEMA = {
  type: "object", additionalProperties: false, required: ["category", "description", "labels"],
  properties: {
    category: { type: "string", enum: [...FILE_CATEGORIES] },
    description: { type: "string" },
    labels: { type: "array", items: { type: "string" } },
  },
} as const;
