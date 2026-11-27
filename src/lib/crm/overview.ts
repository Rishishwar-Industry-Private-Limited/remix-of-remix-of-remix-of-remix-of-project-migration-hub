import type { RevRow } from './revenue-periods';
import { periodRanges } from './revenue-periods';
import type { UnassignedPayment, VolunteerRevenueRow } from './incentives';

/** Compare timestamped records with the same India calendar used for collection dates. */
export function indiaDay(timestamp: string | null) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date);
}

export type PendingFormPayment = { lead_id: string; owner_id: string | null; amount: number; collected_on: string; reference: string };
/** Revenue rows for the period cards; form payments still waiting for Accounts count as unverified (unassigned ones only in company totals). */
export function overviewRevenueRows(collections: RevRow[], volunteers: VolunteerRevenueRow[] | null, unassigned: UnassignedPayment[], company: boolean, pendingForms: PendingFormPayment[] = []): RevRow[] {
  return [...collections, ...pendingForms.filter(p => p.owner_id || company).map(p => ({ owner_id: p.owner_id ?? '', collected_on: p.collected_on, amount: p.amount, status: 'unverified' })), ...(volunteers ?? []).map(r => ({ owner_id: r.employee_id, collected_on: r.day, amount: r.revenue, status: 'verified' })),
    ...(company ? unassigned.map(r => ({ owner_id: '', collected_on: r.paid_on, amount: r.amount, status: 'verified' })) : [])];
}

export type SupportOverviewRow = {
  id: string; enquiry_lead_id: string | null; created_at: string; status: string;
  first_response_at: string | null; resolved_at: string | null;
};

export function supportOverview(rows: SupportOverviewRow[], today: string) {
  const yesterday = periodRanges(today).yesterday[0];
  const active = rows.filter(r => !['resolved', 'closed'].includes(r.status));
  return {
    today: rows.filter(r => indiaDay(r.created_at) === today).length,
    yesterday: rows.filter(r => indiaDay(r.created_at) === yesterday).length,
    open: active.length,
    inProgress: rows.filter(r => r.status === 'in_progress').length,
    resolvedToday: rows.filter(r => ['resolved', 'closed'].includes(r.status) && indiaDay(r.resolved_at) === today).length,
    contactPending: active.filter(r => !r.first_response_at).length,
  };
}

export type FormLead = { id: string; source: string; created_at: string };
export function formOverview(leads: FormLead[], tickets: SupportOverviewRow[] | null, today: string, sources: string[]) {
  const yesterday = periodRanges(today).yesterday[0];
  return sources.map(source => {
    const rows = leads.filter(l => l.source === source);
    const ids = new Set(rows.map(l => l.id));
    const linked = tickets?.filter(t => t.enquiry_lead_id && ids.has(t.enquiry_lead_id)) ?? [];
    const contacted = new Set(linked.filter(t => t.first_response_at).map(t => t.enquiry_lead_id));
    const pending = new Set(linked.filter(t => !t.first_response_at && !['resolved', 'closed'].includes(t.status)).map(t => t.enquiry_lead_id));
    for (const id of contacted) pending.delete(id);
    return { source, total: rows.length, today: rows.filter(l => indiaDay(l.created_at) === today).length,
      yesterday: rows.filter(l => indiaDay(l.created_at) === yesterday).length,
      contacted: tickets === null ? null : contacted.size, pending: tickets === null ? null : pending.size,
      tracked: new Set(linked.map(t => t.enquiry_lead_id)).size };
  });
}

export function volunteerOverview(rows: { status: string; created_at: string }[], today: string) {
  const yesterday = periodRanges(today).yesterday[0];
  return { total: rows.length, active: rows.filter(r => r.status === 'active').length,
    today: rows.filter(r => indiaDay(r.created_at) === today).length,
    yesterday: rows.filter(r => indiaDay(r.created_at) === yesterday).length };
}
/** Shared custom date filter for the overview: inclusive YYYY-MM-DD bounds; an empty bound is open. */
export function inDayRange(day: string, from: string, to: string) {
  if (!day) return false;
  return (!from || day >= from) && (!to || day <= to);
}
export function validRange(from: string, to: string) { return Boolean(from && to && from <= to); }
