import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Send, Sparkles } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Field, areaCls, inputCls, ErrorNote } from '@/components/work/common';
import { recommendSalesOwner } from '@/lib/crm/sales-owner-pick.functions';
import { assignmentMethod, MAX_PROFILE_NOTE, salesCandidatesSchema } from '@/lib/crm/sales-owner-pick';
import type { Ticket } from './data';

type Recipient = { userId: string; department: string; name: string };
type Suggestion = { userId: string; name: string; rationale: string };

export function EnquiryForwarding({ ticket, refresh }: { ticket: Ticket; refresh: () => Promise<void> }) {
  const [department, setDepartment] = useState('sales');
  const [recipient, setRecipient] = useState('');
  const [salesOwner, setSalesOwner] = useState('');
  const [requirement, setRequirement] = useState(ticket.final_requirement);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<unknown>(null); const [notice, setNotice] = useState('');
  const suggest = useServerFn(recommendSalesOwner);
  const recipients = useQuery({ queryKey: ['enquiry-recipients'], queryFn: async () => {
    const { data, error } = await supabase.rpc('support_enquiry_recipients'); if (error) throw error;
    return (Array.isArray(data) ? data : []) as Recipient[];
  } });
  const sales = useQuery({ queryKey: ['support-sales-candidates', ticket.id], enabled: ticket.routed_department === 'support', queryFn: async () => {
    const { data, error } = await supabase.rpc('support_sales_candidates', { _ticket: ticket.id }); if (error) throw error;
    return salesCandidatesSchema.parse(data);
  } });
  const departments = [...new Set((recipients.data ?? []).map(r => r.department))].filter(d => d !== 'sales');
  if (ticket.routed_department !== 'support') return <div className="border-l-2 border-primary pl-4 text-sm"><b>Forwarded to {ticket.routed_department}</b><p className="mt-2 whitespace-pre-wrap">{ticket.final_requirement}</p></div>;
  const owner = sales.data?.currentOwner;
  const candidates = sales.data?.candidates ?? [];

  async function askAi() {
    setSuggesting(true); setError(null); setSuggestion(null);
    try {
      const result = await suggest({ data: { ticketId: ticket.id, enquiry: requirement, notes: Object.fromEntries(Object.entries(notes).filter(([, v]) => v.trim())) } });
      if ('error' in result) setError(new Error(result.error)); else setSuggestion(result);
    } catch (e) { setError(e); } finally { setSuggesting(false); }
  }

  return <form className="grid gap-3 border-y border-border py-5" onSubmit={event => {
    event.preventDefault(); setBusy(true); setError(null);
    void (async () => {
      try {
        const chosen = department === 'sales' ? salesOwner : recipient;
        const { data, error } = await supabase.rpc('support_forward_enquiry', { _ticket: ticket.id, _department: department, _requirement: requirement, ...(chosen ? { _recipient: chosen } : {}) });
        if (error) throw error;
        const result = data as { ownerName?: string; assignment?: string };
        const method = department === 'sales' ? assignmentMethod(result.assignment, salesOwner, suggestion?.userId ?? '') : 'manual';
        window.__lovableEvents?.track?.('project.enquiry_forwarded', { department, method });
        if (department === 'sales') window.__lovableEvents?.track?.('project.enquiry_sales_assigned', { method, ai_suggestion_shown: !!suggestion });
        setNotice(`Forwarded to ${result.ownerName || department}.`); await refresh();
      } catch (e) { setError(e); } finally { setBusy(false); }
    })();
  }}>
    <h3 className="font-semibold">Final requirement & forwarding</h3>
    <Field label="Final customer requirement"><textarea className={areaCls} required minLength={10} maxLength={4000} value={requirement} onChange={e => setRequirement(e.target.value)} /></Field>
    <Field label="Forward to department"><select className={inputCls} value={department} onChange={e => { setDepartment(e.target.value); setRecipient(''); }}><option value="sales">Sales</option>{departments.map(d => <option key={d} value={d}>{d}</option>)}</select></Field>
    {department !== 'sales' && <Field label="Relevant employee"><select className={inputCls} required value={recipient} onChange={e => setRecipient(e.target.value)}><option value="">Select employee</option>{recipients.data?.filter(r => r.department === department).map(r => <option key={r.userId} value={r.userId}>{r.name}</option>)}</select></Field>}
    {department === 'sales' && (owner ? <p className="text-sm">This enquiry came through a referral and stays with <b>{owner.name || 'its salesperson'}</b>.</p> : <section className="grid gap-3 rounded-md border border-border p-3" aria-label="Sales owner">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Sales profiles</h4>
        <Button type="button" variant="outline" size="sm" disabled={suggesting || !candidates.length} onClick={() => void askAi()}><Sparkles className="size-4" />{suggesting ? 'Thinking…' : 'Suggest best owner'}</Button>
      </div>
      {sales.isPending ? <p className="text-sm text-muted-foreground">Loading Sales profiles…</p> : !candidates.length ? <p className="text-sm text-muted-foreground">No active Sales employees yet.</p> : <ul className="grid gap-3">
        {candidates.map(c => <li key={c.userId} className="grid gap-1 text-sm">
          <p><b>{c.name}</b> · {c.role} · {c.openLeads} open · {c.wonLeads} won · {c.rotationCount} enquiries received{c.wonServices.length ? ` · won: ${c.wonServices.join(', ')}` : ''}</p>
          <input className={inputCls} aria-label={`Notes about ${c.name}`} placeholder="Notes for the AI (languages, region, specialty)" maxLength={MAX_PROFILE_NOTE} value={notes[c.userId] ?? ''} onChange={e => setNotes({ ...notes, [c.userId]: e.target.value })} />
        </li>)}
      </ul>}
      {suggestion && <div role="status" className="grid gap-2 border-l-2 border-primary pl-3 text-sm">
        <p><b>Suggested: {suggestion.name}</b></p><p>{suggestion.rationale}</p>
        <Button type="button" size="sm" className="w-fit" variant="secondary" onClick={() => setSalesOwner(suggestion.userId)} disabled={salesOwner === suggestion.userId}>{salesOwner === suggestion.userId ? 'Selected' : 'Use this person'}</Button>
      </div>}
      <Field label="Sales owner"><select className={inputCls} value={salesOwner} onChange={e => setSalesOwner(e.target.value)}><option value="">Automatic equal sharing</option>{candidates.map(c => <option key={c.userId} value={c.userId}>{c.name} ({c.role})</option>)}</select></Field>
    </section>)}
    <ErrorNote error={error ?? recipients.error ?? sales.error} />{notice && <p role="status" className="text-sm text-primary">{notice}</p>}
    <Button type="submit" className="w-fit" disabled={busy}><Send className="size-4" />{busy ? 'Forwarding…' : 'Forward enquiry'}</Button>
  </form>;
}
