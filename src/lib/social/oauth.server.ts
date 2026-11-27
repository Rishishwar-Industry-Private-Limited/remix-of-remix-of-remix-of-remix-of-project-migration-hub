// Server-only: "Connect Facebook & Instagram" / "Connect LinkedIn" (official login, no password sharing).
// The signed state names who started it and expires in 10 minutes; tokens are stored encrypted in Admin → Integrations.
import { linkedinOAuthUrl, linkedinVersion, metaOAuthUrl, readOAuthState, signOAuthState } from '@/lib/marketing/social';
import { GRAPH, SocialApiError } from './accounts.server';

type Provider = 'meta_social' | 'linkedin_social';
export type MetaPage = { id: string; name: string; token: string; igId: string; igUsername: string };

async function admin() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }
async function stateSecret() {
  const { integrationsKeySource } = await import('@/lib/integrations/store.server');
  const s = integrationsKeySource(); if (!s) throw new Error('The server has no encryption key.');
  return s;
}
const callbackPath = (p: Provider) => (p === 'meta_social' ? '/api/public/social/oauth/meta' : '/api/public/social/oauth/linkedin');

export async function startConnect(provider: Provider, uid: string, origin: string) {
  const { loadIntegration } = await import('@/lib/integrations/store.server');
  const row = await loadIntegration(await admin(), provider);
  const id = provider === 'meta_social' ? row?.config['app_id'] : row?.config['client_id'];
  const secret = provider === 'meta_social' ? row?.secrets['app_secret'] : row?.secrets['client_secret'];
  if (!id || !secret) throw new Error(`Admin first saves the ${provider === 'meta_social' ? 'Meta app ID and secret' : 'LinkedIn app Client ID and secret'} in Admin → Integrations.`);
  if (provider === 'linkedin_social' && !row?.config['organization_id']) throw new Error('Admin first saves the LinkedIn company page ID in Admin → Integrations.');
  const state = await signOAuthState({ uid, provider, exp: Date.now() + 10 * 60_000 }, await stateSecret());
  const redirect = `${origin}${callbackPath(provider)}`;
  return provider === 'meta_social' ? metaOAuthUrl(id, redirect, state) : linkedinOAuthUrl(id, redirect, state);
}

async function saveConnection(provider: Provider, uid: string, config: Record<string, string>, secrets: Record<string, string>, message: string) {
  const db = await admin();
  const { loadIntegration, encryptSecrets } = await import('@/lib/integrations/store.server');
  const prev = await loadIntegration(db, provider);
  const now = new Date().toISOString();
  const { error } = await db.from('integration_connections').upsert({
    provider, config: { ...(prev?.config ?? {}), ...config }, secret_cipher: await encryptSecrets({ ...(prev?.secrets ?? {}), ...secrets }),
    status: 'connected', last_error: '', last_tested_at: now, connected_at: now, connected_by: uid, updated_by: uid, updated_at: now, enabled: true,
  });
  if (error) throw new Error(`Saving the connection failed: ${error.message}`);
  await db.from('integration_sync_logs').insert({ provider, action: 'connect', ok: true, message, actor_id: uid });
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init); const text = await res.text();
  if (!res.ok) { console.error(`OAuth call failed [${res.status}]: ${text.slice(0, 400)}`); throw new SocialApiError(res.status, `Sign-in step failed [${res.status}]: ${text.slice(0, 200)}`); }
  return JSON.parse(text) as T;
}

