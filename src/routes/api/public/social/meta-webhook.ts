import { createFileRoute } from '@tanstack/react-router';
import { fillServerEnvAliases } from '@/lib/server-env';
import { leadgenIdsFromWebhook, verifyMetaSignature } from '@/lib/meta-leads';
import { inboxItemsFromWebhook } from '@/lib/marketing/social';

/**
 * Meta webhook for the brand Page and Instagram account → Marketing Social inbox (and Lead Ads → CRM, so one address serves both).
 * GET: Meta's subscription check with the verify token saved in Admin → Integrations.
 * POST: must carry a valid X-Hub-Signature-256 made with the app secret; items are saved once (retries are harmless).
 */
async function creds() {
  const { integrationCredentials } = await import('@/lib/integrations/store.server');
  const [social, leads] = await Promise.all([integrationCredentials('meta_social').catch(() => null), integrationCredentials('meta_leads').catch(() => null)]);
  return { social, leads };
}

async function verify({ request }: { request: Request }) {
  fillServerEnvAliases(process.env as Record<string, string | undefined>);
  const url = new URL(request.url); const { social, leads } = await creds();
  const tokens = [social?.['verify_token'], leads?.['verify_token']].filter((t): t is string => Boolean(t));
  const given = url.searchParams.get('hub.verify_token') ?? '';
  if (url.searchParams.get('hub.mode') === 'subscribe' && given && tokens.includes(given)) {
    const challenge = url.searchParams.get('hub.challenge') ?? '';
    if (/^[A-Za-z0-9_-]{1,200}$/.test(challenge)) return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return new Response('Forbidden', { status: 403 });
}

async function receive({ request }: { request: Request }) {
  fillServerEnvAliases(process.env as Record<string, string | undefined>);
  const { social, leads } = await creds();
  const secrets = [social?.['app_secret'], leads?.['app_secret']].filter((s): s is string => Boolean(s));
  if (!secrets.length) return new Response('Not configured', { status: 503 });
  const raw = await request.text();
  if (raw.length > 500_000) return new Response('Too large', { status: 413 });
  const sig = request.headers.get('x-hub-signature-256');
  let ok = false; for (const s of secrets) if (await verifyMetaSignature(raw, sig, s)) { ok = true; break; }
  if (!ok) return new Response('Forbidden', { status: 403 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new Response('Bad request', { status: 400 }); }
  let failed = false;
  const items = inboxItemsFromWebhook(body);
  if (items.length) {
    try {
      const { fillMetaNames, saveInboxItems } = await import('@/lib/social/inbox.server');
      await saveInboxItems(await fillMetaNames(items));
    } catch (e) { failed = true; console.error('Social inbox webhook save failed', e); }
  }
  const leadIds = leadgenIdsFromWebhook(body);
  const leadToken = leads?.['page_access_token'] || social?.['page_access_token'];
  if (leadIds.length && leadToken) {
    const { saveMetaLeads } = await import('@/lib/meta-leads.server');
    if (await saveMetaLeads(leadIds, leadToken)) failed = true;
  }
  // A non-2xx answer makes Meta retry later; duplicates are skipped on retry.
  return new Response(failed ? 'Retry' : 'OK', { status: failed ? 500 : 200 });
}

export const Route = createFileRoute('/api/public/social/meta-webhook')({
  staticData: { sitemap: false },
  server: { handlers: { GET: verify, POST: receive } },
});
