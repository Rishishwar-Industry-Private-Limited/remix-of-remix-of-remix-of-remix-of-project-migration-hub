import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '../ui/button';
import { getDailyCollectionSummary } from '@/lib/crm/daily-summary.functions';
import type { DailyStats, DailySummaryResult } from '@/lib/crm/daily-summary';
import { money } from './sales-money';
import { StatTile, TrioHeading } from './overview-trio';

export type MiniCard = { label: string; value: string | number; note?: string; onClick?: () => void };
/** One overview tile — same label / number sizes as the Revenue tiles so every Overview column reads alike. */
export function MiniStatCard({ label, value, note, onClick }: MiniCard) {
  return <StatTile label={label} value={value} note={note} onClick={onClick} />;
}

type ViewProps = { stats: DailyStats | null; ai: DailySummaryResult | null; err: string | null; busy: boolean; onAi: () => void; extra?: MiniCard[] };

/** Display part of the Today Team Revenue column (kept separate so it can be shown with any numbers). */
export function TodayTeamRevenueView({ stats, ai, err, busy, onAi, extra = [] }: ViewProps) {
  return <div aria-label="Today Team Revenue">
    <TrioHeading title="Today Team Revenue" note={`${stats?.date ?? '…'} · only your team`}
      action={<Button size="sm" variant="outline" onClick={onAi} disabled={busy} title="Short AI summary of today" aria-label={ai ? 'Refresh AI summary' : 'AI summary'}>{busy ? <RefreshCw className="size-4 animate-spin" /> : <Sparkles className="size-4" />}<span className="hidden 2xl:inline">{ai ? 'Refresh AI' : 'AI summary'}</span><span className="2xl:hidden">AI</span></Button>} />
    <div className="grid grid-cols-2 gap-3">
      <MiniStatCard label="Verified" value={stats ? money(stats.verified) : '…'} note="Counts toward target" />
      <MiniStatCard label="Accounts check" value={stats ? money(stats.unverified) : '…'} note="Not counted yet" />
      <MiniStatCard label="Yesterday verified" value={stats ? money(stats.yesterdayVerified) : '…'} />
      <MiniStatCard label="Collecting today" value={stats ? `${stats.activeSellers} / ${stats.teamSize}` : '…'} note="With a collection" />
      {extra.map(c => <MiniStatCard key={c.label} {...c} />)}
    </div>
    {ai && <div className="dash-tile mt-3 text-sm"><p className="font-semibold">{ai.headline}</p><p className="mt-1">{ai.summary}</p><p className="mt-2 font-medium text-primary">Do today: {ai.action}</p></div>}
    {err && <p className="mt-3 text-sm text-destructive">{err}</p>}
  </div>;
}

/** Manager-only column: today's team revenue as tiles (two per row), more tiles below, plus a short AI briefing on demand. */
export function DailySummaryCard({ extra = [] }: { extra?: MiniCard[] }) {
  const run = useServerFn(getDailyCollectionSummary);
  const [stats, setStats] = useState<DailyStats | null>(null);
  const [ai, setAi] = useState<DailySummaryResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async (withAi: boolean) => {
    setBusy(true); setErr(null);
    try { const r = await run({ data: { withAi } }); setStats(r.stats); if (withAi) { setAi(r.result); setErr(r.error); } }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not load the summary.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <TodayTeamRevenueView stats={stats} ai={ai} err={err} busy={busy} onAi={() => void load(true)} extra={extra} />;
}
