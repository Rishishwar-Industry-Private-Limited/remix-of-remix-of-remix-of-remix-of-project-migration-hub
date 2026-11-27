// Seniors pass all or part of their own monthly target to direct juniors one level down (equal split or in parts),
// and change or take back only what they gave. The database (crm_target_transfer / crm_target_transfer_edit) re-checks everything.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Undo2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '../ui/button';
import type { getCrm } from '@/lib/crm.functions';
import { nextRoleOf, splitEqually, transferProblem } from '@/lib/crm/target-transfer';
import { money, personTarget } from './sales-money';

type Data = Awaited<ReturnType<typeof getCrm>>;
const input = 'mt-1 h-10 w-full rounded-md border border-border bg-background px-3 text-sm';

export function TargetTransferPanel({ d, name, month }: { d: Data; name: (id: string | null) => string; month: string }) {
  const qc = useQueryClient();
  const next = nextRoleOf(d.role);
  const juniors = d.members.filter(m => m.active && m.manager_id === d.userId && m.role === next);
  const [picked, setPicked] = useState<string[]>([]);
  const [mode, setMode] = useState<'equal' | 'parts'>('equal');
  const [total, setTotal] = useState('');
  const [parts, setParts] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [edit, setEdit] = useState<Record<string, string>>({});
  const myTarget = personTarget(d, d.userId, month);
  const given = d.targetTransfers.filter(t => t.from_user === d.userId && t.month.startsWith(month));
  const received = d.targetTransfers.filter(t => t.to_user === d.userId && t.month.startsWith(month));
  if (!next) return null;
  const amounts = mode === 'equal' ? splitEqually(Number(total || 0), picked.length) : picked.map(id => Number(parts[id] || 0));
  const problem = transferProblem(amounts, myTarget);
  const done = async (fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setBusy(true); setErr(''); setMsg('');
    const { error } = await fn(); setBusy(false);
    if (error) { setErr(error.message); return; }
    setMsg(ok); setPicked([]); setTotal(''); setParts({}); setNote(''); setEdit({});
    void qc.invalidateQueries({ queryKey: ['crm'] });
  };
  const send = () => void done(() => supabase.rpc('crm_target_transfer', { _month: `${month}-01`, _to: picked, _amounts: amounts, _note: note }), 'Target transferred. Your own target is lower by the same amount.');
  return <section className="dash-card space-y-4 p-4 sm:p-5" aria-label="Transfer target">
    <div><h3 className="flex items-center gap-2 text-base font-semibold"><ArrowRightLeft className="size-4 text-primary" />Transfer target to my {next}s</h3>
      <p className="mt-1 text-sm text-muted-foreground">Your target for {month}: <b className="text-foreground tabular-nums">{money(myTarget)}</b>. Whatever you pass on comes off your own target; the {next} who completes it earns its incentive. You can still work on your own remaining target (paid at the BDE rate).</p></div>
    {!juniors.length ? <p className="text-sm text-muted-foreground">No active {next} reports to you yet.</p> : <>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Split">{(['equal', 'parts'] as const).map(k => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={`rounded-md border px-3 py-1.5 text-xs font-semibold ${mode === k ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground'}`}>{k === 'equal' ? 'Split equally' : 'Different amounts'}</button>)}</div>
      <div className="grid gap-2 sm:grid-cols-2">{juniors.map(j => { const on = picked.includes(j.user_id); return <label key={j.user_id} className={`flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm ${on ? 'border-primary' : 'border-border'}`}>
        <input type="checkbox" checked={on} onChange={() => setPicked(p => on ? p.filter(x => x !== j.user_id) : [...p, j.user_id])} />
        <span className="min-w-0 flex-1"><b>{name(j.user_id)}</b><span className="block text-xs text-muted-foreground">Now {money(personTarget(d, j.user_id, month))}</span></span>
        {on && mode === 'parts' && <input aria-label={`Amount for ${name(j.user_id)}`} type="number" min={1} className={`${input} mt-0 w-32`} value={parts[j.user_id] ?? ''} onChange={e => setParts(p => ({ ...p, [j.user_id]: e.target.value }))} />}
        {on && mode === 'equal' && amounts.length > 0 && <span className="text-xs font-semibold tabular-nums">+{money(amounts[picked.indexOf(j.user_id)] ?? 0)}</span>}
      </label>; })}</div>
      {mode === 'equal' && <label className="block max-w-xs text-sm font-semibold">Amount to pass on (₹)<input type="number" min={1} className={input} value={total} onChange={e => setTotal(e.target.value)} /><button type="button" className="mt-1 text-xs text-primary underline" onClick={() => setTotal(String(Math.floor(myTarget)))}>Use my whole target</button></label>}
      <label className="block text-sm font-semibold">Note (optional)<input className={input} maxLength={300} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Gwalior colleges split" /></label>
      {picked.length > 0 && problem && <p className="text-sm text-destructive">{problem}</p>}
      <Button disabled={busy || !picked.length || Boolean(problem)} onClick={send}>{busy ? 'Saving…' : `Transfer ${money(amounts.reduce((n, a) => n + a, 0))}`}</Button>
    </>}
    {msg && <p role="status" className="text-sm text-[var(--dash-success)]">{msg}</p>}{err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    {given.length > 0 && <div><h4 className="text-sm font-semibold">Targets I gave this month</h4><ul className="mt-2 divide-y divide-border text-sm">{given.map(t => <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
      <span className="min-w-0 flex-1">{name(t.to_user)} · <b className="tabular-nums">{money(t.amount)}</b>{t.note && <span className="block text-xs text-muted-foreground">{t.note}</span>}</span>
      <input aria-label={`New amount for ${name(t.to_user)}`} type="number" min={0} className={`${input} mt-0 w-32`} value={edit[t.id] ?? ''} placeholder={String(t.amount)} onChange={e => setEdit(x => ({ ...x, [t.id]: e.target.value }))} />
      <Button size="sm" variant="outline" disabled={busy || !edit[t.id]} onClick={() => void done(() => supabase.rpc('crm_target_transfer_edit', { _id: t.id, _amount: Number(edit[t.id]) }), 'Transferred target changed.')}>Save</Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => { if (window.confirm(`Revoke ${money(t.amount)} given to ${name(t.to_user)}?`)) void done(() => supabase.rpc('crm_target_transfer_edit', { _id: t.id, _amount: 0 }), 'Target revoked — it is back in your own target.'); }}><Undo2 className="size-4" />Revoke</Button>
    </li>)}</ul></div>}
    {received.length > 0 && <p className="text-sm text-muted-foreground">Received this month: {received.map(t => `${money(t.amount)} from ${name(t.from_user)}`).join(' · ')}</p>}
  </section>;
}
