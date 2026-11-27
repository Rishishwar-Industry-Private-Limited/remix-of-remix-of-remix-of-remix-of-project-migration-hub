import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarClock, CheckSquare, FileText, Headphones, HeartHandshake, Phone, UserRoundPlus, Users } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { getCrm } from '@/lib/crm.functions';
import { formOverview, supportOverview, volunteerOverview, type SupportOverviewRow } from '@/lib/crm/overview';
import { sourceLabels } from '@/lib/crm/rules';
import { KpiCard } from '@/components/dashboard/shell';
import { Button } from '@/components/ui/button';
import type { MetricList } from './metric-list';
import { indiaDay } from '@/lib/crm/overview';
import { periodRanges } from '@/lib/crm/revenue-periods';

type Data = Awaited<ReturnType<typeof getCrm>>;
type Ticket = SupportOverviewRow & { ticket_code: string; subject: string; full_name: string | null; phone: string | null };
const ticketList = (title: string, rows: Ticket[]): MetricList => ({ title, head: ['Created', 'Ticket', 'Customer', 'Mobile', 'Subject', 'Status', 'First contact'],
  rows: rows.map(t => ({ key: t.id, text: `${t.ticket_code} ${t.full_name ?? ''} ${t.phone ?? ''} ${t.subject} ${t.status}`, cells: [new Date(t.created_at).toLocaleDateString('en-IN'), t.ticket_code, t.full_name || '—', t.phone || '—', t.subject, t.status.replaceAll('_', ' '), t.first_response_at ? new Date(t.first_response_at).toLocaleString('en-IN') : 'Pending'] })) });
const grid = 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4';

