import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { emailHtml, isValidEmail, STAFF_DAILY_EMAIL_LIMIT, underDailyLimit } from "@/lib/email/auto";

export const sendIssuedLetterFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ letterId: z.string().uuid(), channel: z.enum(["email", "whatsapp"]), documentPath: z.string().min(1).max(500) }).parse(value))
  .handler(async ({ data, context }) => {
    const { data: allowed, error: accessError } = await context.supabase.rpc("letter_gard_allowed");
    if (accessError || !allowed) throw new Error("Letter Gard access required");
    const { data: letter, error } = await context.supabase.from("letter_gard_letters").select("id,title,party,content,status,direction,letter_number,reference_number,salutation,closing_text,verifier_name,verifier_designation,verification_hash,letter_details,release_date,deleted_at,revision").eq("id", data.letterId).single();
    if (error || !letter) throw new Error("Letter not found");
    if (letter.status !== "approved" || letter.direction !== "outgoing" || letter.deleted_at) throw new Error("Only an approved outgoing letter can be sent");
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date());
    if (letter.release_date && letter.release_date > today) throw new Error("Letter cannot be sent before its release date");
    const { data: file, error: fileError } = await context.supabase.from("letter_gard_files").select("id,path").eq("letter_id",letter.id).eq("path",data.documentPath).eq("kind","generated_pdf").maybeSingle();
    if (fileError || !file || !data.documentPath.startsWith(`${letter.id}/approved-v${letter.revision}-`)) throw new Error("Prepare the current approved PDF before sending");
    const { data: link, error: linkError } = await context.supabase.storage.from("letter-gard-files").createSignedUrl(data.documentPath, 7*24*60*60);
    if (linkError || !link?.signedUrl) throw new Error("PDF delivery link could not be prepared");
    const details = (letter.letter_details ?? {}) as Record<string, unknown>;
    const text = `${letter.salutation}\n\n${letter.content}\n\n${letter.closing_text}\n${letter.verifier_name}\n${letter.verifier_designation}\n\nLetter: ${letter.letter_number}\nReference: ${letter.reference_number}\nVerification: ${letter.verification_hash}\n\nDownload signed PDF (valid for 7 days): ${link.signedUrl}`;
    if (data.channel === "email") {
      const to = String(details["recipientEmail"] ?? "").trim();
      if (!isValidEmail(to)) throw new Error("Add a valid recipient email in the letter details");
      const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
      const since = new Date(); since.setHours(0,0,0,0);
      const { count } = await db.from("email_sent_log").select("id", { count: "exact", head: true }).eq("sent_by", context.userId).eq("status", "sent").gte("created_at", since.toISOString());
      if (!underDailyLimit(count ?? 0)) throw new Error(`Daily limit reached (${STAFF_DAILY_EMAIL_LIMIT} emails). Try again tomorrow.`);
      const { zohoMailCreds, zohoSendMail } = await import("@/lib/email/sender.server");
      const creds = await zohoMailCreds();
      if (!creds) throw new Error("The company mailbox is not connected yet. Admin → Integrations → Zoho Mail.");
      try {
        const id = await zohoSendMail(creds, { to, subject: `${letter.title} · ${letter.letter_number}`, html: emailHtml(text) });
        await db.from("email_sent_log").insert({ sent_by: context.userId, to_email: to.toLowerCase(), subject: letter.title, template: "letter_gard_issued", status: "sent", provider_message_id: id });
      } catch (cause) {
        const message = cause instanceof Error ? cause.message.slice(0,300) : "Send failed";
        await db.from("email_sent_log").insert({ sent_by: context.userId, to_email: to.toLowerCase(), subject: letter.title, template: "letter_gard_issued", status: "failed", error: message });
        throw new Error(`Email not sent: ${message}`);
      }
    } else {
      const phone = String(details["recipientPhone"] ?? "").trim();
      if (!phone) throw new Error("Add the recipient WhatsApp number in the letter details");
      const { sendStaffWhatsApp } = await import("@/lib/whatsapp/send-text.server");
      const sent = await sendStaffWhatsApp(phone, text, { kind: "report", summary: `${letter.title} · ${letter.letter_number} · Download signed PDF (7 days): ${link.signedUrl}` });
      if (!sent.ok) throw new Error(sent.error);
    }
    const { error: dispatchError } = await context.supabase.rpc("letter_gard_act", { _id: letter.id, _action: "dispatch", _note: `${data.channel === "email" ? "Email" : "WhatsApp"} sent to ${letter.party}` });
    if (dispatchError) throw new Error(`Letter sent, but dispatch history could not be saved: ${dispatchError.message}`);
    return { ok: true as const, channel: data.channel };
  });
