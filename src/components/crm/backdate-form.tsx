import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '../ui/button';

/** BDE/BDM back-date a scholarship form; the database keeps the real time and counts revenue on the back date. */
export function BackdateForm({ leadId }: { leadId: string }) {
  const qc = useQueryClient();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const min = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  const [date, setDate] = useState(''); const [reason, setReason] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setMsg('');
    const { error } = await supabase.rpc('crm_backdate_form', { _lead: leadId, _date: date, _reason: reason });
    setBusy(false);
    if (error) { setMsg(error.message); return; }
    setMsg(`Form date set to ${date}. Real time saved: ${new Date().toLocaleString('en-IN')}. Revenue counts on ${date}.`);
    void qc.invalidateQueries({ queryKey: ['crm'] });
  }
  return <details className="rounded-md border border-border p-3 text-sm"><summary className="cursor-pointer font-semibold">Back-date this form</summary>
    <div className="mt-2 flex flex-col gap-2">
      <input type="date" aria-label="Form date" min={min} max={today} value={date} onChange={e => setDate(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3" />
      <input aria-label="Reason" placeholder="Reason (e.g. filled offline at camp on this date)" value={reason} onChange={e => setReason(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3" />
      <Button size="sm" className="w-fit" disabled={busy || !date || reason.trim().length < 5} onClick={() => void save()}>Save back date</Button>
      {msg && <p role="status" className="text-xs text-muted-foreground">{msg}</p>}
    </div></details>;
}
