import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { paperBlueprint, VALID_TOPICS } from "./rules";

async function assertAdmin(context: { supabase: SupabaseClient<Database>; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!isAdmin) throw new Error("Admin access required");
}

const questionInputSchema = z.object({
  category: z.enum(["school", "ug", "pg", "diploma", "competitive"]),
  level: z.string().trim().min(1).max(120),
  topic: z.string().refine((v) => VALID_TOPICS.has(v), "Invalid blueprint topic"),
  subject: z.string().min(1).max(80),
  question_en: z.string().min(3).max(1000),
  question_hi: z.string().min(1).max(1000),
  options_en: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1), z.string().min(1)]),
  options_hi: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1), z.string().min(1)]),
  correct_option: z.number().int().min(0).max(3),
  source: z.string().max(160).default(""),
  rationale: z.string().max(500).default(""),
});

export const adminListExamQuestions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("exam_question_bank")
      .select("id, question_code, category, level, topic, subject, question_en, question_hi, options_en, options_hi, correct_option, source, rationale, review_status, created_at")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const blueprintCounts = paperBlueprint.map((bp) => ({
      ...bp,
      approved: rows.filter((r) => r.topic === bp.topic && r.review_status === "approved").length,
      total: rows.filter((r) => r.topic === bp.topic).length,
    }));
    return { rows, blueprintCounts };
  });

export const adminBulkInsertQuestions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ items: z.array(questionInputSchema).min(1).max(200) }).parse(v))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const stamp = Date.now().toString(36).toUpperCase();
    const payload = data.items.map((item, idx) => ({
      question_code: `Q-${stamp}-${String(idx + 1).padStart(3, "0")}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      category: item.category,
      level: item.level,
      topic: item.topic,
      subject: item.subject,
      question_en: item.question_en,
      question_hi: item.question_hi,
      options_en: item.options_en,
      options_hi: item.options_hi,
      correct_option: item.correct_option,
      source: item.source,
      rationale: item.rationale,
      review_status: "approved",
    }));
    const { data: inserted, error } = await supabaseAdmin.from("exam_question_bank").insert(payload).select("id");
    if (error) throw new Error(error.message);
    return { inserted: inserted?.length ?? 0 };
  });

export const adminDeleteExamQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("exam_question_bank").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminListExamAttempts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("practice_exam_results")
      .select("id, candidate_id, registration_reference, exam_mode, score, total_questions, correct_answers, wrong_answers, unanswered_questions, penalty_marks, elapsed_seconds, auto_submitted, submission_reason, proctoring_evidence, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return { rows: data ?? [] };
  });

export const adminGetProctoringProofUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ path: z.string().min(5).max(300) }).parse(v))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage.from("proctoring").createSignedUrl(data.path, 300);
    if (error || !signed) throw new Error("Could not load proof file");
    return { url: signed.signedUrl };
  });