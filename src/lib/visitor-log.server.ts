import { getRequestHeader } from "@tanstack/react-start/server";

/**
 * Links the visitor's IP to the form they just submitted, so their visit log is deleted once that
 * registration's payment is verified (database triggers call visitor_log_clear). Best-effort: never blocks a form.
 */
export async function linkVisitorToForm(form: string, ...references: (string | null | undefined)[]) {
  try {
    const ip = getRequestHeader("cf-connecting-ip")?.trim().slice(0, 64);
    const refs = references.filter((r): r is string => Boolean(r && r.trim()));
    if (!ip || !refs.length) return;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("visitor_form_links").upsert(refs.map(reference => ({ ip, form, reference })), { onConflict: "ip,form,reference", ignoreDuplicates: true });
  } catch (e) {
    console.error("[visitor-log] link failed", e instanceof Error ? e.message : e);
  }
}
