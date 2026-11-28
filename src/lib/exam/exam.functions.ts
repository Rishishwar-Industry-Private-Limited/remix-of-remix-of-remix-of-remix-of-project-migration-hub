import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { calculateScore, EXAM_RULES, optionInLanguage, paperBlueprint, type ExamMode, type ExamQuestionItem, type QuestionTopic } from "./rules";

const encoder = new TextEncoder();
async function signPayload(payload: string) {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("Exam signing is unavailable.");
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createExamToken(candidateId: string) {
  const expires = Date.now() + 6 * 60 * 60 * 1000; // 6 hours
  const payload = `exam.${candidateId}.${expires}`;
  return `${payload}.${await signPayload(payload)}`;
}

async function verifyExamToken(token: string) {
  const [scope, id, expires, sig] = token.split(".");
  if (scope !== "exam" || !id || !expires || !sig || (!Number.isFinite(Number(expires)) || Number(expires) < Date.now())) return null;
  if ((await signPayload(`${scope}.${id}.${expires}`)) !== sig) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("education_support_registrations")
    .select("id, ack_number, registration_id, student_name, payment_status, status")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    reference: data.ack_number ?? data.registration_id ?? "",
    studentName: data.student_name ?? "Applicant",
    paymentVerified: data.payment_status === "paid",
    paymentStatus: data.payment_status,
  };
}

export type SavedExamSummary = {
  id: string;
  exam_mode: ExamMode;
  score: number;
  total_questions: number;
  correct_answers: number;
  wrong_answers: number;
  unanswered_questions: number;
  penalty_marks: number;
  elapsed_seconds: number;
  auto_submitted: boolean;
  submission_reason: string;
  created_at: string;
  topic_stats: { topic: string; correct: number; wrong: number; unanswered: number }[];
};

export type CandidateExamState = {
  candidateId: string;
  reference: string;
  studentName: string;
  paymentVerified: boolean;
  mockResult: SavedExamSummary | null;
  finalResult: SavedExamSummary | null;
};

export const getCandidateExamDashboard = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: z.string().min(10).max(250) }).parse(v))
  .handler(async ({ data }): Promise<{ error: string | null; state: CandidateExamState | null }> => {
    setResponseHeader("Cache-Control", "no-store");
    const candidate = await verifyExamToken(data.token);
    if (!candidate) return { error: "Session expired. Please open your application again.", state: null };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin
      .from("practice_exam_results")
      .select("id, exam_mode, score, total_questions, correct_answers, wrong_answers, unanswered_questions, penalty_marks, elapsed_seconds, auto_submitted, submission_reason, created_at, topic_stats")
      .eq("candidate_id", candidate.id)
      .order("created_at", { ascending: false });

    const toSummary = (r: NonNullable<typeof rows>[number]): SavedExamSummary => ({
      id: r.id,
      exam_mode: r.exam_mode === "final" ? "final" : "mock",
      score: Number(r.score),
      total_questions: r.total_questions,
      correct_answers: r.correct_answers,
      wrong_answers: r.wrong_answers,
      unanswered_questions: r.unanswered_questions,
      penalty_marks: Number(r.penalty_marks),
      elapsed_seconds: r.elapsed_seconds,
      auto_submitted: r.auto_submitted,
      submission_reason: r.submission_reason,
      created_at: r.created_at,
      topic_stats: Array.isArray(r.topic_stats) ? (r.topic_stats as SavedExamSummary["topic_stats"]) : [],
    });

    const list = (rows ?? []).map(toSummary);
    return {
      error: null,
      state: {
        candidateId: candidate.id,
        reference: candidate.reference,
        studentName: candidate.studentName,
        paymentVerified: candidate.paymentVerified,
        mockResult: list.find((r) => r.exam_mode === "mock") ?? null,
        finalResult: list.find((r) => r.exam_mode === "final") ?? null,
      },
    };
  });

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

export type PublicExamQuestion = {
  id: string;
  topic: QuestionTopic;
  subject: string;
  text: string;
  hindi: string;
  options_en: [string, string, string, string];
  options_hi: [string, string, string, string];
};

