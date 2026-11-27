import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { istClock } from '@/lib/care/companion';
import { isMissingSetup, timeSlice } from '@/lib/care/work-time';

export function useDashboardTime(uid: string | null | undefined, dashboard: string) {
  const [totals, setTotals] = useState({ open: 0, active: 0 });
  const [setup, setSetup] = useState(false);
  useEffect(() => {
    setTotals({ open: 0, active: 0 }); setSetup(false);
    if (!uid) return;
    const db = supabase as SupabaseClient;
    let disposed = false, stopped = false, visible = document.visibilityState === 'visible';
    let from = Date.now(), lastInput = Date.now(), day = istClock(from).day;
    let pending = { open: 0, active: 0 }, sending = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const sample = () => {
      const now = Date.now(), delta = timeSlice(from, now, lastInput, visible); from = now;
      pending.open += delta.open; pending.active += delta.active;
    };
    const refresh = async () => {
      const { data, error } = await db.from('dashboard_time_log').select('open_seconds,active_seconds').eq('user_id', uid).eq('day', istClock(Date.now()).day).maybeSingle();
      if (disposed) return;
      if (isMissingSetup(error)) { stopped = true; if (timer) clearInterval(timer); setSetup(true); }
      else if (!error) setTotals({ open: data?.open_seconds ?? 0, active: data?.active_seconds ?? 0 });
    };
    const flush = async () => {
      sample();
      if (stopped || sending || pending.open < 1) return;
      // Bound retries after connection loss; do not turn one ping into hours of credit.
      const batch = { open: Math.min(120, Math.floor(pending.open)), active: Math.min(120, Math.floor(pending.active), Math.floor(pending.open)) };
      pending = { open: pending.open % 1, active: pending.active % 1 }; sending = true;
      try {
        const { error } = await db.rpc('dashboard_time_ping', { _dashboard: dashboard, _open_seconds: batch.open, _active_seconds: batch.active });
        if (isMissingSetup(error)) { stopped = true; if (timer) clearInterval(timer); if (!disposed) setSetup(true); }
        else if (error) { pending.open += batch.open; pending.active += batch.active; }
        else if (!disposed) await refresh();
      } catch { pending.open += batch.open; pending.active += batch.active; }
      finally { sending = false; }
    };
    const input = () => { sample(); lastInput = Date.now(); };
    const visibility = () => {
      sample();
      visible = document.visibilityState === 'visible'; from = Date.now();
      if (timer) clearInterval(timer);
      timer = undefined;
      if (visible && !stopped) {
        const today = istClock(Date.now()).day;
        if (day !== today) { day = today; pending = { open: 0, active: 0 }; void refresh(); }
        timer = setInterval(() => { if (!stopped) void flush(); }, 60_000);
      } else void flush();
    };
    void refresh().catch(() => { /* Unavailable network: retry on heartbeat. */ });
    document.addEventListener('click', input, { passive: true }); document.addEventListener('keydown', input);
    document.addEventListener('visibilitychange', visibility);
    visibility();
    return () => {
      disposed = true; if (timer) clearInterval(timer);
      void flush();
      document.removeEventListener('click', input); document.removeEventListener('keydown', input);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [uid, dashboard]);
  return { ...totals, setup };
}
