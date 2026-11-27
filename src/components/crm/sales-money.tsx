import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { BadgeCheck, CalendarClock, Clock3, HeartHandshake, IndianRupee, Phone, Plus, Trophy, UserRound, XCircle } from 'lucide-react';
import { Button } from '../ui/button';
import { KpiCard } from '../dashboard/shell';
import { NewRecordTag, NewRecordsBar, useNewRecords } from '../dashboard/new-records';
import { TargetGauge } from '../dashboard/target-gauge';
import { getCrm, recordCrmCollection, verifyCrmCollection } from '@/lib/crm.functions';
import { shownTxn } from '@/lib/payments/refs';
import { downlineOf, teamIdsOf } from '@/lib/crm/hierarchy';
import { calculateIncentive, collectionTotals, readSlabs, seniorIncentive, unassignedTotals, volunteerTotals, type IncentiveResult } from '@/lib/crm/incentives';
import { SALES_ROLES, achievedPercent, effectiveTarget, incentiveGate, isSalesManager, isSalesRole, readSalaryRules, type SalesRole } from '@/lib/crm/salary-target';

type Data = Awaited<ReturnType<typeof getCrm>>;
export const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
export const modeLabels: Record<string, string> = { upi: 'UPI', bank_transfer: 'Bank transfer', cash: 'Cash', cheque: 'Cheque', card: 'Card', gateway: 'Payment gateway', other: 'Other' };
const input = 'mt-1 h-10 w-full rounded-md border border-border bg-background px-3 text-sm';
export const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

/** The person plus their whole active down-line (BDM: BDEs and JBDEs; ASM: BDMs and below; …). */
export function teamOf(d: Data, managerId: string) {
  return teamIdsOf(managerId, d.members);
}
const planFor = (d: Data, role: SalesRole) => { const p = d.plans.find(p => p.role === role); return p ? { active: p.active, slabs: readSlabs(p.slabs) } : null; };
/**
 * Volunteer-sourced revenue for these people: the fee of every credited referral by a volunteer belonging
 * to the team. Counts toward the monthly target, pays 0% incentive. Zero until
 * database/update-2026-11-17-sales-pay-volunteer-rewards.sql has been run (the function then does not exist).
 */
export const volRevenue = (d: Data, ids: string[] | null, month?: string, day?: string) =>
  d.volunteerRevenue ? volunteerTotals(d.volunteerRevenue, ids, day, month) : { revenue: 0, forms: 0 };

/** Company target (salary × 23.75) of one sales person, from the database. */
export const companyTargetOf = (d: Data, id: string) => d.targetRows.find(r => r.user_id === id)?.company_target ?? 0;
/** The target a person works to: the month's target row (automatic from salary, Admin/HR, after transfers), else the salary target. */
export const personTarget = (d: Data, id: string, month: string) => { const row = d.targets.find(t => t.owner_id === id && t.month.startsWith(month)); return effectiveTarget(companyTargetOf(d, id), row ? Number(row.revenue_target) : null); };
/** Team target = every team member's own target added up (the manager included). */
export const teamTarget = (d: Data, ids: string[], month: string) => ids.reduce((n, id) => n + personTarget(d, id, month), 0);

export type IncentiveGateView = ReturnType<typeof incentiveGate> & { individualPct: number; teamPct: number };
/**
 * BDE/JBDE: own verified revenue vs own target. BDM and seniors: team revenue vs team target.
 * Paid only when the role's minimums are reached (e.g. BDM: team 52.5% and individual 30%).
 */
