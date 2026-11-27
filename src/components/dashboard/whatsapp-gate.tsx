// Before any staff dashboard opens: verify your WhatsApp number with a 6-digit code (Admin is exempt; nobody is blocked until WhatsApp is connected).
import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { confirmWhatsAppCode, myWhatsAppCheck, sendWhatsAppCode } from '@/lib/whatsapp/verify.functions';

export function useWhatsAppCheck(enabled: boolean) {
  const check = useServerFn(myWhatsAppCheck);
  return useQuery({ queryKey: ['staff-whatsapp-check'], enabled, staleTime: 5 * 60_000, retry: false, queryFn: () => check() });
}

export function WhatsAppVerify() {
  const qc = useQueryClient();
  const send = useServerFn(sendWhatsAppCode); const confirm = useServerFn(confirmWhatsAppCode);
  const [phone, setPhone] = useState('+91 '); const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const run = async (fn: () => Promise<void>) => { setBusy(true); setMsg(''); try { await fn(); } catch (e) { setMsg(e instanceof Error ? e.message : 'Please try again.'); } finally { setBusy(false); } };
  const input = 'h-11 w-full rounded-md border border-border bg-background px-3 text-base';
  return <div className="space-y-4">
    <p className="flex items-start gap-2 text-sm text-muted-foreground"><MessageCircle className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />Confirm your WhatsApp number once. Your daily work report and important alerts are sent to it.</p>
    {!sentTo ? <form className="space-y-3" onSubmit={e => { e.preventDefault(); void run(async () => { const r = await send({ data: { phone } }); setSentTo(r.sentTo); }); }}>
      <label className="block text-sm font-semibold">WhatsApp number<input className={`${input} mt-1`} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} maxLength={16} required /></label>
      <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Sending…' : 'Send code on WhatsApp'}</Button>
    </form> : <form className="space-y-3" onSubmit={e => { e.preventDefault(); void run(async () => { await confirm({ data: { code } }); await qc.invalidateQueries({ queryKey: ['staff-whatsapp-check'] }); }); }}>
      <p className="text-sm">Code sent to <b>{sentTo}</b> on WhatsApp.</p>
      <label className="block text-sm font-semibold">6-digit code<input className={`${input} mt-1 tracking-[0.4em]`} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} required /></label>
      <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Confirm'}</Button>
      <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => { setSentTo(''); setCode(''); }}>Change number or send again</Button>
    </form>}
    {msg && <p role="alert" className="text-sm font-semibold text-destructive">{msg}</p>}
  </div>;
}
