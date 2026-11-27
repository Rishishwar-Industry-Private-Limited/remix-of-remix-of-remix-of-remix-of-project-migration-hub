// Saves Education Support registrations to the database and the Google Sheet backup.
// If the database is unavailable, the sheet still receives the registration with a backup acknowledgement number.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { mobileDigits, applicationTypes, educationBasicSchema, educationCoreSchema, type ApplicationType, type EducationBasicValues, type EducationCoreValues, type EducationLookup, type EducationPrivateValues } from "./rules";
import { stateCodes } from "./numbering";
import { backupAckNumber, emptyRecord, formFieldKeys, istTimestamp, isBackupAck, UPDATE_PENDING, type FormFieldKey, type SheetRecord } from "./sheet";
import { applicationTypeChangeBlocker, editBlocker, paymentRequiredBlocker, type EditActor } from "./editing";
import { buildSheetRecord, dbRegistrationColumns, dbRowToSheetRecord, dbRowToValues, valuesToDbColumns, type DbRegistrationRow } from "./record-mapping";
import { kycKey } from "./kyc-key.server";
import { mergePaymentRefs } from "../payments/refs";
import { logFailure, referenceId, submissionFailure } from "../db-errors.server";
import { appendSheetRecords, findSheetRecord, readAllSheetRecords, upsertSheetRecord, writeSheetRows } from "./sheets.server";
import { CustomerIdentityError, withCustomerIdentity } from "../customer-identity/identity.server";

type Client = SupabaseClient<Database>;
type Row = DbRegistrationRow & { id: string };

/** An error whose message is meant for the visitor and must not trigger the backup path. */
export class VisitorError extends Error {}

/** The rate limit still applies, but a database problem in the limiter never blocks a response. */
async function safeLimit(key: string) {
  try { const { limitSubmission } = await import("../submissions.server"); await limitSubmission(key, { failOpen: true }); }
  catch (e) { if (e instanceof Error && /^Too many submissions/.test(e.message)) throw new VisitorError(e.message); logFailure("rpc", "consume_form_submission_limit", e); }
}
const dbNote = (now: Date) => `Database unavailable at ${istTimestamp(now)}; latest answers saved in this sheet`;

const NO_MATCH = "No registration matches these details. Please check your acknowledgement number or Registration ID, date of birth, state and mobile number.";

async function admin() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }
/** The scholarship fee the admin set for this application type (default fee when unset or unreadable). */
async function educationFee(type: string): Promise<number> {
  if (!(type in applicationTypes)) return 0;
  const [{ educationPaymentKey }, { currentFee }] = await Promise.all([import("../payment-options"), import("../fees.server")]);
  return currentFee(educationPaymentKey(type as ApplicationType));
}
/** A registration keeps the fee it started with unless its application type changes. */
function keepFee(row: { application_type: string; registration_fee: number }, v: { applicationType: string }) {
  return row.application_type === v.applicationType && row.registration_fee > 0 ? { registration_fee: row.registration_fee } : {};
}
async function dbColumns(v: EducationCoreValues, now: Date) {
  return valuesToDbColumns(v, now, await educationFee(String(v.applicationType)));
}
async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
export const KYC_SETTINGS_MESSAGE = "Your bank and Aadhaar details could not be saved securely because this website's server settings are incomplete. Your payment ID and earlier steps are kept. Please contact the Foundation team with this reference.";
/**
 * The key that encrypts bank/Aadhaar text before it is stored. When the host has no EDUCATION_KYC_ENCRYPTION_KEY,
 * nothing is stored (never in plain text) and the log names the missing setting so the host can add it.
 */
export function requireKycSecret(env: Record<string, string | undefined> = process.env): string {
  const secret = kycKey(env);
  if (secret) return secret;
  const ref = referenceId();
  console.error(JSON.stringify({ level: "error", event: "config_missing", ref, variable: "EDUCATION_KYC_ENCRYPTION_KEY", operation: "encrypt bank/Aadhaar details", fix: "Add EDUCATION_KYC_ENCRYPTION_KEY to the server environment and redeploy" }));
  throw new VisitorError(`${KYC_SETTINGS_MESSAGE} Reference: ${ref}`);
}
async function encryptPrivate(p: EducationPrivateValues) {
  const { encryptDetails } = await import("./privacy.server");
  return encryptDetails({ bankHolder: p.bankHolder, bankName: p.bankName, bankAccount: p.bankAccount, bankIfsc: p.bankIfsc, aadhaarNumber: p.aadhaarNumber }, requireKycSecret());
}
async function bankLast4Of(ciphertext: string | null): Promise<string> {
  const secret = kycKey();
  if (!ciphertext || !secret) return "";
  try { const { decryptDetails } = await import("./privacy.server"); return (await decryptDetails(ciphertext, secret))["bankAccount"]?.slice(-4) ?? ""; } catch { return ""; }
}
async function coordinatorIdFor(client: Client, v: EducationCoreValues) {
  const code = v.withoutCoordinator ? "" : v.coordinatorCode.toUpperCase();
  if (!code) return null;
  const { data } = await client.from("coordinators").select("id").eq("referral_code", code).eq("active", true).maybeSingle();
  return data?.id ?? null;
}
const stateCodeOf = (state: string) => stateCodes.find(s => s.name.toLowerCase() === state.trim().toLowerCase())?.code ?? "00";
const random7 = () => crypto.getRandomValues(new Uint32Array(1))[0]! % 10_000_000;

