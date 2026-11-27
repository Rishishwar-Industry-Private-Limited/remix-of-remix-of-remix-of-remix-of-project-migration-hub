// Server-only: sends phone/laptop notifications for new bell items to every device the person switched on.
import { encryptPushPayload, generateVapidKeys, isAllowedPushEndpoint, isGoneStatus, PUSH_MAX_AGE_MINUTES, pushMessage, shouldPush, vapidAuthorization, type PushMessage, type VapidKeys } from './web-push';
import { isSetupMissing } from '@/lib/setup-missing';

type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; level: string };
const SUBJECT = 'https://riloyd.in';
let cached: VapidKeys | null = null;

async function db() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }

/** One VAPID key pair per site, made on first use and kept encrypted in a service-only table. */
export async function vapidKeys(): Promise<VapidKeys> {
  if (cached) return cached;
  const admin = await db();
  const { encryptSecrets, decryptSecrets } = await import('@/lib/integrations/store.server');
  const read = async () => {
    const { data, error } = await admin.from('web_push_keys').select('public_key,private_cipher').eq('id', 1).maybeSingle();
    if (error) throw new Error(isSetupMissing(error) ? 'Phone notifications are not set up in the database yet.' : `Push keys unreadable: ${error.message}`);
    return data;
  };
  const row = await read();
  if (row) {
    try {
      const s = await decryptSecrets(row.private_cipher);
      cached = { publicKey: row.public_key, privateJwk: JSON.parse(s['jwk'] ?? '') as JsonWebKey };
      return cached;
    } catch (e) {
      // The server key changed, so the old pair is lost: start a new pair; devices re-subscribe on their next visit.
      console.error('Push keys could not be decrypted; making a new pair', e);
      await admin.from('push_subscriptions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await admin.from('web_push_keys').delete().eq('id', 1);
    }
  }
  const fresh = await generateVapidKeys();
  const { error } = await admin.from('web_push_keys').insert({ id: 1, public_key: fresh.publicKey, private_cipher: await encryptSecrets({ jwk: JSON.stringify(fresh.privateJwk) }) });
  if (error) {
    const again = await read(); // another run made it at the same moment
    if (!again) throw new Error(`Push keys could not be saved: ${error.message}`);
    cached = null; return vapidKeys();
  }
  cached = fresh; return fresh;
}

async function deliver(keys: VapidKeys, sub: Sub, message: PushMessage): Promise<{ ok: true } | { ok: false; gone: boolean; error: string }> {
  if (!isAllowedPushEndpoint(sub.endpoint)) return { ok: false, gone: true, error: 'Not a browser push address' };
  try {
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: { Authorization: await vapidAuthorization(sub.endpoint, keys, SUBJECT), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: message.urgent ? 'high' : 'normal' },
      body: await encryptPushPayload(sub, JSON.stringify(message)),
    });
    if (res.ok) return { ok: true };
    return { ok: false, gone: isGoneStatus(res.status), error: `[${res.status}] ${(await res.text()).slice(0, 300)}` };
  } catch (e) {
    return { ok: false, gone: false, error: e instanceof Error ? e.message : 'send failed' };
  }
}

async function sendAll(jobs: { sub: Sub; message: PushMessage }[]) {
  const keys = await vapidKeys(); const admin = await db();
  let sent = 0, failed = 0; const gone = new Set<string>(); const ok = new Set<string>(); const errors = new Map<string, string>();
  for (let i = 0; i < jobs.length; i += 10) {
    const batch = jobs.slice(i, i + 10);
    const results = await Promise.all(batch.map(j => deliver(keys, j.sub, j.message)));
    results.forEach((r, k) => {
      const id = batch[k]!.sub.id;
      if (r.ok) { sent++; ok.add(id); } else { failed++; if (r.gone) gone.add(id); else errors.set(id, r.error); }
    });
  }
  if (gone.size) await admin.from('push_subscriptions').delete().in('id', [...gone]);
  const now = new Date().toISOString();
  if (ok.size) await admin.from('push_subscriptions').update({ last_success_at: now, last_error: '' }).in('id', [...ok]);
  for (const [id, error] of errors) if (!gone.has(id)) await admin.from('push_subscriptions').update({ last_error: error.slice(0, 300) }).eq('id', id);
  return { sent, failed, removed: gone.size };
}

/** Scheduled every minute: pushes bell notifications made since the last run (each one once). */
export async function runPushOutbox() {
  const admin = await db(); const now = new Date().toISOString();
  const since = new Date(Date.now() - PUSH_MAX_AGE_MINUTES * 60_000).toISOString();
  const stale = await admin.from('notifications').update({ pushed_at: now }).is('pushed_at', null).lt('created_at', since);
  if (stale.error) { if (isSetupMissing(stale.error)) return { setupMissing: true, notifications: 0, sent: 0, failed: 0, removed: 0 }; throw stale.error; }
  const pending = await admin.from('notifications').select('id').is('pushed_at', null).gte('created_at', since).order('created_at').limit(300);
  if (pending.error) throw pending.error;
  if (!pending.data.length) return { notifications: 0, sent: 0, failed: 0, removed: 0 };
  // Claim: only rows still unpushed are returned, so overlapping runs never send twice.
  const claimed = await admin.from('notifications').update({ pushed_at: now }).in('id', pending.data.map(r => r.id)).is('pushed_at', null).select('id,user_id,kind,title,body,link');
  if (claimed.error) throw claimed.error;
  const users = [...new Set(claimed.data.map(n => n.user_id))];
  const subs = await admin.from('push_subscriptions').select('id,user_id,endpoint,p256dh,auth,level').in('user_id', users);
  if (subs.error) { if (isSetupMissing(subs.error)) return { setupMissing: true, notifications: claimed.data.length, sent: 0, failed: 0, removed: 0 }; throw subs.error; }
  const jobs = claimed.data.flatMap(n => (subs.data as Sub[]).filter(s => s.user_id === n.user_id && shouldPush(s.level, n.kind)).map(sub => ({ sub, message: pushMessage(n) })));
  if (!jobs.length) return { notifications: claimed.data.length, sent: 0, failed: 0, removed: 0 };
  return { notifications: claimed.data.length, ...(await sendAll(jobs)) };
}

/** "Send test" button: one sample notification to each of the caller's own devices. */
export async function sendTestPushTo(userId: string) {
  const admin = await db();
  const { data, error } = await admin.from('push_subscriptions').select('id,user_id,endpoint,p256dh,auth,level').eq('user_id', userId);
  if (error) throw new Error(isSetupMissing(error) ? 'Phone notifications are not set up in the database yet.' : 'Devices could not be loaded.');
  if (!data.length) return { devices: 0, sent: 0, failed: 0, removed: 0 };
  const message: PushMessage = { title: 'RILOYD test notification', body: 'Phone notifications are working on this device.', url: '/login', tag: `test-${Date.now()}`, urgent: false };
  return { devices: data.length, ...(await sendAll((data as Sub[]).map(sub => ({ sub, message })))) };
}
