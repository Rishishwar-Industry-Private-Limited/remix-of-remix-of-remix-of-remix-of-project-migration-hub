import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useNavigate } from '@tanstack/react-router';
import { BellOff, Smartphone } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { getPushPublicKey, sendTestPush } from '@/lib/push/push.functions';
import { currentSubscription, pushEnvironment, subscribeDevice, type PushEnv } from '@/lib/push/client';
import type { PushLevel } from '@/lib/push/web-push';

type State = PushEnv | 'checking' | 'denied' | 'off' | 'on';

async function saveDevice(publicKey: string, level: PushLevel) {
  const sub = await subscribeDevice(publicKey);
  const { error } = await supabase.rpc('push_subscribe', { _endpoint: sub.endpoint, _p256dh: sub.p256dh, _auth: sub.auth, _level: level, _user_agent: navigator.userAgent.slice(0, 300) });
  if (error) throw new Error(/does not exist|schema cache/i.test(error.message) ? 'Phone notifications are not set up in the database yet.' : 'This device could not be saved. Please try again.');
}

/** Mounted once by the bell: opens the page a tapped notification points to, and keeps a switched-on device saved for the signed-in person. */
export function usePushBridge(uid: string) {
  const navigate = useNavigate(); const getKey = useServerFn(getPushPublicKey);
  useEffect(() => {
    if (pushEnvironment() !== 'ok') return;
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: string } | null;
      if (d?.type !== 'riloyd-push-open' || typeof d.url !== 'string' || !d.url.startsWith('/') || d.url.startsWith('//')) return;
      const [path, hash] = d.url.split('#'); void navigate({ to: path as '/', ...(hash ? { hash } : {}) });
    };
    navigator.serviceWorker.addEventListener('message', onMessage); navigator.serviceWorker.startMessages();
    let cancelled = false;
    void (async () => {
      try {
        if (Notification.permission !== 'granted' || !(await currentSubscription()) || cancelled) return;
        const { data } = await supabase.from('push_subscriptions').select('level').eq('user_id', uid).limit(1);
        await saveDevice((await getKey()).publicKey, (data?.[0]?.level as PushLevel | undefined) ?? 'all');
      } catch { /* the bell keeps working; the switch shows any problem */ }
    })();
    return () => { cancelled = true; navigator.serviceWorker.removeEventListener('message', onMessage); };
  }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** "Phone notifications" switch inside the bell: per device, all items or urgent only, with a test button. */
export function PushToggle() {
  const getKey = useServerFn(getPushPublicKey); const test = useServerFn(sendTestPush);
  const [state, setState] = useState<State>('checking'); const [level, setLevel] = useState<PushLevel>('all');
  const [busy, setBusy] = useState(false); const [note, setNote] = useState('');

  useEffect(() => {
    const env = pushEnvironment();
    if (env !== 'ok') { setState(env); return; }
    if (Notification.permission === 'denied') { setState('denied'); return; }
    void (async () => {
      const sub = Notification.permission === 'granted' ? await currentSubscription().catch(() => null) : null;
      if (!sub) { setState('off'); return; }
      const { data } = await supabase.from('push_subscriptions').select('level').eq('endpoint', sub.endpoint).maybeSingle();
      setLevel((data?.level as PushLevel | undefined) ?? 'all'); setState(data ? 'on' : 'off');
    })();
  }, []);

  async function turnOn(nextLevel = level) {
    setBusy(true); setNote('');
    try {
      // Ask first, straight from the tap: some phones refuse a permission request made after waiting on the network.
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') { setState(permission === 'denied' ? 'denied' : 'off'); return; }
      await saveDevice((await getKey()).publicKey, nextLevel);
      setLevel(nextLevel); setState('on'); setNote('Notifications are on for this device.');
    } catch (e) { setNote(e instanceof Error ? e.message : 'Could not turn on notifications.'); }
    finally { setBusy(false); }
  }
  async function turnOff() {
    setBusy(true); setNote('');
    try {
      const sub = await currentSubscription();
      if (sub) { await supabase.rpc('push_unsubscribe', { _endpoint: sub.endpoint }); await sub.unsubscribe(); }
      setState('off'); setNote('Notifications are off for this device.');
    } catch { setNote('Could not turn off. Please try again.'); }
    finally { setBusy(false); }
  }
  async function sendTest() {
    setBusy(true); setNote('');
    try {
      const r = await test();
      setNote(r.sent ? `Test sent to ${r.sent} device${r.sent > 1 ? 's' : ''}. It should appear in a few seconds.` : r.devices ? 'The test could not be delivered. Turn notifications off and on again.' : 'No device is switched on yet.');
    } catch (e) { setNote(e instanceof Error ? e.message : 'Test failed.'); }
    finally { setBusy(false); }
  }

  const message: Partial<Record<State, string>> = {
    iframe: 'Open the app in its own tab (or the installed app) to turn on phone notifications.',
    'ios-install': 'On iPhone/iPad: tap Share → "Add to Home Screen", open RILOYD from that icon, then turn this on.',
    unsupported: 'This browser cannot show notifications. Use Chrome, Edge, Firefox or Safari.',
    denied: 'Notifications are blocked for this site. Allow them in the browser\'s site settings (lock icon next to the address), then reopen this menu.',
  };
  return <div className="border-t border-border px-4 py-3 text-sm">
    <div className="flex items-center justify-between gap-2">
      <p className="flex items-center gap-1.5 font-medium"><Smartphone className="size-4" />Phone notifications</p>
      {state === 'off' && <button type="button" disabled={busy} onClick={() => void turnOn()} className="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-60">Turn on</button>}
      {state === 'on' && <button type="button" disabled={busy} onClick={() => void turnOff()} className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"><BellOff className="size-3.5" />Turn off</button>}
    </div>
    {state === 'checking' && <p className="mt-1 text-xs text-muted-foreground">Checking this device…</p>}
    {state === 'off' && <p className="mt-1 text-xs text-muted-foreground">Get new leads, urgent tickets and other alerts on this phone or laptop, even when the app is closed.</p>}
    {message[state] && <p className="mt-1 text-xs text-muted-foreground">{message[state]}</p>}
    {state === 'on' && <div className="mt-2 flex flex-wrap items-center gap-2">
      <select aria-label="Which notifications" value={level} disabled={busy} onChange={e => void turnOn(e.target.value === 'urgent' ? 'urgent' : 'all')} className="h-8 rounded-md border border-input bg-background px-2 text-xs">
        <option value="all">All alerts</option><option value="urgent">Urgent only</option>
      </select>
      <button type="button" disabled={busy} onClick={() => void sendTest()} className="h-8 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-60">Send test</button>
    </div>}
    {note && <p role="status" className="mt-2 text-xs text-muted-foreground">{note}</p>}
  </div>;
}