/** Coordinator details for a referral code: RILOYD staff (BDE/BDM or CRM employee) first, then registered coordinators. */
export async function referralCoordinator(db: Client, rawCode: string): Promise<{ code: string; name: string; mobile: string; email: string; type: string } | null> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,40}$/.test(code)) return null;
  // A named referral link (e.g. one per college) belongs to the sales employee who made it: their details are the coordinator.
  const { data: named } = await db.from("referral_named_links").select("owner_id, active").eq("code", code).maybeSingle();
  if (named?.active) {
    const { data: member } = await db.from("crm_memberships").select("active").eq("user_id", named.owner_id).maybeSingle();
    if (member?.active) {
      const { data: profile } = await db.from("crm_employee_profiles").select("full_name, phone").eq("user_id", named.owner_id).maybeSingle();
      const { data: user } = await db.auth.admin.getUserById(named.owner_id);
      return { code, name: profile?.full_name ?? "", mobile: profile?.phone ?? "", email: user?.user?.email ?? "", type: "RILOYD Employee" };
    }
  }
  const staff = (await db.from("education_staff_access").select("user_id, referral_code").eq("active", true).ilike("referral_code", code)).data?.find(s => s.referral_code.toUpperCase() === code);
  const employee = staff ? null : (await db.from("crm_employee_profiles").select("user_id, employee_code").ilike("employee_code", code)).data?.find(e => e.employee_code.toUpperCase() === code);
  const userId = staff?.user_id ?? employee?.user_id;
  if (userId) {
    const { data: profile } = await db.from("crm_employee_profiles").select("full_name, phone").eq("user_id", userId).maybeSingle();
    const { data: user } = await db.auth.admin.getUserById(userId);
    return { code, name: profile?.full_name ?? "", mobile: profile?.phone ?? "", email: user?.user?.email ?? "", type: "RILOYD Employee" };
  }
  const { data: c } = await db.from("coordinators").select("full_name, phone, email").eq("active", true).eq("referral_code", code).maybeSingle();
  if (c) return { code, name: c.full_name, mobile: c.phone, email: c.email, type: "Other" };
  // Partner colleges / schools (MoU optional) share their own INST- code from the Institute portal.
  const { data: inst } = await db.from("hr_institutes").select("name, contact_name, phone, email, active").ilike("partner_code", code).maybeSingle();
  if (inst?.active) return { code, name: inst.name, mobile: inst.phone, email: inst.email, type: "Partner Institute" };
  // Volunteers share their own referral code; only active volunteers count.
  const { data: v } = await db.from("volunteers").select("full_name, mobile, email, status").eq("referral_code", code).maybeSingle();
  return v && v.status === "active" ? { code, name: v.full_name, mobile: v.mobile, email: v.email, type: "RILOYD Volunteer" } : null;
}

/** Full form values with empty strings for everything not yet entered. */
function withBlanks(values: Partial<Record<string, unknown>>): Record<FormFieldKey, string | boolean> {
  const v = emptyRecord().values;
  for (const k of formFieldKeys) { const x = values[k]; if (typeof x === "string" || typeof x === "boolean") v[k] = x; }
  v.nationality = v.nationality || "Indian";
  return v;
}

