import { useEffect, useState } from 'react';
import { AlertTriangle, BellRing, CalendarClock, Check, CheckCircle2, Clock, CreditCard, Mail, MailPlus, Receipt, Send, Unplug } from 'lucide-react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { emailStatus, sendStaffEmail } from '@/lib/email/email.functions';
import { emailTemplate, mailtoUrl, isValidEmail, welcomeEmail } from '@/lib/email/auto';
import type { WaFields, WaTemplateKey } from '@/lib/share/whatsapp-chat';
import type { MsgLang } from '@/lib/messages/templates';
import { TemplateLibrary, TemplatePicker } from '@/components/messages/template-picker';

type Status = { connected: boolean; from: string; canSend: boolean };
let cached: Status | null = null;
function useEmailStatus() {
  const get = useServerFn(emailStatus);
  const [s, setS] = useState<Status | null>(cached);
  useEffect(() => { if (cached) return; get().then(r => { cached = r; setS(r); }).catch(() => setS({ connected: false, from: '', canSend: false })); }, [get]);
  return s;
}


/** Address + template → sends from the company Zoho mailbox (staff), or opens the user's own mail app. */
export function EmailComposer({ initial = 'greeting', onSent }: { initial?: WaTemplateKey; onSent?: () => void }) {
  const status = useEmailStatus();
  const send = useServerFn(sendStaffEmail);
  const [to, setTo] = useState('');
  const [tpl, setTpl] = useState<WaTemplateKey>(initial);
  const [lang, setLang] = useState<MsgLang>('en');
  const [f, setF] = useState<WaFields>({});
  const [subject, setSubject] = useState(() => emailTemplate(initial, {}).subject);
  const [body, setBody] = useState(() => emailTemplate(initial, {}).body);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const e = emailTemplate(tpl, f, lang); setSubject(e.subject); setBody(e.body); }, [tpl, f, lang]);
  useEffect(() => { setTpl(initial); }, [initial]);
  const ok = isValidEmail(to);
  const mailto = mailtoUrl(to, subject, body);
  const company = !!status?.connected && !!status.canSend;
  const submit = async () => {
    setBusy(true);
    try { await send({ data: { to, subject, body, template: tpl } }); toast.success(`Email sent to ${to}`); setTo(''); onSent?.(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Email not sent'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-3">
    <label className="block text-sm font-medium">Email address<input value={to} onChange={e => setTo(e.target.value)} type="email" inputMode="email" placeholder="name@example.com" className="mt-1 w-full rounded-lg border border-input px-3 py-2" /></label>
    <TemplatePicker tpl={tpl} onTpl={setTpl} lang={lang} onLang={setLang} f={f} onF={setF} />
    <label className="block text-sm font-medium">Subject<input value={subject} onChange={e => setSubject(e.target.value)} maxLength={200} className="mt-1 w-full rounded-lg border border-input px-3 py-2 text-sm" /></label>
    <label className="block text-sm font-medium">Message<textarea value={body} onChange={e => setBody(e.target.value)} rows={6} maxLength={5000} className="mt-1 w-full rounded-lg border border-input px-3 py-2 text-sm" /></label>
    {to && !ok && <p className="text-xs text-destructive">Enter a valid email address.</p>}
    {company && <button type="button" disabled={!ok || busy || !subject.trim() || !body.trim()} onClick={() => void submit()} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Send className="size-4" />{busy ? 'Sending…' : `Send from ${status!.from}`}</button>}
    <a href={mailto ?? undefined} aria-disabled={!mailto} className={`inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-semibold hover:bg-muted ${mailto ? '' : 'pointer-events-none opacity-50'}`}><Mail className="size-4" />Open in my mail app</a>
    {status && !company && <p className="text-xs text-muted-foreground">{status.connected ? 'Only staff can send from the company mailbox — use your mail app.' : 'Company mailbox not connected yet (Admin → Integrations → Zoho Mail). Use your own mail app meanwhile.'}</p>}
  </div>;
}

/** Top-bar icon: write an email from any dashboard. */
export function EmailQuickCompose() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)} title="Write an email" aria-label="Write an email" className="inline-flex size-9 items-center justify-center rounded-md border border-border text-primary hover:bg-muted"><MailPlus className="size-[18px]" /></button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90vh] max-w-md overflow-y-auto"><DialogHeader><DialogTitle>Write an email</DialogTitle></DialogHeader><EmailComposer onSent={() => setOpen(false)} /></DialogContent></Dialog>
  </>;
}

type Row = { id: string; full_name: string; email: string; reference: string; source: string; status: string; error: string | null; created_at: string };
const labels: Record<string, string> = { pending: 'Waiting', sent: 'Sent', failed: 'Failed', manual: 'Sent by hand', skipped: 'No email' };

