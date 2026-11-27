import { z } from 'zod';

// Volunteer opportunities are added by Admin (table volunteer_opportunities). Volunteers describe their skills and
// availability and the AI picks the best open ones. The model answers with labels (O1, O2…) so it can never
// recommend something that is not on the list.

export const OPPORTUNITY_DAYS = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']] as const;
export type DayKey = (typeof OPPORTUNITY_DAYS)[number][0];
const dayKeys = OPPORTUNITY_DAYS.map(([k]) => k) as [DayKey, ...DayKey[]];

export const OPPORTUNITY_MODES = { in_person: 'In person', online: 'Online', either: 'In person or online' } as const;
export type OpportunityMode = keyof typeof OPPORTUNITY_MODES;
const modeKeys = Object.keys(OPPORTUNITY_MODES) as [OpportunityMode, ...OpportunityMode[]];

export const MAX_AI_OPPORTUNITIES = 40;
export const MAX_PICKS = 3;

export const opportunitySchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  description: z.string(),
  skills: z.array(z.string()),
  place: z.string(),
  mode: z.enum(modeKeys),
  starts_on: z.string().nullable(),
  ends_on: z.string().nullable(),
  days: z.array(z.string()),
  time_slot: z.string(),
  slots: z.number().nullable(),
  status: z.enum(['open', 'closed']),
});
export type Opportunity = z.infer<typeof opportunitySchema>;

/** What a volunteer tells the matcher. */
export const matcherInputSchema = z.object({
  skills: z.string().trim().min(10, 'Describe your skills in at least 10 characters.').max(1500),
  days: z.array(z.enum(dayKeys)).max(7).default([]),
  hours: z.string().trim().max(80).default(''),
  mode: z.enum(modeKeys).default('either'),
});
export type MatcherInput = z.infer<typeof matcherInputSchema>;

/** Open = status open and not finished before today (YYYY-MM-DD). Opportunities without an end date stay open. */
export function isOpenOn(o: Pick<Opportunity, 'status' | 'ends_on'>, today: string) {
  return o.status === 'open' && (!o.ends_on || o.ends_on >= today);
}

/** Days the volunteer can actually work on it; an opportunity with no fixed days fits any day. */
export function sharedDays(opportunityDays: readonly string[], volunteerDays: readonly string[]) {
  if (!opportunityDays.length) return [...volunteerDays];
  return opportunityDays.filter(d => volunteerDays.includes(d));
}

/** A volunteer who only works online cannot do an in-person-only task, and the other way round. */
export function modeFits(opportunity: OpportunityMode, volunteer: OpportunityMode) {
  return opportunity === 'either' || volunteer === 'either' || opportunity === volunteer;
}

export function opportunityLabel(index: number) { return `O${index + 1}`; }

/** Maps the model's labels back to real opportunities: unknown labels dropped, no repeats, at most three. */
export function resolvePicks<T>(picks: readonly { opportunity: string; reason: string }[], list: readonly T[]) {
  const out: { item: T; reason: string }[] = [];
  const seen = new Set<number>();
  for (const p of picks) {
    const m = /^O(\d+)$/.exec(p.opportunity.trim());
    if (!m) continue;
    const i = Number(m[1]) - 1;
    const item = list[i];
    if (item === undefined || seen.has(i)) continue;
    seen.add(i);
    out.push({ item, reason: p.reason.trim().slice(0, 400) });
    if (out.length === MAX_PICKS) break;
  }
  return out;
}

export const matchJsonSchema = {
  type: 'object', additionalProperties: false, required: ['summary', 'picks'],
  properties: {
    summary: { type: 'string' },
    picks: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['opportunity', 'reason'], properties: { opportunity: { type: 'string' }, reason: { type: 'string' } } },
    },
  },
} as const;

export const matchAnswerSchema = z.object({
  summary: z.string(),
  picks: z.array(z.object({ opportunity: z.string(), reason: z.string() })),
});

/** Admin form check: returns the first problem, or null when the opportunity can be saved. */
export function opportunityDraftProblem(d: { title: string; starts_on: string; ends_on: string; slots: string }) {
  if (d.title.trim().length < 3) return 'Write a title of at least 3 characters.';
  if (d.title.trim().length > 120) return 'Keep the title under 120 characters.';
  if (d.starts_on && d.ends_on && d.ends_on < d.starts_on) return 'The end date cannot be before the start date.';
  if (d.slots.trim() && !(Number.isInteger(Number(d.slots)) && Number(d.slots) > 0)) return 'Volunteers needed must be a whole number above 0.';
  return null;
}

/** "a, b ,, c" → ['a','b','c'] (max 12 skills, each up to 40 characters). */
export function parseSkills(text: string) {
  return Array.from(new Set(text.split(',').map(s => s.trim().slice(0, 40)).filter(Boolean))).slice(0, 12);
}

export function formatDateRange(starts: string | null, ends: string | null) {
  const f = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  if (starts && ends) return starts === ends ? f(starts) : `${f(starts)} – ${f(ends)}`;
  if (starts) return `From ${f(starts)}`;
  if (ends) return `Until ${f(ends)}`;
  return 'Ongoing';
}
