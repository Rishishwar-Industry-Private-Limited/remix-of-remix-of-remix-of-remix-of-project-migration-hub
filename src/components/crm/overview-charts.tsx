// CRM Overview charts: daily revenue, employee conversion, form-wise collection and the stage funnel.
// Numbers come from tested lib/crm/charts.ts using the same records the Overview cards count.
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, XAxis, YAxis } from 'recharts';
import { useDashStyle } from '../dashboard/shell';
import { usesReportCharts } from '@/lib/dash-style';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '../ui/chart';
import { chartSince, collectionBySource, conversionByOwner, dailyRevenue, stageFunnel, type ChartCollection, type ChartLead } from '@/lib/crm/charts';
import type { RevRow } from '@/lib/crm/revenue-periods';
import { sourceLabels, stageLabels, stages } from '@/lib/crm/rules';

const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
const short = (n: number) => n >= 1e7 ? `₹${(n / 1e7).toFixed(1)}Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `₹${+(n / 1e3).toFixed(1)}k` : `₹${n}`;
type Win = '30' | '90' | 'all';
const WIN: Record<Win, string> = { '30': 'Last 30 days', '90': 'Last 90 days', all: 'All time' };

const revConfig = { verified: { label: 'Verified', color: 'var(--dash-success)' }, unverified: { label: 'Unverified', color: 'var(--dash-warning)' } } satisfies ChartConfig;
const rateConfig = { rate: { label: 'Conversion %', color: 'var(--primary)' } } satisfies ChartConfig;
const srcConfig = { amount: { label: 'Verified collection', color: 'var(--dash-success)' } } satisfies ChartConfig;
const funnelConfig = { count: { label: 'Leads', color: 'var(--primary)' } } satisfies ChartConfig;

// Insight look: donut slices use the style's palette tokens (set in styles.css), in order.
const donutColors: string[] = ['var(--insight-1)', 'var(--insight-2)', 'var(--insight-3)', 'var(--insight-4)', 'var(--insight-5)', 'var(--insight-6)'];
function Donut({ rows, nameKey, valueKey, format }: { rows: Record<string, string | number>[]; nameKey: string; valueKey: string; format: (n: number) => string }) {
  const total = rows.reduce((n, r) => n + Number(r[valueKey] ?? 0), 0);
  const shown = rows.filter(r => Number(r[valueKey]) > 0);
  const config: ChartConfig = Object.fromEntries(shown.map((r, i) => [String(r[nameKey]), { label: String(r[nameKey]), color: donutColors[i % donutColors.length] ?? 'var(--primary)' }]));
  return <ChartContainer config={config} className="mx-auto mt-3 aspect-auto h-72 w-full">
    <PieChart>
      <ChartTooltip content={<ChartTooltipContent nameKey={nameKey} formatter={(v, _k, item) => <span className="flex w-full justify-between gap-3"><span>{String((item.payload as Record<string, unknown>)[nameKey])}</span><span className="font-semibold tabular-nums">{format(Number(v))} · {total ? Math.round(Number(v) * 1000 / total) / 10 : 0}%</span></span>} />} />
      <Pie data={shown} dataKey={valueKey} nameKey={nameKey} innerRadius="52%" outerRadius="80%" paddingAngle={1} stroke="var(--card)" strokeWidth={2}
        label={({ percent }: { percent?: number }) => `${Math.round((percent ?? 0) * 1000) / 10}%`} labelLine={false} fontSize={11}>
        {shown.map((r, i) => <Cell key={String(r[nameKey])} fill={donutColors[i % donutColors.length] ?? 'var(--primary)'} />)}
      </Pie>
      <Legend verticalAlign="bottom" iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
    </PieChart>
  </ChartContainer>;
}

function Empty({ text }: { text: string }) { return <p className="flex h-56 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">{text}</p>; }

export function OverviewCharts({ revenueRows, collections, leads, owners, today, name, showPeople }: {
  revenueRows: RevRow[]; collections: ChartCollection[]; leads: (ChartLead & { id: string })[]; owners: string[] | null; today: string; name: (id: string) => string; showPeople: boolean;
}) {
  const [win, setWin] = useState<Win>('30');
  const [style] = useDashStyle();
  const report = usesReportCharts(style);
  const since = chartSince(today, win);
  const days = win === 'all' ? 90 : Number(win);
  const daily = dailyRevenue(revenueRows, owners, today, days).map(r => ({ ...r, label: new Date(`${r.day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) }));
  const dailyTotal = daily.reduce((n, r) => n + r.verified, 0);
  const conv = conversionByOwner(leads, since).slice(0, 10).map(r => ({ ...r, who: name(r.owner_id) }));
  const leadSource = Object.fromEntries(leads.map(l => [l.id, l.source]));
  const bySource = collectionBySource(collections, leadSource, owners, since).map(r => ({ ...r, form: r.source === 'other' ? 'Other / volunteer' : sourceLabels[r.source] ?? r.source }));
  const funnel = stageFunnel(leads, stages, since).map(r => ({ ...r, label: stageLabels[r.stage as typeof stages[number]] ?? r.stage }));
  const card = 'dash-card min-w-0 p-4 sm:p-5';
  return <section aria-label="Charts" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-semibold">Charts</h3>
      <div role="group" aria-label="Chart period" className="inline-flex rounded-md border border-border p-0.5 text-xs">
        {(Object.keys(WIN) as Win[]).map(w => <button key={w} type="button" aria-pressed={win === w} onClick={() => setWin(w)} className={`rounded px-2.5 py-1 font-semibold ${win === w ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>{WIN[w]}</button>)}
      </div>
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <div className={`${card} xl:col-span-2`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h4 className="text-sm font-semibold">Revenue by day</h4><p className="text-xs text-muted-foreground">{win === 'all' ? 'Last 90 days' : WIN[win]} · verified {money(dailyTotal)}</p></div>
        {daily.some(r => r.verified || r.unverified) && report ? <ChartContainer config={revConfig} className="mt-3 h-64 w-full">
          <LineChart data={daily} margin={{ left: 4, right: 8 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={16} />
            <YAxis tickLine={false} axisLine={false} width={52} tickFormatter={v => short(Number(v))} />
            <ChartTooltip content={<ChartTooltipContent formatter={(v, k) => <span className="flex w-full justify-between gap-3"><span>{k === 'verified' ? 'Verified' : 'Unverified'}</span><span className="font-semibold tabular-nums">{money(Number(v))}</span></span>} />} />
            <Legend verticalAlign="top" align="right" iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
            <Line type="linear" dataKey="verified" name="Verified" stroke="var(--insight-1)" strokeWidth={2.5} dot={false} />
            <Line type="linear" dataKey="unverified" name="Unverified" stroke="var(--insight-2)" strokeWidth={2.5} dot={false} />
          </LineChart>
        </ChartContainer> : daily.some(r => r.verified || r.unverified) ? <ChartContainer config={revConfig} className="mt-3 h-64 w-full">
          <BarChart data={daily} margin={{ left: 4, right: 4 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={16} />
            <YAxis tickLine={false} axisLine={false} width={52} tickFormatter={v => short(Number(v))} />
            <ChartTooltip content={<ChartTooltipContent formatter={(v, k) => <span className="flex w-full justify-between gap-3"><span>{k === 'verified' ? 'Verified' : 'Unverified'}</span><span className="font-semibold tabular-nums">{money(Number(v))}</span></span>} />} />
            <Bar dataKey="verified" stackId="r" fill="var(--color-verified)" />
            <Bar dataKey="unverified" stackId="r" fill="var(--color-unverified)" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ChartContainer> : <Empty text="No payments in this period yet" />}
        <p className="mt-2 text-xs text-muted-foreground">{report ? 'Dark line = verified (counts as revenue), light line = waiting for a check.' : 'Green = verified (counts as revenue), yellow = waiting for a check.'} Rejected payments are not shown.</p>
      </div>
      {showPeople && <div className={card}>
        <h4 className="text-sm font-semibold">Conversion rate by employee</h4>
        <p className="text-xs text-muted-foreground">Won leads ÷ all leads received in this period (top 10)</p>
        {conv.length ? <ChartContainer config={rateConfig} className="mt-3 w-full" style={{ height: Math.max(160, conv.length * 34) }}>
          <BarChart data={conv} layout="vertical" margin={{ left: 4, right: 24 }}>
            <CartesianGrid horizontal={false} />
            <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tickFormatter={v => `${v}%`} />
            <YAxis type="category" dataKey="who" tickLine={false} axisLine={false} width={110} />
            <ChartTooltip content={<ChartTooltipContent formatter={(_v, _k, item) => { const p = item.payload as { rate: number; won: number; leads: number }; return <span className="tabular-nums">{p.rate}% · {p.won} won of {p.leads}</span>; }} />} />
            <Bar dataKey="rate" fill="var(--color-rate)" radius={[0, 3, 3, 0]} />
          </BarChart>
        </ChartContainer> : <Empty text="No assigned leads in this period" />}
      </div>}
      <div className={card}>
        <h4 className="text-sm font-semibold">Collection by form</h4>
        <p className="text-xs text-muted-foreground">Verified money per form in this period</p>
        {bySource.length && report ? <Donut rows={bySource} nameKey="form" valueKey="amount" format={money} /> : bySource.length ? <ChartContainer config={srcConfig} className="mt-3 w-full" style={{ height: Math.max(160, bySource.length * 38) }}>
          <BarChart data={bySource} layout="vertical" margin={{ left: 4, right: 24 }}>
            <CartesianGrid horizontal={false} />
            <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={v => short(Number(v))} />
            <YAxis type="category" dataKey="form" tickLine={false} axisLine={false} width={130} />
            <ChartTooltip content={<ChartTooltipContent formatter={(_v, _k, item) => { const p = item.payload as { amount: number; payments: number }; return <span className="tabular-nums">{money(p.amount)} · {p.payments} payment{p.payments === 1 ? '' : 's'}</span>; }} />} />
            <Bar dataKey="amount" fill="var(--color-amount)" radius={[0, 3, 3, 0]} />
          </BarChart>
        </ChartContainer> : <Empty text="No verified payments in this period" />}
      </div>
      <div className={`${card} ${showPeople ? 'xl:col-span-2' : ''}`}>
        <h4 className="text-sm font-semibold">{report ? 'Sales pipeline' : 'Lead funnel'}</h4>
        <p className="text-xs text-muted-foreground">Where the leads received in this period stand now</p>
        {funnel.some(r => r.count) && report ? <Donut rows={funnel} nameKey="label" valueKey="count" format={n => `${n} lead${n === 1 ? '' : 's'}`} /> : funnel.some(r => r.count) ? <ChartContainer config={funnelConfig} className="mt-3 h-60 w-full">
          <BarChart data={funnel} layout="vertical" margin={{ left: 4, right: 24 }}>
            <CartesianGrid horizontal={false} />
            <XAxis type="number" tickLine={false} axisLine={false} allowDecimals={false} />
            <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} width={84} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="count" fill="var(--color-count)" radius={[0, 3, 3, 0]} />
          </BarChart>
        </ChartContainer> : <Empty text="No leads in this period" />}
      </div>
    </div>
  </section>;
}
