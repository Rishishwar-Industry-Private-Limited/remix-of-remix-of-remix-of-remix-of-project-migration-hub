import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { supabase } from '@/integrations/supabase/client';
import { assessLeadClaim, listClaimableLeads, openClaimProof } from '@/lib/crm/lead-claims.functions';
import { filterClaimableLeads, type ClaimAssessment } from '@/lib/crm/lead-claims';
import { Button } from '../ui/button';
import { Empty, ErrorNote, Panel, Pill, Table, Td, inputCls } from '../work/common';

import { CLAIM_WINDOW_DAYS, claimDaysLeft } from '@/lib/crm/form-routing';
const fmt = (s: string) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Unassigned leads that sales staff can claim with proof; Admin/Support verify. */
export function LeadClaimsPanel({ userId, name }: { userId: string; name: (id: string | null) => string }) {
  const qc = useQueryClient();
  const listLeads = useServerFn(listClaimableLeads);
  const leads = useQuery({ queryKey: ['claim-leads', userId], queryFn: () => listLeads() });
  const [search, setSearch] = useState('');
  const visibleLeads = filterClaimableLeads(leads.data ?? [], search);
  const claims = useQuery({ queryKey: ['claims'], queryFn: async () => { const { data, error } = await supabase.from('crm_lead_claims').select('*').order('created_at', { ascending: false }).limit(300); if (error) throw error; return data ?? []; } });
  const verifier = useQuery({ queryKey: ['claim-verifier'], queryFn: async () => { const { data } = await supabase.rpc('lead_claim_verifier'); return !!data; } });
  const [open, setOpen] = useState<string | null>(null); const [note, setNote] = useState(''); const [file, setFile] = useState<File | null>(null); const [msg, setMsg] = useState('');
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['claims'] }); void qc.invalidateQueries({ queryKey: ['claim-leads'] }); void qc.invalidateQueries({ queryKey: ['crm'] }); };
  const claim = useMutation({ mutationFn: async (lead: string) => {
    let path = '';
    if (file) { path = `claims/${userId}/${Date.now()}-${file.name.replace(/[^\w.-]/g, '_')}`; const up = await supabase.storage.from('crm-docs').upload(path, file); if (up.error) throw up.error; window.__lovableEvents?.track?.('project.lead_claim_proof_uploaded', { file_type: file.type.startsWith('image/') ? 'image' : 'pdf' }); }
    const { data, error } = await supabase.rpc('crm_claim_lead', { _lead: lead, _note: note, _proof: path }); if (error) throw error; return data;
  }, onSuccess: (t) => { window.__lovableEvents?.track?.('project.lead_claim_submitted', { has_file: !!file }); setMsg(`Claim sent. Ticket ${t}.`); setOpen(null); setNote(''); setFile(null); refresh(); } });
  const decide = useMutation({ mutationFn: async (a: { id: string; ok: boolean }) => { const n = a.ok ? '' : (prompt('Reason (optional)') ?? ''); const { error } = await supabase.rpc('crm_decide_claim', { _claim: a.id, _approve: a.ok, _note: n }); if (error) throw error; return a.ok; }, onSuccess: (approved) => { window.__lovableEvents?.track?.(approved ? 'project.lead_claim_verified' : 'project.lead_claim_rejected', {}); if (approved) window.__lovableEvents?.track?.('project.lead_claim_assigned', {}); refresh(); } });
  const openProof = useServerFn(openClaimProof); const assess = useServerFn(assessLeadClaim);
  const [ai, setAi] = useState<Record<string, ClaimAssessment | string>>({}); const [aiBusy, setAiBusy] = useState('');
  const viewProof = async (id: string) => { try { const r = await openProof({ data: { claimId: id } }); window.open(r.url, '_blank'); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not open file'); } };
  const runAi = async (id: string) => { setAiBusy(id); try { const r = await assess({ data: { claimId: id } }); setAi(x => ({ ...x, [id]: r.result ?? r.error ?? 'No answer' })); } catch (e) { setAi(x => ({ ...x, [id]: e instanceof Error ? e.message : 'Failed' })); } setAiBusy(''); };
  const title = (id: string) => leads.data?.find(l => l.id === id)?.name ?? 'Lead';
  const mine = (claims.data ?? []).filter(c => c.claimant_id === userId);
  const pending = (claims.data ?? []).filter(c => c.status === 'pending');
  return <div className="min-w-0 max-w-full space-y-6">
    {verifier.data && <Panel title={`Claims to verify (${pending.length})`}>
      <ErrorNote error={decide.error} />
      {pending.length ? <Table head={['Ticket', 'Lead', 'Claimed by', 'Proof', 'When', '']}>{pending.map(c => <tr key={c.id}><Td>{c.ticket_no}</Td><Td>{title(c.lead_id)}</Td><Td>{name(c.claimant_id)}</Td><Td>{c.proof_note}{c.proof_path && <button className="ml-2 underline" onClick={() => void viewProof(c.id)}>File</button>}</Td><Td>{fmt(c.created_at)}</Td><Td><div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" disabled={aiBusy === c.id} onClick={() => void runAi(c.id)}>{aiBusy === c.id ? 'Checking…' : 'AI advice'}</Button><Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.id, ok: true })}>Verify</Button><Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.id, ok: false })}>Reject</Button></div></Td></tr>)}</Table> : <Empty>No claims waiting.</Empty>}
      {pending.filter(c => ai[c.id]).map(c => { const a = ai[c.id]!; return <div key={c.id} className="mt-3 rounded-md border border-border p-3 text-sm"><p className="font-semibold">AI advice for {c.ticket_no} (check the proof yourself before deciding)</p>{typeof a === 'string' ? <p>{a}</p> : <><p className="mt-1"><Pill tone={a.recommendation === 'approve' ? 'success' : a.recommendation === 'reject' ? 'danger' : 'warning'}>{a.recommendation === 'approve' ? 'Suggest verify' : a.recommendation === 'reject' ? 'Suggest reject' : 'Ask for more proof'}</Pill> <span className="text-muted-foreground">confidence {a.confidence}</span></p><p className="mt-1">{a.summary}</p>{a.strengths.length > 0 && <p className="mt-1"><b>Strong points:</b> {a.strengths.join('; ')}</p>}{a.concerns.length > 0 && <p className="mt-1"><b>Concerns:</b> {a.concerns.join('; ')}</p>}{a.checkBeforeDeciding.length > 0 && <p className="mt-1"><b>Check:</b> {a.checkBeforeDeciding.join('; ')}</p>}</>}</div>; })}
    </Panel>}
    <Panel title="Unassigned leads — claim with proof">
      {msg && <p role="status" className="mb-2 text-sm text-muted-foreground">{msg}</p>}
      <ErrorNote error={leads.error ?? claim.error} />
      <p className="mb-3 text-sm text-muted-foreground">Claim a lead within {CLAIM_WINDOW_DAYS} days of it arriving. After that it goes to Admin as a Website lead and its payments count as Website revenue.</p><label className="mb-3 block text-sm"><span className="mb-1 block font-medium">Search unassigned leads</span><input type="search" className={inputCls} value={search} onChange={e => setSearch(e.target.value)} placeholder="Name, mobile, transaction ID, coordinator or source" /></label>
      {visibleLeads.length ? <Table head={['Lead name', 'Mobile number', 'Transaction ID / UTR', 'Date received', 'Coordinator', 'Source', 'Claim']}>{visibleLeads.map(l => <tr key={l.id}><Td>{l.name}</Td><Td><span className="whitespace-nowrap">{l.mobile || '—'}</span></Td><Td>{l.references.length ? l.references.map(r => <div key={r} className="whitespace-nowrap">{r}</div>) : '—'}</Td><Td><span className="whitespace-nowrap">{fmt(l.created_at)}</span><span className="block whitespace-nowrap text-xs text-muted-foreground">{claimDaysLeft(l.created_at)} day{claimDaysLeft(l.created_at)===1?'':'s'} left to claim</span></Td><Td>{l.coordinator ? <><div>{l.coordinator.name}</div><div className="whitespace-nowrap text-muted-foreground">{l.coordinator.phone || '—'}</div></> : '—'}</Td><Td>{l.source}</Td><Td>{open === l.id ? <div className="flex min-w-64 flex-col gap-2"><textarea className={inputCls} placeholder="Why should this lead be yours? e.g. I called this student on 12 Nov, WhatsApp chat attached" value={note} onChange={e => setNote(e.target.value)} /><input type="file" accept="image/*,.pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} /><div className="flex gap-2"><Button size="sm" disabled={claim.isPending} onClick={() => claim.mutate(l.id)}>Send claim</Button><Button size="sm" variant="outline" onClick={() => setOpen(null)}>Cancel</Button></div></div> : <Button size="sm" variant="outline" onClick={() => { setOpen(l.id); setMsg(''); }}>Claim</Button>}</Td></tr>)}</Table> : <Empty>{leads.isPending ? 'Loading unassigned leads…' : leads.data?.length ? 'No leads match your search.' : 'No unassigned leads right now.'}</Empty>}
    </Panel>
    <Panel title="My claims">
      {mine.length ? <Table head={['Ticket', 'Lead', 'Status', 'Note', 'When']}>{mine.map(c => <tr key={c.id}><Td>{c.ticket_no}</Td><Td>{title(c.lead_id)}</Td><Td><Pill tone={c.status === 'approved' ? 'success' : c.status === 'rejected' ? 'danger' : 'warning'}>{c.status === 'approved' ? 'Verified — lead is yours' : c.status === 'rejected' ? 'Rejected' : 'Waiting for verification'}</Pill></Td><Td>{c.decision_note}</Td><Td>{fmt(c.created_at)}</Td></tr>)}</Table> : <Empty>You have not claimed any lead yet.</Empty>}
    </Panel>
  </div>;
}
