import { z } from "zod";
import { OFFER_TEMPLATES } from "@/lib/hr/offer-letter";
export const offerSnapshotSchema = z.object({
  template_id: z.enum(["provisional-bde", "sales-bde", "social-media-manager"]),
  gross: z.number().finite().min(0).max(10000000),
  form: z.record(z.string(), z.string().max(4000)),
});
export type OfferSnapshot = z.infer<typeof offerSnapshotSchema>;
export const isNumberField = (key: string) => key === "letter_no" || key === "offer_no";
export function normalizedOffer(s: OfferSnapshot) {
  const t = OFFER_TEMPLATES.find((x) => x.id === s.template_id);
  if (!t) throw new Error("Unknown offer template");
  const form: Record<string, string> = {};
  for (const field of t.fields)
    if (!isNumberField(field.key)) form[field.key] = s.form[field.key] ?? field.default ?? "";
  if (!form["name"]?.trim()) throw new Error("Employee name required");
  return { ...s, form };
}
