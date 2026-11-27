import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

type Ctx = { supabase: { rpc: (fn: 'mkt_is_manager' | 'mkt_is_staff' | 'mkt_is_team') => PromiseLike<{ data: unknown; error: unknown }> } };
async function need(context: Ctx, level: 'mkt_is_manager' | 'mkt_is_staff' | 'mkt_is_team', msg: string) {
  const { data, error } = await context.supabase.rpc(level);
  if (error) throw new Error('Your Marketing access could not be checked. Please try again.');
  if (!data) throw new Error(msg);
}

/** Which brand accounts are connected (names only — never tokens). */
export const getSocialStatus = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await need(context, 'mkt_is_team', 'Only the Marketing team can see this.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { loadIntegration } = await import('@/lib/integrations/store.server');
    const [m, l] = await Promise.all([loadIntegration(supabaseAdmin, 'meta_social').catch(() => null), loadIntegration(supabaseAdmin, 'linkedin_social').catch(() => null)]);
    let pages: { id: string; name: string; instagram: string }[] = [];
    try { pages = (JSON.parse(m?.secrets['pages_json'] || '[]') as { id: string; name: string; igUsername: string }[]).map(p => ({ id: p.id, name: p.name, instagram: p.igUsername })); } catch { pages = []; }
    const metaOn = Boolean(m?.enabled && m.secrets['page_access_token'] && m.config['page_id']);
    const liExpires = l?.config['token_expires_at'] ?? '';
    const liOn = Boolean(l?.enabled && l.secrets['access_token'] && (!liExpires || new Date(liExpires).getTime() > Date.now()));
    return {
      metaKeys: Boolean(m?.config['app_id'] && m.secrets['app_secret']), linkedinKeys: Boolean(l?.config['client_id'] && l.secrets['client_secret'] && l.config['organization_id']),
      facebook: { connected: metaOn, name: m?.config['page_name'] ?? '', pageId: m?.config['page_id'] ?? '' },
      instagram: { connected: metaOn && Boolean(m?.config['instagram_id']), name: m?.config['instagram_username'] ? `@${m.config['instagram_username']}` : '' },
      linkedin: { connected: liOn, expiresAt: liExpires, expired: Boolean(liExpires && new Date(liExpires).getTime() <= Date.now()) },
      pages, lastError: [m?.status === 'error' ? m.last_error : '', l?.status === 'error' ? l.last_error : ''].filter(Boolean).join(' · '),
    };
  });

export const startSocialConnect = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ provider: z.enum(['meta_social', 'linkedin_social']), origin: z.string().url().max(200).refine(o => /^https:\/\//.test(o) || /^http:\/\/localhost(:\d+)?$/.test(o), 'Open the site over https.') }).parse(i))
  .handler(async ({ context, data }) => {
    await need(context, 'mkt_is_manager', 'Only the Marketing Manager or Admin can connect brand accounts.');
    const { startConnect } = await import('./oauth.server');
    return { url: await startConnect(data.provider, context.userId, new URL(data.origin).origin) };
  });

export const chooseMetaPage = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ pageId: z.string().regex(/^\d{3,30}$/) }).parse(i))
  .handler(async ({ context, data }) => {
    await need(context, 'mkt_is_manager', 'Only the Marketing Manager or Admin can choose the brand page.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { loadIntegration } = await import('@/lib/integrations/store.server');
    const row = await loadIntegration(supabaseAdmin, 'meta_social');
    const pages = JSON.parse(row?.secrets['pages_json'] || '[]') as import('./oauth.server').MetaPage[];
    const page = pages.find(p => p.id === data.pageId);
    if (!page) throw new Error('That page was not shared when connecting. Press Connect again.');
    const { saveMetaPage } = await import('./oauth.server');
    await saveMetaPage(context.userId, page, pages);
    return { ok: true };
  });

export const publishSocialNow = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ postId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await need(context, 'mkt_is_manager', 'Only the Marketing Manager or Admin can publish.');
    const { publishPostNow } = await import('./publish.server');
    return publishPostNow(data.postId);
  });

export const refreshSocialNumbers = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await need(context, 'mkt_is_staff', 'Only Marketing staff can refresh the numbers.');
    const { runSocialMetrics } = await import('./metrics.server');
    return runSocialMetrics();
  });

/** Sends a reply from the Social inbox to the platform, then marks the item replied. */
export const replyToInboxItem = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), text: z.string().trim().min(1, 'Write a reply.').max(2000) }).parse(i))
  .handler(async ({ context, data }) => {
    await need(context, 'mkt_is_staff', 'Only Marketing staff can reply.');
    const { data: item, error } = await context.supabase.from('mkt_inbox').select('*').eq('id', data.id).maybeSingle();
    if (error || !item) throw new Error('Message not found.');
    if (item.reply_sent_at) throw new Error('A reply was already sent for this message.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { sendInboxReply } = await import('./inbox.server');
    try {
      const message = await sendInboxReply(item, data.text);
      const now = new Date().toISOString();
      const { error: e2 } = await supabaseAdmin.from('mkt_inbox').update({ reply: data.text, status: 'replied', replied_at: now, replied_by: context.userId, reply_sent_at: now, reply_error: '' }).eq('id', item.id);
      if (e2) throw new Error(`Sent, but saving failed: ${e2.message}`);
      return { message };
    } catch (e) {
      const msg = (e instanceof Error ? e.message : 'Sending failed.').slice(0, 400);
      await supabaseAdmin.from('mkt_inbox').update({ reply_error: msg }).eq('id', item.id);
      throw new Error(msg);
    }
  });
