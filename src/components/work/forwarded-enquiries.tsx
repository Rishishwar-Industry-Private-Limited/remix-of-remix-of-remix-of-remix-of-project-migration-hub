import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Panel, ErrorNote, Loading, Empty, Field, areaCls } from './common';

export function ForwardedEnquiries({ uid }: { uid: string }) {
  const [notes, setNotes] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(''); const [error, setError] = useState<unknown>(null);
  const query = useQuery({ queryKey: ['forwarded-enquiries', uid], queryFn: async () => {
    const { data, error } = await supabase.from('customer_tickets').select('*').eq('forwarded_to', uid).order('forwarded_at', { ascending: false });
    if (error) throw error; return data;
  } });
  return <Panel title="Customer enquiries"><ErrorNote error={error ?? query.error} />{query.isPending ? <Loading /> : !query.data?.length ? <Empty>No customer enquiries assigned to you.</Empty> : <div className="divide-y divide-border">{query.data.map(t => <section className="grid gap-3 py-5" key={t.id}>
    <h3 className="font-semibold">{t.ticket_code} · {t.subject}</h3><p className="text-sm">{t.full_name} · {t.email} · {t.phone}</p><p className="whitespace-pre-wrap text-sm">{t.final_requirement}</p>
    {t.status === 'resolved' || t.status === 'closed' ? <p className="text-sm text-muted-foreground">{t.status}: {t.resolution}</p> : <form className="grid gap-3" onSubmit={e => {
      e.preventDefault(); setBusy(t.id); setError(null);
      void (async () => { try { const { error } = await supabase.rpc('complete_forwarded_enquiry', { _ticket: t.id, _note: notes[t.id] ?? '' }); if (error) throw error; window.__lovableEvents?.track?.('project.enquiry_resolved', { department: t.routed_department }); await query.refetch(); } catch (e) { setError(e); } finally { setBusy(''); } })();
    }}><Field label="Outcome note"><textarea className={areaCls} required minLength={5} maxLength={4000} value={notes[t.id] ?? ''} onChange={e => setNotes({ ...notes, [t.id]: e.target.value })} /></Field><Button type="submit" className="w-fit" disabled={!!busy}>Mark resolved</Button></form>}
  </section>)}</div>}</Panel>;
}