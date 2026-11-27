// My Work → Attendance: the employee's own salary and incentive. Sales people (BDE…SSM) get the same
// daily salary-justification meter and congratulations pop-up as the CRM overview, from the same rules;
// everyone else sees their latest payslip. All figures come from the employee's own records.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { supabase } from '@/integrations/supabase/client';
import { KpiCard } from '@/components/dashboard/shell';
import { getCrm } from '@/lib/crm.functions';
import { isSalesRole, monthAttendance, readSalaryRules } from '@/lib/crm/salary-target';
import { SalaryTargetTop, attendanceIds, monthStatuses } from '@/components/crm/salary-target';
import { incentiveFor } from '@/components/crm/sales-money';
import { thresholdsFrom } from '@/lib/crm/salary-target';
import { Empty, Loading, Panel } from './common';

const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
type Data = Awaited<ReturnType<typeof getCrm>>;

function SalesPay({ d }: { d: Data }) {
  const role = d.members.find(m => m.user_id === d.userId)?.role ?? '';
  const rules = readSalaryRules(d.salaryRules);
  const me = d.targetRows.find(r => r.user_id === d.userId);
  const month = d.today.slice(0, 7);
  const ds = me?.daily_salary ?? Number(d.dailyWage ?? 0);
  const th = thresholdsFrom(ds, me?.company_target ?? 0, rules);
  const att = monthAttendance(monthStatuses(d, attendanceIds(d, d.userId, role), month, th).map(x => x.status), rules);
  const earned = Math.round(ds * att.paidDays);
  const inc = incentiveFor(d, d.userId, month);
  const incentive = inc.result?.incentive ?? 0;
  const go = (v: string) => { window.location.href = `/crm#${v}`; };
  return <div className="grid gap-5">
    <SalaryTargetTop d={d} onGo={go} />
    {ds > 0 && <div className="grid gap-3 sm:grid-cols-4">
      <KpiCard label="Monthly salary" value={money(ds * rules.working_days)} note={d.role === 'admin' ? `${money(ds)} per day × ${rules.working_days} days` : `${money(ds)} per day`} />
      <KpiCard label="Salary earned this month" value={money(earned)} note={`${att.full} full + ${att.half} half days = ${att.paidDays} paid days`} />
      <KpiCard label="Incentive this month" value={money(incentive)} tone={incentive > 0 ? 'success' : 'default'} note={inc.gate ? (inc.gate.eligible ? 'Minimum reached' : 'Minimum not reached yet') : 'From verified revenue'} />
      <KpiCard label="Total so far" value={money(earned + incentive)} note="Estimate · final amount is on your payslip" />
    </div>}
  </div>;
}

type Slip = { month: string; gross: number; incentive: number; net: number; status: string };
function PayslipPay({ uid }: { uid: string }) {
  const q = useQuery({ queryKey: ['my-latest-payslip', uid], queryFn: async () => {
    const { data, error } = await supabase.from('hr_payslips').select('month,gross,incentive,net,status').eq('user_id', uid).order('month', { ascending: false }).limit(1);
    if (error) throw error; return (data?.[0] ?? null) as Slip | null;
  } });
  return <Panel title="My salary & incentive">{q.isPending ? <Loading /> : !q.data ? <Empty>No payslip yet. Your salary and incentive show here once HR generates payroll.</Empty> :
    <div className="grid gap-3 sm:grid-cols-3">
      <KpiCard label={`Salary (gross) · ${q.data.month.slice(0, 7)}`} value={money(Number(q.data.gross))} />
      <KpiCard label="Incentive" value={money(Number(q.data.incentive))} tone={Number(q.data.incentive) > 0 ? 'success' : 'default'} />
      <KpiCard label="Net pay" value={money(Number(q.data.net))} note={`Payslip ${q.data.status}`} />
    </div>}</Panel>;
}

export function MyPayPanel({ uid }: { uid: string }) {
  const load = useServerFn(getCrm);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { void supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session))); }, []);
  // Same cache key as the CRM workspace, so opening this inside the CRM costs nothing extra.
  const q = useQuery({ queryKey: ['crm'], queryFn: () => load(), retry: false, enabled: signedIn });
  if (signedIn && q.isPending) return <Loading />;
  const role = q.data?.members.find(m => m.user_id === q.data!.userId)?.role ?? '';
  if (q.data && isSalesRole(role)) return <SalesPay d={q.data} />;
  return <PayslipPay uid={uid} />;
}
