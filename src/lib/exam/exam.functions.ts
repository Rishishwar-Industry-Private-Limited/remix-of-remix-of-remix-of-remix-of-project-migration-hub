import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { calculateScore, EXAM_RULES, optionInLanguage, paperBlueprint, type ExamMode, type ExamQuestionItem, type QuestionTopic } from "./rules";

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
  examCategory: ReturnType<typeof import("./scholarship").applicationExam>;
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
    const { verifyExamToken } = await import("./session.server");
    const candidate = await verifyExamToken(data.token);
    if (!candidate) return { error: "Session expired. Please open your application again.", state: null };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { recoverEndedExams } = await import("./recovery.server");
    await recoverEndedExams(candidate.id);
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
        examCategory: (await import("./scholarship")).applicationExam(candidate.application),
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
    const left = copy[i]; const right = copy[j];
    if (left !== undefined && right !== undefined) { copy[i] = right; copy[j] = left; }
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
  .handler(async ({ data }): Promise<{ error: string | null; questions: PublicExamQuestion[]; sessionId?: string; deadline?: string; startedAt?: string; faceWarnings?: number; soundWarnings?: number; keyWarnings?: number; savedAnswers?: { questionId:string; selectedOption:number }[] }> => {
    setResponseHeader("Cache-Control", "no-store");
    const { verifyExamToken } = await import("./session.server");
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
      .eq("category", candidate.application.student_category)
      .eq("level", candidate.application.student_category === "school" ? candidate.application.current_class ?? "" : candidate.application.course_name ?? "")
      .limit(500);

    const { data: prior } = await supabaseAdmin.from("exam_sessions").select("*").eq("candidate_id", candidate.id).eq("exam_mode", data.mode).maybeSingle();
    if (prior) {
      if (prior.submission_reason || new Date(prior.deadline).getTime() <= Date.now()) {
        return { error: "This exam session has ended. Open My Application to check your result.", questions: [] };
      }
      return { error: null, questions: prior.questions as PublicExamQuestion[], sessionId: prior.id, deadline: prior.deadline, startedAt: prior.started_at, faceWarnings: prior.face_warnings, soundWarnings: prior.sound_warnings, keyWarnings: prior.key_warnings, savedAnswers: prior.answers as {questionId:string;selectedOption:number}[] };
    }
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
    const fallbackPool: ExamQuestionItem[] = (candidate.application.student_category === "school" && ["9", "10"].includes(candidate.application.current_class ?? "") ? practiceQuestions : []).map((q) => ({
      id: `std:${q.id}`,
      topic: q.topic,
      subject: q.subject,
      text: q.text,
      hindi: q.hindi,
      options_en: [(q.options[0] ?? ""), (q.options[1] ?? ""), (q.options[2] ?? ""), (q.options[3] ?? "")],
      options_hi: [optionInLanguage((q.options[0] ?? ""), "hi"), optionInLanguage((q.options[1] ?? ""), "hi"), optionInLanguage((q.options[2] ?? ""), "hi"), optionInLanguage((q.options[3] ?? ""), "hi")],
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

    if (selected.length !== EXAM_RULES.questions) return { error: "Your registered category paper is not ready yet. Please contact the exam administrator.", questions: [] };
    const publicQuestions = shuffle(selected).map(({ id, topic, subject, text, hindi, options_en, options_hi }) => ({ id, topic, subject, text, hindi, options_en, options_hi }));
    const answerKey = selected.map((q) => ({ id: q.id, topic: q.topic, correct: q.correct }));
    const { data: session, error: sessionError } = await supabaseAdmin.from("exam_sessions").insert({ candidate_id: candidate.id, exam_mode: data.mode, questions: publicQuestions, answer_key: answerKey }).select("*").single();
    if (sessionError || !session) return { error: "Exam session could not be started. Please retry.", questions: [] };
    return { error: null, questions: publicQuestions, sessionId: session.id, deadline: session.deadline, startedAt: session.started_at, faceWarnings: 0, soundWarnings: 0, keyWarnings: 0 };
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
    const { verifyExamToken } = await import("./session.server");
    const candidate = await verifyExamToken(data.token);
    if (!candidate) return { error: "Session expired.", result: null };
    if (!candidate.paymentVerified) return { error: "Payment verification required.", result: null };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: session } = await supabaseAdmin.from("exam_sessions").select("*").eq("id", data.attemptId).eq("candidate_id", candidate.id).eq("exam_mode", data.mode).maybeSingle();
    if (!session) return { error: "Invalid exam session.", result: null };
    const { data: existing } = await supabaseAdmin.from("practice_exam_results").select("*").eq("attempt_id", session.id).maybeSingle();
    if (existing) return { error: null, result: existing as unknown as SavedExamSummary };
    const metas = session.answer_key as { id: string; topic: string; correct: number }[];
    const dbMap = new Map(metas.map((q) => [q.id, q]));
    const stdMap = dbMap;
    const questionSet = new Set(metas.map((q) => q.id));
    if (data.questionIds.length !== questionSet.size || new Set(data.questionIds).size !== questionSet.size || data.questionIds.some((id) => !questionSet.has(id)) || new Set(data.answers.map((a) => a.questionId)).size !== data.answers.length || data.answers.some((a) => !questionSet.has(a.questionId)) || data.primaryLanguage === data.secondaryLanguage) return { error: "Invalid exam answers.", result: null };
    const reason = session.submission_reason || (new Date(session.deadline).getTime() <= Date.now() ? "Exam time completed." : data.submissionReason);
    const forced = Boolean(session.submission_reason) || new Date(session.deadline).getTime() <= Date.now();
    const { data: evidence } = await supabaseAdmin.from("exam_evidence").select("kind,path,note,created_at,mime").eq("session_id", session.id).order("created_at").limit(200);
    const effectiveAnswers = forced ? session.answers as {questionId:string;selectedOption:number}[] : data.answers;
    const ansMap = new Map(effectiveAnswers.map((a) => [a.questionId, a.selectedOption]));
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

    const scored = calculateScore(correct, wrong, data.questionIds.length, 0);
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
        answers: effectiveAnswers,
        proctoring_evidence: evidence ?? [],
        elapsed_seconds: Math.min(7200, Math.max(0, Math.round((Date.now() - new Date(session.started_at).getTime()) / 1000))),
        auto_submitted: forced || data.autoSubmitted,
        submission_reason: reason,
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
        elapsed_seconds: Math.min(7200, Math.max(0, Math.round((Date.now() - new Date(session.started_at).getTime()) / 1000))),
        auto_submitted: forced || data.autoSubmitted,
        submission_reason: reason,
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
    const { verifyExamToken } = await import("./session.server");
    const candidate = await verifyExamToken(data.token);
    if (!candidate || !candidate.paymentVerified) return { ok: false, path: "" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: session } = await supabaseAdmin.from("exam_sessions").select("id").eq("id", data.sessionId).eq("candidate_id", candidate.id).maybeSingle();
    if (!session) return { ok: false, path: "" };
    const bytes = Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0));
    const ext = data.mime === "image/jpeg" ? "jpg" : data.mime.split("/")[1];
    const path = `${candidate.id}/${data.sessionId}/${Date.now()}-${data.kind}.${ext}`;
    const up = await supabaseAdmin.storage.from("proctoring").upload(path, bytes, { contentType: data.mime });
    if (up.error) return { ok: false, path: "" };
    const { error: evidenceError } = await supabaseAdmin.from("exam_evidence").insert({ session_id: session.id, kind: data.kind, path, mime: data.mime, note: `${data.kind} captured` });
    if (evidenceError) return { ok: false, path: "" };
    return { ok: true, path };
  });