/** Saves one chosen Facebook Page (and its Instagram account) as the brand page. */
export async function saveMetaPage(uid: string, page: MetaPage, pages: MetaPage[]) {
  await saveConnection('meta_social', uid, { page_id: page.id, page_name: page.name, instagram_id: page.igId, instagram_username: page.igUsername }, { page_access_token: page.token, pages_json: JSON.stringify(pages) }, `Connected Facebook Page ${page.name}${page.igUsername ? ` and Instagram @${page.igUsername}` : ''}.`);
  // Ask Meta to send this page's comments and messages to our webhook (needs the app's webhook set up; failures are only logged).
  await fetch(`${GRAPH}/${encodeURIComponent(page.id)}/subscribed_apps`, { method: 'POST', headers: { Authorization: `Bearer ${page.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ subscribed_fields: 'feed,messages' }) })
    .then(async r => { if (!r.ok) console.error('Page webhook subscription failed', r.status, (await r.text()).slice(0, 300)); }).catch(e => console.error('Page webhook subscription failed', e));
}

export async function finishConnect(provider: Provider, request: Request): Promise<string> {
  const url = new URL(request.url);
  const back = (q: string) => `${url.origin}/marketing?${q}#m-accounts`;
  try { return await finish(provider, url, back); }
  catch (e) { console.error('Social connect failed', provider, e); return back('social_error=' + encodeURIComponent('Connecting failed on the server. Please try again or ask Admin to check Integrations.')); }
}

async function finish(provider: Provider, url: URL, back: (q: string) => string): Promise<string> {
  const err = url.searchParams.get('error_description') || url.searchParams.get('error');
  if (err) return back(`social_error=${encodeURIComponent(err.slice(0, 150))}`);
  const code = url.searchParams.get('code'); const st = await readOAuthState(url.searchParams.get('state') ?? '', await stateSecret());
  if (!code || !st || st.provider !== provider) return back('social_error=' + encodeURIComponent('The sign-in link expired or was changed. Please press Connect again.'));
  const { loadIntegration } = await import('@/lib/integrations/store.server');
  const row = await loadIntegration(await admin(), provider);
  const redirect = `${url.origin}${callbackPath(provider)}`;
  try {
    if (provider === 'meta_social') {
      const appId = row?.config['app_id'] ?? ''; const secret = row?.secrets['app_secret'] ?? '';
      const short = await getJson<{ access_token: string }>(`${GRAPH}/oauth/access_token?${new URLSearchParams({ client_id: appId, client_secret: secret, redirect_uri: redirect, code })}`);
      const long = await getJson<{ access_token: string }>(`${GRAPH}/oauth/access_token?${new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: appId, client_secret: secret, fb_exchange_token: short.access_token })}`);
      // Page tokens made from a long-lived user token do not expire.
      const list = await getJson<{ data?: { id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string } }[] }>(`${GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=50`, { headers: { Authorization: `Bearer ${long.access_token}` } });
      const pages: MetaPage[] = (list.data ?? []).map(p => ({ id: p.id, name: p.name, token: p.access_token, igId: p.instagram_business_account?.id ?? '', igUsername: p.instagram_business_account?.username ?? '' }));
      if (!pages.length) return back('social_error=' + encodeURIComponent('No Facebook Page was shared. Press Connect again and tick the brand page.'));
      const chosen = pages.find(p => p.id === row?.config['page_id']) ?? pages[0]!;
      await saveMetaPage(st.uid, chosen, pages);
      return back(`social=meta${pages.length > 1 ? '&pick=1' : ''}`);
    }
    const clientId = row?.config['client_id'] ?? ''; const secret = row?.secrets['client_secret'] ?? '';
    const tok = await getJson<{ access_token: string; expires_in?: number; refresh_token?: string; refresh_token_expires_in?: number }>('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: clientId, client_secret: secret }),
    });
    const expires = new Date(Date.now() + (tok.expires_in ?? 60 * 86_400) * 1000).toISOString();
    await saveConnection('linkedin_social', st.uid, { token_expires_at: expires, api_version: linkedinVersion() }, { access_token: tok.access_token, ...(tok.refresh_token ? { refresh_token: tok.refresh_token } : {}) }, `Connected LinkedIn (valid until ${expires.slice(0, 10)}).`);
    return back('social=linkedin');
  } catch (e) {
    console.error('Social connect failed', provider, e);
    return back('social_error=' + encodeURIComponent((e instanceof Error ? e.message : 'Connecting failed.').slice(0, 150)));
  }
}
