// Server-only: the brand's connected Facebook Page / Instagram / LinkedIn accounts and small API helpers.
// Keys come only from Admin → Integrations (encrypted); nothing here is sent to a browser.
import { GRAPH_VERSION, linkedinVersion, type Connected } from '@/lib/marketing/social';

export const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
export const LINKEDIN = 'https://api.linkedin.com';

export type MetaAccount = { pageId: string; pageToken: string; igId: string; appSecret: string; verifyToken: string; pageName: string; igUsername: string };
export type LinkedInAccount = { orgUrn: string; token: string; version: string; expiresAt: string };
export type SocialAccounts = { meta: MetaAccount | null; linkedin: LinkedInAccount | null; connected: Connected };

/** A provider error with its status and the provider's own message, so the team sees the real reason. */
export class SocialApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
function providerMessage(status: number, text: string, who: string) {
  let msg = text.slice(0, 300);
  try { const j = JSON.parse(text) as { error?: { message?: string; error_user_msg?: string }; message?: string }; msg = j.error?.error_user_msg || j.error?.message || j.message || msg; } catch { /* plain text */ }
  return `${who} [${status}]: ${msg}`;
}

export async function graph<T = Record<string, unknown>>(method: 'GET' | 'POST', path: string, token: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${GRAPH}${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await res.text();
  if (!res.ok) { console.error(`Meta ${method} ${path.split('?')[0]} failed [${res.status}]: ${text.slice(0, 500)}`); throw new SocialApiError(res.status, providerMessage(res.status, text, 'Meta')); }
  return (text ? JSON.parse(text) : {}) as T;
}

export async function linkedin(method: 'GET' | 'POST', path: string, acc: Pick<LinkedInAccount, 'token' | 'version'>, body?: unknown): Promise<{ data: Record<string, unknown>; headers: Headers }> {
  const res = await fetch(`${LINKEDIN}${path}`, { method, headers: { Authorization: `Bearer ${acc.token}`, 'LinkedIn-Version': acc.version, 'X-Restli-Protocol-Version': '2.0.0', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await res.text();
  if (!res.ok) { console.error(`LinkedIn ${method} ${path.split('?')[0]} failed [${res.status}]: ${text.slice(0, 500)}`); throw new SocialApiError(res.status, providerMessage(res.status, text, 'LinkedIn')); }
  return { data: text ? JSON.parse(text) as Record<string, unknown> : {}, headers: res.headers };
}

export async function socialAccounts(): Promise<SocialAccounts> {
  const { integrationCredentials } = await import('@/lib/integrations/store.server');
  const [m, l] = await Promise.all([integrationCredentials('meta_social').catch(() => null), integrationCredentials('linkedin_social').catch(() => null)]);
  const meta = m?.['page_id'] && m['page_access_token'] ? { pageId: m['page_id'], pageToken: m['page_access_token'], igId: m['instagram_id'] ?? '', appSecret: m['app_secret'] ?? '', verifyToken: m['verify_token'] ?? '', pageName: m['page_name'] ?? '', igUsername: m['instagram_username'] ?? '' } : null;
  const expired = l?.['token_expires_at'] ? new Date(l['token_expires_at']).getTime() < Date.now() : false;
  const li = l?.['organization_id'] && l['access_token'] && !expired ? { orgUrn: `urn:li:organization:${l['organization_id'].replace(/\D/g, '')}`, token: l['access_token'], version: l['api_version'] || linkedinVersion(), expiresAt: l['token_expires_at'] ?? '' } : null;
  return { meta, linkedin: li, connected: { facebook: Boolean(meta), instagram: Boolean(meta?.igId), linkedin: Boolean(li) } };
}

/** Admin → Integrations "Test connection" for the two social services. */
export async function testSocialConnection(provider: 'meta_social' | 'linkedin_social', creds: Record<string, string>): Promise<{ ok: boolean; message: string }> {
  try {
    if (provider === 'meta_social') {
      if (!creds['page_access_token'] || !creds['page_id']) return { ok: true, message: 'App keys saved. Now press "Connect Facebook & Instagram" in Marketing → Brand accounts.' };
      const page = await graph<{ name?: string }>('GET', `/${encodeURIComponent(creds['page_id'])}?fields=name`, creds['page_access_token']);
      let ig = '';
      if (creds['instagram_id']) { const r = await graph<{ username?: string }>('GET', `/${encodeURIComponent(creds['instagram_id'])}?fields=username`, creds['page_access_token']); ig = r.username ? ` and Instagram @${r.username}` : ''; }
      return { ok: true, message: `Connected to Facebook Page ${page.name ?? creds['page_id']}${ig}.` };
    }
    if (!creds['access_token']) return { ok: true, message: 'App keys saved. Now press "Connect LinkedIn" in Marketing → Brand accounts.' };
    const org = (creds['organization_id'] ?? '').replace(/\D/g, '');
    const { data } = await linkedin('GET', `/rest/organizations/${org}`, { token: creds['access_token'], version: creds['api_version'] || linkedinVersion() });
    return { ok: true, message: `Connected to LinkedIn page ${String((data['localizedName'] as string | undefined) ?? org)}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Connection test failed.' };
  }
}

/** Short-lived private links so Meta/LinkedIn can fetch the post's pictures and videos (the bucket stays private). */
export async function mediaLinks(paths: string[]): Promise<{ path: string; url: string }[]> {
  if (!paths.length) return [];
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.storage.from('marketing-assets').createSignedUrls(paths, 3 * 3600);
  if (error) throw new Error(`Post files could not be opened: ${error.message}`);
  return (data ?? []).flatMap(d => (d.signedUrl && d.path ? [{ path: d.path, url: d.signedUrl }] : []));
}