/** Step 1: save basic details and issue the acknowledgement number plus Registration ID at once (database first, Google Sheet always); payment stays "not done" until a payment ID is shared and verified. */
export async function startRegistration(basic: EducationBasicValues) {
  await safeLimit(basic.email);
  const now = new Date();
  const receiptHash = await sha256Hex(Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16)).join(""));
  const values = withBlanks(basic);
  let referral: Awaited<ReturnType<typeof referralCoordinator>> = null;
  let saved: { ack_number: string; registration_id: string | null; created_at: string } | null = null;
  let dbRef: string | undefined;
  try {
    const db = await admin();
    if (basic.coordinatorCode) {
      referral = await referralCoordinator(db, basic.coordinatorCode).catch(() => null);
      if (referral) Object.assign(values, { withoutCoordinator: false, coordinatorCode: referral.code, coordinatorName: referral.name, coordinatorMobile: referral.mobile, coordinatorEmail: referral.email, coordinatorType: referral.type });
    }
    const columns = await dbColumns(values as unknown as EducationCoreValues, now);
    saved = await withCustomerIdentity("education-support", { fullName: basic.studentName, email: basic.email, mobile: basic.mobile, forSomeoneElse: basic.forSomeoneElse, aadhaarNumber: basic.identityAadhaar, city: basic.district }, async () => {
      const { data, error } = await db.from("education_support_registrations").insert({
        ...columns, declarations: {}, guardian_consent_at: null, form_status: "started",
        coordinator_id: referral ? await coordinatorIdFor(db, values as unknown as EducationCoreValues) : null,
        receipt_token_hash: receiptHash,
      }).select("ack_number, registration_id, created_at").single();
      if (error || !data) throw error ?? new Error("No row returned");
      return { sourceId: data.registration_id ?? data.ack_number, value: data };
    });
  } catch (e) {
    if (e instanceof CustomerIdentityError) throw new VisitorError(e.message);
    dbRef = logFailure("insert (sheet backup follows)", "education_support_registrations", e).ref;
  }
  const ackNumber = saved?.ack_number ?? backupAckNumber(now, stateCodeOf(basic.state), random7());
  const fee = await educationFee(basic.applicationType);
  const record = buildSheetRecord(values, {
    ackNumber, submittedAt: istTimestamp(saved ? new Date(saved.created_at) : now), savedInDatabase: saved ? "Yes" : "Backup only", formStatus: "Started",
    fee: String(fee), declarations: "No", receiptHash, dbNote: saved ? "" : dbNote(now),
  });
  try { await appendSheetRecords([record]); }
  catch (e) {
    if (!saved) throw submissionFailure("Your registration could not be saved. Please try again in a few minutes.", "sheet backup append", "Google Sheet", e, dbRef);
    logFailure("sheet copy", "Google Sheet", e);
  }
  const { linkVisitorToForm } = await import("../visitor-log.server");
  await linkVisitorToForm("education-support", ackNumber, saved?.registration_id);
  return { ackNumber, registrationId: saved?.registration_id && saved.registration_id !== saved.ack_number ? saved.registration_id : null, createdAt: saved?.created_at ?? now.toISOString(), fee, applicationType: basic.applicationType as ApplicationType, values };
}

export async function savePaymentReference(data: { verify: EducationLookup; reference: string; bankReference: string }) {
  await safeLimit(`pay:${data.verify.ackNumber}`);
  const found = await locate(data.verify);
  const bad = new VisitorError("This registration could not be updated. Please contact the Foundation team with your acknowledgement number.");
  const locked = new VisitorError("Your payment ID / UTR is already saved and locked. If it is wrong, please contact the Foundation team.");
  const status = found.source === "database" ? found.row.payment_status : found.sheet.record.meta.paymentStatus;
  if (!["pending", "reference_submitted", ""].includes(status)) throw bad;
  const existingRef = ((found.source === "database" ? found.row.payment_reference : found.sheet.record.meta.paymentReference) ?? "").trim();
  let dbRef: string | undefined;
  if (found.source === "database") {
    try {
      const db = await admin();
      const { data: cur } = await db.from("education_support_registrations").select("payment_bank_reference").eq("id", found.row.id).maybeSingle();
      const existingUtr = (cur?.payment_bank_reference ?? "").trim();
      // Auto + manual: a payment Zoho reported is confirmed at once; a typed ID Zoho does not know waits for an admin to check it.
      const { zohoConfigured, claimZohoPayment } = await import("../payments/zoho.server");
      const { statusAfterZohoCheck } = await import("../payments/zoho-billing");
      let autoVerified = false;
      if (zohoConfigured() && !existingRef) {
        const r = found.row as unknown as Record<string, unknown>;
        const { educationPaymentKey } = await import("../payment-options");
        const fee = await (await import("../fees.server")).currentFee(educationPaymentKey(String(r["application_type"] ?? "") as Parameters<typeof educationPaymentKey>[0]));
        const hit = await claimZohoPayment(data.reference || data.bankReference, { email: String(r["email"] ?? ""), phone: String(r["mobile"] ?? ""), amountPaise: Math.round(Number(fee) * 100) }, `education ${data.verify.ackNumber}`);
        if (hit) { data = { ...data, reference: hit.reference, bankReference: hit.utr }; autoVerified = true; }
      }
      const next = mergePaymentRefs(existingRef, existingUtr, data);
      if (!next) throw locked;
      const { data: used, error: usedErr } = await db.rpc("payment_key_count", { _txn: data.reference, _utr: data.bankReference, _forms_only: true, _exclude: found.row.id });
      if (usedErr) throw usedErr;
      if (Number(used) > 0) throw new VisitorError("This transaction ID or UTR has already been used for another form. Each payment can be used only once — please check your payment receipt.");
      const { data: rows, error } = await db.from("education_support_registrations")
        .update({ payment_reference: next.reference, payment_bank_reference: next.bankReference || null, ...(existingRef ? {} : { payment_reference_at: new Date().toISOString() }), payment_status: statusAfterZohoCheck(autoVerified) })
        .eq("id", found.row.id).in("payment_status", ["pending", "reference_submitted"]).select(`id, ${dbRegistrationColumns}`);
      if (error?.code === "23505") throw new VisitorError("This transaction ID or UTR has already been used for another registration. Each payment can be used only once — please check your payment receipt.");
      if (error) throw error;
      const row = rows?.[0] as Row | undefined;
      if (!row) throw bad;
      if (row.form_status === "completed") {
        try { const { refreshEducationChecks } = await import("./checks.server"); await refreshEducationChecks(db, row.id, { ai: false }); }
        catch (e) { console.error("Education checks after payment ID failed", e); }
      }
      try { await syncRowToSheet(row); } catch (e) { console.error("Payment ID could not be copied to the Google Sheet.", e); }
      if (autoVerified) await db.from("audit_logs").insert({ action: "education_payment_auto_verified", actor_id: null, entity: "education_support_registrations", entity_id: row.id }).then(() => undefined, () => undefined);
      return { ok: true, ackNumber: row.ack_number as string | null, registrationId: (row.registration_id && row.registration_id !== row.ack_number ? row.registration_id : null) as string | null, reference: next.reference, bankReference: next.bankReference, paymentStatus: String(row.payment_status ?? statusAfterZohoCheck(autoVerified)) };
    } catch (e) {
      if (e instanceof VisitorError) throw e;
      dbRef = logFailure("update payment ID (sheet backup follows)", "education_support_registrations", e).ref;
    }
  }
  const next = mergePaymentRefs(existingRef, "", data);
  if (!next) throw locked;
  await writeToSheet(found, new Date(), r => ({ ...r, meta: { ...r.meta, paymentReference: next.reference, paymentStatus: "reference_submitted" } }), "The payment ID could not be saved. Please try again.", dbRef);
  // Saved only in the backup sheet: the acknowledgement number is issued once the database takes this payment ID.
  return { ok: true, ackNumber: null as string | null, registrationId: null as string | null, reference: next.reference, bankReference: next.bankReference, paymentStatus: "reference_submitted" };
}

