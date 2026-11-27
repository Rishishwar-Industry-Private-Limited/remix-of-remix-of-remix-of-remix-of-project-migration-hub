import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { LetterRecord } from "./rules";
// Optional additive schema: keep the generated full-app types untouched until live regeneration.
const db = supabase as unknown as SupabaseClient;
export async function letterRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error)
    throw new Error(
      error.code === "PGRST202" || error.code === "42P01"
        ? "Letter Gard setup is pending. Your existing records are unchanged."
        : error.message,
    );
  return data as T;
}
export type LetterWorkspaceData = {
  admin: boolean;
  hr: boolean;
  user_id: string;
  allowed: boolean;
  letters: LetterRecord[];
  can_choose_letterhead: boolean;
  current_user: import("@/lib/documents/letterhead").DocumentContact & { user_id: string };
  company: CompanyProfile | null;
  signature: import("./signature").SignatureProfile | null;
  templates?: string[];
  departments?: string[];
  template_access?: { id: string; template_name: string; department: string | null; user_id: string | null; email: string | null; enabled: boolean }[];
  access: { user_id: string; full_name: string; email: string; layout_options: boolean }[];
};
export type CompanyProfile = {
  organisation_name: string;
  office_address: string;
  website: string;
  contact_email: string;
  contact_phone: string;
};
