// Admin: change history of the sales salary rules. Admin + HR: AI advisor on who can access them.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { History, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { askSalaryRulesAdvisor, getSalaryRulesHistory } from '@/lib/crm/salary-access.functions';
import { advisorQuestionProblem, salaryRuleChanges } from '@/lib/crm/salary-access';

const when = (v: string) => new Date(v).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export function SalaryRulesHistory() {
  const load = useServerFn(getSalaryRulesHistory);
  const q = useQuery({ queryKey: ['salary-rules-history'], queryFn: () => load(), retry: false });
  return <section className="dash-card p-4 sm:p-5">
    <h3 className="flex items-center gap-2 text-base font-semibold"><History className="size-4 text-primary" />Sales salary rules — change history</h3>
    <p className="mt-1 text-xs text-muted-foreground">Every change is recorded automatically by the database: who changed it, when (India time) and what changed.</p>
    <div className="mt-4">{q.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : q.error ? <p className="text-sm text-destructive">{q.error.message}</p> : !q.data!.length ? <p className="text-sm text-muted-foreground">No changes yet.</p> :
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-muted-foreground"><th className="px-3 py-2">When</th><th className="px-3 py-2">Changed by</th><th className="px-3 py-2">What changed</th></tr></thead>
        <tbody>{q.data!.map(r => { const det = JSON.parse(r.details) as { old?: Record<string, unknown>; new?: Record<string, unknown> }; const ch = salaryRuleChanges(det.old, det.new); return <tr key={r.id} className="border-b border-border align-top">
          <td className="whitespace-nowrap px-3 py-2">{when(r.at)}</td><td className="px-3 py-2">{r.by}</td>
          <td className="px-3 py-2">{ch.length ? <ul className="space-y-1">{ch.map(c => <li key={c.field} className="text-xs"><b>{c.label}:</b> <span className="text-muted-foreground line-through">{c.from}</span> → <span className="font-semibold">{c.to}</span></li>)}</ul> : <span className="text-xs text-muted-foreground">Saved with no value changes</span>}</td></tr>; })}</tbody></table></div>}</div>
  </section>;
}

const QUICK = ['Can volunteers see sales salary rules?', 'Who can change the incentive minimums?', 'Why can a BDE read these rules?', 'Can HR change the salary rules?'];

export function SalaryRulesAdvisor() {
  const ask = useServerFn(askSalaryRulesAdvisor);
  const [q, setQ] = useState(''); const [busy, setBusy] = useState(false); const [answer, setAnswer] = useState(''); const [err, setErr] = useState('');
  const run = async (text: string) => {
    const p = advisorQuestionProblem(text); if (p) { setErr(p); return; }
    setQ(text); setBusy(true); setErr(''); setAnswer('');
    try { const r = await ask({ data: { question: text } }); if (r.error) setErr(r.error); else setAnswer(r.answer ?? ''); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  };
  return <section className="dash-card p-4 sm:p-5">
    <h3 className="flex items-center gap-2 text-base font-semibold"><Sparkles className="size-4 text-primary" />Ask: who can access sales salary rules?</h3>
    <p className="mt-1 text-xs text-muted-foreground">AI answers from the app's access rules. Answers can be wrong; the database rules always decide. Nothing you type is saved.</p>
    <div className="mt-3 flex flex-wrap gap-2">{QUICK.map(x => <Button key={x} size="sm" variant="outline" disabled={busy} onClick={() => void run(x)}>{x}</Button>)}</div>
    <form className="mt-3 flex gap-2" onSubmit={e => { e.preventDefault(); void run(q); }}>
      <input aria-label="Your question" value={q} onChange={e => setQ(e.target.value)} maxLength={500} placeholder="Type your question…" className="h-10 flex-1 rounded-md border border-border bg-background px-3 text-sm" />
      <Button type="submit" disabled={busy}>{busy ? 'Thinking…' : 'Ask'}</Button>
    </form>
    {err && <p className="mt-3 text-sm text-destructive">{err}</p>}
    {answer && <div className="mt-3 whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-3 text-sm">{answer}</div>}
  </section>;
}