/**
 * Saves a change in the Google Sheet when the database could not take it. A row that is already in the database is
 * marked "Update pending" so the next reopen or admin sync copies it back; a missing sheet row is rebuilt from the database row.
 */
async function writeToSheet(found: Located, now: Date, change: (r: SheetRecord) => SheetRecord, failMessage: string, dbRef?: string) {
  try {
    const target = found.source === "sheet" ? found.sheet : await findSheetFor(found.row);
    const base = target?.record ?? dbRowToSheetRecord((found as { row: Row }).row, { bankLast4: await bankLast4Of((found as { row: Row }).row.private_details_ciphertext) });
    const inDatabase = found.source === "database" || base.meta.savedInDatabase !== "Backup only";
    const next = change(base);
    next.meta = { ...next.meta, savedInDatabase: inDatabase ? UPDATE_PENDING : "Backup only", dbNote: dbNote(now) };
    if (target) await writeSheetRows([{ ...target, record: next }]);
    else await appendSheetRecords([next]);
  } catch (e) {
    if (e instanceof VisitorError) throw e;
    throw submissionFailure(failMessage, "sheet backup write", "Google Sheet", e, dbRef);
  }
}

/** The sheet row for a database row: by acknowledgement number, or by the Registration ID it had before payment. */
async function findSheetFor(row: Row) {
  const found = await findSheetRecord(row.ack_number);
  if (found || !row.registration_id || row.registration_id === row.ack_number) return found;
  return findSheetRecord(row.registration_id);
}

async function syncRowToSheet(row: Row, edit?: { at: Date; by: string }) {
  const record = dbRowToSheetRecord(row, { bankLast4: await bankLast4Of(row.private_details_ciphertext), ...(edit ? { editedAt: edit.at, editedBy: edit.by } : {}) });
  if (!row.registration_id || row.registration_id === row.ack_number) return upsertSheetRecord(record);
  // Rewrites the pre-payment row in place so the new acknowledgement number never creates a second sheet row.
  const found = await findSheetFor(row);
  if (found) await writeSheetRows([{ ...found, record }]);
  else await appendSheetRecords([record]);
}

const sameState = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
type Located = { source: "database"; row: Row } | { source: "sheet"; sheet: NonNullable<Awaited<ReturnType<typeof findSheetRecord>>> };

/** Find a registration by acknowledgement number, mobile and date of birth: database first, then the Google Sheet. */
/**
 * Every wrong date of birth / state for a reference counts against that reference (and the visitor's address),
 * so nobody can guess their way into another student's form through lookup, save or submit.
 */
async function locate(verify: EducationLookup, opts: { checkSheet?: boolean } = { checkSheet: true }): Promise<Located> {
  try { return await locateRecord(verify, opts); }
  catch (e) {
    if (e instanceof Error && e.message === NO_MATCH) await safeLimit(`miss:${verify.ackNumber}`);
    throw e;
  }
}

