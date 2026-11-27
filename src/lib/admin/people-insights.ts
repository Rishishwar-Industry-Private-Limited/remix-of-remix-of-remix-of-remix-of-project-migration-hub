// Browser-safe maths for the My Investors / Mentors / Startups dashboards.
export const INACTIVE_DAYS = 30;

export function countBy<T>(items: T[], key: (t: T) => string | string[] | null | undefined): { label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const it of items) {
    const k = key(it);
    const keys = Array.isArray(k) ? k : [k];
    for (const raw of keys) { const l = (raw ?? "").toString().trim() || "Not set"; m.set(l, (m.get(l) ?? 0) + 1); }
  }
  return [...m.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function isInactive(lastActivity: string | null | undefined, now = new Date()): boolean {
  if (!lastActivity) return true;
  return now.getTime() - new Date(lastActivity).getTime() > INACTIVE_DAYS * 86_400_000;
}

/** Investor score 0-100: bids 10 each (max 40), closed deals 20 each (max 40), active in last 30 days 20. */
export function investorScore(bids: number, closed: number, active: boolean): number {
  return Math.min(40, bids * 10) + Math.min(40, closed * 20) + (active ? 20 : 0);
}

/** Mentor score 0-100: completion share 50, average rating (out of 5) 50. */
export function mentorScore(completed: number, total: number, avgRating: number | null): number {
  const completion = total > 0 ? (completed / total) * 50 : 0;
  const rating = avgRating ? (Math.min(5, avgRating) / 5) * 50 : 0;
  return Math.round(completion + rating);
}

export function average(values: (number | null | undefined)[]): number | null {
  const v = values.filter((x): x is number => typeof x === "number");
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export type Mapping = { person_id: string; rm_user_id: string | null; bde_user_id: string | null };
/** How many people each staff member looks after (as RM or BDE). */
export function workload(maps: Mapping[]): Map<string, { rm: number; bde: number }> {
  const w = new Map<string, { rm: number; bde: number }>();
  for (const m of maps) {
    if (m.rm_user_id) { const e = w.get(m.rm_user_id) ?? { rm: 0, bde: 0 }; e.rm++; w.set(m.rm_user_id, e); }
    if (m.bde_user_id) { const e = w.get(m.bde_user_id) ?? { rm: 0, bde: 0 }; e.bde++; w.set(m.bde_user_id, e); }
  }
  return w;
}
