import { useEffect, useState } from 'react';
import { CheckCheck, Check, Clock, Send, AlertTriangle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { welcomeText } from '@/lib/whatsapp/auto';
import { whatsappChatUrl } from '@/lib/share/whatsapp-chat';

type Row = { id: string; full_name: string; phone: string; reference: string; source: string; status: string; error: string | null; created_at: string };
const labels: Record<string, string> = { pending: 'Waiting', accepted: 'Sent', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Failed', manual: 'Sent by hand', skipped: 'No mobile' };

/** New registrations and their automatic WhatsApp welcome. Free fallback: one tap sends it from your own WhatsApp. */
export function WelcomeQueue() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  const load = async () => {
    const { data, error } = await supabase.from('whatsapp_outbox').select('id, full_name, phone, reference, source, status, error, created_at').order('created_at', { ascending: false }).limit(30);
    if (error) setErr('The automatic WhatsApp list is not set up on this database yet.'); else setRows(data as Row[]);
  };
  useEffect(() => { void load(); }, []);
  const sendByHand = async (r: Row) => {
    const url = whatsappChatUrl(r.phone, welcomeText(r.full_name, r.reference, r.source));
    if (!url) return;
    window.open(url, '_blank', 'noopener');
    await supabase.rpc('whatsapp_mark_manual', { _id: r.id });
    void load();
  };
  return <section className="dash-card p-4 sm:p-5">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-semibold">New registrations — welcome message</h3><button type="button" onClick={() => void load()} className="text-xs font-medium text-primary hover:underline">Refresh</button></div>
    <p className="mt-1 text-xs text-muted-foreground">Every new form gets a WhatsApp welcome automatically once Administrator connects a company number. If it is still waiting or failed, tap "Send" to send it from your own WhatsApp.</p>
    {err && <p className="mt-3 text-sm text-muted-foreground">{err}</p>}
    {rows && rows.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No new registrations yet.</p>}
    <ul className="mt-3 divide-y divide-border">{rows?.map(r => {
      const done = ['accepted', 'sent', 'delivered', 'read', 'manual'].includes(r.status);
      const Icon = r.status === 'read' || r.status === 'delivered' ? CheckCheck : done ? Check : r.status === 'failed' ? AlertTriangle : Clock;
      return <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
        <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.full_name || 'Applicant'} <span className="text-xs font-normal text-muted-foreground">· {r.reference || 'no ref'}</span></p><p className="truncate text-xs text-muted-foreground">{r.phone || '—'} · {new Date(r.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p></div>
        <span title={r.error ?? undefined} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${done ? 'wa-badge' : r.status === 'failed' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground'}`}><Icon className="size-3.5" />{labels[r.status] ?? r.status}</span>
        {!done && r.status !== 'skipped' && <button type="button" onClick={() => void sendByHand(r)} className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold wa-btn"><Send className="size-3.5" />Send</button>}
      </li>;
    })}</ul>
  </section>;
}
