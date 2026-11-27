// Marketing Department (RSMMS) rules shared by every marketing screen. Browser-safe and tested in rules.test.ts.

export const platforms = [
  { key: 'facebook', label: 'Facebook', limit: 63206 },
  { key: 'instagram', label: 'Instagram', limit: 2200 },
  { key: 'linkedin', label: 'LinkedIn', limit: 3000 },
  { key: 'x', label: 'X (Twitter)', limit: 280 },
  { key: 'youtube_shorts', label: 'YouTube Shorts', limit: 5000 },
  { key: 'google_business', label: 'Google Business Profile', limit: 1500 },
] as const;
export type PlatformKey = (typeof platforms)[number]['key'];
export const platformLabel = (k: string) => platforms.find(p => p.key === k)?.label ?? k;

export const slotCategories = [
  { key: 'case_study', label: 'Case study' }, { key: 'service_highlight', label: 'Service highlight' }, { key: 'reel', label: 'Reel / video' },
  { key: 'testimonial', label: 'Testimonial' }, { key: 'programme', label: 'Programme promotion' }, { key: 'educational', label: 'Tips / educational' },
  { key: 'event', label: 'Event / festival' }, { key: 'post', label: 'General post' },
] as const;
export const categoryLabel = (k: string) => slotCategories.find(c => c.key === k)?.label ?? k;

export type PostStatus = 'draft' | 'submitted' | 'revision' | 'approved' | 'rejected' | 'published';
export const postStatusLabels: Record<PostStatus, string> = { draft: 'Draft', submitted: 'Waiting for approval', revision: 'Changes requested', approved: 'Approved', rejected: 'Rejected', published: 'Published' };
export const postStatusTone: Record<PostStatus, 'muted' | 'warning' | 'danger' | 'success' | 'info'> = { draft: 'muted', submitted: 'warning', revision: 'danger', approved: 'success', rejected: 'muted', published: 'info' };

/** Calendar colour of a day slot: grey = empty, yellow = draft submitted, green = approved, blue = scheduled, published = done. */
export type SlotStatus = 'empty' | 'draft' | 'approved' | 'scheduled' | 'published';
export const slotStatusLabels: Record<SlotStatus, string> = { empty: 'Empty', draft: 'Draft submitted', approved: 'Manager approved', scheduled: 'Scheduled', published: 'Published' };

/** The most advanced post decides the slot colour; rejected posts do not fill a slot. */
export function slotStatus(posts: { status: string; scheduled_at?: string | null }[]): SlotStatus {
  const live = posts.filter(p => p.status !== 'rejected');
  if (live.some(p => p.status === 'published')) return 'published';
  const approved = live.filter(p => p.status === 'approved');
  if (approved.some(p => p.scheduled_at)) return 'scheduled';
  if (approved.length) return 'approved';
  if (live.length) return 'draft';
  return 'empty';
}

/** Characters over the platform limit (0 when it fits). */
export function overLimit(platform: string, text: string): number {
  const p = platforms.find(x => x.key === platform);
  return p ? Math.max(0, text.length - p.limit) : 0;
}

/** Caption actually used on a platform: its own variant when written, otherwise the main caption + hashtags. */
export function captionFor(post: { caption: string; hashtags: string; variants: unknown }, platform: string): string {
  const v = (post.variants && typeof post.variants === 'object' ? (post.variants as Record<string, { caption?: string; hashtags?: string }>)[platform] : undefined);
  const caption = v?.caption?.trim() ? v.caption : post.caption;
  const tags = v?.hashtags?.trim() ? v.hashtags : post.hashtags;
  return [caption.trim(), tags.trim()].filter(Boolean).join('\n\n');
}

/** Hours a submitted post may wait before the manager's alert turns red. */
export const APPROVAL_SLA_HOURS = 24;
/** Time left for the manager to decide (negative = overdue), in whole minutes. */
export function approvalMinutesLeft(submittedAt: string, now: Date = new Date()): number {
  return Math.round((new Date(submittedAt).getTime() + APPROVAL_SLA_HOURS * 3_600_000 - now.getTime()) / 60_000);
}
export function countdownText(minutes: number): string {
  const m = Math.abs(minutes); const h = Math.floor(m / 60); const r = m % 60;
  const t = h ? `${h}h ${r}m` : `${r}m`;
  return minutes < 0 ? `${t} overdue` : `${t} left`;
}

/** YYYY-MM-DD helpers that never shift with the browser's time zone. */
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
export const monthStart = (day: string) => `${day.slice(0, 7)}-01`;
export function addDays(day: string, n: number): string { const [y, m, d] = day.split('-').map(Number) as [number, number, number]; return iso(y, m - 1, d + n); }
export function addMonths(day: string, n: number): string { const [y, m] = day.split('-').map(Number) as [number, number]; return iso(y, m - 1 + n, 1); }
export function daysInMonth(day: string): number { const [y, m] = day.split('-').map(Number) as [number, number]; return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
/** 0 = Monday … 6 = Sunday. */
export function weekdayMon(day: string): number { const [y, m, d] = day.split('-').map(Number) as [number, number, number]; return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; }
export const weekStart = (day: string) => addDays(day, -weekdayMon(day));
export const weekDays = (day: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(day), i));
/** Month grid from the Monday on/before the 1st to the Sunday on/after the last day; null cells fall outside the month. */
export function monthGrid(day: string): (string | null)[] {
  const first = monthStart(day); const lead = weekdayMon(first); const n = daysInMonth(first);
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** Campaign numbers: cost per lead and return on ad spend from verified revenue only. */
export function campaignMetrics(c: { spend: number; budget: number; target_leads: number }, r: { leads: number; won: number; revenue: number }) {
  const spend = Number(c.spend) || 0;
  return {
    costPerLead: r.leads > 0 ? Math.round((spend / r.leads) * 100) / 100 : null,
    roas: spend > 0 ? Math.round((r.revenue / spend) * 100) / 100 : null,
    budgetUsedPct: c.budget > 0 ? Math.round((spend / c.budget) * 100) : null,
    leadTargetPct: c.target_leads > 0 ? Math.round((r.leads / c.target_leads) * 100) : null,
    conversionPct: r.leads > 0 ? Math.round((r.won / r.leads) * 100) : null,
  };
}

/** 1★ and 2★ reviews open a Support ticket automatically (the database trigger uses the same limit). */
export const LOW_RATING_MAX = 2;
export const opensSupportTicket = (rating: number) => rating >= 1 && rating <= LOW_RATING_MAX;

/** Footer lines printed on a branded field poster. Missing details are left out instead of printing blanks. */
export function posterFooter(b: { name: string; mobile: string; code: string }): string[] {
  return [b.name.trim(), b.mobile.trim() ? `Call / WhatsApp: ${b.mobile.trim()}` : '', b.code.trim() ? `Referral code: ${b.code.trim().toUpperCase()}` : ''].filter(Boolean);
}

/** Who can do what in the Marketing dashboard (the database re-checks every action). */
export type MarketingAccess = { manager: boolean; staff: boolean; team: boolean };
export const canPlanCalendar = (a: MarketingAccess) => a.manager;
export const canClaimSlots = (a: MarketingAccess) => a.staff;
export const canApprove = (a: MarketingAccess) => a.manager;
export const canManageCompetitors = (a: MarketingAccess) => a.manager;
export const canUploadPosters = (a: MarketingAccess) => a.staff;
export const canLogReviews = (a: MarketingAccess) => a.staff;
