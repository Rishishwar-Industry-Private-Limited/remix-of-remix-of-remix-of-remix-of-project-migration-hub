/** Pure helpers for the Sales "Ask AI about my team" feature (tested). */
import { z } from 'zod';
export const teamQuestionSchema = z.object({ question: z.string().trim().min(3).max(500), month: z.string().regex(/^\d{4}-\d{2}$/) });
export type RepMetrics = { name: string; role: string; leads: number; won: number; lost: number; open: number; revenue: number; revenueTarget: number; attainmentPct: number | null; conversionPct: number | null; calls: number; overdueFollowUps: number };
type Lead = { owner_id: string | null; stage: string; amount: number | string; created_at: string; updated_at: string; next_follow_up: string | null };
type Activity = { actor_id: string | null; kind: string; created_at: string };
type Target = { owner_id: string; month: string; revenue_target: number | string };
export function repMetrics(id: string, name: string, role: string, month: string, today: string, leads: Lead[], acts: Activity[], targets: Target[]): RepMetrics {
  const mine = leads.filter(l => l.owner_id === id);
  const monthLeads = mine.filter(l => l.created_at.startsWith(month));
  const won = mine.filter(l => l.stage === 'won' && l.updated_at.startsWith(month));
  const lost = mine.filter(l => l.stage === 'lost' && l.updated_at.startsWith(month)).length;
  const revenue = won.reduce((n, l) => n + Number(l.amount || 0), 0);
  const revenueTarget = Number(targets.find(t => t.owner_id === id && t.month.startsWith(month))?.revenue_target ?? 0);
  const closed = won.length + lost;
  return {
    name, role, leads: monthLeads.length, won: won.length, lost, open: mine.filter(l => !['won', 'lost'].includes(l.stage)).length, revenue, revenueTarget,
    attainmentPct: revenueTarget > 0 ? Math.round((revenue / revenueTarget) * 100) : null,
    conversionPct: closed > 0 ? Math.round((won.length / closed) * 100) : null,
    calls: acts.filter(a => a.actor_id === id && a.kind === 'call' && a.created_at.startsWith(month)).length,
    overdueFollowUps: mine.filter(l => l.next_follow_up && l.next_follow_up < today && !['won', 'lost'].includes(l.stage)).length,
  };
}
export const teamAnswerJsonSchema = {
  type: 'object', additionalProperties: false, required: ['summary', 'highlights', 'actions'],
  properties: {
    summary: { type: 'string' },
    highlights: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['label', 'value'], properties: { label: { type: 'string' }, value: { type: 'string' } } } },
    actions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['action', 'who', 'why'], properties: { action: { type: 'string' }, who: { type: 'string' }, why: { type: 'string' } } } },
  },
} as const;
export const teamAnswerSchema = z.object({
  summary: z.string().max(1200),
  highlights: z.array(z.object({ label: z.string().max(80), value: z.string().max(120) })).max(8),
  actions: z.array(z.object({ action: z.string().max(240), who: z.string().max(80), why: z.string().max(240) })).max(6),
});
export type TeamAnswer = z.infer<typeof teamAnswerSchema>;
