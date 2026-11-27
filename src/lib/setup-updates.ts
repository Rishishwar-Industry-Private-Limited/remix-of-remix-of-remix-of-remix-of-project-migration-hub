// The 19 Nov 2026 SQL updates and the database objects that prove each one was run.
export const sqlUpdates = [
  { name: 'Part 1 — payments, auto-Won, lead assign/delete', file: 'riloyd-19nov-part-1-payments-won-leads.sql',
    functions: ['crm_admin_delete_lead', 'crm_lead_try_win', 'crm_form_payment_sync', 'payment_txn_entries'],
    triggers: ['collection_won', 'edu_payment_to_crm', 'programme_payment_to_crm', 'lead_owner_payment'] },
  { name: 'Part 2 — New-record alerts', file: 'riloyd-19nov-part-2-new-alerts.sql',
    functions: ['notify_new_lead', 'notify_new_collection', 'notify_new_ticket', 'notify_new_edu_payment', 'notify_new_programme_payment'],
    triggers: ['crm_lead_new_alert', 'crm_collection_new_alert', 'edu_payment_new_alert', 'programme_payment_new_alert'] },
  { name: 'Part 3 — Role-wise leaderboard', file: 'riloyd-19nov-part-3-leaderboard.sql',
    functions: ['crm_role_leaderboard'], triggers: [] },
  { name: 'Part 4 — Unassigned verified payments in company total', file: 'riloyd-19nov-part-4-unassigned-payments.sql',
    functions: ['crm_unassigned_verified_payments'], triggers: [] },
] as const;

export type UpdateStatus = { name: string; file: string; installed: boolean; missing: string[] };
export function updateStatus(functions: readonly string[], triggers: readonly string[]): UpdateStatus[] {
  return sqlUpdates.map(u => {
    const missing = [...u.functions.filter(f => !functions.includes(f)), ...u.triggers.filter(t => !triggers.includes(t))];
    return { name: u.name, file: u.file, installed: missing.length === 0, missing };
  });
}
