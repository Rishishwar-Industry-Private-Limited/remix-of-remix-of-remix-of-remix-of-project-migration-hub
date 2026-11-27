import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { LetterRecord } from "./rules";

const db = supabase as unknown as SupabaseClient;
export type Signatory = { id: string; name: string; designation: string; signature_data: string | null; active: boolean };
export type LetterSigner = { name: string; designation: string; signature: string | null };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
/** Only inline image data from our own upload box is allowed as a signature. */
export const safeSignature = (v: string | null | undefined) => (v && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null);

export async function listSignatories(includeInactive = false): Promise<Signatory[]> {
  let q = db.from("letter_gard_signatories").select("id,name,designation,signature_data,active").order("name");
  if (!includeInactive) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw new Error(error.code === "42P01" ? "Signing authorities setup is pending." : error.message);
  return (data ?? []) as Signatory[];
}

/** Chosen signing authority, else the person who issued (approved) the letter. */
export async function letterSigner(l: Pick<LetterRecord, "signatory_id" | "approved_by">): Promise<LetterSigner | null> {
  if (l.signatory_id) {
    const { data } = await db.from("letter_gard_signatories").select("name,designation,signature_data").eq("id", l.signatory_id).maybeSingle();
    if (data) return { name: data.name, designation: data.designation, signature: safeSignature(data.signature_data) };
  }
  if (!l.approved_by) return null;
  const { data } = await db.rpc("c_staff_name", { _uid: l.approved_by });
  return typeof data === "string" && data ? { name: data, designation: "Issuing authority", signature: null } : null;
}

export function signatureBlock(s: LetterSigner | null, status: string) {
  if (!s) return "";
  const img = status === "approved" && safeSignature(s.signature) ? `<img src="${s.signature}" alt="" style="max-height:60px;max-width:200px;display:block">` : "";
  return `<div style="margin-top:36px;break-inside:avoid">${img}<b>${esc(s.name)}</b><br>${esc(s.designation)}<br>For Riloyd Business Research &amp; Development Services</div>`;
}
