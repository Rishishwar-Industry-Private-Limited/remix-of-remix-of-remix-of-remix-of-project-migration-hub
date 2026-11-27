import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { GeneratedLetter } from "./professional-letter";

const rewriteSchema = z.object({
  subject: z.string().trim().max(250), salutation: z.string().trim().max(250),
  body: z.string().trim().min(1).max(100000), closing: z.string().trim().max(250),
  language: z.enum(["English", "Hindi", "Hinglish"]),
  tone: z.enum(["Professional", "Formal", "Corporate", "Legal", "Polite", "Government Official"]),
  mode: z.enum(["improve", "translate"]), targetLanguage: z.enum(["English", "Hindi", "Hinglish"]),
});
export type RewriteLetterInput = z.infer<typeof rewriteSchema>;

export const rewriteProfessionalLetterFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => rewriteSchema.parse(value))
  .handler(async ({ data, context }): Promise<GeneratedLetter> => {
    const { data: allowed, error } = await context.supabase.rpc("letter_gard_allowed");
    if (error || !allowed) throw new Error("Letter Gard access required");
    const { rewriteProfessionalLetter } = await import("./ai/responses.server");
    return rewriteProfessionalLetter(getRequest(), data);
  });
