// Server-only: likes, comments, shares, reach, impressions and followers from the platforms' own APIs.
// Runs from /api/public/jobs/social-metrics (every 30 minutes) and the "Refresh numbers" button.
import { emptyMetrics, insightValues, readPublishState, type Metrics } from '@/lib/marketing/social';
import { graph, linkedin, socialAccounts, type LinkedInAccount, type MetaAccount } from './accounts.server';
import { pullLinkedInComments } from './inbox.server';

async function admin() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }
const istDay = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

async function facebookPost(acc: MetaAccount, id: string): Promise<Metrics> {
  const m = emptyMetrics(); const e = encodeURIComponent(id);
  const r = await graph<Record<string, unknown>>('GET', `/${e}?fields=shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)`, acc.pageToken);
  m.likes = num((r['reactions'] as { summary?: { total_count?: number } } | undefined)?.summary?.total_count);
  m.comments = num((r['comments'] as { summary?: { total_count?: number } } | undefined)?.summary?.total_count);
  m.shares = num((r['shares'] as { count?: number } | undefined)?.count);
  const ins = insightValues(await graph('GET', `/${e}/insights?metric=post_impressions,post_impressions_unique,post_clicks,post_video_views`, acc.pageToken).catch(() => ({})));
  m.impressions = num(ins['post_impressions']); m.reach = num(ins['post_impressions_unique']); m.clicks = num(ins['post_clicks']); m.video_views = num(ins['post_video_views']);
  return m;
}

async function instagramPost(acc: MetaAccount, id: string): Promise<Metrics> {
  const m = emptyMetrics(); const e = encodeURIComponent(id);
  const r = await graph<{ like_count?: number; comments_count?: number }>('GET', `/${e}?fields=like_count,comments_count`, acc.pageToken);
  m.likes = num(r.like_count); m.comments = num(r.comments_count);
  const ins = insightValues(await graph('GET', `/${e}/insights?metric=reach,saved,shares,views`, acc.pageToken).catch(() => graph('GET', `/${e}/insights?metric=reach,saved,shares`, acc.pageToken).catch(() => ({}))));
  m.reach = num(ins['reach']); m.saves = num(ins['saved']); m.shares = num(ins['shares']); m.video_views = num(ins['views']); m.impressions = num(ins['views']);
  return m;
}

async function linkedinPost(acc: LinkedInAccount, urn: string): Promise<Metrics> {
  const m = emptyMetrics();
  const kind = urn.startsWith('urn:li:ugcPost') ? 'ugcPosts' : 'shares';
  const { data } = await linkedin('GET', `/rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(acc.orgUrn)}&${kind}=List(${encodeURIComponent(urn)})`, acc);
  const s = ((data['elements'] as { totalShareStatistics?: Record<string, number> }[] | undefined)?.[0]?.totalShareStatistics) ?? {};
  m.likes = num(s['likeCount']); m.comments = num(s['commentCount']); m.shares = num(s['shareCount']); m.clicks = num(s['clickCount']);
  m.impressions = num(s['impressionCount']); m.reach = num(s['uniqueImpressionsCount']);
  return m;
}

/** Refreshes numbers for posts published in the last `days` days, follower counts, and LinkedIn comments. */
export async function runSocialMetrics(days = 30) {
  const accounts = await socialAccounts();
  if (!accounts.meta && !accounts.linkedin) return { connected: false, posts: 0, failed: 0 };
  const db = await admin();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data: posts, error } = await db.from('mkt_posts').select('id, platforms, publish_state, published_at').gte('published_at', since).order('published_at', { ascending: false }).limit(100);
  if (error) throw error;
  let done = 0; let failed = 0; const linkedinUrns: string[] = [];
  for (const p of posts ?? []) {
    const state = readPublishState(p.publish_state);
    for (const [platform, r] of Object.entries(state)) {
      if (r?.status !== 'done' || !r.id) continue;
      let m: Metrics | null = null; let err = '';
      try {
        if (platform === 'facebook' && accounts.meta) m = await facebookPost(accounts.meta, r.id);
        else if (platform === 'instagram' && accounts.meta) m = await instagramPost(accounts.meta, r.id);
        else if (platform === 'linkedin' && accounts.linkedin) { linkedinUrns.push(r.id); m = await linkedinPost(accounts.linkedin, r.id); }
        else continue;
      } catch (e) { err = (e instanceof Error ? e.message : 'failed').slice(0, 300); failed++; }
      const row = { post_id: p.id, platform, external_id: r.id, ...(m ?? {}), error: err, fetched_at: new Date().toISOString() };
      const { error: e2 } = await db.from('mkt_post_metrics').upsert(row, { onConflict: 'post_id,platform' });
      if (e2) throw new Error(`Numbers could not be saved: ${e2.message}`);
      if (m) done++;
    }
  }
  const followers: { platform: string; followers: number; handle: string; url: string }[] = [];
  if (accounts.meta) {
    const fb = await graph<{ followers_count?: number; fan_count?: number; name?: string; link?: string }>('GET', `/${encodeURIComponent(accounts.meta.pageId)}?fields=followers_count,fan_count,name,link`, accounts.meta.pageToken).catch(() => null);
    if (fb) followers.push({ platform: 'facebook', followers: num(fb.followers_count ?? fb.fan_count), handle: fb.name ?? accounts.meta.pageName, url: fb.link ?? '' });
    if (accounts.meta.igId) {
      const ig = await graph<{ followers_count?: number; username?: string }>('GET', `/${encodeURIComponent(accounts.meta.igId)}?fields=followers_count,username`, accounts.meta.pageToken).catch(() => null);
      if (ig) followers.push({ platform: 'instagram', followers: num(ig.followers_count), handle: ig.username ? `@${ig.username}` : '', url: ig.username ? `https://www.instagram.com/${ig.username}` : '' });
    }
  }
  if (accounts.linkedin) {
    const li = await linkedin('GET', `/rest/networkSizes/${encodeURIComponent(accounts.linkedin.orgUrn)}?edgeType=COMPANY_FOLLOWED_BY_MEMBER`, accounts.linkedin).catch(() => null);
    if (li) followers.push({ platform: 'linkedin', followers: num(li.data['firstDegreeSize']), handle: 'Company page', url: `https://www.linkedin.com/company/${accounts.linkedin.orgUrn.split(':').pop()}` });
  }
  const day = istDay();
  for (const f of followers) {
    await db.from('mkt_account_metrics').upsert({ platform: f.platform, day, followers: f.followers, fetched_at: new Date().toISOString() }, { onConflict: 'platform,day' });
    const { data: acc } = await db.from('mkt_accounts').select('id').eq('platform', f.platform).order('created_at').limit(1);
    if (acc?.[0]) await db.from('mkt_accounts').update({ followers: f.followers }).eq('id', acc[0].id);
    else if (f.handle) await db.from('mkt_accounts').insert({ platform: f.platform, handle: f.handle, url: f.url, followers: f.followers });
  }
  const newComments = await pullLinkedInComments(linkedinUrns).catch(() => 0);
  return { connected: true, posts: done, failed, followers: followers.length, newComments };
}
