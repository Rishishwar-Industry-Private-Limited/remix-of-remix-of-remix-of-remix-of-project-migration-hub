import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, CreditCard, MessageCircle, QrCode, Receipt, Send, Unplug, BellRing } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { WelcomeQueue } from './welcome-queue';
import { waTemplateText, whatsappChatUrl, type WaFields, type WaTemplateKey } from '@/lib/share/whatsapp-chat';
import type { MsgLang } from '@/lib/messages/templates';
import { TemplateLibrary, TemplatePicker } from '@/components/messages/template-picker';

const KEY = 'riloyd-wa-linked';
function useLinked() {
  const [linked, setLinked] = useState<string | null>(null);
  useEffect(() => { setLinked(window.localStorage.getItem(KEY)); }, []);
  const set = (v: string | null) => { if (v) window.localStorage.setItem(KEY, v); else window.localStorage.removeItem(KEY); setLinked(v); };
  return [linked, set] as const;
}


/** Phone + template → opens the chat in the user's own WhatsApp with the message ready. */
export function WhatsAppComposer({ initial = 'greeting' }: { initial?: WaTemplateKey }) {
  const [phone, setPhone] = useState('');
  const [tpl, setTpl] = useState<WaTemplateKey>(initial);
  const [lang, setLang] = useState<MsgLang>('en');
  const [f, setF] = useState<WaFields>({});
  const [text, setText] = useState(() => waTemplateText(initial, {}));
  useEffect(() => { setText(waTemplateText(tpl, f, lang)); }, [tpl, f, lang]);
  useEffect(() => { setTpl(initial); }, [initial]);
  const url = whatsappChatUrl(phone, text);
  return <div className="space-y-3">
    <label className="block text-sm font-medium">Mobile number<input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" placeholder="98765 43210" className="mt-1 w-full rounded-lg border border-input px-3 py-2" /></label>
    <TemplatePicker tpl={tpl} onTpl={setTpl} lang={lang} onLang={setLang} f={f} onF={setF} />
    <label className="block text-sm font-medium">Message<textarea value={text} onChange={e => setText(e.target.value)} rows={5} className="mt-1 w-full rounded-lg border border-input px-3 py-2 text-sm" /></label>
    {phone && !url && <p className="text-xs text-destructive">Enter a valid mobile number.</p>}
    <a href={url ?? undefined} target="_blank" rel="noreferrer" aria-disabled={!url} className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold wa-btn ${url ? '' : 'pointer-events-none opacity-50'}`}><Send className="size-4" />Open chat in WhatsApp</a>
  </div>;
}

/** Top-bar icon: quick chat from any dashboard. */
export function WhatsAppQuickChat() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)} title="WhatsApp chat" aria-label="WhatsApp chat" className="inline-flex size-9 items-center justify-center rounded-md border border-border wa-icon hover:bg-muted"><MessageCircle className="size-[18px]" /></button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-md"><DialogHeader><DialogTitle>Chat on WhatsApp</DialogTitle></DialogHeader><WhatsAppComposer /></DialogContent></Dialog>
  </>;
}

const tools: { key: WaTemplateKey; title: string; text: string; icon: typeof CreditCard }[] = [
  { key: 'payment_link', title: 'Send payment link', text: 'Share the fee link and ask for the transaction ID.', icon: CreditCard },
  { key: 'payment_reminder', title: 'Payment reminder', text: 'Nudge applicants whose form shows "Payment not done".', icon: BellRing },
  { key: 'payment_received', title: 'Payment received', text: 'Thank the payer once the money arrives.', icon: Receipt },
  { key: 'meeting', title: 'Meeting reminder', text: 'Date, time and join link for a meeting or interview.', icon: CalendarClock },
  { key: 'follow_up', title: 'Lead follow-up', text: 'A quick follow-up after a call.', icon: Send },
  { key: 'greeting', title: 'New chat', text: 'Start a chat with anyone by mobile number.', icon: MessageCircle },
];

/** WhatsApp section shown in every dashboard menu. */
export function WhatsAppHub() {
  const [linked, setLinked] = useLinked();
  const [tpl, setTpl] = useState<WaTemplateKey>('greeting');
  const connect = () => { window.open('https://web.whatsapp.com/', '_blank', 'noopener'); setLinked(new Date().toISOString()); };
  return <div className="space-y-6">
    <section className="dash-card overflow-hidden">
      <div className="wa-hero flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl wa-btn"><QrCode className="size-7" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{linked ? 'Your WhatsApp is connected' : 'Connect your WhatsApp'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{linked ? 'Chats open in your own WhatsApp on this device. Messages go from your number.' : 'Open WhatsApp Web and scan the QR code with your phone (WhatsApp → Linked devices → Link a device). After that every chat button here opens in your WhatsApp.'}</p>
        </div>
        {linked
          ? <div className="flex gap-2"><span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold wa-badge"><CheckCircle2 className="size-4" />Connected</span><button type="button" onClick={() => setLinked(null)} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"><Unplug className="size-3.5" />Disconnect</button></div>
          : <button type="button" onClick={connect} className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold wa-btn"><QrCode className="size-4" />Scan QR to connect</button>}
      </div>
    </section>
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <section>
        <h3 className="mb-3 text-sm font-semibold text-muted-foreground">WhatsApp tools</h3>
        <div className="grid gap-3 sm:grid-cols-2">{tools.map(t => <button key={t.key} type="button" onClick={() => setTpl(t.key)} className={`dash-card dash-click p-4 text-left ${tpl === t.key ? 'ring-2 ring-primary' : ''}`}>
          <t.icon className="size-5 wa-icon" /><p className="mt-2 font-semibold">{t.title}</p><p className="mt-1 text-xs text-muted-foreground">{t.text}</p>
        </button>)}</div>
        <div className="dash-card mt-4 p-4 text-sm">
          <p className="font-semibold">Automatic messages</p>
          <p className="mt-1 text-muted-foreground">A welcome with the reference number goes to every new registration automatically from the company number that Administrator connects in Administrator → Integrations (official Meta, or the free QR-scan option). Until then use the list below or the buttons above.</p>
        </div>
      </section>
      <section id="wa-compose" className="dash-card p-4 sm:p-5"><h3 className="mb-3 font-semibold">Compose</h3><WhatsAppComposer initial={tpl} /></section>
    </div>
    <TemplateLibrary kind="whatsapp" onUse={k => { setTpl(k); document.getElementById('wa-compose')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} />
    <WelcomeQueue />
  </div>;
}
