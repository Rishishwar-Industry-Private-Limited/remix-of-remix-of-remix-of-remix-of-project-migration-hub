// Server-only: sends queued WhatsApp welcomes through Meta (official) or a self-hosted WAHA server (free), and applies Meta delivery receipts.
import { metaTemplatePayload, nextStatus, retryDelayMinutes, wahaChatId, welcomeText } from './auto';
import { normalizeWhatsAppNumber } from '@/lib/share/whatsapp-chat';

const GRAPH = 'https://graph.facebook.com/v21.0';
type Row = { id: string; phone: string; full_name: string; reference: string; source: string; attempts: number; status_times: Record<string, string> };
type Sender = { provider: 'meta' | 'waha'; send: (r: Row) => Promise<{ ok: true; messageId: string | null } | { ok: false; error: string }> };

async function pickSender(): Promise<Sender | null> {
  const { integrationCredentials } = await import('@/lib/integrations/store.server');
  const meta = await integrationCredentials('whatsapp_cloud').catch(() => null);
  if (meta?.['access_token'] && meta['phone_number_id'] && meta['template_name']) {
    return { provider: 'meta', send: async r => {
      const to = normalizeWhatsAppNumber(r.phone); if (!to) return { ok: false, error: 'Invalid mobile number' };
      const res = await fetch(`${GRAPH}/${encodeURIComponent(meta['phone_number_id']!)}/messages`, {
        method: 'POST', headers: { Authorization: `Bearer ${meta['access_token']}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(metaTemplatePayload(to, meta['template_name']!, meta['template_language'] || 'en', r.full_name, r.reference)),
      });
      const text = await res.text();
      if (!res.ok) return { ok: false, error: `Meta [${res.status}]: ${text.slice(0, 300)}` };
      const id = (JSON.parse(text) as { messages?: { id?: string }[] }).messages?.[0]?.id ?? null;
      return { ok: true, messageId: id };
    } };
  }
  const waha = await integrationCredentials('whatsapp_waha').catch(() => null);
  if (waha?.['base_url'] && waha['api_key']) {
    const base = waha['base_url'].replace(/\/+$/, '');
    return { provider: 'waha', send: async r => {
      const chatId = wahaChatId(r.phone); if (!chatId) return { ok: false, error: 'Invalid mobile number' };
      const res = await fetch(`${base}/api/sendText`, {
        method: 'POST', headers: { 'X-Api-Key': waha['api_key']!, 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: waha['session'] || 'default', chatId, text: welcomeText(r.full_name, r.reference, r.source) }),
      });
      const text = await res.text();
      if (!res.ok) return { ok: false, error: `WAHA [${res.status}]: ${text.slice(0, 300)}` };
      let id: string | null = null; try { const j = JSON.parse(text) as { id?: string | { _serialized?: string } }; id = typeof j.id === 'string' ? j.id : j.id?._serialized ?? null; } catch { /* plain reply */ }
      return { ok: true, messageId: id ? `waha:${id}` : null };
    } };
  }
  return null;
}

/** Sends up to 25 due welcomes. Rows wait (stay pending) while no sender is configured. */
export async function runWhatsAppOutbox() {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const receipts = await processPendingReceipts().catch(e => { console.error('WhatsApp receipts', e); return 0; });
  const sender = await pickSender();
  if (!sender) return { configured: false, sent: 0, failed: 0, receipts };
  const { data: rows, error } = await db.from('whatsapp_outbox').select('id, phone, full_name, reference, source, attempts, status_times')
    .eq('status', 'pending').lte('next_attempt_at', new Date().toISOString()).gte('created_at', new Date(Date.now() - 3 * 864e5).toISOString())
    .order('created_at').limit(25);
  if (error) throw new Error(`Outbox read failed: ${error.message}`);
  let sent = 0, failed = 0;
  for (const r of (rows ?? []) as Row[]) {
    // Claim the row first so two overlapping runs never send twice.
    const attempts = r.attempts + 1;
    const { data: claimed, error: claimErr } = await db.from('whatsapp_outbox').update({ attempts, next_attempt_at: new Date(Date.now() + 15 * 60e3).toISOString(), updated_at: new Date().toISOString() })
      .eq('id', r.id).eq('status', 'pending').eq('attempts', r.attempts).select('id');
    if (claimErr) throw new Error(`Outbox claim failed: ${claimErr.message}`);
    if (!claimed?.length) continue;
    let out: Awaited<ReturnType<Sender['send']>>;
    try { out = await sender.send(r); } catch (e) { out = { ok: false, error: e instanceof Error ? e.message : 'Send failed' }; }
    const now = new Date().toISOString();
    if (out.ok) {
      sent++;
      const { error: e } = await db.from('whatsapp_outbox').update({ status: 'accepted', provider: sender.provider, provider_message_id: out.messageId, error: null, updated_at: now, status_times: { ...r.status_times, accepted: now } }).eq('id', r.id);
      if (e) console.error('WhatsApp: sent but status not saved', r.id, e.message);
    } else {
      failed++;
      const wait = retryDelayMinutes(attempts);
      await db.from('whatsapp_outbox').update(wait === null ? { status: 'failed', provider: sender.provider, error: out.error, updated_at: now } : { error: out.error, provider: sender.provider, next_attempt_at: new Date(Date.now() + wait * 60e3).toISOString(), updated_at: now }).eq('id', r.id);
    }
  }
  return { configured: true, provider: sender.provider, sent, failed, receipts };
}

type MetaStatus = { id?: string; status?: string; timestamp?: string; errors?: { title?: string; message?: string; code?: number }[] };
/** Applies one stored Meta delivery. Returns false when a receipt's message is not saved yet (kept for a later run). */
async function applyEvent(payload: unknown): Promise<boolean> {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const value = (payload as { entry?: { changes?: { value?: { statuses?: MetaStatus[] } }[] }[] })?.entry?.flatMap(e => e.changes ?? []).map(c => c.value) ?? [];
  let allFound = true;
  for (const st of value.flatMap(v => v?.statuses ?? [])) {
    if (!st.id || !st.status) continue;
    const { data: row, error } = await db.from('whatsapp_outbox').select('id, status, status_times, error').eq('provider_message_id', st.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) { allFound = false; continue; }
    const at = st.timestamp ? new Date(Number(st.timestamp) * 1000).toISOString() : new Date().toISOString();
    const times = { ...(row.status_times as Record<string, string>) };
    if (!times[st.status]) times[st.status] = at; // keep the first provider time for each state
    const status = nextStatus(row.status, st.status);
    const err = st.errors?.length ? st.errors.map(x => `${x.code ?? ''} ${x.title ?? ''} ${x.message ?? ''}`.trim()).join('; ') : row.error;
    const { error: u } = await db.from('whatsapp_outbox').update({ status, status_times: times, error: err, updated_at: new Date().toISOString() }).eq('id', row.id);
    if (u) throw new Error(u.message);
  }
  return allFound;
}

/** Stores-then-processes; unfinished receipts are retried by the scheduled job (oldest-attempted first, up to 2 days). */
export async function processEventRow(id: string, payload: unknown) {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  try {
    const done = await applyEvent(payload);
    await db.from('whatsapp_webhook_events').update(done ? { processed_at: new Date().toISOString(), processing_error: null } : { processing_error: 'message not saved yet' }).eq('id', id);
    return true;
  } catch (e) {
    await db.from('whatsapp_webhook_events').update({ processing_error: e instanceof Error ? e.message.slice(0, 300) : 'failed' }).eq('id', id);
    return false;
  }
}

async function processPendingReceipts() {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const since = new Date(Date.now() - 2 * 864e5).toISOString();
  const { data } = await db.from('whatsapp_webhook_events').select('id, payload, attempts').is('processed_at', null).gte('received_at', since).order('attempts').order('received_at').limit(50);
  for (const r of data ?? []) {
    await db.from('whatsapp_webhook_events').update({ attempts: r.attempts + 1 }).eq('id', r.id);
    await processEventRow(r.id, r.payload);
  }
  return data?.length ?? 0;
}
