import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { verifyVerdict } from "./card";

export type VolunteerCardCheck = {
  verdict: "valid" | "not_active";
  fullName: string; volunteerCode: string; place: string; memberSince: string | null; kycVerified: boolean; photoUrl: string | null;
};

/** Public: scanning the QR on a volunteer's authorisation letter. Shows ID-card details only, never contact or KYC data. */
export const verifyVolunteerCard = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: z.string().regex(/^[a-f0-9]{24,64}$/i) }).parse(v))
  .handler(async ({ data }): Promise<VolunteerCardCheck | null> => {
    // No rate limit: the token is 128-bit random and cannot be guessed; schools may scan many letters.
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: v } = await db.from("volunteers").select("full_name, volunteer_code, district, state, status, kyc_status, activated_at, created_at, photo_path").eq("card_token", data.token.toLowerCase()).maybeSingle();
    if (!v) return null;
    let photoUrl: string | null = null;
    if (v.photo_path && v.status === "active") {
      const { data: signed } = await db.storage.from("volunteer-photos").createSignedUrl(v.photo_path, 600);
      photoUrl = signed?.signedUrl ?? null;
    }
    return { verdict: verifyVerdict(v.status), fullName: v.full_name, volunteerCode: v.volunteer_code, place: [v.district, v.state].filter(Boolean).join(", "),
      memberSince: v.activated_at ?? v.created_at, kycVerified: v.kyc_status === "verified", photoUrl };
  });
