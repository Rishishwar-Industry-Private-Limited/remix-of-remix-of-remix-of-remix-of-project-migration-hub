import { createServerFn } from "@tanstack/react-start";
import { applicantReceipt, phoneMatches, scholarshipPayment, summarisePayments, trackerInputSchema, trackerProgress, type ApplicantReceipt, type PaymentRow, type PaymentSummary, type TrackerStep } from "./tracker";
import { pitchRounds, pitchStatus, roundResult, type PitchScore } from "@/lib/ventures/pitch";
import { type SavedExamSummary } from "@/lib/exam/exam.functions";

export type TrackResult = {
  reference: string; programme: string; firstName: string; submittedOn: string;
  steps: TrackerStep[];
  jury: { round: string; result: "pass" | "fail" | "pending"; feedback: string[] }[];
  /** Funding / Prototype founders: which invited investors signed the NDA and opened the deck or video. */
  investors?: { investor: string; ndaSignedAt: string | null; deckOpenedAt: string | null; videoOpenedAt: string | null }[];
  /** Applicant portal: fee status and, once verified, the receipt details (shown only after reference + mobile match). */
  payment: PaymentSummary;
  receipt: ApplicantReceipt | null;
  /** Education Support applicants: exam portal access (payment-verified only) & saved Mock/Final results. */
  exam?: {
    category: ReturnType<typeof import("@/lib/exam/scholarship").applicationExam>;
    token: string;
    paymentVerified: boolean;
    mockResult: SavedExamSummary | null;
    finalResult: SavedExamSummary | null;
  };
};
const NOT_FOUND = "We couldn't find an application with this reference number and mobile number. Check both and try again.";
const first = (n: string | null | undefined) => String(n ?? "").trim().split(/\s+/)[0] ?? "";

