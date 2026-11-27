// Social media automation rules shared by the Marketing screens and the server jobs. Browser-safe and tested in social.test.ts.

/** Platforms the app can publish to by itself; every other platform stays "post by hand + paste the link". */
export const AUTO_PLATFORMS = ['facebook', 'instagram', 'linkedin'] as const;
export type AutoPlatform = (typeof AUTO_PLATFORMS)[number];
export const isAutoPlatform = (p: string): p is AutoPlatform => (AUTO_PLATFORMS as readonly string[]).includes(p);
/** Which Admin → Integrations connection serves each platform. */
export const providerFor = (p: AutoPlatform) => (p === 'linkedin' ? 'linkedin_social' : 'meta_social');

/** Tries per platform before the post is left for the team to publish by hand. */
export const MAX_PUBLISH_TRIES = 3;
/** Only posts whose go-live time passed in this window go out by themselves (no surprise posting of old approvals). */
export const AUTO_PUBLISH_WINDOW_HOURS = 24;

export type PlatformResult = { status: 'done' | 'failed' | 'processing'; id?: string; url?: string; container?: string; error?: string; tries?: number; at?: string };
export type PublishState = Partial<Record<string, PlatformResult>>;
export type Connected = Partial<Record<AutoPlatform, boolean>>;

export function readPublishState(v: unknown): PublishState {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as PublishState) : {};
}

/** Is an approved post due for automatic publishing now? */
export function isDue(post: { status: string; auto_publish: boolean; scheduled_at: string | null }, now: Date = new Date()): boolean {
  if (post.status !== 'approved' || !post.auto_publish || !post.scheduled_at) return false;
  const at = new Date(post.scheduled_at).getTime();
  return at <= now.getTime() && at >= now.getTime() - AUTO_PUBLISH_WINDOW_HOURS * 3_600_000;
}

/** What the publish job should do for one post: platforms to try now, and platforms the team must post by hand. */
export function publishPlan(platforms: string[], connected: Connected, state: PublishState): { auto: AutoPlatform[]; manual: string[] } {
  const auto: AutoPlatform[] = []; const manual: string[] = [];
  for (const p of platforms) {
    const r = state[p];
    if (r?.status === 'done') continue;
    if (!isAutoPlatform(p) || !connected[p]) { manual.push(p); continue; }
    if (r?.status === 'failed' && (r.tries ?? 0) >= MAX_PUBLISH_TRIES) { manual.push(p); continue; }
    auto.push(p);
  }
  return { auto, manual };
}

/** The post counts as published only when every chosen platform went out. */
export function allPublished(platforms: string[], state: PublishState): boolean {
  return platforms.length > 0 && platforms.every(p => state[p]?.status === 'done');
}

/** Live links collected from the platform results. */
export function linksFrom(state: PublishState): Record<string, string> {
  return Object.fromEntries(Object.entries(state).flatMap(([k, r]) => (r?.status === 'done' && r.url ? [[k, r.url]] : [])));
}

export const isVideoPath = (path: string) => /\.(mp4|mov|m4v|webm)$/i.test(path);
export const isJpegPath = (path: string) => /\.(jpe?g)$/i.test(path);

/** Reasons a platform cannot take this post, checked before calling it. Empty string = fine. */
export function mediaProblem(platform: AutoPlatform, mediaPaths: string[]): string {
  const videos = mediaPaths.filter(isVideoPath); const images = mediaPaths.filter(p => !isVideoPath(p));
  if (platform === 'instagram') {
    if (!mediaPaths.length) return 'Instagram needs a picture or a video.';
    if (mediaPaths.length > 10) return 'Instagram takes at most 10 files in one post.';
    if (images.some(p => !isJpegPath(p))) return 'Instagram accepts only JPG pictures — save the picture as JPG and upload again.';
  }
  if (platform === 'linkedin') {
    if (videos.length) return 'LinkedIn videos are not sent automatically yet — post this one by hand.';
    if (images.length > 1) return 'LinkedIn takes one picture automatically — keep one picture or post by hand.';
  }
  if (platform === 'facebook' && videos.length && images.length) return 'Facebook cannot mix pictures and a video in one post.';
  if (videos.length > 1 && platform !== 'instagram') return 'Only one video per post.';
  return '';
}

