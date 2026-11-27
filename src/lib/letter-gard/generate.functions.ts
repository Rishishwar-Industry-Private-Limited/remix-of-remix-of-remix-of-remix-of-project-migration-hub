import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { professionalLetterInputSchema, type GeneratedLetter } from "./professional-letter";

export const generateProfessionalLetterFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => professionalLetterInputSchema.parse(value))
  .handler(async ({ data, context }): Promise<GeneratedLetter> => {
    const { data: allowed, error } = await context.supabase.rpc("letter_gard_allowed");
    if (error || !allowed) throw new Error("Letter Gard access required");
    const { generateProfessionalLetter } = await import("./ai/responses.server");
    return generateProfessionalLetter(getRequest(), data);
  });
