import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Phone } from 'lucide-react';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { crmAction } from '@/lib/crm.functions';
import { callOutcomeBody, callOutcomes, callStartedBody, telHref, type CallOutcome } from '@/lib/crm/call';

/** One-tap call: opens the phone dialler, logs a "call" activity at once (counts towards the calls target), then asks how it went. */
export function CallButton({ leadId, phone, customer, compact = false }: { leadId: string; phone: string | null | undefined; customer: string; compact?: boolean }) {
  const href = telHref(phone);
  const act = useServerFn(crmAction); const qc = useQueryClient();
  const [open, setOpen] = useState(false); const [outcome, setOutcome] = useState<CallOutcome>('connected');
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (!href) return null;
  const started = () => {
    setOutcome('connected'); setNote(''); setError('');
    void act({ data: { kind: 'activity', data: { leadId, kind: 'call', body: callStartedBody(customer) } } })
      .then(() => qc.invalidateQueries({ queryKey: ['crm'] })).catch(() => setError('The call could not be logged — add the result below and it will be saved.'));
    // Let the dialler open first; the result box waits for the caller to come back.
    window.setTimeout(() => setOpen(true), 400);
  };
  const save = async () => {
    setBusy(true); setError('');
    try { await act({ data: { kind: 'activity', data: { leadId, kind: 'note', body: callOutcomeBody(outcome, note) } } }); await qc.invalidateQueries({ queryKey: ['crm'] }); setOpen(false); }
    catch { setError('Could not save the call result. Try again.'); }
    finally { setBusy(false); }
  };
  return <>
    <Button asChild size="sm" variant={compact ? 'outline' : 'default'} className={compact ? 'h-8 w-full gap-1 text-xs' : 'w-fit'}>
      <a href={href} onClick={started} aria-label={`Call ${customer}`}><Phone className="size-4" />Call</a>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="dash-shell bg-background text-foreground sm:max-w-md">
        <DialogHeader><DialogTitle>How did the call go?</DialogTitle><DialogDescription>Call with {customer} is already logged. Pick the result so the team knows what happened.</DialogDescription></DialogHeader>
        <fieldset className="grid gap-2"><legend className="sr-only">Call result</legend>
          {callOutcomes.map(([k, label]) => <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${outcome === k ? 'border-primary bg-primary/10 font-semibold' : 'border-border'}`}>
            <input type="radio" name={`call-outcome-${leadId}`} value={k} checked={outcome === k} onChange={() => setOutcome(k)} />{label}</label>)}
        </fieldset>
        <label className="grid gap-1 text-sm font-semibold">Note (optional)<textarea value={note} maxLength={2000} onChange={e => setNote(e.target.value)} className="min-h-20 rounded-md border border-border bg-background px-3 py-2 text-sm font-normal" placeholder="What did they say? Next step?" /></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save result'}</Button><Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Skip</Button></div>
      </DialogContent>
    </Dialog>
  </>;
}
