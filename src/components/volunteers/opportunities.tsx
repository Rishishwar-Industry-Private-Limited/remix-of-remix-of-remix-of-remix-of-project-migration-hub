import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CalendarDays, Clock, Loader2, MapPin, Sparkles, Users } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill } from '@/components/work/common';
import { recommendVolunteerOpportunities, type OpportunityMatch } from '@/lib/volunteers/opportunities.functions';
import { formatDateRange, isOpenOn, OPPORTUNITY_DAYS, OPPORTUNITY_MODES, opportunitySchema, type DayKey, type Opportunity, type OpportunityMode } from '@/lib/volunteers/opportunities';

const dayLabel = (k: string) => OPPORTUNITY_DAYS.find(([d]) => d === k)?.[1] ?? k;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

const demoOpportunities: Opportunity[] = [
  { id: '00000000-0000-4000-8000-000000000001', title: 'Scholarship awareness talk in schools', description: 'Explain the RILOYD scholarship to class 10–12 students and help them start the form.', skills: ['Public speaking', 'Hindi'], place: 'Gwalior', mode: 'in_person', starts_on: null, ends_on: null, days: ['sat'], time_slot: '10 am – 1 pm', slots: 6, status: 'open' },
  { id: '00000000-0000-4000-8000-000000000002', title: 'Online form help desk', description: 'Help applicants on video call to fill the registration correctly.', skills: ['Computer basics', 'Patience'], place: '', mode: 'online', starts_on: null, ends_on: null, days: [], time_slot: 'Evenings', slots: null, status: 'open' },
];

