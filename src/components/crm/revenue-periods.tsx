// Overview revenue: today / yesterday / this week / this month, as cards or clock dials (each user picks, saved on this device).
import { useEffect, useState } from 'react';
import { periodRanges, revenuePeriods, type PeriodKey, type RevRow } from '@/lib/crm/revenue-periods';
import { StatTile, TrioHeading } from './overview-trio';

const LABEL: Record<PeriodKey, string> = { today: 'Today revenue', yesterday: 'Yesterday revenue', week: 'This week revenue', month: 'This month revenue' };
const SHORT: Record<PeriodKey, string> = { today: 'Today', yesterday: 'Yesterday', week: 'This week', month: 'This month' };
const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
type Style = 'cards' | 'clock';
const KEY = 'riloyd-revenue-style';

export function RevenuePeriods({ rows, owners, today, onOpen, gridClass = 'sm:grid-cols-2 xl:grid-cols-4' }: { rows: RevRow[]; owners: string[] | null; today: string; onOpen?: (label: string, from: string, to: string) => void; gridClass?: string }) {
  const ranges = periodRanges(today);
  const open = (k: PeriodKey) => onOpen?.(LABEL[k], ranges[k][0], ranges[k][1]);
  const [style, setStyle] = useState<Style>('cards');
  useEffect(() => { const s = localStorage.getItem(KEY); if (s === 'clock' || s === 'cards') setStyle(s); }, []);
  const pick = (s: Style) => { setStyle(s); localStorage.setItem(KEY, s); };
  const data = revenuePeriods(rows, owners, today);
  const max = Math.max(1, ...data.map(p => p.verified + p.unverified));
  return <div aria-label="Revenue">
    <TrioHeading title="Revenue" note="Verified money · tap for the list" action={
      <div role="group" aria-label="Display style" className="inline-flex rounded-md border border-border p-0.5 text-xs">
        {(['cards', 'clock'] as Style[]).map(s => <button key={s} type="button" aria-pressed={style === s} onClick={() => pick(s)} className={`rounded px-2.5 py-1 font-semibold ${style === s ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>{s === 'cards' ? 'Cards' : 'Clock'}</button>)}
      </div>} />
    <div className={`grid gap-3 ${gridClass}`}>
      {data.map(p => {
        const total = p.verified + p.unverified;
        const unv = <p className="dash-stat-note mt-1.5 flex items-start gap-1.5"><span aria-hidden="true" className="mt-1 size-2 shrink-0 rounded-full bg-[var(--dash-warning)]" /><span className="min-w-0">{money(p.unverified)} unverified · {p.unverifiedCount}</span></p>;
        if (style === 'cards') return <StatTile key={p.key} label={SHORT[p.key]} value={money(p.verified)} note="Verified" extra={unv} onClick={() => open(p.key)} />;
        const C = 2 * Math.PI * 42, vf = p.verified / max, uf = p.unverified / max;
        return <button type="button" key={p.key} onClick={() => open(p.key)} className="dash-tile flex flex-col items-center text-center">
          <svg viewBox="0 0 100 100" className="size-20 sm:size-24" aria-hidden="true">
            <circle cx="50" cy="50" r="42" fill="none" stroke="var(--muted)" strokeWidth="8" />
            {Array.from({ length: 12 }, (_, i) => <line key={i} x1="50" y1="4" x2="50" y2="9" stroke="var(--border)" strokeWidth="1.5" transform={`rotate(${i * 30} 50 50)`} />)}
            <circle cx="50" cy="50" r="42" fill="none" stroke="var(--dash-success)" strokeWidth="8" strokeDasharray={`${vf * C} ${C}`} transform="rotate(-90 50 50)" strokeLinecap="round" />
            <circle cx="50" cy="50" r="42" fill="none" stroke="var(--dash-warning)" strokeWidth="8" strokeDasharray={`${uf * C} ${C}`} strokeDashoffset={-vf * C} transform="rotate(-90 50 50)" />
            <line x1="50" y1="50" x2="50" y2="18" stroke="var(--foreground)" strokeWidth="2" strokeLinecap="round" transform={`rotate(${(total / max) * 360} 50 50)`} />
            <circle cx="50" cy="50" r="3" fill="var(--foreground)" />
          </svg>
          <p className="dash-stat-label mt-2">{SHORT[p.key]}</p>
          <p className="dash-stat-value">{money(p.verified)}</p>{unv}
        </button>;
      })}
    </div>
  </div>;
}