export const recordExamSignal = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: z.string().max(250), sessionId: z.string().uuid(), eventId: z.string().uuid(), kind: z.enum(["faces","sound","key","device","hidden","fullscreen","blur"]), note: z.string().min(1).max(240) }).parse(v))
  .handler(async ({ data }) => {
    const { verifyExamToken } = await import("./session.server");
    const candidate = await verifyExamToken(data.token);
    if (!candidate || !candidate.paymentVerified) throw new Error("Exam access denied");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: session } = await supabaseAdmin.from("exam_sessions").select("id").eq("id", data.sessionId).eq("candidate_id", candidate.id).maybeSingle();
    if (!session) throw new Error("Invalid exam session");
    const { data: signal, error } = await supabaseAdmin.rpc("exam_record_signal", { _session: session.id, _event: data.eventId, _kind: data.kind, _note: data.note });
    if (error) throw new Error("Could not record exam warning");
    return signal as { deadline: string; faceWarnings: number; soundWarnings: number; keyWarnings: number; action: string; penaltySeconds: number; nextWarningAt: string | null };
  });

export const saveExamProgress = createServerFn({ method: "POST" })
 .inputValidator((v: unknown) => z.object({ token: z.string().max(250), sessionId: z.string().uuid(), answers: z.array(z.object({questionId:z.string(), selectedOption:z.number().int().min(0).max(3)})).max(50) }).parse(v))
 .handler(async ({data}) => {
  const {verifyExamToken}=await import("./session.server"); const candidate=await verifyExamToken(data.token);
  if (!candidate?.paymentVerified) throw new Error("Exam access denied");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const {data: session}=await supabaseAdmin.from("exam_sessions").select("id,answer_key,deadline,submission_reason").eq("id",data.sessionId).eq("candidate_id",candidate.id).maybeSingle();
  if(!session || session.submission_reason || new Date(session.deadline).getTime()<=Date.now()) return {ok:false};
  const ids=new Set((session.answer_key as {id:string}[]).map(q=>q.id));
  if(data.answers.some(a=>!ids.has(a.questionId))) throw new Error("Invalid answers");
  const {error}=await supabaseAdmin.from("exam_sessions").update({answers:data.answers}).eq("id",session.id).eq("submission_reason","").gt("deadline",new Date().toISOString());
  return {ok:!error};
 });