/** New registrations and their automatic welcome email; one tap sends it from your own mail app if it is still waiting. */
export function EmailWelcomeQueue() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  const load = async () => {
    const { data, error } = await supabase.from('email_outbox').select('id, full_name, email, reference, source, status, error, created_at').order('created_at', { ascending: false }).limit(30);
    if (error) setErr('The automatic email list is not set up on this database yet.'); else setRows(data as Row[]);
  };
  useEffect(() => { void load(); }, []);
  const sendByHand = async (r: Row) => {
    const m = welcomeEmail(r.full_name, r.reference, r.source);
    const url = mailtoUrl(r.email, m.subject, m.text);
    if (!url) return;
    window.location.href = url;
    await supabase.rpc('email_mark_manual', { _id: r.id });
    void load();
  };
  return <section className="dash-card p-4 sm:p-5">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-semibold">New registrations — welcome email</h3><button type="button" onClick={() => void load()} className="text-xs font-medium text-primary hover:underline">Refresh</button></div>
    <p className="mt-1 text-xs text-muted-foreground">Every new form with an email address gets a welcome email automatically once Administrator connects the company Zoho mailbox. If it is still waiting or failed, tap "Send" to send it from your own mail app.</p>
    {err && <p className="mt-3 text-sm text-muted-foreground">{err}</p>}
    {rows && rows.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No new registrations yet.</p>}
    <ul className="mt-3 divide-y divide-border">{rows?.map(r => {
      const done = r.status === 'sent' || r.status === 'manual';
      const Icon = done ? Check : r.status === 'failed' ? AlertTriangle : Clock;
      return <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
        <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.full_name || 'Applicant'} <span className="text-xs font-normal text-muted-foreground">· {r.reference || 'no ref'}</span></p><p className="truncate text-xs text-muted-foreground">{r.email || '—'} · {new Date(r.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p></div>
        <span title={r.error ?? undefined} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${done ? 'bg-accent text-accent-foreground' : r.status === 'failed' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground'}`}><Icon className="size-3.5" />{labels[r.status] ?? r.status}</span>
        {!done && r.status !== 'skipped' && <button type="button" onClick={() => void sendByHand(r)} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"><Send className="size-3.5" />Send</button>}
      </li>;
    })}</ul>
  </section>;
}

const tools: { key: WaTemplateKey; title: string; text: string; icon: typeof CreditCard }[] = [
  { key: 'payment_link', title: 'Send payment link', text: 'Email the fee link and ask for the transaction ID.', icon: CreditCard },
  { key: 'payment_reminder', title: 'Payment reminder', text: 'Remind applicants whose form shows "Payment not done".', icon: BellRing },
  { key: 'payment_received', title: 'Payment received', text: 'Thank the payer once the money arrives.', icon: Receipt },
  { key: 'meeting', title: 'Meeting reminder', text: 'Date, time and join link for a meeting or interview.', icon: CalendarClock },
  { key: 'follow_up', title: 'Lead follow-up', text: 'A short follow-up after a call.', icon: Send },
  { key: 'greeting', title: 'New email', text: 'Write to anyone by email address.', icon: Mail },
];

/** Email section shown in every dashboard menu (same layout as the WhatsApp section). */
export function EmailHub() {
  const status = useEmailStatus();
  const [tpl, setTpl] = useState<WaTemplateKey>('greeting');
  return <div className="space-y-6">
    <section className="dash-card overflow-hidden">
      <div className="flex flex-col gap-4 bg-accent p-5 sm:flex-row sm:items-center sm:p-6">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground"><Mail className="size-7" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{status?.connected ? 'Company email is connected' : 'Connect company email (Zoho Mail)'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{status?.connected ? `Emails and automatic welcomes go from ${status.from}.` : 'Admin connects your own-domain Zoho mailbox once in Admin → Integrations → Zoho Mail. After that welcome emails go automatically and staff can send from here. Until then the buttons open your own mail app.'}</p>
        </div>
        {status && (status.connected
          ? <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-card px-3 py-1 text-xs font-semibold text-primary sm:self-center"><CheckCircle2 className="size-4" />Connected</span>
          : <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-card px-3 py-1 text-xs font-semibold text-muted-foreground sm:self-center"><Unplug className="size-4" />Not connected</span>)}
      </div>
    </section>
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <section>
        <h3 className="mb-3 text-sm font-semibold text-muted-foreground">Email tools</h3>
        <div className="grid gap-3 sm:grid-cols-2">{tools.map(t => <button key={t.key} type="button" onClick={() => setTpl(t.key)} className={`dash-card dash-click p-4 text-left ${tpl === t.key ? 'ring-2 ring-primary' : ''}`}>
          <t.icon className="size-5 text-primary" /><p className="mt-2 font-semibold">{t.title}</p><p className="mt-1 text-xs text-muted-foreground">{t.text}</p>
        </button>)}</div>
        <div className="dash-card mt-4 p-4 text-sm">
          <p className="font-semibold">Automatic emails</p>
          <p className="mt-1 text-muted-foreground">A welcome email with the reference number and tracking link goes to every new registration that has an email address, from the company mailbox, within about two minutes.</p>
        </div>
      </section>
      <section id="email-compose" className="dash-card p-4 sm:p-5"><h3 className="mb-3 font-semibold">Compose</h3><EmailComposer initial={tpl} /></section>
    </div>
    <TemplateLibrary kind="email" onUse={k => { setTpl(k); document.getElementById('email-compose')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} />
    <EmailWelcomeQueue />
  </div>;
}
