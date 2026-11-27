// Server-only: live social inbox. Meta webhooks and LinkedIn reads add items once; replies go back to the platform.
import type { InboxIngest } from '@/lib/marketing/social';
import { graph, linkedin, socialAccounts } from './accounts.server';
import type { Database } from '@/integrations/supabase/types';

type Item = Database['public']['Tables']['mkt_inbox']['Row'];
async function admin() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }

/** Saves new live items; ones already saved (same platform id) are skipped, so webhook retries are harmless. */
export async function saveInboxItems(items: (InboxIngest | (Omit<InboxIngest, 'platform'> & { platform: 'linkedin' }))[]) {
  if (!items.length) return 0;
  const db = await admin();
  const rows = items.map(i => ({ ...i, source: 'live', status: 'open', message: i.message.slice(0, 5000), from_name: i.from_name.slice(0, 200) }));
  const { data, error } = await db.from('mkt_inbox').upsert(rows, { onConflict: 'platform,external_id', ignoreDuplicates: true }).select('id');
  if (error) throw new Error(`Inbox save failed: ${error.message}`);
  return data?.length ?? 0;
}

/** Facebook commenters' names and Instagram DM senders are looked up once when Meta does not include them. */
export async function fillMetaNames(items: InboxIngest[]) {
  const acc = (await socialAccounts()).meta;
  if (!acc) return items;
  for (const i of items) {
    if (i.from_name || i.kind !== 'message' || !i.external_parent) continue;
    const r = await graph<{ name?: string; username?: string }>('GET', `/${encodeURIComponent(i.external_parent)}?fields=${i.platform === 'instagram' ? 'username,name' : 'name'}`, acc.pageToken).catch(() => null);
    if (r) { i.from_name = r.name || r.username || ''; if (r.username) i.handle = `@${r.username}`; }
  }
  return items;
}

/** Sends the reply on the platform itself. Manual (logged) items cannot be sent; they are only marked replied. */
export async function sendInboxReply(item: Item, text: string): Promise<string> {
  if (item.source !== 'live' || !item.external_id) throw new Error('This message was logged by hand — reply on the platform and mark it replied.');
  const acc = await socialAccounts();
  if (item.platform === 'linkedin') {
    if (!acc.linkedin) throw new Error('LinkedIn is not connected (or needs reconnecting) in Brand accounts.');
    const post = item.external_parent;
    await linkedin('POST', `/rest/socialActions/${encodeURIComponent(post)}/comments`, acc.linkedin, { actor: acc.linkedin.orgUrn, object: post, parentComment: item.external_id, message: { text } });
    return 'Reply posted on LinkedIn.';
  }
  if (!acc.meta) throw new Error('Facebook & Instagram are not connected in Brand accounts.');
  const t = acc.meta.pageToken;
  if (item.kind === 'message') {
    await graph('POST', '/me/messages', t, { recipient: { id: item.external_parent }, messaging_type: 'RESPONSE', message: { text } });
    return 'Message sent.';
  }
  if (item.platform === 'instagram') {
    if (item.kind === 'mention') {
      if (!item.external_parent) throw new Error('This mention is in a story or caption — reply on Instagram.');
      await graph('POST', `/${encodeURIComponent(acc.meta.igId)}/mentions`, t, { comment_id: item.external_parent, message: text });
    } else await graph('POST', `/${encodeURIComponent(item.external_id)}/replies`, t, { message: text });
    return 'Reply posted on Instagram.';
  }
  await graph('POST', `/${encodeURIComponent(item.external_id)}/comments`, t, { message: text });
  return 'Reply posted on Facebook.';
}

/** LinkedIn has no webhooks for company pages, so new comments on our recent posts are read during the numbers refresh. */
export async function pullLinkedInComments(postUrns: string[]) {
  const acc = (await socialAccounts()).linkedin;
  if (!acc || !postUrns.length) return 0;
  const items: (Omit<InboxIngest, 'platform'> & { platform: 'linkedin' })[] = [];
  for (const urn of postUrns.slice(0, 20)) {
    try {
      const { data } = await linkedin('GET', `/rest/socialActions/${encodeURIComponent(urn)}/comments?count=50`, acc);
      for (const c of (data['elements'] as Record<string, unknown>[] | undefined) ?? []) {
        const actor = String(c['actor'] ?? ''); const id = String(c['commentUrn'] ?? c['$URN'] ?? '');
        if (!id || actor === acc.orgUrn) continue;
        const created = Number((c['created'] as { time?: number } | undefined)?.time) || Date.now();
        items.push({ platform: 'linkedin', kind: 'comment', external_id: id, external_parent: urn, from_name: actor.startsWith('urn:li:person') ? 'LinkedIn member' : 'LinkedIn page', handle: '', message: String((c['message'] as { text?: string } | undefined)?.text ?? ''), url: `https://www.linkedin.com/feed/update/${urn}`, received_at: new Date(created).toISOString() });
      }
    } catch (e) { console.error('LinkedIn comments read failed', urn, e instanceof Error ? e.message : e); }
  }
  return saveInboxItems(items);
}
