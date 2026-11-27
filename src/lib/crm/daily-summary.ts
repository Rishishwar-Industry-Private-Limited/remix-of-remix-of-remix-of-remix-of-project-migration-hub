import { z } from 'zod';
import { isSalesManager } from './salary-target';

/** Only sales managers (BDM, ASM, SM, SSM) and admins see the daily team collection summary. */
export const canSeeDailySummary = (role: string | null | undefined) => role === 'admin' || isSalesManager(role ?? '');

type Row = { owner_id: string; amount: number | string; status: string; mode: string; collected_on: string };
export type MemberStat = { name: string; role: string; verified: number; unverified: number; count: number };
export type DailyStats = { date: string; verified: number; unverified: number; rejected: number; count: number; activeSellers: number; teamSize: number; byMode: Record<string, number>; members: MemberStat[]; yesterdayVerified: number };

/** Totals for one day from collection rows already limited to the team. No customer names, phones or references. */
export function buildDailyStats(rows: Row[], date: string, yesterday: string, team: { id: string; name: string; role: string }[]): DailyStats {
  const ids = new Set(team.map(t => t.id));
  const day = rows.filter(r => ids.has(r.owner_id) && r.collected_on === date);
  const amt = (r: Row) => Number(r.amount) || 0;
  const sum = (list: Row[], s: string) => list.filter(r => r.status === s).reduce((n, r) => n + amt(r), 0);
  const byMode: Record<string, number> = {};
  for (const r of day) if (r.status !== 'rejected') byMode[r.mode || 'other'] = (byMode[r.mode || 'other'] ?? 0) + amt(r);
  const members = team.map(t => { const mine = day.filter(r => r.owner_id === t.id); return { name: t.name, role: t.role, verified: sum(mine, 'verified'), unverified: sum(mine, 'unverified'), count: mine.length }; })
    .filter(m => m.count > 0).sort((a, b) => b.verified + b.unverified - (a.verified + a.unverified));
  return { date, verified: sum(day, 'verified'), unverified: sum(day, 'unverified'), rejected: sum(day, 'rejected'), count: day.length,
    activeSellers: members.length, teamSize: team.length, byMode, members,
    yesterdayVerified: sum(rows.filter(r => ids.has(r.owner_id) && r.collected_on === yesterday), 'verified') };
}

export const dailySummaryResultSchema = z.object({ headline: z.string(), summary: z.string(), action: z.string() });
export type DailySummaryResult = z.infer<typeof dailySummaryResultSchema>;
export const dailySummaryJsonSchema = {
  type: 'object', additionalProperties: false, required: ['headline', 'summary', 'action'],
  properties: { headline: { type: 'string' }, summary: { type: 'string' }, action: { type: 'string' } },
} as const;
