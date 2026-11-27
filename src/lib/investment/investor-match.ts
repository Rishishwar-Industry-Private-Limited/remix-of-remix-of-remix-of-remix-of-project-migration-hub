import { z } from 'zod';

export const MAX_MATCH_INVESTORS = 60;
export const MAX_MATCH_PICKS = 5;

export const startupInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  sector: z.string().trim().min(2).max(80),
  stage: z.string().trim().min(2).max(60),
  city: z.string().trim().max(80).default(''),
  amount: z.number().positive().max(1e12),
  instrument: z.string().trim().max(60).default(''),
  revenue: z.string().trim().max(120).default(''),
  pitch: z.string().trim().min(20).max(2000),
  useOfFunds: z.string().trim().max(800).default(''),
});
export type StartupInput = z.infer<typeof startupInputSchema>;

export function investorLabel(i: number) { return `I${i + 1}`; }

/** True when the asked amount sits inside the investor's ticket range (0 = no limit). */
export function ticketFits(amount: number, min: number, max: number) {
  return (min <= 0 || amount >= min) && (max <= 0 || amount <= max);
}

/** Maps model labels back to investors: unknown labels dropped, no repeats, scores clamped 0-100, best first, at most five. */
export function resolveInvestorPicks<T>(picks: readonly { investor: string; score: number; reasons: string[]; concerns: string }[], list: readonly T[]) {
  const out: { item: T; score: number; reasons: string[]; concerns: string }[] = [];
  const seen = new Set<number>();
  for (const p of picks) {
    const m = /^I(\d+)$/.exec(p.investor.trim());
    if (!m) continue;
    const i = Number(m[1]) - 1;
    if (i < 0 || i >= list.length || seen.has(i)) continue;
    seen.add(i);
    out.push({ item: list[i] as T, score: Math.max(0, Math.min(100, Math.round(p.score))), reasons: p.reasons.slice(0, 4).map(r => r.slice(0, 240)), concerns: p.concerns.slice(0, 240) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, MAX_MATCH_PICKS);
}

export const investorMatchJsonSchema = {
  type: 'object', additionalProperties: false, required: ['summary', 'picks'],
  properties: {
    summary: { type: 'string' },
    picks: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['investor', 'score', 'reasons', 'concerns'],
      properties: { investor: { type: 'string' }, score: { type: 'number' }, reasons: { type: 'array', items: { type: 'string' } }, concerns: { type: 'string' } } } },
  },
} as const;

export const investorMatchAnswerSchema = z.object({
  summary: z.string(),
  picks: z.array(z.object({ investor: z.string(), score: z.number(), reasons: z.array(z.string()), concerns: z.string() })),
});
