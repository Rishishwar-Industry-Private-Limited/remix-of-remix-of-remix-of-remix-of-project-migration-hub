import { useState, type FormEvent } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Lock, Plus } from 'lucide-react';
import { Button } from '../ui/button';
import { recordCrmCollection } from '@/lib/crm.functions';
import { shownTxn } from '@/lib/payments/refs';
import { detailsLocked } from '@/lib/crm/collection-lock';
import { transactionsForLead, type LeadTransaction } from '@/lib/crm/transaction-details';
import { istToday, modeLabels } from './sales-money';
import type { getCrm } from '@/lib/crm.functions';

type Coll = Awaited<ReturnType<typeof getCrm>>['collections'][number];
const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

/** Transaction details of one lead: what was paid, how it was traced, and the add form for a new payment. */
export function LeadTransactions({
  collections, formTransactions, leadId, ownerId, role, owners, name, busy, onAdd,
}: {
  collections: Coll[]; formTransactions: LeadTransaction[]; leadId: string; ownerId: string | null; role: string; owners: string[];
  name: (id: string | null) => string; busy: boolean; onAdd: (fn: () => Promise<unknown>) => void;
}) {
  const record = useServerFn(recordCrmCollection);
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState('');
  const rows = transactionsForLead(leadId, collections, formTransactions);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = Number(f.get('amount') || 0);
    const reference = String(f.get('reference') ?? '');
    const bankReference = String(f.get('bankReference') ?? '');
    if (amount <= 0) { setMsg('Enter the amount paid.'); return; }
    if (String(f.get('mode')) !== 'cash' && !reference.trim() && !bankReference.trim()) { setMsg('Fill the transaction ID or the bank reference / UTR number.'); return; }
    setMsg('');
    onAdd(async () => {
      const r = await record({ data: {
        leadId, ownerId: String(f.get('ownerId') || '') || ownerId, amount,
        date: String(f.get('date')), mode: String(f.get('mode')), reference, bankReference,
        payer: String(f.get('payer') ?? ''), note: String(f.get('note') ?? ''),
      } });
      setShow(false);
      setMsg(`Transaction ${r.code} saved as unverified. It counts once Accounts verifies it.`);
    });
  };
  return (
    <section className="mt-4 rounded-lg border border-border bg-surface p-3">
      <h3 className="text-sm font-semibold">Transaction details</h3>
      {rows.length === 0 && <p className="mt-1 text-xs text-muted-foreground">No payment recorded for this lead yet.</p>}
      <ul className="mt-2 space-y-2">
        {rows.map(c => {
          const locked = detailsLocked(c);
          return (
            <li key={c.id} className="rounded-md border border-border bg-background p-2 text-xs">
              <p className="font-semibold">{money(Number(c.amount))} · {modeLabels[c.mode] ?? c.mode} · {c.collected_on}</p>
              <p className="mt-0.5 text-muted-foreground">
                {shownTxn(c.reference, c.bank_reference) || 'No transaction ID'}
                {c.bank_reference ? ` · UTR ${c.bank_reference}` : ''}
                {c.payer_name ? ` · paid by ${c.payer_name}` : ''} · {name(c.owner_id)}
              </p>
              <p className="mt-1">
                <span className={`rounded-full px-2 py-0.5 font-semibold ${c.status === 'verified' ? 'bg-[color-mix(in_oklab,var(--dash-success)_18%,transparent)]' : 'bg-muted'}`}>{c.status}</span>
                {locked && <span className="ml-2 inline-flex items-center gap-1 text-muted-foreground"><Lock className="size-3" />{c.status === 'verified' ? 'Verified' : 'Awaiting verification'} — transaction details locked</span>}
                {c.verify_note && <span className="ml-2 text-muted-foreground">{c.verify_note}</span>}
              </p>
            </li>
          );
        })}
      </ul>
      {msg && <p role="status" className="mt-2 text-xs">{msg}</p>}
      {role !== 'support' && (show ? (
        <form onSubmit={submit} className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-2">
          <label className="text-xs font-semibold">Amount (₹)<input name="amount" type="number" min={1} step="0.01" required className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm" /></label>
          <label className="text-xs font-semibold">Date received<input name="date" type="date" required defaultValue={istToday()} max={istToday()} className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm" /></label>
          <label className="text-xs font-semibold">Payment mode<select name="mode" className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm" defaultValue="upi">{Object.entries(modeLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {role === 'admin' && (
            <label className="text-xs font-semibold">Credited employee<select name="ownerId" className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm" defaultValue={ownerId ?? ''}>
              <option value="">Lead owner</option>{owners.map(id => <option key={id} value={id}>{name(id)}</option>)}
            </select></label>
          )}
          <label className="text-xs font-semibold">Transaction / payment ID<input name="reference" maxLength={80} className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm" /></label>
          <label className="text-xs font-semibold">Bank reference / UTR<input name="bankReference" maxLength={80} className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm" /></label>
          <label className="text-xs font-semibold">Paid by (name)<input name="payer" maxLength={120} className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm" /></label>
          <label className="text-xs font-semibold">Note<input name="note" maxLength={500} className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm" /></label>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={busy}>Save as unverified</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setShow(false)}>Cancel</Button>
          </div>
          <p className="text-[11px] text-muted-foreground sm:col-span-2">Once saved, the amount, date, mode, transaction ID, UTR and payer cannot be changed, even while verification is pending.</p>
        </form>
      ) : (
        <Button size="sm" variant="outline" className="mt-2" onClick={() => setShow(true)}><Plus className="size-4" />Add transaction details</Button>
      ))}
    </section>
  );
}
