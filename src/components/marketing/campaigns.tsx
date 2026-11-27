import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { KpiCard } from '@/components/dashboard/shell';
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from '@/components/work/common';
import { money, shortDate } from '@/lib/requests';
import { sourceLabels } from '@/lib/crm/rules';
import { campaignMetrics, platformLabel, platforms, type MarketingAccess } from '@/lib/marketing/rules';
import { useCampaigns, type Campaign } from './data';

const statusTone = { planned: 'muted', active: 'success', paused: 'warning', ended: 'info' } as const;

/** Campaign budget, spend and leads, with verified revenue from the CRM (ROI meter). */
export function Campaigns({ access }: { access: MarketingAccess }) {
  const q = useCampaigns(); const [edit, setEdit] = useState<Campaign | 'new' | null>(null);
  const rows = q.data ?? [];
  const tot = rows.reduce((a, c) => ({ spend: a.spend + Number(c.spend), budget: a.budget + Number(c.budget), leads: a.leads + c.report.leads, won: a.won + c.report.won, revenue: a.revenue + c.report.revenue }), { spend: 0, budget: 0, leads: 0, won: 0, revenue: 0 });
  const m = campaignMetrics({ spend: tot.spend, budget: tot.budget, target_leads: 0 }, tot);
  return <div className="grid gap-5">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><KpiCard label="Ad spend" value={money(tot.spend)} note={`of ${money(tot.budget)} budget`} /><KpiCard label="Leads from campaigns" value={tot.leads} note={m.costPerLead != null ? `${money(m.costPerLead)} per lead` : 'No leads yet'} />
      <KpiCard label="Verified revenue" value={money(tot.revenue)} note={`${tot.won} won deals`} tone="success" /><KpiCard label="Return on ad spend" value={m.roas != null ? `${m.roas}×` : '—'} note="Verified revenue ÷ spend" /></div>
    <Panel title="Campaigns" actions={access.manager ? <Button size="sm" onClick={() => setEdit('new')}><Plus className="size-4" />New campaign</Button> : undefined}>
      <p className="mb-3 text-sm text-muted-foreground">Leads from an active campaign's lead source (for example Meta Lead Ads) are tagged to it automatically and go through the usual CRM rotation. Revenue counts only payments verified in the CRM.</p>
      {q.isPending ? <Loading /> : q.error ? <ErrorNote error={q.error} /> : !rows.length ? <Empty>No campaigns yet.</Empty> :
        <Table head={['Campaign', 'Dates', 'Budget / spend', 'Leads', 'Revenue', 'ROI', 'Status', '']} exportName="marketing-campaigns">{rows.map(c => { const x = campaignMetrics({ spend: Number(c.spend), budget: Number(c.budget), target_leads: c.target_leads }, c.report); return <tr key={c.id}>
          <Td><span className="block font-mono text-xs text-muted-foreground">{c.code}</span><b>{c.name}</b><span className="block text-xs text-muted-foreground">{platformLabel(c.platform)} · {sourceLabels[c.lead_source] ?? c.lead_source}{c.match_text ? ` · "${c.match_text}"` : ''}</span></Td>
          <Td className="text-xs">{shortDate(c.start_date)} – {shortDate(c.end_date)}</Td>
          <Td className="text-xs">{money(c.spend)} / {money(c.budget)}{x.budgetUsedPct != null && <span className="block text-muted-foreground">{x.budgetUsedPct}% used</span>}</Td>
          <Td className="text-xs">{c.report.leads}{c.target_leads ? ` / ${c.target_leads}` : ''}{x.costPerLead != null && <span className="block text-muted-foreground">{money(x.costPerLead)} each</span>}</Td>
          <Td className="text-xs">{money(c.report.revenue)}<span className="block text-muted-foreground">{c.report.won} won{x.conversionPct != null ? ` · ${x.conversionPct}%` : ''}</span></Td>
          <Td className="font-semibold">{x.roas != null ? `${x.roas}×` : '—'}</Td>
          <Td><Pill tone={statusTone[c.status as keyof typeof statusTone] ?? 'muted'}>{c.status}</Pill></Td>
          <Td>{access.manager && <Button size="icon" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => setEdit(c)}><Pencil className="size-4" /></Button>}</Td></tr>; })}</Table>}
    </Panel>
    {edit && <CampaignForm c={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
  </div>;
}

function CampaignForm({ c, onClose }: { c: Campaign | null; onClose: () => void }) {
  const qc = useQueryClient(); const [err, setErr] = useState<unknown>(null);
  const [v, setV] = useState({ name: c?.name ?? '', platform: c?.platform ?? 'facebook', objective: c?.objective ?? 'leads', budget: String(c?.budget ?? ''), spend: String(c?.spend ?? '0'), target_leads: String(c?.target_leads ?? ''), start_date: c?.start_date ?? '', end_date: c?.end_date ?? '', status: c?.status ?? 'planned', lead_source: c?.lead_source ?? 'meta_ads', match_text: c?.match_text ?? '', notes: c?.notes ?? '' });
  const save = async (e: React.FormEvent) => { e.preventDefault(); setErr(null);
    const row = { ...v, budget: Number(v.budget || 0), spend: Number(v.spend || 0), target_leads: Number(v.target_leads || 0), start_date: v.start_date || null, end_date: v.end_date || null };
    const { error } = c ? await supabase.from('mkt_campaigns').update(row).eq('id', c.id) : await supabase.from('mkt_campaigns').insert(row);
    if (error) setErr(error); else { toast.success('Campaign saved.'); void qc.invalidateQueries({ queryKey: ['mkt'] }); onClose(); } };
  const del = async () => { if (!c || !window.confirm('Delete this campaign? Its leads stay in the CRM.')) return; const { error } = await supabase.from('mkt_campaigns').delete().eq('id', c.id); if (error) setErr(error); else { void qc.invalidateQueries({ queryKey: ['mkt'] }); onClose(); } };
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-h-[92vh] max-w-xl overflow-y-auto"><DialogHeader><DialogTitle>{c ? `Edit ${c.code}` : 'New campaign'}</DialogTitle></DialogHeader>
    <form className="grid gap-3" onSubmit={e => void save(e)}>
      <Field label="Campaign name"><input required className={inputCls} value={v.name} onChange={e => setV({ ...v, name: e.target.value })} /></Field>
      <div className="grid gap-3 sm:grid-cols-3"><Field label="Platform"><select className={inputCls} value={v.platform} onChange={e => setV({ ...v, platform: e.target.value })}>{platforms.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}<option value="google_ads">Google Ads</option></select></Field>
        <Field label="Goal"><select className={inputCls} value={v.objective} onChange={e => setV({ ...v, objective: e.target.value })}><option value="leads">Leads</option><option value="awareness">Awareness</option><option value="traffic">Website visits</option><option value="engagement">Engagement</option></select></Field>
        <Field label="Status"><select className={inputCls} value={v.status} onChange={e => setV({ ...v, status: e.target.value })}><option value="planned">Planned</option><option value="active">Active</option><option value="paused">Paused</option><option value="ended">Ended</option></select></Field></div>
      <div className="grid gap-3 sm:grid-cols-3"><Field label="Budget (₹)"><input type="number" min={0} className={inputCls} value={v.budget} onChange={e => setV({ ...v, budget: e.target.value })} /></Field><Field label="Spent so far (₹)"><input type="number" min={0} className={inputCls} value={v.spend} onChange={e => setV({ ...v, spend: e.target.value })} /></Field><Field label="Target leads"><input type="number" min={0} className={inputCls} value={v.target_leads} onChange={e => setV({ ...v, target_leads: e.target.value })} /></Field></div>
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Start"><input type="date" className={inputCls} value={v.start_date} onChange={e => setV({ ...v, start_date: e.target.value })} /></Field><Field label="End"><input type="date" className={inputCls} value={v.end_date} onChange={e => setV({ ...v, end_date: e.target.value })} /></Field></div>
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Leads come from"><select className={inputCls} value={v.lead_source} onChange={e => setV({ ...v, lead_source: e.target.value })}>{Object.entries(sourceLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Ad campaign name contains" hint="Optional: match the Meta campaign name"><input className={inputCls} value={v.match_text} onChange={e => setV({ ...v, match_text: e.target.value })} /></Field></div>
      <Field label="Notes"><textarea className={areaCls} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} /></Field>
      <ErrorNote error={err} /><div className="flex justify-between gap-2">{c ? <Button type="button" variant="ghost" onClick={() => void del()}>Delete</Button> : <span />}<div className="flex gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button>Save</Button></div></div>
    </form></DialogContent></Dialog>;
}
