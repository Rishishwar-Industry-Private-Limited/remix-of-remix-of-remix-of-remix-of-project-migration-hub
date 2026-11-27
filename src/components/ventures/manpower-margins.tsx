import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, TrendingUp } from 'lucide-react';
import { Empty, Field, inputCls, Panel, Pill, Table, Td } from '@/components/work/common';
import { LOW_MARGIN_PERCENT, OVERDUE_DAYS, RENEWAL_NOTICE_DAYS, overdueInvoices, renewalDue, workerMargin } from '@/lib/manpower/margin';
import { date, inr, type Client, type MpDeployment, type MpInvoice } from './data';

const SALARY_DAY_KEY = 'riloyd-manpower-salary-day';
const name = (c: Client[], id: string) => c.find(x => x.id === id)?.name ?? '—';

/** Margin engine: profit per worker, late client payments before salary day, and 11-month renewals. */
export function ManpowerMargins({ clients, deps, inv }: { clients: Client[]; deps: MpDeployment[]; inv: MpInvoice[] }) {
  const [salaryDay, setSalaryDay] = useState(7);
  useEffect(() => { const v = Number(window.localStorage.getItem(SALARY_DAY_KEY)); if (v >= 1 && v <= 28) setSalaryDay(v); }, []);
  const saveDay = (v: number) => { const d = Math.min(28, Math.max(1, Math.round(v) || 1)); setSalaryDay(d); window.localStorage.setItem(SALARY_DAY_KEY, String(d)); };
  const today = useMemo(() => new Date(), []);
  const active = deps.filter(d => ['active', 'replacement_requested'].includes(d.status));
  // The client's service fee % from its latest invoice (0 until the first invoice).
  const feeOf = (clientId: string) => Number([...inv].filter(i => i.client_id === clientId && i.status !== 'cancelled').sort((a, b) => b.month.localeCompare(a.month))[0]?.service_fee_percent ?? 0);
  const rows = active.map(d => ({ d, m: workerMargin(d, feeOf(d.client_id)) })).sort((a, b) => a.m.profit - b.m.profit);
  const totalProfit = rows.reduce((n, r) => n + r.m.profit, 0); const totalRevenue = rows.reduce((n, r) => n + r.m.revenue, 0);
  const late = overdueInvoices(inv, today, salaryDay);
  const salaryAtRisk = (clientId: string) => active.filter(d => d.client_id === clientId).reduce((n, d) => n + Number(d.monthly_salary), 0);
  const renewals = active.map(d => ({ d, r: renewalDue(d.start_date, today) })).filter(x => x.r.remind).sort((a, b) => a.r.daysLeft - b.r.daysLeft);

  return <div className="grid min-w-0 gap-5 [&>*]:min-w-0">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
      ['Monthly profit (all staff)', inr(totalProfit)], ['Average margin', `${totalRevenue ? Math.round(totalProfit / totalRevenue * 1000) / 10 : 0}%`],
      ['Late client invoices', late.length], ['Renewals due (30 days)', renewals.length],
    ].map(([k, v]) => <div key={String(k)} className="dash-card p-4"><p className="text-xs text-muted-foreground">{k}</p><p className="mt-1 text-2xl font-bold tabular-nums">{v}</p></div>)}</div>

    <Panel title="Late client payments before salary day" actions={<Field label="Salary day of month"><input type="number" min={1} max={28} aria-label="Salary day of month" className={`${inputCls} w-24`} value={salaryDay} onChange={e => saveDay(Number(e.target.value))} /></Field>}>
      <p className="mb-3 text-xs text-muted-foreground">Unpaid client invoices older than {OVERDUE_DAYS} days. Marked urgent when salary day is 5 days away or less — salaries are due but the client has not paid.</p>
      {!late.length ? <Empty>No client invoice is more than {OVERDUE_DAYS} days late.</Empty> :
        <Table exportName="late-client-invoices" head={['Client', 'Invoice', 'Amount', 'Days unpaid', 'Salaries due for this client', 'Alert']}>
          {late.map(x => <tr key={x.invoice.id} className="border-b border-border">
            <Td className="font-medium">{name(clients, x.invoice.client_id)}</Td><Td>{x.invoice.invoice_no}<div className="text-xs text-muted-foreground">Issued {date(x.invoice.created_at)}</div></Td>
            <Td>{inr(Number(x.invoice.total))}</Td><Td>{x.daysOpen}</Td><Td>{inr(salaryAtRisk(x.invoice.client_id))}</Td>
            <Td>{x.urgent ? <span className="inline-flex items-center gap-1"><AlertTriangle className="size-4 text-destructive" /><Pill tone="danger">Salary in {x.daysToSalary} day{x.daysToSalary === 1 ? '' : 's'}</Pill></span> : <Pill tone="warning">Follow up</Pill>}</Td>
          </tr>)}
        </Table>}
    </Panel>

    <Panel title="Contract renewals (11 months)">
      <p className="mb-3 text-xs text-muted-foreground">Each deployment runs 11 months from its start date. Workers appear here {RENEWAL_NOTICE_DAYS} days before that date so the contract can be renewed in time.</p>
      {!renewals.length ? <Empty>No renewals due in the next {RENEWAL_NOTICE_DAYS} days.</Empty> :
        <Table exportName="manpower-renewals" head={['Worker', 'Client', 'Started', 'Renewal date', 'Days left']}>
          {renewals.map(({ d, r }) => <tr key={d.id} className="border-b border-border">
            <Td className="font-medium">{d.worker_name}<div className="text-xs text-muted-foreground">{d.worker_code} · {d.designation}</div></Td><Td>{name(clients, d.client_id)}</Td>
            <Td>{date(d.start_date)}</Td><Td><span className="inline-flex items-center gap-1"><CalendarClock className="size-4" />{date(r.due)}</span></Td>
            <Td>{r.daysLeft < 0 ? <Pill tone="danger">{-r.daysLeft} days overdue</Pill> : <Pill tone={r.daysLeft <= 7 ? 'danger' : 'warning'}>{r.daysLeft} days</Pill>}</Td>
          </tr>)}
        </Table>}
    </Panel>

    <Panel title="Profit per worker (monthly)">
      <p className="mb-3 text-xs text-muted-foreground">Revenue = billing rate + the client's service fee. Cost = salary + employer PF (12% up to ₹15,000) + employer ESIC (3.25% when salary is ₹21,000 or less). Below {LOW_MARGIN_PERCENT}% is marked low.</p>
      {!rows.length ? <Empty>No deployed staff yet.</Empty> :
        <Table exportName="profit-per-worker" head={['Worker', 'Client', 'Revenue', 'Cost', 'Profit', 'Margin']}>
          {rows.map(({ d, m }) => <tr key={d.id} className="border-b border-border">
            <Td className="font-medium">{d.worker_name}<div className="text-xs text-muted-foreground">{d.worker_code} · {d.designation}</div></Td><Td>{name(clients, d.client_id)}</Td>
            <Td>{inr(m.revenue)}</Td><Td>{inr(m.cost)}</Td><Td className="font-semibold tabular-nums">{inr(m.profit)}</Td>
            <Td>{m.level === 'loss' ? <Pill tone="danger">Loss {m.percent}%</Pill> : m.level === 'low' ? <Pill tone="warning">Low {m.percent}%</Pill> : <span className="inline-flex items-center gap-1 text-xs"><TrendingUp className="size-4" />{m.percent}%</span>}</Td>
          </tr>)}
        </Table>}
    </Panel>
  </div>;
}
