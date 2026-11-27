// Revenue-linked attendance, the "Remove your zero" nudge and the daily-wage view for BDE/BDM.
// Rules mirror database/update-2026-11-17-sales-pay-volunteer-rewards.sql and the tested lib/crm/sales-pay.ts.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AlarmClock, BadgeCheck, CalendarClock, IndianRupee, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Button } from '../ui/button';
import { KpiCard } from '../dashboard/shell';
import { savePaySettings, type getCrm } from '@/lib/crm.functions';
import { dayStatus, monthAttendance, readSalaryRules, salaryForMonth, thresholdsFrom } from '@/lib/crm/salary-target';
import { SalaryRulesAdmin, statusLabel } from './salary-target';
import {
  PAY_DAYS, clockLabel, dailyWagePay, istClock, monthDays, presentDays, readPaySettings, recordedOn, zeroMessage, zeroNudge, zeroRoast,
} from '@/lib/crm/sales-pay';

type Data = Awaited<ReturnType<typeof getCrm>>;
const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
const input = 'mt-1 h-10 w-full rounded-md border border-border bg-background px-3 text-sm';
/** Attendance statuses that mean the person was not expected to collect. */
const OFF = ['leave', 'holiday'];

/**
 * The "Remove your zero" alert: a red banner plus a pop-up every `nudge_every_minutes` from work start
 * until the cut-off, while nothing has been recorded today. It stops the moment a revenue is recorded.
 */
export function ZeroNudge({ d, ids, onGo }: { d: Data; ids: string[]; onGo: (view: 'collections') => void }) {
  const s = readPaySettings(d.paySettings);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  const clock = istClock(now);
  const recorded = recordedOn(d.collections, ids, clock.day);
  const onLeave = d.attendance.some(a => a.day === clock.day && ids.includes(a.user_id) && OFF.includes(a.status));
  const n = zeroNudge(now, recorded, s, onLeave);
  const firedAt = useRef(-1);
  const nudges = useRef(0);
  useEffect(() => {
    if (!n.active) { firedAt.current = -1; return; }
    if (firedAt.current < 0 || clock.minutes - firedAt.current >= n.everyMinutes) {
      firedAt.current = clock.minutes;
      toast.warning(zeroRoast(n.minutesLeft, nudges.current++), { description: `${zeroMessage(s)} ${n.minutesLeft} minute${n.minutesLeft === 1 ? '' : 's'} left.`, duration: 20_000, position: 'top-center' });
    }
  }, [n.active, n.minutesLeft, n.everyMinutes, clock.minutes, s]);
  if (!s.collection_attendance) return null;
  if (!n.active) {
    if (recorded <= 0) return null;
    return <p className="mb-4 flex items-center gap-2 rounded-md border border-[var(--dash-success)] bg-[color-mix(in_oklab,var(--dash-success)_12%,transparent)] p-3 text-sm">
      <BadgeCheck className="size-4 shrink-0 text-[var(--dash-success)]" />Today's revenue is recorded — the "remove your zero" reminder has stopped. Attendance turns present once Accounts verifies it.
    </p>;
  }
  return <div className="zero-alert mb-4 p-4" role="alert" aria-live="assertive">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-bold sm:text-base">{zeroMessage(s)}</p>
          <p className="mt-1 text-xs opacity-90">{clockLabel(s.work_start)}–{clockLabel(s.zero_cutoff)} · reminder every {n.everyMinutes} min · {n.minutesLeft} min left · nothing recorded today</p>
        </div>
      </div>
      <Button size="sm" onClick={() => onGo('collections')}>Record a revenue</Button>
    </div>
  </div>;
}