/** LinkedIn's post text format treats these characters as markup, so they are escaped to show as typed. */
export function escapeLinkedInText(text: string): string {
  return text.replace(/[\\|{}@[\]()<>#*_~]/g, ch => `\\${ch}`);
}

/** LinkedIn's API wants a recent YYYYMM version; two months back is always live. */
export function linkedinVersion(now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Permissions asked for when connecting (Meta app needs these approved for live use). */
export const META_SCOPES = [
  'pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'pages_manage_engagement', 'pages_read_user_content', 'pages_messaging',
  'instagram_basic', 'instagram_content_publish', 'instagram_manage_comments', 'instagram_manage_messages', 'instagram_manage_insights', 'read_insights', 'business_management',
];
export const LINKEDIN_SCOPES = ['r_organization_social', 'w_organization_social', 'rw_organization_admin'];
export const GRAPH_VERSION = 'v21.0';

export function metaOAuthUrl(appId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: appId, redirect_uri: redirectUri, state, response_type: 'code', scope: META_SCOPES.join(',') });
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${q}`;
}
export function linkedinOAuthUrl(clientId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, state, scope: LINKEDIN_SCOPES.join(' ') });
  return `https://www.linkedin.com/oauth/v2/authorization?${q}`;
}

// ---------- Signed "state" for the connect buttons (who started it, which service, expires in 10 minutes) ----------
const enc = new TextEncoder();
const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(`riloyd-social-oauth:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
export type OAuthState = { uid: string; provider: 'meta_social' | 'linkedin_social'; exp: number };
export async function signOAuthState(s: OAuthState, secret: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(s)));
  return `${body}.${await hmac(secret, body)}`;
}
export async function readOAuthState(token: string, secret: string, now: number = Date.now()): Promise<OAuthState | null> {
  const [body, sig] = token.split('.');
  if (!body || !sig || (await hmac(secret, body)) !== sig) return null;
  try {
    const s = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/'))) as OAuthState;
    if (typeof s.uid !== 'string' || !['meta_social', 'linkedin_social'].includes(s.provider) || typeof s.exp !== 'number' || s.exp < now) return null;
    return s;
  } catch { return null; }
}

// ---------- Meta webhook → inbox items ----------
export type InboxIngest = { platform: 'facebook' | 'instagram'; kind: 'comment' | 'message' | 'mention'; external_id: string; external_parent: string; from_name: string; handle: string; message: string; url: string; received_at: string };
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const when = (v: unknown) => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) && n > 0 ? new Date(n < 1e12 ? n * 1000 : n).toISOString() : new Date().toISOString(); };

/** Reads comments, mentions and direct messages out of a Meta webhook delivery. Our own page's posts/echoes are skipped. */
export function inboxItemsFromWebhook(body: unknown): InboxIngest[] {
  const b = obj(body); const object = str(b['object']); const out: InboxIngest[] = [];
  if (object !== 'page' && object !== 'instagram') return out;
  const platform = object === 'page' ? 'facebook' : 'instagram';
  for (const e of arr(b['entry'])) {
    const entry = obj(e); const ownId = str(entry['id']);
    for (const c of arr(entry['changes'])) {
      const ch = obj(c); const field = str(ch['field']); const v = obj(ch['value']);
      if (platform === 'facebook' && field === 'feed' && str(v['item']) === 'comment' && str(v['verb']) === 'add') {
        const from = obj(v['from']); const id = str(v['comment_id']);
        if (!id || str(from['id']) === ownId) continue;
        out.push({ platform, kind: 'comment', external_id: id, external_parent: str(v['post_id']), from_name: str(from['name']), handle: '', message: str(v['message']), url: `https://www.facebook.com/${id}`, received_at: when(v['created_time']) });
      }
      if (platform === 'instagram' && field === 'comments') {
        const from = obj(v['from']); const id = str(v['id']);
        if (!id || str(from['id']) === ownId) continue;
        out.push({ platform, kind: 'comment', external_id: id, external_parent: str(obj(v['media'])['id']), from_name: str(from['username']), handle: str(from['username']) ? `@${str(from['username'])}` : '', message: str(v['text']), url: '', received_at: when(entry['time']) });
      }
      if (platform === 'instagram' && field === 'mentions') {
        const id = str(v['comment_id']) || str(v['media_id']);
        if (!id) continue;
        out.push({ platform, kind: 'mention', external_id: `mention:${id}`, external_parent: str(v['comment_id']), from_name: '', handle: '', message: 'Mentioned the brand', url: '', received_at: when(entry['time']) });
      }
    }
    for (const m of arr(entry['messaging'])) {
      const ev = obj(m); const msg = obj(ev['message']); const sender = str(obj(ev['sender'])['id']);
      const mid = str(msg['mid']); const text = str(msg['text']);
      if (!mid || msg['is_echo'] === true || sender === ownId) continue;
      const files = arr(msg['attachments']).length;
      out.push({ platform, kind: 'message', external_id: mid, external_parent: sender, from_name: '', handle: '', message: text || (files ? `Sent ${files} attachment(s)` : ''), url: '', received_at: when(ev['timestamp']) });
    }
  }
  return out;
}

// ---------- Engagement numbers ----------
export type Metrics = { likes: number; comments: number; shares: number; saves: number; reach: number; impressions: number; clicks: number; video_views: number };
export const emptyMetrics = (): Metrics => ({ likes: 0, comments: 0, shares: 0, saves: 0, reach: 0, impressions: 0, clicks: 0, video_views: 0 });
export function sumMetrics(rows: Partial<Metrics>[]): Metrics {
  const t = emptyMetrics();
  for (const r of rows) for (const k of Object.keys(t) as (keyof Metrics)[]) t[k] += Number(r[k]) || 0;
  return t;
}
/** Interactions (likes + comments + shares + saves) per 100 people reached; 0 when nothing was reached. */
export function engagementRate(m: Partial<Metrics>): number {
  const reach = Number(m.reach) || Number(m.impressions) || 0;
  if (!reach) return 0;
  const inter = (Number(m.likes) || 0) + (Number(m.comments) || 0) + (Number(m.shares) || 0) + (Number(m.saves) || 0);
  return Math.round((inter / reach) * 1000) / 10;
}
/** Reads Meta insights `data: [{ name, values: [{ value }] }]` into a name → number map. */
export function insightValues(body: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of arr(obj(body)['data'])) {
    const x = obj(d); const v = obj(arr(x['values'])[0])['value'];
    const n = typeof v === 'number' ? v : Number(v);
    if (str(x['name']) && Number.isFinite(n)) out[str(x['name'])] = n;
  }
  return out;
}
