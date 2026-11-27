import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { integrationDef } from './integrations/catalog';

const providerSchema = z.enum(['zoho_invoice', 'meta_leads', 'zoho_books', 'razorpay', 'zoho_payments', 'whatsapp_cloud', 'whatsapp_waha', 'zoho_mail', 'meta_social', 'linkedin_social', 'slack']);

async function requireAdmin(context: { supabase: { rpc: (fn: 'has_role', args: { _user_id: string; _role: 'admin' }) => PromiseLike<{ data: unknown }> }; userId: string }) {
  const { data } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (!data) throw new Error('Only an admin can manage integrations.');
}

async function testConnection(provider: string, creds: Record<string, string>): Promise<{ ok: boolean; message: string }> {
  try {
    if (provider === 'zoho_invoice') {
      const { zohoAccessToken } = await import('./integrations/zoho.server');
      const token = await zohoAccessToken(creds);
      const dc = ['in', 'com', 'eu'].includes(creds['data_center'] ?? '') ? creds['data_center'] : 'in';
      const res = await fetch(`https://www.zohoapis.${dc}/invoice/v3/invoices?organization_id=${encodeURIComponent(creds['organization_id'] ?? '')}&per_page=1`, { headers: { Authorization: `Zoho-oauthtoken ${token}` } });
      const text = await res.text();
      return res.ok && JSON.parse(text).code === 0 ? { ok: true, message: 'Connected to Zoho Invoice (read-only).' } : { ok: false, message: `Zoho Invoice [${res.status}]: ${text.slice(0, 200)}` };
    }
    if (provider === 'meta_leads') {
      const res = await fetch(`https://graph.facebook.com/v21.0/me?fields=id,name`, { headers: { Authorization: `Bearer ${creds['page_access_token'] ?? ''}` } });
      const text = await res.text();
      return res.ok ? { ok: true, message: `Connected to Meta as ${JSON.parse(text).name ?? 'page'}.` } : { ok: false, message: `Meta [${res.status}]: ${text.slice(0, 200)}` };
    }
    if (provider === 'slack') {
      const res = await fetch('https://slack.com/api/auth.test', { method: 'POST', headers: { Authorization: `Bearer ${creds['bot_token'] ?? ''}` } });
      const body = await res.json().catch(() => ({})) as { ok?: boolean; team?: string; error?: string };
      return body.ok ? { ok: true, message: `Connected to Slack workspace ${body.team ?? ''}.` } : { ok: false, message: `Slack [${res.status}]: ${body.error ?? 'unknown error'}` };
    }
    if (provider === 'meta_social' || provider === 'linkedin_social') {
      const { testSocialConnection } = await import('./social/accounts.server');
      return testSocialConnection(provider, creds);
    }
    if (provider === 'zoho_books') {
      const { zohoAccessToken } = await import('./integrations/zoho.server');
      const token = await zohoAccessToken(creds);
      const dc = ['in', 'com', 'eu'].includes(creds['data_center'] ?? '') ? creds['data_center'] : 'in';
      const res = await fetch(`https://www.zohoapis.${dc}/books/v3/organizations`, { headers: { Authorization: `Zoho-oauthtoken ${token}` } });
      const text = await res.text();
      return res.ok && JSON.parse(text).code === 0 ? { ok: true, message: 'Connected to Zoho Books.' } : { ok: false, message: `Zoho Books [${res.status}]: ${text.slice(0, 200)}` };
    }
    if (provider === 'zoho_payments') {
      const { zohoAccessToken } = await import('./integrations/zoho.server');
      await zohoAccessToken(creds);
      return { ok: true, message: 'Zoho Payments keys accepted by Zoho.' };
    }
    if (provider === 'razorpay') {
      const res = await fetch('https://api.razorpay.com/v1/payments?count=1', { headers: { Authorization: `Basic ${btoa(`${creds['key_id'] ?? ''}:${creds['key_secret'] ?? ''}`)}` } });
      const text = await res.text();
      return res.ok ? { ok: true, message: 'Connected to Razorpay.' } : { ok: false, message: `Razorpay [${res.status}]: ${text.slice(0, 200)}` };
    }
    if (provider === 'whatsapp_cloud') {
      const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(creds['phone_number_id'] ?? '')}?fields=display_phone_number,verified_name`, { headers: { Authorization: `Bearer ${creds['access_token'] ?? ''}` } });
      const text = await res.text();
      return res.ok ? { ok: true, message: `Connected to WhatsApp number ${JSON.parse(text).display_phone_number ?? ''}.` } : { ok: false, message: `Meta WhatsApp [${res.status}]: ${text.slice(0, 200)}` };
    }
    if (provider === 'zoho_mail') {
      const { zohoAccessToken } = await import('./integrations/zoho.server');
      const { zohoMailAccount } = await import('./email/sender.server');
      const token = await zohoAccessToken(creds);
      const acc = await zohoMailAccount(creds, token);
      return { ok: true, message: `Connected to Zoho Mail — emails go from ${acc.address || 'your mailbox'}.` };
    }
    if (provider === 'whatsapp_waha') {
      const base = (creds['base_url'] ?? '').replace(/\/+$/, '');
      if (!/^https:\/\//.test(base)) return { ok: false, message: 'WAHA server address must start with https://' };
      const res = await fetch(`${base}/api/sessions/${encodeURIComponent(creds['session'] || 'default')}`, { headers: { 'X-Api-Key': creds['api_key'] ?? '' } });
      const text = await res.text();
      if (!res.ok) return { ok: false, message: `WAHA [${res.status}]: ${text.slice(0, 200)}` };
      const st = (JSON.parse(text) as { status?: string }).status;
      return st === 'WORKING' ? { ok: true, message: 'WhatsApp is linked by QR and ready.' } : { ok: false, message: `WAHA session is ${st ?? 'not ready'} — scan the QR code in WAHA first.` };
    }
    return { ok: false, message: 'Unknown integration.' };
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Connection test failed.' }; }
}

/** Save configuration and (optionally) new keys. Blank key fields keep the saved key. Keys are never returned. */
export const saveIntegration = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ provider: providerSchema, config: z.record(z.string(), z.string().max(300)), secrets: z.record(z.string(), z.string().max(4000)) }).parse(i))
  .handler(async ({ context, data }) => {
    await requireAdmin(context);
    const def = integrationDef(data.provider)!;
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { loadIntegration, encryptSecrets } = await import('./integrations/store.server');
    const prev = await loadIntegration(supabaseAdmin, data.provider);
    // Extra details written by a Connect button (e.g. page name) are kept when the form is saved again.
    const config = { ...(prev?.config ?? {}), ...Object.fromEntries(def.fields.filter(f => !f.secret).map(f => [f.key, (data.config[f.key] ?? prev?.config[f.key] ?? '').trim()])) };
    const secrets = { ...(prev?.secrets ?? {}) };
    for (const f of def.fields.filter(x => x.secret)) { const v = data.secrets[f.key]?.trim(); if (v) secrets[f.key] = v; }
    const test = await testConnection(data.provider, { ...config, ...secrets });
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin.from('integration_connections').upsert({ provider: data.provider, config, secret_cipher: await encryptSecrets(secrets), status: test.ok ? 'connected' : 'error', last_error: test.ok ? '' : test.message,
      last_tested_at: now, connected_at: test.ok ? (prev?.connected_at ?? now) : prev?.connected_at ?? null, connected_by: context.userId, updated_by: context.userId, updated_at: now, enabled: prev?.enabled ?? true });
    if (error) throw new Error(`Saving failed: ${error.message}`);
    await supabaseAdmin.from('integration_sync_logs').insert({ provider: data.provider, action: 'save & test', ok: test.ok, message: test.message, actor_id: context.userId });
    return test;
  });

export const integrationAction = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ provider: providerSchema, action: z.enum(['test', 'sync', 'enable', 'disable', 'disconnect']) }).parse(i))
  .handler(async ({ context, data }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { loadIntegration } = await import('./integrations/store.server');
    const row = await loadIntegration(supabaseAdmin, data.provider);
    if (!row) throw new Error('Configure this integration first.');
    const now = new Date().toISOString();
    const log = (ok: boolean, message: string, items = 0) => supabaseAdmin.from('integration_sync_logs').insert({ provider: data.provider, action: data.action, ok, message, items, actor_id: context.userId });
    if (data.action === 'enable' || data.action === 'disable') {
      await supabaseAdmin.from('integration_connections').update({ enabled: data.action === 'enable', updated_by: context.userId, updated_at: now }).eq('provider', data.provider);
      await log(true, data.action === 'enable' ? 'Enabled' : 'Disabled'); return { ok: true, message: data.action === 'enable' ? 'Enabled.' : 'Disabled — the website stops using it.' };
    }
    if (data.action === 'disconnect') {
      await supabaseAdmin.from('integration_connections').update({ status: 'disconnected', secret_cipher: '', updated_by: context.userId, updated_at: now }).eq('provider', data.provider);
      await log(true, 'Disconnected; saved keys removed'); return { ok: true, message: 'Disconnected and saved keys removed.' };
    }
    const creds = { ...row.config, ...row.secrets };
    if (data.action === 'test') {
      const t = await testConnection(data.provider, creds);
      await supabaseAdmin.from('integration_connections').update({ status: t.ok ? 'connected' : 'error', last_error: t.ok ? '' : t.message, last_tested_at: now }).eq('provider', data.provider);
      await log(t.ok, t.message); return t;
    }
    if (data.provider !== 'zoho_invoice') throw new Error('Only Zoho Invoice has a manual sync.');
    try {
      const { syncZoho } = await import('./integrations/zoho.server');
      const n = await syncZoho(creds); await log(true, `${n} invoice(s) synced`, n); return { ok: true, message: `${n} invoice(s) synced from Zoho.` };
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Sync failed';
      await supabaseAdmin.from('integration_connections').update({ status: 'error', last_error: msg }).eq('provider', data.provider);
      const { reportIntegration } = await import('./integrations/store.server'); await reportIntegration('zoho_invoice', false, msg);
      return { ok: false, message: msg };
    }
  });

/** Admin → Integrations: WhatsApp + email setup checks, which sender is live and the last 7 days of automatic messages. Never returns key values. */
export const messagingHealth = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const { loadIntegration } = await import('./integrations/store.server');
    const { MESSAGING_PROVIDERS, messagingChecks, activeWhatsApp, emailUsable } = await import('./integrations/messaging-checks');
    type Saved = import('./integrations/messaging-checks').SavedConnection;
    const conns = {} as Record<(typeof MESSAGING_PROVIDERS)[number], Saved>;
    const keyErrors: string[] = [];
    for (const p of MESSAGING_PROVIDERS) {
      const { data: row } = await db.from('integration_connections').select('config, enabled, status, last_error').eq('provider', p).maybeSingle();
      let secretKeys: string[] = [];
      if (row) { try { secretKeys = Object.keys((await loadIntegration(db, p))?.secrets ?? {}).filter(Boolean); } catch { keyErrors.push(p); } }
      conns[p] = row ? { config: (row.config ?? {}) as Record<string, string>, secretKeys, enabled: row.enabled, status: row.status, lastError: row.last_error ?? '' } : null;
    }
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const tally = (rows: { status: string }[] | null) => (rows ?? []).reduce<Record<string, number>>((a, r) => { a[r.status] = (a[r.status] ?? 0) + 1; return a; }, {});
    const [wa, em, hook, lastWa, lastEm] = await Promise.all([
      db.from('whatsapp_outbox').select('status').gte('created_at', since).limit(5000),
      db.from('email_outbox').select('status').gte('created_at', since).limit(5000),
      db.from('whatsapp_webhook_events').select('received_at').order('received_at', { ascending: false }).limit(1).maybeSingle(),
      db.from('whatsapp_outbox').select('updated_at').in('status', ['accepted', 'sent', 'delivered', 'read']).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
      db.from('email_outbox').select('updated_at').eq('status', 'sent').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    return {
      providers: MESSAGING_PROVIDERS.map(p => ({ provider: p, checks: messagingChecks(p, conns[p]), keysUnreadable: keyErrors.includes(p) })),
      whatsappSender: activeWhatsApp(conns.whatsapp_cloud, conns.whatsapp_waha),
      emailReady: emailUsable(conns.zoho_mail),
      whatsapp: { counts: tally(wa.data), lastSentAt: lastWa.data?.updated_at ?? null, lastReceiptAt: hook.data?.received_at ?? null },
      email: { counts: tally(em.data), lastSentAt: lastEm.data?.updated_at ?? null },
    };
  });

/** Sends one test WhatsApp or email from the live connection to a number/address the admin types. Logged with a masked recipient. */
export const sendTestMessage = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ channel: z.enum(['whatsapp', 'email']), to: z.string().trim().min(3).max(254) }).parse(i))
  .handler(async ({ context, data }) => {
    await requireAdmin(context);
    const { testRecipientProblem, maskRecipient, TEST_NAME, TEST_REFERENCE } = await import('./integrations/messaging-checks');
    const problem = testRecipientProblem(data.channel, data.to);
    if (problem) return { ok: false, message: problem };
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const { integrationCredentials } = await import('./integrations/store.server');
    let provider = 'zoho_mail';
    let out: { ok: boolean; message: string };
    try {
      if (data.channel === 'email') {
        const creds = await integrationCredentials('zoho_mail');
        if (!creds?.['client_id'] || !creds['client_secret'] || !creds['refresh_token']) return { ok: false, message: 'Zoho Mail is not connected or is switched off. Configure it first.' };
        const { zohoSendMail } = await import('./email/sender.server');
        const { emailHtml } = await import('./email/auto');
        const id = await zohoSendMail(creds, { to: data.to, subject: `RILOYD test email — ${TEST_REFERENCE}`, html: emailHtml(`Hello,\n\nThis is a test email from the RILOYD Admin panel. If you can read this, company email is working.\nReference: *${TEST_REFERENCE}*\n\nTeam RILOYD`) });
        out = { ok: true, message: `Test email sent from Zoho Mail${id ? ` (message ${id})` : ''}. Check the inbox and the spam folder.` };
      } else {
        const { normalizeWhatsAppNumber } = await import('@/lib/share/whatsapp-chat');
        const { metaTemplatePayload, wahaChatId, welcomeText } = await import('./whatsapp/auto');
        const to = normalizeWhatsAppNumber(data.to)!;
        const meta = await integrationCredentials('whatsapp_cloud').catch(() => null);
        const waha = await integrationCredentials('whatsapp_waha').catch(() => null);
        if (meta?.['access_token'] && meta['phone_number_id'] && meta['template_name']) {
          provider = 'whatsapp_cloud';
          const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(meta['phone_number_id'])}/messages`, {
            method: 'POST', headers: { Authorization: `Bearer ${meta['access_token']}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(metaTemplatePayload(to, meta['template_name'], meta['template_language'] || 'en', TEST_NAME, TEST_REFERENCE)),
          });
          const text = await res.text();
          if (!res.ok) { console.error(`WhatsApp test failed [${res.status}]: ${text}`); out = { ok: false, message: `Meta WhatsApp [${res.status}]: ${text.slice(0, 300)}` }; }
          else out = { ok: true, message: `Meta accepted the "${meta['template_name']}" template for •••${to.slice(-4)}. It should arrive on the phone within a minute.` };
        } else if (waha?.['base_url'] && waha['api_key']) {
          provider = 'whatsapp_waha';
          const res = await fetch(`${waha['base_url'].replace(/\/+$/, '')}/api/sendText`, {
            method: 'POST', headers: { 'X-Api-Key': waha['api_key'], 'Content-Type': 'application/json' },
            body: JSON.stringify({ session: waha['session'] || 'default', chatId: wahaChatId(to), text: `[TEST] ${welcomeText(TEST_NAME, TEST_REFERENCE, 'enquiry')}` }),
          });
          const text = await res.text();
          out = res.ok ? { ok: true, message: `Test WhatsApp sent from the QR-linked number to •••${to.slice(-4)}.` } : { ok: false, message: `WAHA [${res.status}]: ${text.slice(0, 300)}` };
        } else return { ok: false, message: 'No WhatsApp connection is ready. Configure WhatsApp Business (Meta) or WhatsApp by QR scan first.' };
      }
    } catch (e) { out = { ok: false, message: e instanceof Error ? e.message.slice(0, 300) : 'Test message failed.' }; }
    await db.from('integration_sync_logs').insert({ provider, action: 'test message', ok: out.ok, message: `To ${maskRecipient(data.to)} — ${out.message}`.slice(0, 500), actor_id: context.userId });
    return out;
  });