export const loadExamPaper = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: z.string().min(10).max(250), mode: z.enum(["mock", "final"]) }).parse(v))
  .handler(async ({ data }): Promise<{ error: string | null; questions: PublicExamQuestion[] }> => {
    setResponseHeader("Cache-Control", "no-store");
    const candidate = await verifyExamToken(data.token);
    if (!candidate) return { error: "Session expired. Please sign in again from My Application.", questions: [] };
    if (!candidate.paymentVerified) {
      return { error: "Exam access is enabled only after your Education Support fee payment is verified.", questions: [] };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await supabaseAdmin
      .from("practice_exam_results")
      .select("id")
      .eq("candidate_id", candidate.id)
      .eq("exam_mode", data.mode)
      .maybeSingle();
    if (existing) {
      return { error: `You have already completed your ${data.mode === "mock" ? "Mock Exam" : "Final Exam"}.`, questions: [] };
    }

    const { data: bankRows } = await supabaseAdmin
      .from("exam_question_bank")
      .select("id, topic, subject, question_en, question_hi, options_en, options_hi, correct_option, source, rationale")
      .eq("review_status", "approved")
      .limit(500);

    const dbPool: ExamQuestionItem[] = (bankRows ?? []).map((r) => ({
      id: `db:${r.id}`,
      topic: r.topic as QuestionTopic,
      subject: r.subject,
      text: r.question_en,
      hindi: r.question_hi,
      options_en: r.options_en as [string, string, string, string],
      options_hi: r.options_hi as [string, string, string, string],
      correct: r.correct_option,
      source: r.source,
      explanation: r.rationale,
    }));

    const { practiceQuestions } = await import("./practice-questions.server");
    const fallbackPool: ExamQuestionItem[] = practiceQuestions.map((q) => ({
      id: `std:${q.id}`,
      topic: q.topic,
      subject: q.subject,
      text: q.text,
      hindi: q.hindi,
      options_en: [q.options[0]!, q.options[1]!, q.options[2]!, q.options[3]!],
      options_hi: [optionInLanguage(q.options[0]!, "hi"), optionInLanguage(q.options[1]!, "hi"), optionInLanguage(q.options[2]!, "hi"), optionInLanguage(q.options[3]!, "hi")],
      correct: q.correct,
      source: q.source,
      explanation: q.explanation,
    }));

    const selected: ExamQuestionItem[] = [];
    for (const bp of paperBlueprint) {
      const fromDb = shuffle(dbPool.filter((q) => q.topic === bp.topic)).slice(0, bp.count);
      selected.push(...fromDb);
      const needed = bp.count - fromDb.length;
      if (needed > 0) {
        const fromFallback = shuffle(fallbackPool.filter((q) => q.topic === bp.topic)).slice(0, needed);
        selected.push(...fromFallback);
      }
    }

    return {
      error: null,
      questions: shuffle(selected).map(({ id, topic, subject, text, hindi, options_en, options_hi }) => ({
        id, topic, subject, text, hindi, options_en, options_hi,
      })),
    };
  });

const evidenceSchema = z.object({
  kind: z.enum(["photo", "faces", "sound", "mic-sample", "key"]),
  path: z.string().max(300).optional(),
  note: z.string().max(240),
  at: z.string().max(60),
});

export const submitExamAttempt = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    z.object({
      token: z.string().min(10).max(250),
      attemptId: z.string().uuid(),
      mode: z.enum(["mock", "final"]),
      questionIds: z.array(z.string().min(3).max(80)).min(1).max(200),
      answers: z.array(z.object({ questionId: z.string(), selectedOption: z.number().int().min(0).max(3) })).max(200),
      primaryLanguage: z.enum(["hi", "en"]),
      secondaryLanguage: z.enum(["hi", "en"]),
      elapsedSeconds: z.number().int().min(0).max(7200),
      autoSubmitted: z.boolean(),
      submissionReason: z.string().max(300),
      penaltyMarks: z.number().min(0).max(100),
      evidence: z.array(evidenceSchema).max(40).default([]),
    }).parse(v),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const candidate = await verifyExamToken(data.token);
    if (!candidate) return { error: "Session expired.", result: null };
    if (!candidate.paymentVerified) return { error: "Payment verification required.", result: null };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const dbIds = data.questionIds.filter((id) => id.startsWith("db:")).map((id) => id.slice(3));
    const dbMap = new Map<string, { topic: string; correct: number }>();
    if (dbIds.length) {
      const { data: rows } = await supabaseAdmin.from("exam_question_bank").select("id, topic, correct_option").in("id", dbIds);
      for (const r of rows ?? []) dbMap.set(`db:${r.id}`, { topic: r.topic, correct: r.correct_option });
    }
    const { practiceQuestions } = await import("./practice-questions.server");
    const stdMap = new Map<string, { topic: string; correct: number }>();
    for (const q of practiceQuestions) stdMap.set(`std:${q.id}`, { topic: q.topic, correct: q.correct });

    const questionSet = new Set(data.questionIds);
    const answerSet = new Set(data.answers.map((a) => a.questionId));
    if (questionSet.size !== 50 || data.questionIds.length !== 50 || answerSet.size !== data.answers.length ||
        data.answers.some((a) => !questionSet.has(a.questionId)) || data.primaryLanguage === data.secondaryLanguage ||
        data.questionIds.some((id) => !dbMap.has(id) && !stdMap.has(id)) ||
        paperBlueprint.some((bp) => data.questionIds.filter((id) => (dbMap.get(id) ?? stdMap.get(id))?.topic === bp.topic).length !== bp.count)) {
      return { error: "Question paper or answers are invalid.", result: null };
    }
    const ansMap = new Map(data.answers.map((a) => [a.questionId, a.selectedOption]));
    const topics = Object.fromEntries(paperBlueprint.map((b) => [b.topic, { topic: b.topic, correct: 0, wrong: 0, unanswered: 0 }])) as Record<string, { topic: string; correct: number; wrong: number; unanswered: number }>;
    let correct = 0;
    let wrong = 0;
    for (const qid of data.questionIds) {
      const meta = dbMap.get(qid) ?? stdMap.get(qid);
      if (!meta) continue;
      const t = topics[meta.topic] ?? (topics[meta.topic] = { topic: meta.topic, correct: 0, wrong: 0, unanswered: 0 });
      const chosen = ansMap.get(qid);
      if (chosen === undefined) t.unanswered++;
      else if (chosen === meta.correct) { correct++; t.correct++; }
      else { wrong++; t.wrong++; }
    }

    const scored = calculateScore(correct, wrong, data.questionIds.length, data.penaltyMarks);
    const topicStats = Object.values(topics);

    const { data: inserted, error } = await supabaseAdmin
      .from("practice_exam_results")
      .insert({
        attempt_id: data.attemptId,
        candidate_id: candidate.id,
        registration_reference: candidate.reference,
        exam_mode: data.mode,
        paper_code: `ROES-${data.mode.toUpperCase()}`,
        primary_language: data.primaryLanguage,
        secondary_language: data.secondaryLanguage,
        total_questions: data.questionIds.length,
        correct_answers: scored.correct,
        wrong_answers: scored.wrong,
        unanswered_questions: scored.unanswered,
        penalty_marks: scored.penalty,
        score: scored.score,
        topic_stats: topicStats,
        answers: data.answers,
        proctoring_evidence: data.evidence,
        elapsed_seconds: data.elapsedSeconds,
        auto_submitted: data.autoSubmitted,
        submission_reason: data.submissionReason,
      })
      .select("id, created_at")
      .single();

    if (error) {
      return { error: "Result could not be saved. Please try again.", result: null };
    }

    return {
      error: null,
      result: {
        id: inserted?.id ?? data.attemptId,
        exam_mode: data.mode,
        score: scored.score,
        total_questions: data.questionIds.length,
        correct_answers: scored.correct,
        wrong_answers: scored.wrong,
        unanswered_questions: scored.unanswered,
        penalty_marks: scored.penalty,
        elapsed_seconds: data.elapsedSeconds,
        auto_submitted: data.autoSubmitted,
        submission_reason: data.submissionReason,
        created_at: inserted?.created_at ?? new Date().toISOString(),
        topic_stats: topicStats,
      } satisfies SavedExamSummary,
    };
  });

export const uploadProctoringEvidence = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    z.object({
      token: z.string().min(10).max(250),
      sessionId: z.string().regex(/^[a-zA-Z0-9-]{8,64}$/),
      kind: z.enum(["photo", "mic-sample", "sound", "faces"]),
      mime: z.enum(["image/jpeg", "audio/webm", "audio/ogg", "audio/mp4"]),
      base64: z.string().min(10).max(4_000_000),
    }).parse(v),
  )
  .handler(async ({ data }) => {
    const candidate = await verifyExamToken(data.token);
    if (!candidate || !candidate.paymentVerified) return { ok: false, path: "" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bytes = Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0));
    const ext = data.mime === "image/jpeg" ? "jpg" : data.mime.split("/")[1];
    const path = `${candidate.id}/${data.sessionId}/${Date.now()}-${data.kind}.${ext}`;
    const up = await supabaseAdmin.storage.from("proctoring").upload(path, bytes, { contentType: data.mime });
    if (up.error) return { ok: false, path: "" };
    return { ok: true, path };
  });