export function incentiveFor(d: Data, userId: string, month: string): { role: SalesRole | null; result: IncentiveResult | null; gate: IncentiveGateView | null } {
  const role = d.members.find(m => m.user_id === userId)?.role;
  if (!isSalesRole(role)) return { role: null, result: null, gate: null };
  const rules = readSalaryRules(d.salaryRules);
  const team = teamOf(d, userId);
  const ownDirect = collectionTotals(d.collections, [userId], undefined, month).verified; const ownVol = volRevenue(d, [userId], month).revenue;
  const teamDirect = collectionTotals(d.collections, team, undefined, month).verified; const teamVol = volRevenue(d, team, month).revenue;
  const individualPct = achievedPercent(ownDirect + ownVol, personTarget(d, userId, month)); const teamPct = achievedPercent(teamDirect + teamVol, teamTarget(d, team, month));
  const gate = { ...incentiveGate(role, individualPct, teamPct, rules), individualPct, teamPct };
  if (!isSalesManager(role)) {
    const result = calculateIncentive(planFor(d, role), ownDirect, personTarget(d, userId, month), ownVol);
    return { role, result: gate.eligible ? result : { ...result, incentive: 0 }, gate };
  }
  // Seniors: team incentive on juniors' money vs the whole team target + BDE-rate incentive on their own work.
  const s = seniorIncentive({ teamPlan: planFor(d, role), bdePlan: planFor(d, 'BDE'), teamDirect, ownDirect, teamVolunteer: teamVol, ownVolunteer: ownVol,
    teamTarget: teamTarget(d, team, month), ownTarget: personTarget(d, userId, month), teamGateOk: gate.eligible, ownGateOk: incentiveGate('BDE', individualPct, 0, rules).individualOk });
  return { role, result: { ...s.team, incentive: s.total, ownPart: s.ownPart, teamPart: s.teamPart }, gate };
}

export function CollectionKpis({ d, ids }: { d: Data; ids: string[] | null }) {
  const today = istToday();
  const t = collectionTotals(d.collections, ids, today);
  const m = collectionTotals(d.collections, ids, undefined, today.slice(0, 7));
  const v = volRevenue(d, ids, today.slice(0, 7));
  // Company view (Admin, no employee filter): verified payments on leads with no employee yet count in the total too.
  const company = ids === null;
  const ut = company ? unassignedTotals(d.unassignedPayments, today) : { verified: 0, count: 0 };
  const um = company ? unassignedTotals(d.unassignedPayments, undefined, today.slice(0, 7)) : { verified: 0, count: 0 };
  const ua = company ? unassignedTotals(d.unassignedPayments) : { verified: 0, count: 0 };
  const incl = (n: number) => n > 0 ? ` · incl. ${money(n)} not yet assigned` : '';
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
    <KpiCard label="Today's verified revenue" value={money(t.verified + ut.verified)} note={`Counted as collected${incl(ut.verified)}`} icon={BadgeCheck} tone="success" />
    <KpiCard label="Today's unverified revenue" value={money(t.unverified)} note="Waiting for Accounts check — not counted yet" icon={Clock3} tone="warning" />
    <KpiCard label="Collected this month" value={money(m.verified + um.verified)} note={`Verified only${incl(um.verified)}`} icon={IndianRupee} />
    <KpiCard label="Unverified this month" value={money(m.unverified)} note="Pending verification" icon={CalendarClock} />
    <KpiCard label="Direct BDE revenue" value={money(m.verified)} note="Your own recorded money — incentive is paid on this" icon={UserRound} />
    <KpiCard label="Volunteer-sourced revenue" value={money(v.revenue)} note={`${v.forms} credited form(s) · counts toward target, 0% incentive`} icon={HeartHandshake} />
    {company && ua.count > 0 && <KpiCard label="Verified, lead not yet assigned" value={money(ua.verified)} note={`${ua.count} payment(s) · in the company total now; moves to the employee once the lead is assigned`} icon={UserRound} tone="warning" />}
  </div>;
}