/** Daily wage, paid days from verified revenue, the month's day-by-day strip and (admin) the pay rules. */
export function DailyWagePanel({ d, name, ids }: { d: Data; name: (id: string | null) => string; ids: string[] }) {
  const s = readPaySettings(d.paySettings);
  const qc = useQueryClient();
  const save = useServerFn(savePaySettings);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const m = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['crm'] }); setErr(''); setMsg('Pay settings saved.'); }, onError: e => { setMsg(''); setErr(e.message); } });
  const month = d.today.slice(0, 7);
  const rules = readSalaryRules(d.salaryRules);
  const daily = Number(d.dailyWage ?? 0);
  const me = d.targetRows.find(r => r.user_id === d.userId);
  // Salary on record → sales rule (full / half / absent from verified revenue); otherwise the old minimum-collection rule.
  const th = thresholdsFrom(daily, me?.company_target ?? 0, rules);
  const salaryRule = daily > 0 && ids.includes(d.userId);
  const days = presentDays(d.collections, ids, month, s.min_daily_collection);
  const strip = monthDays(month, d.today);
  // The database decides each day (seniors are judged on their whole team); the browser maths is only a fallback.
  const serverDay = (uid: string, day: string) => d.teamAttendance.find(a => a.user_id === uid && a.day === day)?.status as ('present' | 'half_day' | 'absent' | undefined);
  const ruleStatus = (day: string) => serverDay(d.userId, day) ?? dayStatus(d.collections.filter(c => ids.includes(c.owner_id) && c.collected_on === day && c.status === 'verified').reduce((n, c) => n + Number(c.amount), 0), th);
  const att = monthAttendance(strip.map(ruleStatus), rules);
  const salary = salaryForMonth(daily * rules.working_days, att.earned, rules);
  const pay = salaryRule ? { paidDays: att.earned, lopDays: salary.lopDays, wage: salary.pay } : dailyWagePay({ dailyWage: daily }, days.length);
  const statusOf = (day: string) => {
    if (salaryRule) { const st = ruleStatus(day); if (st && st !== 'absent') return st; }
    else if (days.includes(day)) return 'present';
    const rec = d.attendance.find(a => a.day === day && ids.includes(a.user_id));
    return rec?.status ?? (salaryRule && day < d.today ? 'absent' : 'pending');
  };
  const tone = (st: string) => st === 'half_day' ? 'bg-[color-mix(in_oklab,var(--dash-warning)_28%,transparent)] text-foreground' : st === 'present' ? 'bg-[color-mix(in_oklab,var(--dash-success)_22%,transparent)] text-[var(--dash-success)]'
    : st === 'absent' ? 'bg-destructive/10 text-destructive'
      : st === 'pending' ? 'bg-muted text-muted-foreground' : 'bg-accent text-accent-foreground';
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setMsg(''); setErr('');
    m.mutate(() => save({ data: {
      collection_attendance: f.get('collection_attendance') === 'on',
      min_daily_collection: Number(f.get('min_daily_collection') || 1),
      work_start: String(f.get('work_start') || '10:00'),
      zero_cutoff: String(f.get('zero_cutoff') || '12:00'),
      nudge_every_minutes: Number(f.get('nudge_every_minutes') || 20),
    } }));
  }
  return <div className="space-y-6">
    {!d.paySettings && <p className="rounded-md border border-border bg-surface p-3 text-sm text-muted-foreground">Pay settings are not set up in this database yet, so the built-in rules apply ({clockLabel(s.work_start)}–{clockLabel(s.zero_cutoff)}, reminder every {s.nudge_every_minutes} min, ₹{s.min_daily_collection} minimum). Run <b className="text-foreground">database/update-2026-11-17-sales-pay-volunteer-rewards.sql</b> once to change them.</p>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard label="Daily salary" value={daily ? money(daily) : '—'} note={daily ? (d.role === 'admin' ? `Monthly salary ÷ ${rules.working_days} working days` : 'Your daily salary') : 'No salary structure found for you'} icon={IndianRupee} />
      <KpiCard label="Attendance earned" value={salaryRule ? `${att.earned} / ${rules.working_days}` : `${pay.paidDays} / ${PAY_DAYS}`} note={salaryRule ? `${att.full} full · ${att.half} half · full day at ${money(th.fullDay)}, half at ${money(th.halfDay)}` : `This month, minimum ₹${s.min_daily_collection} a day`} icon={BadgeCheck} tone="success" />
      <KpiCard label="Wage earned this month" value={money(pay.wage)} note={`${pay.lopDays} loss-of-pay day(s)`} icon={CalendarClock} />
      <KpiCard label="Attendance basis" value={s.collection_attendance ? 'Collection' : 'Manual'} note={s.collection_attendance ? `Present only on verified-collection days` : 'Manual check-in decides presence'} icon={AlarmClock} tone={s.collection_attendance ? 'warning' : 'default'} />
    </div>
    <section className="dash-card p-4 sm:p-5">
      <h3 className="text-base font-semibold">This month, day by day</h3>
      <p className="mt-1 text-sm text-muted-foreground">{salaryRule ? <>A day is a <b className="text-foreground">full day</b> when verified revenue reaches {money(th.fullDay)}, a <b className="text-foreground">half day</b> at {money(th.halfDay)} (your daily salary), otherwise <b className="text-foreground">absent</b>. Checking in on all days does not matter — only revenue counts.</> : <>A day turns <b className="text-foreground">present</b> when verified revenue reaches ₹{s.min_daily_collection}. Check-in alone does not mark you present while revenue-linked attendance is on.</>}</p>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {strip.map(day => { const st = statusOf(day); return <span key={day} className={`rounded-md px-2 py-1 text-[11px] font-semibold tabular-nums ${tone(st)}`} title={`${day} · ${st in statusLabel ? statusLabel[st as keyof typeof statusLabel] : st}`}>{day.slice(8)}{st === 'half_day' ? '½' : ''}</span>; })}
        {!strip.length && <p className="text-sm text-muted-foreground">No days in this month yet.</p>}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Grey = no record yet · green = full day · amber with ½ = half day · red = absent · amber = leave / work from home / holiday.</p>
    </section>
    <TeamAttendance d={d} name={name} strip={strip} tone={tone} />
    {d.role === 'admin' && <SalaryRulesAdmin rules={rules} />}
    {d.role === 'admin' && <section className="dash-card p-4 sm:p-5">
      <h3 className="flex items-center gap-2 text-base font-semibold"><ShieldCheck className="size-4 text-primary" />Pay rules (admin)</h3>
      {msg && <p role="status" className="mt-2 rounded-md border border-[var(--dash-success)] p-2 text-sm">{msg}</p>}
      {err && <p role="alert" className="mt-2 rounded-md border border-destructive bg-destructive/10 p-2 text-sm">{err}</p>}
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2 sm:p-0">
        <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" name="collection_attendance" defaultChecked={s.collection_attendance} />Attendance is linked to revenue (BDE/BDM are present only on verified-collection days)</label>
        <label className="block text-sm font-semibold">Minimum verified revenue a day (₹)<input name="min_daily_collection" type="number" min={1} step="0.01" required defaultValue={s.min_daily_collection} className={input} /></label>
        <label className="block text-sm font-semibold">Reminder every (minutes)<input name="nudge_every_minutes" type="number" min={5} max={120} required defaultValue={s.nudge_every_minutes} className={input} /></label>
        <label className="block text-sm font-semibold">Work starts at<input name="work_start" type="time" required defaultValue={s.work_start} className={input} /></label>
        <label className="block text-sm font-semibold">Zero cut-off<input name="zero_cutoff" type="time" required defaultValue={s.zero_cutoff} className={input} /></label>
        <div className="sm:col-span-2"><Button type="submit" disabled={m.isPending}>{m.isPending ? 'Saving…' : 'Save pay rules'}</Button></div>
      </form>
      <p className="mt-3 text-xs text-muted-foreground">Work start must be before the cut-off (the database refuses it otherwise). The reminder runs from work start to the cut-off, not on Sundays, and stops as soon as a revenue is recorded. Bell alerts need the scheduled job <code>crm-zero-collection-nudge</code> (pg_cron) in the database.</p>
    </section>}
    <p className="text-xs text-muted-foreground">For {ids.length === 1 ? name(ids[0] ?? null) : `${ids.length} people (you and your team)`}. {d.role === 'admin' ? (salaryRule ? `Salary = monthly salary ÷ ${rules.working_days} × days earned (full 1, half ½), at most ${rules.working_days} days; ` : `Wage = monthly gross ÷ ${PAY_DAYS} × paid days, at most ${PAY_DAYS} days; `) : ''}salary and incentives both derive from verified revenue only.</p>
  </div>;
}

