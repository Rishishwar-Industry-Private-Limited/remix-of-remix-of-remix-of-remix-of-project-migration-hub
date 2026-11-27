import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { captionRequestSchema } from './caption-ai';

/** Composer "AI caption helper": Marketing team only (checked by the database's own rule). Nothing is saved. */
export const suggestCaption = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => captionRequestSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { data: team, error } = await context.supabase.rpc('mkt_is_team');
    if (error) throw new Error('Your Marketing access could not be checked. Please try again.');
    if (!team) throw new Error('Only the Marketing team can use the caption helper.');
    const { writeCaptionIdeas } = await import('./caption-ai.server');
    return writeCaptionIdeas(data);
  });
