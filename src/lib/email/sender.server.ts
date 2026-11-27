// Server-only: sends email from the company Zoho Mail mailbox (own domain) — queued welcomes and staff emails.
import { retryDelayMinutes, welcomeEmail } from './auto';

type Creds = Record<string, string>;
const dc = (c: Creds) => (['in', 'com', 'eu'].includes(c['data_center'] ?? '') ? c['data_center']! : 'in');

/** Zoho Mail account ID: the saved one, else the account whose address matches "From", else the first account. */
export async function zohoMailAccount(c: Creds, token: string): Promise<{ accountId: string; address: string }> {
  const res = await fetch(`https://mail.zoho.${dc(c)}/api/accounts`, { headers: { Authorization: `Zoho-oauthtoken ${token}` } });
  const text = await res.text();
  if (!res.ok) throw new Error(`Zoho Mail [${res.status}]: ${text.slice(0, 300)}`);
  const list = ((JSON.parse(text) as { data?: { accountId?: string; primaryEmailAddress?: string; emailAddress?: { mailId?: string }[] }[] }).data ?? []);
  const want = (c['from_address'] ?? '').trim().toLowerCase();
  const hit = list.find(a => String(a.accountId) === c['account_id']) ?? list.find(a => a.primaryEmailAddress?.toLowerCase() === want || a.emailAddress?.some(e => e.mailId?.toLowerCase() === want)) ?? list[0];
  if (!hit?.accountId) throw new Error('No Zoho Mail account found for these keys.');
  return { accountId: String(hit.accountId), address: want || hit.primaryEmailAddress || '' };
}

export async function zohoMailCreds() {
  const { integrationCredentials } = await import('@/lib/integrations/store.server');
  const c = await integrationCredentials('zoho_mail').catch(() => null);
  return c?.['client_id'] && c['client_secret'] && c['refresh_token'] && c['from_address'] ? c : null;
}

/** Sends one email. Returns Zoho's message ID. */
export async function zohoSendMail(c: Creds, mail: { to: string; subject: string; html: string }) {
  const { zohoAccessToken } = await import('@/lib/integrations/zoho.server');
  const token = await zohoAccessToken(c);
  const acc = await zohoMailAccount(c, token);
  const res = await fetch(`https://mail.zoho.${dc(c)}/api/accounts/${encodeURIComponent(acc.accountId)}/messages`, {
    method: 'POST', headers: { Authorization: `Zoho-oauthtoken ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fromAddress: acc.address, toAddress: mail.to, subject: mail.subject.slice(0, 250), content: mail.html, mailFormat: 'html', askReceipt: 'no' }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Zoho Mail [${res.status}]: ${text.slice(0, 300)}`);
  const j = JSON.parse(text) as { status?: { code?: number; description?: string }; data?: { messageId?: string } };
  if (j.status?.code && j.status.code !== 200) throw new Error(`Zoho Mail: ${j.status.description ?? 'not sent'}`);
  return j.data?.messageId ? String(j.data.messageId) : null;
}

type Row = { id: string; email: string; full_name: string; reference: string; source: string; attempts: number; status_times: Record<string, string> };

/** Sends up to 25 due welcome emails. Rows wait (stay pending) while Zoho Mail is not connected. */
export async function runEmailOutbox() {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const creds = await zohoMailCreds();
  if (!creds) return { configured: false, sent: 0, failed: 0 };
  const { data: rows, error } = await db.from('email_outbox').select('id, email, full_name, reference, source, attempts, status_times')
    .eq('status', 'pending').lte('next_attempt_at', new Date().toISOString()).gte('created_at', new Date(Date.now() - 3 * 864e5).toISOString())
    .order('created_at').limit(25);
  if (error) throw new Error(`Email list read failed: ${error.message}`);
  let sent = 0, failed = 0;
  for (const r of (rows ?? []) as Row[]) {
    const attempts = r.attempts + 1;
    // Claim first so two overlapping runs never send the same email twice.
    const { data: claimed, error: claimErr } = await db.from('email_outbox').update({ attempts, next_attempt_at: new Date(Date.now() + 15 * 60e3).toISOString(), updated_at: new Date().toISOString() })
      .eq('id', r.id).eq('status', 'pending').eq('attempts', r.attempts).select('id');
    if (claimErr) throw new Error(`Email claim failed: ${claimErr.message}`);
    if (!claimed?.length) continue;
    const now = () => new Date().toISOString();
    try {
      const m = welcomeEmail(r.full_name, r.reference, r.source);
      const id = await zohoSendMail(creds, { to: r.email, subject: m.subject, html: m.html });
      sent++;
      const t = now();
      const { error: e } = await db.from('email_outbox').update({ status: 'sent', provider: 'zoho_mail', provider_message_id: id, error: null, updated_at: t, status_times: { ...r.status_times, sent: t } }).eq('id', r.id);
      if (e) console.error('Email sent but status not saved', r.id, e.message);
    } catch (e) {
      failed++;
      const msg = e instanceof Error ? e.message.slice(0, 300) : 'Send failed';
      const wait = retryDelayMinutes(attempts);
      await db.from('email_outbox').update(wait === null ? { status: 'failed', provider: 'zoho_mail', error: msg, updated_at: now() } : { error: msg, provider: 'zoho_mail', next_attempt_at: new Date(Date.now() + wait * 60e3).toISOString(), updated_at: now() }).eq('id', r.id);
    }
  }
  return { configured: true, sent, failed };
}
