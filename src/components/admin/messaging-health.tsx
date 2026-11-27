import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, Mail, MessageCircle, RefreshCw, Send, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorNote, inputCls, Loading, Panel, Pill } from '@/components/work/common';
import { messagingHealth, sendTestMessage } from '@/lib/integrations.functions';
import { testRecipientProblem, type MessagingProvider } from '@/lib/integrations/messaging-checks';
import { dateTime } from '@/lib/requests';

const names: Record<MessagingProvider, string> = { whatsapp_cloud: 'WhatsApp Business (Meta)', whatsapp_waha: 'WhatsApp by QR scan', zoho_mail: 'Zoho Mail' };
const statusWords: Record<string, string> = { pending: 'waiting', accepted: 'accepted', sent: 'sent', delivered: 'delivered', read: 'read', failed: 'failed', manual: 'sent by hand', skipped: 'skipped' };

function Counts({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts);
  if (!entries.length) return <span className="text-muted-foreground">No automatic messages in the last 7 days.</span>;
  return <span className="flex flex-wrap gap-1.5">{entries.map(([k, n]) => <Pill key={k} tone={k === 'failed' ? 'danger' : k === 'pending' ? 'warning' : 'success'}>{n} {statusWords[k] ?? k}</Pill>)}</span>;
}

function TestBox({ channel, ready, onDone }: { channel: 'whatsapp' | 'email'; ready: boolean; onDone: () => void }) {
  const send = useServerFn(sendTestMessage);
  const [to, setTo] = useState(''); const [busy, setBusy] = useState(false); const [res, setRes] = useState<{ ok: boolean; message: string } | null>(null);
  const problem = to.trim() ? testRecipientProblem(channel, to) : null;
  const go = async () => {
    setBusy(true); setRes(null);
    try { setRes(await send({ data: { channel, to } })); } catch (e) { setRes({ ok: false, message: e instanceof Error ? e.message : 'Failed' }); }
    setBusy(false); onDone();
  };
  return <div className="grid gap-2">
    <form className="flex flex-col gap-2 sm:flex-row" onSubmit={e => { e.preventDefault(); if (!problem && to.trim()) void go(); }}>
      <input aria-label={channel === 'email' ? 'Test email address' : 'Test mobile number'} className={inputCls} type={channel === 'email' ? 'email' : 'tel'} placeholder={channel === 'email' ? 'you@example.com' : '+91 98765 43210'} value={to} onChange={e => setTo(e.target.value)} />
      <Button type="submit" size="sm" className="shrink-0" disabled={busy || !ready || !to.trim() || !!problem}><Send className="size-3.5" />{busy ? 'Sending…' : channel === 'email' ? 'Send test email' : 'Send test WhatsApp'}</Button>
    </form>
    {problem && <p className="text-xs text-destructive">{problem}</p>}
    {!ready && <p className="text-xs text-muted-foreground">Finish the checks above to send a test.</p>}
    {res && <p role="status" className={`rounded-md px-3 py-2 text-xs ${res.ok ? 'bg-[color-mix(in_oklab,var(--dash-success)_10%,transparent)] text-[var(--dash-success)]' : 'bg-destructive/5 text-destructive'}`}>{res.message}</p>}
  </div>;
}

/** Admin → Integrations: is WhatsApp / email really ready? Checklist per connection, live sender, last 7 days, and a test send. */
export function MessagingHealth() {
  const qc = useQueryClient(); const load = useServerFn(messagingHealth);
  const q = useQuery({ queryKey: ['admin-messaging-health'], queryFn: () => load() });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['admin-messaging-health'] }); void qc.invalidateQueries({ queryKey: ['admin-integration-logs'] }); };
  const d = q.data;
  return <Panel title="WhatsApp & email — status and test" actions={<Button size="sm" variant="outline" disabled={q.isFetching} onClick={refresh}><RefreshCw className="size-3.5" />{q.isFetching ? 'Checking…' : 'Check again'}</Button>}>
    {q.isPending && <Loading />}
    {q.error && <ErrorNote error={q.error} />}
    {d && <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold"><MessageCircle className="size-4 text-primary" />WhatsApp</p>
          <p className="mt-1">{d.whatsappSender ? <>Sending from <b>{names[d.whatsappSender]}</b></> : <span className="text-destructive">Not sending — no WhatsApp connection is ready. New forms wait in the queue.</span>}</p>
          <div className="mt-2 text-xs"><Counts counts={d.whatsapp.counts} /></div>
          <p className="mt-2 text-xs text-muted-foreground">Last sent: {dateTime(d.whatsapp.lastSentAt)} · Last delivery tick from Meta: {dateTime(d.whatsapp.lastReceiptAt)}</p>
        </div>
        <div className="rounded-lg border border-border p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold"><Mail className="size-4 text-primary" />Email</p>
          <p className="mt-1">{d.emailReady ? <>Sending from <b>Zoho Mail</b></> : <span className="text-destructive">Not sending — Zoho Mail is not ready. New forms wait in the queue.</span>}</p>
          <div className="mt-2 text-xs"><Counts counts={d.email.counts} /></div>
          <p className="mt-2 text-xs text-muted-foreground">Last sent: {dateTime(d.email.lastSentAt)}</p>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {d.providers.map(p => { const done = p.checks.filter(c => c.ok).length; return <div key={p.provider} className="min-w-0 rounded-lg border border-border p-3">
          <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold">{names[p.provider]}</p><Pill tone={done === p.checks.length ? 'success' : done <= 1 ? 'muted' : 'warning'}>{done}/{p.checks.length} ready</Pill></div>
          {p.keysUnreadable && <p className="mt-2 rounded bg-destructive/5 p-2 text-xs text-destructive">Saved keys could not be read on this server — open Configure and paste them again.</p>}
          <ul className="mt-2 grid gap-1.5">{p.checks.map(c => <li key={c.key} className="flex gap-2 text-xs">
            {c.ok ? <CheckCircle2 aria-label="Done" className="mt-0.5 size-3.5 shrink-0 text-[var(--dash-success)]" /> : <XCircle aria-label="Needs attention" className="mt-0.5 size-3.5 shrink-0 text-destructive" />}
            <span className="min-w-0"><span className={c.ok ? '' : 'font-medium'}>{c.label}</span>{!c.ok && <span className="block break-words text-muted-foreground">{c.hint}</span>}</span>
          </li>)}</ul>
        </div>; })}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2"><p className="text-sm font-semibold">Send a test WhatsApp</p><p className="text-xs text-muted-foreground">Goes from the live connection with name "Administrator test" and reference TEST-0000. Meta sends your approved template.</p><TestBox channel="whatsapp" ready={!!d.whatsappSender} onDone={refresh} /></div>
        <div className="grid gap-2"><p className="text-sm font-semibold">Send a test email</p><p className="text-xs text-muted-foreground">Goes from your Zoho mailbox with reference TEST-0000.</p><TestBox channel="email" ready={d.emailReady} onDone={refresh} /></div>
      </div>
      <p className="text-xs text-muted-foreground">Every test is saved in the history below with the number or address partly hidden.</p>
    </div>}
  </Panel>;
}