async function locateRecord(verify: EducationLookup, opts: { checkSheet?: boolean } = { checkSheet: true }): Promise<Located> {
  let dbReachable = false;
  try {
    const db = await admin();
    const { data, error } = await db.from("education_support_registrations").select(`id, ${dbRegistrationColumns}`).or(`ack_number.eq.${verify.ackNumber},registration_id.eq.${verify.ackNumber}`).maybeSingle();
    if (error) throw error;
    dbReachable = true;
    if (data) {
      const row = data as Row;
      if (String(row.date_of_birth).slice(0, 10) === verify.dateOfBirth && sameState(row.state, verify.state) && mobileDigits(row.mobile) === mobileDigits(verify.mobile)) return opts.checkSheet ? await withPendingSheetUpdate(db, row) : { source: "database", row };
      throw new VisitorError(NO_MATCH);
    }
  } catch (e) {
    if (e instanceof VisitorError) throw e;
    console.error("Registration lookup in the database failed; trying the Google Sheet.", e);
  }
  let found: Awaited<ReturnType<typeof findSheetRecord>>;
  try { found = await findSheetRecord(verify.ackNumber); }
  catch { throw new Error(dbReachable ? NO_MATCH : "Registrations cannot be opened right now. Please try again in a few minutes."); }
  if (!found || found.record.values.dateOfBirth !== verify.dateOfBirth || !sameState(String(found.record.values.state), verify.state) || mobileDigits(found.record.values.mobile) !== mobileDigits(verify.mobile)) throw new VisitorError(NO_MATCH);
  return { source: "sheet", sheet: found };
}

/** If newer answers wait in the sheet (saved while the database was down), copy them into the database first; if that still fails, work from the sheet. */
async function withPendingSheetUpdate(db: Client, row: Row): Promise<Located> {
  let sheet: Awaited<ReturnType<typeof findSheetRecord>> = null;
  try { sheet = await findSheetFor(row); } catch { return { source: "database", row }; }
  if (!sheet || sheet.record.meta.savedInDatabase !== UPDATE_PENDING) return { source: "database", row };
  const applied = await applySheetToDatabase(db, row, sheet.record);
  return applied.ok ? { source: "database", row: applied.row } : { source: "sheet", sheet };
}

/** Copies a sheet row's answers, encrypted bank/Aadhaar and payment ID into the matching database row, then marks the sheet row "Yes". */
async function applySheetToDatabase(db: Client, row: Row, record: SheetRecord): Promise<{ ok: true; row: Row } | { ok: false; reason: string }> {
  const now = new Date();
  if (row.payment_status !== "paid") {
    const completed = /^completed$/i.test(record.meta.formStatus);
    const parsed = completed
      ? educationCoreSchema.safeParse({ ...record.values, confirmAccurate: true, agreeTerms: true, consentVerification: true, authorizeContact: true, understandFees: true })
      : educationBasicSchema.safeParse({ ...record.values, coordinatorCode: String(record.values.coordinatorCode ?? "") });
    if (!parsed.success) return { ok: false, reason: parsed.error.issues[0]?.message ?? "Invalid details in the sheet." };
    const values = (completed ? parsed.data : { ...withBlanks(record.values), ...parsed.data }) as unknown as EducationCoreValues;
    const { declarations, guardian_consent_at, ...columns } = await dbColumns(values, now);
    const update = {
      ...columns, ...keepFee(row, values), updated_at: now.toISOString(),
      ...(completed ? { declarations, guardian_consent_at, form_status: "completed", coordinator_id: await coordinatorIdFor(db, values), ...(row.form_status === "completed" ? {} : { completed_at: now.toISOString() }) } : { guardian_consent_at: row.guardian_consent_at }),
      ...(record.meta.privateCiphertext && record.meta.privateCiphertext !== row.private_details_ciphertext ? { private_details_ciphertext: record.meta.privateCiphertext, aadhaar_last_four: record.meta.aadhaarLast4 || null } : {}),
    };
    const payment = row.payment_status === "pending" && record.meta.paymentStatus === "reference_submitted" && record.meta.paymentReference
      ? { payment_reference: record.meta.paymentReference, payment_reference_at: now.toISOString(), payment_status: "reference_submitted" } : {};
    let { error } = await db.from("education_support_registrations").update({ ...update, ...payment }).eq("id", row.id).neq("payment_status", "paid");
    if (error?.code === "23505") ({ error } = await db.from("education_support_registrations").update(update).eq("id", row.id).neq("payment_status", "paid"));
    if (error) { console.error("Pending sheet answers could not be copied to the database", error); return { ok: false, reason: "The database refused this row." }; }
  }
  const { data, error } = await db.from("education_support_registrations").select(`id, ${dbRegistrationColumns}`).eq("id", row.id).single();
  if (error || !data) return { ok: false, reason: "The database row could not be read back." };
  const updated = data as Row;
  if (updated.form_status === "completed") { try { const { refreshEducationChecks } = await import("./checks.server"); await refreshEducationChecks(db, updated.id, { ai: false }); } catch (e) { console.error("Checks after sheet update failed", e); } }
  try { await syncRowToSheet(updated); } catch (e) { console.error("Sheet row could not be marked as saved", e); }
  return { ok: true, row: updated };
}

const editableValues = (values: Record<FormFieldKey, string | boolean>) => ({ ...values, confirmAccurate: false, agreeTerms: false, consentVerification: false, authorizeContact: false, understandFees: false });

