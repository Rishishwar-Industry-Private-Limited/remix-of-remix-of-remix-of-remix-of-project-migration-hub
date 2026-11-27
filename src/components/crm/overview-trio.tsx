import { Children, type CSSProperties, type ReactNode } from 'react';

/**
 * One panel holding up to three Overview sections side by side (Today Team Revenue | Revenue | My Team Highlights),
 * with a divider line between them. On smaller screens the sections stack with a line between each.
 */
export function OverviewTrio({ children, label = 'Today at a glance' }: { children: ReactNode; label?: string }) {
  const cols = Children.toArray(children).filter(Boolean);
  if (!cols.length) return null;
  const grid = cols.length >= 3 ? 'xl:grid-cols-3 xl:divide-x xl:divide-y-0' : cols.length === 2 ? 'lg:grid-cols-2 lg:divide-x lg:divide-y-0' : '';
  return <section aria-label={label} className={`dash-card dash-trio grid divide-y divide-border overflow-hidden ${grid}`}>
    {cols.map((c, i) => <div key={i} className="min-w-0 p-4 sm:p-5">{c}</div>)}
  </section>;
}

/** Shared heading for each Overview section so all three line up. */
export function TrioHeading({ title, note, action }: { title: string; note?: ReactNode; action?: ReactNode }) {
  return <div className="mb-3 flex min-h-11 items-start justify-between gap-2">
    <div className="min-w-0"><h3 className="text-base font-semibold leading-tight">{title}</h3>{note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}</div>
    {action && <div className="shrink-0">{action}</div>}
  </div>;
}

/** One number tile; every Overview tile uses the same label / value / note sizes. */
export function StatTile({ label, value, note, extra, onClick }: { label: string; value: ReactNode; note?: ReactNode; extra?: ReactNode; onClick?: (() => void) | undefined }) {
  const len = typeof value === 'string' || typeof value === 'number' ? String(value).length : 8;
  const body = <><p className="dash-stat-label">{label}</p><p className="dash-stat-value" style={{ '--len': Math.max(len, 8) } as CSSProperties}>{value}</p>{note && <p className="dash-stat-note">{note}</p>}{extra}</>;
  return onClick
    ? <button type="button" onClick={onClick} className="dash-tile">{body}</button>
    : <div className="dash-tile">{body}</div>;
}
