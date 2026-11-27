// Sales-only: daily salary meter, daily/monthly target lines and the congratulations pop-up, plus the
// admin form for the salary/target rules. Rules come from the tested lib/crm/salary-target.ts; the database
// (crm_collection_day_status, hr_generate_payroll) applies the same rules to attendance and pay.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CalendarCheck, PartyPopper, ShieldCheck, Target, Users } from 'lucide-react';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { saveSalaryRules, type getCrm } from '@/lib/crm.functions';
import { collectionTotals } from '@/lib/crm/incentives';
import { monthDays } from '@/lib/crm/sales-pay';
import {
  SALES_ROLES, achievedPercent, dailyTargetOf, dayStatus, isSalesManager, isSalesRole, managerMinimum, monthAttendance,
  readSalaryRules, thresholdsFrom, type DayStatus, type DayThresholds, type SalaryRules,
} from '@/lib/crm/salary-target';
import { companyTargetOf, incentiveFor, personTarget, teamOf, volRevenue } from './sales-money';

type Data = Awaited<ReturnType<typeof getCrm>>;
const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
const input = 'mt-1 h-10 w-full rounded-md border border-border bg-background px-3 text-sm';
const COMPANY = 'var(--primary)';
const SENIOR = 'var(--chart-1)';
const VERIFIED = 'var(--dash-success)';
const UNVERIFIED = 'var(--dash-warning)';
export const statusLabel: Record<DayStatus, string> = { present: 'Full day', half_day: 'Half day', absent: 'Absent' };

/** Assigned (senior-set) revenue target of one person for a month. */
const assignedOf = (d: Data, id: string, month: string) => d.targets.filter(t => t.owner_id === id && t.month.startsWith(month)).reduce((n, t) => n + Number(t.revenue_target), 0);

type Marker = { value: number; label: string; color: string; dashed?: boolean };
/** A horizontal line that fills with verified (solid) then unverified (striped) revenue, with target markers. */
export function TargetLine({ title, verified, unverified, markers, caption }: { title: string; verified: number; unverified: number; markers: Marker[]; caption?: string }) {
  const shown = markers.filter(m => m.value > 0);
  const max = Math.max(1, verified + unverified, ...shown.map(m => m.value)) * 1.06;
  const pct = (v: number) => `${Math.min(100, Math.max(0, v / max * 100))}%`;
  return <div className="min-w-0">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs tabular-nums text-muted-foreground"><b className="text-foreground">{money(verified)}</b> verified{unverified > 0 ? <> · {money(unverified)} waiting</> : null}</p>
    </div>
    <div className="relative mt-2 h-5 rounded-full bg-muted" role="img" aria-label={`${title}: ${money(verified)} verified, ${money(unverified)} unverified; ${shown.map(m => `${m.label} ${money(m.value)}`).join(', ')}`}>
      <div className="absolute inset-y-0 left-0 rounded-l-full transition-all" style={{ width: pct(verified), background: VERIFIED }} />
      {unverified > 0 && <div className="absolute inset-y-0 transition-all" style={{ left: pct(verified), width: pct(unverified), background: `repeating-linear-gradient(45deg, ${UNVERIFIED} 0 6px, color-mix(in oklab, ${UNVERIFIED} 45%, transparent) 6px 12px)` }} />}
      {shown.map(m => <span key={m.label} className="absolute -top-1.5 -bottom-1.5 w-[3px] -translate-x-1/2 rounded-full" style={{ left: pct(m.value), background: m.color, opacity: m.dashed ? 0.7 : 1 }} title={`${m.label}: ${money(m.value)}`} />)}
    </div>
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      {shown.map(m => <li key={m.label} className="flex items-center gap-1.5"><span className="inline-block h-3 w-[3px] rounded-full" style={{ background: m.color }} />{m.label} <b className="tabular-nums text-foreground">{money(m.value)}</b></li>)}
      <li className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-sm" style={{ background: VERIFIED }} />Verified</li>
      <li className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-sm" style={{ background: UNVERIFIED }} />Unverified</li>
    </ul>
    {caption && <p className="mt-1 text-xs text-muted-foreground">{caption}</p>}
  </div>;
}

/** Which revenue decides a sales person's attendance: their own, plus their team for managers (same as the database). */
export const attendanceIds = (d: Data, userId: string, role: string) => isSalesManager(role) ? teamOf(d, userId) : [userId];

/** Day-by-day status for a month from verified revenue; null days have no salary on record. */
export function monthStatuses(d: Data, ids: string[], month: string, th: DayThresholds) {
  return monthDays(month, d.today).map(day => ({ day, status: dayStatus(collectionTotals(d.collections, ids, day).verified, th) }));
}