export async function lookupForEdit(verify: EducationLookup) {
  await safeLimit(`edit:${verify.ackNumber}`);
  const found = await locate(verify);
  const paymentStatus = found.source === "database" ? found.row.payment_status : found.sheet.record.meta.paymentStatus || "pending";
  const blocker = editBlocker(paymentStatus, "student");
  if (blocker) throw new VisitorError(blocker);
  const values = found.source === "database" ? dbRowToValues(found.row) : found.sheet.record.values;
  const formStatus = found.source === "database" ? found.row.form_status : /^completed$/i.test(found.sheet.record.meta.formStatus) ? "completed" : "started";
  const hasPrivateDetails = found.source === "database" ? Boolean(found.row.private_details_ciphertext) : Boolean(found.sheet.record.meta.privateCiphertext);
  const ackNumber = found.source === "database" ? found.row.ack_number : found.sheet.record.meta.ackNumber;
  const registrationId = found.source === "database" && found.row.registration_id && found.row.registration_id !== found.row.ack_number ? found.row.registration_id : null;
  return { ackNumber, registrationId, paymentStatus, formStatus, hasPrivateDetails, source: found.source, applicationType: String(values.applicationType) as ApplicationType, fee: applicationTypes[String(values.applicationType) as ApplicationType]?.fee ?? 0, values: editableValues(values) };
}

/** Saves what the student has entered so far (database; the Google Sheet takes it whenever the database fails). */
export async function saveProgress(verify: EducationLookup, raw: Record<string, unknown>) {
  const basic = educationBasicSchema.parse({ ...raw, coordinatorCode: typeof raw["coordinatorCode"] === "string" ? raw["coordinatorCode"] : "" });
  const values = { ...withBlanks(raw), ...basic };
  // Saved on every step, so skip the extra sheet read here; reopening and final submission pick up pending sheet answers.
  const found = await locate(verify, { checkSheet: false });
  const now = new Date();
  let progressRef: string | undefined;
  if (found.source === "database") {
    const row = found.row;
    const blocker = editBlocker(row.payment_status, "student") ?? applicationTypeChangeBlocker(row.application_type, basic.applicationType, row.payment_status, "student");
    if (blocker) throw new VisitorError(blocker);
    try {
      const db = await admin();
      const columns = await dbColumns(values as unknown as EducationCoreValues, now);
      const { declarations: _d, ...rest } = columns;
      const { error } = await db.from("education_support_registrations").update({ ...rest, ...keepFee(row, values as unknown as EducationCoreValues), guardian_consent_at: row.guardian_consent_at, updated_at: now.toISOString() }).eq("id", row.id).neq("payment_status", "paid");
      if (error) throw error;
      return { ok: true, verify: { ackNumber: verify.ackNumber, dateOfBirth: basic.dateOfBirth, state: basic.state, mobile: mobileDigits(basic.mobile) } };
    } catch (e) { progressRef = logFailure("update progress (sheet backup follows)", "education_support_registrations", e).ref; }
  } else {
    const paymentStatus = found.sheet.record.meta.paymentStatus || "pending";
    const blocker = editBlocker(paymentStatus, "student") ?? applicationTypeChangeBlocker(String(found.sheet.record.values.applicationType), basic.applicationType, paymentStatus, "student");
    if (blocker) throw new VisitorError(blocker);
  }
  const liveFee = await educationFee(basic.applicationType);
  await writeToSheet(found, now, r => buildSheetRecord(values, { ...r.meta, editedAt: istTimestamp(now), editedBy: "Student", fee: String(liveFee) }), "Your progress could not be saved. Please try again.", progressRef);
  return { ok: true, verify: { ackNumber: verify.ackNumber, dateOfBirth: basic.dateOfBirth, state: basic.state, mobile: mobileDigits(basic.mobile) } };
}

