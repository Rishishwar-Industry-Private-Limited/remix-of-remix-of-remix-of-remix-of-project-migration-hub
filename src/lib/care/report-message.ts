// The WhatsApp text of an employee's daily work report (evening 7 PM and night 11:59 PM editions). Browser-safe, tested.
export type ReportSummary = { open_minutes?: number; active_minutes?: number; leads_created?: number; calls_logged?: number; tasks_done?: number; collections_recorded?: number; verified_amount?: number };
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export function reportMessage(name: string, day: string, edition: 'evening' | 'night', s: ReportSummary) {
  const n = (v: number | undefined) => Math.max(0, Number(v ?? 0));
  return [
    `RILOYD daily work report — ${edition === 'evening' ? 'till 7 PM' : 'full day'} (${day})`,
    `Name: ${name || 'Employee'}`,
    `Dashboard open: ${hm(n(s.open_minutes))} · Active: ${hm(n(s.active_minutes))}`,
    `New leads: ${n(s.leads_created)} · Calls logged: ${n(s.calls_logged)} · Tasks done: ${n(s.tasks_done)}`,
    `Payments recorded: ${n(s.collections_recorded)} · Verified: ${inr(n(s.verified_amount))}`,
    'Time is an estimate from the open dashboard tab.',
  ].join('\n');
}