function StatusPill({ status }: { status: string }) {
  const cls = status === 'verified' ? 'bg-[color-mix(in_oklab,var(--dash-success)_18%,transparent)] text-[var(--dash-success)]' : status === 'rejected' ? 'bg-destructive/10 text-destructive' : 'bg-[color-mix(in_oklab,var(--dash-warning)_22%,transparent)] text-foreground';
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${cls}`}>{status}</span>;
}

export function CollectionsPanel({ d, name, owners, ownerFilter }: { d: Data; name: (id: string | null) => string; owners: string[]; ownerFilter: string }) {
  const qc = useQueryClient();
  const record = useServerFn(recordCrmCollection), verify = useServerFn(verifyCrmCollection);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [show, setShow] = useState(false);
  const m = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['crm'] }); setErr(''); }, onError: e => setErr(e.message) });
  const canRecord = d.role !== 'support';
  // "New" tag on revenue recorded since you last looked; clicking the row or Verify / Reject removes it.
  const collNew = useNewRecords('crm-collections');
  const leads = d.leads.filter(l => l.stage !== 'lost');
  // Rejected payments are not money: they are left out of the list (and out of every total).
  const rows = d.collections.filter(c => c.status !== 'rejected' && (!ownerFilter || c.owner_id === ownerFilter));
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); const el = e.currentTarget; setMsg('');
    const leadId = String(f.get('leadId') || '') || null;
    m.mutate(async () => {
      const r = await record({ data: { leadId, ownerId: String(f.get('ownerId') || '') || null, amount: Number(f.get('amount') || 0), date: String(f.get('date')), mode: String(f.get('mode')) as 'upi', reference: String(f.get('reference') ?? ''), bankReference: String(f.get('bankReference') ?? ''), payer: String(f.get('payer') ?? ''), note: String(f.get('note') ?? '') } });
      el.reset(); setShow(false); setMsg(`Collection ${r.code} saved as Unverified. It counts once Accounts verifies it.`);
    });
  }
  return <div className="space-y-6">
    <CollectionKpis d={d} ids={ownerFilter ? [ownerFilter] : null} />
    <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted-foreground">Only <b className="text-foreground">verified</b> revenue count as collected money, in targets and in incentives. Accounts or Finance checks each entry against the bank — never the person who recorded it (Administrator may verify any entry). Verified form payments are added here automatically for the lead's employee; rejected payments are hidden.</p>
    {!ownerFilter && d.unassignedPayments.length > 0 && <section className="dash-card overflow-x-auto p-4 sm:p-5">
      <h3 className="text-base font-semibold">Verified payments on unassigned leads</h3>
      <p className="mt-1 text-sm text-muted-foreground">These are verified and already counted in the company total. Assign the lead (Unassigned leads) and the payment becomes that employee's verified revenue automatically.</p>
      <table className="mt-3 w-full min-w-[640px] text-left text-sm"><thead className="border-b border-border"><tr>{['Date', 'Paid by', 'Lead', 'Amount', 'Reference'].map(h => <th key={h} className="px-3 py-2 text-[10px] font-bold uppercase text-muted-foreground">{h}</th>)}</tr></thead>
        <tbody>{d.unassignedPayments.map(p => <tr key={`${p.source}-${p.record_id}`} className="border-b border-border"><td className="px-3 py-2">{p.paid_on}</td><td className="px-3 py-2">{p.payer || '—'}</td><td className="px-3 py-2">{p.lead_title || 'No CRM lead'}</td><td className="px-3 py-2 tabular-nums">{money(Number(p.amount))}</td><td className="px-3 py-2 break-all">{p.reference || '—'}</td></tr>)}</tbody></table>
    </section>}
    {msg && <p role="status" className="rounded-md border border-[var(--dash-success)] p-3 text-sm">{msg}</p>}
    {err && <p role="alert" className="rounded-md border border-destructive bg-destructive/10 p-3 text-sm">{err}</p>}
    {canRecord && (show ? <form onSubmit={submit} className="dash-card grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
      <h3 className="text-base font-semibold sm:col-span-2">Record a revenue</h3>
      <label className="block text-sm font-semibold">Lead (optional)<select name="leadId" className={input} defaultValue=""><option value="">No lead</option>{leads.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}</select></label>
      <label className="block text-sm font-semibold">Credited employee<select name="ownerId" className={input} defaultValue={d.role === 'admin' ? '' : d.userId}>{d.role === 'admin' && <option value="">Lead owner / me</option>}{owners.map(id => <option key={id} value={id}>{name(id)}</option>)}</select></label>
      <label className="block text-sm font-semibold">Amount (₹)<input name="amount" type="number" min={1} step="0.01" required className={input} /></label>
      <label className="block text-sm font-semibold">Date received<input name="date" type="date" required defaultValue={istToday()} max={istToday()} className={input} /></label>
      <label className="block text-sm font-semibold">Payment mode<select name="mode" className={input} defaultValue="upi">{Object.entries(modeLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="block text-sm font-semibold">Transaction / payment ID<input name="reference" maxLength={80} className={input} placeholder="e.g. pay_XXXXXXXX" /></label>
      <label className="block text-sm font-semibold">Bank reference / UTR number<input name="bankReference" maxLength={80} className={input} placeholder="e.g. 412356789012" /></label>
      <p className="text-xs text-muted-foreground sm:col-span-2">Except for cash, at least one of the two is required; fill both when you have both.</p>
      <label className="block text-sm font-semibold">Paid by (name)<input name="payer" maxLength={120} className={input} /></label>
      <label className="block text-sm font-semibold">Note<input name="note" maxLength={500} className={input} /></label>
      <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={m.isPending}>{m.isPending ? 'Saving…' : 'Save as unverified'}</Button><Button type="button" variant="outline" onClick={() => setShow(false)}>Cancel</Button></div>
    </form> : <Button onClick={() => setShow(true)}><Plus className="size-4" />Record a revenue</Button>)}
    <NewRecordsBar what="collections" count={collNew.count(rows.map(c => ({ id: c.id, createdAt: c.created_at })))} onSeeAll={collNew.seeAll} />
    <div className="dash-card overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="border-b border-border bg-surface"><tr>{['Collection', 'Date', 'Employee', 'Lead', 'Amount', 'Mode / reference', 'Status', ''].map(h => <th key={h} className="px-3 py-3 text-[10px] font-bold uppercase text-muted-foreground">{h}</th>)}</tr></thead>
      <tbody>{rows.map(c => <tr key={c.id} onClick={() => collNew.open(c.id)} className={`border-b border-border align-top ${collNew.isNew(c.id, c.created_at) ? 'dash-new-row' : ''}`}>
        <td className="px-3 py-3 font-semibold">{collNew.isNew(c.id, c.created_at) && <NewRecordTag className="mr-1.5" />}{c.code}</td><td className="px-3 py-3">{c.collected_on}</td><td className="px-3 py-3">{name(c.owner_id)}</td>
        <td className="px-3 py-3">{d.leads.find(l => l.id === c.lead_id)?.title ?? '—'}</td><td className="px-3 py-3 font-semibold tabular-nums">{money(Number(c.amount))}</td>
        <td className="px-3 py-3">{modeLabels[c.mode] ?? c.mode}<br /><span className="text-xs text-muted-foreground">{shownTxn(c.reference, c.bank_reference) || (c.bank_reference ? '' : '—')}{c.bank_reference ? `${shownTxn(c.reference, c.bank_reference) ? ' · ' : ''}UTR ${c.bank_reference}` : ''}{c.payer_name ? ` · ${c.payer_name}` : ''}</span></td>
        <td className="px-3 py-3"><StatusPill status={c.status} />{c.verify_note && <p className="mt-1 max-w-48 text-xs text-muted-foreground">{c.verify_note}</p>}</td>
        <td className="px-3 py-3">{d.role === 'admin' && c.status === 'unverified' && <div className="flex gap-1"><Button size="sm" disabled={m.isPending} onClick={() => m.mutate(() => verify({ data: { id: c.id, approve: true, note: '' } }))}><BadgeCheck className="size-3.5" />Verify</Button><Button size="sm" variant="outline" disabled={m.isPending} onClick={() => { if (window.confirm(`Reject revenue ${c.code} of ${money(Number(c.amount))}? It will no longer show here or count anywhere.`)) m.mutate(() => verify({ data: { id: c.id, approve: false, note: '' } })); }}><XCircle className="size-3.5" />Reject</Button></div>}</td>
      </tr>)}</tbody></table>{!rows.length && <p className="px-4 py-10 text-sm text-muted-foreground">No revenue recorded yet.</p>}</div>
  </div>;
}

function IncentiveCard({ title, r, sub, gate }: { title: string; r: IncentiveResult; sub?: ReactNode; gate?: IncentiveGateView | null }) {
  const gateMsg = gate && !gate.eligible ? `Incentive starts after the minimum: ${gate.needTeam !== null ? `team ${gate.needTeam}% (now ${gate.teamPct}%) and ` : ''}individual ${gate.needIndividual}% (now ${gate.individualPct}%).` : '';
  const msg = gateMsg ? gateMsg : r.status === 'no_plan' ? 'The admin has not switched on an incentive plan yet.' : r.status === 'no_target' ? 'No revenue target is set for this month, so no incentive is calculated.'
    : r.status === 'below_first_slab' ? `Collect ${money(r.nextGap)} more verified revenue to reach ${r.next?.min}% and start earning.`
    : `${r.slab?.rate}% of verified revenue${r.slab?.bonus ? ` + ${money(r.slab.bonus)} bonus` : ''} (slab from ${r.slab?.min}%).${r.next ? ` ${money(r.nextGap)} more reaches the ${r.next.min}% slab.` : ''}`;
  return <article className="dash-card p-5">
    <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Trophy className="size-4 text-primary" />{title}</p>
    <p className="mt-2 text-3xl font-bold tabular-nums">{money(r.incentive)}</p>
    <p className="mt-1 text-sm text-muted-foreground">{msg}</p>
    {r.ownPart !== undefined && <p className="mt-1 text-sm"><b className="tabular-nums">{money(r.teamPart ?? 0)}</b> on your juniors' money (whole-team target) + <b className="tabular-nums">{money(r.ownPart)}</b> on your own work (BDE rate).</p>}
    <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4"><div><dt className="text-[11px] text-muted-foreground">Verified revenue</dt><dd className="font-semibold tabular-nums">{money(r.revenue)}</dd></div><div><dt className="text-[11px] text-muted-foreground">Volunteer-sourced</dt><dd className="font-semibold tabular-nums">{money(r.volunteerRevenue)}</dd></div><div><dt className="text-[11px] text-muted-foreground">Target</dt><dd className="font-semibold tabular-nums">{r.target ? money(r.target) : 'Not set'}</dd></div><div><dt className="text-[11px] text-muted-foreground">Achieved</dt><dd className="font-semibold tabular-nums">{r.target ? `${r.achievement}%` : '—'}</dd></div></dl>
    {sub}
  </article>;
}

export function IncentivePanel({ d, name }: { d: Data; name: (id: string | null) => string }) {
  const [month, setMonth] = useState(istToday().slice(0, 7));
  const mine = incentiveFor(d, d.userId, month);
  const below = downlineOf(d.userId, d.members);
  const people = d.members.filter(m => m.active && isSalesRole(m.role) && (d.role === 'admin' || below.includes(m.user_id)));
  const slabTable = (role: SalesRole) => { const p = planFor(d, role); const slabs = p?.slabs ?? []; return <div className="dash-card p-4"><h4 className="text-sm font-semibold">{role} plan {p?.active ? '' : <span className="ml-1 text-xs font-normal text-muted-foreground">(not active)</span>}</h4>{slabs.length ? <table className="mt-2 w-full text-sm"><thead><tr className="text-left text-[11px] uppercase text-muted-foreground"><th className="py-1">Target reached</th><th>Incentive</th><th>Bonus</th></tr></thead><tbody>{slabs.map(s => <tr key={s.min} className="border-t border-border"><td className="py-1.5">{s.min}% +</td><td>{s.rate}% of verified revenue</td><td>{s.bonus ? money(s.bonus) : '—'}</td></tr>)}</tbody></table> : <p className="mt-2 text-sm text-muted-foreground">No slabs set by admin yet.</p>}</div>; };
  return <div className="space-y-6">
    <label className="block max-w-xs text-sm font-semibold">Month<input type="month" className={input} value={month} max={istToday().slice(0, 7)} onChange={e => setMonth(e.target.value || istToday().slice(0, 7))} /></label>
    {mine.result && <IncentiveCard title={isSalesManager(mine.role) ? 'My incentive (team performance)' : 'My incentive'} r={mine.result} gate={mine.gate} />}
    {people.length > 0 && <section><h3 className="mb-3 text-base font-semibold">{d.role === 'admin' ? 'Sales team incentives' : 'My team incentives'}</h3>
      <div className="dash-card overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-border bg-surface"><tr>{['Employee', 'Role', 'Verified revenue', 'Target', 'Achieved', 'Minimum reached', 'Incentive'].map(h => <th key={h} className="px-3 py-3 text-[10px] font-bold uppercase text-muted-foreground">{h}</th>)}</tr></thead>
        <tbody>{people.map(p => { const x = incentiveFor(d, p.user_id, month); const r = x.result!; return <tr key={p.user_id} className="border-b border-border"><td className="px-3 py-3 font-semibold">{name(p.user_id)}</td><td className="px-3 py-3">{p.role}{isSalesManager(p.role) ? <span className="block text-xs text-muted-foreground">team basis</span> : null}</td><td className="px-3 py-3 tabular-nums">{money(r.revenue)}</td><td className="px-3 py-3 tabular-nums">{r.target ? money(r.target) : 'Not set'}</td><td className="px-3 py-3 tabular-nums">{r.target ? `${r.achievement}%` : '—'}</td><td className="px-3 py-3 text-xs">{x.gate?.eligible ? 'Yes' : `No — needs ${x.gate?.needTeam !== null && x.gate?.needTeam !== undefined ? `team ${x.gate.needTeam}% + ` : ''}own ${x.gate?.needIndividual}%`}</td><td className="px-3 py-3 font-semibold tabular-nums">{money(r.incentive)}</td></tr>; })}</tbody></table></div></section>}
    {d.role === 'admin' ? <section><h3 className="mb-3 text-base font-semibold">How incentive is calculated</h3><p className="mb-3 text-sm text-muted-foreground">Automatically from <b className="text-foreground">verified revenue</b> against the monthly revenue target, using the plan set by the admin. Target = 23.75 × monthly salary as a round figure, set automatically each month (Administrator/HR can change it; seniors can transfer part of theirs to juniors). BDE/JBDE: own revenue and target. BDM, ASM, SM, SSM: whole team. Incentive is paid only after the minimum is reached — BDE 20% own; BDM team 52.5% + own 30%; ASM 65.5% + 45%; SM 75% + 50%; SSM 85% + 60% (admin can change these). Unverified or rejected revenue are not counted. <b className="text-foreground">Volunteer-sourced revenue</b> counts toward reaching the target (the slab you land in) but pays <b className="text-foreground">0% incentive</b> — the incentive amount is always computed on direct verified revenue only.</p><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{SALES_ROLES.map(r => <div key={r}>{slabTable(r)}</div>)}</div></section> : <section><h3 className="mb-3 text-base font-semibold">How incentive works</h3><p className="text-sm text-muted-foreground">Incentive is worked out automatically from your <b className="text-foreground">verified revenue</b> using the plan set by the admin. Unverified or rejected payments are not counted.</p></section>}
  </div>;
}

/** BDM view of their own BDEs (reporting to them only — the database already limits rows to the team). */
export function MyBdePanel({ d, name, onOpen }: { d: Data; name: (id: string | null) => string; onOpen: (ownerId: string, view: 'pipeline' | 'collections' | 'tasks') => void }) {
  const month = istToday().slice(0, 7); const today = istToday();
  // Admin sees every BDE in the company; a manager sees the BDEs anywhere in their own down-line.
  const below = downlineOf(d.userId, d.members);
  const bdes = d.members.filter(m => m.role === 'BDE' && (d.role === 'admin' || below.includes(m.user_id)));
  if (!bdes.length) return <p className="dash-card p-6 text-sm text-muted-foreground">No BDE reports to you yet. The admin assigns BDEs to a BDM from Employees.</p>;
  const team = bdes.map(b => b.user_id);
  const teamMoney = collectionTotals(d.collections, team, undefined, month);
  const teamVol = volRevenue(d, team, month);
  return <div className="space-y-6">
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <KpiCard label="My BDEs" value={bdes.filter(b => b.active).length} note={`${bdes.filter(b => !b.active).length} inactive`} icon={UserRound} />
      <KpiCard label="BDE verified revenue" value={money(teamMoney.verified)} note="This month" icon={BadgeCheck} tone="success" />
      <KpiCard label="BDE unverified" value={money(teamMoney.unverified)} note="Waiting for Accounts" icon={Clock3} tone="warning" />
      <KpiCard label="Volunteer-sourced" value={money(teamVol.revenue)} note={`${teamVol.forms} credited form(s) · target pace only, 0% incentive`} icon={HeartHandshake} />
      <KpiCard label="BDE won deals" value={d.leads.filter(l => team.includes(l.owner_id ?? '') && l.stage === 'won' && l.updated_at.startsWith(month)).length} note="This month" icon={Trophy} />
    </div>
    <div className="grid gap-4 lg:grid-cols-2">{bdes.map(b => {
      const p = d.profiles.find(x => x.user_id === b.user_id);
      const leads = d.leads.filter(l => l.owner_id === b.user_id);
      const c = collectionTotals(d.collections, [b.user_id], undefined, month);
      const vr = volRevenue(d, [b.user_id], month);
      const todayC = collectionTotals(d.collections, [b.user_id], today);
      const target = personTarget(d, b.user_id, month);
      const inc = incentiveFor(d, b.user_id, month).result!;
      const tasks = d.tasks.filter(t => t.owner_id === b.user_id && t.status === 'open');
      const calls = d.activities.filter(a => a.owner_id === b.user_id && a.kind === 'call' && a.created_at.startsWith(month)).length;
      return <article key={b.user_id} className="dash-card p-5">
        <div className="flex items-start gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-foreground">{(p?.full_name ?? '?').split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase()}</span>
          <div className="min-w-0 flex-1"><p className="truncate text-base font-semibold">{name(b.user_id)}</p><p className="text-xs text-muted-foreground">{p?.employee_code ?? '—'} · {p?.designation ?? 'BDE'} · joined {p?.joining_date ?? '—'}</p>{p?.phone && <a href={`tel:${p.phone}`} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary"><Phone className="size-3" />{p.phone}</a>}</div>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${b.active ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground'}`}>{b.active ? 'Active' : 'Inactive'}</span></div>
        <div className="mt-4 grid gap-4 sm:grid-cols-[150px_1fr]">
          <TargetGauge compact title="Target (incl. volunteer)" achieved={c.verified + vr.revenue} target={target} format={money} />
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <div><dt className="text-[11px] text-muted-foreground">Open leads</dt><dd className="font-semibold">{leads.filter(l => !['won', 'lost'].includes(l.stage)).length}</dd></div>
            <div><dt className="text-[11px] text-muted-foreground">Won this month</dt><dd className="font-semibold">{leads.filter(l => l.stage === 'won' && l.updated_at.startsWith(month)).length}</dd></div>
            <div><dt className="text-[11px] text-muted-foreground">Today verified / unverified</dt><dd className="font-semibold tabular-nums">{money(todayC.verified)} / {money(todayC.unverified)}</dd></div>
            <div><dt className="text-[11px] text-muted-foreground">Month collected</dt><dd className="font-semibold tabular-nums">{money(c.verified)}</dd></div>
            <div><dt className="text-[11px] text-muted-foreground">Volunteer-sourced</dt><dd className="font-semibold tabular-nums">{money(vr.revenue)} · {vr.forms} form(s)</dd></div>
            <div><dt className="text-[11px] text-muted-foreground">Calls this month</dt><dd className="font-semibold">{calls}</dd></div>
            <div><dt className="text-[11px] text-muted-foreground">Open / overdue tasks</dt><dd className="font-semibold">{tasks.length} / {tasks.filter(t => t.due_date < today).length}</dd></div>
            <div className="col-span-2"><dt className="text-[11px] text-muted-foreground">Incentive this month</dt><dd className="font-semibold tabular-nums">{money(inc.incentive)}{inc.target ? ` · ${inc.achievement}% of target` : ' · target not set'}</dd></div>
          </dl>
        </div>
        <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => onOpen(b.user_id, 'pipeline')}>Leads</Button><Button size="sm" variant="outline" onClick={() => onOpen(b.user_id, 'collections')}>Revenue</Button><Button size="sm" variant="outline" onClick={() => onOpen(b.user_id, 'tasks')}>Tasks</Button></div>
      </article>;
    })}</div>
  </div>;
}