/** Final submission (also used to save later edits): all steps must be complete. */
export async function saveFullRegistration(verify: EducationLookup, core: EducationCoreValues, priv: EducationPrivateValues | null) {
  await safeLimit(`edit:${verify.ackNumber}`);
  const found = await locate(verify);
  const actor: EditActor = "student";
  const now = new Date();
  const paymentStatus = found.source === "database" ? found.row.payment_status : found.sheet.record.meta.paymentStatus || "pending";
  const oldType = found.source === "database" ? found.row.application_type : String(found.sheet.record.values.applicationType);
  const hasPrivate = found.source === "database" ? Boolean(found.row.private_details_ciphertext) : Boolean(found.sheet.record.meta.privateCiphertext);
  const blocker = paymentRequiredBlocker(paymentStatus, actor) ?? editBlocker(paymentStatus, actor) ?? applicationTypeChangeBlocker(oldType, core.applicationType, paymentStatus, actor);
  if (blocker) throw new VisitorError(blocker);
  if (!priv && !hasPrivate) throw new VisitorError("Please enter your bank and Aadhaar details.");
  if (priv) requireKycSecret();
  let finalRef: string | undefined;
  if (found.source === "database") {
    try { const db = await admin(); return await updateDatabaseRow(db, db, found.row, core, priv, actor, now); }
    catch (e) {
      if (e instanceof VisitorError) throw e;
      finalRef = logFailure("final submission (sheet backup follows)", "education_support_registrations", e).ref;
    }
  }
  const encrypted = priv ? await encryptPrivate(priv) : null;
  const coreFee = await educationFee(core.applicationType);
  await writeToSheet(found, now, r => {
    const next = buildSheetRecord(core as unknown as Record<FormFieldKey, string | boolean>, { ...r.meta, formStatus: "Completed", declarations: "Yes", editedAt: istTimestamp(now), editedBy: "Student", fee: String(coreFee) });
    if (priv && encrypted) { next.meta.privateCiphertext = encrypted; next.meta.bankLast4 = priv.bankAccount.slice(-4); next.meta.aadhaarLast4 = priv.aadhaarNumber.slice(-4); }
    return next;
  }, "Your registration could not be saved. Please try again in a few minutes.", finalRef);
  const createdAt = found.source === "database" ? found.row.created_at : found.sheet.record.meta.submittedAt;
  return { ackNumber: verify.ackNumber, paymentStatus, fee: coreFee, applicationType: core.applicationType as ApplicationType, createdAt };
}

/** `client` performs the update (admin session or service role); `lookup` resolves coordinator codes. */
async function updateDatabaseRow(client: Client, lookup: Client, row: Row, core: EducationCoreValues, priv: EducationPrivateValues | null, actor: EditActor, now: Date) {
  const blocker = editBlocker(row.payment_status, actor) ?? applicationTypeChangeBlocker(row.application_type, core.applicationType, row.payment_status, actor);
  if (blocker) throw new VisitorError(blocker);
  const update = {
    ...(await dbColumns(core, now)), ...keepFee(row, core), coordinator_id: await coordinatorIdFor(lookup, core), updated_at: now.toISOString(),
    form_status: "completed", ...(row.form_status === "completed" ? {} : { completed_at: now.toISOString() }),
    ...(priv ? { private_details_ciphertext: await encryptPrivate(priv), aadhaar_last_four: priv.aadhaarNumber.slice(-4) } : {}),
  };
  let q = client.from("education_support_registrations").update(update).eq("id", row.id);
  if (actor === "student") q = q.neq("payment_status", "paid");
  const { data, error } = await q.select(`id, ${dbRegistrationColumns}`);
  if (error || !data?.length) throw submissionFailure("Your changes could not be saved. Please try again.", "update", "education_support_registrations", error ?? new Error("No row updated"));
  const updated = data[0] as Row;
  try { const { refreshEducationChecks } = await import("./checks.server"); await refreshEducationChecks(client, row.id, { ai: false }); }
  catch (e) { console.error("Education checks after edit failed", e); }
  try { await syncRowToSheet(updated, { at: now, by: actor === "admin" ? "Admin" : "Student" }); }
  catch (e) { console.error("Edited registration could not be copied to the Google Sheet.", e); }
  return { ackNumber: updated.ack_number, paymentStatus: updated.payment_status, fee: updated.registration_fee, applicationType: updated.application_type as ApplicationType, createdAt: updated.created_at };
}

export async function getForAdmin(client: Client, id: string) {
  const { data, error } = await client.from("education_support_registrations").select(`id, ${dbRegistrationColumns}`).eq("id", id).single();
  if (error || !data) throw new Error("Registration not found.");
  const row = data as Row;
  return { ackNumber: row.ack_number, paymentStatus: row.payment_status, values: { ...dbRowToValues(row), confirmAccurate: true, agreeTerms: true, consentVerification: true, authorizeContact: true, understandFees: true } };
}

export async function updateFromAdmin(client: Client, id: string, core: EducationCoreValues, priv: EducationPrivateValues | null) {
  const { data, error } = await client.from("education_support_registrations").select(`id, ${dbRegistrationColumns}`).eq("id", id).single();
  if (error || !data) throw new Error("Registration not found.");
  return updateDatabaseRow(client, await admin(), data as Row, core, priv, "admin", new Date());
}

