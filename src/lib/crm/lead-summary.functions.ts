import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

/** Makes (or refreshes) the AI summary for one lead the caller can see. */
export const summariseLead = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ leadId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { summariseVisibleLead } = await import('./lead-summary.server');
    return summariseVisibleLead(context.supabase, data.leadId);
  });
