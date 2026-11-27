import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Megaphone, Radio, Send, Users } from 'lucide-react';
import { KpiCard } from '@/components/dashboard/shell';
import { Empty, Loading, Panel, Pill } from '@/components/work/common';
import { dateTime, money, todayIST } from '@/lib/requests';
import { approvalMinutesLeft, countdownText, platformLabel, weekDays, type MarketingAccess } from '@/lib/marketing/rules';
import { istDay, useAccounts, useCampaigns, usePeople, usePosts } from './data';

/** Quick numbers, today's publishing ticker and (for managers) the approval alert bar. */
export function MarketingOverview({ access, go }: { access: MarketingAccess; go: (section: string) => void }) {
  const posts = usePosts(); const camps = useCampaigns(); const accounts = useAccounts(); const people = usePeople();
  const today = todayIST(); const week = weekDays(today); const month = today.slice(0, 7);
  const all = posts.data ?? [];
  const pending = all.filter(p => p.status === 'submitted').sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? ''));
  const thisWeek = all.filter(p => p.status === 'approved' && p.scheduled_at && istDay(p.scheduled_at) >= week[0]! && istDay(p.scheduled_at) <= week[6]!);
  const liveToday = all.filter(p => p.status === 'published' && istDay(p.published_at) === today);
  const queueToday = all.filter(p => p.status === 'approved' && istDay(p.scheduled_at) === today);
  const missed = all.filter(p => p.status === 'approved' && p.scheduled_at && new Date(p.scheduled_at).getTime() < Date.now() - 3_600_000);
  const active = (camps.data ?? []).filter(c => c.status === 'active');
  const monthCamps = (camps.data ?? []).filter(c => c.status === 'active' || (c.start_date ?? '').startsWith(month) || (c.end_date ?? '') >= `${month}-01`);
  const spend = monthCamps.reduce((a, c) => a + Number(c.spend), 0); const leads = monthCamps.reduce((a, c) => a + c.report.leads, 0);
  if (posts.isPending) return <Loading />;
  return <div className="grid gap-5">
    {access.manager && pending.length > 0 && <div role="alert" className="dash-card border-l-4 p-4" style={{ borderLeftColor: 'var(--dash-warning)' }}>
      <div className="mb-2 flex items-center justify-between gap-2"><p className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="size-4" style={{ color: 'var(--dash-warning)' }} />{pending.length} post{pending.length > 1 ? 's' : ''} waiting for your approval</p><button type="button" className="text-xs font-semibold underline" onClick={() => go('m-approvals')}>Open approvals</button></div>
      <ul className="grid gap-1 text-sm">{pending.slice(0, 5).map(p => { const left = approvalMinutesLeft(p.submitted_at ?? p.updated_at); return <li key={p.id} className="flex flex-wrap items-center justify-between gap-2"><span>{p.code} · {p.title} <span className="text-xs text-muted-foreground">by {people.data?.get(p.author_id)?.name ?? '—'}</span></span><Pill tone={left < 0 ? 'danger' : left < 240 ? 'warning' : 'success'}><Clock className="mr-1 size-3" />{countdownText(left)}</Pill></li>; })}</ul>
    </div>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <KpiCard label="Brand accounts" value={(accounts.data ?? []).filter(a => a.active).length} icon={Users} onClick={() => go('m-accounts')} />
      <KpiCard label="Scheduled this week" value={thisWeek.length} icon={CalendarClock} onClick={() => go('m-calendar')} />
      <KpiCard label="Pending approvals" value={pending.length} icon={Send} tone={pending.length ? 'warning' : 'default'} onClick={() => go('m-approvals')} />
      <KpiCard label="Active campaigns" value={active.length} icon={Megaphone} onClick={() => go('m-campaigns')} />
      <KpiCard label="Spend vs leads (month)" value={money(spend)} note={`${leads} leads${leads ? ` · ${money(Math.round(spend / leads))} each` : ''}`} icon={Radio} onClick={() => go('m-campaigns')} />
    </div>
    <Panel title="Today's publishing">
      <div className="mb-3 flex flex-wrap gap-2 text-sm"><Pill tone="success"><CheckCircle2 className="mr-1 size-3" />{liveToday.length} live today</Pill><Pill tone="info">{queueToday.length} in today's queue</Pill><Pill tone={missed.length ? 'danger' : 'muted'}>{missed.length} past their time, not published</Pill></div>
      {!queueToday.length && !liveToday.length && !missed.length ? <Empty>Nothing scheduled for today.</Empty> :
        <ul className="grid gap-1 text-sm">{[...missed, ...queueToday.filter(p => !missed.includes(p)), ...liveToday].map(p => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-1.5">
          <span><b>{p.code}</b> {p.title} <span className="text-xs text-muted-foreground">· {p.platforms.map(platformLabel).join(', ')}</span></span>
          <span className="text-xs text-muted-foreground">{p.status === 'published' ? `Published ${dateTime(p.published_at)}` : missed.includes(p) ? <span className="font-semibold text-[var(--dash-danger)]">Was due {dateTime(p.scheduled_at)}</span> : `Due ${dateTime(p.scheduled_at)}`}</span></li>)}</ul>}
    </Panel>
  </div>;
}
