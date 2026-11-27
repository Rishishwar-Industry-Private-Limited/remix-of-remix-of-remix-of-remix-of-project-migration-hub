import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
export const verifyPublicLetter = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    z
      .object({
        letter: z.string().trim().min(4).max(100),
        reference: z.string().trim().min(4).max(100),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(v),
  )
  .handler(
    async ({
      data,
    }): Promise<{
      letter_number: string;
      reference_number: string;
      issue_date: string;
      status: string;
      category: string;
      letter_type: string;
      expired: boolean;
      document: string | null;
    } | null> => {
      const { limitSubmission } = await import("@/lib/submissions.server");
      await limitSubmission("letter-verify", { ipOnly: true });
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row, error } = await (
        supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient
      )
        .from("letter_gard_letters")
        .select("id,direction,title,category,letter_type,party,department,issue_date,release_date,received_date,external_reference,content,status,letter_number,reference_number,created_by,approved_by,approved_at,created_at,note,dispatch_mode,dispatched_at,valid_until,offer_snapshot,signatory_id,recipient_address,salutation,closing_text,cc,enclosures,verifier_name,verifier_designation,verifier_email,verifier_phone,verifier_signature_text,verifier_signature_image,verifier_stamp_image,verification_hash,letter_details,revision,deleted_at")
        .eq("direction", "outgoing")
        .eq("letter_number", data.letter)
        .eq("reference_number", data.reference)
        .eq("issue_date", data.date)
        .in("status", ["approved", "revoked"])
        .is("deleted_at", null)
        .maybeSingle();
      if (error)
        throw new Error("Letter verification is unavailable right now. Please try again later.");
      if (!row) return null;
      return {
        letter_number: String(row["letter_number"]),
        reference_number: String(row["reference_number"]),
        issue_date: String(row["issue_date"]),
        status: String(row["status"]),
        category: String(row["category"]),
        letter_type: String(row["letter_type"]),
        expired: Boolean(
          row["valid_until"] && String(row["valid_until"]) < new Date().toISOString().slice(0, 10),
        ),
        document: row["status"] === "approved" && (!row["release_date"] || String(row["release_date"]) <= new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())) ? JSON.stringify({ ...row, created_by: "", approved_by: null, note: "", letter_details: {} }) : null,
      };
    },
  );
export const verifyPublicAffiliation = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    z
      .object({
        group: z.enum(["investors", "mentors", "startups", "businesses", "team"]),
        name: z.string().trim().min(2).max(160),
      })
      .parse(v),
  )
  .handler(async ({ data }): Promise<{ name: string; group: string } | null> => {
    const { limitSubmission } = await import("@/lib/submissions.server");
    await limitSubmission("affiliation-verify", { ipOnly: true });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("people_profiles")
      .select("name,person_group")
      .eq("person_group", data.group)
      .eq("name", data.name)
      .limit(1);
    if (error) throw new Error("Verification is unavailable right now. Please try again later.");
    const row = rows?.[0];
    return row ? { name: row.name, group: row.person_group } : null;
  });
