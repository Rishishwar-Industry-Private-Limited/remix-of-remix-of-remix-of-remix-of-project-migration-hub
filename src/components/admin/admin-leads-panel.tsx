import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { assignCrmLead, deleteCrmLead } from '@/lib/crm.functions';
import { sourceLabels, stageLabels, stages } from '@/lib/crm/rules';
import { Button } from '@/components/ui/button';
import { Empty, ErrorNote, Loading, Panel, Pill, Table, Td, inputCls } from '@/components/work/common';

const money = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

/** Admin → CRM control: give unassigned leads to any employee and delete any lead (delete is logged on the server). */
export function AdminLeadsPanel() {
  const qc = useQueryClient();
  const assign = useServerFn(assignCrmLead), remove = useServerFn(deleteCrmLead);
  const [show, setShow] = useState<'unassigned' | 'all'>('unassigned'); const [q, setQ] = useState(''); const [msg, setMsg] = useState('');
  const data = useQuery({
    queryKey: ['admin-leads'],
    queryFn: async () => {
      const [leads, members, profiles] = await Promise.all([
        supabase.from('crm_leads').select('id,title,stage,amount,source,owner_id,created_at,referral_code,customer:crm_customers(full_name,phone,customer_code,acknowledgement)').order('created_at', { ascending: false }).limit(1000),
        supabase.from('crm_memberships').select('user_id,role,active').eq('active', true),
        supabase.from('crm_employee_profiles').select('user_id,full_name,employee_code'),
      ]);
      if (leads.error) throw new Error('Leads could not be loaded.');
      return { leads: leads.data ?? [], members: members.data ?? [], profiles: profiles.data ?? [] };
    },
  });
  const act = useMutation({
    mutationFn: async (fn: () => Promise<string>) => fn(),
    onSuccess: (text) => { setMsg(text); void qc.invalidateQueries({ queryKey: ['admin-leads'] }); void qc.invalidateQueries({ queryKey: ['crm'] }); },
    onError: () => setMsg(''),
  });
  const d = data.data;
  const nameOf = (id: string | null) => !id ? 'Unassigned' : d?.profiles.find(p => p.user_id === id)?.full_name || 'Employee';
  const people = useMemo(() => (d?.members ?? []).map(m => ({ id: m.user_id, role: m.role, name: d?.profiles.find(p => p.user_id === m.user_id)?.full_name || 'Employee' })).sort((a, b) => a.name.localeCompare(b.name)), [d]);
  const unassigned = d?.leads.filter(l => !l.owner_id).length ?? 0;
  const rows = (d?.leads ?? []).filter(l => (show === 'all' || !l.owner_id) && (!q.trim() || `${l.customer?.full_name ?? ''} ${l.customer?.phone ?? ''} ${l.customer?.customer_code ?? ''} ${l.customer?.acknowledgement ?? ''} ${l.title}`.toLowerCase().includes(q.trim().toLowerCase())));

  return <Panel title={<span className="flex flex-wrap items-center gap-2">Leads — assign &amp; delete {unassigned > 0 && <Pill tone="warning">{unassigned} unassigned</Pill>}</span>}>
    <p className="mb-3 text-sm text-muted-foreground">Give an unassigned lead to any employee, or delete a lead. Every delete is saved in the audit log; payments linked to the lead are kept.</p>
    <div className="mb-3 flex flex-wrap gap-2">
      <select aria-label="Which leads" className={`${inputCls} w-auto`} value={show} onChange={e => setShow(e.target.value as 'unassigned' | 'all')}><option value="unassigned">Unassigned leads</option><option value="all">All leads</option></select>
      <input aria-label="Search leads" className={`${inputCls} min-w-48 flex-1`} value={q} onChange={e => setQ(e.target.value)} placeholder="Search applicant name, phone or code…" />
    </div>
    {msg && <p role="status" className="mb-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">{msg}</p>}
    <ErrorNote error={act.error ?? data.error} />
    {data.isPending ? <Loading /> : !rows.length ? <Empty>{show === 'unassigned' ? 'No unassigned leads. Every lead has an employee.' : 'No leads found.'}</Empty> :
      <Table head={['Applicant', 'Lead', 'Received', 'Stage', 'Assigned to', '']} exportName="riloyd-leads">{rows.map(l => <tr key={l.id} className="border-b border-border">
        <Td><b>{l.customer?.full_name || 'Applicant'}</b><span className="block text-xs text-muted-foreground">{l.customer?.phone}{l.customer?.acknowledgement || l.customer?.customer_code ? ` · ${l.customer?.acknowledgement || l.customer?.customer_code}` : ''}</span></Td>
        <Td>{l.title}<span className="block text-xs text-muted-foreground">{sourceLabels[l.source] ?? l.source}{l.referral_code ? ` · code ${l.referral_code}` : ''} · {money(l.amount)}</span></Td>
        <Td className="text-xs">{new Date(l.created_at).toLocaleString('en-IN')}</Td>
        <Td>{stageLabels[l.stage as (typeof stages)[number]] ?? l.stage}</Td>
        <Td><select aria-label={`Assign ${l.customer?.full_name ?? l.title}`} className={`${inputCls} min-w-44`} value={l.owner_id ?? ''} disabled={act.isPending}
          onChange={e => { const to = e.target.value || null; act.mutate(async () => { await assign({ data: { leadId: l.id, ownerId: to } }); return `${l.customer?.full_name || 'Lead'} → ${nameOf(to)}`; }); }}>
          <option value="">Unassigned</option>{people.map(p => <option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}</select></Td>
        <Td><Button size="sm" variant="outline" className="text-destructive" disabled={act.isPending} aria-label={`Delete lead ${l.customer?.full_name ?? l.title}`}
          onClick={() => { if (!window.confirm(`Delete the lead for ${l.customer?.full_name || l.title}? This cannot be undone.`)) return; const reason = window.prompt('Reason (optional, saved in the log)') ?? ''; act.mutate(async () => { await remove({ data: { leadId: l.id, reason } }); return 'Lead deleted.'; }); }}><Trash2 className="size-3.5" />Delete</Button></Td>
      </tr>)}</Table>}
  </Panel>;
}
