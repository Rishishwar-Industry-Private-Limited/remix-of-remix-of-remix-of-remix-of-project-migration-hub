import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from '@/components/work/common';
import { errMsg } from '@/components/work/common';
import { formatDateRange, OPPORTUNITY_DAYS, OPPORTUNITY_MODES, opportunityDraftProblem, opportunitySchema, parseSkills, type DayKey, type Opportunity, type OpportunityMode } from '@/lib/volunteers/opportunities';

type Draft = { id: string | null; title: string; description: string; skills: string; place: string; mode: OpportunityMode; starts_on: string; ends_on: string; days: DayKey[]; time_slot: string; slots: string };
const blank: Draft = { id: null, title: '', description: '', skills: '', place: '', mode: 'in_person', starts_on: '', ends_on: '', days: [], time_slot: '', slots: '' };
const toDraft = (o: Opportunity): Draft => ({ id: o.id, title: o.title, description: o.description, skills: o.skills.join(', '), place: o.place, mode: o.mode, starts_on: o.starts_on ?? '', ends_on: o.ends_on ?? '', days: o.days.filter((d): d is DayKey => OPPORTUNITY_DAYS.some(([k]) => k === d)), time_slot: o.time_slot, slots: o.slots ? String(o.slots) : '' });

/** Admin → Volunteer opportunities: the list volunteers are matched against. */
export function VolunteerOpportunitiesAdmin() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['admin-volunteer-opportunities'], retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from('volunteer_opportunities').select('id, title, description, skills, place, mode, starts_on, ends_on, days, time_slot, slots, status').order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).flatMap(r => { const p = opportunitySchema.safeParse(r); return p.success ? [p.data] : []; });
    },
  });
  const [d, setD] = useState<Draft>(blank);
  const [saving, setSaving] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-volunteer-opportunities'] });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = opportunityDraftProblem(d); if (problem) { toast.error(problem); return; }
    const row = { title: d.title.trim(), description: d.description.trim(), skills: parseSkills(d.skills), place: d.place.trim(), mode: d.mode, starts_on: d.starts_on || null, ends_on: d.ends_on || null, days: d.days, time_slot: d.time_slot.trim(), slots: d.slots.trim() ? Number(d.slots) : null };
    setSaving(true);
    const { error } = d.id ? await supabase.from('volunteer_opportunities').update(row).eq('id', d.id) : await supabase.from('volunteer_opportunities').insert(row);
    setSaving(false);
    if (error) { toast.error(errMsg(error)); return; }
    toast.success(d.id ? 'Opportunity updated.' : 'Opportunity added.'); setD(blank); void refresh();
  };
  const setStatus = async (o: Opportunity, status: 'open' | 'closed') => {
    const { error } = await supabase.from('volunteer_opportunities').update({ status }).eq('id', o.id);
    if (error) toast.error(errMsg(error)); else { toast.success(status === 'open' ? 'Reopened.' : 'Closed — volunteers no longer see it.'); void refresh(); }
  };
  const remove = async (o: Opportunity) => {
    if (!window.confirm(`Delete "${o.title}"?`)) return;
    const { error } = await supabase.from('volunteer_opportunities').delete().eq('id', o.id);
    if (error) toast.error(errMsg(error)); else { toast.success('Deleted.'); void refresh(); }
  };

  return <div className="space-y-5">
    <Panel title={d.id ? 'Edit opportunity' : 'Add a volunteer opportunity'} actions={d.id ? <Button variant="outline" size="sm" onClick={() => setD(blank)}>Cancel edit</Button> : undefined}>
      <form className="grid gap-4" onSubmit={e => void save(e)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title"><input className={inputCls} value={d.title} maxLength={120} required placeholder="e.g. Scholarship talk at schools" onChange={e => setD({ ...d, title: e.target.value })} /></Field>
          <Field label="Place" hint="City, district or venue. Leave empty for online work."><input className={inputCls} value={d.place} maxLength={160} onChange={e => setD({ ...d, place: e.target.value })} /></Field>
        </div>
        <Field label="What volunteers will do"><textarea className={areaCls} value={d.description} maxLength={1500} onChange={e => setD({ ...d, description: e.target.value })} /></Field>
        <Field label="Skills that help" hint="Separate with commas, e.g. Public speaking, Hindi, Computer basics"><input className={inputCls} value={d.skills} onChange={e => setD({ ...d, skills: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Way of working"><select className={inputCls} value={d.mode} onChange={e => setD({ ...d, mode: e.target.value as OpportunityMode })}>{Object.entries(OPPORTUNITY_MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Start date"><input type="date" className={inputCls} value={d.starts_on} onChange={e => setD({ ...d, starts_on: e.target.value })} /></Field>
          <Field label="End date"><input type="date" className={inputCls} value={d.ends_on} onChange={e => setD({ ...d, ends_on: e.target.value })} /></Field>
          <Field label="Volunteers needed"><input inputMode="numeric" className={inputCls} value={d.slots} onChange={e => setD({ ...d, slots: e.target.value })} /></Field>
        </div>
        <fieldset className="grid gap-2"><legend className="text-sm font-medium">Days (leave all empty if any day works)</legend>
          <div className="flex flex-wrap gap-3">{OPPORTUNITY_DAYS.map(([k, l]) => <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={d.days.includes(k)} onChange={e => setD({ ...d, days: e.target.checked ? [...d.days, k] : d.days.filter(x => x !== k) })} />{l}</label>)}</div>
        </fieldset>
        <Field label="Time"><input className={inputCls} value={d.time_slot} maxLength={80} placeholder="e.g. 10 am – 1 pm" onChange={e => setD({ ...d, time_slot: e.target.value })} /></Field>
        <Button className="justify-self-start" disabled={saving}>{saving ? 'Saving…' : d.id ? 'Save changes' : 'Add opportunity'}</Button>
      </form>
    </Panel>
    <Panel title="All opportunities">
      {q.isPending ? <Loading /> : q.error ? <ErrorNote error={q.error} /> : !q.data.length ? <Empty>No opportunities yet. Add the first one above — volunteers then get AI suggestions from this list.</Empty>
        : <Table head={['Opportunity', 'When', 'Place', 'Status', '']} exportName="volunteer-opportunities">
          {q.data.map(o => <tr key={o.id} className="border-t border-border">
            <Td><p className="font-medium">{o.title}</p><p className="text-xs text-muted-foreground">{OPPORTUNITY_MODES[o.mode]}{o.skills.length ? ` · ${o.skills.join(', ')}` : ''}</p></Td>
            <Td className="text-xs">{formatDateRange(o.starts_on, o.ends_on)}{o.time_slot ? ` · ${o.time_slot}` : ''}</Td>
            <Td className="text-xs">{o.place || '—'}</Td>
            <Td><Pill tone={o.status === 'open' ? 'success' : 'muted'}>{o.status === 'open' ? 'Open' : 'Closed'}</Pill></Td>
            <Td><div className="flex flex-wrap justify-end gap-1.5">
              <Button size="sm" variant="outline" onClick={() => { setD(toDraft(o)); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</Button>
              <Button size="sm" variant="outline" onClick={() => void setStatus(o, o.status === 'open' ? 'closed' : 'open')}>{o.status === 'open' ? 'Close' : 'Reopen'}</Button>
              <Button size="sm" variant="ghost" onClick={() => void remove(o)}>Delete</Button>
            </div></Td>
          </tr>)}
        </Table>}
    </Panel>
  </div>;
}