/** Top of the CRM overview for sales people: salary meter, daily/monthly target lines, team line for managers. */
export function SalaryTargetTop({ d, onGo }: { d: Data; onGo: (view: 'targets' | 'pay' | 'incentives') => void }) {
  const role = d.members.find(m => m.user_id === d.userId)?.role ?? '';
  const rules = readSalaryRules(d.salaryRules);
  const me = d.targetRows.find(r => r.user_id === d.userId);
  const month = d.today.slice(0, 7);
  const ds = me?.daily_salary ?? Number(d.dailyWage ?? 0);
  const company = me?.company_target ?? 0;
  const th = useMemo(() => thresholdsFrom(ds, company, rules), [ds, company, rules]);
  if (!isSalesRole(role)) return null;
  if (!(ds > 0)) return <section className="dash-card p-4 text-sm text-muted-foreground sm:p-5"><p className="font-semibold text-foreground">Daily salary and target</p><p className="mt-1">Your monthly salary is not in HR yet, so your daily salary, target line and automatic attendance cannot be shown. Ask HR to add your salary structure.</p></section>;
  const basis = attendanceIds(d, d.userId, role);
  const today = collectionTotals(d.collections, basis, d.today);
  const status = dayStatus(today.verified, th);
  const assigned = assignedOf(d, d.userId, month);
  const ownMonth = collectionTotals(d.collections, [d.userId], undefined, month);
  const ownVol = volRevenue(d, [d.userId], month).revenue;
  const myTarget = personTarget(d, d.userId, month);
  const att = monthAttendance(monthStatuses(d, basis, month, th).map(x => x.status), rules);
  const gate = incentiveFor(d, d.userId, month).gate;
  const manager = isSalesManager(role);
  const team = manager ? teamOf(d, d.userId) : [];
  const teamMonth = collectionTotals(d.collections, team, undefined, month);
  const teamVol = manager ? volRevenue(d, team, month).revenue : 0;
  const teamCompany = team.reduce((n, id) => n + companyTargetOf(d, id), 0);
  const teamTargetSum = team.reduce((n, id) => n + personTarget(d, id, month), 0);
  const teamPct = achievedPercent(teamMonth.verified + teamVol, teamTargetSum);
  const must = managerMinimum(role as (typeof SALES_ROLES)[number], teamPct, rules);
  const justified = today.verified >= ds;
  const salaryPct = Math.min(100, Math.round(today.verified / ds * 100));
  return <section className="dash-card space-y-5 p-4 sm:p-5" aria-label="Daily salary and target">
    <CongratsPopup userId={d.userId} day={d.today} verified={today.verified} th={th} />
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="flex items-center gap-2 text-base font-semibold"><Target className="size-4 text-primary" />My daily salary & target</h3>
        <p className="mt-1 text-xs text-muted-foreground">{d.role === 'admin' && <>Daily salary = monthly salary ÷ {rules.working_days} working days · monthly target = {rules.target_multiple} × salary · </>}{manager ? 'your attendance counts your whole team’s verified revenue' : 'only Accounts-verified revenue counts'}</p></div>
      <span className={`rounded-full px-3 py-1 text-xs font-bold ${status === 'present' ? 'bg-[color-mix(in_oklab,var(--dash-success)_20%,transparent)] text-[var(--dash-success)]' : status === 'half_day' ? 'bg-[color-mix(in_oklab,var(--dash-warning)_25%,transparent)] text-foreground' : 'bg-destructive/10 text-destructive'}`}>Today: {status ? statusLabel[status] : '—'}</span>
    </div>

    <div className="rounded-lg border border-border p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="text-sm font-semibold">Daily salary {money(ds)}</p>
        <p className={`text-sm font-semibold ${justified ? 'text-[var(--dash-success)]' : 'text-muted-foreground'}`}>{justified ? 'Salary justified today ✓' : `${money(ds - today.verified)} more to justify today’s salary`}</p></div>
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={salaryPct} aria-label="Daily salary covered by verified revenue"><div className="h-full rounded-full transition-all" style={{ width: `${salaryPct}%`, background: justified ? VERIFIED : UNVERIFIED }} /></div>
      <p className="mt-1.5 text-xs text-muted-foreground">Half day at {money(th.halfDay)} · full day at {money(th.fullDay)}{d.role === 'admin' && <> (the lower of {rules.full_day_target_percent}% of the daily target and {rules.full_day_salary_multiple} × daily salary)</>} · below {money(th.halfDay)} is absent</p>
    </div>

    <TargetLine title="Today’s target line" verified={today.verified} unverified={today.unverified}
      markers={[{ value: th.dailyTarget, label: 'Company daily target', color: COMPANY }, { value: dailyTargetOf(assigned, rules), label: 'Senior’s daily target', color: SENIOR }, { value: th.fullDay, label: 'Full day', color: 'var(--foreground)', dashed: true }]} />
    <TargetLine title="This month — my target" verified={ownMonth.verified + ownVol} unverified={ownMonth.unverified}
      markers={[{ value: company, label: 'Company target', color: COMPANY }, { value: assigned, label: 'Senior’s target', color: SENIOR }]}
      caption={`${achievedPercent(ownMonth.verified + ownVol, myTarget)}% of ${money(myTarget)}${assigned > 0 ? '' : ' · no senior target yet, so the company target applies'} · volunteer-sourced revenue counts toward the target`} />
    {manager && <TargetLine title="This month — team target" verified={teamMonth.verified + teamVol} unverified={teamMonth.unverified}
      markers={[{ value: teamCompany, label: 'Team company target', color: COMPANY }, { value: teamTargetSum, label: 'Team target (with seniors’ targets)', color: SENIOR }, ...(must ? [{ value: Math.round(teamTargetSum * must.need / 100), label: `Compulsory ${must.need}%`, color: 'var(--destructive)' }] : [])]}
      caption={`${teamPct}% of the team target · ${team.length} people incl. you`} />}

    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-lg border border-border p-3"><p className="flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarCheck className="size-3.5" />Attendance this month</p><p className="mt-1 text-xl font-bold tabular-nums">{att.earned} / {rules.working_days} days</p><p className="text-xs text-muted-foreground">{att.full} full · {att.half} half · check-in alone does not count</p></div>
      {gate && <div className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">Incentive minimum</p><p className={`mt-1 text-sm font-semibold ${gate.eligible ? 'text-[var(--dash-success)]' : ''}`}>{gate.eligible ? 'Reached — incentive is counted' : 'Not reached yet'}</p><p className="text-xs text-muted-foreground">{gate.needTeam !== null ? `Team ${gate.teamPct}% of ${gate.needTeam}% · ` : ''}own {gate.individualPct}% of {gate.needIndividual}%</p></div>}
      {must ? <div className="rounded-lg border border-border p-3"><p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Users className="size-3.5" />Compulsory team target</p><p className={`mt-1 text-sm font-semibold ${must.met ? 'text-[var(--dash-success)]' : 'text-destructive'}`}>{must.met ? 'Done' : `${teamPct}% — need ${must.need}%`}</p><Button size="sm" variant="link" className="h-auto p-0 text-xs" onClick={() => onGo('targets')}>Distribute targets to my team</Button></div>
        : <div className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">Month target</p><p className="mt-1 text-sm font-semibold tabular-nums">{money(myTarget)}</p><Button size="sm" variant="link" className="h-auto p-0 text-xs" onClick={() => onGo('pay')}>Day-by-day attendance</Button></div>}
    </div>
  </section>;
}

type Milestone = 'salary' | 'full' | 'target';
/** One pop-up per milestone per day: salary justified, full day earned, daily company target reached. */
function CongratsPopup({ userId, day, verified, th }: { userId: string; day: string; verified: number; th: DayThresholds }) {
  const [open, setOpen] = useState<Milestone | null>(null);
  useEffect(() => {
    const reached: Milestone[] = [];
    if (th.dailySalary > 0 && verified >= th.halfDay) reached.push('salary');
    if (th.dailySalary > 0 && verified >= th.fullDay) reached.push('full');
    if (th.dailyTarget > 0 && verified >= th.dailyTarget) reached.push('target');
    const key = (m: Milestone) => `riloyd-congrats:${userId}:${day}:${m}`;
    const fresh = reached.filter(m => { try { return !localStorage.getItem(key(m)); } catch { return false; } });
    if (!fresh.length) return;
    try { fresh.forEach(m => localStorage.setItem(key(m), '1')); } catch { /* private mode */ }
    setOpen(fresh[fresh.length - 1]!);
  }, [userId, day, verified, th]);
  const text: Record<Milestone, [string, string]> = {
    salary: ['Congratulations! Today’s salary is justified', `Your verified revenue of ${money(verified)} covers your daily salary of ${money(th.dailySalary)}. Half day is marked — reach ${money(th.fullDay)} for a full day.`],
    full: ['Full day earned!', `Verified revenue of ${money(verified)} reached the full-day mark of ${money(th.fullDay)}. Today counts as a full day of attendance.`],
    target: ['Daily target achieved!', `You reached the company daily target of ${money(th.dailyTarget)} with ${money(verified)} verified. Brilliant work — keep going!`],
  };
  return <Dialog open={open !== null} onOpenChange={o => { if (!o) setOpen(null); }}>
    <DialogContent>
      {open && <><DialogHeader><DialogTitle className="flex items-center gap-2"><PartyPopper className="size-5 text-primary" />{text[open][0]}</DialogTitle><DialogDescription>{text[open][1]}</DialogDescription></DialogHeader>
        <DialogFooter><Button onClick={() => setOpen(null)}>Thank you</Button></DialogFooter></>}
    </DialogContent>
  </Dialog>;
}

/** Admin only: the default sales rules. Nobody else can change them (the database refuses too). */
export function SalaryRulesAdmin({ rules }: { rules: SalaryRules }) {
  const qc = useQueryClient(); const save = useServerFn(saveSalaryRules);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const m = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['crm'] }); setErr(''); setMsg('Sales rules saved. Attendance and payroll use them from now on.'); }, onError: e => { setMsg(''); setErr(e.message); } });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); const n = (k: string) => Number(f.get(k));
    const gates = Object.fromEntries(SALES_ROLES.map(r => [r, { team: rules.gates[r].team === null ? null : n(`team_${r}`), individual: n(`ind_${r}`) }])) as SalaryRules['gates'];
    m.mutate(() => save({ data: {
      working_days: n('working_days'), target_multiple: n('target_multiple'), full_day_salary_multiple: n('full_day_salary_multiple'),
      full_day_target_percent: n('full_day_target_percent'), half_day_salary_multiple: n('half_day_salary_multiple'),
      manager_min_team_percent: n('manager_min_team_percent'), volunteer_max_stipend: n('volunteer_max_stipend'), volunteer_target_multiple: n('volunteer_target_multiple'), gates,
    } }));
  }
  const field = (label: string, name: keyof SalaryRules, step = '0.01', min = 0) => <label className="block text-sm font-semibold">{label}<input name={name} type="number" step={step} min={min} required defaultValue={String(rules[name])} className={input} /></label>;
  return <section className="dash-card p-4 sm:p-5">
    <h3 className="flex items-center gap-2 text-base font-semibold"><ShieldCheck className="size-4 text-primary" />Sales salary & target rules (admin only)</h3>
    <p className="mt-1 text-sm text-muted-foreground">Only for the sales team (SSM, SM, ASM, BDM, BDE, JBDE). These are the defaults; only an admin can change them and every change is logged. Incentive % per role is set in Administrator → Incentive plans.</p>
    {msg && <p role="status" className="mt-2 rounded-md border border-[var(--dash-success)] p-2 text-sm">{msg}</p>}
    {err && <p role="alert" className="mt-2 rounded-md border border-destructive bg-destructive/10 p-2 text-sm">{err}</p>}
    <form onSubmit={submit} className="mt-4 space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {field('Working days a month', 'working_days', '1', 1)}
        {field('Monthly target = salary ×', 'target_multiple')}
        {field('Full day: daily salary ×', 'full_day_salary_multiple')}
        {field('Full day: % of daily target', 'full_day_target_percent')}
        {field('Half day: daily salary ×', 'half_day_salary_multiple')}
        {field('Managers: compulsory team target %', 'manager_min_team_percent')}
        {field('Volunteer stipend up to (₹)', 'volunteer_max_stipend', '1')}
        {field('Volunteer target = stipend ×', 'volunteer_target_multiple')}
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-left text-sm"><thead><tr className="border-b border-border text-[11px] uppercase text-muted-foreground"><th className="py-2">Role</th><th>Incentive needs team % ≥</th><th>and own % ≥</th></tr></thead>
        <tbody>{SALES_ROLES.map(r => <tr key={r} className="border-b border-border"><td className="py-2 font-semibold">{r}</td>
          <td className="pr-3">{rules.gates[r].team === null ? <span className="text-muted-foreground">— (own target only)</span> : <input aria-label={`${r} team %`} name={`team_${r}`} type="number" step="0.1" min={0} max={100} required defaultValue={rules.gates[r].team ?? 0} className={input} />}</td>
          <td><input aria-label={`${r} own %`} name={`ind_${r}`} type="number" step="0.1" min={0} max={100} required defaultValue={rules.gates[r].individual} className={input} /></td></tr>)}</tbody></table></div>
      <Button type="submit" disabled={m.isPending}>{m.isPending ? 'Saving…' : 'Save sales rules'}</Button>
    </form>
  </section>;
}