/** Volunteer page: describe skills and free time, get AI-matched opportunities from the ones Admin added. */
export function VolunteerOpportunities({ demo, volunteerId }: { demo: boolean; volunteerId: string }) {
  const list = useQuery({
    queryKey: ['volunteer-opportunities', demo ? 'demo' : 'live'],
    queryFn: async () => {
      if (demo) return demoOpportunities;
      const { data, error } = await supabase.from('volunteer_opportunities').select('id, title, description, skills, place, mode, starts_on, ends_on, days, time_slot, slots, status').eq('status', 'open').order('starts_on', { ascending: true, nullsFirst: false });
      if (error) throw error;
      return (data ?? []).flatMap(r => { const p = opportunitySchema.safeParse(r); return p.success ? [p.data] : []; }).filter(o => isOpenOn(o, today()));
    },
    retry: false,
  });
  const availability = useQuery({ queryKey: ['vol-availability', volunteerId], enabled: !demo, queryFn: async () => (await supabase.from('volunteer_availability').select('days, hours').eq('volunteer_id', volunteerId).maybeSingle()).data });
  const [skills, setSkills] = useState('');
  const [days, setDays] = useState<DayKey[]>([]);
  const [hours, setHours] = useState('');
  const [mode, setMode] = useState<OpportunityMode>('either');
  useEffect(() => {
    const a = availability.data; if (!a) return;
    setDays(a.days.filter((d): d is DayKey => OPPORTUNITY_DAYS.some(([k]) => k === d)));
    setHours(a.hours);
  }, [availability.data]);
  const recommend = useServerFn(recommendVolunteerOpportunities);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<OpportunityMatch | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setResult(null);
    if (skills.trim().length < 10) { setError('Describe your skills in at least 10 characters.'); return; }
    if (demo) { setError('Demo preview: AI suggestions are made only for real volunteer accounts.'); return; }
    setBusy(true);
    try {
      const r = await recommend({ data: { skills, days, hours, mode } });
      if ('error' in r) setError(r.error); else setResult(r);
    } catch (err) { setError(err instanceof Error ? err.message : 'The AI helper could not suggest opportunities.'); }
    finally { setBusy(false); }
  };

  return <div className="space-y-5">
    <Panel title={<span className="flex items-center gap-2"><Sparkles size={16} className="text-primary" />Find opportunities for me</span>}>
      <form className="grid gap-4" onSubmit={e => void submit(e)}>
        <Field label="My skills and interests" hint="In your own words, e.g. “I speak Hindi and English, good at explaining to students, can use a computer”. Do not write your phone, bank or Aadhaar details.">
          <textarea className={areaCls} value={skills} maxLength={1500} onChange={e => setSkills(e.target.value)} placeholder="What are you good at? What would you like to do?" />
        </Field>
        <fieldset className="grid gap-2"><legend className="text-sm font-medium">Days I am free</legend>
          <div className="flex flex-wrap gap-3">{OPPORTUNITY_DAYS.map(([k, l]) => <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={days.includes(k)} onChange={e => setDays(e.target.checked ? [...days, k] : days.filter(d => d !== k))} />{l}</label>)}</div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Hours I am free"><input className={inputCls} value={hours} maxLength={80} placeholder="e.g. 4 pm – 8 pm" onChange={e => setHours(e.target.value)} /></Field>
          <Field label="I prefer"><select className={inputCls} value={mode} onChange={e => setMode(e.target.value as OpportunityMode)}>{Object.entries(OPPORTUNITY_MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        </div>
        {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
        <Button className="justify-self-start" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />}{busy ? 'Finding matches…' : 'Suggest opportunities'}</Button>
      </form>
    </Panel>

    {result && <Panel title="Suggested for you">
      <p className="text-sm text-muted-foreground">{result.summary}</p>
      {result.picks.length === 0 ? <Empty>No good match right now. Try adding more skills or free days.</Empty>
        : <ol className="mt-4 grid gap-3">{result.picks.map((p, i) => <li key={p.opportunity.id}><OpportunityCard o={p.opportunity} rank={i + 1} reason={p.reason} fitDays={p.sharedDays} /></li>)}</ol>}
      <p className="mt-3 text-xs text-muted-foreground">Suggestions are made by AI from the opportunities RILOYD has listed. Talk to your coordinator to join one.</p>
    </Panel>}

    <Panel title="All open opportunities">
      {list.isPending ? <Loading /> : list.error ? <ErrorNote error={list.error} />
        : !list.data.length ? <Empty>No open opportunities yet. Administrator adds them — check again soon.</Empty>
        : <ul className="grid gap-3 lg:grid-cols-2">{list.data.map(o => <li key={o.id}><OpportunityCard o={o} /></li>)}</ul>}
    </Panel>
  </div>;
}

function OpportunityCard({ o, rank, reason, fitDays }: { o: Opportunity; rank?: number; reason?: string; fitDays?: string[] }) {
  return <article className="h-full rounded-lg border border-border bg-background p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <h3 className="font-semibold">{rank ? <span className="mr-1.5 text-primary">#{rank}</span> : null}{o.title}</h3>
      <Pill tone="info">{OPPORTUNITY_MODES[o.mode]}</Pill>
    </div>
    {reason && <p className="mt-2 rounded-md bg-muted px-3 py-2 text-sm"><span className="font-medium">Why it fits: </span>{reason}</p>}
    {o.description && <p className="mt-2 text-sm text-muted-foreground">{o.description}</p>}
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <li className="flex items-center gap-1"><CalendarDays size={13} />{formatDateRange(o.starts_on, o.ends_on)}{o.days.length ? ` · ${o.days.map(dayLabel).join(', ')}` : ''}</li>
      {o.time_slot && <li className="flex items-center gap-1"><Clock size={13} />{o.time_slot}</li>}
      {o.place && <li className="flex items-center gap-1"><MapPin size={13} />{o.place}</li>}
      {o.slots && <li className="flex items-center gap-1"><Users size={13} />{o.slots} needed</li>}
    </ul>
    {fitDays && fitDays.length > 0 && <p className="mt-2 text-xs">You are free on: {fitDays.map(dayLabel).join(', ')}</p>}
    {o.skills.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{o.skills.map(s => <Pill key={s}>{s}</Pill>)}</div>}
  </article>;
}
