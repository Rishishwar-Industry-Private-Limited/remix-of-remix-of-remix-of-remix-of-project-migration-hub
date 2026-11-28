import { paymentAllowsExam } from "./rules";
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

export async function verifyExamToken(token: string) {
  const [scope, id, expires, sig] = token.split(".");
  if (scope !== "exam" || !id || !expires || !sig || (!Number.isFinite(Number(expires)) || Number(expires) < Date.now())) return null;
  if ((await signPayload(`${scope}.${id}.${expires}`)) !== sig) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("education_support_registrations")
    .select("id, ack_number, registration_id, student_name, payment_status, status, student_category, current_class, course_name, education_sector, application_type")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    application: data,
    reference: data.ack_number ?? data.registration_id ?? "",
    studentName: data.student_name ?? "Applicant",
    paymentVerified: paymentAllowsExam(data.payment_status),
    paymentStatus: data.payment_status,
  };
}

