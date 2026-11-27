/** Mentor management rules, mirrored by the database guard on mentor_access and the mentor_transactions policies. */
export const accessModules = ['company_profile', 'documents', 'funding_progress', 'financials', 'pitch_deck', 'team'] as const;
export type AccessModule = (typeof accessModules)[number];
export const moduleLabels: Record<AccessModule, string> = {
  company_profile: 'Company profile', documents: 'Documents', funding_progress: 'Funding progress', financials: 'Financials', pitch_deck: 'Pitch deck', team: 'Team details',
};
export type AccessStatus = 'pending' | 'approved' | 'limited' | 'rejected' | 'revoked';

/** Only the startup decides; a mentor may only ask again after a rejection or revoke. */
export function canSetAccess(side: 'mentor' | 'startup', from: AccessStatus, to: AccessStatus): boolean {
  if (from === to) return false;
  if (side === 'startup') return to !== 'pending' && !(from === 'revoked' && to === 'rejected');
  return to === 'pending' && (from === 'rejected' || from === 'revoked');
}
export const accessIsActive = (s: AccessStatus) => s === 'approved' || s === 'limited';

/** Platform keeps commission_pct of every mentor fee; the mentor gets the rest (rounded to paise). */
export function splitFee(gross: number, commissionPct: number) {
  const pct = Math.min(100, Math.max(0, commissionPct));
  const platform = Math.round(gross * pct) / 100;
  return { gross, platform, net: Math.round((gross - platform) * 100) / 100 };
}

/** Withdrawable = verified fee earnings minus withdrawals that are pending or paid. */
export function mentorBalance(rows: { kind: string; net: number; status: string }[]) {
  const earned = rows.filter(r => r.kind === 'fee' && r.status === 'verified').reduce((s, r) => s + r.net, 0);
  const out = rows.filter(r => r.kind === 'withdrawal' && r.status !== 'rejected').reduce((s, r) => s + r.net, 0);
  return { earned, withdrawn: out, available: Math.max(0, earned - out) };
}
