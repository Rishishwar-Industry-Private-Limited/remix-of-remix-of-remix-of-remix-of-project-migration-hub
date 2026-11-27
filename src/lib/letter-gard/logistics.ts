import { z } from "zod";
export const deliveryModes = ["hand", "post", "courier", "email", "whatsapp", "other"] as const;
export const logisticsSchema = z.object({
  mode: z.enum(deliveryModes),
  occurred_at: z.string().min(10).refine(v => Number.isFinite(Date.parse(v)), "Enter a valid date/time"),
  person: z.string().trim().min(2).max(250),
  organisation: z.string().trim().max(250).default(""),
  address: z.string().trim().max(1000).default(""),
  email: z.string().trim().max(250).default(""),
  phone: z.string().trim().max(50).default(""),
  handler: z.string().trim().min(2).max(250),
  location: z.string().trim().min(2).max(500),
  carrier: z.string().trim().max(250).default(""),
  tracking: z.string().trim().max(250).default(""),
  message_id: z.string().trim().max(250).default(""),
  sender_email: z.string().trim().max(250).default(""),
  documents: z.string().trim().min(1).max(2000),
  condition: z.string().trim().max(500).default(""),
  proof: z.string().trim().max(2000).default(""),
  notes: z.string().trim().max(2000).default(""),
  status: z.enum(["received", "sent", "delivered", "returned"]),
}).superRefine((v, ctx) => {
  const need = (key: "carrier" | "tracking" | "email" | "message_id" | "sender_email" | "phone", message: string) => {
    if (!v[key]) ctx.addIssue({ code: "custom", path: [key], message });
  };
  if (v.mode === "post" || v.mode === "courier") { need("carrier", "Enter postal service / courier"); need("tracking", "Enter tracking / consignment number"); }
  if (v.mode === "email") { need("email", "Enter party email"); need("sender_email", "Enter sending mailbox"); need("message_id", "Enter email message ID / reference"); }
  if (v.mode === "whatsapp") need("phone", "Enter WhatsApp number");
});
export type LogisticsData = z.infer<typeof logisticsSchema>;
export type LogisticsRecord = { id: string; letter_id: string; direction: "incoming" | "outgoing"; data: LogisticsData; actor_name: string; created_at: string; receipt_token: string | null; receipt_number: string | null };
export type DeliverySlip = { receipt_number: string; receipt_token?: string | null; direction: "incoming" | "outgoing"; title: string; party: string; external_reference: string; letter_number: string | null; reference_number: string | null; data: LogisticsData; actor_name: string; created_at: string };