// "My Team Highlights" on the CRM Overview: what each team member did today, built only from the
// getCrm rows the viewer may already see (own / team / all for admin).
export type HighlightInput = {
  ids: string[]; today: string; name: (id: string) => string;
  collections: { owner_id: string; amount: number | string; status: string; collected_on: string; created_at?: string }[];
  leads: { owner_id: string | null; stage: string; title: string; created_at: string; updated_at: string }[];
  activities: { owner_id: string; kind: string; created_at: string }[];
};
export type Highlight = { who: string; text: string; tone: 'success' | 'warning' | 'info'; at: string };

const istDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(iso));
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export function teamHighlights(x: HighlightInput, limit = 8): Highlight[] {
  const mine = new Set(x.ids); const out: Highlight[] = [];
  for (const id of x.ids) {
    const cols = x.collections.filter(c => c.owner_id === id && c.collected_on === x.today && c.status !== 'rejected');
    const verified = cols.filter(c => c.status === 'verified').reduce((n, c) => n + Number(c.amount), 0);
    const waiting = cols.filter(c => c.status === 'unverified').reduce((n, c) => n + Number(c.amount), 0);
    const at = cols.map(c => c.created_at ?? `${c.collected_on}T00:00:00Z`).sort().at(-1) ?? '';
    if (verified > 0) out.push({ who: x.name(id), text: `collected ${inr(verified)} verified today`, tone: 'success', at });
    if (waiting > 0) out.push({ who: x.name(id), text: `recorded ${inr(waiting)} — waiting for Accounts check`, tone: 'warning', at });
    const calls = x.activities.filter(a => a.owner_id === id && a.kind === 'call' && istDay(a.created_at) === x.today);
    if (calls.length) out.push({ who: x.name(id), text: `made ${calls.length} call${calls.length === 1 ? '' : 's'} today`, tone: 'info', at: calls.map(a => a.created_at).sort().at(-1)! });
    const fresh = x.leads.filter(l => l.owner_id === id && istDay(l.created_at) === x.today);
    if (fresh.length) out.push({ who: x.name(id), text: `got ${fresh.length} new lead${fresh.length === 1 ? '' : 's'} today`, tone: 'info', at: fresh.map(l => l.created_at).sort().at(-1)! });
  }
  for (const l of x.leads) if (l.owner_id && mine.has(l.owner_id) && l.stage === 'won' && istDay(l.updated_at) === x.today)
    out.push({ who: x.name(l.owner_id), text: `won “${l.title}”`, tone: 'success', at: l.updated_at });
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
