// CRM Overview charts: pure maths so the pictures always match the cards (tested in charts.test.ts).
import type { RevRow } from './revenue-periods';

const shift = (day: string, n: number) => { const t = new Date(`${day}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

export type DayRevenue = { day: string; verified: number; unverified: number };

/** One bar per day for the last `days` days ending today. Rejected payments are left out. */
export function dailyRevenue(rows: RevRow[], owners: string[] | null, today: string, days = 30): DayRevenue[] {
  const n = Math.max(1, Math.min(366, Math.floor(days)));
  const out = Array.from({ length: n }, (_, i) => ({ day: shift(today, i - n + 1), verified: 0, unverified: 0 }));
  const at = new Map(out.map((r, i) => [r.day, i]));
  for (const r of rows) {
    if (owners && !owners.includes(r.owner_id)) continue;
    const i = at.get(r.collected_on); if (i === undefined) continue;
    const row = out[i]; if (!row) continue;
    const amount = Number(r.amount) || 0;
    if (r.status === 'verified') row.verified += amount;
    else if (r.status === 'unverified') row.unverified += amount;
  }
  return out;
}

export type ChartLead = { owner_id: string | null; stage: string; source: string; created_at: string };
export type OwnerConversion = { owner_id: string; leads: number; won: number; rate: number };

/** Conversion = Won leads ÷ all leads of that employee (unassigned leads skipped), best first. */
export function conversionByOwner(leads: ChartLead[], since = ''): OwnerConversion[] {
  const by = new Map<string, { leads: number; won: number }>();
  for (const l of leads) {
    if (!l.owner_id || (since && l.created_at.slice(0, 10) < since)) continue;
    const v = by.get(l.owner_id) ?? { leads: 0, won: 0 };
    v.leads += 1; if (l.stage === 'won') v.won += 1;
    by.set(l.owner_id, v);
  }
  return [...by.entries()].map(([owner_id, v]) => ({ owner_id, ...v, rate: Math.round((v.won / v.leads) * 100) }))
    .sort((a, b) => b.rate - a.rate || b.won - a.won || b.leads - a.leads);
}

export type ChartCollection = { lead_id: string | null; amount: number | string; status: string; collected_on: string; owner_id: string };
export type SourceCollection = { source: string; amount: number; payments: number };

/** Verified money per form (lead source). Payments without a lead go under "other". */
export function collectionBySource(rows: ChartCollection[], leadSource: Record<string, string>, owners: string[] | null, since = ''): SourceCollection[] {
  const by = new Map<string, SourceCollection>();
  for (const r of rows) {
    if (r.status !== 'verified' || (owners && !owners.includes(r.owner_id)) || (since && r.collected_on < since)) continue;
    const source = (r.lead_id && leadSource[r.lead_id]) || 'other';
    const v = by.get(source) ?? { source, amount: 0, payments: 0 };
    v.amount += Number(r.amount) || 0; v.payments += 1;
    by.set(source, v);
  }
  return [...by.values()].sort((a, b) => b.amount - a.amount);
}

/** Leads per pipeline stage, in pipeline order. */
export function stageFunnel(leads: ChartLead[], order: readonly string[], since = ''): { stage: string; count: number }[] {
  return order.map(stage => ({ stage, count: leads.filter(l => l.stage === stage && (!since || l.created_at.slice(0, 10) >= since)).length }));
}

/** First day of the chosen window ('' = all time). */
export function chartSince(today: string, window: '30' | '90' | 'all'): string {
  return window === 'all' ? '' : shift(today, -(Number(window) - 1));
}