/** Seniors (and Admin) check their team's attendance; each day comes from the database, so it matches payroll. */
function TeamAttendance({ d, name, strip, tone }: { d: Data; name: (id: string | null) => string; strip: string[]; tone: (st: string) => string }) {
  const people = Array.from(new Set(d.teamAttendance.map(a => a.user_id))).filter(id => id !== d.userId);
  if (!people.length) return null;
  const st = (uid: string, day: string) => d.teamAttendance.find(a => a.user_id === uid && a.day === day)?.status ?? 'pending';
  return <section className="dash-card p-4 sm:p-5" aria-label="Team attendance">
    <h3 className="text-base font-semibold">Team attendance</h3>
    <p className="mt-1 text-sm text-muted-foreground">Decided by verified revenue. Seniors (BDM and above) are judged on their whole team: team money against team salaries and the team target.</p>
    <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs"><thead><tr className="border-b border-border"><th className="py-2 pr-3 font-semibold">Employee</th><th className="py-2 pr-3 font-semibold">Days earned</th><th className="py-2 font-semibold">This month</th></tr></thead>
      <tbody>{people.map(uid => { const days = strip.map(day => st(uid, day)); const earned = days.filter(x => x === 'present').length + days.filter(x => x === 'half_day').length / 2; return <tr key={uid} className="border-b border-border align-top">
        <td className="py-2 pr-3 text-sm font-semibold">{name(uid)}<span className="block text-xs font-normal text-muted-foreground">{d.members.find(m => m.user_id === uid)?.role}</span></td>
        <td className="py-2 pr-3 text-sm tabular-nums">{earned}</td>
        <td className="py-2"><div className="flex flex-wrap gap-1">{strip.map((day, i) => <span key={day} title={`${day} · ${days[i]}`} className={`rounded px-1.5 py-0.5 font-semibold tabular-nums ${tone(days[i] ?? 'pending')}`}>{day.slice(8)}{days[i] === 'half_day' ? '½' : ''}</span>)}</div></td>
      </tr>; })}</tbody></table></div>
  </section>;
}
