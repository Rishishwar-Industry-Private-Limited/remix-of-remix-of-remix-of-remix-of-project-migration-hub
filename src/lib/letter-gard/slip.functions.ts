import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { DeliverySlip, LogisticsData } from "./logistics";
export const getPublicDeliverySlip = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).parse(v))
  .handler(async ({ data }): Promise<DeliverySlip | null> => {
    const { limitSubmission } = await import("@/lib/submissions.server");
    await limitSubmission("delivery-slip", { ipOnly: true });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin.from("letter_gard_logistics")
      .select("direction,data,receipt_number,actor_name,created_at,letter_gard_letters!inner(title,party,external_reference,letter_number,reference_number,status,deleted_at)")
      .eq("receipt_token", data.token).maybeSingle();
    if (error) throw new Error("Slip unavailable. Please try again.");
    if (!row) return null;
    const l = row.letter_gard_letters;
    if (l.deleted_at || l.status === "revoked") return null;
    const details = row.data as unknown as LogisticsData;
    // Internal remarks and proof references stay staff-only, even with a recipient link.
    return { receipt_number: row.receipt_number || "", receipt_token: data.token, direction: row.direction === "incoming" ? "incoming" : "outgoing", title: l.title, party: l.party, external_reference: l.external_reference, letter_number: l.letter_number, reference_number: l.reference_number, data: { ...details, notes: "", proof: "" }, actor_name: row.actor_name, created_at: row.created_at };
  });