/** Public status check: reference number + the mobile number used on the form. Shows only progress, never personal details. */
export const trackApplication = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => trackerInputSchema.parse(v))
  .handler(async ({ data }): Promise<TrackResult> => {
    const { limitSubmission } = await import("../submissions.server");
    await limitSubmission("application-tracker", { ipOnly: true, failOpen: true });
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const ref = data.reference;
    const payments = async (id: string, code: string) => {
      const { data: rows } = await db.from("programme_payments").select("status, amount_paise, provider_reference, bank_reference, paid_at, created_at").or(`application_id.eq.${id},provider_payment_id.eq.${code}`).order("created_at", { ascending: false });
      const list = (rows ?? []) as PaymentRow[];
      const { summary, paidRow } = summarisePayments(list);
      return { paid: summary.state === "paid", sent: summary.state === "checking", summary, paidRow };
    };
    const receiptOf = (reference: string, programme: string, name: string, p: Awaited<ReturnType<typeof payments>>) =>
      applicantReceipt({ reference, programme, name, payment: p.summary, transactionId: p.paidRow?.provider_reference ?? null, utr: p.paidRow?.bank_reference ?? null, paidOn: p.paidRow?.paid_at ?? p.paidRow?.created_at ?? null });

    const { data: young } = await db.from("young_innovators_registrations").select("id, application_code, student_name, guardian_phone, status, created_at").eq("application_code", ref).maybeSingle();
    if (young) {
      if (!phoneMatches(young.guardian_phone, data.phone)) throw new Error(NOT_FOUND);
      const p = await payments(young.id, young.application_code);
      return { reference: young.application_code, programme: "Young Innovators 2026", firstName: first(young.student_name), submittedOn: young.created_at, jury: [],
        payment: p.summary, receipt: receiptOf(young.application_code, "Young Innovators 2026", young.student_name, p),
        steps: trackerProgress({ paymentNeeded: true, paid: p.paid, paymentSent: p.sent, shortlisted: young.status === "approved", rejected: young.status === "rejected" }) };
    }

    const { data: reg } = await db.from("registration_applications").select("id, application_code, category, full_name, phone, status, created_at").eq("application_code", ref).maybeSingle();
    if (reg) {
      if (!phoneMatches(reg.phone, data.phone)) throw new Error(NOT_FOUND);
      const paid = reg.category === "funding" || reg.category === "prototype";
      const p = paid ? await payments(reg.id, reg.application_code) : null;
      let jury: TrackResult["jury"] = []; let shortlisted = reg.status === "approved"; let rejected = reg.status === "rejected";
      if (paid) {
        const { data: sc } = await db.from("pitch_scorecards").select("round, juror_id, problem, market, innovation, team, feedback").eq("application_id", reg.id);
        const scores = (sc ?? []) as PitchScore[];
        const st = pitchStatus(scores);
        shortlisted = shortlisted || st.shortlisted; rejected = rejected || st.rejected;
        jury = pitchRounds.map(r => ({ round: r.label, result: roundResult(scores, r.key).result, feedback: scores.filter(s => s.round === r.key && s.feedback.trim()).map(s => s.feedback.trim()) })).filter(j => j.result !== "pending");
      }
      let investors: TrackResult["investors"] = [];
      if (paid) {
        const { data: rooms } = await db.from("deal_room_access").select("id, investor_name, investor_firm, nda_signed_at").eq("application_id", reg.id).not("nda_signed_at", "is", null);
        if (rooms?.length) {
          const { data: ev } = await db.from("deal_room_events").select("access_id, action, created_at").in("access_id", rooms.map(r => r.id)).in("action", ["deck_opened", "video_opened"]).order("created_at");
          const firstOf = (id: string, action: string) => ev?.find(e => e.access_id === id && e.action === action)?.created_at ?? null;
          investors = rooms.map(r => ({ investor: r.investor_firm || r.investor_name, ndaSignedAt: r.nda_signed_at, deckOpenedAt: firstOf(r.id, "deck_opened"), videoOpenedAt: firstOf(r.id, "video_opened") }));
        }
      }
      const programme = reg.category === "funding" ? "Funding Programme" : reg.category === "prototype" ? "Prototype Funding" : `${reg.category[0]?.toUpperCase()}${reg.category.slice(1)} registration`;
      return { reference: reg.application_code, programme, firstName: first(reg.full_name), submittedOn: reg.created_at, jury, investors,
        payment: p?.summary ?? summarisePayments([], false).summary, receipt: p ? receiptOf(reg.application_code, programme, reg.full_name, p) : null,
        steps: trackerProgress({ paymentNeeded: paid, paid: p?.paid ?? false, paymentSent: p?.sent ?? false, shortlisted, rejected }) };
    }

    const { data: edu } = await db.from("education_support_registrations").select("id, ack_number, registration_id, student_name, mobile, whatsapp, guardian_mobile, payment_status, payment_reference, payment_bank_reference, payment_reference_at, registration_fee, status, created_at, student_category, current_class, course_name, education_sector, application_type").or(`ack_number.eq.${ref},registration_id.eq.${ref}`).limit(1).maybeSingle();
    if (edu) {
      if (![edu.mobile, edu.whatsapp, edu.guardian_mobile].some(m => phoneMatches(m, data.phone))) throw new Error(NOT_FOUND);
      const eduRef = edu.ack_number ?? edu.registration_id ?? ref; const eduPay = scholarshipPayment(edu.payment_status, edu.registration_fee);
      const { createExamToken } = await import("@/lib/exam/session.server");
      const examToken = await createExamToken(edu.id);
      const { recoverEndedExams } = await import("@/lib/exam/recovery.server");
      await recoverEndedExams(edu.id);
      const { data: examRows } = await db
        .from("practice_exam_results")
        .select("id, exam_mode, score, total_questions, correct_answers, wrong_answers, unanswered_questions, penalty_marks, elapsed_seconds, auto_submitted, submission_reason, created_at, topic_stats")
        .eq("candidate_id", edu.id)
        .order("created_at", { ascending: false });
      const toSummary = (r: NonNullable<typeof examRows>[number]): SavedExamSummary => ({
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
      const summaries = (examRows ?? []).map(toSummary);
      return { reference: eduRef, programme: "Education Support (Scholarship)", firstName: first(edu.student_name), submittedOn: edu.created_at, jury: [],
        payment: eduPay, receipt: applicantReceipt({ reference: eduRef, programme: "Education Support (Scholarship)", name: edu.student_name, payment: eduPay, transactionId: edu.payment_reference, utr: edu.payment_bank_reference, paidOn: edu.payment_reference_at ?? edu.created_at }),
        exam: {
          category: (await import("@/lib/exam/scholarship")).applicationExam(edu),
          token: examToken,
          paymentVerified: edu.payment_status === "paid",
          mockResult: summaries.find((s) => s.exam_mode === "mock") ?? null,
          finalResult: summaries.find((s) => s.exam_mode === "final") ?? null,
        },
        steps: trackerProgress({ paymentNeeded: true, paid: edu.payment_status === "paid", paymentSent: edu.payment_status === "reference_submitted", shortlisted: ["selected", "eligible"].includes(edu.status), rejected: ["not_eligible", "not_selected"].includes(edu.status) }) };
    }
    throw new Error(NOT_FOUND);
  });
