// Revenue for today / yesterday / this week (Mon–Sun) / this month, from YYYY-MM-DD dates (IST day strings).
export type RevRow = { owner_id: string; collected_on: string; amount: number | string; status: string };
export type PeriodKey = 'today' | 'yesterday' | 'week' | 'month';
export type PeriodTotal = { key: PeriodKey; verified: number; unverified: number; unverifiedCount: number };

const shift = (day: string, n: number) => { const t = new Date(`${day}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

export function periodRanges(today: string): Record<PeriodKey, [string, string]> {
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const y = shift(today, -1);
  return { today: [today, today], yesterday: [y, y], week: [shift(today, -dow), today], month: [`${today.slice(0, 7)}-01`, today] };
}

/** Rejected payments are left out; unverified are shown separately and never count toward target. */
export function revenuePeriods(rows: RevRow[], owners: string[] | null, today: string): PeriodTotal[] {
  const r = periodRanges(today);
  return (Object.keys(r) as PeriodKey[]).map(key => {
    const [a, b] = r[key];
    const pick = rows.filter(x => (!owners || owners.includes(x.owner_id)) && x.collected_on >= a && x.collected_on <= b);
    const sum = (s: string) => pick.filter(x => x.status === s).reduce((n, x) => n + Number(x.amount), 0);
    return { key, verified: sum('verified'), unverified: sum('unverified'), unverifiedCount: pick.filter(x => x.status === 'unverified').length };
  });
}