/** Uses the existing Support table's caller-scoped access, never the similarly named CRM ticket table. */
function useOverviewTickets(uid: string) {
  return useQuery({ queryKey: ['crm-overview-support', uid], queryFn: async () => {
    const rows: Ticket[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from('customer_tickets')
        .select('id,enquiry_lead_id,created_at,status,first_response_at,resolved_at,ticket_code,subject,full_name,phone')
        .order('created_at', { ascending: false }).order('id').range(offset, offset + 499);
      if (error) throw new Error('Support records are unavailable for this account.');
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  }, refetchInterval: 60_000 });
}

export function OverviewSupport({ uid, today, onDrill }: { uid: string; today: string; onDrill?: (l: MetricList) => void }) {
  const query = useOverviewTickets(uid);
  const metrics = query.data ? supportOverview(query.data, today) : null;
  const value = (key: keyof NonNullable<typeof metrics>) => metrics ? metrics[key] : query.isPending ? '…' : '—';
  const all = query.data ?? []; const yesterday = periodRanges(today).yesterday[0];
  const active = all.filter(t => !['resolved', 'closed'].includes(t.status));
  const open = (title: string, rows: Ticket[]) => query.data && onDrill?.(ticketList(title, rows));
  return <section aria-label="Support tickets" className="space-y-3">
    <h3 className="text-base font-semibold">Support tickets</h3>
    {query.error && <p role="status" className="text-sm text-muted-foreground">{query.error.message} <Button variant="ghost" size="sm" onClick={() => void query.refetch()}>Retry</Button></p>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <KpiCard label="Today tickets" value={value('today')} icon={UserRoundPlus} onClick={() => open('Today tickets', all.filter(t => indiaDay(t.created_at) === today))}/>
      <KpiCard label="Yesterday tickets" value={value('yesterday')} icon={CalendarClock} onClick={() => open('Yesterday tickets', all.filter(t => indiaDay(t.created_at) === yesterday))}/>
      <KpiCard label="Open tickets" value={value('open')} note="Excludes resolved and closed" icon={Headphones} onClick={() => open('Open tickets', active)}/>
      <KpiCard label="In progress" value={value('inProgress')} icon={Phone} onClick={() => open('In progress tickets', all.filter(t => t.status === 'in_progress'))}/>
      <KpiCard label="Resolved today" value={value('resolvedToday')} icon={CheckSquare} tone="success" onClick={() => open('Resolved today', all.filter(t => ['resolved', 'closed'].includes(t.status) && indiaDay(t.resolved_at) === today))}/>
      <KpiCard label="Contact pending" value={value('contactPending')} note="Open tickets without a recorded first response" icon={CalendarClock} tone="warning" onClick={() => open('Support contact pending', active.filter(t => !t.first_response_at))}/>
    </div>
  </section>;
}

export function OverviewVolunteers({ d, onDrill }: { d: Data; onDrill?: (l: MetricList) => void }) {
  const metrics = d.teamVolunteers === null ? null : volunteerOverview(d.teamVolunteers, d.today);
  const vols = d.teamVolunteers ?? []; const yesterday = periodRanges(d.today).yesterday[0];
  const open = (title: string, rows: typeof vols) => onDrill?.({ title, head: ['Joined', 'Code', 'Name', 'Mobile', 'District', 'Status'], rows: rows.map(v => ({ key: v.id, text: `${v.volunteer_code} ${v.full_name} ${v.mobile} ${v.district}`, cells: [new Date(v.created_at).toLocaleDateString('en-IN'), v.volunteer_code, v.full_name, v.mobile, `${v.district}, ${v.state}`, v.status] })) });
  return <section aria-label="Volunteers" className="space-y-3">
    <h3 className="text-base font-semibold">Volunteers</h3>
    {metrics === null && <p className="text-sm text-muted-foreground">Volunteer records are unavailable for this account.</p>}
    <div className={grid}>
      <KpiCard label="Total volunteers" value={metrics?.total ?? '—'} icon={Users} onClick={() => open('All volunteers', vols)}/>
      <KpiCard label="Active volunteers" value={metrics?.active ?? '—'} icon={HeartHandshake} tone="success" onClick={() => open('Active volunteers', vols.filter(v => v.status === 'active'))}/>
      <KpiCard label="Today new volunteers" value={metrics?.today ?? '—'} icon={UserRoundPlus} onClick={() => open('Today new volunteers', vols.filter(v => indiaDay(v.created_at) === d.today))}/>
      <KpiCard label="Yesterday new volunteers" value={metrics?.yesterday ?? '—'} icon={CalendarClock} onClick={() => open('Yesterday new volunteers', vols.filter(v => indiaDay(v.created_at) === yesterday))}/>
    </div>
  </section>;
}

export function OverviewForms({ d, onOpen, onLeads }: { d: Data; onOpen: () => void; onLeads?: (title: string, leads: Data['leads']) => void }) {
  const query = useOverviewTickets(d.userId);
  const sources = Object.keys(sourceLabels).filter(s => !['manual', 'meta_ads'].includes(s));
  const summaries = formOverview(d.leads, query.data ?? null, d.today, sources);
  const yesterday = periodRanges(d.today).yesterday[0];
  const tickets = query.data ?? [];
  const leadsOf = (source: string) => d.leads.filter(l => l.source === source);
  const contactSet = (source: string, contacted: boolean) => { const ids = new Set(leadsOf(source).map(l => l.id)); return new Set(tickets.filter(t => t.enquiry_lead_id && ids.has(t.enquiry_lead_id) && (contacted ? Boolean(t.first_response_at) : !t.first_response_at && !['resolved', 'closed'].includes(t.status))).map(t => t.enquiry_lead_id)); };
  return <section aria-label="Forms and Support contact" className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">Forms &amp; Support contact</h3><Button variant="ghost" size="sm" onClick={onOpen}>View leads<ArrowRight className="size-4"/></Button></div>
    {summaries.map(s => <section key={s.source} aria-label={sourceLabels[s.source]} className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h4 className="text-sm font-semibold">{sourceLabels[s.source]}</h4><p className="text-xs text-muted-foreground">{s.total} visible submissions · {s.tracked} linked Support tickets</p></div>
      <div className={grid}>
        <KpiCard label="Today submissions" value={s.today} icon={FileText} onClick={() => onLeads?.(`${sourceLabels[s.source]} · today`, leadsOf(s.source).filter(l => indiaDay(l.created_at) === d.today))}/>
        <KpiCard label="Yesterday submissions" value={s.yesterday} icon={CalendarClock} onClick={() => onLeads?.(`${sourceLabels[s.source]} · yesterday`, leadsOf(s.source).filter(l => indiaDay(l.created_at) === yesterday))}/>
        <KpiCard label="Contacted by Support" value={s.contacted ?? (query.isPending ? '…' : '—')} note="Recorded first response" icon={Phone} tone="success" onClick={() => { const c = contactSet(s.source, true); onLeads?.(`${sourceLabels[s.source]} · contacted by Support`, leadsOf(s.source).filter(l => c.has(l.id))); }}/>
        <KpiCard label="Support contact pending" value={s.pending ?? (query.isPending ? '…' : '—')} note="Linked open tickets awaiting first response" icon={Headphones} tone="warning" onClick={() => { const c = contactSet(s.source, true); const p = contactSet(s.source, false); onLeads?.(`${sourceLabels[s.source]} · contact pending`, leadsOf(s.source).filter(l => p.has(l.id) && !c.has(l.id))); }}/>
      </div>
      {s.total > s.tracked && !query.isPending && <p className="text-xs text-muted-foreground">{s.total - s.tracked} submissions have no visible linked Support ticket; contact status is not available.</p>}
    </section>)}
  </section>;
}