import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const listScholarshipLetters = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!admin) throw new Error("Admin access required");
  const { data, error } = await context.supabase.from("exam_scholarship_letters").select("*, letter_gard_letters(status,letter_number,reference_number)").order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return data ?? [];
});
export const saveScholarshipLetter = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), title: z.string().min(1).max(250), content: z.string().min(3).max(90000), terms: z.string().max(5000), approve: z.boolean() }).parse(v))
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("exam_save_scholarship_letter", { _id: data.id, _title: data.title, _content: data.content, _terms: data.terms, _approve: data.approve });
    if (error) throw new Error(error.message);
    return id;
  });
export const applicantScholarshipLetter = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: z.string().max(250) }).parse(v))
  .handler(async ({ data }): Promise<{ status: string; letter: string | null }> => {
    setResponseHeader("Cache-Control", "no-store");
    const { verifyExamToken } = await import("./session.server");
    const candidate = await verifyExamToken(data.token);
    if (!candidate?.paymentVerified) throw new Error("Applicant access required");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: draft } = await supabaseAdmin.from("exam_scholarship_letters").select("letter_id").eq("candidate_id", candidate.id).limit(1).maybeSingle();
    if (!draft) return { status: "none", letter: null };
    if (!draft.letter_id) return { status: "pending", letter: null };
    const { data: letter } = await supabaseAdmin.from("letter_gard_letters").select("*").eq("id", draft.letter_id).eq("status", "approved").is("deleted_at", null).maybeSingle();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    if (!letter || (letter.release_date && letter.release_date > today)) return { status: "pending", letter: null };
    return { status: "approved", letter: JSON.stringify({ ...letter, created_by: "", approved_by: null, note: "", letter_details: {} }) };
  });