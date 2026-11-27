// Automatic sharing of new form leads (mirrors the `crm_auto_share_pick` trigger and `crm_auto_share_eligible`).
/** Only "Our Services" enquiries (service page forms) are shared automatically; every other unassigned lead waits in the 7-day claim pool. */
export const AUTO_SHARE_ENQUIRY_KIND = 'service' as const;
/** Who receives automatically shared leads (owner chose BDE only; JBDE claim or get leads from their manager). */
export const AUTO_SHARE_ROLES = ['BDE'] as const;
/** Assignment-log reason prefix; the rotation reads only these rows. */
export const AUTO_SHARE_REASON = 'Auto lead sharing:';
/** Admin switch in Global settings (on by default). */
export const AUTO_SHARE_SETTING = 'crm_auto_lead_sharing';

export type NewLead = { source: string; ownerId: string | null; supportPending: boolean; enquiryKind?: string | null };

/** A new lead is shared only when the switch is on, nobody owns it yet (no referral code), Support is not handling it, and it is an Our Services enquiry. */
export function autoShareEligible(lead: NewLead, enabled: boolean): boolean {
  if (!enabled || lead.ownerId || lead.supportPending) return false;
  return lead.source === 'enquiry' && lead.enquiryKind === AUTO_SHARE_ENQUIRY_KIND;
}

export type Receiver = { userId: string; role: string; active: boolean; eligible: boolean; lastAutoAt: string | null };

/** Turn by turn: the active BDE who got an automatic lead longest ago (never → first); ties by id so the order is stable. Null → lead waits for Support. */
export function nextAutoReceiver(people: readonly Receiver[]): string | null {
  const pool = people.filter(p => p.active && p.eligible && (AUTO_SHARE_ROLES as readonly string[]).includes(p.role));
  pool.sort((a, b) => (a.lastAutoAt === b.lastAutoAt ? 0 : a.lastAutoAt === null ? -1 : b.lastAutoAt === null ? 1 : a.lastAutoAt < b.lastAutoAt ? -1 : 1) || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
  return pool[0]?.userId ?? null;
}
