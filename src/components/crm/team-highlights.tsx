import { teamHighlights, type HighlightInput } from '@/lib/crm/team-highlights';
import { TrioHeading } from './overview-trio';

/** Right Overview column: who in the team did what today (collections, Won deals, calls, new leads). */
export function TeamHighlights({ input, title }: { input: HighlightInput; title: string }) {
  const items = teamHighlights(input);
  const dot = { success: 'bg-[var(--dash-success)]', warning: 'bg-[var(--dash-warning)]', info: 'bg-primary' } as const;
  return <div aria-label={title}>
    <TrioHeading title={title} note="Today's updates, newest first" />
    {!items.length ? <p className="dash-tile py-6 text-center text-sm text-muted-foreground">No updates from the team yet today.</p> :
      <ol className="dash-side-scroll max-h-[28rem] space-y-1 overflow-y-auto pr-1">{items.map((h, i) => <li key={i} className="flex gap-3 rounded-lg px-2 py-2 text-sm hover:bg-muted/60">
        <span aria-hidden="true" className={`mt-1.5 size-2.5 shrink-0 rounded-full ${dot[h.tone]}`} />
        <p className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]"><span className="font-semibold">{h.who}</span> {h.text}</p>
        {h.at && <time className="shrink-0 pt-0.5 text-[11px] tabular-nums text-muted-foreground">{new Date(h.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</time>}
      </li>)}</ol>}
  </div>;
}
