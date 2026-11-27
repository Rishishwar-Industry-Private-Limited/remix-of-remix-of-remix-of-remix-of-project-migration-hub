import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { advanceCare, consumeReminder, dueReminder, freshCare, istClock, praise, randomLine, reminderText, rollDay, type CareState } from '@/lib/care/companion';

export function CareCompanion({ uid }: { uid: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [mute, setMute] = useState<(() => void) | null>(null);
  useEffect(() => {
    const key = `riloyd:care:v1:${uid}`;
    let state = freshCare(Date.now());
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as CareState | null;
      if (saved && typeof saved.day === 'string' && saved.meals &&
        [saved.waterMs, saved.continuousMs, saved.jokeMs, saved.lastNudge].every(n => Number.isFinite(n) && n >= 0))
        state = rollDay(saved, Date.now());
    } catch { /* Private browsing/corrupt storage: session-only reminders. */ }
    let lastInput = Date.now(), lastTick = Date.now(), hiddenAt = 0, showingUntil = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    const persist = () => { try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* Session-only. */ } };
    const show = (text: string) => { setMessage(text); showingUntil = Date.now() + 45_000; };
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      state = advanceCare(state, now, now - lastTick, now - lastInput); lastTick = now;
      if (now >= showingUntil) {
        setMessage(null);
        const due = dueReminder(state, now, now - lastInput);
        if (due) { state = consumeReminder(state, due, now); show(reminderText(due)); }
      }
      persist();
    };
    const input = () => { tick(); lastInput = Date.now(); };
    const visibility = () => {
      if (timer) clearInterval(timer);
      timer = undefined;
      if (document.visibilityState === 'visible') {
        if (hiddenAt && Date.now() - hiddenAt >= 300_000) state.continuousMs = 0;
        lastTick = Date.now(); timer = setInterval(tick, 10_000); tick();
      } else { hiddenAt = Date.now(); persist(); setMessage(null); }
    };
    const celebrate = (amount: unknown) => {
      const now = Date.now(), clock = istClock(now);
      if (document.visibilityState !== 'visible' || state.mutedDay === clock.day || clock.minute < 540 || clock.minute >= 1320) return;
      if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0)
        show(`${randomLine(praise)} ₹${amount.toLocaleString('en-IN')} collection recorded!`);
    };
    const onCollection = (event: Event) => celebrate((event as CustomEvent<{ amount?: unknown }>).detail?.amount);
    // INSERT only: historical rows and verification updates do not replay praise.
    const channel = (supabase as SupabaseClient).channel(`care-collections:${uid}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'crm_collections', filter: `owner_id=eq.${uid}` }, payload => celebrate(payload.new['amount']))
      .subscribe(); // Optional publication/table: a subscription error does not interrupt work.
    setMute(() => () => {
      state = { ...rollDay(state, Date.now()), mutedDay: istClock(Date.now()).day };
      persist(); setMessage(null); showingUntil = 0;
    });
    document.addEventListener('click', input, { passive: true });
    document.addEventListener('keydown', input);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('riloyd:collection', onCollection);
    visibility();
    return () => {
      if (timer) clearInterval(timer);
      persist(); void supabase.removeChannel(channel);
      document.removeEventListener('click', input); document.removeEventListener('keydown', input);
      document.removeEventListener('visibilitychange', visibility); window.removeEventListener('riloyd:collection', onCollection);
    };
  }, [uid]);
  if (!message) return null;
  return <aside aria-label="Your care companion" className="dash-pop fixed right-4 top-20 z-[55] w-[calc(100%-2rem)] max-w-sm rounded-2xl border-2 border-primary/40 bg-card p-5 text-card-foreground shadow-2xl">
    <div className="flex items-start justify-between gap-3"><p role="status" aria-live="polite" className="text-base font-medium leading-relaxed">{message}</p>
      <button type="button" aria-label="Dismiss reminder" onClick={() => setMessage(null)} className="rounded px-2 text-muted-foreground hover:bg-muted">×</button></div>
    <button type="button" onClick={() => mute?.()} className="mt-3 text-xs text-muted-foreground underline underline-offset-4">Mute for today</button>
  </aside>;
}
