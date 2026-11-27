import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Jury / Ventures desk: a 10-minute link to an applicant's pitch deck PDF. */
export const getPitchDeckUrl = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ applicationId: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }) => {
    const { data: ok, error } = await context.supabase.rpc("pitch_can_score");
    if (error || ok !== true) throw new Error("Ventures desk or jury access required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: app } = await supabaseAdmin.from("registration_applications").select("document_path, category").eq("id", data.applicationId).maybeSingle();
    if (!app?.document_path || !["funding", "prototype"].includes(app.category)) throw new Error("No pitch deck was uploaded with this application.");
    const { data: signed, error: signErr } = await supabaseAdmin.storage.from("registration-documents").createSignedUrl(app.document_path, 600);
    if (signErr || !signed) throw new Error("The pitch deck could not be opened. Try again.");
    return { url: signed.signedUrl };
  });
