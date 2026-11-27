import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { pickFields, publicBusinessFields, publicPitchSections } from './pitch-profile';

const tokenSchema = z.object({ token: z.string().regex(/^[a-f0-9-]{72}$/i, 'Invalid pitch link.') });

export const getPublicPitch = createServerFn({ method: 'POST' })
  .inputValidator((input: unknown) => tokenSchema.parse(input))
  .handler(async ({ data }) => {
    const { limitSubmission } = await import('../submissions.server');
    await limitSubmission('public-pitch', { ipOnly: true, failOpen: true });
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data.token));
    const hash = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: row, error } = await supabaseAdmin.from('inv_funding')
      .select('id,startup_name,industry,stage,location,overview,profile,pitch_deck,funding_required,minimum_investment,maximum_investment,equity_min,equity_max,proposed_valuation,investment_type,pitch_video_path,pitch_video_name,published_at')
      .eq('share_token_hash', hash).eq('public_share_enabled', true).eq('status', 'published').maybeSingle();
    if (error) throw new Error('This pitch is unavailable right now.');
    if (!row) return null;
    let videoUrl: string | null = null;
    if (row.pitch_video_path) {
      const { data: signed } = await supabaseAdmin.storage.from('investment-documents').createSignedUrl(row.pitch_video_path, 600);
      videoUrl = signed?.signedUrl ?? null;
    }
    const profile = (row.profile ?? {}) as Record<string, unknown>;
    const deck = (row.pitch_deck ?? {}) as Record<string, unknown>;
    return {
      startupName: row.startup_name, industry: row.industry, stage: row.stage, location: row.location, overview: row.overview,
      fundingRequired: Number(row.funding_required), minimumInvestment: Number(row.minimum_investment), maximumInvestment: Number(row.maximum_investment),
      equityMin: row.equity_min === null ? null : Number(row.equity_min), equityMax: row.equity_max === null ? null : Number(row.equity_max),
      proposedValuation: Number(row.proposed_valuation), investmentType: row.investment_type, publishedAt: row.published_at,
      business: pickFields(profile, publicBusinessFields), pitch: pickFields(deck, publicPitchSections), videoUrl, videoName: row.pitch_video_name,
    };
  });