/** Two-way catch-up: backup-only sheet rows go into the database, and database rows missing from the sheet are added to it. */
export async function syncWithSheet() {
  const db = await admin();
  const sheetRows = await readAllSheetRecords();
  const dbAcks = new Set<string>();
  const renamed = new Map<string, string>(); // pre-payment Registration ID -> acknowledgement number
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("education_support_registrations").select("ack_number, registration_id").order("created_at").range(from, from + 999);
    if (error) throw new Error("The database could not be read. Please try again.");
    for (const r of data ?? []) { dbAcks.add(r.ack_number); if (r.registration_id && r.registration_id !== r.ack_number) renamed.set(r.registration_id, r.ack_number); }
    if (!data || data.length < 1000) break;
  }
  const marked: typeof sheetRows = [];
  const skipped: { ackNumber: string; reason: string }[] = [];
  let imported = 0;
  let updated = 0;
  const seen = new Set<string>();
  for (const raw of sheetRows) {
    const newAck = renamed.get(raw.record.meta.ackNumber);
    // A row still under its pre-payment Registration ID takes the acknowledgement number issued since.
    const s = newAck ? { ...raw, record: { ...raw.record, meta: { ...raw.record.meta, ackNumber: newAck } } } : raw;
    if (newAck && !seen.has(newAck)) marked.push(s);
    const ack = s.record.meta.ackNumber;
    if (seen.has(ack)) continue;
    seen.add(ack);
    if (dbAcks.has(ack) && s.record.meta.savedInDatabase === UPDATE_PENDING) {
      const { data: row } = await db.from("education_support_registrations").select(`id, ${dbRegistrationColumns}`).eq("ack_number", ack).single();
      const applied = row ? await applySheetToDatabase(db, row as Row, s.record) : { ok: false as const, reason: "The database row could not be read." };
      if (applied.ok) { updated++; const i = marked.indexOf(s); if (i >= 0) marked.splice(i, 1); } else skipped.push({ ackNumber: ack, reason: applied.reason });
      continue;
    }
    if (dbAcks.has(ack)) {
      if (s.record.meta.savedInDatabase !== "Yes") { const i = marked.indexOf(s); if (i >= 0) marked.splice(i, 1); marked.push({ ...s, record: { ...s.record, meta: { ...s.record.meta, savedInDatabase: "Yes" } } }); }
      continue;
    }
    if (!isBackupAck(ack)) { skipped.push({ ackNumber: ack, reason: "Not a backup number and not found in the database." }); continue; }
    const completed = /^completed$/i.test(s.record.meta.formStatus);
    const parsed = completed
      ? educationCoreSchema.safeParse({ ...s.record.values, confirmAccurate: true, agreeTerms: true, consentVerification: true, authorizeContact: true, understandFees: true })
      : educationBasicSchema.safeParse({ ...s.record.values, coordinatorCode: String(s.record.values.coordinatorCode ?? "") });
    if (!parsed.success) { skipped.push({ ackNumber: ack, reason: parsed.error.issues[0]?.message ?? "Invalid details in the sheet." }); continue; }
    if (!s.record.meta.receiptHash || !/^[a-f0-9]{64}$/.test(s.record.meta.receiptHash)) { skipped.push({ ackNumber: ack, reason: "Receipt check column is missing or was changed." }); continue; }
    const createdAt = new Date(s.record.meta.submittedAt);
    const created = Number.isNaN(createdAt.getTime()) ? new Date() : createdAt;
    const pay = ["pending", "reference_submitted"].includes(s.record.meta.paymentStatus) ? s.record.meta.paymentStatus : "pending";
    const values = completed ? parsed.data as EducationCoreValues : withBlanks(s.record.values) as unknown as EducationCoreValues;
    const columns = await dbColumns(values, created);
    const { data: inserted, error } = await db.from("education_support_registrations").insert({
      ...columns, ...(completed ? { completed_at: created.toISOString() } : { declarations: {}, guardian_consent_at: null }),
      form_status: completed ? "completed" : "started", ack_number: ack, created_at: created.toISOString(),
      coordinator_id: await coordinatorIdFor(db, values), receipt_token_hash: s.record.meta.receiptHash,
      private_details_ciphertext: s.record.meta.privateCiphertext || null, aadhaar_last_four: s.record.meta.aadhaarLast4 || null,
      payment_status: pay, payment_reference: pay === "reference_submitted" ? s.record.meta.paymentReference || null : null,
    }).select("id, ack_number").single();
    if (error || !inserted) { skipped.push({ ackNumber: ack, reason: error?.code === "23505" ? "Payment ID already used by another registration." : "The database refused this row." }); continue; }
    imported++;
    if (completed) try { const { refreshEducationChecks } = await import("./checks.server"); await refreshEducationChecks(db, inserted.id, { ai: false }); } catch (e) { console.error("Checks after sheet import failed", e); }
    // A backup row with a payment ID gets its real acknowledgement number on import.
    seen.add(inserted.ack_number);
    marked.push({ ...s, record: { ...s.record, meta: { ...s.record.meta, ackNumber: inserted.ack_number, savedInDatabase: "Yes", dbNote: "" } } });
  }
  await writeSheetRows(marked);

  const missing = [...dbAcks].filter(a => !seen.has(a));
  let appended = 0;
  for (let i = 0; i < missing.length; i += 100) {
    const { data } = await db.from("education_support_registrations").select(`id, ${dbRegistrationColumns}`).in("ack_number", missing.slice(i, i + 100)).order("created_at");
    const records = await Promise.all(((data ?? []) as Row[]).map(async r => dbRowToSheetRecord(r, { bankLast4: await bankLast4Of(r.private_details_ciphertext) })));
    await appendSheetRecords(records);
    appended += records.length;
  }
  return { imported, updated, appended, skipped };
}
