// Server-only: publishes approved Marketing posts to Facebook, Instagram and LinkedIn at their go-live time.
// Runs from /api/public/jobs/social-publish (every 5 minutes) and the manager's "Publish now" button.
import { AUTO_PUBLISH_WINDOW_HOURS, allPublished, captionFor, escapeLinkedInText, isVideoPath, linksFrom, mediaProblem, publishPlan, readPublishState, type AutoPlatform, type PlatformResult, type PublishState } from './rules-bridge';
import { graph, linkedin, mediaLinks, socialAccounts, type LinkedInAccount, type MetaAccount, type SocialAccounts } from './accounts.server';
import type { Database } from '@/integrations/supabase/types';

type Post = Database['public']['Tables']['mkt_posts']['Row'];
type Media = { path: string; url: string; video: boolean };
type Outcome = Omit<PlatformResult, 'tries' | 'at'>;

async function admin() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }

async function facebook(acc: MetaAccount, text: string, media: Media[]): Promise<Outcome> {
  const page = encodeURIComponent(acc.pageId); const t = acc.pageToken;
  const video = media.find(m => m.video); const images = media.filter(m => !m.video);
  if (video) { const r = await graph<{ id: string }>('POST', `/${page}/videos`, t, { file_url: video.url, description: text }); return { status: 'done', id: r.id, url: `https://www.facebook.com/${r.id}` }; }
  if (images.length === 1) { const r = await graph<{ id: string; post_id?: string }>('POST', `/${page}/photos`, t, { url: images[0]!.url, caption: text }); const id = r.post_id ?? r.id; return { status: 'done', id, url: `https://www.facebook.com/${id}` }; }
  const attached: { media_fbid: string }[] = [];
  for (const m of images) attached.push({ media_fbid: (await graph<{ id: string }>('POST', `/${page}/photos`, t, { url: m.url, published: false })).id });
  const r = await graph<{ id: string }>('POST', `/${page}/feed`, t, { message: text, ...(attached.length ? { attached_media: attached } : {}) });
  return { status: 'done', id: r.id, url: `https://www.facebook.com/${r.id}` };
}

/** Instagram works in two steps: make a media container, then publish it once Instagram has processed it. */
async function instagram(acc: MetaAccount, text: string, media: Media[], prev: PlatformResult | undefined): Promise<Outcome> {
  const ig = encodeURIComponent(acc.igId); const t = acc.pageToken;
  let container = prev?.status === 'processing' ? prev.container : undefined;
  if (!container) {
    if (media.length === 1) {
      const m = media[0]!;
      container = (await graph<{ id: string }>('POST', `/${ig}/media`, t, m.video ? { media_type: 'REELS', video_url: m.url, caption: text } : { image_url: m.url, caption: text })).id;
    } else {
      const children: string[] = [];
      for (const m of media) children.push((await graph<{ id: string }>('POST', `/${ig}/media`, t, m.video ? { media_type: 'VIDEO', video_url: m.url, is_carousel_item: true } : { image_url: m.url, is_carousel_item: true })).id);
      container = (await graph<{ id: string }>('POST', `/${ig}/media`, t, { media_type: 'CAROUSEL', children: children.join(','), caption: text })).id;
    }
  }
  const st = await graph<{ status_code?: string; status?: string }>('GET', `/${encodeURIComponent(container)}?fields=status_code,status`, t);
  if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') return { status: 'failed', error: `Instagram could not process the file (${st.status ?? st.status_code}).` };
  if (st.status_code && st.status_code !== 'FINISHED') return { status: 'processing', container };
  const done = await graph<{ id: string }>('POST', `/${ig}/media_publish`, t, { creation_id: container });
  const link = await graph<{ permalink?: string }>('GET', `/${encodeURIComponent(done.id)}?fields=permalink`, t).catch(() => ({ permalink: '' }));
  return { status: 'done', id: done.id, url: link.permalink || `https://www.instagram.com/${acc.igUsername}` };
}

async function linkedinPost(acc: LinkedInAccount, text: string, media: Media[]): Promise<Outcome> {
  let image: string | undefined;
  const pic = media.find(m => !m.video);
  if (pic) {
    const { data } = await linkedin('POST', '/rest/images?action=initializeUpload', acc, { initializeUploadRequest: { owner: acc.orgUrn } });
    const value = data['value'] as { uploadUrl: string; image: string };
    const file = await fetch(pic.url); if (!file.ok) throw new Error(`The picture could not be read [${file.status}].`);
    const up = await fetch(value.uploadUrl, { method: 'PUT', headers: { Authorization: `Bearer ${acc.token}` }, body: await file.arrayBuffer() });
    if (!up.ok) throw new Error(`LinkedIn picture upload failed [${up.status}]: ${(await up.text()).slice(0, 200)}`);
    image = value.image;
  }
  const { headers } = await linkedin('POST', '/rest/posts', acc, {
    author: acc.orgUrn, commentary: escapeLinkedInText(text), visibility: 'PUBLIC', lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false,
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    ...(image ? { content: { media: { id: image } } } : {}),
  });
  const urn = headers.get('x-restli-id') ?? '';
  return { status: 'done', id: urn, url: urn ? `https://www.linkedin.com/feed/update/${urn}` : 'https://www.linkedin.com' };
}

