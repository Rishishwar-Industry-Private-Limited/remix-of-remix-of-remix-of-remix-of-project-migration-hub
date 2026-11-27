import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { RefreshCw, Sparkles } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { summariseLead } from '@/lib/crm/lead-summary.functions';
import { priorityLabels, type LeadPriority } from '@/lib/crm/lead-summary';

export type LeadAi = { lead_id: string; status: string; summary: string; priority: string | null; reason: string; next_step: string; error: string; updated_at: string };
const KEY = 'lead-ai-summaries';
const tone: Record<LeadPriority, string> = { high: 'var(--dash-danger)', normal: 'var(--dash-warning)', low: 'var(--muted-foreground)' };

/** AI summaries for the given leads (each person sees only leads they may see). Refreshes every minute so new leads fill in. */
export function useLeadSummaries(ids: string[]) {
  const sorted = [...ids].sort();
  const q = useQuery({
    queryKey: [KEY, sorted.length, sorted[0] ?? '', sorted[sorted.length - 1] ?? ''], enabled: ids.length > 0, refetchInterval: 60_000, retry: false,
    queryFn: async () => {
      const out = new Map<string, LeadAi>();
      for (let i = 0; i < sorted.length; i += 150) {
        const { data, error } = await supabase.from('crm_lead_ai_summaries').select('lead_id,status,summary,priority,reason,next_step,error,updated_at').in('lead_id', sorted.slice(i, i + 150));
        if (error) return out; // not set up yet: cards simply show no summary
        for (const r of data ?? []) out.set(r.lead_id, r);
      }
      return out;
    },
  });
  return q.data ?? new Map<string, LeadAi>();
}

export function PriorityPill({ p }: { p: string | null }) {
  if (p !== 'high' && p !== 'normal' && p !== 'low') return null;
  return <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold" style={{ borderColor: tone[p], color: tone[p] }}><span className="size-1.5 rounded-full" style={{ background: tone[p] }} />{priorityLabels[p]}</span>;
}

function useSummarise(leadId: string) {
  const run = useServerFn(summariseLead); const qc = useQueryClient();
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function go() {
    setBusy(true); setError('');
    try { await run({ data: { leadId } }); await qc.invalidateQueries({ queryKey: [KEY] }); }
    catch (e) { setError(e instanceof Error ? e.message : 'AI summary failed.'); }
    finally { setBusy(false); }
  }
  return { go, busy, error };
}

/** Compact block on a pipeline lead card. */
export function LeadCardSummary({ leadId, ai }: { leadId: string; ai: LeadAi | undefined }) {
  const { go, busy, error } = useSummarise(leadId);
  if (ai?.status === 'done') return <div className="mt-2 rounded border border-border bg-surface p-2">
    <div className="flex items-center gap-1.5"><Sparkles className="size-3 text-primary" /><PriorityPill p={ai.priority} /></div>
    <p className="mt-1 line-clamp-3 text-[11px] leading-snug" title={ai.summary}>{ai.summary}</p>
  </div>;
  return <div className="mt-2">
    <button type="button" disabled={busy} onClick={() => void go()} className="inline-flex items-center gap-1 text-[11px] font-medium text-primary disabled:opacity-60"><Sparkles className="size-3" />{busy ? 'Summarising…' : ai?.status === 'failed' ? 'Retry AI summary' : 'AI summary'}</button>
    {error && <p role="alert" className="mt-1 text-[10px] text-[var(--dash-danger)]">{error}</p>}
  </div>;
}

/** Full block in the lead window: summary, why this priority, next step, refresh. */
export function LeadSummaryPanel({ leadId, ai }: { leadId: string; ai: LeadAi | undefined }) {
  const { go, busy, error } = useSummarise(leadId);
  return <section className="rounded-md border border-border p-3" aria-label="AI lead summary">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex items-center gap-1.5 text-sm font-semibold"><Sparkles className="size-4 text-primary" />AI summary {ai?.status === 'done' && <PriorityPill p={ai.priority} />}</p>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void go()}><RefreshCw className={`size-3.5 ${busy ? 'animate-spin' : ''}`} />{ai?.status === 'done' ? 'Refresh' : 'Create summary'}</Button>
    </div>
    {ai?.status === 'done' ? <div className="mt-2 space-y-1 text-sm">
      <p>{ai.summary}</p>
      {ai.reason && <p className="text-xs text-muted-foreground"><span className="font-semibold">Why:</span> {ai.reason}</p>}
      {ai.next_step && <p className="text-xs"><span className="font-semibold">Next step:</span> {ai.next_step}</p>}
      <p className="text-[10px] text-muted-foreground">AI suggestion — check before acting. Phone numbers and emails are never sent to the AI.</p>
    </div> : <p className="mt-2 text-xs text-muted-foreground">{ai?.status === 'failed' ? `Last try failed: ${ai.error}` : 'New leads get a summary automatically within a few minutes.'}</p>}
    {error && <p role="alert" className="mt-2 text-xs text-[var(--dash-danger)]">{error}</p>}
  </section>;
}
