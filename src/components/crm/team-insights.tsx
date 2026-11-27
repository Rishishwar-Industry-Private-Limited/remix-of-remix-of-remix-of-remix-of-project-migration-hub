import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Loader2, Sparkles } from 'lucide-react';
import { Button } from '../ui/button';
import { Empty, Panel, Table, Td, inputCls } from '../work/common';
import { askTeamPerformance, type TeamInsightResult } from '@/lib/crm/team-insights.functions';
import { money } from './sales-money';

const SAMPLES = ['Who is behind target this month and why?', 'Which reps have the most overdue follow-ups?', 'How can we improve conversion this month?'];

export function TeamInsightsPanel({ today }: { today: string }) {
  const ask = useServerFn(askTeamPerformance);
  const [q, setQ] = useState(''); const [month, setMonth] = useState(today.slice(0, 7));
  const [busy, setBusy] = useState(false); const [res, setRes] = useState<TeamInsightResult | null>(null);
  const go = async (question = q) => {
    if (question.trim().length < 3) return; setQ(question); setBusy(true); setRes(null);
    try { setRes(await ask({ data: { question, month } })); } catch { setRes({ error: 'Something went wrong. Please try again.' }); } finally { setBusy(false); }
  };
  return <div className="space-y-6">
    <Panel title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-primary" />Ask AI about my team</span>}>
      <p className="mb-3 text-sm text-muted-foreground">Ask a question about your team's sales. AI reads the month's leads, wins, revenue vs target, calls and follow-ups, then answers with key numbers and next steps.</p>
      <div className="flex flex-wrap gap-2">
        <textarea className={`${inputCls} min-h-20 flex-1`} maxLength={500} value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Who needs help to reach target?" aria-label="Your question" />
        <div className="flex flex-col gap-2"><input type="month" aria-label="Month" className={`${inputCls} w-auto`} value={month} max={today.slice(0, 7)} onChange={e => setMonth(e.target.value || today.slice(0, 7))} />
          <Button disabled={busy || q.trim().length < 3} onClick={() => void go()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}Ask</Button></div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">{SAMPLES.map(s => <button key={s} type="button" disabled={busy} onClick={() => void go(s)} className="rounded-full border border-border px-3 py-1 text-xs hover:bg-muted">{s}</button>)}</div>
    </Panel>
    {res && 'error' in res && <p className="dash-card p-4 text-sm text-destructive">{res.error}</p>}
    {res && 'answer' in res && <>
      <Panel title="Answer"><p className="text-sm leading-relaxed">{res.answer.summary}</p>
        {!!res.answer.highlights.length && <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{res.answer.highlights.map((h, i) => <div key={i} className="rounded-lg border border-border p-3"><dt className="text-[11px] text-muted-foreground">{h.label}</dt><dd className="text-base font-semibold">{h.value}</dd></div>)}</dl>}
      </Panel>
      <Panel title="Recommended next actions">{!res.answer.actions.length ? <Empty>No actions suggested.</Empty> : <ol className="space-y-3">{res.answer.actions.map((a, i) => <li key={i} className="text-sm"><p className="font-semibold">{i + 1}. {a.action}</p><p className="text-xs text-muted-foreground">{a.who} · {a.why}</p></li>)}</ol>}</Panel>
      <Panel title="Numbers the AI used"><Table head={['Rep', 'Leads', 'Won', 'Revenue', 'Target', 'Attainment', 'Conversion', 'Calls', 'Overdue']}>{res.reps.map((r, i) => <tr key={i}><Td>{r.name}</Td><Td>{r.leads}</Td><Td>{r.won}</Td><Td>{money(r.revenue)}</Td><Td>{r.revenueTarget ? money(r.revenueTarget) : '—'}</Td><Td>{r.attainmentPct ?? '—'}{r.attainmentPct !== null ? '%' : ''}</Td><Td>{r.conversionPct ?? '—'}{r.conversionPct !== null ? '%' : ''}</Td><Td>{r.calls}</Td><Td>{r.overdueFollowUps}</Td></tr>)}</Table></Panel>
    </>}
  </div>;
}