async function publishOne(post: Post, platform: AutoPlatform, accounts: SocialAccounts, media: Media[], prev: PlatformResult | undefined): Promise<Outcome> {
  const problem = mediaProblem(platform, post.media_type === 'none' ? [] : post.media_paths);
  if (problem) return { status: 'failed', error: problem };
  const text = captionFor(post, platform);
  const files = post.media_type === 'none' ? [] : media;
  try {
    if (platform === 'facebook') return await facebook(accounts.meta!, text, files);
    if (platform === 'instagram') return await instagram(accounts.meta!, text, files, prev);
    return await linkedinPost(accounts.linkedin!, text, files);
  } catch (e) { return { status: 'failed', error: (e instanceof Error ? e.message : 'Publishing failed.').slice(0, 400) }; }
}

/** Publishes one post's open platforms and records the result; returns whether it is now fully published. */
async function publishPost(post: Post, accounts: SocialAccounts) {
  const db = await admin();
  const state: PublishState = { ...readPublishState(post.publish_state) };
  const plan = publishPlan(post.platforms, accounts.connected, state);
  if (!plan.auto.length) return { published: false, tried: 0 };
  const media = (await mediaLinks(post.media_paths)).map(m => ({ ...m, video: isVideoPath(m.path) }));
  for (const p of plan.auto) {
    const prev = state[p];
    const r = await publishOne(post, p, accounts, media, prev);
    const tries = (prev?.tries ?? 0) + (r.status === 'failed' ? 1 : 0);
    state[p] = { ...r, tries, at: new Date().toISOString() };
  }
  const errors = Object.entries(state).filter(([, r]) => r?.status === 'failed').map(([k, r]) => `${k}: ${r?.error ?? 'failed'}`);
  const { error } = await db.from('mkt_posts').update({ publish_state: state, publish_attempts: post.publish_attempts + 1, publish_error: errors.join(' · ').slice(0, 900), publish_claimed_at: null }).eq('id', post.id);
  if (error) throw new Error(`Publishing result could not be saved: ${error.message}`);
  const published = allPublished(post.platforms, state);
  if (published) {
    const { error: e2 } = await db.rpc('mkt_post_auto_published', { _post: post.id, _links: linksFrom(state) });
    if (e2) throw new Error(`Post could not be marked published: ${e2.message}`);
  } else {
    // Keep the live links on the post so the manager only adds the hand-posted platforms.
    await db.from('mkt_posts').update({ publish_links: { ...(post.publish_links as Record<string, string>), ...linksFrom(state) } }).eq('id', post.id);
  }
  return { published, tried: plan.auto.length };
}

/** Scheduled: every approved post whose go-live time has come (within the last day) and has automatic publishing on. */
export async function runSocialPublish(limit = 5) {
  const accounts = await socialAccounts();
  if (!accounts.meta && !accounts.linkedin) return { connected: false, due: 0, published: 0 };
  const db = await admin(); const now = new Date();
  const staleClaim = new Date(now.getTime() - 15 * 60_000).toISOString();
  const { data, error } = await db.from('mkt_posts').select('*').eq('status', 'approved').eq('auto_publish', true)
    .lte('scheduled_at', now.toISOString()).gte('scheduled_at', new Date(now.getTime() - AUTO_PUBLISH_WINDOW_HOURS * 3_600_000).toISOString())
    .or(`publish_claimed_at.is.null,publish_claimed_at.lt.${staleClaim}`).order('scheduled_at').limit(limit);
  if (error) { if (/column|does not exist/i.test(error.message)) return { setupMissing: true, connected: true, due: 0, published: 0 }; throw error; }
  let published = 0; let tried = 0;
  for (const post of data ?? []) {
    // Claim the post so two runs never publish it twice.
    const claim = await db.from('mkt_posts').update({ publish_claimed_at: now.toISOString() }).eq('id', post.id).or(`publish_claimed_at.is.null,publish_claimed_at.lt.${staleClaim}`).select('id');
    if (claim.error || !claim.data?.length) continue;
    try { const r = await publishPost(post, accounts); tried += r.tried; if (r.published) published++; }
    catch (e) { console.error('Social publish failed for', post.code, e); await db.from('mkt_posts').update({ publish_claimed_at: null, publish_error: (e instanceof Error ? e.message : 'failed').slice(0, 900) }).eq('id', post.id); }
  }
  return { connected: true, due: data?.length ?? 0, tried, published };
}

/** Manager's "Publish now": same path as the schedule, for one approved post, ignoring its go-live time. */
export async function publishPostNow(postId: string) {
  const accounts = await socialAccounts();
  if (!accounts.meta && !accounts.linkedin) throw new Error('No social account is connected yet. Connect them in Brand accounts.');
  const db = await admin();
  const { data: post, error } = await db.from('mkt_posts').select('*').eq('id', postId).maybeSingle();
  if (error || !post) throw new Error('Post not found.');
  if (post.status !== 'approved') throw new Error('Only approved posts can be published.');
  const r = await publishPost(post, accounts);
  if (!r.tried) throw new Error('Nothing to publish automatically: the chosen platforms are done, not connected, or need posting by hand.');
  const { data: after } = await db.from('mkt_posts').select('status, publish_state, publish_error').eq('id', postId).maybeSingle();
  return { published: r.published, state: readPublishState(after?.publish_state), error: after?.publish_error ?? '' };
}
